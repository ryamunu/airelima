from fastapi.testclient import TestClient
import pytest

from backend import db
from backend.main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test.sqlite3")
    monkeypatch.setattr(db, "CSV_PATH", db.ROOT / "public" / "data" / "air_quality_sample.csv")
    with TestClient(app) as test_client:
        yield test_client


def test_health_and_metadata(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    metadata = client.get("/api/meta").json()
    assert metadata["is_live"] is False
    assert metadata["readings"] > 0
    assert metadata["stations"] == 7
    assert metadata["last_date"] == "2024-05-31"


def test_station_coordinates_and_summary_quality_counts(client):
    stations = client.get("/api/stations").json()
    assert len(stations) == 7
    assert all(-13 < station["latitude"] < -11 for station in stations)
    assert all(-78 < station["longitude"] < -76 for station in stations)

    summary = client.get("/api/summary").json()
    assert summary["rows"] > 0
    for metric in summary["metrics"].values():
        assert metric["valid"] + metric["missing"] == summary["rows"]


def test_trend_and_observations(client):
    trend = client.get("/api/trend", params={"metric": "pm25"}).json()
    assert trend
    assert all(row["value"] is None or row["value"] >= 0 for row in trend)

    observations = client.get("/api/observations", params={"limit": 5}).json()
    assert len(observations) == 5
    assert observations[0]["date"] >= observations[-1]["date"]


def test_invalid_metric_and_date_range_are_rejected(client):
    assert client.get("/api/trend", params={"metric": "ozone"}).status_code == 422
    assert client.get(
        "/api/summary", params={"start": "2024-05-31", "end": "2024-03-03"}
    ).status_code == 422


def test_observations_filter_by_inclusive_date_range_and_station(client):
    station = client.get("/api/stations").json()[0]["station_id"]
    response = client.get(
        "/api/observations",
        params={"station": station, "start": "2024-05-30", "end": "2024-05-31", "limit": 100},
    )
    assert response.status_code == 200
    rows = response.json()
    assert rows
    assert all(row["station_id"] == station for row in rows)
    assert all("2024-05-30" <= row["date"] <= "2024-05-31" for row in rows)
    assert any(row["date"] == "2024-05-31" for row in rows)


def test_observations_rejects_reversed_date_range(client):
    response = client.get("/api/observations", params={"start": "2024-05-31", "end": "2024-03-03"})
    assert response.status_code == 422
