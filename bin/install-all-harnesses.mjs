#!/usr/bin/env node
/**
 * Multi-Harness Installer for MC Instances (v1.1.0).
 * Installs & configures `mc-instances` (MCP server + native sidebar UI + skills/rules) across all detected AI harnesses:
 *   DeepSeek Harness, Antigravity 2.x, Antigravity IDE / VS Code, OpenCode, Claude Code, Claude Desktop, Codex, Kimi, Gemini CLI.
 *
 * Usage:
 *   node bin/install-all-harnesses.mjs --status
 *   node bin/install-all-harnesses.mjs --install-all
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  CORE_ROOT,
  savePaths,
  resolveDefaultWorkspace,
  whichSync,
  findKimiDataRoot,
  findClaudeDesktopMsixConfig,
} from './resolve-paths.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = CORE_ROOT
const HOME = os.homedir()
const NODE_EXE = fs.existsSync('C:\\Program Files\\nodejs\\node.exe') ? 'C:\\Program Files\\nodejs\\node.exe' : process.execPath
const MCP_SCRIPT = path.join(ROOT, 'bin', 'mc-instances-mcp.mjs')
const WS_ARG = (process.argv.find((a) => a.startsWith('--workspace=')) || '').slice('--workspace='.length).trim()
const DEFAULT_WS = resolveDefaultWorkspace(WS_ARG)

const exists = (p) => { try { return fs.existsSync(p) } catch { return false } }

function readJson(p, fallback = {}) {
  try {
    if (!fs.existsSync(p)) return fallback
    let raw = fs.readFileSync(p, 'utf8')
    if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)
    return JSON.parse(raw)
  } catch { return fallback }
}

function backupAndWrite(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  if (fs.existsSync(filePath) && !fs.existsSync(`${filePath}.mcinst.bak`)) {
    try { fs.copyFileSync(filePath, `${filePath}.mcinst.bak`) } catch {}
  }
  fs.writeFileSync(filePath, content, 'utf8')
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    const s = path.join(src, entry.name)
    const d = path.join(dst, entry.name)
    if (entry.isDirectory()) copyDirRecursive(s, d)
    else fs.copyFileSync(s, d)
  }
}

function getHarnesses() {
  savePaths(WS_ARG || process.env.DSH_MC_WORKSPACE ? { defaultWorkspace: DEFAULT_WS } : {})
  const skillSrc = path.join(ROOT, 'adapters', 'antigravity-mc-instances', 'skills', 'mc-instances')
  const agyPluginSrc = path.join(ROOT, 'adapters', 'antigravity-mc-instances')
  const agyPluginDst = path.join(HOME, '.gemini', 'config', 'plugins', 'mc-instances')
  const agyAppMcp = path.join(HOME, '.gemini', 'config', 'mcp_config.json')
  const agyIdeMcp = path.join(HOME, '.gemini', 'antigravity', 'mcp_config.json')
  const agyExtDir = path.join(HOME, '.antigravity', 'extensions')
  const vscodeExtSrc = path.join(ROOT, 'adapters', 'vscode-mc-instances')
  const vscodeExtDst = path.join(agyExtDir, 'local.mc-instances-sidebar-1.1.0')
  const ocCfg = path.join(HOME, '.config', 'opencode', 'opencode.json')
  const ocExtSrc = path.join(ROOT, 'adapters', 'opencode-mc-instances')
  const ocExtDst = path.join(HOME, '.config', 'opencode', 'ext', 'mc-instances-companion')
  const dshPkg = path.join(HOME, '.dsh', 'profiles', 'desktop', 'package.json')
  const kimiDataRoot = findKimiDataRoot()
  const kimiDaimonMcp = path.join(kimiDataRoot, 'daimon-share', 'daimon', 'runtime', 'kimi-code', 'home', 'mcp.json')
  const kimiHomeMcp = path.join(HOME, '.kimi-code', 'mcp.json')
  const codexToml = path.join(HOME, '.codex', 'config.toml')
  const claudeCodeJson = path.join(HOME, '.claude.json')
  const claudeDesktopJson = findClaudeDesktopMsixConfig()
  const geminiJson = path.join(HOME, '.gemini', 'settings.json')

  const stdMcpEntry = {
    command: NODE_EXE,
    args: [MCP_SCRIPT],
    ...(DEFAULT_WS ? { env: { DSH_MC_WORKSPACE: DEFAULT_WS } } : {}),
  }

  return [
    {
      id: 'deepseek-harness',
      name: 'DeepSeek Harness (DSH Desktop & CLI)',
      detect() {
        const installed = exists(dshPkg)
        const pkg = readJson(dshPkg, {})
        const hasPlugin = !!pkg?.dependencies?.['dsh-mc-instances'] && exists(path.join(path.dirname(dshPkg), 'node_modules', 'dsh-mc-instances', 'package.json'))
        const hasSkill = exists(path.join(HOME, '.dsh', 'skills', 'mc-instances', 'SKILL.md'))
        return { installedOnMachine: installed, mcpConfigured: hasPlugin, sidebarConfigured: hasPlugin && hasSkill, detail: hasPlugin ? '原生 Cordis 工具 + 右侧栏「MC 实例」面板 + 技能已就绪' : '待挂载' }
      },
      install() {
        if (exists(skillSrc)) copyDirRecursive(skillSrc, path.join(HOME, '.dsh', 'skills', 'mc-instances'))
        return '已同步 DSH mc-instances 技能（原生插件已通过 link 指向当前源码并含全部 Bug 修复）'
      },
    },
    {
      id: 'antigravity-hub',
      name: 'Google Antigravity 桌面端 (v2.x)',
      detect() {
        const installed = exists(path.join(HOME, '.gemini', 'config'))
        const cfg = readJson(agyAppMcp, {})
        const hasMcp = !!cfg?.mcpServers?.['mc-instances'] && cfg.mcpServers['mc-instances'].disabled !== true
        const hasSidecar = exists(path.join(agyPluginDst, 'sidecars', 'mc-instances', 'sidecar.json'))
        return { installedOnMachine: installed, mcpConfigured: hasMcp, sidebarConfigured: hasSidecar, detail: hasMcp && hasSidecar ? 'Stdio MCP (10工具) + 侧边栏插件 sidecar://mc-instances/mc-instances/ + 规则/技能已就绪' : '可一键安装' }
      },
      install() {
        const cfg = readJson(agyAppMcp, { mcpServers: {} })
        cfg.mcpServers = cfg.mcpServers || {}
        cfg.mcpServers['mc-instances'] = { ...stdMcpEntry, disabled: false }
        backupAndWrite(agyAppMcp, JSON.stringify(cfg, null, 2))
        copyDirRecursive(agyPluginSrc, agyPluginDst)
        if (exists(skillSrc)) {
          copyDirRecursive(skillSrc, path.join(HOME, '.agents', 'skills', 'mc-instances'))
          copyDirRecursive(skillSrc, path.join(HOME, '.gemini', 'skills', 'mc-instances'))
        }
        return '已写入 Antigravity 2.x MCP、同步技能并安装 mc-instances 侧边栏插件（sidecar://mc-instances/mc-instances/）'
      },
    },
    {
      id: 'antigravity-ide',
      name: 'Google Antigravity IDE / VS Code',
      detect() {
        const installed = exists(agyExtDir) || exists(agyIdeMcp)
        const cfg = readJson(agyIdeMcp, {})
        const hasMcp = !!cfg?.mcpServers?.['mc-instances']
        const hasExt = exists(path.join(vscodeExtDst, 'extension.js'))
        return { installedOnMachine: installed, mcpConfigured: hasMcp, sidebarConfigured: hasExt, detail: hasMcp && hasExt ? 'Stdio MCP + 右侧栏 Webview 扩展 (Ctrl+Shift+M) 已就绪' : '可一键安装' }
      },
      install() {
        const cfg = readJson(agyIdeMcp, { mcpServers: {} })
        cfg.mcpServers = cfg.mcpServers || {}
        cfg.mcpServers['mc-instances'] = stdMcpEntry
        backupAndWrite(agyIdeMcp, JSON.stringify(cfg, null, 2))
        copyDirRecursive(vscodeExtSrc, vscodeExtDst)
        const extJsonPath = path.join(agyExtDir, 'extensions.json')
        const list = readJson(extJsonPath, [])
        if (Array.isArray(list)) {
          const entry = {
            identifier: { id: 'local.mc-instances-sidebar' },
            version: '1.1.0',
            location: { $mid: 1, fsPath: vscodeExtDst, path: '/' + vscodeExtDst.replace(/\\/g, '/'), scheme: 'file' },
            relativeLocation: 'local.mc-instances-sidebar-1.1.0',
            metadata: { installedTimestamp: Date.now(), pinned: false, source: 'vsix' },
          }
          const idx = list.findIndex((x) => x?.identifier?.id === 'local.mc-instances-sidebar')
          if (idx >= 0) list[idx] = entry
          else list.push(entry)
          backupAndWrite(extJsonPath, JSON.stringify(list, null, 2))
        }
        return '已安装 Antigravity IDE / VS Code 侧边栏扩展 (Ctrl+Shift+M) 并写入 MCP'
      },
    },
    {
      id: 'opencode',
      name: 'OpenCode Desktop & CLI',
      detect() {
        const installed = exists(ocCfg)
        const cfg = readJson(ocCfg, {})
        const hasMcp = !!cfg?.mcp?.servers?.mcInstancesMCP
        const hasPlugin = Array.isArray(cfg?.plugins) && cfg.plugins.includes('./ext/mc-instances-companion') && exists(path.join(ocExtDst, 'dist', 'gui-experimental.cjs'))
        return { installedOnMachine: installed, mcpConfigured: hasMcp, sidebarConfigured: hasPlugin, detail: hasMcp && hasPlugin ? '本地 MCP + 原生 SolidJS 右侧栏插件 (/mc-instances, 无工程自动隐藏) 已构建激活' : '可一键安装' }
      },
      install() {
        copyDirRecursive(ocExtSrc, ocExtDst)
        // Reuse node_modules junction from sibling blockbench-companion if present so build runs offline in < 200ms
        const nmDst = path.join(ocExtDst, 'node_modules')
        const nmSib = path.join(HOME, '.config', 'opencode', 'ext', 'blockbench-companion', 'node_modules')
        if (!exists(nmDst) && exists(nmSib)) {
          fs.symlinkSync(nmSib, nmDst, 'junction')
        }
        execSync('npm run typecheck && npm run build', { cwd: ocExtDst, stdio: 'pipe' })
        const cfg = readJson(ocCfg, { $schema: 'https://opencode.ai/config.json' })
        cfg.plugins = Array.isArray(cfg.plugins) ? cfg.plugins : []
        if (!cfg.plugins.includes('./ext/mc-instances-companion')) cfg.plugins.push('./ext/mc-instances-companion')
        cfg.mcp = cfg.mcp || {}
        cfg.mcp.servers = cfg.mcp.servers || {}
        cfg.mcp.servers.mcInstancesMCP = {
          type: 'local',
          command: [NODE_EXE, MCP_SCRIPT],
          protocol: 'legacy',
        }
        backupAndWrite(ocCfg, JSON.stringify(cfg, null, 2))
        return '已构建并挂载 OpenCode 原生右侧栏插件 (mc-instances-companion) 与本地 MCP'
      },
    },
    {
      id: 'claude-code',
      name: 'Claude Code CLI',
      detect() {
        const installed = exists(claudeCodeJson) || whichSync('claude')
        const cfg = readJson(claudeCodeJson, {})
        const hasMcp = !!cfg?.mcpServers?.['mc-instances']
        const hasSkill = exists(path.join(HOME, '.claude', 'skills', 'mc-instances', 'SKILL.md'))
        return { installedOnMachine: installed, mcpConfigured: hasMcp, sidebarConfigured: hasSkill, detail: hasMcp && hasSkill ? '全局 .claude.json MCP + mc-instances 技能已就绪' : '可一键安装' }
      },
      install() {
        const cfg = readJson(claudeCodeJson, {})
        cfg.mcpServers = cfg.mcpServers || {}
        cfg.mcpServers['mc-instances'] = { type: 'stdio', ...stdMcpEntry }
        backupAndWrite(claudeCodeJson, JSON.stringify(cfg, null, 2))
        if (exists(skillSrc)) copyDirRecursive(skillSrc, path.join(HOME, '.claude', 'skills', 'mc-instances'))
        return '已写入 Claude Code .claude.json MCP 并安装 mc-instances 技能'
      },
    },
    {
      id: 'claude-desktop',
      name: 'Claude Desktop (MSIX)',
      detect() {
        const installed = /claude_/i.test(claudeDesktopJson) || exists(claudeDesktopJson)
        const cfg = readJson(claudeDesktopJson, {})
        const hasMcp = !!cfg?.mcpServers?.['mc-instances']
        return { installedOnMachine: installed, mcpConfigured: hasMcp, sidebarConfigured: hasMcp, detail: hasMcp ? 'MSIX 配置已接入 Stdio MCP + MCP App (ui://mc-instances/panel)' : '可一键安装' }
      },
      install() {
        const cfg = readJson(claudeDesktopJson, {})
        cfg.mcpServers = cfg.mcpServers || {}
        cfg.mcpServers['mc-instances'] = stdMcpEntry
        backupAndWrite(claudeDesktopJson, JSON.stringify(cfg, null, 2))
        return '已写入 Claude Desktop MSIX MCP 配置（含 MCP App 面板资源）'
      },
    },
    {
      id: 'codex',
      name: 'OpenAI Codex (Desktop & CLI)',
      detect() {
        const installed = exists(codexToml)
        const txt = installed ? fs.readFileSync(codexToml, 'utf8') : ''
        const hasMcp = txt.includes('[mcp_servers.mc_instances]')
        const hasSkill = exists(path.join(HOME, '.codex', 'skills', 'mc-instances', 'SKILL.md'))
        return { installedOnMachine: installed, mcpConfigured: hasMcp, sidebarConfigured: hasMcp && hasSkill, detail: hasMcp && hasSkill ? 'config.toml MCP + MCP App + mc-instances 技能已就绪' : '可一键安装' }
      },
      install() {
        const txt = exists(codexToml) ? fs.readFileSync(codexToml, 'utf8') : ''
        if (!txt.includes('[mcp_servers.mc_instances]')) {
          const block = `\n[mcp_servers.mc_instances]\ncommand = '${NODE_EXE}'\nargs = ['${MCP_SCRIPT}']\nstartup_timeout_sec = 30\n`
          backupAndWrite(codexToml, `${txt.trimEnd()}\n${block}`)
        }
        if (exists(skillSrc)) copyDirRecursive(skillSrc, path.join(HOME, '.codex', 'skills', 'mc-instances'))
        return '已写入 Codex config.toml [mcp_servers.mc_instances] 并安装技能'
      },
    },
    {
      id: 'kimi',
      name: 'Kimi Desktop & Daimon',
      detect() {
        const installed = exists(path.dirname(kimiDaimonMcp)) || exists(kimiHomeMcp)
        const c1 = readJson(kimiDaimonMcp, {})
        const c2 = readJson(kimiHomeMcp, {})
        const hasMcp = !!(c1?.mcpServers?.['mc-instances'] || c2?.mcpServers?.['mc-instances'])
        return { installedOnMachine: installed, mcpConfigured: hasMcp, sidebarConfigured: hasMcp, detail: hasMcp ? 'Daimon & Kimi Code MCP 已接入（Workbench 可直接打开 :3412/embed）' : '可一键安装' }
      },
      install() {
        for (const target of [kimiDaimonMcp, kimiHomeMcp]) {
          if (target === kimiHomeMcp || exists(path.dirname(target))) {
            const cfg = readJson(target, { mcpServers: {} })
            cfg.mcpServers = cfg.mcpServers || {}
            cfg.mcpServers['mc-instances'] = stdMcpEntry
            backupAndWrite(target, JSON.stringify(cfg, null, 2))
          }
        }
        return '已写入 Kimi Daimon / Kimi Code mc-instances MCP 配置'
      },
    },
    {
      id: 'gemini-cli',
      name: 'Gemini CLI (预配置)',
      detect() {
        const cfg = readJson(geminiJson, {})
        const hasMcp = !!cfg?.mcpServers?.['mc-instances']
        return { installedOnMachine: exists(geminiJson), mcpConfigured: hasMcp, sidebarConfigured: hasMcp, detail: hasMcp ? '~/.gemini/settings.json 已预配置 mc-instances MCP' : '可一键预配置' }
      },
      install() {
        const cfg = readJson(geminiJson, {})
        cfg.mcpServers = cfg.mcpServers || {}
        cfg.mcpServers['mc-instances'] = stdMcpEntry
        backupAndWrite(geminiJson, JSON.stringify(cfg, null, 2))
        return '已写入 ~/.gemini/settings.json mc-instances MCP 配置'
      },
    },
  ]
}

const args = process.argv.slice(2)
const harnesses = getHarnesses()
if (args.includes('--install-all')) {
  const out = []
  for (const h of harnesses) {
    if (h.detect().installedOnMachine) {
      const message = h.install()
      out.push({ id: h.id, name: h.name, message, status: h.detect() })
    }
  }
  console.log(JSON.stringify(out, null, 2))
} else {
  console.log(JSON.stringify(harnesses.map((h) => ({ id: h.id, name: h.name, ...h.detect() })), null, 2))
}
