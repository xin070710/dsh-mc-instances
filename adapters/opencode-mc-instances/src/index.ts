import { spawn } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { Plugin } from "@opencode/plugin"
import { McInstancesRpc } from "./rpc.js"

function readSavedMcPaths(): { coreRoot?: string; defaultWorkspace?: string } {
  try {
    const pf = path.join(os.homedir(), ".dsh", "mc-instances", "paths.json")
    if (!existsSync(pf)) return {}
    return JSON.parse(readFileSync(pf, "utf8").replace(/^\uFEFF/, "")) || {}
  } catch { return {} }
}

const PORT = Number(process.env.MC_INSTANCES_PORT || 3412)
const EMBED_URL = `http://127.0.0.1:${PORT}/embed`
const HEALTH_URL = `http://127.0.0.1:${PORT}/health`
const SAVED = readSavedMcPaths()
const CORE_DIR = [
  process.env.MC_INSTANCES_ROOT || "",
  SAVED.coreRoot || "",
].find((p) => p && existsSync(path.join(p, "bin", "mc-instances-server.mjs"))) || ""
const SERVER_SCRIPT = CORE_DIR ? path.join(CORE_DIR, "bin", "mc-instances-server.mjs") : ""
const HIDDEN_VBS = CORE_DIR ? path.join(CORE_DIR, "bin", "run-hidden.vbs") : ""

function spawnServerNoConsole(nodeExe: string) {
  if (process.platform === "win32" && existsSync(HIDDEN_VBS)) {
    const wscript = `${process.env.SystemRoot || "C:\\Windows"}\\System32\\wscript.exe`
    const child = spawn(existsSync(wscript) ? wscript : "wscript.exe", ["//B", "//Nologo", HIDDEN_VBS, nodeExe, SERVER_SCRIPT], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    })
    child.unref()
    return
  }
  const child = spawn(nodeExe, [SERVER_SCRIPT], {
    detached: process.platform !== "win32",
    stdio: "ignore",
    windowsHide: true,
  })
  child.unref()
}

async function probeHealth(timeoutMs = 800): Promise<{ ok: boolean; runningCount: number }> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(HEALTH_URL, { signal: ctrl.signal })
    if (!r.ok) return { ok: false, runningCount: 0 }
    const d = (await r.json()) as { launches?: Array<{ status?: string }> }
    const running = (d.launches || []).filter((l) => l.status === "running" || l.status === "starting").length
    return { ok: true, runningCount: running }
  } catch {
    return { ok: false, runningCount: 0 }
  } finally {
    clearTimeout(t)
  }
}

export default Plugin.define({
  id: "mc-instances-companion",
  async setup(ctx) {
    let probeFn: ((root: string) => { projectCount: number }) | null = null
    try {
      const mod = await import(pathToFileURL(`${CORE_DIR}\\src\\profiles.js`).href)
      if (typeof mod.probeWorkspace === "function") probeFn = mod.probeWorkspace
    } catch {
      // ignore if core root unavailable
    }

    const reg = await ctx.rpc.register(McInstancesRpc, {
      ensureServer: async () => {
        const cur = await probeHealth(700)
        if (cur.ok) return { online: true, embedUrl: EMBED_URL, runningCount: cur.runningCount }
        if (existsSync(SERVER_SCRIPT)) {
          const nodeExe = process.execPath.toLowerCase().includes("node")
            ? process.execPath
            : "C:\\Program Files\\nodejs\\node.exe"
          spawnServerNoConsole(nodeExe)
          for (let i = 0; i < 12; i++) {
            await new Promise((r) => setTimeout(r, 250))
            const st = await probeHealth(700)
            if (st.ok) return { online: true, embedUrl: EMBED_URL, runningCount: st.runningCount }
          }
        }
        return { online: false, embedUrl: EMBED_URL, runningCount: 0 }
      },
      probeWorkspace: async (args) => {
        const ws = typeof (args as { workspace?: string } | undefined)?.workspace === "string"
          ? (args as { workspace: string }).workspace
          : ""
        if (!ws || !probeFn) return { hasProjects: false, projectCount: 0 }
        try {
          const res = probeFn(ws)
          return { hasProjects: res.projectCount > 0, projectCount: res.projectCount }
        } catch {
          return { hasProjects: false, projectCount: 0 }
        }
      },
    })

    return () => {
      reg.dispose()
    }
  },
})
