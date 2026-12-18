// Variables used by Scriptable.
// These must be at the top of the file. Do not edit.
// icon-color: teal; icon-glyph: home;

/**
 * Hospitable portfolio widget for Scriptable (iOS).
 *
 * Shows today's performance across all villas:
 *  - KPIs: occupancy today / next 7 / next 30 days / last 30 days, ADR,
 *    RevPAR, check-ins & check-outs today, new bookings in 24h
 *  - Villas empty today: how many days they've been empty and today's rate
 *  - Villas with low booking volume (lowest occupancy, next 30 days)
 *
 * Data: data/hospitable-summary.json in your GitHub repo, refreshed by a
 * Claude scheduled task from Hospitable. Uses the same GitHub token as the
 * Meeting Notes widget (saved once, shared via the iOS Keychain).
 */

// ───────────────────────── Settings ─────────────────────────
const CONFIG = {
  repo: "office820/23",
  branch: "claude/awesome-dijkstra-79c8cu",
  dataPath: "data/hospitable-summary.json",
  keychainKey: "meeting_notes_widget_github_token", // shared with the notes widget
  openURL: "https://my.hospitable.com/calendar",
  hideBlockedFromLowVolume: true, // owner blocks / inactive listings aren't a sales problem
  refreshMinutes: 30,
};

// ───────────────────────── Colours ──────────────────────────
const C = {
  bg: Color.dynamic(new Color("#FFFFFF"), new Color("#1C1C1E")),
  card: Color.dynamic(new Color("#F2F2F7"), new Color("#2C2C2E")),
  text: Color.dynamic(new Color("#111111"), new Color("#F2F2F7")),
  sub: Color.dynamic(new Color("#6B6B70"), new Color("#A1A1A6")),
  accent: new Color("#0FA3A3"),
  good: new Color("#30D158"),
  warn: new Color("#FF9F0A"),
  bad: new Color("#FF453A"),
};

// ───────────────────────── Data ─────────────────────────────
const fm = FileManager.local();
const cachePath = fm.joinPath(fm.documentsDirectory(), "hospitable-widget-cache.json");

