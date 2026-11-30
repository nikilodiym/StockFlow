"""
Read queries for inventory (no side effects): visible documents, stock, movements, reports.
Services change data, selectors read it. No tables: everything comes from stock, movements and documents.
"""
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db.models import Count, DecimalField, ExpressionWrapper, F, Q, Sum, Value
from django.db.models.functions import Coalesce, TruncDate, TruncHour
from django.utils import timezone

from accounts.models import Device, Membership
from catalog.selectors import products_with_stock

from .models import Document, ScanEvent, Stock, StockMovement, WorkerActivity

ZERO = Value(Decimal(0))
QTY = DecimalField(max_digits=14, decimal_places=3)


def visible_documents(warehouse_ids=None, *, include_deleted=False):
    """Documents of the user's warehouses (as source or destination); None = all warehouses."""
    queryset = Document.objects.select_related("warehouse", "destination_warehouse", "created_by").prefetch_related(
        "lines__product__barcodes", "lines__product__base_unit", "lines__entered_unit"
    )
    if not include_deleted:
        queryset = queryset.filter(is_deleted=False)
    if warehouse_ids is not None:
        queryset = queryset.filter(Q(warehouse_id__in=warehouse_ids) | Q(destination_warehouse_id__in=warehouse_ids))
    return queryset


def stock_rows(warehouse_ids=None, *, low_only=False):
    queryset = Stock.objects.select_related("product", "warehouse")
    if warehouse_ids is not None:
        queryset = queryset.filter(warehouse_id__in=warehouse_ids)
    return queryset.filter(quantity__lte=F("product__min_stock")) if low_only else queryset


def movements(warehouse_ids=None):
    queryset = StockMovement.objects.select_related("product", "document")
    return queryset if warehouse_ids is None else queryset.filter(warehouse_id__in=warehouse_ids)


def incoming_transfers(warehouse_ids=None):
    """Posted transfers waiting for the destination to confirm receipt."""
    queryset = visible_documents(warehouse_ids).filter(type=Document.TRANSFER, status=Document.POSTED, received_at__isnull=True)
    return queryset if warehouse_ids is None else queryset.filter(destination_warehouse_id__in=warehouse_ids)


def scans_by_hour(warehouse_ids=None, day=None, user=None):
    """Camera scans (ScanEvent from the phones) per hour of a day."""
    day = day or timezone.localdate()
    events = ScanEvent.objects.filter(scanned_at__date=day)
    if warehouse_ids is not None:
        events = events.filter(warehouse_id__in=warehouse_ids)
    if user is not None:
        events = events.filter(user=user)
    counts = {
        timezone.localtime(row["hour"]).hour: row["n"]
        for row in events.annotate(hour=TruncHour("scanned_at")).values("hour").annotate(n=Count("pk"))
    }
    return [{"hour": hour, "scans": counts.get(hour, 0)} for hour in range(24)]


def activity_summary(warehouse_ids=None):
    """
    Phone activity for the dashboard: camera scans today / for 7 days (per hour and per day),
    documents queued on phones and workers with their last report. Only reports on a warehouse
    where the person is a worker count (managers and admins testing the app are skipped).
    """
    now = timezone.now()
    today = timezone.localdate(now)
    start = today - timedelta(days=6)
    events = ScanEvent.objects.filter(scanned_at__date__gte=start, scanned_at__lte=now)
    reports = WorkerActivity.objects.select_related("device", "user", "warehouse").filter(
        user__is_active=True, device__is_blocked=False,
    )
    if warehouse_ids is not None:
        events = events.filter(warehouse_id__in=warehouse_ids)
        reports = reports.filter(warehouse_id__in=warehouse_ids)
    today_events = events.filter(scanned_at__date=today)
    by_user = dict(today_events.values("user").annotate(n=Count("pk")).values_list("user", "n"))
    workers = {}
    # Filter against the role on the reported warehouse, never against an unrelated membership.
    memberships = set(Membership.objects.filter(role=Membership.WORKER).values_list("user_id", "warehouse_id"))
    online_after = now - timedelta(minutes=settings.ACTIVE_DEVICE_MINUTES)
    for report in reports.order_by("-reported_at"):
        if (report.user_id, report.warehouse_id) not in memberships or report.user.is_staff:
            continue
        device = report.device
        row = workers.setdefault(report.user_id, {
            "id": report.user_id, "name": report.user.get_full_name(),
            "warehouse": report.warehouse_id, "warehouse_name": report.warehouse.name,
            "last_seen_at": device.last_seen_at, "last_sync_at": device.last_sync_at,
            "pending_count": 0, "scans_today": by_user.get(report.user_id, 0), "online": False,
        })
        row["pending_count"] += report.pending_count
        row["online"] |= bool(device.last_seen_at and device.last_seen_at > online_after)
        if device.last_sync_at and (not row["last_sync_at"] or device.last_sync_at > row["last_sync_at"]):
            row["last_sync_at"] = device.last_sync_at
    hours = {
        timezone.localtime(r["hour"]).hour: r["n"]
        for r in today_events.annotate(hour=TruncHour("scanned_at")).values("hour").annotate(n=Count("pk"))
    }
    days = {r["day"]: r["n"] for r in events.annotate(day=TruncDate("scanned_at")).values("day").annotate(n=Count("pk"))}
    rows = sorted(workers.values(), key=lambda r: (not r["online"], -r["scans_today"], r["name"]))
    return {
        "workers": rows, "scans_today": today_events.count(), "scans_week": events.count(),
        "pending_count": sum(r.pending_count for r in reports),
        "pending_devices": sum(r.pending_count > 0 for r in reports),
        "scan_hours": [{"label": f"{h:02d}", "count": hours.get(h, 0)} for h in range(24)],
        "scan_days": [
            {"label": (start + timedelta(days=i)).strftime("%d.%m"), "count": days.get(start + timedelta(days=i), 0)}
            for i in range(7)
        ],
        "date": today.isoformat(), "timezone": settings.TIME_ZONE,
    }


