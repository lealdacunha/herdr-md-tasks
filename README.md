# Markdown Tasks

A [Herdr](https://herdr.dev) mod that lists every task in a markdown vault (a folder of `.md` notes) in one dialog driven by vim keys. Tick tasks off, add new ones to today's daily note, or open a task's line in nvim.

![Markdown Tasks](preview.png)

Tasks are plain checkboxes with emoji fields: `- [ ] pay rent 🔺 📅 2026-12-05`.

## Features

- **Vim keys** for everything: move, open, tick off, add, filter, undo. No mouse needed.
- **herdr-nvim integration:** `Enter` opens the task's line in your tab's nvim through [herdr-nvim](https://github.com/ChmaraX/herdr-nvim). Without it, nvim opens in a new tab.
- **Quick add:** type `call bob due:fri p1` and it's saved to today's daily note as `- [ ] call bob ⏫ 📅 2026-12-04`. No emoji typing.
- **Grouped by date:** Overdue, Today, Upcoming and Someday, with clear priority markers.
- **Safe with sync:** it never overwrites a note that changed since it was read.

## Install

Needs [ripgrep](https://github.com/BurntSushi/ripgrep) (`brew install ripgrep`).

```sh
cp -R mods/md-tasks ~/.config/herdr-app/mods/
```

Set your vault in `~/.config/herdr-app/mods/md-tasks/config.json`:

```json
{
  "vault": "~/Notes",
  "dailyFolder": "Daily",
  "dailyTemplate": "Templates/Daily.md",
  "exclude": []
}
```

Daily notes are named `YYYY-MM-DD.md`. Then add `"cmd-y": "mod.open:md-tasks"` to the `global` section of `~/.config/herdr-app/keys.json`.

To try it first, point `vault` at the `example-vault/` folder in this repo.

## Keys

| Keys | Action |
|---|---|
| `j` / `k`, `gg` / `G` | Move |
| `Enter` | Open in nvim |
| `x` | Done |
| `p` | In progress |
| `-` | Cancel |
| `a` | Add to today's note |
| `d` / `s` | Set due / scheduled date (empty removes it) |
| `u` | Undo |
| `/` | Filter |
| `Tab` | Open / done / all |
| `q` | Close |

Dates take `fri`, `tom`, `12-05` or `+3`. When adding, `due:fri`, `due:tom`, `due:12-05` or `due:+3` set the due date (`start:` and `sched:` work too), and `p0` (highest) to `p4` (lowest) set the priority.

`RECIPE.md` has the full details.
