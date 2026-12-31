from __future__ import annotations

import json
import sqlite3
from datetime import date
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .db import ROOT, get_connection


METRICS = {
    "pm25": {"column": "pm25_ug_m3", "label": "PM2.5", "unit": "µg/m³"},
    "pm10": {"column": "pm10_ug_m3", "label": "PM10", "unit": "µg/m³"},
    "no2": {"column": "no2_ug_m3", "label": "NO₂", "unit": "µg/m³"},
}
METADATA_PATH = ROOT / "data" / "dataset-metadata.json"
Connection = Annotated[sqlite3.Connection, Depends(get_connection)]

app = FastAPI(
    title="AireLima API",
    description="Consulta una muestra histórica de mediciones públicas de calidad del aire en Lima.",
    version="1.0.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)


def _filters(station: str, start: date | None, end: date | None) -> tuple[str, list[str]]:
    if start and end and start > end:
        raise HTTPException(status_code=422, detail="La fecha inicial debe ser anterior a la final.")
    conditions = ["1 = 1"]
    values: list[str] = []
    if station != "all":
        conditions.append("station_id = ?")
        values.append(station)
    if start:
        conditions.append("date >= ?")
        values.append(start.isoformat())
    if end:
        conditions.append("date <= ?")
        values.append(end.isoformat())
    return " AND ".join(conditions), values


@app.get("/api/health")
def health(connection: Connection) -> dict[str, str]:
    connection.execute("SELECT 1").fetchone()
    return {"status": "ok"}


@app.get("/api/meta")
def metadata(connection: Connection) -> dict[str, object]:
    row = connection.execute(
        "SELECT COUNT(*) AS readings, COUNT(DISTINCT station_id) AS stations, MIN(date) AS first_date, MAX(date) AS last_date FROM readings"
    ).fetchone()
    source = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    return {
        "readings": row["readings"],
        "stations": row["stations"],
        "first_date": row["first_date"],
        "last_date": row["last_date"],
        "source": source["source"],
        "source_url": source["source_url"],
        "license": source["license"],
        "license_url": source["license_url"],
        "is_live": False,
        "note": "La muestra incluida no es en tiempo real. Su última medición disponible es la indicada arriba.",
    }


@app.get("/api/stations")
def stations(connection: Connection) -> list[dict[str, object]]:
    rows = connection.execute(
        """
        SELECT station_id, MAX(station) AS station, MAX(district) AS district,
               AVG(latitude) AS latitude, AVG(longitude) AS longitude,
               MAX(altitude_m) AS altitude_m, MAX(date) AS last_date,
               COUNT(*) AS readings, AVG(pm25_ug_m3) AS pm25, AVG(pm10_ug_m3) AS pm10,
               AVG(no2_ug_m3) AS no2
        FROM readings
        GROUP BY station_id
        ORDER BY station
        """
    ).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/summary")
def summary(
    connection: Connection,
    station: str = "all",
    start: date | None = None,
    end: date | None = None,
) -> dict[str, object]:
    where, values = _filters(station, start, end)
    totals = connection.execute(f"SELECT COUNT(*) AS rows FROM readings WHERE {where}", values).fetchone()
    metrics: dict[str, object] = {}
    for key, metric in METRICS.items():
        row = connection.execute(
            f"""SELECT AVG({metric['column']}) AS average,
                       MIN({metric['column']}) AS minimum,
                       MAX({metric['column']}) AS maximum,
                       COUNT({metric['column']}) AS valid
                FROM readings WHERE {where}""",
            values,
        ).fetchone()
        metrics[key] = {
            "label": metric["label"],
            "unit": metric["unit"],
            "average": row["average"],
            "minimum": row["minimum"],
            "maximum": row["maximum"],
            "valid": row["valid"],
            "missing": totals["rows"] - row["valid"],
        }
    return {"station": station, "rows": totals["rows"], "metrics": metrics}


@app.get("/api/trend")
def trend(
    connection: Connection,
    metric: str = "pm25",
    station: str = "all",
    start: date | None = None,
    end: date | None = None,
) -> list[dict[str, object]]:
    if metric not in METRICS:
        raise HTTPException(status_code=422, detail="Métrica no válida. Usa pm25, pm10 o no2.")
    where, values = _filters(station, start, end)
    column = METRICS[metric]["column"]
    rows = connection.execute(
        f"""SELECT date, AVG({column}) AS value, COUNT({column}) AS readings
            FROM readings
            WHERE {where}
            GROUP BY date
            ORDER BY date""",
        values,
    ).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/observations")
def observations(
    connection: Connection,
    station: str = "all",
    start: date | None = None,
    end: date | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[dict[str, object]]:
    where, values = _filters(station, start, end)
    rows = connection.execute(
        f"""SELECT station_id, station, district, date, time, pm25_ug_m3, pm10_ug_m3, no2_ug_m3
            FROM readings WHERE {where}
            ORDER BY date DESC, time DESC, station
            LIMIT ?""",
        [*values, limit],
    ).fetchall()
    return [dict(row) for row in rows]

