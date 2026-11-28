// A markdown vault's tasks, read and written in the emoji task format
// (`- [ ] text ⏫ 📅 2026-12-05`), so other tools see exactly what this mod writes.

import { appHome, exec, home, readTextFile, writeTextFile } from "herdr";

// Where the vault is, from config.json next to this file. Read again on every
// load, so editing it takes effect the next time the dialog opens.
const DEFAULTS = { vault: "~/Notes", dailyFolder: "Daily", dailyTemplate: null, exclude: [] };
let config = DEFAULTS;
const expand = (p) => (p.startsWith("~/") ? `${home()}${p.slice(1)}` : p);
export async function loadConfig() {
  const text = await readTextFile(`${appHome()}/mods/md-tasks/config.json`).catch(() => null);
  let c = {};
  try { c = text ? JSON.parse(text) : {}; } catch (e) { throw new Error(`config.json: ${e.message}`); }
  config = { ...DEFAULTS, ...c };
  config.vault = expand(String(config.vault)).replace(/\/+$/, "");
  return config;
}
export const VAULT = () => config.vault;

const FIELDS = { due: "📅", scheduled: "⏳", start: "🛫", done: "✅", cancelled: "❌", created: "➕" };
const PRIORITY = { "🔺": 5, "⏫": 4, "🔼": 3, "🔽": 1, "⏬": 0 };
const TASK = /^(\s*[-*+] \[)(.)(\] )(.*)$/;

const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export function addDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  return ymd(new Date(y, m - 1, d + n));
}
export function daysBetween(a, b) {
  const t = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}

