#!/usr/bin/env node
/**
 * Portable, zero-hardcode path resolver for `dsh-mc-instances` multi-harness adapters.
 * Persists `{ coreRoot, defaultWorkspace }` in `~/.dsh/mc-instances/paths.json` so deployed
 * Antigravity, VS Code/Antigravity IDE, and OpenCode adapters locate the core runtime on any machine.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const CORE_ROOT = path.resolve(__dirname, '..')
export const STATE_DIR = path.join(os.homedir(), '.dsh', 'mc-instances')
export const PATHS_FILE = path.join(STATE_DIR, 'paths.json')

const exists = (p) => { try { return !!(p && fs.existsSync(p)) } catch { return false } }

export function readSavedPaths() {
  try {
    if (!exists(PATHS_FILE)) return {}
    const raw = fs.readFileSync(PATHS_FILE, 'utf8').replace(/^\uFEFF/, '')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function savePaths(patch = {}) {
  try {
    const prev = readSavedPaths()
    const next = {
      ...prev,
      coreRoot: CORE_ROOT,
      ...patch,
      updatedAt: new Date().toISOString(),
    }
    fs.mkdirSync(STATE_DIR, { recursive: true })
    fs.writeFileSync(PATHS_FILE, JSON.stringify(next, null, 2) + '\n', 'utf8')
    return next
  } catch {
    return null
  }
}

export function resolveDefaultWorkspace(explicit = '') {
  if (explicit && typeof explicit === 'string' && explicit.trim()) return path.resolve(explicit.trim())
  if (process.env.DSH_MC_WORKSPACE && process.env.DSH_MC_WORKSPACE.trim()) {
    return path.resolve(process.env.DSH_MC_WORKSPACE.trim())
  }
  const saved = readSavedPaths()
  if (saved.defaultWorkspace && exists(saved.defaultWorkspace)) {
    return path.resolve(saved.defaultWorkspace)
  }
  return process.cwd()
}

export function whichSync(cmd) {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : ['']
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue
    for (const ext of ['', ...exts]) {
      if (exists(path.join(dir, cmd + ext)) || exists(path.join(dir, cmd + ext.toLowerCase()))) return true
    }
  }
  return false
}

export function findKimiDataRoot() {
  const home = os.homedir()
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
  const candidates = [
    process.env.KIMI_DATA_DIR,
    path.join(localAppData, 'KimiData'),
    path.join(appData, 'KimiData'),
    path.join(home, '.kimi', 'daimon'),
  ]
  if (process.platform === 'win32') {
    for (const drive of ['C:', 'D:', 'E:']) {
      candidates.push(path.join(drive + path.sep, 'KimiData'))
    }
  }
  return candidates.find((p) => exists(p)) || path.join(localAppData, 'KimiData')
}

export function findClaudeDesktopMsixConfig() {
  const home = os.homedir()
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
  // Claude Desktop v6+ migrates MSIX user data to %LOCALAPPDATA%\Claude-Data\claude_<hash>\
  const claudeDataRoot = path.join(localAppData, 'Claude-Data')
  if (exists(claudeDataRoot)) {
    try {
      for (const d of fs.readdirSync(claudeDataRoot)) {
        if (d.toLowerCase().startsWith('claude_')) {
          const cfg = path.join(claudeDataRoot, d, 'claude_desktop_config.json')
          if (exists(cfg) || exists(path.join(claudeDataRoot, d))) return cfg
        }
      }
    } catch {}
  }
  const pkgRoot = path.join(localAppData, 'Packages')
  if (exists(pkgRoot)) {
    try {
      for (const d of fs.readdirSync(pkgRoot)) {
        if (d.startsWith('Claude_')) {
          const cfg = path.join(pkgRoot, d, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json')
          if (exists(path.dirname(cfg))) return cfg
        }
      }
    } catch {}
  }
  return path.join(appData, 'Claude', 'claude_desktop_config.json')
}
