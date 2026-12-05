---
name: defo-browser
description: Drive a running Defo Browser through its loopback agent bridge. Use for real web navigation, structured page snapshots, ref-based clicks, forms, screenshots, file upload/download, console/network diagnostics and multi-step business browsing. Each space is an isolated agent task; never touch the human user's own tabs.
---

# Defo Browser

Use `defo-agent.mjs` to operate the Defo browser that is already running on this machine.
The agent bridge is local-only and authenticated with a short-lived token stored in the
Defo user-data directory.

For MCP hosts, run `defo-mcp.mjs` over stdio. It exposes `defo_open`, `defo_snapshot`,
`defo_click_ref`, `defo_click`, `defo_fill`, `defo_content`, `defo_tabs`, `defo_tasks`,
`defo_close`, `defo_screenshot`, `defo_console`, `defo_network`, `defo_pointer`,
`defo_select`, `defo_wait`, `defo_assert`, `defo_files`, `defo_dialog`, `defo_memory`, `defo_workflow`,
`defo_toolkit`, `defo_checkpoint`, `defo_ai_query`, `defo_ai_assert`, and `defo_nav`.

## Space rules

- Give every user goal one `--space` name, for example `采购比价`.
- Reuse the same space across commands for that goal.
- A space is isolated from the human's "我的浏览" tabs and from other agents' spaces.
- Do not switch to or operate the human's tabs. If the page needs a human login or
  CAPTCHA, ask the user to complete it in the Defo window, then re-snapshot.
- Close the task from the Defo UI when the goal is finished, or run
  `defo-agent.mjs close --space "采购比价"`.
- A space is capped at 8 tabs and expires after two hours idle unless the user is
  viewing it. Close spaces explicitly when the goal is done.

## Workflow

Start with a real navigation, then read the snapshot:

```bash
node skills/defo-browser/scripts/defo-agent.mjs open "https://example.com" --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs snapshot --space "采购比价"
```

The snapshot returns `snapshotId` and numbered element refs. Prefer refs:

```bash
node skills/defo-browser/scripts/defo-agent.mjs click-ref "<snapshotId>" 12 --space "采购比价"
```

Re-snapshot after navigation or DOM changes. If a ref is stale, do not guess another
number; take a fresh snapshot.

Forms, text, and extraction:

```bash
node skills/defo-browser/scripts/defo-agent.mjs fill '[{"selector":"input[name=q]","value":"咖啡杯"}]' --submit --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs content --format markdown --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs execute "return document.title" --space "采购比价"
```

Screenshots, diagnostics, and files:

```bash
node skills/defo-browser/scripts/defo-agent.mjs screenshot --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs console --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs network --failed --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs upload --file "C:/Users/me/Downloads/合同.pdf" --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs download "https://example.com/file.pdf" --space "采购比价"
```

Screenshots, PDFs, and downloads default to the Defo artifacts directory under
`Downloads/Defo Browser/artifacts`. Uploads may read files from Downloads, Documents,
Desktop, or the temp directory; downloads and screenshots may write only under
`Downloads/Defo Browser`. Page JavaScript is executed in the page, not in the operating
system; the bridge does not expose a shell.

Before a write or submit, pass `--request-id` with a stable id. Repeating the same id in
the same space returns the original receipt instead of running the action again, so a
lost response does not create a duplicate submission.

Per-site notes can be read or extended with `memory`; snapshots of that site include
the most recent notes automatically. Keep notes short and reusable, for example the
stable entry point or a flow that worked:

```bash
node skills/defo-browser/scripts/defo-agent.mjs memory add "订单列表在 /orders，筛选后点导出" --space "采购比价"
```

Successful actions in a space are recorded. Save them as a reusable workflow, then run it later,
optionally filling `{{placeholders}}` from `--params`:

```bash
node skills/defo-browser/scripts/defo-agent.mjs workflow reset --space "采购比价"
# ... run the task once ...
node skills/defo-browser/scripts/defo-agent.mjs workflow save "导出订单" --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs workflow run "导出订单" --space "采购比价" --params "{\"keyword\":\"咖啡杯\"}"
```

