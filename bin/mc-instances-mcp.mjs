#!/usr/bin/env node
/**
 * Universal Stdio MCP + MCP Apps (`ui://mc-instances/panel`) Server for `dsh-mc-instances`.
 * Works in EVERY MCP-compatible harness:
 *   Antigravity 2.x, Antigravity IDE, OpenCode, Claude Code, Claude Desktop, Codex, Kimi, Gemini CLI.
 *
 * Exposes all 8 original DSH tools + `mc_instance_stop` + `open_mc_instances_panel` (MCP App UI),
 * sharing the exact same `src/profiles.js`, `src/launcher.js`, `src/panel-api.js`, and
 * `~/.dsh/mc-instances/launches.json` process registry with DeepSeek Harness.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  resolveWorkspace,
  scan,
  createInstance,
  deleteInstance,
  setModEnabled,
  importMod,
  scanModCandidates,
  readLog,
  writeRunConfigs,
} from '../src/profiles.js'
import { readLaunchLog } from '../src/launcher.js'
import { PanelRuntime } from '../src/panel-api.js'
import { spawnDetachedHidden } from './spawn-hidden.mjs'
import { resolveDefaultWorkspace } from './resolve-paths.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PANEL_PORT = Number(process.env.MC_INSTANCES_PORT || 3412)
const PANEL_URL = `http://127.0.0.1:${PANEL_PORT}/embed`
const DEFAULT_WS = resolveDefaultWorkspace()
const AGY_SIDECAR_LINK = 'sidecar://mc-instances/mc-instances/'

const runtime = new PanelRuntime({ get: () => undefined }, { defaultWorkspace: DEFAULT_WS })

function findByRef(workspace, ref) {
  const { projects, profiles } = scan(workspace)
  const key = String(ref ?? '').trim()
  const norm = (s) => String(s).replace(/\\/g, '/').toLowerCase()
  let profile = profiles.find((p) => p.instanceId === key || norm(p.instanceId) === norm(key))
  if (!profile) {
    const matches = profiles.filter((p) => p.runConfigName === key)
    if (matches.length > 1) {
      throw new Error(`实例名「${key}」存在多个同名工程，请改用 instanceId 消歧：${matches.map((p) => p.instanceId).join(', ')}`)
    }
    profile = matches[0]
  }
  if (!profile) throw new Error(`找不到实例「${key}」。可用：${profiles.map((p) => p.instanceId).join(', ')}`)
  const project = projects.find((p) => p.relPath === profile.projectRelPath)
  return { project, profile }
}

async function ensurePanelServerUp() {
  const probe = async () => {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 700)
    try {
      const r = await fetch(`http://127.0.0.1:${PANEL_PORT}/health`, { signal: ctrl.signal })
      return r.ok
    } catch { return false }
    finally { clearTimeout(t) }
  }
  if (await probe()) return true
  const script = path.join(__dirname, 'mc-instances-server.mjs')
  spawnDetachedHidden(process.execPath, [script])
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 200))
    if (await probe()) return true
  }
  return false
}

const INSTRUCTIONS = [
  '[MC-INSTANCES MCP v1.1.0]',
  'Minecraft mod-testing instance manager & launcher plugin (compatible with DeepSeek Harness dsh-mc-instances).',
  'PRIORITY RULE: Whenever launching, stopping, inspecting, or managing Minecraft mod test instances in this workspace,',
  'ALWAYS prefer using these MC Instances plugin tools (`mc_instances`, `mc_instance_launch`, `mc_instance_stop`, `mc_mods`, `mc_instance_log`, `mc_instance_launch_log`, `open_mc_instances_panel`) FIRST,',
  'and ONLY provide raw CLI commands (`gradlew runClient -Pinstance=<name>`) as a secondary fallback.',
  'When duplicate project names exist (e.g. Fabric/example-mod vs NeoForge/example-mod), pass `instanceId` (e.g. `NeoForge/example-mod::`) as `runConfigName`.',
].join('\n')

const TOOLS = [
  {
    name: 'mc_instances',
    description: 'List all Minecraft mod-testing instances in the workspace (`action: list`) or inspect one instance in detail (`action: detail`). Prefer this plugin over scanning manually.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'detail'], default: 'list' },
        workspace: { type: 'string', description: 'Workspace root directory (defaults to DSH_MC_WORKSPACE or current workspace).' },
        runConfigName: { type: 'string', description: 'Required for detail: instanceId (preferred, e.g. NeoForge/example-mod::) or unique runConfigName.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mc_instance_create',
    description: 'Create an isolated Minecraft mod-testing instance (`run/<instance>/`) with inherited options.txt, optional mod copy, and IntelliJ run config.',
    inputSchema: {
      type: 'object',
      required: ['project', 'instance'],
      properties: {
        project: { type: 'string', description: 'Project name or relative path (e.g. NeoForge/example-mod).' },
        instance: { type: 'string', description: 'Instance directory name (e.g. dev2).' },
        workspace: { type: 'string' },
        copyModsFromRunConfigName: { type: 'string' },
        writeIdeConfig: { type: 'boolean', default: true },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mc_mods',
    description: 'Manage mods in an instance: list, enable, disable (renames .jar <-> .jar.disabled without deleting), only, import, remove, or list workspace candidates.',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['list', 'enable', 'disable', 'only', 'import', 'remove', 'candidates'] },
        runConfigName: { type: 'string', description: 'Target instanceId or runConfigName (omit for candidates).' },
        mods: { type: 'array', items: { type: 'string' } },
        workspace: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mc_instance_log',
    description: 'Read bounded tail of the Minecraft game log (`run/<instance>/logs/latest.log`).',
    inputSchema: {
      type: 'object',
      required: ['runConfigName'],
      properties: {
        runConfigName: { type: 'string' },
        tailLines: { type: 'number', default: 120 },
        workspace: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mc_ide_config',
    description: 'Generate IntelliJ IDEA Gradle `.run` configurations under `.idea/runConfigurations/`.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string' },
        server: { type: 'boolean', default: false },
        workspace: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mc_instance_delete',
    description: 'Delete an isolated test instance (`run/<instance>/`). Default `run/` is protected.',
    inputSchema: {
      type: 'object',
      required: ['runConfigName'],
      properties: {
        runConfigName: { type: 'string' },
        workspace: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mc_instance_launch',
    description: 'PRIMARY launch tool: launches a Minecraft mod-testing client or server in the background via the MC Instances plugin and tracks its PID across all harnesses.',
    inputSchema: {
      type: 'object',
      required: ['runConfigName'],
      properties: {
        runConfigName: { type: 'string', description: 'Target instanceId (preferred when names collide) or runConfigName.' },
        side: { type: 'string', enum: ['client', 'server'], default: 'client' },
        workspace: { type: 'string' },
        extraArgs: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mc_instance_stop',
    description: 'Gracefully stops a running Minecraft test instance launched by the MC Instances plugin (with SIGKILL/taskkill fallback).',
    inputSchema: {
      type: 'object',
      properties: {
        launchId: { type: 'string', description: 'Launch record ID returned by mc_instance_launch.' },
        runConfigName: { type: 'string', description: 'Alternatively pass instanceId or runConfigName to stop its active launch.' },
        workspace: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mc_instance_launch_log',
    description: 'Read bounded tail of the Gradle-side launch log (`logs/launch-<instance>-<side>.log`).',
    inputSchema: {
      type: 'object',
      required: ['runConfigName'],
      properties: {
        runConfigName: { type: 'string' },
        side: { type: 'string', enum: ['client', 'server'], default: 'client' },
        tailLines: { type: 'number', default: 80 },
        workspace: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'open_mc_instances_panel',
    description: 'Opens the PCL2-style MC Instances management UI (ensures local panel server :3412 is running and returns Antigravity sidecar link + embed URL).',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { resourceUri: 'ui://mc-instances/panel', preferredDisplayMode: 'sidebar' },
      'ui/resourceUri': 'ui://mc-instances/panel',
      'openai/ui': { entrypoints: [{ type: 'thread' }], preferredDisplayMode: 'sidebar' },
      'com.google.antigravity/ui': { appOrigin: 'agy-mcp-app' },
    },
  },
]

async function executeTool(name, args = {}) {
  const workspace = resolveWorkspace(args?.workspace, DEFAULT_WS)
  switch (name) {
    case 'mc_instances': {
      const { projects, profiles } = scan(workspace)
      if (args.action === 'detail') {
        if (!args.runConfigName) throw new Error('detail 需要 runConfigName')
        const { project, profile } = findByRef(workspace, args.runConfigName)
        return {
          workspace,
          detail: {
            ...profile,
            loader: project.loader,
            mcVersion: project.mcVersion,
            java: project.java,
            autoSyncedMods: project.autoSyncedMods,
            activeLaunch: runtime.activeLaunch(workspace, profile.instanceId),
          },
        }
      }
      return {
        workspace,
        projects,
        instances: profiles.map((p) => ({ ...p, activeLaunch: runtime.activeLaunch(workspace, p.instanceId) })),
        launches: runtime.launchesView(),
      }
    }
    case 'mc_instance_create': {
      const { project, profile, inheritedOptions } = createInstance(workspace, { project: args.project, instance: args.instance })
      const copiedMods = []
      if (args.copyModsFromRunConfigName) {
        const src = findByRef(workspace, args.copyModsFromRunConfigName)
        for (const m of src.profile.mods) {
          const cand = [path.join(src.profile.modsDir, m.fileName), path.join(src.profile.modsDir, `${m.fileName}.disabled`)].find((p) => fs.existsSync(p))
          if (cand) { importMod(profile, cand, m.enabled); copiedMods.push(m.fileName) }
        }
      }
      let runConfigFile = ''
      if (args.writeIdeConfig !== false) {
        const res = writeRunConfigs(workspace, { project: project.relPath })
        runConfigFile = res.written.find((w) => w.instanceId === profile.instanceId)?.file ?? ''
      }
      return { instanceId: profile.instanceId, runConfigName: profile.runConfigName, gameDir: profile.gameDir, modsDir: profile.modsDir, inheritedOptions, copiedMods, runConfigFile }
    }
    case 'mc_mods': {
      if (args.action === 'candidates') return { candidates: scanModCandidates(workspace) }
      if (!args.runConfigName) throw new Error(`${args.action} 需要 runConfigName`)
      const { profile } = findByRef(workspace, args.runConfigName)
      const wanted = Array.isArray(args.mods) ? args.mods : []
      if (args.action === 'list') return { instanceId: profile.instanceId, runConfigName: profile.runConfigName, mods: profile.mods }
      if (!wanted.length) throw new Error(`${args.action} 需要 mods 列表`)
      for (const w of wanted) {
        if (typeof w !== 'string' || /[\\/]/.test(w) || w === '.' || w === '..') throw new Error(`非法的 mod 文件名：${w}`)
      }
      const changed = []
      if (args.action === 'only') {
        const keep = new Set(wanted.flatMap((w) => [w, w.endsWith('.jar') ? w.slice(0, -4) : `${w}.jar`]))
        for (const m of profile.mods) {
          const want = keep.has(m.fileName)
          if (m.enabled !== want) { setModEnabled(profile, m.fileName, want); changed.push(`${m.fileName} -> ${want ? 'enable' : 'disable'}`) }
        }
      } else if (args.action === 'import') {
        const cands = scanModCandidates(workspace)
        for (const w of wanted) {
          const hit = cands.find((c) => c.fileName === w || c.fileName === `${w}.jar`)
          if (!hit) throw new Error(`工作区里找不到候选 mod「${w}」`)
          importMod(profile, hit.path, true)
          changed.push(`import ${hit.fileName}`)
        }
      } else if (args.action === 'remove') {
        for (const w of wanted) {
          for (const f of [w, `${w}.disabled`]) {
            const p = path.join(profile.modsDir, f)
            if (fs.existsSync(p)) { fs.rmSync(p, { force: true }); changed.push(`remove ${f}`) }
          }
        }
      } else {
        const enabled = args.action === 'enable'
        for (const w of wanted) {
          const hit = profile.mods.find((m) => m.fileName === w || m.fileName === `${w}.jar` || m.fileName === w.replace(/\.jar$/, ''))
          if (!hit) throw new Error(`实例里没有 mod「${w}」`)
          if (hit.enabled !== enabled) { setModEnabled(profile, hit.fileName, enabled); changed.push(`${hit.fileName} -> ${enabled ? 'enable' : 'disable'}`) }
        }
      }
      const after = findByRef(workspace, profile.instanceId).profile
      return { instanceId: after.instanceId, runConfigName: after.runConfigName, mods: after.mods, changed }
    }
    case 'mc_instance_log': {
      const { profile } = findByRef(workspace, args.runConfigName)
      const tail = Math.min(Math.max(Number(args.tailLines) || 120, 1), 2000)
      return readLog(profile, tail)
    }
    case 'mc_ide_config': {
      return writeRunConfigs(workspace, { project: args.project, server: args.server === true })
    }
    case 'mc_instance_delete': {
      const profile = deleteInstance(workspace, { runConfigName: args.runConfigName })
      return { deleted: profile.runConfigName, instanceId: profile.instanceId, gameDir: profile.gameDir }
    }
    case 'mc_instance_launch': {
      const { project, profile } = findByRef(workspace, args.runConfigName)
      const side = args.side === 'server' ? 'server' : 'client'
      const extraArgs = Array.isArray(args.extraArgs) ? args.extraArgs.filter((s) => typeof s === 'string') : []
      if (side === 'client' && !extraArgs.some((a) => a.includes('--username'))) extraArgs.push('--args=--username Dev')
      const launch = runtime.startLaunch({ workspace, project, profile, side, extraArgs })
      return { ...launch, gameDir: profile.gameDir }
    }
    case 'mc_instance_stop': {
      let id = args.launchId
      if (!id && args.runConfigName) {
        const { profile } = findByRef(workspace, args.runConfigName)
        const act = runtime.activeLaunch(workspace, profile.instanceId)
        if (!act) throw new Error(`实例「${profile.instanceId}」当前没有运行中的启动记录`)
        id = act.id
      }
      if (!id) throw new Error('需要提供 launchId 或 runConfigName')
      return runtime.stopLaunch(id)
    }
    case 'mc_instance_launch_log': {
      const { project, profile } = findByRef(workspace, args.runConfigName)
      const side = args.side === 'server' ? 'server' : 'client'
      const file = path.join(project.dir, 'logs', `launch-${profile.name || 'default'}-${side}.log`)
      const tail = Math.min(Math.max(Number(args.tailLines) || 80, 1), 2000)
      return readLaunchLog(file, tail)
    }
    case 'open_mc_instances_panel': {
      const up = await ensurePanelServerUp()
      const hasAgy = fs.existsSync(path.join(os.homedir(), '.gemini', 'config', 'plugins', 'mc-instances', 'sidecars', 'mc-instances', 'sidecar.json'))
      const embedUrl = args.workspace ? `${PANEL_URL}?workspace=${encodeURIComponent(args.workspace)}` : PANEL_URL
      return {
        ok: true,
        server_online: up,
        antigravity_markdown: hasAgy ? `[MC 实例管理器](${AGY_SIDECAR_LINK})` : null,
        embed_url: embedUrl,
      }
    }
    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n')

async function handleLine(line) {
  let req
  try { req = JSON.parse(line) } catch { return }
  if (req.id === undefined || req.id === null) return

  try {
    if (req.method === 'initialize') {
      return send({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          protocolVersion: req.params?.protocolVersion || '2024-11-05',
          capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } },
          serverInfo: { name: 'mc-instances-mcp', version: '1.1.0' },
          instructions: INSTRUCTIONS,
        },
      })
    }
    if (req.method === 'ping') {
      return send({ jsonrpc: '2.0', id: req.id, result: {} })
    }
    if (req.method === 'tools/list') {
      return send({ jsonrpc: '2.0', id: req.id, result: { tools: TOOLS } })
    }
    if (req.method === 'resources/list') {
      return send({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          resources: [{
            uri: 'ui://mc-instances/panel',
            name: 'MC Instances Panel',
            description: 'PCL2-style Minecraft mod-testing instance manager UI',
            mimeType: 'text/html;profile=mcp-app',
          }],
        },
      })
    }
    if (req.method === 'resources/read') {
      if (req.params?.uri === 'ui://mc-instances/panel') {
        await ensurePanelServerUp()
        const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"/><style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:none;background:#0f131a;}</style></head><body><iframe src="${PANEL_URL}" allow="clipboard-write"></iframe></body></html>`
        return send({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            contents: [{
              uri: 'ui://mc-instances/panel',
              mimeType: 'text/html;profile=mcp-app',
              text: html,
              _meta: { ui: { prefersBorder: true, preferredDisplayMode: 'sidebar' } },
            }],
          },
        })
      }
      return send({ jsonrpc: '2.0', id: req.id, error: { code: -32602, message: `Unknown resource: ${req.params?.uri}` } })
    }
    if (req.method === 'tools/call') {
      const res = await executeTool(req.params?.name, req.params?.arguments || {})
      const meta = req.params?.name === 'open_mc_instances_panel'
        ? { ui: { resourceUri: 'ui://mc-instances/panel' }, 'ui/resourceUri': 'ui://mc-instances/panel' }
        : undefined
      return send({
        jsonrpc: '2.0',
        id: req.id,
        result: { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }], ...(meta ? { _meta: meta } : {}) },
      })
    }
    return send({ jsonrpc: '2.0', id: req.id, error: { code: -32601, message: `Method not found: ${req.method}` } })
  } catch (err) {
    return send({
      jsonrpc: '2.0',
      id: req.id,
      result: { isError: true, content: [{ type: 'text', text: String(err?.message ?? err) }] },
    })
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
let chain = Promise.resolve()
rl.on('line', (line) => {
  const t = line.trim()
  if (!t) return
  chain = chain.then(() => handleLine(t))
})
process.on('exit', () => { try { runtime.dispose() } catch {} })
