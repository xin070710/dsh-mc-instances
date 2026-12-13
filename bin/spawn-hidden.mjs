/**
 * Console-free detached spawner for background helper servers (e.g. mc-instances-server.mjs).
 *
 * On Windows, `child_process.spawn(node, [...], { detached: true, windowsHide: true })`
 * passes `CREATE_NEW_CONSOLE` in libuv, which overrides `SW_HIDE` and flashes a black terminal
 * window for console-subsystem executables (`node.exe`, `cmd.exe`, `java.exe`).
 *
 * Delegating through GUI-subsystem `wscript.exe //B //Nologo run-hidden.vbs` launches the
 * target completely detached with `SW_HIDE` (0) and ZERO terminal window popup.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const HIDDEN_VBS = path.join(__dirname, 'run-hidden.vbs')

export function spawnDetachedHidden(command, args = [], opts = {}) {
  const { cwd, env } = opts
  if (process.platform === 'win32' && fs.existsSync(HIDDEN_VBS)) {
    const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe')
    const runner = fs.existsSync(wscript) ? wscript : 'wscript.exe'
    const child = spawn(runner, ['//B', '//Nologo', HIDDEN_VBS, command, ...args], {
      cwd,
      env,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    child.unref()
    return { child, mode: 'wscript-hidden' }
  }
  const child = spawn(command, args, {
    cwd,
    env,
    detached: process.platform !== 'win32',
    stdio: 'ignore',
    windowsHide: true,
  })
  child.unref()
  return { child, mode: process.platform === 'win32' ? 'create-no-window' : 'detached' }
}
