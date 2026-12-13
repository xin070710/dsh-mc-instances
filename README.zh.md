<div align="center">

<img src="assets/icon-180.png" width="88" height="88" alt="dsh-mc-instances icon">

# dsh-mc-instances · MC 实例管理器

**PCL2 风格 Minecraft 模组测试实例管理器 & 跨宿主通用 MCP 启动器**

[English](README.md) | 简体中文

[![Release](https://img.shields.io/github/v/release/xin070710/dsh-mc-instances?style=flat-square&color=2ea44f)](https://github.com/xin070710/dsh-mc-instances/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f.svg?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white)](package.json)
[![MCP](https://img.shields.io/badge/MCP-10%20工具%20%2B%20面板-4f8cff?style=flat-square)](bin/mc-instances-mcp.mjs)
[![Harnesses](https://img.shields.io/badge/多宿主适配-9%20个环境-8b5cf6?style=flat-square)](#多宿主适配矩阵)

[核心能力](#-核心能力) · [多宿主适配](#-多宿主适配矩阵) · [快速安装](#-安装方式) · [Agent 工具](#-agent--mcp-工具10-个) · [配置与约定](#-配置与行为约定) · [更新日志](CHANGELOG.md)

</div>

---

<p align="center">
  <img src="docs/preview.svg" alt="PCL2 风格 MC 实例管理面板预览" width="900">
</p>

**在你的 AI 编程宿主里，用一句话或一次点击管理 Fabric / NeoForge / Forge 隔离测试实例。**

Minecraft 模组开发几乎都会搭一套「实例隔离」：`gradlew runClient -Pinstance=<名字>` 把游戏目录切到各自独立的 `run/<名字>/{mods,config,saves,logs}`。痛点在于——这些实例**不会自动出现在 IntelliJ 运行下拉框里**，切测试 mod 组合要手动挪文件，崩溃日志也散落各处。

本项目最初为 **DeepSeek Harness (DSH)** 打造，并在 **v1.1.0** 升级为**零第三方运行时依赖的跨宿主多端套件**：共享同一套核心引擎（`src/` + 落盘进程表 `~/.dsh/mc-instances/launches.json`），全面支持 **9 个主流 AI 宿主**；只读写 `run/`、`.idea/runConfigurations/` 与 `logs/`，绝不篡改 Gradle 构建脚本，禁用 mod 绝不删文件。

> [!TIP]
> **也在用 Blockbench 给 MC 做模型？** 本项目可与 [**Blockbench Harness Hub**](https://github.com/xin070710/blockbench-harness-hub) 无缝联动——Blockbench 实时 3D 视口会自动探测本插件并提供一键 **`▶ MC 实例`** 跳转，导出模型后直接进游戏实测。

---

## ✨ 核心能力

| 模块 | 能力说明 |
|---|---|
| **PCL2 风格侧边栏面板** | 按工程分组展示实例卡片，清晰标注加载器（`Fabric` / `NeoForge` / `Forge`）、MC 版本、JDK、mod 数与上次活动时间；支持搜索、多维筛选/排序，并将最近 24 小时启动过的实例置顶。 |
| **工作区感知与自动隐藏** | 自动跟随当前会话工作区（扫描含子目录与父目录）；附近没有 MC 工程时自动隐藏入口按钮与指南卡片，需要时随时按 `Ctrl+Alt+M`（macOS 为 `⌘⌥M`）呼出。 |
| **一键启停与进程树守护** | 后台拉起 `gradlew runClient -Pinstance=…`（或 `runServer`），实时展示 PID 与运行时长；运行记录落盘防重复启动，停止时先温和退出、5 秒后清理整棵进程树。 |
| **双日志实时查看** | 同时提供**游戏日志**（`run/<实例>/logs/latest.log`）与 **Gradle 启动日志**（`logs/launch-<实例>-<side>.log`），自动刷新、错误/警告高亮，并采用 512 KiB 有界尾部读取防止超大日志 OOM。 |
| **无损 Mod 开关与导入** | 勾选即启用/禁用（重命名 `xxx.jar` ⇄ `xxx.jar.disabled`，绝不删文件），支持「只留这一个」以及从 `_shared/`、`_mods/` 和其它实例一键导入候选 mod。 |
| **一键生成 IntelliJ 运行配置** | 自动生成标准 `.idea/runConfigurations/<工程>-<实例>.run`（`GradleRunConfiguration`），同名多加载器工程（如 `Fabric/example-mod` 与 `NeoForge/example-mod`）自动加前缀消歧，绿三角直接调试打断点。 |
| **广泛 Gradle / JDK 兼容** | 支持 Groovy (`build.gradle`)、Kotlin DSL (`build.gradle.kts`)、无 wrapper 的 `settings.gradle` 工程、无 `-Pinstance` 的普通工程，并自动匹配 JDK 8 / 17 / 21 / 25。 |

---

## 🧩 多宿主适配矩阵

全部 9 个宿主共享同一套核心扫描引擎、进程状态表（`~/.dsh/mc-instances/launches.json`）与零硬编码路径解析（`~/.dsh/mc-instances/paths.json`）：

| 宿主 | 接入形态 | 侧边栏 / 面板入口 |
|---|---|---|
| **DeepSeek Harness (DSH)** | 原生 Cordis 插件（`src/index.js` + `client.js`）+ 技能 | 右侧栏原生「MC 实例」tab（`Ctrl+Alt+M`） |
| **Google Antigravity (v2.x)** | Stdio MCP（10 工具）+ Sidecar 侧边栏插件 + 规则与技能 | 原生侧边栏：`sidecar://mc-instances/mc-instances/` |
| **Antigravity IDE / VS Code** | Stdio MCP + 右侧栏 Webview 扩展（`adapters/vscode-mc-instances`） | 辅助侧边栏 Webview（`Ctrl+Shift+M`） |
| **OpenCode Desktop & CLI** | 本地 MCP + SolidJS 伴侣插件（`adapters/opencode-mc-instances`） | `/mc-instances` 面板（非 MC 工作区自动隐藏） |
| **Claude Code CLI** | 通用 Stdio MCP + `mc-instances` 技能 | `open_mc_instances_panel` → `http://127.0.0.1:3412/embed` |
| **Claude Desktop (MSIX v6+)** | 通用 Stdio MCP + MCP Apps（`ui://mc-instances/panel`） | 对话内 MCP App / `http://127.0.0.1:3412/embed` *(免费套餐无右侧浏览器分栏；付费 `Code` 标签页支持 Preview 分屏)* |
| **OpenAI Codex (Desktop & CLI)** | `config.toml` MCP + MCP Apps + 技能 | `open_mc_instances_panel` / `http://127.0.0.1:3412/embed` |
| **Kimi Desktop & Daimon** | Daimon & Kimi Code MCP | Workbench 浏览器（`http://127.0.0.1:3412/embed`） |
| **Gemini CLI** | `~/.gemini/settings.json` Stdio MCP | `open_mc_instances_panel` → `http://127.0.0.1:3412/embed` |

---

## 📦 安装方式

### 方式一：DeepSeek Harness 插件市场（DSH 用户推荐）

打开 **插件 → 插件市场**，搜索 **`MC 实例`** 或 **`dsh-mc-instances`** 点安装；或直接装 GitHub 源码（无需构建）：

```sh
dsh plugin --profile web add github:xin070710/dsh-mc-instances
```

装完重启 `dsh web` 即可；桌面端请在应用内 **设置 → 插件** 安装。

### 方式二：多宿主一键安装（Antigravity、OpenCode、VS Code、Claude、Codex、Kimi、Gemini CLI）

```sh
git clone https://github.com/xin070710/dsh-mc-instances.git
cd dsh-mc-instances

# 体检本机已安装的 AI 宿主状态
npm run status

# 一键为全部已检测宿主安装 MCP、侧边栏扩展、规则与技能
npm run install-all

# 可选：安装时显式指定默认模组工作区
node bin/install-all-harnesses.mjs --install-all --workspace="/path/to/your/mc-mods"
```

> 也可以随时运行 `npm run server` 独立启动面板服务：`http://127.0.0.1:3412/embed`。

---

## 🛠️ Agent / MCP 工具（10 个）

直接用自然语言指挥 Agent 即可：

```text
帮我看下现在有哪些 Minecraft 测试实例
给 example-mod 新建一个叫 dev2 的实例，顺手把 jei 复制进去
把 example-mod-dev2 的 mod 只留 Pixelmon，其它都关掉
启动 NeoForge/example-mod:: 并查看启动日志
生成全部工程的 IntelliJ 运行配置
```

| 工具 | 作用 |
|---|---|
| `mc_instances` | `action: list` 列出全部工程与实例；`action: detail` 查看单个实例详情（同名工程请用 `instanceId` 如 `NeoForge/example-mod::` 精确消歧） |
| `mc_instance_create` | 新建隔离目录 `run/<名字>/{mods,config,saves,logs}`，继承 `options.txt`，可选复制 mod 并自动生成 IDE 运行配置 |
| `mc_mods` | `list` / `enable` / `disable` / `only` / `import` / `remove` / `candidates`（无损重命名切换） |
| `mc_instance_launch` | 后台直接拉起 `gradlew runClient -Pinstance=…`（或 `runServer`），立即返回 `launchId`、PID 与日志路径 |
| `mc_instance_stop` | 按 `launchId` 或 `runConfigName` 干净停止整个运行中进程树 |
| `mc_instance_log` | 读取**游戏侧**日志尾部（`run/<实例>/logs/latest.log`，默认 120 行，最多 2000 行） |
| `mc_instance_launch_log` | 读取 **Gradle 侧**启动日志尾部（`logs/launch-<实例>-<side>.log`） |
| `mc_ide_config` | 为全部或指定工程生成 `.idea/runConfigurations/*.run`（`server: true` 生成 `runServer` 配置） |
| `mc_instance_delete` | 删除指定隔离实例目录（默认 `run/` 与运行中实例受保护） |
| `open_mc_instances_panel` | 确保本机面板服务（`:3412`）运行，并返回 Antigravity 侧边栏链接与浏览器内嵌地址 |

---

## ⚙️ 配置与行为约定

**工作区解析优先级**：工具参数 `workspace` → 环境变量 `DSH_MC_WORKSPACE` → `~/.dsh/mc-instances/paths.json` 持久化默认工作区 → 进程当前目录。（Antigravity Sidecar 与 DSH 面板会自动跟随当前会话工作区。）

```sh
DSH_MC_WORKSPACE=/path/to/your/mods dsh web
```

也可在 DSH profile 的 `cordis.patch.yml` 中配置默认工作区：

```yaml
- id: mc-instances
  name: dsh-mc-instances
  config:
    workspace: /path/to/your/mods
```

**JDK 解析顺序**：工程 `gradle.properties` 的 `org.gradle.java.home`（自动忽略 `#` 注释）→ `DSH_MC_JDK17/21/25` → `JAVA_HOME` → 常见安装目录精确大版本匹配（`C:\Program Files\Java`、Eclipse Adoptium、Microsoft、`~/.jdks`、`/usr/lib/jvm`）。

- **安全与边界**：只读 `build.gradle*` / `settings.gradle`，绝不改构建脚本；API 仅接受本机回环 + 自定义头（`x-dsh-mc-panel`）或 Antigravity 会话 Token 鉴权，拦截 `../` 路径穿越与 Windows shell 元字符；单次扫描限制 5000 目录 / 3 秒；零第三方运行时 npm 依赖（Node.js `>=20`）。

---

## 🧑‍💻 架构与开发

```sh
npm test          # 运行全部 26 项单测、回归测试与多宿主集成测试
npm run pack:dry  # 预览发布包内文件清单
```

- `src/profiles.js` —— 纯 Node.js 工程/实例扫描、Gradle/JDK 探测与 mod/配置操作
- `src/launcher.js` —— 后台进程树拉起、持久化 `launches.json` 与有界日志读取
- `src/panel-api.js` —— 共享面板运行时与回环鉴权 API
- `src/index.js` & `client.js` —— DeepSeek Harness 原生 Cordis 插件与 React 侧边栏
- `bin/` —— 通用 Stdio MCP + MCP Apps（`mc-instances-mcp.mjs`）、独立面板服务（`mc-instances-server.mjs` / `panel-ui.mjs`）、通用路径解析（`resolve-paths.mjs`）与多宿主一键安装器（`install-all-harnesses.mjs`）
- `adapters/` —— Google Antigravity 2.x、Antigravity IDE / VS Code 与 OpenCode 原生扩展
- `tests/` —— 纯逻辑、Bugfix 回归、面板 API、启停与多宿主端到端测试

欢迎提交 Issue / PR！DSH 社区市场条目位于 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)（`xin070710__dsh-mc-instances.yml`）。

## 📄 License

[MIT](LICENSE) © dsh-mc-instances contributors
