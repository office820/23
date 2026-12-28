// Variables used by Scriptable.
// These must be at the top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: check-circle;

/**
 * TODAY widget for Scriptable (iOS): meetings + tasks + deadlines, ranked by date.
 *
 * - Meetings: live from the iPhone Calendar (Google/iCloud/Exchange synced to the phone).
 * - Tasks & deadlines: data/focus.json in your GitHub repo. A Claude scheduled task
 *   rebuilds it twice a day from your Plaud recordings and Google Calendar.
 * - Ranking is recalculated every refresh, so items move up as their date gets closer.
 * - Tap ✓ to mark something done: it disappears and the next priority moves up.
 *   (Small widget: tap the widget.) Ticked items are remembered on the phone.
 * - Run the script in the app to save your token, preview, or restore ticked items.
 */

// ───────────────────────── Settings ─────────────────────────
const CONFIG = {
  repo: "office820/23",
  branch: "claude/awesome-dijkstra-79c8cu",
  focusPath: "data/focus.json",
  keychainKey: "meeting_notes_widget_github_token", // same key as the old notes widget
  meetingDays: 7,               // how far ahead to look for meetings
  calendars: [],                // calendar names to use, e.g. ["Work"]; empty = all calendars
  ignoreTitles: ["Focus", "Blocked", "Lunch", "Golf"], // titles starting with these are skipped
  refreshMinutes: 15,
};

// ───────────────────────── Colours ──────────────────────────
const C = {
  bg: Color.dynamic(new Color("#FFFFFF"), new Color("#1C1C1E")),
  text: Color.dynamic(new Color("#111111"), new Color("#F2F2F7")),
  sub: Color.dynamic(new Color("#6B6B70"), new Color("#A1A1A6")),
  accent: new Color("#0A84FF"),
  red: new Color("#FF453A"),
  orange: new Color("#FF9F0A"),
  yellow: new Color("#FFD60A"),
  green: new Color("#30D158"),
  grey: Color.dynamic(new Color("#C7C7CC"), new Color("#48484A")),
  divider: Color.dynamic(new Color("#E5E5EA"), new Color("#38383A")),
};

// ───────────────────────── Storage ──────────────────────────
function store() {
  try { const f = FileManager.iCloud(); f.documentsDirectory(); return f; } catch (e) { return FileManager.local(); }
}
const fm = store();
const dir = fm.documentsDirectory();
const cachePath = fm.joinPath(dir, "today-widget-cache.json");
const donePath = fm.joinPath(dir, "today-widget-done.json");

async function readJSON(path, fallback) {
  try {
    if (!fm.fileExists(path)) return fallback;
    if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(path) && !fm.isFileDownloaded(path)) {
      await fm.downloadFileFromiCloud(path);
    }
    return JSON.parse(fm.readString(path));
  } catch (e) { return fallback; }
}

async function loadDone() {
  const d = await readJSON(donePath, {});
  const cutoff = Date.now() - 60 * 864e5; // forget after 60 days
  for (const k of Object.keys(d)) if (!d[k].at || d[k].at < cutoff) delete d[k];
  return d;
}
function saveDone(d) { fm.writeString(donePath, JSON.stringify(d)); }

