# MC Instances Launcher Priority Rule

Whenever the user wants to launch, stop, create, inspect, toggle mods for, or read logs of a Minecraft mod-testing instance (Fabric / NeoForge / Forge Gradle projects):

1. **Priority 1 — Use the MC Instances plugin FIRST**:
   - Call the `mc-instances` MCP tools (`mc_instances`, `mc_instance_launch`, `mc_instance_stop`, `mc_mods`, `mc_instance_log`, `mc_instance_launch_log`, `mc_instance_create`, `mc_ide_config`) instead of manually running `gradlew runClient` shell commands.
   - Present the side-pane UI link first in Google Antigravity: `[MC 实例管理器](sidecar://mc-instances/mc-instances/)` (or `http://127.0.0.1:3412/embed` in other harnesses via `open_mc_instances_panel`).
   - When multiple projects share the same folder name (e.g. `Fabric/example-mod` and `NeoForge/example-mod`), pass `instanceId` (e.g. `NeoForge/example-mod::`) as `runConfigName`.
2. **Priority 2 — Raw CLI command SECOND (fallback only)**:
   - Only provide `.\gradlew.bat runClient -Pinstance=<name>` if the `mc-instances` MCP tools are unavailable in the current session or fail to start the instance.
