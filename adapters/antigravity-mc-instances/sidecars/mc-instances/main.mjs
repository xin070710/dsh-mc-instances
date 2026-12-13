// MC Instances — Antigravity side-pane sidecar (v1.1.0).
// Hosts PanelRuntime directly inside the authenticated SidecarApp process (zero extra ports required),
// sharing the exact same ~/.dsh/mc-instances/launches.json state with DSH and MCP servers.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SidecarApp, Response } from 'sidecar_sdk'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
function readSavedMcPaths() {
  try {
    const pf = path.join(os.homedir(), '.dsh', 'mc-instances', 'paths.json')
    if (!fs.existsSync(pf)) return {}
    return JSON.parse(fs.readFileSync(pf, 'utf8').replace(/^\uFEFF/, '')) || {}
  } catch { return {} }
}
const SAVED = readSavedMcPaths()
const CORE_ROOT = [
  process.env.MC_INSTANCES_ROOT,
  SAVED.coreRoot,
  path.resolve(__dirname, '..', '..', '..', '..'),
].find((p) => p && fs.existsSync(path.join(p, 'src', 'panel-api.js'))) || path.resolve(__dirname, '..', '..', '..', '..')
const DEFAULT_WS = process.env.DSH_MC_WORKSPACE || SAVED.defaultWorkspace || process.cwd()

const { PanelRuntime, stateData, dispatch } = await import(pathToFileURL(path.join(CORE_ROOT, 'src', 'panel-api.js')).href)
const { buildPanelHtml } = await import(pathToFileURL(path.join(CORE_ROOT, 'bin', 'panel-ui.mjs')).href)

const runtime = new PanelRuntime({ get: () => undefined }, { defaultWorkspace: DEFAULT_WS })
const app = new SidecarApp()

function resolveWs(raw) {
  return typeof raw === 'string' && raw.trim() ? path.resolve(raw.trim()) : path.resolve(DEFAULT_WS)
}

app.api('/relay/status', () => ({
  ok: true,
  service: 'mc-instances-sidecar',
  version: '1.1.0',
  defaultWorkspace: DEFAULT_WS,
  launches: runtime.launchesView(),
}), 'GET')

app.api('/relay/state', ({ workspace, probeRoots } = {}) => {
  try {
    const ws = resolveWs(workspace)
    return { ok: true, data: stateData(runtime, ws, { probeRoots: probeRoots !== '0' }) }
  } catch (err) {
    return { ok: false, error: { code: 'error', message: String(err?.message ?? err) } }
  }
}, 'GET')

app.api('/relay/action', (payload = {}) => {
  try {
    const ws = resolveWs(payload?.workspace)
    return { ok: true, data: dispatch(runtime, ws, payload) }
  } catch (err) {
    return { ok: false, error: { code: 'error', message: String(err?.message ?? err) } }
  }
})

app.page('/', () => new Response(buildPanelHtml({ transport: 'relay' }), {
  contentType: 'text/html; charset=utf-8',
}))

process.on('exit', () => { try { runtime.dispose() } catch {} })
app.run()
