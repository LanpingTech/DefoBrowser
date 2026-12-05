# Defo Browser

A single-window desktop agent browser for real web tasks. Browse tabs and agent sessions share the top bar, a real web page stays in the center, the agent talks on the right, and the left rail manages login profiles, results, and artifacts. Both side panels are resizable.

[中文](README.md) · English

[![Release 0.0.5](https://img.shields.io/badge/release-0.0.5-2ea44f)](https://github.com/LanpingTech/DefoBrowser/releases/tag/v0.0.5)

![Defo Browser](docs/screenshot.png)

## Features

**Browsing and tabs**

- **Dual tab strip**: browse tabs and agent sessions share the top bar, with create, close, rename, copy session ID, wheel scrolling, and persisted tab state.
- **One window, three panes**: agent sessions, a real browser view, and the agent conversation side by side; both side panels are resizable. Hide the rail with `Ctrl+Shift+L` and zoom web pages with `Ctrl +/-`.
- **Real browser view**: Electron `WebContentsView` with persistent profiles; no screenshot proxy and no external browser window.
- **Local bookmarks and history**: import bookmarks and history from Chrome / Edge / Firefox, reopen bookmarks, recover and reference history. No cloud sync or cross-device batch execution.

**Agent and automation**

- **Complete page primitives**: navigation, snapshots, ref / role / text / CSS locators, actionability checks, click, hover, double-click, drag, select, key press, scroll, wait, and assert.
- **Natural-language checks**: page questions and statement assertions use local rules for title, URL, contained text, and counts; open-ended semantics return `needsModel` instead of a guessed verdict.
- **Agent spaces and external access**: loopback-token bridge, isolated task spaces, CLI, Skill, and MCP stdio; spaces have tab and idle limits, and diff snapshots return only changed elements. Both standard mode and PTC (batch tool-call) mode are supported.
- **Workflows and task steps**: save repeatable tasks as workflows and run them manually or on a schedule; task cards show completed / current / next steps, and clicking a step replays its screenshot and parameters.

**Context and memory**

- **Context entry points**: `Ctrl+K` command palette, `@` references for tabs, tab groups, spaces, history sessions, files, and the current screenshot, plus the current page as chat context.
- **Multi-source context**: multi-tab summaries, tab-group references, history snippets, and selection quotes; the context panel states that only checked content is sent.
- **Automatic citation checks**: after an answer, sources and uncited sentences are checked automatically; the rail shows a citation card and the manual full report remains available.
- **Per-session model selection**: pick a model from configured providers; the choice is stored per session and restored after restart, with a clear message when no model is available.

**Security and permissions**

- **Risk policy and audit**: per-site and per-category (read / navigate / interact / execute / download / upload) allow, ask, or block; approvals show risk and the audit records the policy outcome.
- **Prompt-injection defense**: page content is treated as untrusted data; phrases such as "ignore previous instructions", "reveal the system prompt", or "auto approve" are recorded in the toast, task trail, and agent audit without executing page instructions.
- **Hard confirmations and recovery**: scripts, downloads, uploads, and payment / submit / delete actions require per-action confirmation; repeated `request-id` calls return the original receipt, stale selectors heal from a per-site cache, and long tasks can checkpoint.
- **Global single instance**: only one Defo process can run per Windows user, even when a different userData directory is supplied.

**Login and migration**

- **Site account profiles**: independent login profiles per site and account, Chrome cookie import by domain scope, and cookie status per account.
- **Site-level cleanup**: delete every account of one site and clear their login state without touching other sites.
- **Password migration and vault**: import saved Chrome / Edge passwords into the local OS-encrypted vault; the UI shows only sites and usernames, and logs or audits never contain plaintext passwords.

**Install and updates**

- **Rail cleanup**: passwords, bookmarks, and download artifacts support single or batch deletion; the agent audit supports one-click clearing; clearing the trail also removes the main-process history and screenshot files, with confirmation before every destructive action.
- **Empty-state cleanup**: clear empty workspaces, empty tab groups, and workflows without a schedule in one action; running or scheduled workflows are preserved.
- **Accessibility and AI note**: a first-use card explains AI capabilities and limits, and the context panel notes that answers are AI-generated and sources should be verified; system dark mode, keyboard focus traps, reduced-motion support, and web page zoom.
- **API-only model setup**: Settings → Model reads and writes dsh providers and credentials directly, without a DeepSeek account login.
- **Desktop install and updates**: Windows installer; the official HTTPS update host and version, sha256, plus a one-time ticket are verified before the user confirms installation.

## Comparison

As of 2026-12-05, based on public materials and local testing; competitor capabilities may change. `—` means not offered or requires custom work.

| Capability | Defo 0.0.5 | Tabbit | ego lite | browser-use |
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

**How to read this**: Defo's difference is not model capability, but putting external agents inside a real local browser and making site-level risk policy, login profiles, and replayable evidence one workflow; it does not fork Chromium; it does local bookmark and history import / recovery, not cloud sync or cross-device batch execution. Tabbit's tips ecosystem, ego lite's kernel-level snapshot and real-world benchmark, and browser-use's ecosystem are all stronger than Defo. The table compares capability shapes only, not overall superiority. Sources: [`docs/competitor-analysis-0.0.5.md`](docs/competitor-analysis-0.0.5.md).

## Requirements

- Windows 10 / 11 x64 (the verified scope of 0.0.5; macOS / Linux build configs are kept but not verified in this release)
- A writable user-data directory on first launch
- A model API compatible with OpenAI, Anthropic, or Gemini protocols for agent tasks

## Install

Release notes: [`docs/release-notes-0.0.5.md`](docs/release-notes-0.0.5.md).

Download the latest installer from [Releases](https://github.com/LanpingTech/DefoBrowser/releases), or use the update source:

- Installer: `https://lanping.tech/defo/Defo-Setup-<version>.exe`
- Manifest: `https://lanping.tech/defo/latest.json`

The installer is localized in Chinese, starts with the user agreement, creates desktop and Start Menu shortcuts, and supports per-user installation without administrator rights. The update manifest and installer must come from the official HTTPS host; in packaged builds `DEFO_UPDATE_URL` cannot redirect to other hosts.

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

The `postinstall` step verifies the dsh-browser-plus patch and fails when its anchors drift, so a broken patch is never shipped by accident. Set `DEFO_PATCH_ALLOW_DEGRADE=1` only for a temporary local downgrade; CI still runs `--verify`. On first launch, the packaged app creates the dsh profile, skips the upstream preview/API-key wizard, and uses the in-app Model settings instead.

## Build

Requires Inno Setup 6 (default location `%LOCALAPPDATA%\Programs\Inno Setup 6`; override the compiler with `INNO_SETUP_ISCC`):

```bash
npm run dist
```

This builds `dist/win-unpacked` with electron-builder and then generates `dist/Defo-Setup-<version>.exe` with `installer/defo-setup.iss`. Electron is pinned to `44.11.5` for dsh native-module compatibility, and the installer version is injected from `package.json`.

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

`bench:real` starts a local fixture site and runs real tasks covering filtering, async waits, hover/double-click, role locators, AI query/assert, checkpoints, upload, download, console/network, and dialogs. Results go to `benchmarks/real-results.json`; the latest recorded run (2026-12-05, 0.0.5) passed 8/8. Uploads, downloads, and script actions require per-run approval. Bridge timings are in [`docs/benchmark.md`](docs/benchmark.md).

0.0.5 baseline: `npm run check` passes 126 files and `npm test` passes 204 unit tests.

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