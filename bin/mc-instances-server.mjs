#!/usr/bin/env node
/**
 * Standalone local HTTP server for MC Instances (default http://127.0.0.1:3412).
 * Reuses 100% of `src/panel-api.js` (PanelRuntime, stateData, dispatch, shared launches.json)
 * so VS Code / Antigravity IDE, OpenCode, Kimi Workbench, MCP Apps, and browsers all get the
 * exact same PCL2-style instance manager panel with zero external npm dependencies.
 */
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PanelRuntime, stateData, dispatch } from '../src/panel-api.js'
import { buildPanelHtml } from './panel-ui.mjs'
import { resolveDefaultWorkspace } from './resolve-paths.mjs'

const HOST = '127.0.0.1'
const PORT = Number(process.env.MC_INSTANCES_PORT || 3412)
const DEFAULT_WS = resolveDefaultWorkspace()
const GATE_HEADER = 'x-dsh-mc-panel'
const LOOPBACK_RE = /^(127\.\d+\.\d+\.\d+|localhost|\[::1\]|::1)(:(\d+))?$/u

function isLoopbackAllowed(req) {
  const host = String(req.headers.host || '').trim().toLowerCase()
  if (!host || !LOOPBACK_RE.test(host)) return false
  const origin = String(req.headers.origin || '').trim().toLowerCase()
  if (origin === 'null') return false
  if (origin) {
    try {
      const h = new URL(origin).host.toLowerCase()
      if (!LOOPBACK_RE.test(h)) return false
    } catch { return false }
  }
  return true
}

function sendJson(res, status, obj, cors = false) {
  const body = JSON.stringify(obj)
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  }
  if (cors) headers['access-control-allow-origin'] = '*'
  res.writeHead(status, headers)
  res.end(body)
}

function readJson(req, limit = 256 * 1024) {
  return new Promise((resolve) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size <= limit) chunks.push(c)
    })
    req.on('end', () => {
      if (size > limit) return resolve(null)
      if (!chunks.length) return resolve({})
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        resolve(parsed && typeof parsed === 'object' ? parsed : null)
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

export function createStandaloneServer({ port = PORT, defaultWorkspace = DEFAULT_WS } = {}) {
  const fakeCtx = { get: () => undefined }
  const runtime = new PanelRuntime(fakeCtx, { defaultWorkspace })

  const server = http.createServer(async (req, res) => {
    const method = String(req.method || 'GET').toUpperCase()
    const u = new URL(req.url || '/', `http://${HOST}:${port}`)

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
        'access-control-allow-headers': 'content-type,x-dsh-mc-panel',
      })
      return res.end()
    }

    if (method === 'GET' && u.pathname === '/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'mc-instances',
        version: '1.1.0',
        port,
        defaultWorkspace,
        launches: runtime.launchesView(),
      }, true)
    }

    if (method === 'GET' && (u.pathname === '/' || u.pathname === '/embed')) {
      const ws = u.searchParams.get('workspace') || ''
      const transport = u.searchParams.get('transport') === 'relay' ? 'relay' : 'http'
      const html = buildPanelHtml({ transport, initialWorkspace: ws })
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(html),
      })
      return res.end(html)
    }

    if (u.pathname === '/dsh-mc-panel/api/state') {
      if (!isLoopbackAllowed(req) || req.headers[GATE_HEADER] !== '1') {
        return sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: '拒绝非本机回环页面请求' } })
      }
      if (method !== 'GET') return sendJson(res, 405, { ok: false, error: { code: 'method', message: '只支持 GET' } })
      try {
        const wsParam = u.searchParams.get('workspace')
        const ws = wsParam && wsParam.trim() ? path.resolve(wsParam.trim()) : path.resolve(defaultWorkspace)
        const probeRoots = u.searchParams.get('probeRoots') !== '0'
        return sendJson(res, 200, { ok: true, data: stateData(runtime, ws, { probeRoots }) })
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: { code: 'error', message: String(err?.message ?? err) } })
      }
    }

    if (u.pathname === '/dsh-mc-panel/api/action') {
      if (!isLoopbackAllowed(req) || req.headers[GATE_HEADER] !== '1') {
        return sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: '拒绝非本机回环页面请求' } })
      }
      if (method !== 'POST') return sendJson(res, 405, { ok: false, error: { code: 'method', message: '只支持 POST' } })
      const payload = await readJson(req)
      if (!payload) return sendJson(res, 400, { ok: false, error: { code: 'body', message: '请求体不是合法 JSON' } })
      try {
        const ws = typeof payload.workspace === 'string' && payload.workspace.trim()
          ? path.resolve(payload.workspace.trim())
          : path.resolve(defaultWorkspace)
        return sendJson(res, 200, { ok: true, data: dispatch(runtime, ws, payload) })
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: { code: 'error', message: String(err?.message ?? err) } })
      }
    }

    return sendJson(res, 404, { ok: false, error: { code: 'not_found', message: 'Not found' } })
  })

  return {
    server,
    runtime,
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, HOST, () => {
        const addr = server.address()
        resolve({ host: HOST, port: typeof addr === 'object' && addr ? addr.port : port })
      })
    }),
    close: () => new Promise((resolve) => {
      runtime.dispose()
      server.close(() => resolve())
    }),
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const app = createStandaloneServer()
  app.listen().then(({ host, port }) => {
    console.log(`[mc-instances-server] listening on http://${host}:${port}/embed`)
  }).catch((err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.log(`[mc-instances-server] port ${PORT} already active`)
      process.exitCode = 0
    } else {
      console.error(err)
      process.exitCode = 1
    }
  })
}