A site toolkit is the site-scoped version of that: it belongs to one domain, can be
switched off by the user, and only runs on that site (or opens the site itself first).
Use it when the same site flow comes up again:

```bash
node skills/defo-browser/scripts/defo-agent.mjs toolkit save "导出订单" --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs toolkit list --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs toolkit list --site "*" --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs toolkit run "导出订单" --space "采购比价" --params "{\"keyword\":\"咖啡杯\"}"
```

`toolkit list` defaults to the site of the current page; `--site "*"` lists every site.
Toolkits are listed in the Defo sidebar under 站点工具包; a disabled toolkit is refused
before any step runs, and a toolkit from another site is refused too. Every step inside
a toolkit still goes through the same site policy and approval as a manual action.

Long tasks are checkpointed automatically: the latest 50 steps and the last opened URL are saved per
space. Reopening the same space resumes that URL, and `checkpoint get|clear` reads or resets the
checkpoint:

```bash
node skills/defo-browser/scripts/defo-agent.mjs checkpoint get --space "采购比价"
node skills/defo-browser/scripts/defo-agent.mjs checkpoint clear --space "采购比价"
```

Locators accept CSS (`#id`, `.class`), visible text, or role syntax such as
`role=button[name="登录"]`. Before clicking, filling or selecting, Defo checks that the target is
visible, enabled, and stable. A failed CSS selector on a known site is healed once from the label of
the last element that selector successfully matched.

`ai-query` and `ai-assert` provide natural-language page checks for title, URL, contains and count
questions. Open-ended questions or statements return `needsModel: true` with a page excerpt; the
calling agent should judge that excerpt with its own model instead of guessing.

## Commands

- `open <url>` — navigate, then return a snapshot
- `snapshot [--query text] [--limit n] [--diff]` — with `--diff`, return only
  added or moved interactive elements; `unchanged`/`removed` counts and the
  previous snapshot id are included
- `click-ref <snapshotId> <ref>`
- `click [--selector css] [--text text] [--x n] [--y n]`
- `fill <json-array> [--submit]`
- `content [--format markdown] [--selector css]`
- `execute <script>`
- `back` / `forward` / `reload` / `stop`
- `hover`, `dblclick`, `drag --from <json> --to <json> [--steps n]`
- `select --selector css (--value v | --label l | --index n | --values json)`
- `wait [--selector css] [--text text] [--state visible|attached|hidden|detached] [--url text] [--function expr] [--ms n] [--timeout ms]`
- `assert [--selector css] [--state exists|visible|hidden|detached] [--text text] [--value v] [--url text] [--function expr] [--mode equals|contains] [--timeout ms]`
- `screenshot [--full-page] [--save path] [--inline]`
- `pdf [--save path] [--landscape]`
- `console [--level level] [--limit n] [--clear]`
- `network [--url-contains text] [--failed] [--limit n] [--clear]`
- `dialog [inspect|accept|dismiss] [--prompt text]`
- `upload --file path [--selector css]`
- `download <url> [--save path]`
- `memory [get|add|clear] [text] [--site host]`
- `workflow list|get|save|run|delete|reset [name] [--steps json] [--params json]`
- `toolkit list|get|run|save|enable|disable|delete [name] [--id id] [--site host] [--steps json] [--params json]`
- `checkpoint [get|clear]`
- `ai-query <question>`
- `ai-assert <statement> [--timeout ms]`
- `tabs`
- `install-skill [--dir path]` — copy this Skill into `~/.agents/skills/defo-browser`
- `close` — release this space and its tabs when the goal is done
- `tasks`
- `call <tool> <json>` — raw bridge call
- `batch <json-array>` — run a short sequence of `{ tool, args }` steps in one call;
  add `--continue-on-error` to keep going after a failed step

All commands print JSON. Pass `--endpoint <file>` when the endpoint file is not in
the default Defo user-data location.

## Setup check

If the command reports that Defo is not running, ask the user to open the Defo app
first. Do not start a second browser instance and do not use Playwright or
Selenium against the same task.