// Markdown tasks: every task checkbox in the vault, in one dialog driven
// by vim keys. Normal mode moves and acts; `/` filters, `a` adds a task to
// today's daily note. Enter opens the task's line in herdr-nvim.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { theme, props, closeOverlay, focused, exec, appHome, notify, checking, run, readTextFile } from "herdr";
import { load, undo, when, setDate, toggleDone, toggleCancelled, toggleProgress, add, quick, today, daysBetween, dailyFile, VAULT } from "./tasks.js";

const VIEWS = ["open", "done", "all"];
const isOpen = (t) => t.status === " " || t.status === "/";
const HALF = 10;

export default class MdTasks extends View {
  init(_props, cx) {
    this.tasks = [];
    this.loading = true;
    this.error = null;
    this.view = "open";
    this.mode = "normal";
    this.filter = "";
    this.at = 0;
    this.pendingG = false;
    this.history = [];
    // Where nvim should open: the tab under the popup, captured now.
    const f = focused();
    this.place = f?.tab ? { tab: f.tab, space: f.space } : null;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "" });
    this.input.on("change", (_e, cx) => {
      if (this.mode === "filter") { this.filter = this.input.value(); this.at = 0; }
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.submit(cx));
    this.handle.focus();
    cx.timer.after(300, () => { if (this.mode === "normal") this.handle.focus(); });
    this.reload(cx);
  }

  reload(cx, keep) {
    if (checking()) { this.loading = false; return; }
    cx.spawn(async (cx) => {
      try { this.tasks = await load(); this.error = null; }
      catch (e) { this.error = String(e?.message ?? e); }
      this.loading = false;
      if (keep) {
        const i = this.visible().findIndex((t) => t.file === keep.file && t.line === keep.line);
        if (i >= 0) this.at = i;
      }
      cx.notify();
    });
  }

  close() { closeOverlay(props().overlay); }

  // Tasks for the current view and filter, sorted, with their group.
  visible() {
    const now = today();
    const f = this.filter.toLowerCase();
    let list = this.tasks.filter((t) =>
      (this.view === "all" || (this.view === "open") === isOpen(t)) &&
      (!f || `${t.text} ${t.file}`.toLowerCase().includes(f)));
    const date = (t) => t.due ?? t.scheduled ?? null;
    const group = (t) => {
      if (!isOpen(t)) return t.status === "-" ? "Cancelled" : "Done";
      const d = date(t);
      if (!d) return "Someday";
      if (d < now) return "Overdue";
      if (d === now) return "Today";
      return "Upcoming";
    };
    const ORDER = { Overdue: 0, Today: 1, Upcoming: 2, Someday: 3, Done: 4, Cancelled: 5 };
    list = list.map((t) => ({ ...t, group: group(t) }));
    list.sort((a, b) =>
      ORDER[a.group] - ORDER[b.group] ||
      (a.group === "Done" || a.group === "Cancelled"
        ? (b.done ?? b.cancelled ?? "").localeCompare(a.done ?? a.cancelled ?? "")
        : (a.group === "Upcoming" || a.group === "Overdue") && date(a).localeCompare(date(b))) ||
      b.priority - a.priority ||
      (b.status === "/") - (a.status === "/") ||
      b.file.localeCompare(a.file) || a.line - b.line);
    return list;
  }

  selected() { return this.visible()[this.at]; }

  move(n, cx) {
    const len = this.visible().length;
    if (!len) return;
    this.at = Math.max(0, Math.min(len - 1, n));
    cx.notify();
  }

  startInput(mode) {
    this.mode = mode;
    const t = this.selected();
    this.input.set_value(mode === "filter" ? this.filter : mode === "due" ? (t?.due ?? "") : mode === "scheduled" ? (t?.scheduled ?? "") : "");
    this.input.focus();
  }

  endInput(cx) {
    this.mode = "normal";
    this.input.blur();
    this.handle.focus();
    cx.notify();
  }

  submit(cx) {
    if (this.mode === "filter") return this.endInput(cx);
    if (this.mode === "due" || this.mode === "scheduled") return this.submitDate(cx);
    if (this.mode !== "add") return;
    const text = this.input.value();
    this.input.set_value("");
    this.endInput(cx);
    if (!quick(text).text) return;
    cx.spawn(async (cx) => {
      try {
        const at = await add(text);
        if (at?.change) this.history.push(at.change);
        this.view = "open";
        this.filter = "";
        this.reload(cx, at);
      } catch (e) {
        notify({ title: "Couldn't add the task", body: String(e?.message ?? e), level: "error" });
      }
      cx.notify();
    });
  }

  // `d` / `s`: set the selected task's due or scheduled date; empty removes it.
  submitDate(cx) {
    const field = this.mode;
    const text = this.input.value().trim();
    const iso = text ? when(text) : null;
    if (text && !iso) {
      notify({ title: "Not a date", body: `"${text}": try fri, tom, 12-05, +3 or 2026-12-05.`, level: "warning", timeout: 3000 });
      return;
    }
    this.input.set_value("");
    this.endInput(cx);
    this.act((t) => setDate(t, field === "due" ? "📅" : "⏳", iso), cx);
  }

  act(fn, cx) {
    const t = this.selected();
    if (!t) return;
    if (fn === toggleDone && isOpen(t) && t.recurring) {
      notify({ title: "Recurring task", body: "Complete it in your editor so the next one is created.", level: "info" });
      return;
    }
    cx.spawn(async (cx) => {
      try { this.history.push(await fn(t)); }
      catch (e) { notify({ title: "Task not changed", body: String(e?.message ?? e), level: "warning" }); }
      this.reload(cx, this.view === "all" || (fn !== toggleDone && fn !== toggleCancelled) ? t : null);
    });
  }

  undoLast(cx) {
    const change = this.history.pop();
    if (!change) return notify({ title: "Nothing to undo", level: "info", timeout: 1500 });
    cx.spawn(async (cx) => {
      try { await undo(change); }
      catch (e) { notify({ title: "Couldn't undo", body: String(e?.message ?? e), level: "warning" }); }
      this.reload(cx, change.task);
    });
  }

  open(cx) {
    const t = this.selected();
    if (!t) return;
    const args = ["open"];
    if (this.place) args.push("--tab", this.place.tab, "--space", this.place.space);
    args.push(`${VAULT()}/${t.file}:${t.line}`);
    const file = `${VAULT()}/${t.file}`;
    const bin = `${appHome()}/mods/herdr-nvim/bin/herdr-nvim`;
    // Start the open before closing: closing the dialog cancels this copy's pending tasks,
    // while a program already started keeps running.
    cx.spawn(async () => {
      // Without herdr-nvim, open the line in nvim in a new tab instead.
      if ((await readTextFile(bin).catch(() => null)) === null) {
        run("tab.new", { name: t.file.split("/").pop(), folder: VAULT(), argv: ["nvim", `+${t.line}`, file] });
        this.close();
        return;
      }
      const opening = exec(bin, args).catch((e) => ({ code: 1, stderr: String(e) }));
      this.close();
      const r = await opening;
      if (r.code !== 0) notify({ title: "Couldn't open in nvim", body: r.stderr?.trim() || `exit ${r.code}`, level: "error" });
    });
  }

  key(e, cx) {
    const ch = e.key_char ?? e.key;
    const m = e.modifiers ?? {};
    if (this.mode !== "normal") {
      if (e.key === "escape") {
        if (this.mode === "filter") { this.filter = ""; this.at = 0; }
        this.endInput(cx);
      } else if (this.mode === "filter" && (e.key === "down" || (m.control && e.key === "n"))) this.move(this.at + 1, cx);
      else if (this.mode === "filter" && (e.key === "up" || (m.control && e.key === "p"))) this.move(this.at - 1, cx);
      else return;
      cx.stop_propagation();
      return;
    }
    if (m.platform || m.alt) return;
    const len = this.visible().length;
    const g = this.pendingG;
    this.pendingG = false;
    if (m.control) {
      if (e.key === "d") this.move(this.at + HALF, cx);
      else if (e.key === "u") this.move(this.at - HALF, cx);
      else if (e.key === "n") this.move(this.at + 1, cx);
      else if (e.key === "p") this.move(this.at - 1, cx);
      else return;
    } else if (ch === "j" || e.key === "down") this.move(this.at + 1, cx);
    else if (ch === "k" || e.key === "up") this.move(this.at - 1, cx);
    else if (ch === "g") { if (g) this.move(0, cx); else this.pendingG = true; }
    else if (ch === "G") this.move(len - 1, cx);
    else if (e.key === "enter" || ch === "o" || ch === "l") this.open(cx);
    else if (ch === "x" || ch === " ") this.act(toggleDone, cx);
    else if (ch === "-") this.act(toggleCancelled, cx);
    else if (ch === "p") this.act(toggleProgress, cx);
    else if (ch === "a" || ch === "i" || ch === "A" || ch === "O") this.startInput("add");
    else if (ch === "/") this.startInput("filter");
    else if (ch === "d" && this.selected()) this.startInput("due");
    else if (ch === "s" && this.selected()) this.startInput("scheduled");
    else if (e.key === "tab") { const i = VIEWS.indexOf(this.view); this.view = VIEWS[(i + (m.shift ? VIEWS.length - 1 : 1)) % VIEWS.length]; this.at = 0; }
    else if (ch === "1" || ch === "2" || ch === "3") { this.view = VIEWS[Number(ch) - 1]; this.at = 0; }
    else if (ch === "u") this.undoLast(cx);
    else if (ch === "r") { this.reload(cx, this.selected()); }
    else if (ch === "q") this.close();
    else if (e.key === "escape") { if (this.filter) { this.filter = ""; this.at = 0; } else this.close(); }
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  dueLabel(t, c) {
    const d = t.due ?? t.scheduled;
    if (!d || !isOpen(t)) {
      const fin = t.done ?? t.cancelled;
      return fin ? { text: fin.slice(5), color: c.dim } : null;
    }
    const n = daysBetween(today(), d);
    const mark = t.due ? "" : "⏳ ";
    if (n < 0) return { text: `${mark}${-n}d late`, color: c.blocked };
    if (n === 0) return { text: `${mark}today`, color: c.accent };
    if (n === 1) return { text: `${mark}tomorrow`, color: c.foreground };
    if (n < 7) return { text: `${mark}${["sun", "mon", "tue", "wed", "thu", "fri", "sat"][new Date(`${d}T12:00`).getDay()]}`, color: c.muted };
    return { text: `${mark}${d.slice(5)}`, color: c.dim };
  }

  source(file) {
    const name = file.split("/").pop().replace(/\.md$/, "");
    return /^\d{4}-\d{2}-\d{2}$/.test(name) ? name.slice(5) : name;
  }

  render() {
    const t = theme();
    const list = this.visible();
    if (this.at >= list.length) this.at = Math.max(0, list.length - 1);
    const counts = Object.fromEntries(VIEWS.map((v) => [v, this.tasks.filter((x) => v === "all" || (v === "open") === isOpen(x)).length]));

    // List children: a heading before each group, then its rows.
    const children = [];
    let childAt = 0;
    let last = null;
    list.forEach((task, i) => {
      if (task.group !== last) {
        last = task.group;
        const n = list.filter((x) => x.group === task.group).length;
        children.push(h_flex().h(27).px(12).pt(7).gap(6).items_center().text_size(12.5).flex_none()
          .text_color(task.group === "Overdue" ? t.blocked : t.dim)
          .child(task.group).child(div().text_color(t.dim).opacity(0.6).child(String(n))));
      }
      if (i === this.at) childAt = children.length;
      children.push(this.row(t, task, i === this.at, i));
    });
    if (childAt) this.scroll.scroll_to_item(childAt);
    // A popup sizes to its content, so the list needs a real height.
    const groups = new Set(list.map((x) => x.group)).size;
    const listH = Math.min(600, Math.max(120, list.length * 34 + groups * 27 + 8));

    const tab = (v) => div().text_color(v === this.view ? t.foreground : t.dim).child(`${v} ${counts[v]}`);
    const header = h_flex().h(40).flex_none().px(14).gap(14).items_center().border_b(1).border_color(t.border).text_size(14)
      .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Tasks"))
      .child(h_flex().gap(12).children(VIEWS.map(tab)))
      .child(div().flex_1())
      .when(this.filter && this.mode !== "filter", (el) => el.child(div().text_color(t.accent).truncate().child(`/${this.filter}`)));

    const body = this.loading
      ? div().h(120).p(16).text_color(t.dim).child("Reading the vault…")
      : this.error
        ? div().h(120).p(16).text_color(t.blocked).child(this.error)
        : !list.length
          ? div().h(120).p(16).text_color(t.dim).child(this.filter ? "Nothing matches." : this.view === "open" ? "No open tasks. Press a to add one." : "Nothing here.")
          : v_flex().id("vt-list").h(listH).flex_none().py(2).overflow_y_scrollbar().track_scroll(this.scroll).children(children);

    return v_flex().id("md-tasks").track_focus(this.handle).w_full().bg(t.popover).text_size(15.5).text_color(t.foreground)
      .on_key_down((e, cx) => this.key(e, cx))
      .child(header)
      .child(body)
      .child(this.footer(t));
  }

  row(t, task, on, i) {
    const open = isOpen(task);
    const glyph = { " ": "○", "/": "◐", x: "✓", "-": "✕" }[task.status] ?? "·";
    // Priority: a coloured edge, a tinted status mark and a labelled chip.
    const P = {
      5: { label: "▲▲ highest", color: t.blocked },
      4: { label: "▲ high", color: t.ansi3 },
      3: { label: "■ medium", color: t.ansi4 },
      1: { label: "▼ low", color: t.dim },
      0: { label: "▼▼ lowest", color: t.dim },
    }[task.priority];
    const tint = (c, a) => (/^#[0-9a-f]{6}$/i.test(c) ? c + a : c);
    const glyphColor = task.status === "/" ? t.working : task.status === "x" ? t.done : open && P && task.priority >= 3 ? P.color : t.dim;
    const due = this.dueLabel(task, t);
    return h_flex().id(`vt-${i}`).h(34).flex_none().mx(6).pr(8).gap(9).items_center().rounded(6)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.at = i; cx.notify(); })
      .on_mouse_down("left", (e, cx) => { if (e.click_count === 2) { this.at = i; this.open(cx); } })
      .child(div().w(3).h(18).flex_none().rounded(2).bg(P && task.priority >= 3 && open ? P.color : "#00000000"))
      .child(div().w(16).flex_none().text_size(15).text_color(glyphColor).child(glyph))
      .child(div().flex_1().min_w(0).truncate().text_color(open ? t.foreground : t.dim).when(open && task.priority === 5, (d) => d.font_semibold()).child(task.text || "(empty)"))
      .when(Boolean(P), (el) => el.child(div().flex_none().px(7).py(1).rounded(5).text_size(12.5).font_semibold()
        .text_color(open ? P.color : t.dim).bg(open && task.priority >= 3 ? tint(P.color, "26") : "#00000000").child(P.label)))
      .when(Boolean(due), (el) => el.child(div().flex_none().text_size(13.5).text_color(due.color).child(due.text)))
      .child(div().flex_none().max_w(150).truncate().text_size(13).text_color(t.dim).opacity(0.75).child(this.source(task.file)));
  }

  footer(t) {
    const bar = h_flex().h(36).flex_none().px(14).gap(8).items_center().border_t(1).border_color(t.border).text_size(13.5);
    if (this.mode === "normal") {
      const hint = (k, label) => h_flex().gap(4).child(div().text_color(t.muted).child(k)).child(div().text_color(t.dim).child(label));
      return bar.gap(14)
        .child(hint("j/k", "move"))
        .child(hint("⏎", "open"))
        .child(hint("x", "done"))
        .child(hint("p", "doing"))
        .child(hint("-", "cancel"))
        .child(hint("a", "add"))
        .child(hint("d/s", "date"))
        .child(hint("u", "undo"))
        .child(hint("/", "filter"))
        .child(hint("tab", "view"))
        .child(div().flex_1())
        .child(hint("q", "close"));
    }
    const adding = this.mode === "add";
    const dating = this.mode === "due" || this.mode === "scheduled";
    const q = adding ? quick(this.input.value()) : null;
    const typed = dating ? this.input.value().trim() : "";
    const iso = typed ? when(typed) : null;
    return bar
      .child(div().flex_none().text_color(t.accent).child(adding ? "+" : dating ? (this.mode === "due" ? "📅 due" : "⏳ scheduled") : "/"))
      .child(Input.new(this.input).flex_1().h_full().text_size(15.5).text_color(t.foreground))
      .when(dating, (el) => el.child(div().flex_none().text_color(typed && !iso ? t.blocked : t.dim)
        .child(!typed ? "empty removes it" : iso ? `→ ${iso}` : "fri, tom, 12-05, +3")))
      .when(adding, (el) => el.child(div().flex_none().text_color(t.dim).child(q.extra ? `${q.extra}  →  ${this.source(dailyFile())}` : `due:fri p1  →  ${this.source(dailyFile())}`)));
  }
}
