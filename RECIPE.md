# Markdown Tasks

A centred dialog listing every task checkbox in a markdown vault, grouped by date and driven entirely by vim keys. The person ticks tasks off, adds new ones to today's daily note and opens a task's line in nvim, all from `Cmd+Y`.

![Markdown Tasks](preview.png)

## What you see

A dialog 820px wide, centred, over the dimmed window, on `popover` with Herdr's dialog frame. Top to bottom:

- **Header**, 40px, 1px `border` line below, text 14px: "Tasks" (15px semibold, `foreground`), then the three views with counts, "open 11  done 4  all 15", the current one in `foreground`, the others `dim`. On the right, the active filter as `/text` in `accent`.
- **List**, its height computed from the rows (34px per task, 27px per heading, plus 8px), capped at 600px, then it scrolls. Rows are grouped under small headings (12.5px, `dim`, with the group's count at 60% opacity): **Overdue** (heading in `blocked`), **Today**, **Upcoming**, **Someday** for open tasks; **Done** and **Cancelled** for finished ones.
- **Task row**, 34px, inset 6px, 6px rounded, the selected row on `selected`, hovered on `hover`. Left to right:
  - A 3×18px rounded edge in the priority colour (medium and above, open tasks only), else transparent.
  - The status mark, 15px: `○` to do, `◐` in progress (`working`), `✓` done (`done`), `✕` cancelled. An open task of medium priority or above has its `○` in the priority colour; otherwise `dim`.
  - The task text, 15.5px, `foreground` (open) or `dim` (finished), truncated; bold for highest priority. Emoji fields, recurrence rules and block ids are stripped.
  - The priority chip, 12.5px semibold, 7px by 1px padding, 5px rounded: `▲▲ highest` (`blocked`), `▲ high` (`ansi3`), `■ medium` (`ansi4`) on their colour at 15% alpha; `▼ low` and `▼▼ lowest` in `dim` with no background. Finished tasks show it in `dim`.
  - The date, 13.5px: for open tasks the due date, else the scheduled date with a `⏳ ` prefix. "Nd late" in `blocked`, "today" in `accent`, "tomorrow" in `foreground`, a weekday name within the week in `muted`, else `MM-DD` in `dim`. Finished tasks show their done or cancelled date as `MM-DD`.
  - The note, 13px, `dim` at 75% opacity, at most 150px: the file name without `.md`, or just `MM-DD` for a `YYYY-MM-DD` daily note.
- **Footer**, 36px, 1px `border` line above, text 13.5px. In normal mode, key hints: key in `muted`, label in `dim`: `j/k move`, `⏎ open`, `x done`, `p doing`, `- cancel`, `a add`, `d/s date`, `u undo`, `/ filter`, `tab view`, and `q close` on the right. While filtering or adding: an `accent` `/` or `+`, then a text input (15.5px); while adding, on the right in `dim`, the fields the text will produce and the target note (`⏫ 📅 2026-12-04  →  11-28`), or a hint (`due:fri p1  →  11-28`).

States: "Reading the vault…" while loading, the error in `blocked` (no vault, no ripgrep, bad config), "No open tasks. Press a to add one.", "Nothing matches.", "Nothing here.".

## How it behaves

- **Normal mode** keys: `j`/`k`/arrows/`Ctrl+N`/`Ctrl+P` move; `gg`/`G` top/bottom; `Ctrl+D`/`Ctrl+U` 10 rows; `Enter`/`o`/`l` open; `x`/`Space` done or undo; `p` in progress or back; `-` cancel or undo; `a`/`i`/`A`/`O` add; `d` set due date; `s` set scheduled date; `u` undo; `/` filter; `Tab`/`Shift+Tab` and `1`/`2`/`3` switch view; `r` reload; `q` closes; `Esc` clears a filter, else closes. Cmd and Alt combinations pass through.
- **Filter mode** (`/`): typing filters on task text and file path, case-insensitive; arrows and `Ctrl+N`/`Ctrl+P` still move; `Enter` keeps the filter and returns to normal mode; `Esc` clears it.
- **Add mode** (`a`): `Enter` appends the task to today's daily note and selects it; `Esc` cancels. Words `due:`/`d:`, `start:`/`s:`, `sched:`/`scheduled:` take a date (`YYYY-MM-DD`, `MM-DD` rolled to next year if past, `today`/`tod`, `tomorrow`/`tom`, `+N`, `+Nw`, `+Nm`, a weekday meaning the next one, never today). `p0` → 🔺 highest, `p1` → ⏫ high, `p2` → 🔼 medium, `p3` → 🔽 low, `p4` → ⏬ lowest (case-insensitive; the last one wins). Unrecognised words stay in the text. The line is `- [ ] text <priority> 🛫 date ⏳ date 📅 date`.
- **Date mode** (`d` / `s`): the bar shows `📅 due` or `⏳ scheduled` in `accent`, prefilled with the current date, and on the right the resolved date (`→ 2026-12-04`), "empty removes it", or the accepted forms in `blocked` when the text isn't a date. Same date forms as add mode. `Enter` replaces the field (a new one goes before any `✅`/`❌` date and block id), or removes it when empty; an invalid date shows a warning toast and keeps the bar open. `Esc` cancels.
- **Done** adds ` ✅ YYYY-MM-DD` (before a trailing `^blockid`) and sets `[x]`; on a done or cancelled task it sets `[ ]` and removes both dates. **Cancel** sets `[-]` and adds `❌ date`, or undoes that. **In progress** toggles `[/]`. `x` on an open recurring (`🔁`) task changes nothing and shows an info toast.
- **Undo** (`u`) restores the file as it was before the last change made in this dialog, if the file still holds exactly what the change wrote; otherwise a warning toast. Each change pushes one entry; `u` pops them in order. History ends when the dialog closes.
- **Writes are compare-and-swap:** a change rereads the file, refuses with a toast if the line differs from what was listed, and writes with `writeTextFile(path, text, expected)`. After any change the list reloads, keeping the selection on the same task where it still shows.
- **Open**: closes the dialog, then runs `herdr-nvim open --tab <tab> --space <space> <file>:<line>` for the tab that was focused when the dialog opened. Without herdr-nvim, `tab.new {name, folder: vault, argv: ["nvim", "+<line>", file]}`. Double-clicking a row opens it; a click selects it.
- Sorting inside a group: Overdue and Upcoming by date; Done and Cancelled by finish date, newest first; then priority (highest first), in-progress first, file path descending (newer daily notes first), line.

## Built from

- **Mod** `mods/md-tasks/` with `mod.json` `{"place":"none","title":"Tasks","overlay":{"kind":"dialog","width":820},"palette":[{"title":"Tasks","command":"mod.open","args":{"name":"md-tasks"},"words":"todo markdown vault daily"}]}`. No layout changes; opened with `mod.open:md-tasks`, bound in `keys.json` to `cmd-y`.
- **`config.json`** in the mod folder: `vault` (`~` expanded), `dailyFolder`, `dailyTemplate` (or null), `exclude` (folders). Read with `readTextFile(appHome() + "/mods/md-tasks/config.json")` on every load; missing keys fall back to `~/Notes`, `Daily`, no template, no excludes.
- **`tasks.js`**: reading, parsing and writing.
  - Load: `exec("test", ["-d", vault])`, then `exec("rg", ["--no-config", "--no-heading", "--with-filename", "--line-number", "--null", "--color", "never", "-g", "*.md", "-g", "!<exclude>/**"…, "^\\s*[-*+] \\[.\\] ", "."], {cwd: vault})`, trying `rg`, `/opt/homebrew/bin/rg`, `/usr/local/bin/rg`. Exit code 1 means no matches. Each output line is `path\0line:text`.
  - Fenced code blocks (```` ``` ```` or `~~~`, three or more) are found by reading each file with tasks once; checkboxes inside are dropped.
  - Parse: status char, dates by emoji followed by `YYYY-MM-DD` (allowing U+FE0F), priority emoji, `🔁` flag; display text strips all of those, `🆔`/`⛔` fields, a trailing `^blockid`, and collapses spaces.
  - Write: `readTextFile`, check line, replace, `writeTextFile(path, new, old)`; each returns `{path, before, after, task}` for undo. Add appends to `<dailyFolder>/<YYYY-MM-DD>.md`, creating it from the template (`{{date}}`/`{{title}}` → today) with `expected: null` when missing.
- **`main.js`**: the `View`. `cx.focus_handle()` tracked on the root with `on_key_down`; an `InputState` for filter and add (`focus()`/`blur()`, then refocus the handle); a `ScrollHandle` with `scroll_to_item` on the selected row's child index (headings count as children). `notify()` for toasts. `focused()` captured in `init` for the tab to open in.
- **herdr functions:** `theme`, `props`, `closeOverlay`, `focused`, `exec`, `appHome`, `home`, `notify`, `checking`, `run`, `readTextFile`, `writeTextFile`.
- **Programs run:** `rg`, `test`, and optionally `herdr-nvim` (from the herdr-nvim mod) or `nvim` in a new tab. No network.
- **Files read:** the vault and the mod's `config.json`. **Written:** task lines in vault notes, and today's daily note.

## Watch out

- **A dialog sizes to its content.** A list with `flex_1()` and no height lays out at zero; give it an explicit height.
- **Only dialogs are centred.** A popup opens at the pointer or `at`.
- **ripgrep reads stdin without a path** when stdin isn't a terminal: always pass `.` with `cwd`.
- **Typed keys bubble to the root handler.** In filter and add modes, ignore everything except `Esc` (and list movement while filtering), or typing `j` moves the selection.
- **Emoji in regexes need the `u` flag**, and dates may follow a variation selector (U+FE0F).
- **Recurrence isn't implemented.** Completing a `🔁` task must create the next one; this mod refuses instead.
- `init()` runs during `herdr-app check`: skip loading (`checking()`) so a check never runs ripgrep.

## Done when

- `herdr-app check mods/md-tasks` passes.
- With `vault` set to `example-vault/` and the date 2026-11-28, `Cmd+Y` shows open 11, done 4, all 15; Overdue lists "Renew passport" (`▲ high`, "2d late") and "Reply to the landlord about the lease"; "Not a real task" (in a code block) is absent.
- `x` on a task turns its line into `- [x] … ✅ <today>` in the file, and `u` puts the line back.
- `a`, `buy milk due:tom p1`, `Enter` appends `- [ ] buy milk ⏫ 📅 <tomorrow>` to `Daily/<today>.md`, creating it from `Templates/Daily.md` when missing.
- `/`, `passport`, `Enter` leaves one row and shows `/passport` in the header; `Esc` clears it.
- Editing a task line in another editor, then pressing `x` on it in the still-open dialog, shows "The file changed since the list loaded" and leaves the file alone.
- `Enter` on a task opens nvim at that line.
