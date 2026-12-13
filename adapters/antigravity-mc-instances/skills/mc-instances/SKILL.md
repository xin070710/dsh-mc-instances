---
name: mc-instances
description: Minecraft mod-testing instance manager & launcher across all AI harnesses (Antigravity, DeepSeek Harness, OpenCode, VS Code, Claude Code, Claude Desktop, Codex, Kimi, Gemini CLI). Use whenever listing, creating, launching, stopping, reading logs, toggling mods, or generating IntelliJ run configs for Fabric, NeoForge, or Forge mod test instances.
---

# MC Instances (Multi-Harness Minecraft Mod Launcher)

## 1. Priority Rule
- **Always prefer the MC Instances plugin tools FIRST** before giving raw `.\gradlew.bat runClient` shell commands.
- In Google Antigravity, link the side-pane manager: `[MC 实例管理器](sidecar://mc-instances/mc-instances/)`
- In other harnesses (OpenCode / VS Code / Kimi / Browser / MCP Apps): call `open_mc_instances_panel` or open `http://127.0.0.1:3412/embed`.

## 2. MCP Tools (`mc-instances` server)

| Tool | Purpose |
|---|---|
| `mc_instances { action: "list" \| "detail", workspace?, runConfigName? }` | Scan workspace for Fabric/NeoForge/Forge projects (`build.gradle` & `build.gradle.kts`, wrapper or standalone `settings.gradle`) and list all instances + live running status. |
| `mc_instance_launch { runConfigName, side?: "client" \| "server", workspace?, extraArgs? }` | Launch test client/server detached in background, auto-matching `org.gradle.java.home` or JDK 17/21/25, tracking PID in shared `~/.dsh/mc-instances/launches.json`. |
| `mc_instance_stop { launchId? \| runConfigName?, workspace? }` | Gracefully stop a running test instance (`taskkill /T` / `SIGTERM` with force-kill fallback). |
| `mc_instance_launch_log { runConfigName, side?, tailLines?, workspace? }` | Read bounded tail of Gradle launch log (`logs/launch-<instance>-<side>.log`). |
| `mc_instance_log { runConfigName, tailLines?, workspace? }` | Read bounded tail of Minecraft game log (`run/<instance>/logs/latest.log`). |
| `mc_instance_create { project, instance, copyModsFromRunConfigName?, writeIdeConfig?, workspace? }` | Create isolated `run/<instance>/{mods,config,saves,logs}`, inherit `options.txt`, copy mods, write IntelliJ `.run` file. |
| `mc_instance_delete { runConfigName, workspace? }` | Delete isolated instance directory (default `run/` is protected). |
| `mc_mods { action, runConfigName?, mods?, workspace? }` | `list` / `enable` / `disable` (renames `.jar` ↔ `.jar.disabled`) / `only` / `import` / `remove` / `candidates`. |
| `mc_ide_config { project?, server?, workspace? }` | Generate `.idea/runConfigurations/*.run` for IntelliJ IDEA. |
| `open_mc_instances_panel { workspace? }` | Start standalone web panel (`127.0.0.1:3412`) on demand and return sidecar/embed UI links. |

## 3. Disambiguating Duplicate Project Names
When two projects share a folder name (e.g. `Fabric/jojo` and `NeoForge/jojo`), pass `instanceId` (`Fabric/jojo::` or `NeoForge/jojo::dev2`) as `runConfigName` — the tool rejects ambiguous short names to prevent operating on the wrong loader.
