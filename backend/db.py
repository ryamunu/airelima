from __future__ import annotations

import csv
import os
import sqlite3
from pathlib import Path
from typing import Iterator


ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = ROOT / "public" / "data" / "air_quality_sample.csv"
DB_PATH = Path(os.environ.get("AIRLIMA_DB_PATH", ROOT / "data" / "airelima.sqlite3"))


def _number(value: str) -> float | None:
    if value is None or not value.strip():
        return None
    try:
        return float(value)
    except ValueError:
        return None


def initialize_database(db_path: Path = DB_PATH, csv_path: Path = CSV_PATH) -> None:
    if not csv_path.is_file():
        raise FileNotFoundError(f"Sample data is missing: {csv_path}")
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path)
    try:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS readings (
                id INTEGER PRIMARY KEY,
                station_id TEXT NOT NULL,
                station TEXT NOT NULL,
                district TEXT NOT NULL,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                latitude REAL,
                longitude REAL,
                altitude_m REAL,
                pm10_ug_m3 REAL,
                pm25_ug_m3 REAL,
                no2_ug_m3 REAL
            )
            """
        )
        connection.execute("CREATE INDEX IF NOT EXISTS idx_readings_date ON readings(date)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_readings_station_date ON readings(station_id, date)")
        row_count = connection.execute("SELECT COUNT(*) FROM readings").fetchone()[0]
        if row_count == 0:
            with csv_path.open(encoding="utf-8-sig", newline="") as handle:
                rows = csv.DictReader(handle)
                connection.executemany(
                    """
                    INSERT INTO readings (
                        station_id, station, district, date, time, latitude, longitude,
                        altitude_m, pm10_ug_m3, pm25_ug_m3, no2_ug_m3
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        (
                            row["station_id"],
                            row["station"],
                            row["district"],
                            row["date"],
                            row["time"],
                            _number(row["latitude"]),
                            _number(row["longitude"]),
                            _number(row["altitude_m"]),
                            _number(row["pm10_ug_m3"]),
                            _number(row["pm25_ug_m3"]),
                            _number(row["no2_ug_m3"]),
                        )
                        for row in rows
                    ),
                )
        connection.commit()
    finally:
        connection.close()


def get_connection() -> Iterator[sqlite3.Connection]:
    if not DB_PATH.is_file():
        initialize_database(DB_PATH, CSV_PATH)
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    try:
        yield connection
    finally:
        connection.close()