// ───────────────────────── Data ─────────────────────────────
async function getFocus() {
  const token = Keychain.contains(CONFIG.keychainKey) ? Keychain.get(CONFIG.keychainKey) : null;
  const url = `https://api.github.com/repos/${CONFIG.repo}/contents/${CONFIG.focusPath}?ref=${encodeURIComponent(CONFIG.branch)}`;
  try {
    const req = new Request(url);
    req.headers = {
      Accept: "application/vnd.github.raw+json",
      "User-Agent": "scriptable-today-widget",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    req.timeoutInterval = 10;
    const raw = await req.loadString();
    const data = JSON.parse(raw);
    if (!Array.isArray(data.items)) throw new Error(data.message || "Unexpected response");
    fm.writeString(cachePath, raw);
    return { data, stale: false };
  } catch (e) {
    const cached = await readJSON(cachePath, null);
    if (cached) return { data: cached, stale: true };
    return { data: null, error: token ? String(e.message || e) : "Run the script in Scriptable to add your GitHub token." };
  }
}

async function getMeetings() {
  const now = new Date();
  const end = new Date(now.getTime() + CONFIG.meetingDays * 864e5);
  const cals = [];
  for (const name of CONFIG.calendars) {
    try { cals.push(await Calendar.forEventsByTitle(name)); } catch (e) {}
  }
  let events = [];
  try { events = await CalendarEvent.between(now, end, cals); } catch (e) { return []; }
  const seen = new Set();
  return events
    .filter(e => !e.isAllDay && e.endDate > now)
    .filter(e => !CONFIG.ignoreTitles.some(t => (e.title || "").trim().startsWith(t)))
    .filter(e => {
      const me = (e.attendees || []).find(a => a.isCurrentUser);
      return !me || me.status !== "declined";
    })
    .sort((a, b) => a.startDate - b.startDate)
    .map(e => ({
      id: "m-" + e.identifier + "-" + e.startDate.getTime(),
      kind: "meeting",
      title: (e.title || "(No title)").trim(),
      start: e.startDate,
      end: e.endDate,
      location: (e.location || "").split("\n")[0],
    }))
    .filter(m => { // same meeting on two synced calendars → show once
      const k = m.title + m.start.getTime();
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
}

// ───────────────────────── Ranking ──────────────────────────
function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function parseDay(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function daysUntil(dueStr) {
  if (!dueStr) return null;
  return Math.round((parseDay(dueStr) - startOfDay(new Date())) / 864e5);
}

function rankTask(it) {
  const d = daysUntil(it.due);
  let s;
  if (d === null) s = 250;
  else if (d < 0) s = 1000 + Math.min(-d, 30) * 5;
  else if (d === 0) s = 900;
  else if (d === 1) s = 700;
  else if (d <= 3) s = 550;
  else if (d <= 7) s = 380;
  else if (d <= 14) s = 220;
  else s = 120;
  s += { high: 150, medium: 60, low: 0 }[it.importance] ?? 30;
  return s;
}

function urgencyColor(d) {
  if (d === null) return C.grey;
  if (d <= 0) return C.red;
  if (d <= 2) return C.orange;
  if (d <= 7) return C.yellow;
  return C.green;
}

const df = new DateFormatter();
function fmt(date, pattern) { df.dateFormat = pattern; return df.string(date); }

function dueLabel(it) {
  const d = daysUntil(it.due);
  const time = it.due_time ? " " + it.due_time : "";
  if (d === null) return "No date";
  if (d < 0) return d === -1 ? "Overdue · yesterday" : `Overdue · ${-d}d`;
  if (d === 0) return "Today" + time;
  if (d === 1) return "Tomorrow" + time;
  if (d <= 6) return fmt(parseDay(it.due), "EEE") + time;
  return fmt(parseDay(it.due), "d MMM");
}

function meetingLabel(m) {
  const now = new Date();
  if (m.start <= now && m.end > now) return "Now";
  const mins = Math.round((m.start - now) / 6e4);
  const time = fmt(m.start, "HH:mm");
  if (mins < 60) return `in ${mins} min`;
  const d = Math.round((startOfDay(m.start) - startOfDay(now)) / 864e5);
  if (d === 0) return `Today ${time}`;
  if (d === 1) return `Tomorrow ${time}`;
  return fmt(m.start, "EEE d MMM") + " " + time;
}

function isToday(date) { return startOfDay(date).getTime() === startOfDay(new Date()).getTime(); }

async function collect() {
  const [focus, meetings, done] = await Promise.all([getFocus(), getMeetings(), loadDone()]);
  const tasks = (focus.data?.items || [])
    .filter(it => !done[it.id])
    .map(it => ({ ...it, score: rankTask(it), days: daysUntil(it.due) }))
    .sort((a, b) => b.score - a.score || (a.due || "9").localeCompare(b.due || "9"));
  const mtgs = meetings.filter(m => !done[m.id]);
  return { focus, tasks, meetings: mtgs, done };
}

// The single most pressing thing (small widget, "next up" message)
function topThing({ tasks, meetings }) {
  const m = meetings[0];
  const soon = m && (m.start - Date.now()) < 2 * 36e5; // meeting within 2h or ongoing
  if (soon) return m;
  if (tasks[0] && (tasks[0].days === null || tasks[0].days <= 1 || !m)) return tasks[0];
  return m || tasks[0] || null;
}

// ───────────────────────── UI helpers ───────────────────────
function addText(stack, str, size, color, weight = "regular", lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "bold" ? Font.boldSystemFont(size)
    : weight === "semibold" ? Font.semiboldSystemFont(size)
    : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.8;
  return t;
}

function symbol(stack, name, size, color) {
  const img = stack.addImage(SFSymbol.named(name).image);
  img.imageSize = new Size(size, size);
  img.tintColor = color;
  return img;
}

function doneURL(item) {
  return `scriptable:///run/${encodeURIComponent(Script.name())}?done=${encodeURIComponent(item.id)}`;
}
function calshowURL(date) { return "calshow:" + Math.floor(date.getTime() / 1000 - 978307200); }

function bar(stack, color, h) {
  const b = stack.addStack();
  b.size = new Size(3, h);
  b.cornerRadius = 1.5;
  b.backgroundColor = color;
}

function row(w, item, opts) {
  const isMeeting = item.kind === "meeting";
  const r = w.addStack();
  r.layoutHorizontally();
  r.centerAlignContent();
  if (isMeeting) r.url = calshowURL(item.start);

  const color = isMeeting
    ? (meetingLabel(item) === "Now" ? C.orange : C.accent)
    : urgencyColor(item.days);
  bar(r, color, opts.detail ? 30 : 24);
  r.addSpacer(7);

  const col = r.addStack();
  col.layoutVertically();
  const meta = col.addStack();
  meta.centerAlignContent();
  symbol(meta, isMeeting ? "calendar" : item.kind === "deadline" ? "flag.fill" : item.kind === "prep" ? "doc.text" : "checklist", 9, color);
  meta.addSpacer(3);
  const label = isMeeting ? meetingLabel(item) : dueLabel(item);
  addText(meta, label.toUpperCase(), 9, color, "bold");
  addText(col, item.title, 13, C.text, "semibold");
  if (opts.detail) {
    const sub = isMeeting
      ? [fmt(item.start, "HH:mm") + "–" + fmt(item.end, "HH:mm"), item.location].filter(Boolean).join(" · ")
      : item.meeting ? "For: " + item.meeting.title : item.detail || "";
    if (sub) addText(col, sub, 10, C.sub, "regular", 1);
  }

  r.addSpacer();
  const btn = r.addStack();
  btn.url = doneURL(item);
  btn.setPadding(4, 6, 4, 2);
  symbol(btn, "checkmark.circle", 20, C.sub);
}

// ───────────────────────── Layout ───────────────────────────
async function buildWidget(size) {
  const data = await collect();
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.setPadding(12, 14, 12, 12);
  w.refreshAfterDate = new Date(Date.now() + CONFIG.refreshMinutes * 6e4);

  if (size === "small") return buildSmall(w, data);

  // Header
  const h = w.addStack();
  h.centerAlignContent();
  addText(h, fmt(new Date(), "EEEE d MMM"), 12, C.text, "bold");
  h.addSpacer();
  const openToday = data.tasks.filter(t => t.days !== null && t.days <= 0).length
    + data.meetings.filter(m => isToday(m.start)).length;
  addText(h, data.focus.stale ? "offline" : `${openToday} today`, 10, data.focus.stale ? C.orange : C.sub, "semibold");
  w.addSpacer(size === "large" ? 6 : 5);

  if (size === "large" && data.focus.data?.headline) {
    addText(w, data.focus.data.headline, 11, C.sub, "regular", 2);
    w.addSpacer(8);
  }

  // Meetings first (next one; large: next 2 of today), then ranked tasks.
  const maxRows = size === "large" ? 7 : 3;
  const meetings = size === "large"
    ? data.meetings.filter((m, i) => i === 0 || (i < 2 && isToday(m.start)))
    : data.meetings.slice(0, 1);
  const rows = [...meetings, ...data.tasks].slice(0, maxRows);

  if (!rows.length) {
    w.addSpacer();
    addText(w, data.focus.error || "All clear 🎉", 13, C.sub, "semibold", 3);
    w.addSpacer();
    return w;
  }

  rows.forEach((it, i) => {
    row(w, it, { detail: size === "large" });
    if (i < rows.length - 1) w.addSpacer(size === "large" ? 7 : 5);
  });
  w.addSpacer();

  if (size === "large" && data.focus.data?.updated_at) {
    const rest = data.tasks.length + data.meetings.filter(m => isToday(m.start)).length
      - rows.filter(r => r.kind !== "meeting" || isToday(r.start)).length;
    addText(w, `${rest > 0 ? rest + " more · " : ""}updated ${fmt(new Date(data.focus.data.updated_at), "d MMM HH:mm")}`, 9, C.sub);
  }
  return w;
}

function buildSmall(w, data) {
  const t = topThing(data);
  addText(w, fmt(new Date(), "EEE d MMM").toUpperCase(), 10, C.sub, "bold");
  w.addSpacer(6);
  if (!t) {
    addText(w, data.focus.error || "All clear 🎉", 14, C.text, "semibold", 3);
    return w;
  }
  const isMeeting = t.kind === "meeting";
  const color = isMeeting ? C.accent : urgencyColor(t.days);
  addText(w, (isMeeting ? meetingLabel(t) : dueLabel(t)).toUpperCase(), 10, color, "bold");
  w.addSpacer(2);
  addText(w, t.title, 15, C.text, "semibold", 3);
  w.addSpacer();
  const remaining = data.tasks.length + data.meetings.filter(m => isToday(m.start)).length
    - (t.kind !== "meeting" || isToday(t.start) ? 1 : 0);
  const foot = w.addStack();
  foot.centerAlignContent();
  symbol(foot, "checkmark.circle", 13, C.sub);
  foot.addSpacer(4);
  addText(foot, remaining > 0 ? `Tap when done · ${remaining} more` : "Tap when done", 9, C.sub);
  w.url = doneURL(t);
  return w;
}

// ───────────────────────── Actions (in-app) ─────────────────
async function markDone(id) {
  const data = await collect();
  const item = [...data.tasks, ...data.meetings].find(x => x.id === id);
  if (!item) {
    const a = new Alert(); a.title = "Already done"; a.addAction("OK"); await a.presentAlert();
    return;
  }
  const a = new Alert();
  a.title = "Mark as done?";
  a.message = item.title;
  a.addAction("Done ✓");
  a.addCancelAction("Cancel");
  if (await a.presentAlert() === -1) return;

  data.done[id] = { at: Date.now(), title: item.title };
  saveDone(data.done);

  const next = topThing({
    tasks: data.tasks.filter(x => x.id !== id),
    meetings: data.meetings.filter(x => x.id !== id),
  });
  const n = new Alert();
  n.title = "Done ✓";
  n.message = next ? `Next up: ${next.title}\n(${next.kind === "meeting" ? meetingLabel(next) : dueLabel(next)})` : "Nothing else on your list.";
  n.addAction("OK");
  await n.presentAlert();
}

async function restoreDone() {
  const done = await loadDone();
  const ids = Object.keys(done).sort((a, b) => done[b].at - done[a].at).slice(0, 12);
  const a = new Alert();
  a.title = ids.length ? "Restore an item" : "Nothing ticked yet";
  ids.forEach(id => a.addAction(done[id].title || id));
  a.addCancelAction("Close");
  const i = await a.presentAlert();
  if (i >= 0) { delete done[ids[i]]; saveDone(done); }
}

async function setup() {
  const a = new Alert();
  a.title = "Today widget";
  a.message = Keychain.contains(CONFIG.keychainKey)
    ? "GitHub token saved."
    : "Paste a GitHub fine-grained token with read-only 'Contents' access to " + CONFIG.repo + ".";
  a.addSecureTextField("GitHub token (optional)", "");
  a.addAction("Save token");
  a.addAction("Preview small");
  a.addAction("Preview medium");
  a.addAction("Preview large");
  a.addAction("Restore a ticked item");
  a.addCancelAction("Close");
  const i = await a.presentAlert();
  if (i === 0) {
    const tok = a.textFieldValue(0).trim();
    if (tok) Keychain.set(CONFIG.keychainKey, tok);
  } else if (i === 4) {
    await restoreDone();
  } else if (i >= 1 && i <= 3) {
    const size = ["", "small", "medium", "large"][i];
    const w = await buildWidget(size);
    if (size === "small") await w.presentSmall();
    else if (size === "large") await w.presentLarge();
    else await w.presentMedium();
  }
}

// ───────────────────────── Entry point ──────────────────────
const q = args.queryParameters || {};
if (config.runsInWidget) {
  const size = config.widgetFamily === "small" ? "small"
    : config.widgetFamily === "large" || config.widgetFamily === "extraLarge" ? "large"
    : "medium";
  Script.setWidget(await buildWidget(size));
} else if (q.done) {
  await markDone(q.done);
} else {
  await setup();
}
Script.complete();
