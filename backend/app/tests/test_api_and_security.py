"""End-to-end API integration, RBAC, multi-tenant isolation, and reporting tests."""

from fastapi.testclient import TestClient

SAMPLE_POLYGON_SULAWESI = {
    "type": "Polygon",
    "coordinates": [
        [
            [124.99, 1.50],
            [125.01, 1.50],
            [125.01, 1.52],
            [124.99, 1.52],
            [124.99, 1.50],
        ]
    ],
}


def _register_org(client: TestClient, org_name: str, email: str) -> dict:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": org_name,
            "industry": "Plantation & Agriculture",
            "full_name": "Org Owner",
            "email": email,
            "password": "StrongPassword123!",
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_full_plantation_satellite_analysis_change_and_reports_flow(test_client: TestClient):
    auth = _register_org(test_client, "PT Kelapa Nusantara", "owner@kelapa.id")
    headers = {"Authorization": f"Bearer {auth['access_token']}"}

    # Verify /auth/me & demo mode indicator
    me = test_client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["demo_mode_enabled"] is True
    assert me.json()["sentinel_hub_configured"] is False

    # Create project
    proj = test_client.post(
        "/api/v1/projects",
        headers=headers,
        json={"name": "Sulawesi Coconut Monitoring", "region": "Sulawesi Utara"},
    )
    assert proj.status_code == 201
    project_id = proj.json()["id"]

    # Create plantation with polygon
    pl = test_client.post(
        "/api/v1/plantations",
        headers=headers,
        json={
            "name": "Bitung Coconut Estate",
            "code": "BTG-01",
            "commodity_code": "COCONUT",
            "project_id": project_id,
            "province": "Sulawesi Utara",
            "regency": "Bitung",
            "geojson": SAMPLE_POLYGON_SULAWESI,
        },
    )
    assert pl.status_code == 201, pl.text
    plantation_id = pl.json()["id"]
    assert pl.json()["area_hectares"] > 450.0

    # List monitoring areas
    areas = test_client.get(f"/api/v1/monitoring-areas?plantation_id={plantation_id}", headers=headers)
    assert areas.status_code == 200
    area_id = areas.json()[0]["id"]

    # Search satellite scenes (isolated DEMO mode since no Sentinel Hub creds in test env)
    scenes = test_client.post(
        "/api/v1/satellite/search",
        headers=headers,
        json={
            "area_id": area_id,
            "date_from": "2026-09-01",
            "date_to": "2026-12-01",
            "max_cloud_cover_pct": 30.0,
        },
    )
    assert scenes.status_code == 200
    assert len(scenes.json()) >= 1
    assert scenes.json()[0]["data_mode"] == "DEMO"

    # Run NDVI & NDMI analysis on two dates
    obs1 = test_client.post(
        "/api/v1/analysis/ndvi",
        headers=headers,
        json={"area_id": area_id, "observation_date": "2026-09-15"},
    )
    assert obs1.status_code == 201, obs1.text
    assert obs1.json()["data_mode"] == "DEMO"
    assert obs1.json()["data_quality"] == "DEMO_SYNTHETIC"

    obs2 = test_client.post(
        "/api/v1/analysis/ndmi",
        headers=headers,
        json={"area_id": area_id, "observation_date": "2026-11-15"},
    )
    assert obs2.status_code == 201, obs2.text

    # Fetch preview PNG asset
    preview_url = obs2.json()["preview_url"]
    img_resp = test_client.get(preview_url, headers=headers)
    assert img_resp.status_code == 200
    assert img_resp.headers["content-type"] == "image/png"

    # Run change detection
    cd = test_client.post(
        "/api/v1/change-detection",
        headers=headers,
        json={
            "plantation_id": plantation_id,
            "area_id": area_id,
            "baseline_date": "2026-09-15",
            "comparison_date": "2026-11-15",
        },
    )
    assert cd.status_code == 201, cd.text
    assert cd.json()["result"]["change_direction"] in ("IMPROVEMENT", "DECLINE", "STABLE", "MIXED")

    # Generate PDF and CSV reports and download them
    pdf_rep = test_client.post(
        "/api/v1/reports/generate",
        headers=headers,
        json={
            "plantation_id": plantation_id,
            "report_format": "PDF",
            "date_from": "2026-09-01",
            "date_to": "2026-12-01",
        },
    )
    assert pdf_rep.status_code == 201, pdf_rep.text
    pdf_dl = test_client.get(pdf_rep.json()["download_url"], headers=headers)
    assert pdf_dl.status_code == 200
    assert pdf_dl.content[:4] == b"%PDF"

    csv_rep = test_client.post(
        "/api/v1/reports/generate",
        headers=headers,
        json={
            "plantation_id": plantation_id,
            "report_format": "CSV",
            "date_from": "2026-09-01",
            "date_to": "2026-12-01",
        },
    )
    assert csv_rep.status_code == 201
    csv_dl = test_client.get(csv_rep.json()["download_url"], headers=headers)
    assert csv_dl.status_code == 200
    assert b"TERAVIX Enterprise Plantation Monitoring Report" in csv_dl.content

    # Dashboard overview aggregation
    dash = test_client.get("/api/v1/dashboard/overview", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["total_plantations"] == 1
    assert dash.json()["data_mode"] == "DEMO"


def test_multi_tenant_isolation_and_rbac(test_client: TestClient):
    org_a = _register_org(test_client, "PT Kopi Gayo", "owner@gayo.id")
    org_b = _register_org(test_client, "PT Kopi Toraja", "owner@toraja.id")

    headers_a = {"Authorization": f"Bearer {org_a['access_token']}"}
    headers_b = {"Authorization": f"Bearer {org_b['access_token']}"}

    # Org A creates a plantation
    pl_a = test_client.post(
        "/api/v1/plantations",
        headers=headers_a,
        json={
            "name": "Gayo Block 1",
            "code": "GY-01",
            "commodity_code": "COFFEE",
            "province": "Aceh",
            "regency": "Aceh Tengah",
            "geojson": SAMPLE_POLYGON_SULAWESI,
        },
    )
    assert pl_a.status_code == 201
    plantation_a_id = pl_a.json()["id"]

    # Org B CANNOT read, update, or delete Org A's plantation
    assert test_client.get(f"/api/v1/plantations/{plantation_a_id}", headers=headers_b).status_code == 404
    assert (
        test_client.patch(
            f"/api/v1/plantations/{plantation_a_id}",
            headers=headers_b,
            json={"name": "Hijacked"},
        ).status_code
        == 404
    )
    assert test_client.delete(f"/api/v1/plantations/{plantation_a_id}", headers=headers_b).status_code == 404

    # Org B CANNOT modify Org A's organization profile
    assert (
        test_client.patch(
            f"/api/v1/organizations/{org_a['organization']['id']}",
            headers=headers_b,
            json={"name": "Compromised"},
        ).status_code
        == 403
    )

    # RBAC: Org A invites a VIEWER who cannot create plantations
    invite = test_client.post(
        "/api/v1/users/invite",
        headers=headers_a,
        json={
            "email": "viewer@gayo.id",
            "full_name": "Viewer User",
            "role": "VIEWER",
            "password": "ViewerPass123!",
        },
    )
    assert invite.status_code == 201
    viewer_login = test_client.post(
        "/api/v1/auth/login",
        json={"email": "viewer@gayo.id", "password": "ViewerPass123!"},
    )
    assert viewer_login.status_code == 200
    viewer_headers = {"Authorization": f"Bearer {viewer_login.json()['access_token']}"}

    # VIEWER can read plantations, cannot create or delete
    assert test_client.get("/api/v1/plantations", headers=viewer_headers).status_code == 200
    assert (
        test_client.post(
            "/api/v1/plantations",
            headers=viewer_headers,
            json={
                "name": "Unauthorized Plot",
                "code": "UNAUTH-01",
                "commodity_code": "COFFEE",
                "province": "Aceh",
                "regency": "Bener Meriah",
            },
        ).status_code
        == 403
    )


def test_disabling_demo_mode_without_sentinel_hub_returns_503(test_client: TestClient, monkeypatch):
    from app.core.config import get_settings

    auth = _register_org(test_client, "PT Live Only", "live@teravix.id")
    headers = {"Authorization": f"Bearer {auth['access_token']}"}

    monkeypatch.setenv("ALLOW_DEMO_MODE", "false")
    get_settings.cache_clear()
    try:
        resp = test_client.post(
            "/api/v1/satellite/search",
            headers=headers,
            json={"date_from": "2026-10-01", "date_to": "2026-12-01"},
        )
        assert resp.status_code == 503
    finally:
        get_settings.cache_clear()


def test_updating_plantation_polygon_clears_stale_observations_and_computes_new_location(
    test_client: TestClient,
):
    auth = _register_org(test_client, "PT Lokasi Dinamis", "owner@dinamis.id")
    headers = {"Authorization": f"Bearer {auth['access_token']}"}

    pl = test_client.post(
        "/api/v1/plantations",
        headers=headers,
        json={
            "name": "Estate Awal",
            "code": "LOC-01",
            "commodity_code": "COCONUT",
            "province": "Lampung",
            "regency": "Lampung Selatan",
            "geojson": SAMPLE_POLYGON_SULAWESI,
        },
    )
    assert pl.status_code == 201
    pid = pl.json()["id"]
    area_id = test_client.get(f"/api/v1/monitoring-areas?plantation_id={pid}", headers=headers).json()[0]["id"]

    obs_old = test_client.post(
        "/api/v1/analysis/ndvi",
        headers=headers,
        json={"area_id": area_id, "observation_date": "2026-12-01"},
    )
    assert obs_old.status_code == 201
    old_ndvi = obs_old.json()["ndvi_mean"]

    bandung_poly = {
        "type": "Polygon",
        "coordinates": [[[107.60, -6.93], [107.63, -6.93], [107.63, -6.90], [107.60, -6.90], [107.60, -6.93]]],
    }
    updated = test_client.patch(
        f"/api/v1/plantations/{pid}",
        headers=headers,
        json={"province": "Jawa Barat", "regency": "Bandung", "geojson": bandung_poly},
    )
    assert updated.status_code == 200
    assert updated.json()["centroid_lon"] == 107.615

    # Stale observations for the old coordinates must be cleared
    latest_after_move = test_client.get(f"/api/v1/analysis/{area_id}/latest", headers=headers)
    assert latest_after_move.status_code == 404

    obs_new = test_client.post(
        "/api/v1/analysis/ndvi",
        headers=headers,
        json={"area_id": area_id, "observation_date": "2026-12-01"},
    )
    assert obs_new.status_code == 201
    assert obs_new.json()["ndvi_mean"] != old_ndvi