// One checkbox line, or null. `raw` is the whole line as it is in the file.
export function parse(raw) {
  const m = TASK.exec(raw);
  if (!m) return null;
  const body = m[4];
  const task = { status: m[2], priority: 2, recurring: /🔁/.test(body) };
  for (const [name, mark] of Object.entries(FIELDS)) {
    const f = new RegExp(`${mark}\\uFE0F?\\s*(\\d{4}-\\d{2}-\\d{2})`).exec(body);
    if (f) task[name] = f[1];
  }
  for (const [mark, p] of Object.entries(PRIORITY)) if (body.includes(mark)) task.priority = p;
  task.text = body
    .replace(/(📅|⏳|🛫|✅|❌|➕)️?\s*\d{4}-\d{2}-\d{2}/g, "")
    .replace(/🔁️?[^📅⏳🛫✅❌➕🔺⏫🔼🔽⏬🆔⛔^]*/gu, "")
    .replace(/[🔺⏫🔼🔽⏬]️?/gu, "")
    .replace(/(🆔|⛔)️?\s*\S+/gu, "")
    .replace(/\s\^[\w-]+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return task;
}

// Every checkbox in the vault, via ripgrep (hidden folders are skipped).
export async function load() {
  await loadConfig();
  if ((await exec("test", ["-d", VAULT()]).catch(() => ({ code: 1 }))).code !== 0)
    throw new Error(`No vault at ${VAULT()}. Set "vault" in mods/md-tasks/config.json.`);
  const args = ["--no-config", "--no-heading", "--with-filename", "--line-number", "--null", "--color", "never",
    "-g", "*.md", ...[].concat(config.exclude ?? []).flatMap((x) => ["-g", `!${x.replace(/\/+$/, "")}/**`]),
    "^\\s*[-*+] \\[.\\] ", "."];
  let r;
  for (const rg of ["rg", "/opt/homebrew/bin/rg", "/usr/local/bin/rg"]) {
    try { r = await exec(rg, args, { cwd: VAULT() }); break; } catch {}
  }
  if (!r) throw new Error("ripgrep (rg) isn't installed or isn't on PATH.");
  if (r.code > 1) throw new Error(r.stderr.trim() || `rg exited ${r.code}`);
  const out = [];
  for (const row of r.stdout.split("\n")) {
    const z = row.indexOf("\0");
    if (z < 0) continue;
    const file = row.slice(0, z).replace(/^\.\//, "");
    const rest = row.slice(z + 1);
    const c = rest.indexOf(":");
    const line = Number(rest.slice(0, c));
    const raw = rest.slice(c + 1);
    const t = parse(raw);
    if (t) out.push({ ...t, file, line, raw });
  }
  // Skip checkboxes inside code blocks (examples, templates).
  const fenced = {};
  await Promise.all([...new Set(out.map((t) => t.file))].map(async (file) => {
    const text = (await readTextFile(`${VAULT()}/${file}`).catch(() => null)) ?? "";
    const inside = new Set();
    let fence = null;
    text.split("\n").forEach((l, i) => {
      const m = /^\s*(`{3,}|~{3,})/.exec(l);
      if (m && (!fence || m[1][0] === fence[0] && m[1].length >= fence.length)) { fence = fence ? null : m[1]; inside.add(i + 1); }
      else if (fence) inside.add(i + 1);
    });
    fenced[file] = inside;
  }));
  return out.filter((t) => !fenced[t.file]?.has(t.line));
}

// Rewrites one task line, only if the file still holds it unchanged.
async function rewrite(task, change) {
  const path = `${VAULT()}/${task.file}`;
  const text = await readTextFile(path);
  const lines = text?.split("\n") ?? [];
  if (lines[task.line - 1] !== task.raw) throw new Error("The file changed since the list loaded. Reloaded, try again.");
  lines[task.line - 1] = change(task.raw);
  const after = lines.join("\n");
  await writeTextFile(path, after, text);
  return { path, before: text, after, task };
}

// Puts a file back as it was before one of this popup's changes, only if
// nothing else touched it since.
export async function undo(change) {
  const now = await readTextFile(change.path);
  if (now !== change.after) throw new Error("The note changed since then, so it was left alone.");
  await writeTextFile(change.path, change.before, now);
}

const setStatus = (raw, s) => raw.replace(TASK, (_a, pre, _s, post, body) => `${pre}${s}${post}${body}`);
const dropField = (raw, mark) => raw.replace(new RegExp(`\\s*${mark}\\uFE0F?\\s*\\d{4}-\\d{2}-\\d{2}`, "u"), "");
// Tasks puts done/cancelled dates last, but before a block id (^abc).
function addField(raw, mark, date) {
  const m = /^(.*?)(\s+\^[\w-]+)?\s*$/.exec(raw);
  return `${m[1].trimEnd()} ${mark} ${date}${m[2] ?? ""}`;
}

export function toggleDone(task) {
  if (task.status === "x" || task.status === "-")
    return rewrite(task, (raw) => setStatus(dropField(dropField(raw, "✅"), "❌"), " "));
  return rewrite(task, (raw) => addField(setStatus(raw, "x"), "✅", today()));
}
export function toggleCancelled(task) {
  if (task.status === "-") return rewrite(task, (raw) => setStatus(dropField(raw, "❌"), " "));
  return rewrite(task, (raw) => addField(setStatus(dropField(raw, "✅"), "-"), "❌", today()));
}
// Sets (or with null, removes) a task's due or scheduled date. A new date goes
// before any done/cancelled date and block id, where the Tasks format keeps it.
export function setDate(task, mark, iso) {
  return rewrite(task, (raw) => {
    let line = dropField(raw, mark);
    if (!iso) return line;
    const end = /\s(✅|❌)\uFE0F?\s*\d{4}-\d{2}-\d{2}|\s+\^[\w-]+\s*$/u.exec(line);
    const at = end ? end.index : line.trimEnd().length;
    return `${line.slice(0, at).trimEnd()} ${mark} ${iso}${line.slice(at)}`;
  });
}

export function toggleProgress(task) {
  return rewrite(task, (raw) => setStatus(raw, task.status === "/" ? " " : "/"));
}

// Quick-add: "call bob due:fri !high" -> "call bob ⏫ 📅 2026-12-04".
const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export function when(word) {
  const w = word.toLowerCase();
  const now = today();
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
  if (/^\d{1,2}-\d{1,2}$/.test(w)) {
    const [m, d] = w.split("-").map(Number);
    let y = Number(now.slice(0, 4));
    let iso = `${y}-${pad(m)}-${pad(d)}`;
    if (iso < now) iso = `${y + 1}-${pad(m)}-${pad(d)}`;
    return iso;
  }
  if (w === "today" || w === "tod") return now;
  if (w === "tomorrow" || w === "tom") return addDays(now, 1);
  const rel = /^\+(\d+)([dwm]?)$/.exec(w);
  if (rel) return addDays(now, Number(rel[1]) * (rel[2] === "w" ? 7 : rel[2] === "m" ? 30 : 1));
  const wd = WEEK.indexOf(w.slice(0, 3));
  if (wd >= 0 && WEEK.some((n) => w.startsWith(n))) {
    const diff = ((wd - new Date().getDay() + 7) % 7) || 7;
    return addDays(now, diff);
  }
  return null;
}
const PRIO_WORDS = { "!!": "🔺", "!highest": "🔺", "!high": "⏫", "!hi": "⏫", "!h": "⏫", "!": "⏫", "!med": "🔼", "!m": "🔼", "!low": "🔽", "!l": "🔽", "!lowest": "⏬" };
const DATE_WORDS = { due: "📅", d: "📅", start: "🛫", s: "🛫", sched: "⏳", scheduled: "⏳" };

export function quick(input) {
  let prio = "";
  const dates = {};
  const words = [];
  for (const w of input.trim().split(/\s+/).filter(Boolean)) {
    const lw = w.toLowerCase();
    if (PRIO_WORDS[lw]) { prio = PRIO_WORDS[lw]; continue; }
    const kv = /^(\w+):(.+)$/.exec(w);
    if (kv && DATE_WORDS[kv[1].toLowerCase()]) {
      const iso = when(kv[2]);
      if (iso) { dates[DATE_WORDS[kv[1].toLowerCase()]] = iso; continue; }
    }
    words.push(w);
  }
  const extra = [prio, ...["🛫", "⏳", "📅"].filter((m) => dates[m]).map((m) => `${m} ${dates[m]}`)].filter(Boolean).join(" ");
  return { text: words.join(" "), extra, line: `- [ ] ${[words.join(" "), extra].filter(Boolean).join(" ")}` };
}

export const dailyFile = () => `${config.dailyFolder ? `${config.dailyFolder.replace(/\/+$/, "")}/` : ""}${today()}.md`;

// Appends to today's daily note, creating it from the template if it's missing.
export async function add(input) {
  const q = quick(input);
  if (!q.text) return null;
  const path = `${VAULT()}/${dailyFile()}`;
  const old = await readTextFile(path);
  let base = old;
  if (base === null) {
    base = config.dailyTemplate ? ((await readTextFile(`${VAULT()}/${config.dailyTemplate}`)) ?? "") : "";
    base = base.replace(/\{\{\s*(date|title)\s*\}\}/g, today());
  }
  if (base && !base.endsWith("\n")) base += "\n";
  const after = `${base}${q.line}\n`;
  await writeTextFile(path, after, old);
  // A new note can't be deleted from here; undo leaves it as the bare template.
  return { file: dailyFile(), line: `${base}${q.line}`.split("\n").length, change: { path, before: old ?? base, after } };
}
