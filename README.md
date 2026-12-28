# iPhone widgets

This repo has two Scriptable widgets: **Today** (below) and **Villas Today** (Hospitable, further down).

# Today — meetings, tasks and deadlines

One up-to-date list for the day, ranked by date:

* **Meetings**: read live from the iPhone Calendar (Google, iCloud or Exchange synced to the phone). Tap a meeting to open it in Calendar.
* **Tasks and deadlines** from your **Plaud** recordings and Google Calendar: payments, contract steps and preparation for upcoming meetings. A Claude scheduled task rebuilds `data/focus.json` twice a day.
* **Ranking by date**: overdue, then today, tomorrow, this week, later and no date. High importance ranks higher. The widget re-ranks every time it refreshes, so things move up as their date gets closer, even on days with no new recordings.
* **✓ Done button**: tap ✓ next to an item and confirm. It disappears and the next priority moves up; Scriptable tells you what's next. On the small widget, tap the whole widget. Ticked items are remembered on the phone (in iCloud when available). To bring one back, run the script and choose **Restore a ticked item**.

Colour bar: red = overdue or today, orange = within 2 days, yellow = this week, green = later, grey = no date, blue = meeting.

```
┌──────────────────────────────────────────┐
│ Monday 28 Dec                    4 today │
│ ▌📅 IN 30 MIN                            │
│ ▌Contractor meeting 2 pm              ◯ │
│ ▌🚩 THU                                  │
│ ▌Arrange Horizon 3 funds & loan       ◯ │
│ ▌📄 THU 13:00                            │
│ ▌Review Horizon 3 guarantee clause    ◯ │
└──────────────────────────────────────────┘
```

| Size | Shows |
|---|---|
| Small | The single most pressing item (a meeting within 2 hours, otherwise the top task). Tap = done. |
| Medium | Next meeting + top 2 tasks, each with ✓ |
| Large | Headline, next meetings today + top tasks with details, each with ✓ |

## How it works

```
Plaud recordings ─┐
Google Calendar ──┴─► Claude scheduled task (2× daily) ──► data/focus.json
                                                               │
iPhone Calendar (live) ─────────────────────► Scriptable widget ◄┘  ← ticks stored on phone
```

* `widget/MeetingNotesWidget.js`: the widget (same file as the old Meeting Notes widget, so updating it is a paste-over).
* `data/focus.json`: tasks and deadlines. `scripts/FOCUS_REFRESH.md` is the procedure the scheduled task follows, and `scripts/validate_focus.py` checks the file.

## Setup on the iPhone

1. Install **Scriptable** from the App Store.
2. **GitHub token** (skip if you already saved one for the old widget): GitHub → Settings → Developer settings → Fine-grained tokens → *Generate new token*. Repository access: **only `office820/23`**. Permissions: **Contents → Read-only**.
3. In Scriptable, open your existing `Meeting Notes` script (or create one), delete everything and paste the contents of `widget/MeetingNotesWidget.js`. Renaming the script is fine: the ✓ button uses whatever name the script has.
4. Tap ▶︎. Paste the token and tap **Save token** if needed. Allow Calendar access.
5. Add or keep the Scriptable widget on the home screen (medium or large is best), and set Script to this script.

After a tick, the widget usually updates as soon as you go back to the home screen. iOS sometimes takes a few minutes.

### Options (top of the script)

| Setting | Meaning |
|---|---|
| `calendars` | Only use these calendars, e.g. `["Work"]`. Empty = all. |
| `ignoreTitles` | Skip events whose title starts with these words (default: Focus, Blocked, Lunch, Golf). |
| `meetingDays` | How far ahead to look for meetings. |
| `branch` | The repo branch to read from. |

All-day events and declined meetings are skipped. When offline, the widget shows the last downloaded list.

## focus.json schema

```json
{
  "updated_at": "2026-12-28T05:30:00Z",
  "timezone": "Asia/Makassar",
  "headline": "One sentence: the most important thing to act on",
  "items": [
    {
      "id": "horizon3-guarantee-clause",
      "kind": "deadline | task | prep",
      "title": "≤ 40 chars",
      "detail": "≤ 140 chars",
      "due": "2026-12-31 or null",
      "due_time": "13:00 (optional)",
      "importance": "high | medium | low",
      "source": "plaud | calendar",
      "source_ref": "Recording name or event title",
      "meeting": { "title": "Related meeting", "start": "2026-12-31T13:00:00+08:00" }
    }
  ]
}
```

Keep an item's `id` the same when you edit it by hand. The phone remembers ticked items by `id`.

---

# Villas Today — Hospitable widget

`widget/HospitableWidget.js` shows how the portfolio is doing today:

* **KPIs:** occupancy today, next 7 days, next 30 days and last 30 days (green ≥ 70%, orange ≥ 40%, red below 40%), ADR and RevPAR for the last 30 days, check-ins and check-outs today, and bookings made in the last 24 hours.
* **Empty today:** each villa that has no guest and isn't blocked, with **how many days it has been empty**, **today's rate** and when the next guest arrives. Villas that have been empty longest come first. The dot shows how long: red for 14+ days, orange for 5+, green for less.
* **Low booking volume:** villas below 40% occupancy for the next 30 days, lowest first, with last-30-day occupancy for comparison. Villas blocked today are hidden from this list (set `hideBlockedFromLowVolume`).

| Size | Shows |
|---|---|
| Small | Occupancy today, villa counts, next 30 days, ADR, check-ins and check-outs |
| Medium | 4 KPI tiles and the top 3 empty villas |
| Large | 8 KPI tiles, the top 6 empty villas and the top 4 low-volume villas |

**Setup:** add it in Scriptable the same way as the Today widget. It uses the **same GitHub token**: if you already saved one, just run it and pick a preview. Tapping the widget opens the Hospitable calendar.

**Data:** a Claude scheduled task rebuilds `data/hospitable-summary.json` from Hospitable following `scripts/HOSPITABLE_REFRESH.md`. The numbers are worked out by `scripts/build_hospitable_summary.py`.

How the numbers are calculated:
* Occupancy = booked nights ÷ (number of listings × days). Every listed Hospitable listing counts, including blocked ones.
* "Days empty" counts from the last checkout. If there was no stay in the last 90 days, it shows "no stay 90d+".
* ADR = accommodation revenue to the host ÷ booked nights in the last 30 days. Each stay's revenue is spread evenly over its nights.
* Today's rate is the price in the Hospitable calendar for tonight.
