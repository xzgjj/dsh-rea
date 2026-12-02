# REA workbench

Reverse-engineer local artifacts with [REA](https://github.com/morluto/rea) from inside DeepSeek Harness.

## What it adds

- **Sidebar entry**: open **REA workbench** from the left rail (same pattern as the other workbench plugins). The page shows MCP connection state, engine readiness (Ghidra, JDK, Node, REA), a large intent box with an analysis form, the loaded tool catalog (collapsed by default, Chinese summaries), and recent jobs.
- **REA tools**: the workbench mounts the DSH MCP client for `rea` itself, so the agent gets `mcp__rea__*` tools (for example `mcp__rea__open_binary`, `mcp__rea__binary_session`, `mcp__rea__discover_tools`) without any extra profile row.
- **Page-side analysis**: run overview, function dossier, decompile, string/identifier search, or instruction listing against a local target and read the result in the page. Long runs are jobs with cancel support.

## Isolation

Node, Ghidra, and the JDK live under `D:\rea-engines` and are passed only to the REA child process:
`GHIDRA_INSTALL_DIR` and `JAVA_HOME` are set on the mounted client's environment. Nothing is written to the user or machine environment, and no other project's Node runtime is touched.

| Component | Path |
|---|---|
| Node 22.23.5 | `D:\rea-engines\node-v22.23.5-win-x64\node.exe` |
| REA 7.0.0 | `D:\dsh\vendor\rea-agents\node_modules\rea-agents` |
| Ghidra 12.2 | `D:\rea-engines\ghidra_12.2_PUBLIC` |
| JDK 25 | `D:\rea-engines\jdk-25` |

## Using the page

1. **Status** — refresh after changing an engine; the MCP pill turns green once the client has registered tools.
2. **Analyze a target** — paste an absolute path, choose an operation, optionally name a function (or `0x` address) and provider, then run. Results show provider, duration, and truncation.
3. **Tool catalog** — filters the tools currently registered from the REA server.
4. **Tool catalog** — the MCP tools loaded into this session, with Chinese summaries for the common ones.

## CLI

`node bin/dsh-rea.mjs doctor|verify|plan|analyze|catalog` — see [CLI](CLI.md).

## Limits

- The workbench runs the same REA CLI the CLI command uses; a first native analysis imports the target into Ghidra and can take minutes.
- Native analysis needs Ghidra and a compatible JDK; without them only JavaScript/Electron, .NET, web, Android and capture analysis are available.
- The page is a control surface for status, quick runs, and recent jobs; full investigation conversations stay in the normal DSH chat (REA tools are available there as `mcp__rea__*`).
