<div align="center">

[简体中文](README.md) · **English**

# dsh-rea

###  REA reverse-engineering, packaged as a DeepSeek Harness plugin

From binaries and installers to runtime behavior: pick a target in the workbench, hit Run, read the evidence, and reverse-engineer. The workbench flow is more controllable and effective than MCP or direct commands, and lets you adjust the plugin to fit the case.

[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-4493F8?style=flat-square)](https://github.com/deepseek-ai)
[![REA](https://img.shields.io/badge/REA-v7-000000?style=flat-square)](https://rea.tools/)
[![Node](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](#)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square)](LICENSE)

[Quick start](#quick-start) · [Features](#features) · [File drop](#file-drop) · [Architecture](#architecture) · [Configuration](#configuration) · [FAQ](#faq) · [Documentation](docs/CLI.md)

<code>npm run ci</code>

</div>

> [!IMPORTANT]
> This repository is a **third-party DeepSeek Harness (DSH) plugin**.
> The reverse-engineering capability comes from [REA](https://rea.tools/) (the `rea-agents` npm package); this plugin owns the page, job orchestration, status diagnostics and the chat workbench.



Analysis runs entirely on this machine. Every conclusion carries evidence and its limits; inference is never dressed up as proof.

## Features

### Workbench

- **Full-page workbench**: opens from the sidebar "REA Workbench", not a modal or a side drawer.
- **Chat page**: streaming chat; follows familiar usage habits.
- **Trajectory page**: a role-colored timeline that separates tool calls, assistant replies and context injection instead of mixing them into chat bubbles.
- **Contract self-healing**: the page polls `/rea/api/status` every 5 seconds with `cache: 'no-store'`; after a Host reload the contract warning at the top disappears by itself.

### Chat experience

Work and Q&A can both be a minimal-loop agent.



Details and limits:

- **Types**: no extension filter. Native DSH Harness drag-and-drop only accepts `image/png`, `image/jpeg`, `image/webp` and `image/gif`; this plugin accepts any type, a strict superset. `.exe` has been verified byte-identical (a 12.3 MiB `micro.exe` kept the same SHA-256 before and after import).
- **Size**: up to **64 MiB** per file; the import endpoint accepts a request body up to 96 MiB (about 86 MiB after base64 encoding).
- **Refused while running**: `busy`, `sending` and `stopping` reject drops, so files are not injected into a running turn.
- **Cleanup**: copies under `imports/` are not deleted automatically; clean them up when no longer needed.

## Quick start

Prerequisites:

- a working **DeepSeek Harness** (desktop app, or a `web` profile);
- **Node.js ≥ 22** (used by the REA child process; you can also point the plugin at a standalone Node);
- a usable **REA CLI** (`rea-agents`) and at least one reverse-engineering engine (one of Ghidra, IDA, Hopper or Kuna);
- optional: JDK 25 (required by Ghidra).

### 1. Install the plugin

Install it into a DSH profile, then restart DSH (or refresh the page). Pick either source.

**npm (prebuilt, recommended)**

```bash
dsh plugin --profile desktop add dsh-rea-studio
```

For a web profile, replace `desktop` with `web`. You can also use DSH → Plugins → Add plugin and enter the package name `dsh-rea-studio`.

**GitHub (source)**

```bash
dsh plugin --profile desktop add github:xzgjj/dsh-rea
```

You can also enter `https://github.com/xzgjj/dsh-rea` in Add plugin. A source install runs the build script locally, which pnpm blocks by default; on the first failure, add `dsh-rea-studio` under `allowBuilds` in that profile's `pnpm-workspace.yaml` as the error suggests, then run it again. Pin a commit with `github:xzgjj/dsh-rea#<commit>`.

> The npm package `dsh-rea` is a different adapter that only wires up the REA MCP server; it is not this workbench. This plugin is published as **`dsh-rea-studio`**.

### 2. Prepare REA

```bash
npm install --global rea-agents
rea --help
```

You can skip the global install and point `reaScript` at the `rea.mjs` inside your `npx` cache. The real path depends on how you installed it; trust your machine.

### 3. Configure the plugin

After installing, open DSH → Plugins → dsh-rea → Config and fill in the paths from the Configuration section below. The defaults in this repository mirror the author's machine and point at paths that do not exist on yours; they are not portable defaults.

### 4. Check the environment

Open "REA Workbench" in the sidebar → `MCP connected` in the header means the Host half and the REA MCP server are healthy. If a contract warning appears, wait up to 5 seconds for the page to self-heal; if it persists, toggle the plugin off and on again on the Plugins page.

Developers can also verify from a repository checkout:

```bash
npm run verify
```

## Usage

### Workbench chat

1. Enter a target path in "Analysis settings", or click "Select" to browse for a directory;
2. choose an action (overview, binary analysis, Qt project, etc.) and an engine (auto / Ghidra / IDA / Hopper / Kuna);
3. click "Run", or type a question in the input box and press Enter;
4. while a tool turn runs, an expandable process summary sits above the assistant row; it collapses automatically when the turn ends;
5. open "Finished" when you need details: context, reasoning and tool calls.

### Through MCP

The plugin registers REA as a stdio MCP server (`serverName = rea`) and exposes its tools to the Agent as `mcp__rea__*`. This suits an Agent that chooses tools itself instead of following a fixed form.

### Through the CLI

The repository ships an operations CLI:

```bash
node lib/cli.js doctor     # environment diagnostics
node lib/cli.js verify     # contract and build checks
node lib/cli.js plan       # inspect an analysis plan
node lib/cli.js analyze    # run one analysis
node lib/cli.js catalog    # list available tools/commands
```

See [docs/CLI.md](docs/CLI.md) for all flags.

## Architecture

```
src/shared    Pure functions and contracts: contract version, DTOs, commands, target resolution, activity projection
src/host      Host half: config, runtime probe, jobs, history, MCP mount, /rea/api routes
src/host/analysis.ts  Analysis orchestration shared by HTTP and CLI
src/host/rea-adapter.ts   REA CLI adapter boundary (version range, command mapping)
src/client    Sidebar entry + full-page workbench (chat / trajectory / stats)
src/cli       Operations CLI (doctor / verify / plan / analyze / catalog)
docs          CLI and testing conventions
```

The Host half exposes status, history, jobs, folder picking, sub-agents and file import through `/rea/api/*`; the Client half depends only on DTOs and SSE and never touches engine processes directly. The contract version is **8**; v8.1 only adds backward-compatible optional fields.

See [docs/CLI.md](docs/CLI.md) for CLI usage and [docs/testing.md](docs/testing.md) for the test conventions.

## Configuration

After installing, open DSH → Plugins → dsh-rea → Config. These paths must be your own; the defaults in this repository mirror the author's machine and are not portable.

| Key | What to put there |
| --- | --- |
| `engineRoot` | Root for engines and the standalone Node, e.g. `D:/rea-engines` |
| `nodeExecutable` | A Node ≥ 22 executable, e.g. `<engineRoot>/node-v22.23.5-win-x64/node.exe` |
| `reaScript` | `scripts/rea.mjs` inside the `rea-agents` package; for a global install use `npm root -g`, for npx look under `~/.npm/_npx` |
| `ghidraHome` | Ghidra install directory, e.g. `<engineRoot>/ghidra_12.2_PUBLIC` |
| `javaHome` | JDK 25 directory (used by Ghidra), e.g. `<engineRoot>/jdk-25` |
| `mcpServerName` | Default `rea`; normally unchanged |
| `jobTimeoutMs` | Per-job timeout, default `330000` ms |
| `maxJobs` | Parallel job limit, default `2` |
| `maxOutputChars` | Per-run output cap, default `200000` |
| `dataDir` | History, logs and `imports/`; default `~/.dsh/dsh-rea` (honors `DSH_HOME`) |

Engine and Node paths are injected into the REA child process only; the global `PATH` and `JAVA_HOME` are untouched.

## Development

```bash
npm install
npm run ci:fast    # typecheck + 279 cases
npm run ci         # ci:fast + build + verify (required before commit)
```

Tests cover dropped-file import (including `.exe` byte equality, path sanitizing, empty/invalid base64 and size limits), Markdown parsing (paragraphs, headings, lists, bold, inline code, links, no false positives on snake_case) plus the existing routes, history, MCP and UI projection.

Build output goes to `lib/`; no other build directory is kept before delivery.

## FAQ

**Will dropping an `.exe` fail?**
No. The front end does not filter by extension and the Host does not validate the type; `.exe` bytes have been verified identical. Only size and empty files are rejected.

**Why is the file copied into `imports/`?**
Because the DSH page cannot obtain the native absolute path of a dropped file. Copying it into a local directory gives the Agent a stable path.

**Old answers still have no paragraphs?**
Markdown rendering only affects new answers; turns already persisted as plain text are not reflowed. Ask again to see the new format.

**What if MCP shows disconnected?**
First check the Node, Ghidra and JDK diagnostics on the "Engines and runtime" page; then confirm the `reaScript` path is executable. `npm run verify` checks the contract and the build.

**Is the npm package `dsh-rea` this plugin?**
No. That package only wires up the REA MCP server; this workbench is published as `dsh-rea-studio` — see Quick start for the install command.

**Does this plugin install REA or engines for me?**
No. REA, Ghidra and the JDK are yours to install; the plugin only probes, orchestrates and displays.

**Which platforms are supported?**
The Host half is Node and portable in principle; current defaults and real-device acceptance target Windows. On macOS/Linux, adjust the engine paths and executable names yourself.



## Credits & license

- The reverse-engineering capability, MCP tools and CLI belong to [REA](https://github.com/morluto/rea) and are used under its MIT license.
- This plugin is released under the **Apache License 2.0**; see [LICENSE](LICENSE) for the full text.
- DeepSeek Harness and its client UI belong to their respective authors.

## Disclaimer

Use this tool only on software you own or are authorized to analyze. Do not use it to bypass authorization, crack commercial software or evade legal protection. Analysis results may be incomplete; conclusions should rest on evidence.
