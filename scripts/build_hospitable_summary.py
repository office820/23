#!/usr/bin/env python3
"""Build data/hospitable-summary.json for the iPhone Hospitable widget.

Inputs are raw JSON responses from the Hospitable MCP tools:
  --properties  FILE      get-properties response (per_page=100)
  --reservations FILE...  get-reservations pages (status=accepted,
                          date_query=checkout, include=properties,financials)
  --rates FILE            optional {property_id: nightly_rate_today_IDR} for
                          villas that are empty today (from get-property-calendar)
  --blocked FILE          optional [property_id, ...] closed/blocked today
  --today YYYY-MM-DD      defaults to today in Bali (UTC+8)
  --listings FILE         which listings count as live villas (merge duplicates,
                          exclude inactive); default data/hospitable-listings.json
"""
import argparse, datetime as dt, json, sys

BALI = dt.timezone(dt.timedelta(hours=8))
LOW_OCC_THRESHOLD = 0.40   # next-30-day occupancy below this = "low booking volume"
LOOKBACK_LIMIT = 90


def d(s):
    return dt.date.fromisoformat(s[:10])


def nights_in(arr, dep, start, end):
    """Nights of stay [arr, dep) that fall inside [start, end)."""
    lo, hi = max(arr, start), min(dep, end)
    return max(0, (hi - lo).days)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--properties", required=True)
    ap.add_argument("--reservations", nargs="+", required=True)
    ap.add_argument("--rates")
    ap.add_argument("--blocked")
    ap.add_argument("--today")
    ap.add_argument("--listings", default="data/hospitable-listings.json")
    ap.add_argument("--out", default="data/hospitable-summary.json")
    a = ap.parse_args()

    today = d(a.today) if a.today else dt.datetime.now(BALI).date()
    now_utc = dt.datetime.now(dt.timezone.utc)

    props = {p["id"]: p for p in json.load(open(a.properties))["data"] if p.get("listed", True)}
    rates = json.load(open(a.rates)) if a.rates else {}
    blocked = set(json.load(open(a.blocked))) if a.blocked else set()

    # --- which listings are live villas -------------------------------------
    try:
        cfg = json.load(open(a.listings))
    except FileNotFoundError:
        cfg = {}
    clean = lambda m: {k: v for k, v in (m or {}).items() if not k.startswith("_")}
    merge, exclude, keep = clean(cfg.get("merge")), clean(cfg.get("exclude")), clean(cfg.get("always_include"))
    alias = {dup: prim for prim, dups in merge.items() for dup in dups if prim in props}
    excluded = []
    def drop(pid, reason):
        if pid in props and pid not in keep:
            excluded.append({"id": pid, "name": props[pid]["name"], "reason": reason})
            del props[pid]
    for dup, prim in alias.items():
        drop(dup, f"duplicate listing of {props[prim]['name']}")
    for pid, reason in exclude.items():
        drop(pid, reason)
    if cfg.get("auto_exclude_parent_listings", True):
        for pid in [k for k, p in props.items() if (p.get("parent_child") or {}).get("type") == "parent"]:
            drop(pid, "combined listing of villas already counted")

    stays = {pid: [] for pid in props}
    seen = set()
    for f in a.reservations:
        for r in json.load(open(f))["data"]:
            if r["id"] in seen or r.get("status") != "accepted":
                continue
            seen.add(r["id"])
            for p in r.get("properties") or []:
                pid = alias.get(p["id"], p["id"])
                if pid in stays:
                    rev = (((r.get("financials") or {}).get("host") or {}).get("revenue") or {}).get("amount")
                    stays[pid].append({
                        "arr": d(r["arrival_date"]), "dep": d(r["departure_date"]),
                        "nights": r.get("nights") or 0,
                        "revenue": (rev or 0) / 100,
                        "booked": r.get("booking_date"),
                        "platform": r.get("platform"),
                    })

    if cfg.get("auto_exclude_no_bookings", True):
        for pid in [k for k, v in stays.items() if not v]:
            drop(pid, "no bookings in the last 90 / next 130 days")
            del stays[pid]

    t7, t30 = today + dt.timedelta(days=7), today + dt.timedelta(days=30)
    p30 = today - dt.timedelta(days=30)
    villas = []
    port = dict(occ_today=0, ci=0, co=0, n7=0, n30=0, l30=0, rev_l30=0.0, rev_n30=0.0, new24=0)

    for pid, p in props.items():
        s = sorted(stays[pid], key=lambda x: x["arr"])
        cur = next((x for x in s if x["arr"] <= today < x["dep"]), None)
        ci = any(x["arr"] == today for x in s)
        co = any(x["dep"] == today for x in s)
        n7 = sum(nights_in(x["arr"], x["dep"], today, t7) for x in s)
        n30 = sum(nights_in(x["arr"], x["dep"], today, t30) for x in s)
        l30 = sum(nights_in(x["arr"], x["dep"], p30, today) for x in s)
        rev_l30 = sum(x["revenue"] * nights_in(x["arr"], x["dep"], p30, today) / x["nights"] for x in s if x["nights"])
        rev_n30 = sum(x["revenue"] * nights_in(x["arr"], x["dep"], today, t30) / x["nights"] for x in s if x["nights"])
        new24 = sum(1 for x in s if x["booked"] and now_utc - dt.datetime.fromisoformat(x["booked"].replace("Z", "+00:00")) < dt.timedelta(hours=24))

        port["occ_today"] += 1 if cur else 0
        port["ci"] += ci; port["co"] += co
        port["n7"] += n7; port["n30"] += n30; port["l30"] += l30
        port["rev_l30"] += rev_l30; port["rev_n30"] += rev_n30; port["new24"] += new24

        v = {
            "id": pid,
            "name": p["name"],
            "bedrooms": (p.get("capacity") or {}).get("bedrooms"),
            "status": "occupied" if cur else ("blocked" if pid in blocked else "empty"),
            "checkin_today": ci,
            "checkout_today": co,
            "occ_next7": round(n7 / 7, 2),
            "occ_next30": round(n30 / 30, 2),
            "occ_last30": round(l30 / 30, 2),
            "adr_last30": round(rev_l30 / l30) if l30 else None,
        }
        if not cur:
            past = [x["dep"] for x in s if x["dep"] <= today]
            v["empty_since"] = max(past).isoformat() if past else None
            v["days_empty"] = (today - max(past)).days if past else None   # None = 90+ days
            fut = [x["arr"] for x in s if x["arr"] >= today]
            v["next_checkin"] = min(fut).isoformat() if fut else None
            v["days_until_next"] = (min(fut) - today).days if fut else None
            v["rate_today"] = rates.get(pid)
        else:
            v["checkout"] = cur["dep"].isoformat()
        villas.append(v)

    n = len(villas)
    empty = [v for v in villas if v["status"] == "empty"]
    bookable_rates = [v["rate_today"] for v in empty if v.get("rate_today")]
    empty.sort(key=lambda v: (-(v["days_empty"] if v["days_empty"] is not None else 999), v["name"]))
    low = [v for v in villas if v["occ_next30"] < LOW_OCC_THRESHOLD]
    low.sort(key=lambda v: (v["occ_next30"], v["name"]))

    out = {
        "updated_at": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "date": today.isoformat(),
        "currency": "IDR",
        "kpis": {
            "villas": n,
            "occupied_today": port["occ_today"],
            "empty_today": len(empty),
            "blocked_today": sum(1 for v in villas if v["status"] == "blocked"),
            "occupancy_today": round(port["occ_today"] / n, 3),
            "occupancy_next7": round(port["n7"] / (n * 7), 3),
            "occupancy_next30": round(port["n30"] / (n * 30), 3),
            "occupancy_last30": round(port["l30"] / (n * 30), 3),
            "adr_last30": round(port["rev_l30"] / port["l30"]) if port["l30"] else None,
            "revpar_last30": round(port["rev_l30"] / (n * 30)),
            "revenue_last30": round(port["rev_l30"]),
            "revenue_on_books_next30": round(port["rev_n30"]),
            "checkins_today": port["ci"],
            "checkouts_today": port["co"],
            "new_bookings_24h": port["new24"],
            "low_volume_count": len(low),
            "avg_rate_empty_today": round(sum(bookable_rates) / len(bookable_rates)) if bookable_rates else None,
            "unsold_value_today": round(sum(bookable_rates)),
        },
        "empty_today": [{k: v[k] for k in ("name", "days_empty", "empty_since", "rate_today", "next_checkin", "days_until_next", "occ_next30")} for v in empty],
        "blocked_today": [{"name": v["name"], "rate_today": v["rate_today"], "next_checkin": v["next_checkin"]} for v in villas if v["status"] == "blocked"],
        "low_volume": [{k: v[k] for k in ("name", "occ_next30", "occ_last30", "status")} for v in low],
        "villas": villas,
        "excluded_listings": excluded,
    }
    json.dump(out, open(a.out, "w"), indent=1, ensure_ascii=False)
    k = out["kpis"]
    print(f"{today}: {k['occupied_today']}/{n} occupied ({k['occupancy_today']:.0%}), "
          f"{len(excluded)} listings excluded, {k['empty_today']} empty, {k['blocked_today']} blocked, next30 {k['occupancy_next30']:.0%}, low-volume {len(low)}")
    print("NOT_OCCUPIED_IDS=" + json.dumps([v["id"] for v in villas if v["status"] != "occupied"]))


if __name__ == "__main__":
    main()
