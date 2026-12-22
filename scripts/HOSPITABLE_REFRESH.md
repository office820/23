# Refreshing data/hospitable-summary.json

The steps a Claude session follows, using the Hospitable connector:

1. **Properties**: call `get-properties` with `per_page=100`. The result is saved to a file because it's large. Note that file's path.
2. **Reservations**: call `get-reservations` with all property IDs and these settings: `status=["accepted"]`, `date_query="checkout"`, `start_date` = today − 90 days, `end_date` = today + 130 days, `include="properties,financials"`, `per_page=100`. Fetch every page (`meta.last_page`) and note each saved file's path.
3. **First pass**: run
   `python3 scripts/build_hospitable_summary.py --properties P --reservations R1 R2 ...`
   It prints `NOT_OCCUPIED_IDS=[...]`.
4. **Today's rate and blocks**: for each of those IDs, call `get-property-calendar` with `start_date` = `end_date` = today. Write:
   * a rates file: `{id: price.amount / 100}`
   * a blocked file: `[ids whose status.available is false]`
5. **Final pass**: run the script again with `--rates RATES --blocked BLOCKED`, then commit `data/hospitable-summary.json` with the message "Update Hospitable summary" and push it to the branch the widget reads.

**Live listings**: the script reads `data/hospitable-listings.json` automatically. It merges duplicate listings of the same villa, drops combined parent listings and listings with no bookings, and applies the manual exclude/always-include lists. Edit that file to change which villas count; the widget needs no change.

"Today" means the current date in Bali (UTC+8). Rates are in IDR.
