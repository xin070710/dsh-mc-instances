<div align="center">

<img src="assets/icon-180.png" width="88" height="88" alt="dsh-mc-instances icon">

# dsh-mc-instances · MC Instances Manager

**PCL2-style Minecraft Mod-Testing Instance Manager & Universal Multi-Harness MCP Launcher**

English | [简体中文](README.zh.md)

[![Release](https://img.shields.io/github/v/release/xin070710/dsh-mc-instances?style=flat-square&color=2ea44f)](https://github.com/xin070710/dsh-mc-instances/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f.svg?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white)](package.json)
[![MCP](https://img.shields.io/badge/MCP-10%20Tools%20%2B%20UI-4f8cff?style=flat-square)](bin/mc-instances-mcp.mjs)
[![Harnesses](https://img.shields.io/badge/harnesses-9%20supported-8b5cf6?style=flat-square)](#multi-harness-support)

[Features](#-features) · [Supported Harnesses](#-multi-harness-support) · [Install](#-install) · [Agent Tools](#-agent--mcp-tools-10) · [Configuration](#-configuration) · [Changelog](CHANGELOG.md)

</div>

---

<p align="center">
  <img src="docs/preview.svg" alt="PCL2-style MC Instances Manager Preview" width="900">
</p>

**Manage isolated Fabric / NeoForge / Forge test instances from inside your AI coding harness — with one click or one sentence.**

Every Minecraft mod developer ends up maintaining per-instance test directories (`gradlew runClient -Pinstance=<name>` → `run/<name>/{mods,config,saves,logs}`). Normally those isolated instances never appear in IntelliJ's run dropdown, swapping test mod packs requires manual file juggling, and logs are scattered across folders.

Originally built for **DeepSeek Harness (DSH)** and expanded in **v1.1.0** into a **zero-dependency, multi-harness companion suite**, `dsh-mc-instances` shares one unified core (`src/` + persisted `~/.dsh/mc-instances/launches.json`) across **9 AI harnesses** — never modifying your Gradle build scripts and never deleting mods when toggling them off.

> [!TIP]
> **Using Blockbench for Minecraft models too?** Pairs seamlessly with [**Blockbench Harness Hub**](https://github.com/xin070710/blockbench-harness-hub) — its live 3D studio automatically detects `dsh-mc-instances` and adds a 1-click **`▶ MC 实例`** jump button to launch and test your exported models in-game.

---

## ✨ Features

| Area | Capability |
|---|---|
| **PCL2-Style Live Panel** | Grouped by project with loader (`Fabric` / `NeoForge` / `Forge`), MC version, JDK, mod count, and last-active time. Supports search, loader/version/running/mod/multi-instance filters, custom sorting, and pins instances launched within the last 24 hours at the top. |
| **Workspace-Aware Auto-Hide** | Auto-detects the active session workspace (including subdirectories & parent). When no MC projects exist nearby, header buttons and guide cards auto-hide cleanly (`Ctrl+Alt+M` / `⌘⌥M` always opens the panel on demand). |
| **1-Click Launch & Clean Stop** | Starts `gradlew runClient -Pinstance=…` (or `runServer`) in the background with live PID and uptime, persists active launches across reloads to prevent duplicates, and cleanly terminates the entire process tree (graceful close → 5s fallback kill). |
| **Dual Log Viewer** | Live auto-refreshing **Game log** (`run/<instance>/logs/latest.log`) and **Gradle launch log** (`logs/launch-<instance>-<side>.log`) with error/warning highlighting and bounded tail reading (512 KiB cap, zero OOM risk). |
| **Non-Destructive Mod Toggles** | Enable/disable by renaming `xxx.jar` ⇄ `xxx.jar.disabled` (zero deletion), **Keep Only** single-mod isolation, and 1-click workspace candidate import from `_shared/`, `_mods/`, and sibling instances. |
| **IntelliJ Run Configs** | Writes standard `.idea/runConfigurations/<project>-<instance>.run` (`GradleRunConfiguration`) with automatic prefix disambiguation when duplicate project names exist (e.g. `Fabric/example-mod` vs `NeoForge/example-mod`). |
| **Broad Gradle & JDK Support** | Detects Groovy (`build.gradle`), Kotlin DSL (`build.gradle.kts`), wrapper-less `settings.gradle` projects, plain projects without `-Pinstance`, and JDK 8 / 17 / 21 / 25 automatically. |

---

## 🧩 Multi-Harness Support

All 9 harnesses share the exact same scanning engine, process registry (`~/.dsh/mc-instances/launches.json`), and zero-hardcode path resolver (`~/.dsh/mc-instances/paths.json`):

| Harness | Integration | Sidebar / UI Entry |
|---|---|---|
| **DeepSeek Harness (DSH)** | Native Cordis plugin (`src/index.js`, `client.js`) + skill | Native right-sidebar **MC instances** tab (`Ctrl+Alt+M`) |
| **Google Antigravity (v2.x)** | Stdio MCP (10 tools) + sidecar UI plugin (`mc-instances`) + rules & skill | Native sidecar pane: `sidecar://mc-instances/mc-instances/` |
| **Antigravity IDE / VS Code** | Stdio MCP + Webview sidebar extension (`adapters/vscode-mc-instances`) | Auxiliary bar webview (`Ctrl+Shift+M`) |
| **OpenCode Desktop & CLI** | Local MCP + SolidJS companion (`adapters/opencode-mc-instances`) | `/mc-instances` panel (auto-hides on non-MC workspaces) |
| **Claude Code CLI** | Universal Stdio MCP + `mc-instances` skill | `open_mc_instances_panel` → `http://127.0.0.1:3412/embed` |
| **Claude Desktop (MSIX v6+)** | Universal Stdio MCP + MCP App (`ui://mc-instances/panel`) | Inline MCP App / `http://127.0.0.1:3412/embed` *(Free plan has no right-side browser pane; paid `Code` tab supports Preview split)* |
| **OpenAI Codex (Desktop & CLI)** | `config.toml` MCP + MCP App + skill | `open_mc_instances_panel` / `http://127.0.0.1:3412/embed` |
| **Kimi Desktop & Daimon** | Daimon & Kimi Code MCP | Workbench browser (`http://127.0.0.1:3412/embed`) |
| **Gemini CLI** | `~/.gemini/settings.json` Stdio MCP | `open_mc_instances_panel` → `http://127.0.0.1:3412/embed` |

---

## 📦 Install

### Option A — DeepSeek Harness Plugin Market (DSH Users)

Open **Plugins → Plugin Market**, search for **`MC instances`** or **`dsh-mc-instances`**, and click Install. Or install directly from GitHub:

```sh
dsh plugin --profile web add github:xin070710/dsh-mc-instances
```

Restart `dsh web` (on Desktop, install via **Settings → Plugins** so it targets the active desktop profile).

### Option B — 1-Click Multi-Harness Installer (Antigravity, OpenCode, VS Code, Claude, Codex, Kimi, Gemini CLI)

```sh
git clone https://github.com/xin070710/dsh-mc-instances.git
cd dsh-mc-instances

# Inspect all detected AI harnesses on this machine
npm run status

# Install MCP, sidecar/sidebar UI adapters, rules & skills for every detected harness
npm run install-all

# Optional: pin a default Minecraft mod workspace during install
node bin/install-all-harnesses.mjs --install-all --workspace="/path/to/your/mc-mods"
```

> Standalone web panel server can also be started anytime via `npm run server` → `http://127.0.0.1:3412/embed`.

---

## 🛠️ Agent & MCP Tools (10)

Just ask your agent in natural language:

```text
list my Minecraft test instances
create an instance called dev2 for example-mod and copy JEI into it
keep only Pixelmon enabled in example-mod-dev2
launch NeoForge/example-mod:: and show me the startup log
generate IntelliJ run configurations for all projects
```

| Tool | Purpose |
|---|---|
| `mc_instances` | `action: list` scans all projects & instances; `action: detail` inspects one instance (supports `instanceId` disambiguation such as `NeoForge/example-mod::`) |
| `mc_instance_create` | Creates `run/<name>/{mods,config,saves,logs}`, inherits `options.txt`, optionally copies mods, and writes the IntelliJ `.run` config |
| `mc_mods` | `list` / `enable` / `disable` / `only` / `import` / `remove` / `candidates` (non-destructive `.jar` ⇄ `.jar.disabled` toggle) |
| `mc_instance_launch` | Launches `gradlew runClient -Pinstance=…` (or `runServer`) detached in background and returns `launchId`, PID, and log path immediately |
| `mc_instance_stop` | Cleanly stops a running instance process tree by `launchId` or `runConfigName` |
| `mc_instance_log` | Reads bounded tail of game log (`run/<instance>/logs/latest.log`, default 120 lines, up to 2000) |
| `mc_instance_launch_log` | Reads bounded tail of Gradle launch log (`logs/launch-<instance>-<side>.log`) |
| `mc_ide_config` | Writes `.idea/runConfigurations/*.run` for IntelliJ IDEA (`server: true` → `runServer`) |
| `mc_instance_delete` | Removes an isolated `run/<instance>/` directory (default `run/` and active launches are protected) |
| `open_mc_instances_panel` | Ensures the local panel server (`:3412`) is running and returns the Antigravity sidecar link + browser embed URL |

---

## ⚙️ Configuration

**Workspace resolution order**: tool argument `workspace` → environment variable `DSH_MC_WORKSPACE` → saved `~/.dsh/mc-instances/paths.json` → process current directory. (In Antigravity sidecar & DSH, the panel automatically follows the active session workspace.)

```sh
DSH_MC_WORKSPACE=/path/to/your/mods dsh web
```

Or configure the default workspace inside DSH's `cordis.patch.yml`:

```yaml
- id: mc-instances
  name: dsh-mc-instances
  config:
    workspace: /path/to/your/mods
```

**JDK resolution order**: project `gradle.properties` (`org.gradle.java.home`, ignoring `#` comments) → `DSH_MC_JDK17/21/25` → `JAVA_HOME` → exact major-version match across common JDK directories (`C:\Program Files\Java`, Eclipse Adoptium, Microsoft, `~/.jdks`, `/usr/lib/jvm`).

---

## 🔒 Safety & Behaviour Contract

- **Zero build-script edits**: Only reads `build.gradle` / `build.gradle.kts` / `settings.gradle`; writes stay strictly inside `run/`, `.idea/runConfigurations/`, and `logs/`.
- **Safe local API**: Loopback-only (`127.0.0.1` / `localhost`) + custom header gate (`x-dsh-mc-panel`) or per-session Antigravity sidecar token; refuses `../` path traversal, shell metacharacters, and launching executables from "open folder".
- **Bounded scans & memory**: Directory scans are capped at 5000 dirs / 3s; log reads use bounded 512 KiB tail slices.
- **Zero runtime npm dependencies**: Pure Node.js (`>=20`); `@deepseek-ai/dsh-tools` is an optional peer dependency with a built-in fallback.

---

## 🧑‍💻 Architecture & Development

```sh
npm test          # Runs all 26 unit, regression & multi-harness tests
npm run pack:dry  # Preview files included in the release package
```

- `src/profiles.js` — pure Node.js workspace scanner, Gradle/JDK resolver, mod & instance operations
- `src/launcher.js` — background process-tree launcher, persistent `launches.json` registry & log tailer
- `src/panel-api.js` — shared panel runtime & loopback-gated HTTP API
- `src/index.js` & `client.js` — native DeepSeek Harness Cordis plugin & React sidebar UI
- `bin/` — universal Stdio MCP + MCP Apps server (`mc-instances-mcp.mjs`), standalone HTTP panel (`mc-instances-server.mjs`, `panel-ui.mjs`), portable path resolver (`resolve-paths.mjs`), and multi-harness installer (`install-all-harnesses.mjs`)
- `adapters/` — native extensions for Google Antigravity 2.x, Antigravity IDE / VS Code, and OpenCode
- `tests/` — pure logic, bugfix regressions, panel API, launch/stop, and multi-harness end-to-end tests

Issues and PRs are welcome! Community market entry for DSH: [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) (`xin070710__dsh-mc-instances.yml`).

## 📄 License

[MIT](LICENSE) © dsh-mc-instances contributors
