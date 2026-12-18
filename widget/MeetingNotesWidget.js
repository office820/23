// Variables used by Scriptable.
// These must be at the top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: calendar-alt;

/**
 * Next Meeting + Important Notes widget for Scriptable (iOS).
 *
 * - Next meeting: read straight from the iPhone Calendar (any account synced
 *   to the phone: Google, iCloud, Exchange...). No API key needed.
 * - Notes: reads data/notes-summary.json from your GitHub repo. A daily
 *   Claude scheduled task summarizes your latest Plaud recordings into it.
 *
 * Works in small, medium and large widget sizes, light and dark mode.
 */

// ───────────────────────── Settings ─────────────────────────
const CONFIG = {
  repo: "office820/23",
  branch: "claude/awesome-dijkstra-79c8cu",
  notesPath: "data/notes-summary.json",
  keychainKey: "meeting_notes_widget_github_token",
  lookAheadDays: 14,          // how far ahead to search for the next meeting
  calendars: [],              // e.g. ["Work", "office@..."]; empty = all calendars
  ignoreTitles: ["Focus", "Blocked", "Lunch"], // events whose title starts with these are skipped
  refreshMinutes: 15,
};

// ───────────────────────── Colours ──────────────────────────
const C = {
  bg: Color.dynamic(new Color("#FFFFFF"), new Color("#1C1C1E")),
  text: Color.dynamic(new Color("#111111"), new Color("#F2F2F7")),
  sub: Color.dynamic(new Color("#6B6B70"), new Color("#A1A1A6")),
  accent: new Color("#0A84FF"),
  now: new Color("#FF9F0A"),
  high: new Color("#FF453A"),
  medium: new Color("#FFD60A"),
  low: new Color("#30D158"),
  divider: Color.dynamic(new Color("#E5E5EA"), new Color("#38383A")),
};

// ───────────────────────── Data: calendar ───────────────────
async function getNextMeeting() {
  const now = new Date();
  const end = new Date(now.getTime() + CONFIG.lookAheadDays * 864e5);

  let calendars = [];
  if (CONFIG.calendars.length) {
    for (const name of CONFIG.calendars) {
      try { calendars.push(await Calendar.forEventsByTitle(name)); } catch (e) {}
    }
  }
  const events = await CalendarEvent.between(now, end, calendars);

  const candidates = events
    .filter(e => !e.isAllDay)
    .filter(e => e.endDate > now)
    .filter(e => !CONFIG.ignoreTitles.some(t => (e.title || "").startsWith(t)))
    .filter(e => {
      // skip events you declined
      const me = (e.attendees || []).find(a => a.isCurrentUser);
      return !me || me.status !== "declined";
    })
    .sort((a, b) => a.startDate - b.startDate);

  return candidates[0] || null;
}

// ───────────────────────── Data: notes ──────────────────────
const fm = FileManager.local();
const cachePath = fm.joinPath(fm.documentsDirectory(), "meeting-notes-widget-cache.json");

