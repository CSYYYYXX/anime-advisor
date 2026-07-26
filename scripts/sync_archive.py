#!/usr/bin/env python3
"""Download the official Bangumi Archive and atomically build the local search DB."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import time
import urllib.request
import zipfile


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
LATEST_URL = "https://raw.githubusercontent.com/bangumi/Archive/master/aux/latest.json"
USER_AGENT = "csy/comic-recommender/0.1 (archive-sync)"
PLATFORMS = {0: "其他", 1: "TV", 2: "OVA", 3: "剧场版", 4: "短片", 5: "WEB", 2006: "动态漫画"}
EPISODE_RE = re.compile(r"\|(?:话数|集数)\s*=\s*([0-9]{1,4})", re.IGNORECASE)
INFOBOX_FIELDS_RE = re.compile(
    r"\|(?:导演|动画制作|原作|系列构成|音乐|人物设定|制作)\s*=\s*([^\r\n|]{1,240})"
)
END_DATE_RE = re.compile(r"\|(?:播放结束|放送结束)\s*=\s*([^\r\n|]{4,30})")
DURATION_HOURS_RE = re.compile(r"(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+(?:\.\d+)?)\s*m)?", re.IGNORECASE)


def fetch_json(url: str) -> dict:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while block := source.read(1024 * 1024):
            digest.update(block)
    return digest.hexdigest()


def download(url: str, destination: Path) -> None:
    partial = destination.with_suffix(destination.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    print(f"Downloading {url}", flush=True)
    with urllib.request.urlopen(request, timeout=120) as response, partial.open("wb") as output:
        total = int(response.headers.get("Content-Length", 0))
        downloaded = 0
        started = time.monotonic()
        while block := response.read(1024 * 1024):
            output.write(block)
            downloaded += len(block)
            if downloaded % (32 * 1024 * 1024) < len(block):
                speed = downloaded / max(time.monotonic() - started, 0.1) / 1024 / 1024
                print(f"  {downloaded / 1024 / 1024:.0f}/{total / 1024 / 1024:.0f} MiB ({speed:.1f} MiB/s)", flush=True)
    partial.replace(destination)


def parse_episode_count(infobox: str) -> int | None:
    match = EPISODE_RE.search(infobox or "")
    if not match:
        return None
    value = int(match.group(1))
    return value if 0 < value < 2000 else None


def parse_end_date(infobox: str) -> str | None:
    match = END_DATE_RE.search(infobox or "")
    if not match:
        return None
    value = match.group(1).strip().replace("年", "-").replace("月", "-").replace("日", "")
    value = re.sub(r"[^0-9-].*$", "", value)
    parts = value.strip("-").split("-")
    if len(parts) != 3 or not all(part.isdigit() for part in parts):
        return None
    year, month, day = map(int, parts)
    if not (1910 <= year <= 2200 and 1 <= month <= 12 and 1 <= day <= 31):
        return None
    return f"{year:04d}-{month:02d}-{day:02d}"


def normalize_airdate(value: object) -> str | None:
    text = str(value or "").strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return None
    year, month, day = map(int, text.split("-"))
    if not (1910 <= year <= 2200 and 1 <= month <= 12 and 1 <= day <= 31):
        return None
    return text


def parse_duration_minutes(value: object) -> int | None:
    text = str(value or "").strip().lower()
    if not text:
        return None
    match = DURATION_HOURS_RE.fullmatch(text)
    if match and (match.group(1) or match.group(2)):
        minutes = float(match.group(1) or 0) * 60 + float(match.group(2) or 0)
        return max(1, round(minutes)) if minutes <= 24 * 60 else None
    parts = text.split(":")
    if len(parts) in (2, 3) and all(part.isdigit() for part in parts):
        numbers = [int(part) for part in parts]
        seconds = numbers[0] * 60 + numbers[1] if len(numbers) == 2 else numbers[0] * 3600 + numbers[1] * 60 + numbers[2]
        minutes = max(1, round(seconds / 60))
        return minutes if minutes <= 24 * 60 else None
    return None


def normalize_tags(raw_tags: object) -> list[dict]:
    if not isinstance(raw_tags, list):
        return []
    tags: list[dict] = []
    for item in raw_tags[:40]:
        if isinstance(item, dict) and item.get("name"):
            tags.append({"name": str(item["name"]), "count": int(item.get("count") or 0)})
        elif isinstance(item, str):
            tags.append({"name": item, "count": 0})
    return tags


def favorite_total(value: object) -> int:
    if not isinstance(value, dict):
        return 0
    return sum(int(count or 0) for count in value.values() if isinstance(count, (int, float)))


def read_lines(archive: zipfile.ZipFile, member: str):
    with archive.open(member) as raw, io.TextIOWrapper(raw, encoding="utf-8") as stream:
        for line in stream:
            if line.strip():
                yield json.loads(line)


def import_archive(archive_path: Path, database_path: Path, archive_date: str) -> None:
    active_sidecars = [
        sidecar for sidecar in (Path(str(database_path) + "-wal"), Path(str(database_path) + "-shm"))
        if sidecar.exists()
    ]
    if database_path.name == "bangumi.db" and active_sidecars:
        raise RuntimeError(
            "Refusing to replace the live WAL database; build data/bangumi.next.db and run data:deploy"
        )
    temporary = database_path.with_suffix(".building.db")
    for stale in (temporary, Path(str(temporary) + "-wal"), Path(str(temporary) + "-shm")):
        stale.unlink(missing_ok=True)

    connection = sqlite3.connect(temporary)
    connection.executescript((ROOT / "src/lib/schema.sql").read_text(encoding="utf-8"))
    connection.execute("PRAGMA journal_mode = WAL")
    connection.execute("PRAGMA synchronous = OFF")
    connection.execute("PRAGMA cache_size = -262144")

    insert_subject = connection.cursor()
    insert_fts = connection.cursor()
    anime_ids: set[int] = set()
    inserted = 0
    started = time.monotonic()

    with zipfile.ZipFile(archive_path) as archive:
        print("Importing anime subjects...", flush=True)
        connection.execute("BEGIN")
        for item in read_lines(archive, "subject.jsonlines"):
            if item.get("type") != 2:
                continue

            subject_id = int(item["id"])
            anime_ids.add(subject_id)
            tags = normalize_tags(item.get("tags"))
            meta_tags = [str(tag) for tag in (item.get("meta_tags") or []) if tag]
            infobox = str(item.get("infobox") or "")
            date = str(item.get("date") or "") or None
            year = int(date[:4]) if date and re.match(r"^\d{4}", date) else None
            score_details = item.get("score_details") or {}
            votes = sum(int(value or 0) for value in score_details.values())
            search_tags = " ".join(
                [tag["name"] for tag in tags] + meta_tags + INFOBOX_FIELDS_RE.findall(infobox)
            )

            insert_subject.execute(
                """
                INSERT INTO subjects (
                  id, name, name_cn, summary, date, end_date, year, platform, score, rank, votes,
                  favorite, episode_count, tags_json, meta_tags_json, infobox, nsfw
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    subject_id,
                    str(item.get("name") or ""),
                    str(item.get("name_cn") or ""),
                    str(item.get("summary") or ""),
                    date,
                    parse_end_date(infobox),
                    year,
                    PLATFORMS.get(int(item.get("platform") or 0), "其他"),
                    float(item.get("score") or 0),
                    int(item.get("rank") or 0),
                    votes,
                    favorite_total(item.get("favorite")),
                    parse_episode_count(infobox),
                    json.dumps(tags, ensure_ascii=False, separators=(",", ":")),
                    json.dumps(meta_tags, ensure_ascii=False, separators=(",", ":")),
                    infobox,
                    1 if item.get("nsfw") else 0,
                ),
            )
            insert_fts.execute(
                "INSERT INTO subject_fts(rowid, name, name_cn, summary, tags) VALUES (?, ?, ?, ?, ?)",
                (
                    subject_id,
                    str(item.get("name") or ""),
                    str(item.get("name_cn") or ""),
                    str(item.get("summary") or ""),
                    search_tags,
                ),
            )
            inserted += 1
            if inserted % 10000 == 0:
                connection.commit()
                connection.execute("BEGIN")
                print(f"  {inserted:,} subjects", flush=True)
        connection.commit()

        print("Importing anime episodes...", flush=True)
        episode_counts: dict[int, int] = {}
        episode_batch: list[tuple[int, int, int, float, str, str, str | None, int | None, str, str]] = []
        imported_episodes = 0
        for episode in read_lines(archive, "episode.jsonlines"):
            subject_id = int(episode.get("subject_id") or 0)
            if subject_id not in anime_ids:
                continue
            episode_type = int(episode.get("type") or 0)
            if episode_type == 0:
                episode_counts[subject_id] = episode_counts.get(subject_id, 0) + 1
            episode_batch.append(
                (
                    int(episode.get("id") or 0),
                    subject_id,
                    episode_type,
                    float(episode.get("sort") or 0),
                    str(episode.get("name") or ""),
                    str(episode.get("name_cn") or ""),
                    normalize_airdate(episode.get("airdate")),
                    parse_duration_minutes(episode.get("duration")),
                    str(episode.get("description") or ""),
                    archive_date,
                )
            )
            if len(episode_batch) >= 10000:
                connection.executemany(
                    "INSERT OR REPLACE INTO episodes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    episode_batch,
                )
                imported_episodes += len(episode_batch)
                episode_batch.clear()
                if imported_episodes % 100000 == 0:
                    connection.commit()
                    print(f"  {imported_episodes:,} episodes", flush=True)
        if episode_batch:
            connection.executemany(
                "INSERT OR REPLACE INTO episodes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                episode_batch,
            )
            imported_episodes += len(episode_batch)
        connection.executemany(
            "UPDATE subjects SET episode_count = ? WHERE id = ? AND episode_count IS NULL",
            ((count, subject_id) for subject_id, count in episode_counts.items()),
        )
        connection.commit()
        print(f"  {imported_episodes:,} episodes imported", flush=True)

        print("Importing anime relations...", flush=True)
        relation_batch: list[tuple[int, int, str, int]] = []
        for relation in read_lines(archive, "subject-relations.jsonlines"):
            subject_id = int(relation.get("subject_id") or 0)
            related_id = int(relation.get("related_subject_id") or 0)
            if subject_id in anime_ids and related_id in anime_ids:
                relation_batch.append(
                    (
                        subject_id,
                        related_id,
                        str(relation.get("relation_type") or ""),
                        int(relation.get("order") or 0),
                    )
                )
            if len(relation_batch) >= 10000:
                connection.executemany(
                    "INSERT OR IGNORE INTO subject_relations VALUES (?, ?, ?, ?)", relation_batch
                )
                relation_batch.clear()
        if relation_batch:
            connection.executemany(
                "INSERT OR IGNORE INTO subject_relations VALUES (?, ?, ?, ?)", relation_batch
            )

    connection.executemany(
        "INSERT OR REPLACE INTO metadata(key, value) VALUES (?, ?)",
        [
            ("archive_date", archive_date),
            ("archive_file", archive_path.name),
            ("subject_count", str(inserted)),
            ("episode_count", str(imported_episodes)),
            ("imported_at", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())),
        ],
    )
    connection.execute("PRAGMA optimize")
    connection.commit()
    connection.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
    connection.close()
    if integrity != "ok":
        temporary.unlink(missing_ok=True)
        raise RuntimeError(f"Database integrity check failed: {integrity}")

    database_path.parent.mkdir(parents=True, exist_ok=True)
    temporary.replace(database_path)
    elapsed = time.monotonic() - started
    print(f"Imported {inserted:,} anime subjects into {database_path} in {elapsed:.1f}s", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", type=Path, help="Use an existing Archive zip")
    parser.add_argument("--archive-date", help="Archive date for an explicitly supplied historical zip (YYYY-MM-DD)")
    parser.add_argument("--database", type=Path, default=DATA_DIR / "bangumi.db")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    latest = fetch_json(LATEST_URL)
    url = latest["browser_download_url"]
    expected_digest = str(latest.get("digest") or "").removeprefix("sha256:")
    archive_path = args.archive or DATA_DIR / "bangumi-archive.zip"

    if not archive_path.exists():
        download(url, archive_path)
    actual_digest = sha256(archive_path) if expected_digest else ""
    if expected_digest:
        if actual_digest != expected_digest:
            if args.archive:
                if not args.archive_date or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.archive_date):
                    raise RuntimeError(
                        "Explicit archive differs from latest; provide its date with --archive-date YYYY-MM-DD"
                    )
                print("Explicit historical archive differs from latest; using the supplied archive date.", flush=True)
            else:
                print("Local Archive is outdated; downloading the latest release.", flush=True)
                download(url, archive_path)
                actual_digest = sha256(archive_path)
                if actual_digest != expected_digest:
                    raise RuntimeError(
                        f"Archive checksum mismatch after download: expected {expected_digest}, got {actual_digest}"
                    )
                print("Archive checksum verified.", flush=True)
        else:
            print("Archive checksum verified.", flush=True)

    created_at = str(latest.get("created_at") or "")
    archive_date = args.archive_date or created_at[:10] or archive_path.stem
    import_archive(archive_path, args.database, archive_date)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("Cancelled", file=sys.stderr)
        raise SystemExit(130)
