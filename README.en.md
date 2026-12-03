# Defo Browser

A single-window desktop agent browser for real web tasks. Manage agent sessions and results on the left, keep a real web page in the center, and talk to the agent on the right. Both side panels are resizable.

[中文](README.md) · English

## Features

- **One window, three panes**: agent sessions, a real browser view, and the agent conversation side by side.
- **Real browser view**: Electron `WebContentsView` with persistent profiles; no screenshot proxy and no external browser window.
- **Agent tools**: navigation, snapshots, ref-based clicks, forms, extraction, downloads, and business adapters.
- **Human takeover**: when a login or verification is required, the agent pauses and the same page is handed to the user.
- **Standard / PTC modes**: switch agent modes in chat. PTC uses `run_code` to organize batch tool calls, filtering, deduplication, and summaries.
- **Site account login management**: store independent login profiles per site and account from the left rail; switch the active account, open a login tab, clear, or delete it. The agent uses the active account by default.
- **External agents**: a local loopback bridge, a portable Skill, a CLI, and an MCP stdio server let other agent hosts drive Defo without commandeering the user's tabs.
- **Business adapters**: all site-specific URL, selector, and extraction logic lives under `adapters/`.
- **Results and export**: structured result tables with CSV / Excel export.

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

```bash
npm run dist
```

The Windows unpacked app is built with electron-builder; the delivered Chinese installer is generated with Inno Setup from `installer/defo-setup.iss`.

## Architecture

- `electron/`: desktop shell, panes, browser views, login profiles, external agent bridge.
- `platform/`: dsh host plugin, browser provider, site-adapter registry.
- `adapters/`: self-contained business adapters.
- `skills/`: portable external Agent Skill, CLI, MCP server.
- `patch/`: dsh profile overlay.

Site-specific details never enter the platform or shell layer.

## Known limitations

- The installer is not code-signed, so Windows SmartScreen may show an unknown publisher warning.
- The official build currently targets Windows x64.
- Some site-specific extraction depends on the corresponding adapter.
- Online updates require the update host to be reachable.

## License

[MIT](LICENSE)

---

Developed and maintained by 览平科技工作室.