async function loadData() {
  const token = Keychain.contains(CONFIG.keychainKey) ? Keychain.get(CONFIG.keychainKey) : null;
  const url = `https://api.github.com/repos/${CONFIG.repo}/contents/${CONFIG.dataPath}?ref=${encodeURIComponent(CONFIG.branch)}`;
  try {
    const req = new Request(url);
    req.headers = {
      Accept: "application/vnd.github.raw+json",
      "User-Agent": "scriptable-hospitable-widget",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    req.timeoutInterval = 10;
    const raw = await req.loadString();
    const data = JSON.parse(raw);
    if (!data.kpis) throw new Error(data.message || "Unexpected response");
    fm.writeString(cachePath, raw);
    return { data, stale: false };
  } catch (e) {
    if (fm.fileExists(cachePath)) return { data: JSON.parse(fm.readString(cachePath)), stale: true };
    return { data: null, error: token ? String(e.message || e) : "Open the script in Scriptable to add your GitHub token." };
  }
}

// ───────────────────────── Helpers ──────────────────────────
const pct = x => (x == null ? "–" : `${Math.round(x * 100)}%`);
function idr(n) {
  if (n == null) return "–";
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  return `${Math.round(n / 1e3)}k`;
}
const occColor = x => (x >= 0.7 ? C.good : x >= 0.4 ? C.warn : C.bad);
function shortName(n) {
  return n.replace(/^Villa\s+/i, "").replace(/\s*[-|–].*$/, "").trim();
}
function emptyLabel(v) {
  if (v.days_empty == null) return "no stay 90d+";
  if (v.days_empty === 0) return "empty from today";
  return `${v.days_empty}d empty`;
}
function nextLabel(v) {
  if (v.days_until_next == null) return "no booking";
  if (v.days_until_next === 0) return "arrives today";
  return `next in ${v.days_until_next}d`;
}

function txt(stack, s, size, color, weight = "regular", lines = 1) {
  const t = stack.addText(String(s));
  t.font = weight === "bold" ? Font.boldSystemFont(size)
    : weight === "semibold" ? Font.semiboldSystemFont(size)
    : weight === "mono" ? Font.semiboldMonospacedSystemFont(size)
    : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.7;
  return t;
}

function header(w, data, stale) {
  const row = w.addStack();
  row.centerAlignContent();
  const img = row.addImage(SFSymbol.named("house.fill").image);
  img.imageSize = new Size(11, 11);
  img.tintColor = C.accent;
  row.addSpacer(4);
  txt(row, "VILLAS TODAY", 10, C.accent, "bold");
  row.addSpacer();
  const df = new DateFormatter();
  df.dateFormat = "d MMM HH:mm";
  txt(row, (stale ? "offline · " : "") + df.string(new Date(data.updated_at)), 9, C.sub);
}

function kpiTile(row, label, value, color, sub) {
  const t = row.addStack();
  t.layoutVertically();
  t.backgroundColor = C.card;
  t.cornerRadius = 8;
  t.setPadding(5, 7, 5, 7);
  txt(t, label, 8, C.sub, "semibold");
  txt(t, value, 15, color || C.text, "bold");
  if (sub) txt(t, sub, 8, C.sub);
  return t;
}

function kpiRow(w, items) {
  const row = w.addStack();
  items.forEach((it, i) => {
    kpiTile(row, ...it);
    if (i < items.length - 1) row.addSpacer(5);
  });
  return row;
}

function sectionTitle(w, s, n) {
  const r = w.addStack();
  txt(r, s.toUpperCase(), 9, C.sub, "bold");
  if (n != null) { r.addSpacer(4); txt(r, String(n), 9, C.accent, "bold"); }
}

function emptyRow(w, v, compact) {
  const r = w.addStack();
  r.centerAlignContent();
  const dot = r.addStack();
  dot.size = new Size(6, 6);
  dot.cornerRadius = 3;
  dot.backgroundColor = v.days_empty == null || v.days_empty >= 14 ? C.bad : v.days_empty >= 5 ? C.warn : C.good;
  r.addSpacer(5);
  txt(r, shortName(v.name), 11, C.text, "semibold");
  r.addSpacer(4);
  txt(r, emptyLabel(v), 10, C.sub);
  r.addSpacer();
  if (!compact) { txt(r, nextLabel(v), 9, C.sub); r.addSpacer(6); }
  txt(r, idr(v.rate_today), 11, C.text, "mono");
}

function lowRow(w, v) {
  const r = w.addStack();
  r.centerAlignContent();
  txt(r, shortName(v.name), 11, C.text);
  r.addSpacer();
  txt(r, `30d ${pct(v.occ_next30)}`, 10, occColor(v.occ_next30), "mono");
  r.addSpacer(6);
  txt(r, `last ${pct(v.occ_last30)}`, 9, C.sub);
}

// ───────────────────────── Layouts ──────────────────────────
function small(w, d) {
  const k = d.kpis;
  txt(w, "OCCUPANCY TODAY", 9, C.sub, "bold");
  txt(w, pct(k.occupancy_today), 34, occColor(k.occupancy_today), "bold");
  txt(w, `${k.occupied_today}/${k.villas} occupied`, 11, C.text, "semibold");
  w.addSpacer(4);
  txt(w, `${k.empty_today} empty · ${k.blocked_today} blocked`, 10, C.sub);
  txt(w, `Next 30d ${pct(k.occupancy_next30)} · ADR ${idr(k.adr_last30)}`, 10, C.sub);
  txt(w, `↘︎ ${k.checkins_today} in · ↗︎ ${k.checkouts_today} out`, 10, C.sub);
}

function medium(w, d) {
  const k = d.kpis;
  kpiRow(w, [
    [`TODAY ${k.occupied_today}/${k.villas}`, pct(k.occupancy_today), occColor(k.occupancy_today)],
    ["NEXT 7D", pct(k.occupancy_next7), occColor(k.occupancy_next7)],
    ["NEXT 30D", pct(k.occupancy_next30), occColor(k.occupancy_next30)],
    ["ADR 30D", idr(k.adr_last30)],
  ]);
  w.addSpacer(6);
  sectionTitle(w, "Empty today", k.empty_today);
  w.addSpacer(2);
  d.empty_today.slice(0, 3).forEach(v => { emptyRow(w, v, true); w.addSpacer(1); });
}

function large(w, d) {
  const k = d.kpis;
  kpiRow(w, [
    ["TODAY", pct(k.occupancy_today), occColor(k.occupancy_today), `${k.occupied_today}/${k.villas} occ.`],
    ["NEXT 7D", pct(k.occupancy_next7), occColor(k.occupancy_next7)],
    ["NEXT 30D", pct(k.occupancy_next30), occColor(k.occupancy_next30)],
    ["LAST 30D", pct(k.occupancy_last30), occColor(k.occupancy_last30)],
  ]);
  w.addSpacer(5);
  kpiRow(w, [
    ["ADR 30D", idr(k.adr_last30)],
    ["REVPAR", idr(k.revpar_last30)],
    ["IN / OUT", `${k.checkins_today} / ${k.checkouts_today}`],
    ["NEW 24H", String(k.new_bookings_24h), k.new_bookings_24h ? C.good : C.text],
  ]);
  w.addSpacer(8);

  sectionTitle(w, `Empty today · ${k.blocked_today} blocked`, k.empty_today);
  w.addSpacer(3);
  d.empty_today.slice(0, 6).forEach(v => { emptyRow(w, v, false); w.addSpacer(2); });
  if (d.empty_today.length > 6) txt(w, `+${d.empty_today.length - 6} more · avg rate ${idr(k.avg_rate_empty_today)}`, 9, C.sub);

  w.addSpacer(6);
  const low = d.low_volume.filter(v => !CONFIG.hideBlockedFromLowVolume || v.status !== "blocked");
  sectionTitle(w, "Low booking volume (next 30d)", low.length);
  w.addSpacer(3);
  low.slice(0, 4).forEach(v => { lowRow(w, v); w.addSpacer(2); });
}

async function buildWidget(size) {
  const { data, stale, error } = await loadData();
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.setPadding(12, 12, 12, 12);
  w.refreshAfterDate = new Date(Date.now() + CONFIG.refreshMinutes * 6e4);
  w.url = CONFIG.openURL;

  if (!data) {
    txt(w, "VILLAS TODAY", 10, C.accent, "bold");
    w.addSpacer(4);
    txt(w, error, 11, C.sub, "regular", 4);
    return w;
  }
  if (size !== "small") { header(w, data, stale); w.addSpacer(6); }
  if (size === "small") small(w, data);
  else if (size === "large") large(w, data);
  else medium(w, data);
  w.addSpacer();
  return w;
}

// ───────────────────────── Setup / entry ────────────────────
async function setup() {
  const a = new Alert();
  a.title = "Hospitable widget";
  a.message = Keychain.contains(CONFIG.keychainKey)
    ? "GitHub token found (shared with the Meeting Notes widget)."
    : "Paste a GitHub fine-grained token with read-only 'Contents' access to " + CONFIG.repo + ".";
  a.addSecureTextField("GitHub token (optional if already saved)", "");
  a.addAction("Preview small");
  a.addAction("Preview medium");
  a.addAction("Preview large");
  a.addCancelAction("Close");
  const i = await a.presentAlert();
  const tok = a.textFieldValue(0).trim();
  if (tok) Keychain.set(CONFIG.keychainKey, tok);
  if (i < 0) return;
  const size = ["small", "medium", "large"][i];
  const w = await buildWidget(size);
  if (size === "small") await w.presentSmall();
  else if (size === "large") await w.presentLarge();
  else await w.presentMedium();
}

if (config.runsInWidget) {
  const f = config.widgetFamily;
  Script.setWidget(await buildWidget(f === "small" ? "small" : f === "large" || f === "extraLarge" ? "large" : "medium"));
} else {
  await setup();
}
Script.complete();
