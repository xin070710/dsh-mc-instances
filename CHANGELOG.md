# Changelog

## 1.1.0 — 2026-12-13

### Bug fixes
- **Duplicate `runConfigName` disambiguation (`src/index.js`, `src/profiles.js`)**: Agent tools (`mc_instances`, `mc_mods`, `mc_instance_log`, `mc_instance_delete`, `mc_instance_launch`, `mc_instance_launch_log`) now match `instanceId` first and reject ambiguous short names (e.g. `Fabric/example-mod` vs `NeoForge/example-mod`); `mc_instance_create` passes `project.relPath` instead of `project.name` when writing `.idea/runConfigurations/*.run`.
- **Security & cross-platform path fixes (`src/index.js`, `src/profiles.js`, `src/launcher.js`)**: `mc_mods remove` validates basenames (blocking `../` traversal), replaces hardcoded Windows `\\` with `path.join`, `mc_mods only` accepts names without `.jar`, `importMod` guards against self-copy truncation, and `launcher.js` rejects Windows `cmd.exe` shell metacharacters in `extraArgs`/instance names.
- **Gradle & JDK detection fixes (`src/profiles.js`, `src/launcher.js`)**: added Kotlin DSL (`build.gradle.kts`) and standalone `settings.gradle` (wrapper-less, system/workspace `gradle` fallback) detection; fixed `probeWorkspace()` to match `scan()` (`gradlew` + ordinary non-`-Pinstance` projects); fixed `probeGradleJavaHome` ignoring `#` comments; fixed `javaMajor` parsing Java 8 (`"1.8.0"`); fixed `resolveJavaHome` preferring exact JDK major matches over unknown dirs; removed double-quoting on `-Pinstance=` args and duplicate `--args=--nogui`.
- **Memory & performance fixes (`src/profiles.js`, `src/launcher.js`, `src/panel-api.js`, `client.js`)**: `readLog` / `readLaunchLog` now use bounded tail reading (512 KiB max) to prevent OOM on huge logs; `enrichInstance` now uses `runtime.extras()` cache; `activeLaunch` compares Windows workspace paths case-insensitively; `dispose()` clears active `stopTimer`s; `client.js` scopes `launchOf` by workspace, resets `candidates` on workspace switch, and follows session workspace changes.

### Multi-harness adapters
- Added universal Stdio MCP + MCP Apps (`ui://mc-instances/panel`) server `bin/mc-instances-mcp.mjs` (10 tools including new `mc_instance_stop` & `open_mc_instances_panel`).
- Added standalone PCL2-style web panel server `bin/mc-instances-server.mjs` (`http://127.0.0.1:3412/embed`) & UI `bin/panel-ui.mjs`.
- Added native adapters, portable path resolver (`bin/resolve-paths.mjs` persisting `~/.dsh/mc-instances/paths.json` with zero hardcoded personal paths), and installer `bin/install-all-harnesses.mjs`: Antigravity 2.x sidecar UI plugin (`sidecar://mc-instances/mc-instances/`), Antigravity IDE / VS Code sidebar extension (`Ctrl+Shift+M`), OpenCode SolidJS companion (`mc-instances-companion`, auto-hide on non-MC workspaces), plus MCP & skills for Claude Code, Claude Desktop (including v6+ `Claude-Data` MSIX layout), Codex, Kimi, and Gemini CLI.

## 1.0.6 — 2026-11-21

- Filter/sort toolbar button with loader, MC version, running state, mod and multi-instance filters.
- Default sort is MC version descending, with ascending/descending switching and version-number comparison.
- Recently launched instances (last 24 hours, plus all running instances) are pinned in their own group at the top.
- Dark-theme polish: primary button text, native option colors, shadows, and pinned-group accent use theme tokens.

## 1.0.5 — 2026-11-20

- Detect standard Minecraft projects that do not implement `-Pinstance` isolation; they appear with their default `run/` instance instead of being skipped.
- Detect projects that only ship `gradlew` (no `gradlew.bat`) on Windows; launch them through Git Bash when available.
- Projects without isolation now show a “default run only” hint; creating extra instances is rejected with a clear message.

## 1.0.4 — 2026-11-16

- Re-release under the `xin070710` account with a clean commit history and no old account references.

## 1.0.3 — 2026-11-16

- `config.workspace` now also seeds the panel's workspace switcher and default workspace (not only the agent tools).
- Add a panel test for the configured default workspace.

## 1.0.2 — 2026-11-16

- Expand the plugin detail page and update the design/market notes.

## 1.0.1 — 2026-11-16

- Add `config.workspace` as a default workspace for the agent tools and document it.
- The public package contains no machine-specific workspace or JDK paths; JDK discovery now uses the project's `org.gradle.java.home`, `DSH_MC_JDK17/21/25`, `JAVA_HOME`, and common install locations.
- Generic example project names in docs and tool descriptions.

## 1.0.0 — 2026-11-16

First public release.

### Panel

- PCL2-style right-sidebar tab: project-grouped instance cards, loader/MC/JDK/mod counts, last activity, search and loader/running filters.
- Launch and stop `gradlew runClient` / `runServer -Pinstance=…` in the background, with PID, uptime, persistent launch records and graceful-then-forced process-tree stop.
- Game log and Gradle launch log panes with auto-refresh, error/warning highlighting, copy path and reveal.
- Enable/disable mods by renaming, "only this one", import from workspace candidates, delete with confirmation.
- Create/delete instances (inherits `options.txt`, can copy mods), open game/project folders, generate IntelliJ run configurations.
- Duplicate project names are disambiguated with `projectRelativePath::instanceName`; IDE run config names get a project prefix on collision.

### Entry points and settings

- Session-header button, right-sidebar guide card, and the “MC instances” tab.
- Auto-hide when neither the current workspace (including subdirectories) nor its direct parent has an MC project/instance. The header button and guide card both disappear; `Ctrl+Alt+M` (`⌘⌥M` on macOS) opens the panel while hidden. The setting lives in the panel gear and `localStorage` (`dsh.mc-instances.autoHideEmpty`).
- Workspace switcher over registered DSH workspaces, with a safe default workspace fallback.

### Host

- Loopback-only panel API with an exact custom header, strict JSON content type, body cap, and no arbitrary executable opening.
- Bounded workspace scans (5000 directories / 3 seconds) and bounded parent probes.
- Zero runtime dependencies; `@deepseek-ai/dsh-tools` is an optional peer with a bundled fallback.

## 0.2.0

- Internal pre-release used for local development.
