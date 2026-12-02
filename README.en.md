<div align="center">

[简体中文](README.md) · **English**

# dsh-rea

### A full-page REA reverse-engineering workbench inside DeepSeek Harness

Saw a feature you want to understand? Go from binary and installer to runtime behavior: pick a target, hit Run, read the evidence.

[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-4493F8?style=flat-square)](https://github.com/deepseek-ai)
[![REA](https://img.shields.io/badge/REA-v7-000000?style=flat-square)](https://rea.tools/)
[![Node](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](#)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square)](LICENSE)

[Quick start](#quick-start) · [Features](#features) · [File drop](#file-drop) · [Architecture](#architecture) · [Configuration](#configuration) · [FAQ](#faq) · [Documentation](#documentation)

<code>npm run ci</code>

</div>

> [!IMPORTANT]
> This repository is a **third-party DeepSeek Harness (DSH) plugin**, not an official REA product.
> The reverse-engineering capability comes from [REA](https://rea.tools/) (the `rea-agents` npm package); this plugin owns the page, job orchestration, diagnostics and chat workbench.

DSH ships a general chat surface. Reverse engineering is a long-running, tool-heavy task with lots of evidence, so plain chat cannot show engine state or let you repeatedly pick a target, action and engine. `dsh-rea` wraps REA's MCP tools and CLI in a three-tab workbench — **Chat, Trajectory, Stats** — with a persistent analysis rail on the right.

Everything runs locally. Conclusions carry evidence and limits; inference is not dressed up as proof.

## Features

### v8.1 workbench

- **Full-page workbench** opened from the sidebar entry, not a modal or drawer.
- **Chat**: transcript on the left, a ~22% analysis rail on the right (target, action, engine), a compact **Run** button at the bottom, and a run summary under the composer (turns, steps, tok/s, tokens, cache, context).
- **Trajectory**: a role-colored timeline that keeps tool calls, assistant replies and context injection separate.
- **Stats**: a 27% sub-agent rail with status, tokens and duration. With no data it shows only "No sub-agents."; a failed poll keeps the last snapshot instead of flashing an error.
- **Collapsible activity**: a tool turn opens as "Running · N steps", then settles into "Finished in Xs · N steps · context · tools". The collapsed state survives a full page reload.
- **Contract self-healing**: the page polls `/rea/api/status` every 5s with `cache: 'no-store'`; the contract warning clears after a Host reload.

### v8.1 conversation

- **Markdown answers**: paragraphs, H2–H4 headings, ordered/unordered lists, quotes, fenced code, bold, inline code and links. No more flattening `**bold**` and `## headings` into plain text.
- **Structured system prompt**: lead with the conclusion, then short paragraphs; bold key numbers, use lists for parallel points; tables stay forbidden.
- **Whole-page file drop**: any file type, including `.exe`, not just images.

## File drop

Drag a file anywhere onto the workbench. A "Drop to add to the conversation" overlay appears. On release:

1. the page reads the bytes and calls `POST /rea/api/files/import`;
2. the Host writes a copy to `<dataDir>/imports/drea-<timestamp>-<name>`;
3. the Host returns an absolute path; the composer inserts `@<path>` (`@"<path>"` when the path has spaces);
4. on the next turn the Agent can pass that path to REA tools or read it with its own tools.

Behavior and limits:

- **Types**: no extension filter. DSH Harness only accepts `image/png`, `image/jpeg`, `image/webp` and `image/gif`; this plugin accepts any type and is a strict superset. `.exe` has been verified byte-for-byte (a 12.3 MiB `micro.exe` kept the same SHA-256 before and after import).
- **Size**: up to **64 MiB** per file; the import endpoint accepts a 96 MiB body (about 86 MiB after base64 encoding).
- **Why copy to disk**: the DSH renderer exposes no Electron `File.path`, `window.webUtils` or `window.require`, so the page cannot read the native absolute path. Sending bytes back to the local Host is the only way to give the Agent a real path without an external upload.
- **Not an upload**: files stay under the local `imports/` directory.
- **Refused while running**: drops are ignored during `busy`, `sending` or `stopping`.
- **Cleanup**: copies are not deleted automatically; remove them when no longer needed.

## Quick start

Prerequisites:

- a working **DeepSeek Harness** desktop app;
- **Node.js ≥ 22**;
- a usable **REA CLI** (`rea-agents`) and at least one analysis engine (Ghidra, IDA, Hopper or Kuna);
- optional: JDK 25 for Ghidra, plus engine paths for your platform.

### 1. Prepare REA

```bash
npm install --global rea-agents
rea --help
```

You can skip the global install and point `reaScript` at the `rea.mjs` inside your `npx` cache; the real path depends on how you installed it.

### 2. Install the plugin

DSH → Plugins → Add plugin → select this repository directory (`D:\dsh\plugins\dsh-rea`). Refresh the page afterwards; the client module registers on page load.

### 3. Check the environment

Open **REA Workbench**. `MCP connected` in the header means the Host half and the REA MCP server are healthy. If a contract warning appears, wait up to 5s for the page to self-heal; if it persists, toggle the plugin off and on.

Or verify from a terminal:

```bash
npm run verify
```

## Usage

### Workbench chat

1. Enter a target path, or click **Select** to browse;
2. choose an action (overview, binary analysis, Qt project, …) and an engine (auto / Ghidra / IDA / Hopper / Kuna);
3. click **Run**, or type a question and press Enter;
4. while a tool turn runs, an expandable process summary sits above the answer; it collapses when the turn settles;
5. click **Finished** to inspect context, reasoning and tool calls.

### Through MCP

The plugin registers REA as a stdio MCP server (`serverName = rea`) and exposes tools as `mcp__rea__*`, so the Agent can choose tools itself instead of following a fixed form.

### Through the CLI

The repository ships an operations CLI:

```bash
node lib/cli.js doctor     # environment diagnostics
node lib/cli.js verify     # contract and build checks
node lib/cli.js plan       # inspect an analysis plan
node lib/cli.js analyze    # run one analysis
node lib/cli.js catalog    # list tools/commands
```

See [docs/CLI.md](docs/CLI.md) for all flags.

## Architecture

```
src/shared    Pure functions and contracts: version, DTOs, commands, targets, activity projection
src/host      Host half: config, runtime probe, jobs, history, MCP mount, /rea/api routes
src/host/rea-adapter.ts   REA CLI adapter boundary (version range, command mapping)
src/client    Sidebar entry + full-page workbench (chat / trajectory / stats)
src/cli       Operations CLI (doctor / verify / plan / analyze / catalog)
docs          Contract, architecture, CLI, compatibility, rollback, design, acceptance
```

The Host half exposes status, history, jobs, folder picking, sub-agents and file import through `/rea/api/*`. The Client half depends only on DTOs and SSE; it never touches engine processes. The contract version is **8**; v8.1 only adds backward-compatible optional fields.

See [docs/CONTRACT.md](docs/CONTRACT.md) for the API, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) / [docs/SPEC-v8.1.md](docs/SPEC-v8.1.md) for design decisions.

## Configuration

Defaults target a local Windows setup; override them in the plugin config:

| Key | Default | Meaning |
| --- | --- | --- |
| `engineRoot` | `D:/rea-engines` | Root for engines and the bundled Node |
| `nodeExecutable` | `<engineRoot>/node-v22.23.5-win-x64/node.exe` | Node used by the plugin |
| `reaScript` | `.../rea-agents/scripts/rea.mjs` | REA CLI entry |
| `ghidraHome` | `<engineRoot>/ghidra_12.2_PUBLIC` | Ghidra install |
| `javaHome` | `<engineRoot>/jdk-25` | JDK used by Ghidra |
| `mcpServerName` | `rea` | MCP server name |
| `jobTimeoutMs` | `330000` | Per-job timeout |
| `maxJobs` | `2` | Parallel job limit |
| `maxOutputChars` | `200000` | Per-run output cap |
| `dataDir` | `~/.dsh/dsh-rea` (honors `DSH_HOME`) | History, logs and `imports/` |

Engine and Node paths are injected into the REA child process only; the global `PATH` and `JAVA_HOME` are untouched.

## Development

```bash
npm install
npm run ci:fast    # typecheck + tests
npm run ci         # ci:fast + build + verify (required before commit)
```

Tests cover dropped-file import (`.exe` byte equality, path sanitizing, empty/invalid base64, size limit), Markdown parsing (paragraphs, headings, lists, bold, inline code, links, no false italics on snake_case), plus the existing routes, history, MCP and UI projection.

Build output goes to `lib/`; no other build directory is kept before delivery.

## FAQ

**Will an `.exe` drop fail?**
No. Neither the page nor the Host filters by extension; `.exe` bytes have been verified identical. Only empty or oversized files are rejected.

**Why is my file copied into `imports/`?**
The DSH page cannot read the native absolute path of a dropped file, so the Host stores a local copy and hands the Agent a stable path.

**Old answers still look dense.**
Markdown rendering applies to new answers only; turns already persisted as plain text are not reflowed. Ask again to see the new format.

**MCP says disconnected.**
Check the Node/Ghidra/JDK diagnostics on the Runtime tab, then confirm `reaScript` is executable. `npm run verify` checks the contract and build.

**Does the plugin install REA or engines for me?**
No. REA, Ghidra and the JDK are yours to install; the plugin only probes, orchestrates and displays.

**Which platforms are supported?**
The Host half is Node and is portable in principle; defaults and real-device acceptance currently target Windows. On macOS/Linux, adjust engine paths and executable names.

## Documentation

- [Contract](docs/CONTRACT.md)
- [Workbench design](docs/WORKBENCH-DESIGN.md)
- [Chat UX](docs/WORKBENCH-CHAT-UX.md)
- [Agent design](docs/AGENT-DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Compatibility](docs/COMPAT.md)
- [CLI](docs/CLI.md)
- [Snapshot & recovery](docs/SNAPSHOT.md)
- [Rollback](docs/ROLLBACK.md)
- [Testing](docs/testing.md)
- [v8.1 spec](docs/SPEC-v8.1.md)
- [Handoff](docs/HANDOFF.md)

## Credits & license

- Reverse-engineering capability, MCP tools and CLI belong to [REA](https://github.com/morluto/rea) and are used under its MIT license.
- This plugin is released under the **Apache License 2.0**; see [LICENSE](LICENSE).
- DeepSeek Harness and its client UI belong to their respective authors.

## Disclaimer

Use this tool only on software you own or are authorized to analyze. Do not use it to bypass authorization, crack commercial software or evade legal protection. Results may be incomplete; trust the evidence.
