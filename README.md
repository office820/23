# Next Meeting + Important Notes — iPhone widget

A home-screen widget that shows:

1. **Your next meeting**: title, time, location and a countdown ("in 25 min" / "Happening now"). It reads straight from the iPhone Calendar, so any calendar synced to the phone (Google, iCloud, Exchange) works. Tapping the widget opens that meeting in Calendar.
2. **A summary of your latest important notes**, taken from your **Plaud** recordings. Each note gets a colored dot for importance (red = high, yellow = medium, green = low). The large widget also lists your open action items.

```
┌──────────────────────────────────────────┐
│ 📅 NEXT · IN 25 MIN                       │
│ Horizon 3 contract call                   │
│ 14:00 – 14:30 · Zoom                      │
│ ───────────────────────────────────────── │
│ 📝 IMPORTANT NOTES                        │
│ ● Horizon 3 contract review               │
│   Asked for a completion guarantee and…   │
│ ● Rheingolf Salon offer                   │
│   Salon 29 Jan, 4 stands left…            │
└──────────────────────────────────────────┘
```

## How it works

```
Plaud recordings ──► daily Claude scheduled task ──► data/notes-summary.json (this repo)
                                                              │
iPhone Calendar ─────────────────────────────► Scriptable widget ◄┘
```

* `widget/MeetingNotesWidget.js`: the Scriptable widget.
* `data/notes-summary.json`: the notes summary the widget shows. A Claude scheduled task rewrites it from your Plaud recordings (prompt below). You can also edit it by hand.

## Setup on the iPhone (about 5 minutes)

1. Install **Scriptable** (free) from the App Store.
2. **Create a GitHub token** so the widget can read this private repo:
   GitHub → Settings → Developer settings → Fine-grained tokens → *Generate new token*
   * Repository access: **Only select repositories → `office820/23`**
   * Permissions: **Contents → Read-only** (nothing else)
3. In Scriptable, tap **+**, name the script `Meeting Notes`, and paste the contents of `widget/MeetingNotesWidget.js`.
4. Tap ▶︎ to run it. Paste the token and tap **Save token**. The token goes into the iOS Keychain, not into the script. Allow Calendar access when iOS asks.
5. Long-press the home screen → **+** → **Scriptable** → choose **Medium** or **Large** → *Add Widget*. Long-press the widget → **Edit Widget** → Script: `Meeting Notes`.

### Options (top of the script)

| Setting | Meaning |
|---|---|
| `calendars` | Only use these calendars, e.g. `["Work"]`. Leave empty to use all of them. |
| `ignoreTitles` | Skip events whose title starts with these words (e.g. "Focus", "Lunch"). |
| `lookAheadDays` | How far ahead to look for the next meeting. |
| `branch` | The repo branch to read the notes from. Change this to `main` after merging. |

All-day events and meetings you declined are skipped automatically. If the phone is offline, the widget shows the last notes it downloaded.

## Keeping the notes up to date (Claude scheduled task)

Run this prompt on a schedule (for example, weekdays at 7:00 and 13:00) in a Claude Code session that has this repo and the Plaud connector:

> Using the Plaud connector, list my recordings from the last 14 days. Read the summary note of each recording that has one, and skip short untitled clips. Pick the 4 most important for me as the client/owner: contracts, payments, deadlines and decisions rank above general discussion. Write `data/notes-summary.json` in the existing schema: `updated_at` (current UTC ISO time), `source`, `headline` (one sentence: the single most important thing to act on), and `notes[]` with `title` (≤ 35 chars), `date` (YYYY-MM-DD), `importance` (high|medium|low), `summary` (≤ 200 chars, in English) and `actions` (≤ 3 of MY open action items, each ≤ 50 chars). Commit it with the message "Update notes summary" and push it to the branch the widget reads.

## Notes JSON schema

```json
{
  "updated_at": "2026-12-18T10:00:00Z",
  "source": "Plaud",
  "headline": "One-sentence top priority",
  "notes": [
    {
      "title": "Short title",
      "date": "2026-12-18",
      "importance": "high",
      "summary": "Two-line summary…",
      "actions": ["Action 1", "Action 2"]
    }
  ]
}
```
