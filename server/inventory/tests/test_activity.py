import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from accounts.models import Device
from inventory.models import Document, ScanEvent, WorkerActivity

pytestmark = pytest.mark.django_db


def report(warehouse, device=None):
    return {"device_id": str(device or uuid.uuid4()), "warehouse": warehouse.pk, "pending_count": 3,
            "events": [{"id": str(uuid.uuid4()), "warehouse": warehouse.pk,
                        "scanned_at": timezone.now().isoformat()}]}


def test_real_activity_is_idempotent_and_visible_to_manager(client_for, worker, manager, admin, warehouse):
    payload = report(warehouse)
    client = client_for(worker)
    assert client.post("/api/activity/", payload, format="json").status_code == 200
    assert client.post("/api/activity/", payload, format="json").status_code == 200
    assert ScanEvent.objects.count() == 1
    for viewer in (manager, admin):
        stats = client_for(viewer).get("/api/dashboard/").data["activity"]
        assert stats["scans_today"] == stats["scans_week"] == 1
        assert sum(row["count"] for row in stats["scan_hours"]) == 1
        assert sum(row["count"] for row in stats["scan_days"]) == 1
        row = stats["workers"][0]
        assert row["id"] == worker.pk and row["online"]
        assert row["scans_today"] == 1 and row["pending_count"] == 3


def test_warehouse_scope_and_invalid_reports(client_for, worker, manager, admin, warehouse, warehouse2):
    payload = report(warehouse2)
    assert client_for(worker).post("/api/activity/", payload, format="json").status_code == 403
    assert not WorkerActivity.objects.exists()
    assert client_for(admin).post("/api/activity/", payload, format="json").status_code == 200
    stats = client_for(manager).get("/api/dashboard/").data["activity"]
    assert stats["scans_today"] == stats["pending_count"] == 0
    assert not stats["workers"]
    assert client_for(manager).get(f"/api/dashboard/?warehouse={warehouse2.pk}").status_code == 403
    assert client_for(admin).get("/api/dashboard/?warehouse=bad").status_code == 400
    assert client_for(admin).get(f"/api/dashboard/?warehouse={warehouse.pk}").data["activity"]["scans_today"] == 0


def test_offline_worker_and_multiple_devices_aggregate_once(client_for, worker, admin, warehouse):
    for _ in range(2):
        assert client_for(worker).post("/api/activity/", report(warehouse), format="json").status_code == 200
    Device.objects.update(last_seen_at=timezone.now() - timedelta(minutes=16))
    stats = client_for(admin).get("/api/dashboard/").data["activity"]
    assert len(stats["workers"]) == 1
    assert not stats["workers"][0]["online"]
    assert stats["workers"][0]["pending_count"] == 6
    assert stats["workers"][0]["scans_today"] == 2


def test_post_request_never_silently_accepts_draft(client_for, worker, warehouse, make_product):
    payload = {"device_id": "android", "changes": [{"client_id": str(uuid.uuid4()), "document": {
        "type": "receipt", "status": "posted", "warehouse": warehouse.pk,
        "lines": [{"product": make_product().pk, "quantity": 2}],
    }}]}
    result = client_for(worker).post("/api/sync/", payload, format="json").data["results"][0]
    assert result["status"] == "rejected" and result["code"] == "permission_denied"
    assert not Document.objects.exists()


def test_draft_then_post_retry_is_idempotent(client_for, manager, warehouse, make_product, stock_of):
    product = make_product()
    doc_id = str(uuid.uuid4())
    payload = {"device_id": "android", "changes": [{"client_id": doc_id, "document": {
        "id": doc_id, "type": "receipt", "status": "draft", "warehouse": warehouse.pk,
        "lines": [{"product": product.pk, "quantity": 7}],
    }}]}
    client = client_for(manager)
    assert client.post("/api/sync/", payload, format="json").data["results"][0]["document_status"] == "draft"
    payload["changes"][0]["document"]["status"] = "posted"
    for _ in range(2):
        row = client.post("/api/sync/", payload, format="json").data["results"][0]
        assert row["status"] == "accepted" and row["document_status"] == "posted"
    assert stock_of(product, warehouse) == 7
    assert Document.objects.get(pk=doc_id).movements.count() == 1


@pytest.mark.parametrize('actor_name', ['worker', 'manager', 'admin'])
def test_login_and_scanning_progress_for_every_role(request, client_for, admin, warehouse, make_product, actor_name):
    from rest_framework.test import APIClient
    actor = request.getfixturevalue(actor_name)
    client = APIClient()
    login = client.post('/api/auth/login/', {'email': actor.email, 'password': 'Sklad-2026!'}, format='json')
    assert login.status_code == 200
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
    product = make_product()
    document = client.post('/api/documents/', {'type': 'receipt', 'warehouse': warehouse.pk,
        'lines': [{'product': product.pk, 'quantity': 14}]}, format='json')
    assert document.status_code == 201, document.data
    payload = report(warehouse)
    payload['pending_count'] = 1
    payload['events'] = []
    # Logging in makes the account visible before its first scan.
    assert client.post('/api/activity/', payload, format='json').status_code == 200
    row = client_for(admin).get('/api/dashboard/').data['activity']['workers'][0]
    assert row['id'] == actor.pk and row['online'] and row['scans_today'] == 0
    for expected in (1, 2, 3):
        payload['events'] = report(warehouse)['events']
        assert client.post('/api/activity/', payload, format='json').status_code == 200
        # A retried upload must not double-count the scan.
        assert client.post('/api/activity/', payload, format='json').status_code == 200
        stats = client_for(admin).get('/api/dashboard/').data['activity']
        assert stats['scans_today'] == stats['workers'][0]['scans_today'] == expected
        assert sum(row['count'] for row in stats['scan_hours']) == expected
        assert sum(row['count'] for row in stats['scan_days']) == expected
        assert stats['workers'][0]['pending_count'] == 1
