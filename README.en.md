# Defo Browser

A single-window desktop agent browser for real web tasks. Browse tabs and agent sessions share the top bar, a real web page stays in the center, the agent talks on the right, and the left rail manages login profiles, results, and artifacts. Both side panels are resizable.

[中文](README.md) · English

[![Release 0.0.4](https://img.shields.io/badge/release-0.0.4-2ea44f)](https://github.com/LanpingTech/DefoBrowser/releases/tag/v0.0.4)

![Defo Browser](docs/screenshot.png)

## Features

- **Tabbed top bar**: browse tabs and agent sessions live in the same top bar, with create, close, rename, copy session ID, wheel scrolling, and persisted tab state.
- **One window, three panes**: agent sessions, a real browser view, and the agent conversation side by side; both side panels are resizable.
- **Real browser view**: Electron `WebContentsView` with persistent profiles; no screenshot proxy and no external browser window.
- **Complete page primitives**: navigation, snapshots, ref / role / text / CSS locators, actionability checks, click, hover, double-click, drag, select, key press, scroll, wait, and assert.
- **Natural-language checks**: page questions and statement assertions use local rules for title, URL, contained text, and counts; open-ended semantics return `needsModel` instead of a guessed verdict.
- **Files and diagnostics**: upload, download, screenshots, PDF, console, network requests, and native dialogs; artifacts land in the rail and can be opened or exported.
- **Agent spaces and external access**: loopback-token bridge, isolated task spaces, CLI, Skill, and MCP stdio; spaces have tab and idle limits, and diff snapshots return only changed elements.
- **Risk policy and audit**: per-site and per-category (read / navigate / interact / execute / download / upload) allow, ask, or block; approvals show risk and the audit records the policy outcome.
- **Recoverable execution**: repeating a `request-id` returns the original receipt; stale selectors heal from a per-site cache; long tasks can checkpoint and resume after restart.
- **Trails and replay**: key operations capture page screenshots, replay is grouped by task, the artifact gallery shows screenshots, downloads, and PDFs, and trails export to HTML.
- **Context entry points**: `Ctrl+K` command palette, `@` references for tabs, spaces, and files, full-page or region screenshot questions, and the current page as chat context.
- **Scheduled workflows and site memory**: save repeated tasks as interval or daily workflows; site notes ride along with snapshots.
- **Site account login management**: independent login profiles per site and account, Chrome cookie import by domain scope, and cookie status per account.
- **Standard / PTC modes**: switch agent modes in chat. PTC uses `run_code` to organize batch tool calls, filtering, deduplication, and summaries.
- **Human takeover**: when a login or verification is required, the agent pauses and the same page is handed to the user.
- **Business adapters**: all site-specific URL, selector, and extraction logic lives under `adapters/`.
- **API-only model setup**: configure providers and credentials in Settings → Model, without a DeepSeek account login.
- **Results and export**: structured result tables with CSV / Excel export.

## Comparison

As of 2026-12-04, based on public materials and local testing; competitor capabilities may change. `—` means not offered or requires custom work.

| Capability | Defo 0.0.4 | Tabbit | ego lite | browser-use |
| --- | --- | --- | --- | --- |
| Form | Single-window Electron view + agent panel | AI-native Chromium browser | Agent-first browser + SDK | Python browser automation library |
| Human / agent isolation | Human tabs separated from agent spaces; 8 spaces / 8 tabs / idle reclamation | Task tab ownership and reclamation | Human / agent Space isolation | Managed by the caller |
| External agent access | Loopback + CLI / Skill / MCP | CLI + Skill | Skill / SDK | Python API |
| Login state | Site + account profiles, Chrome import by domain, cookie status | Browser login state | Chrome login migration | Reuses the host browser |
| Risk and audit | Per-site, per-action allow / ask / block, approvals, audit, request-id receipts | Task receipts and control | Ownership / takeover | Caller responsibility |
| Execution primitives | Snapshot, role / text / CSS, actionability, hover/drag, upload/download, console / network / dialogs | Playwright-style API | Page API | Browser automation API |
| Trails and artifacts | Screenshot trails, task replay, artifact gallery, HTML export | Tasks and artifacts | Result-page retention | Caller responsibility |
| Context and reuse | Ctrl+K, @ references, screenshot questions, workflows, site memory | Tips, schedules, memory, skill marketplace | Site learnings | Build your own |
| Open source / platform | MIT, Windows x64 | Closed source | Open source | Open source, cross-platform |

**How to read this**: Defo's difference is not model capability, but putting external agents inside a real local browser and making site-level risk policy, login profiles, and replayable evidence one workflow; it does not fork Chromium and does not do bookmarks, history, or cloud batch execution. Tabbit's tips ecosystem, ego lite's kernel-level snapshot and real-world benchmark, and browser-use's ecosystem are all stronger than Defo. The table compares capability shapes only, not overall superiority. Sources: [`docs/competitor-analysis-0.0.4.md`](docs/competitor-analysis-0.0.4.md).

## Requirements

- Windows 10 / 11 x64
- A model API compatible with OpenAI, Anthropic, or Gemini protocols for agent tasks

## Install

Download the latest installer from [Releases](https://github.com/LanpingTech/DefoBrowser/releases), or use the update source:

- Installer: `https://lanping.tech/defo/Defo-Setup-<version>.exe`
- Manifest: `https://lanping.tech/defo/latest.json`

The installer is localized in Chinese, starts with the user agreement, creates desktop and Start Menu shortcuts, and supports per-user installation without administrator rights.

## External agents

Defo writes a local-only `agent-endpoint.json` into its user-data directory. The bundled Skill is installed to `~/.agents/skills/defo-browser` on first launch.

```bash
node skills/defo-browser/scripts/defo-agent.mjs open "https://example.com" --space research
node skills/defo-browser/scripts/defo-agent.mjs snapshot --space research
```

For MCP hosts:

```bash
node skills/defo-browser/scripts/defo-mcp.mjs
```

Each `--space` is an isolated agent task; the human's browsing tabs are not exposed. See [`skills/defo-browser/SKILL.md`](skills/defo-browser/SKILL.md).

## Development

Node.js 24 and Windows:

```bash
npm install --legacy-peer-deps
npm run setup
npm start
```

`npm run setup` creates the dsh profile at `~/.dsh/profiles/workbench` and links the platform, adapters, and browser plugin. Model credentials stay in the local dsh configuration.

## Build

Requires Inno Setup 6 (default location `%LOCALAPPDATA%\Programs\Inno Setup 6`; override the compiler with `INNO_SETUP_ISCC`):

```bash
npm run dist
```

This builds `dist/win-unpacked` with electron-builder and then generates `dist/Defo-Setup-<version>.exe` with `installer/defo-setup.iss`.

## Architecture

- `electron/`: desktop shell, panes, browser views, login profiles, external agent bridge.
- `platform/`: dsh host plugin, browser provider, site-adapter registry.
- `adapters/`: self-contained business adapters.
- `skills/`: portable external Agent Skill, CLI, MCP server.
- `patch/`: dsh profile overlay.

Site-specific details never enter the platform or shell layer.

## Testing

```bash
npm run check
npm test
npm run bench:real   # requires the dev app to be running (npm start)
```

`bench:real` starts a local fixture site and runs real tasks covering filtering, async waits, hover/double-click, role locators, AI query/assert, checkpoints, upload, download, console/network, and dialogs. Results go to `benchmarks/real-results.json`; the 2026-12-04 0.0.4 candidate passed 8/8. Bridge timings are in [`docs/benchmark.md`](docs/benchmark.md).

## Known limitations

- The installer is not code-signed, so Windows SmartScreen may show an unknown publisher warning.
- The official build currently targets Windows x64.
- Page questions and assertions use local rules by default; open-ended semantics return `needsModel` and require a configured model.
- Some site-specific extraction depends on the corresponding adapter.
- Online updates require the update host to be reachable.

## License

[MIT](LICENSE)

---

Developed and maintained by 览平科技工作室.