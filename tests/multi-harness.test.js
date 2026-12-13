/**
 * End-to-end tests for multi-harness adapters (v1.1.0):
 *   1) Standalone HTTP Panel Server (`bin/mc-instances-server.mjs`) & generated browser UI JS syntax
 *   2) Universal Stdio MCP + MCP Apps Server (`bin/mc-instances-mcp.mjs`)
 *   3) Antigravity 2.x Sidecar Relay (`adapters/antigravity-mc-instances/sidecars/mc-instances/main.mjs`)
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createStandaloneServer } from '../bin/mc-instances-server.mjs'
import { buildPanelHtml } from '../bin/panel-ui.mjs'

function makeFixtureWs() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-multi-'))
  for (const rel of [path.join('Fabric', 'jojo'), path.join('NeoForge', 'jojo')]) {
    const d = path.join(ws, rel)
    fs.mkdirSync(path.join(d, 'run', 'mods'), { recursive: true })
    fs.writeFileSync(path.join(d, 'gradlew.bat'), '@echo off\n')
    const pl = rel.startsWith('Fabric') ? "id 'fabric-loom'" : "id 'net.neoforged.moddev'"
    fs.writeFileSync(path.join(d, 'build.gradle'), `plugins { ${pl} }\ndef x = project.findProperty('instance')\n`)
    fs.writeFileSync(path.join(d, 'gradle.properties'), 'minecraft_version=1.21.1\n')
  }
  return ws
}

test('多端：独立面板 UI 的浏览器脚本语法无误（HTTP 与 Antigravity relay 双模式）', () => {
  for (const transport of ['http', 'relay']) {
    const html = buildPanelHtml({ transport, initialWorkspace: path.join(os.tmpdir(), 'sample-mc-workspace') })
    const m = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/)
    assert.ok(m, `missing script in ${transport} html`)
    assert.doesNotThrow(() => new Function(m[1]), `${transport} browser JS must parse cleanly`)
  }
})

test('多端：独立 HTTP 面板服务 (/health, /embed, 门禁, /state, /action)', async () => {
  const ws = makeFixtureWs()
  const app = createStandaloneServer({ port: 0, defaultWorkspace: ws })
  const { host, port } = await app.listen()
  const base = `http://${host}:${port}`
  try {
    const h = await (await fetch(`${base}/health`)).json()
    assert.equal(h.ok, true)
    assert.equal(h.service, 'mc-instances')

    const html = await (await fetch(`${base}/embed?workspace=${encodeURIComponent(ws)}`)).text()
    assert.ok(html.includes('MC 实例管理器'))

    // 缺少 gate header 必须返回 403
    const denied = await fetch(`${base}/dsh-mc-panel/api/state?workspace=${encodeURIComponent(ws)}`)
    assert.equal(denied.status, 403)

    // 合法请求返回扫描到的 2 个工程
    const st = await (await fetch(`${base}/dsh-mc-panel/api/state?workspace=${encodeURIComponent(ws)}`, {
      headers: { 'x-dsh-mc-panel': '1' },
    })).json()
    assert.equal(st.ok, true)
    assert.equal(st.data.projects.length, 2)
    assert.equal(st.data.instances.length, 2)

    const nb = await (await fetch(`${base}/dsh-mc-panel/api/action`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-dsh-mc-panel': '1' },
      body: JSON.stringify({ op: 'neighborhood', workspace: ws }),
    })).json()
    assert.equal(nb.ok, true)
    assert.equal(nb.data.hasInstances, true)
  } finally {
    await app.close()
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('多端：通用 Stdio MCP 服务（initialize, 10 工具, MCP App 资源, 消歧查询）', async () => {
  const ws = makeFixtureWs()
  const script = path.resolve(import.meta.dirname, '..', 'bin', 'mc-instances-mcp.mjs')
  const child = spawn(process.execPath, [script], {
    env: { ...process.env, DSH_MC_WORKSPACE: ws },
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  const pending = new Map()
  let buf = ''
  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8')
    let nl
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line) continue
      const msg = JSON.parse(line)
      const fn = pending.get(msg.id)
      if (fn) { pending.delete(msg.id); fn(msg) }
    }
  })

  let seq = 1
  const rpc = (method, params = {}) => new Promise((resolve, reject) => {
    const id = seq++
    const t = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 8000)
    pending.set(id, (msg) => { clearTimeout(t); resolve(msg) })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })

  try {
    const init = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
    assert.equal(init.result.serverInfo.name, 'mc-instances-mcp')
    assert.ok(init.result.instructions.includes('[MC-INSTANCES MCP v1.1.0]'))

    const tools = await rpc('tools/list')
    const names = tools.result.tools.map((t) => t.name)
    assert.equal(names.length, 10)
    for (const req of ['mc_instances', 'mc_instance_launch', 'mc_instance_stop', 'mc_mods', 'open_mc_instances_panel']) {
      assert.ok(names.includes(req), `missing tool ${req}`)
    }

    const resList = await rpc('resources/list')
    assert.ok(resList.result.resources.some((r) => r.uri === 'ui://mc-instances/panel'))

    const listCall = await rpc('tools/call', { name: 'mc_instances', arguments: { action: 'list', workspace: ws } })
    const listData = JSON.parse(listCall.result.content[0].text)
    assert.equal(listData.projects.length, 2)

    const detCall = await rpc('tools/call', { name: 'mc_instances', arguments: { action: 'detail', workspace: ws, runConfigName: 'NeoForge/jojo::' } })
    const detData = JSON.parse(detCall.result.content[0].text)
    assert.equal(detData.detail.loader, 'neoforge')

    const ambigCall = await rpc('tools/call', { name: 'mc_instances', arguments: { action: 'detail', workspace: ws, runConfigName: 'jojo' } })
    assert.equal(ambigCall.result.isError, true)
    assert.ok(ambigCall.result.content[0].text.includes('instanceId'))
  } finally {
    child.kill()
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('多端：Antigravity 2.x Sidecar 插件（免外置服务直连 + Token 鉴权 + 扫描）', async () => {
  const ws = makeFixtureWs()
  const installedDir = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'mc-instances', 'sidecars', 'mc-instances')
  const sideDir = fs.existsSync(path.join(installedDir, 'main.mjs'))
    ? installedDir
    : path.resolve(import.meta.dirname, '..', 'adapters', 'antigravity-mc-instances', 'sidecars', 'mc-instances')
  const port = 39245
  const token = 'mc-sidecar-test-token'
  const child = spawn(process.execPath, ['main.mjs'], {
    cwd: sideDir,
    env: {
      ...process.env,
      MC_INSTANCES_ROOT: path.resolve(import.meta.dirname, '..'),
      DSH_MC_WORKSPACE: ws,
      ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1',
      ANTIGRAVITY_CSRF_TOKEN: 'x',
      ANTIGRAVITY_SIDECAR_WEB_PORT: String(port),
      ANTIGRAVITY_SIDECAR_UI_TOKEN: token,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let log = ''
  child.stdout.on('data', (d) => { log += d })
  child.stderr.on('data', (d) => { log += d })

  try {
    for (let i = 0; i < 40 && !log.includes('listening'); i++) {
      await new Promise((r) => setTimeout(r, 100))
    }
    assert.ok(log.includes('listening'), `sidecar failed to listen: ${log}`)
    const base = `http://127.0.0.1:${port}`

    const html = await (await fetch(`${base}/`)).text()
    assert.ok(html.includes('IS_RELAY = true') && html.includes('/preload.js'))

    const unauth = await fetch(`${base}/relay/action`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'launches', workspace: ws }),
    })
    assert.equal(unauth.status, 401)

    const st = await (await fetch(`${base}/relay/state?workspace=${encodeURIComponent(ws)}`)).json()
    assert.equal(st.ok, true)
    assert.equal(st.data.projects.length, 2)

    const act = await (await fetch(`${base}/relay/action`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Sidecar-Token': token },
      body: JSON.stringify({ op: 'neighborhood', workspace: ws }),
    })).json()
    assert.equal(act.ok, true)
    assert.equal(act.data.hasInstances, true)
  } finally {
    child.kill()
    fs.rmSync(ws, { recursive: true, force: true })
  }
})
