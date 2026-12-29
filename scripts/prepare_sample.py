#!/usr/bin/env python3
"""Normalize a small recent window from the SENAMHI source CSV."""

from __future__ import annotations

import argparse
import csv
import json
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PUBLIC_DATA = ROOT / "public" / "data"
SOURCE_URL = (
    "https://catalogo.datosabiertos.gob.pe/dataset/"
    "monitoreo-de-los-contaminantes-del-aire-en-lima-metropolitana-"
    "servicio-nacional-de-meteoro/resource/02241e01-f329-4787-a18b-c174c55c9aff"
)
LICENSE_URL = "https://opendatacommons.org/licenses/by/1-0/"
FIELDS = [
    "station_id",
    "station",
    "district",
    "date",
    "time",
    "latitude",
    "longitude",
    "altitude_m",
    "pm10_ug_m3",
    "pm25_ug_m3",
    "no2_ug_m3",
]


def parse_date(value: str) -> date | None:
    value = (value or "").strip()
    if not re.fullmatch(r"\d{8}", value):
        return None
    try:
        return datetime.strptime(value, "%Y%m%d").date()
    except ValueError:
        return None


def parse_number(value: str) -> float | None:
    value = (value or "").strip()
    if not value:
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    return number if number == number and abs(number) != float("inf") else None


def parse_time(value: str) -> str | None:
    value = (value or "").strip()
    if not value.isdigit() or len(value) > 6:
        return None
    value = value.zfill(6)
    hour, minute = int(value[:2]), int(value[2:4])
    if hour > 23 or minute > 59:
        return None
    return f"{hour:02d}:{minute:02d}"


def station_slug(name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return cleaned or "estacion-sin-nombre"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_csv", type=Path, help="CSV downloaded from the SENAMHI dataset page")
    parser.add_argument("--days", type=int, default=90, help="Recent observation window to keep")
    args = parser.parse_args()

    source_path = args.source_csv.expanduser().resolve()
    if not source_path.is_file():
        raise SystemExit(f"Source CSV not found: {source_path}")
    if args.days < 1 or args.days > 3650:
        raise SystemExit("--days must be between 1 and 3650")

    with source_path.open(encoding="utf-8-sig", newline="") as handle:
        latest = max((parsed for row in csv.DictReader(handle) if (parsed := parse_date(row.get("FECHA", "")))), default=None)
    if latest is None:
        raise SystemExit("No valid FECHA values were found in the source CSV")

    start = latest - timedelta(days=args.days - 1)
    PUBLIC_DATA.mkdir(parents=True, exist_ok=True)
    output_path = PUBLIC_DATA / "air_quality_sample.csv"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    rows_written = 0
    station_dates: dict[str, list[object]] = {}
    missing_measurements = {"pm10_ug_m3": 0, "pm25_ug_m3": 0, "no2_ug_m3": 0}

    with source_path.open(encoding="utf-8-sig", newline="") as source, output_path.open("w", encoding="utf-8", newline="") as destination:
        reader = csv.DictReader(source)
        writer = csv.DictWriter(destination, fieldnames=FIELDS)
        writer.writeheader()
        for row in reader:
            observed = parse_date(row.get("FECHA", ""))
            if observed is None or not start <= observed <= latest:
                continue

            name = (row.get("ESTACION") or "").strip()
            normalized = {
                "station_id": station_slug(name),
                "station": name,
                "district": (row.get("DISTRITO") or "").strip(),
                "date": observed.isoformat(),
                "time": parse_time(row.get("HORA", "")) or "00:00",
                "latitude": parse_number(row.get("LATITUD", "")),
                "longitude": parse_number(row.get("LONGITUD", "")),
                "altitude_m": parse_number(row.get("ALTITUD", "")),
                "pm10_ug_m3": parse_number(row.get("PM10", "")),
                "pm25_ug_m3": parse_number(row.get("PM2_5", "")),
                "no2_ug_m3": parse_number(row.get("NO2", "")),
            }
            for key in missing_measurements:
                if normalized[key] is None:
                    missing_measurements[key] += 1
            writer.writerow(normalized)
            rows_written += 1
            dates = station_dates.setdefault(normalized["station_id"], [name, normalized["district"], normalized["latitude"], normalized["longitude"], observed, observed])
            dates[4] = min(dates[4], observed)
            dates[5] = max(dates[5], observed)

    metadata = {
        "source": "Servicio Nacional de Meteorología e Hidrología del Perú (SENAMHI)",
        "source_url": SOURCE_URL,
        "license": "Open Data Commons Attribution License (ODC-By 1.0)",
        "license_url": LICENSE_URL,
        "source_file": "SENAMHI CSV (source is not redistributed)",
        "observed_from": start.isoformat(),
        "observed_through": latest.isoformat(),
        "rows_in_sample": rows_written,
        "stations_in_sample": len(station_dates),
        "missing_measurements": missing_measurements,
        "sample_window_days": args.days,
        "generated_at_utc": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "note": "This is a fixed, recent sample from the source file, not a live feed.",
    }
    (ROOT / "data" / "dataset-metadata.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(metadata, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