def low_stock(warehouse_ids=None):
    return products_with_stock(warehouse_ids).filter(total_stock__lte=F("min_stock"))


def active_workers(warehouse_ids=None):
    since = timezone.now() - timedelta(minutes=settings.ACTIVE_DEVICE_MINUTES)
    devices = Device.objects.filter(last_seen_at__gte=since, user__is_active=True, is_blocked=False)
    if warehouse_ids is not None:
        devices = devices.filter(user__memberships__warehouse_id__in=warehouse_ids)
    return devices.values("user").distinct().count()


def stock_value(warehouse_ids=None):
    rows = Stock.objects.all()
    if warehouse_ids is not None:
        rows = rows.filter(warehouse_id__in=warehouse_ids)
    value = rows.aggregate(
        total=Sum(ExpressionWrapper(F("quantity") * F("product__price"), output_field=DecimalField(max_digits=20, decimal_places=2)))
    )["total"]
    return value or Decimal(0)


def stock_history(product_id, warehouse_id=None, days=30):
    """Balance at the end of each day (for the stock chart)."""
    since = timezone.now() - timedelta(days=days)
    movements = StockMovement.objects.filter(product_id=product_id, created_at__gte=since)
    if warehouse_id:
        movements = movements.filter(warehouse_id=warehouse_id)
    per_day = (
        movements.annotate(day=TruncDate("created_at")).values("day").annotate(delta=Sum("delta")).order_by("day")
    )
    return [{"day": row["day"], "delta": row["delta"]} for row in per_day]


def movements_summary(warehouse_ids=None, days=7):
    """Incoming / outgoing per day, for the dashboard chart."""
    since = timezone.now() - timedelta(days=days)
    movements = StockMovement.objects.filter(created_at__gte=since)
    if warehouse_ids is not None:
        movements = movements.filter(warehouse_id__in=warehouse_ids)
    rows = (
        movements.annotate(day=TruncDate("created_at"))
        .values("day")
        .annotate(
            incoming=Coalesce(Sum("delta", filter=Q(delta__gt=0)), ZERO, output_field=QTY),
            outgoing=Coalesce(Sum("delta", filter=Q(delta__lt=0)), ZERO, output_field=QTY),
        )
        .order_by("day")
    )
    return list(rows)


def inventory_discrepancies(document):
    rows = []
    for line in document.lines.select_related("product"):
        diff = line.difference
        if diff is None or diff == 0:
            continue
        rows.append({
            "product": line.product_id,
            "product_name": line.product.name,
            "expected": line.expected_quantity,
            "counted": line.quantity,
            "difference": diff,
            "amount": (diff * line.product.price).quantize(Decimal("0.01")),
        })
    return rows


def dashboard(user, warehouse_ids=None):
    from sync.models import SyncBatch

    from .serializers import DocumentSerializer

    docs = visible_documents(warehouse_ids)
    batches = SyncBatch.objects.select_related("user", "device").order_by("-received_at")
    if warehouse_ids is not None:
        batches = batches.filter(user=user)
    products = products_with_stock(warehouse_ids)
    low = low_stock(warehouse_ids)
    from catalog.serializers import ProductSerializer

    return {
        "activity": activity_summary(warehouse_ids),
        "products_count": products.count(),
        "stock_units": products.aggregate(total=Sum("total_stock"))["total"] or 0,
        "stock_value": stock_value(warehouse_ids),
        "low_stock_count": low.count(),
        "documents_today": docs.filter(created_at__date=timezone.localdate()).count(),
        "drafts_count": docs.filter(status=Document.DRAFT).count(),
        "incoming_transfers": incoming_transfers(warehouse_ids).count(),
        "active_workers": active_workers(warehouse_ids),
        "movements": movements_summary(warehouse_ids),
        "recent_documents": DocumentSerializer(docs[:6], many=True).data,
        "low_stock": ProductSerializer(
            low.select_related("category", "base_unit").prefetch_related("barcodes")[:8], many=True
        ).data,
        "recent_syncs": [
            {
                "id": batch.id,
                "user": batch.user.get_full_name() if batch.user else None,
                "device": str(batch.device) if batch.device else None,
                "status": batch.status,
                "items_total": batch.items_total,
                "items_ok": batch.items_ok,
                "items_conflict": batch.items_conflict,
                "items_failed": batch.items_failed,
                "received_at": batch.received_at,
            }
            for batch in batches[:6]
        ],
    }