async function getNotes() {
  const token = Keychain.contains(CONFIG.keychainKey) ? Keychain.get(CONFIG.keychainKey) : null;
  const url = `https://api.github.com/repos/${CONFIG.repo}/contents/${CONFIG.notesPath}?ref=${encodeURIComponent(CONFIG.branch)}`;
  try {
    const req = new Request(url);
    req.headers = {
      Accept: "application/vnd.github.raw+json",
      "User-Agent": "scriptable-meeting-notes-widget",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    req.timeoutInterval = 10;
    const raw = await req.loadString();
    const data = JSON.parse(raw);
    if (!data.notes) throw new Error(data.message || "Unexpected response");
    fm.writeString(cachePath, raw);
    return { data, stale: false };
  } catch (e) {
    if (fm.fileExists(cachePath)) {
      return { data: JSON.parse(fm.readString(cachePath)), stale: true };
    }
    return { data: null, error: token ? String(e.message || e) : "Open the script in Scriptable to add your GitHub token." };
  }
}

// ───────────────────────── Helpers ──────────────────────────
function relative(start, end) {
  const now = new Date();
  if (start <= now && end > now) return "Now";
  const mins = Math.round((start - now) / 6e4);
  if (mins < 60) return `in ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24 && start.getDate() === now.getDate()) return `in ${hrs}h ${mins % 60}m`;
  const df = new DateFormatter();
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  if (start.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  df.dateFormat = "EEE d MMM";
  return df.string(start);
}

function timeRange(start, end) {
  const df = new DateFormatter();
  df.useNoDateStyle(); df.useShortTimeStyle();
  return `${df.string(start)} – ${df.string(end)}`;
}

function calshowURL(date) {
  // Calendar app deep link: seconds since 2001-01-01
  return "calshow:" + Math.floor(date.getTime() / 1000 - 978307200);
}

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

function header(stack, symbol, label, color) {
  const row = stack.addStack();
  row.centerAlignContent();
  const img = row.addImage(SFSymbol.named(symbol).image);
  img.imageSize = new Size(11, 11);
  img.tintColor = color;
  row.addSpacer(4);
  addText(row, label.toUpperCase(), 10, color, "bold");
  return row;
}

function dot(stack, color) {
  const d = stack.addStack();
  d.size = new Size(6, 6);
  d.cornerRadius = 3;
  d.backgroundColor = color;
}

// ───────────────────────── Layout ───────────────────────────
function renderMeeting(w, ev, size) {
  if (!ev) {
    header(w, "calendar", "Next meeting", C.accent);
    w.addSpacer(4);
    addText(w, "Nothing scheduled", size === "small" ? 14 : 15, C.text, "semibold");
    addText(w, `in the next ${CONFIG.lookAheadDays} days`, 11, C.sub);
    return;
  }
  const rel = relative(ev.startDate, ev.endDate);
  const isNow = rel === "Now";
  header(w, "calendar", isNow ? "Happening now" : `Next · ${rel}`, isNow ? C.now : C.accent);
  w.addSpacer(3);
  addText(w, ev.title || "(No title)", size === "small" ? 14 : 15, C.text, "semibold", size === "small" ? 2 : 1);
  const meta = [timeRange(ev.startDate, ev.endDate)];
  if (ev.location && size !== "small") meta.push(ev.location.split("\n")[0]);
  addText(w, meta.join(" · "), 11, C.sub);
}

function renderNotes(w, notesRes, size) {
  const { data, stale, error } = notesRes;
  const maxNotes = { small: 1, medium: 2, large: 4 }[size];

  header(w, "note.text", stale ? "Notes · offline" : "Important notes", C.sub);
  w.addSpacer(4);

  if (!data) {
    addText(w, error || "No notes yet", 11, C.sub, "regular", 3);
    return;
  }

  if (size === "small") {
    addText(w, data.headline || data.notes[0]?.title || "", 11, C.text, "regular", 4);
    return;
  }

  if (size === "large" && data.headline) {
    addText(w, data.headline, 12, C.text, "semibold", 2);
    w.addSpacer(6);
  }

  const notes = (data.notes || []).slice(0, maxNotes);
  notes.forEach((n, i) => {
    const row = w.addStack();
    row.layoutHorizontally();
    row.topAlignContent();
    const dotWrap = row.addStack();
    dotWrap.setPadding(4, 0, 0, 0);
    dot(dotWrap, C[n.importance] || C.medium);
    row.addSpacer(6);
    const col = row.addStack();
    col.layoutVertically();
    addText(col, n.title, 12, C.text, "semibold");
    addText(col, n.summary, 11, C.sub, "regular", size === "large" ? 3 : 2);
    if (size === "large" && n.actions?.length) {
      addText(col, "→ " + n.actions.slice(0, 2).join(" · "), 10, C.accent, "regular", 1);
    }
    if (i < notes.length - 1) w.addSpacer(size === "large" ? 7 : 5);
  });
}

async function buildWidget(size) {
  const [ev, notesRes] = await Promise.all([getNextMeeting(), getNotes()]);
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + CONFIG.refreshMinutes * 6e4);
  if (ev) w.url = calshowURL(ev.startDate);

  renderMeeting(w, ev, size);

  w.addSpacer(size === "small" ? 8 : 10);
  const line = w.addStack();
  line.size = new Size(0, 1);
  line.backgroundColor = C.divider;
  w.addSpacer(size === "small" ? 8 : 10);

  renderNotes(w, notesRes, size);
  w.addSpacer();

  if (notesRes.data?.updated_at && size !== "small") {
    const df = new DateFormatter();
    df.dateFormat = "d MMM HH:mm";
    addText(w, `Notes updated ${df.string(new Date(notesRes.data.updated_at))}`, 9, C.sub);
  }
  return w;
}

// ───────────────────────── Setup (in-app) ───────────────────
async function setup() {
  const a = new Alert();
  a.title = "Meeting & Notes widget";
  a.message = Keychain.contains(CONFIG.keychainKey)
    ? "A GitHub token is saved. What would you like to do?"
    : "Paste a GitHub fine-grained token with read-only 'Contents' access to " + CONFIG.repo + ".";
  a.addSecureTextField("GitHub token", "");
  a.addAction("Save token");
  a.addAction("Preview small");
  a.addAction("Preview medium");
  a.addAction("Preview large");
  a.addCancelAction("Close");
  const i = await a.presentAlert();
  if (i === 0) {
    const tok = a.textFieldValue(0).trim();
    if (tok) Keychain.set(CONFIG.keychainKey, tok);
  }
  const size = ["medium", "small", "medium", "large"][i];
  if (i >= 0) {
    const w = await buildWidget(size);
    if (size === "small") await w.presentSmall();
    else if (size === "large") await w.presentLarge();
    else await w.presentMedium();
  }
}

// ───────────────────────── Entry point ──────────────────────
if (config.runsInWidget) {
  const size = config.widgetFamily === "small" ? "small"
    : config.widgetFamily === "large" || config.widgetFamily === "extraLarge" ? "large"
    : "medium";
  Script.setWidget(await buildWidget(size));
} else {
  await setup();
}
Script.complete();
