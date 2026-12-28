#!/usr/bin/env python3
"""Check data/focus.json against the schema the Today widget expects.

Usage: python3 scripts/validate_focus.py [path]   (exit code 1 on problems)
"""
import json
import re
import sys

path = sys.argv[1] if len(sys.argv) > 1 else "data/focus.json"
errors = []

try:
    data = json.load(open(path))
except Exception as e:  # noqa: BLE001
    sys.exit(f"{path}: not valid JSON: {e}")

def err(msg):
    errors.append(msg)

if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", str(data.get("updated_at", ""))):
    err("updated_at must be UTC ISO like 2026-12-28T05:30:00Z")
if len(data.get("headline", "")) > 140:
    err("headline longer than 140 chars")

items = data.get("items")
if not isinstance(items, list) or not items:
    err("items must be a non-empty list")
    items = []

ids = set()
for i, it in enumerate(items):
    tag = f"items[{i}] ({it.get('id')})"
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{2,60}", str(it.get("id", ""))):
        err(f"{tag}: id must be a lowercase slug")
    if it.get("id") in ids:
        err(f"{tag}: duplicate id")
    ids.add(it.get("id"))
    if it.get("kind") not in ("deadline", "task", "prep"):
        err(f"{tag}: kind must be deadline|task|prep")
    if not it.get("title") or len(it["title"]) > 40:
        err(f"{tag}: title required, max 40 chars")
    if len(it.get("detail", "")) > 140:
        err(f"{tag}: detail max 140 chars")
    due = it.get("due")
    if due is not None and not re.fullmatch(r"\d{4}-\d\d-\d\d", str(due)):
        err(f"{tag}: due must be YYYY-MM-DD or null")
    if it.get("due_time") is not None and not re.fullmatch(r"\d\d:\d\d", str(it["due_time"])):
        err(f"{tag}: due_time must be HH:MM")
    if it.get("importance") not in ("high", "medium", "low"):
        err(f"{tag}: importance must be high|medium|low")
    if it.get("source") not in ("plaud", "calendar"):
        err(f"{tag}: source must be plaud|calendar")
    m = it.get("meeting")
    if m is not None and not (isinstance(m, dict) and m.get("title") and m.get("start")):
        err(f"{tag}: meeting must be null or {{title, start}}")

if errors:
    print("\n".join(errors))
    sys.exit(1)
print(f"OK: {len(items)} items")
