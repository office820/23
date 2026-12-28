# Refreshing data/focus.json (Today widget)

The widget shows your live meetings straight from the iPhone calendar, plus the
tasks and deadlines in `data/focus.json`. It re-ranks everything by date every
time it refreshes, and items you tick ✓ on the phone are hidden there. A Claude
session rebuilds the file with these steps. "Today" is the date in Bali (UTC+8).

1. **Recordings**: Plaud `list_files` for the last 21 days. Read the summary
   (`get_note`, `note_index` 0) of each recording; skip untitled clips under
   ~2 minutes.
2. **Calendar**: Google Calendar `list_events` from today to today + 21 days,
   `orderBy=startTime`.
3. **Build items**: only things that are *your* open actions or dates that
   matter to you as client/owner.
   * `deadline`: a payment, filing or due date stated in a recording or calendar
     (all-day events or titles with deadline/due/payment/expiry).
   * `prep`: one of your actions from a recording that relates to an upcoming
     calendar meeting (same project, person or place). Set `due`/`due_time` to
     that meeting's start and fill `meeting`.
   * `task`: any other open action of yours. `due` = a date stated in the note,
     otherwise `null`.
   * Never invent dates. Relative dates ("by Thursday", "first week of January")
     are resolved against the recording date. Leave out items whose date passed
     more than 14 days ago unless they are still clearly open.
4. **Keep ids stable**: reuse the `id` of an item already in the current file
   when it is the same action, even if wording or date changes; the phone
   remembers ticked items by id. New items get a new lowercase slug
   (`project-short-action`). Drop items that a newer recording says are done.
5. **Fields**: see the current file. title ≤ 40 chars, detail ≤ 140 chars
   (English, facts from the source only), importance high|medium|low
   (contracts, payments, legal and deadlines rank high), `source` plaud|calendar,
   `source_ref` = recording name or event title. Sort by due date, nulls last.
   `headline` = one sentence (≤ 140 chars) on the most important thing to act on.
6. **Validate**: `python3 scripts/validate_focus.py` must print `OK`.
7. **Commit** only if items or headline changed (ignore `updated_at`):
   message "Update focus", push to the branch the widget reads.
