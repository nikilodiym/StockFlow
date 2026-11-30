"""Foreground phone activity and scan statistics, scoped to warehouse permissions."""
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count
from django.db.models.functions import TruncDate, TruncHour
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Device, Membership
from core.permissions import is_member
from sync.services import touch_device
from .models import ScanEvent, WorkerActivity


class EventSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    warehouse = serializers.IntegerField(min_value=1)
    scanned_at = serializers.DateTimeField()

    def validate_scanned_at(self, value):
        if value > timezone.now() + timedelta(minutes=5):
            raise serializers.ValidationError("Час сканування не може бути в майбутньому")
        return value


class ActivitySerializer(serializers.Serializer):
    device_id = serializers.UUIDField()
    warehouse = serializers.IntegerField(min_value=1)
    pending_count = serializers.IntegerField(min_value=0)
    events = EventSerializer(many=True, max_length=500, default=list)


class ActivityView(APIView):
    @transaction.atomic
    def post(self, request):
        serializer = ActivitySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        ids = {data["warehouse"], *(event["warehouse"] for event in data["events"])}
        if any(not is_member(request.user, pk) for pk in ids):
            raise PermissionDenied("Немає доступу до складу")
        # Reject a deleted/unknown warehouse before creating any device or events.
        from .models import Warehouse
        if Warehouse.objects.filter(pk__in=ids, is_active=True).count() != len(ids):
            raise ValidationError("Склад недоступний")
        existing = Device.objects.filter(pk=data["device_id"]).first()
        if existing and existing.user_id not in (None, request.user.pk):
            # Reassignment is allowed on login, not from another user's heartbeat.
            raise PermissionDenied("Пристрій належить іншому користувачу")
        device = touch_device(request.user, data["device_id"], {})
        WorkerActivity.objects.update_or_create(device=device, defaults={
            "user": request.user, "warehouse_id": data["warehouse"],
            "pending_count": data["pending_count"], "reported_at": timezone.now(),
        })
        ScanEvent.objects.bulk_create([
            ScanEvent(id=e["id"], user=request.user, device=device,
                      warehouse_id=e["warehouse"], scanned_at=e["scanned_at"])
            for e in data["events"]
        ], ignore_conflicts=True)
        return Response({"accepted": [str(e["id"]) for e in data["events"]]})


def activity_summary(warehouse_ids=None):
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
    for report in reports.order_by("-reported_at"):
        if (report.user_id, report.warehouse_id) not in memberships or report.user.is_staff:
            continue
        row = workers.setdefault(report.user_id, {
            "id": report.user_id, "name": report.user.get_full_name(),
            "warehouse": report.warehouse_id, "warehouse_name": report.warehouse.name,
            "last_seen_at": report.device.last_seen_at,
            "last_sync_at": report.device.last_sync_at,
            "pending_count": 0, "scans_today": by_user.get(report.user_id, 0), "online": False,
        })
        row["pending_count"] += report.pending_count
        row["online"] |= bool(report.device.last_seen_at and now - report.device.last_seen_at < timedelta(minutes=settings.ACTIVE_DEVICE_MINUTES))
        if report.device.last_sync_at and (not row["last_sync_at"] or report.device.last_sync_at > row["last_sync_at"]):
            row["last_sync_at"] = report.device.last_sync_at
    hours = {timezone.localtime(r["hour"]).hour: r["n"] for r in today_events.annotate(hour=TruncHour("scanned_at")).values("hour").annotate(n=Count("pk"))}
    days = {r["day"]: r["n"] for r in events.annotate(day=TruncDate("scanned_at")).values("day").annotate(n=Count("pk"))}
    rows = sorted(workers.values(), key=lambda r: (not r["online"], -r["scans_today"], r["name"]))
    return {
        "workers": rows, "scans_today": today_events.count(), "scans_week": events.count(),
        "pending_count": sum(r.pending_count for r in reports),
        "pending_devices": sum(r.pending_count > 0 for r in reports),
        "scan_hours": [{"label": f"{h:02d}", "count": hours.get(h, 0)} for h in range(24)],
        "scan_days": [{"label": (start + timedelta(days=i)).strftime("%d.%m"), "count": days.get(start + timedelta(days=i), 0)} for i in range(7)],
        "date": today.isoformat(), "timezone": settings.TIME_ZONE,
    }
