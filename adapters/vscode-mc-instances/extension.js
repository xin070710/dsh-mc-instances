const vscode = require('vscode')
const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

function readSavedMcPaths() {
  try {
    const pf = path.join(os.homedir(), '.dsh', 'mc-instances', 'paths.json')
    if (!fs.existsSync(pf)) return {}
    return JSON.parse(fs.readFileSync(pf, 'utf8').replace(/^\uFEFF/, '')) || {}
  } catch { return {} }
}

const SERVER_PORT = Number(process.env.MC_INSTANCES_PORT || 3412)
const SAVED = readSavedMcPaths()
const SERVER_SCRIPT = [
  process.env.MC_INSTANCES_SERVER,
  process.env.MC_INSTANCES_ROOT ? path.join(process.env.MC_INSTANCES_ROOT, 'bin', 'mc-instances-server.mjs') : '',
  SAVED.coreRoot ? path.join(SAVED.coreRoot, 'bin', 'mc-instances-server.mjs') : '',
  path.resolve(__dirname, '..', '..', 'bin', 'mc-instances-server.mjs'),
].find((p) => p && fs.existsSync(p)) || path.resolve(__dirname, '..', '..', 'bin', 'mc-instances-server.mjs')
const HIDDEN_VBS = path.join(path.dirname(SERVER_SCRIPT), 'run-hidden.vbs')
const NODE_BIN = fs.existsSync('C:\\Program Files\\nodejs\\node.exe') ? 'C:\\Program Files\\nodejs\\node.exe' : 'node'

function spawnServerNoConsole() {
  if (process.platform === 'win32' && fs.existsSync(HIDDEN_VBS)) {
    const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe')
    const child = spawn(fs.existsSync(wscript) ? wscript : 'wscript.exe', ['//B', '//Nologo', HIDDEN_VBS, NODE_BIN, SERVER_SCRIPT], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    child.unref()
    return
  }
  const child = spawn(NODE_BIN, [SERVER_SCRIPT], {
    detached: process.platform !== 'win32',
    stdio: 'ignore',
    windowsHide: true,
  })
  child.unref()
}

function getWorkspacePath() {
  const folders = vscode.workspace.workspaceFolders
  return Array.isArray(folders) && folders.length > 0 ? folders[0].uri.fsPath : ''
}

async function ensureServerRunning() {
  const probe = async () => {
    try {
      const r = await fetch(`http://127.0.0.1:${SERVER_PORT}/health`, { signal: AbortSignal.timeout(700) })
      return r.ok
    } catch { return false }
  }
  if (await probe()) return true
  if (!fs.existsSync(SERVER_SCRIPT)) return false
  spawnServerNoConsole()
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 250))
    if (await probe()) return true
  }
  return false
}

function buildHtml(wsPath) {
  const url = wsPath
    ? `http://127.0.0.1:${SERVER_PORT}/embed?workspace=${encodeURIComponent(wsPath)}`
    : `http://127.0.0.1:${SERVER_PORT}/embed`
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"/>
<style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:none;background:#0f131a;overflow:hidden;}</style></head>
<body><iframe id="f" src="${url}" allow="clipboard-read; clipboard-write"></iframe>
<script>
const vscode = acquireVsCodeApi();
window.addEventListener("message", (ev) => {
  if (ev.data && ev.data.type === "mc-instances-attach") vscode.postMessage(ev.data);
});
</script></body></html>`
}

async function mountWebview(webview) {
  webview.options = { enableScripts: true }
  await ensureServerRunning()
  webview.html = buildHtml(getWorkspacePath())
  webview.onDidReceiveMessage(async (msg) => {
    if (msg?.type === 'mc-instances-attach' && typeof msg.subject === 'string') {
      await vscode.env.clipboard.writeText(msg.subject)
      vscode.window.showInformationMessage(`📋 已复制 ${msg.label || 'MC 实例日志'} 到剪贴板，可直接粘贴到聊天框`)
    }
  })
}

class McInstancesProvider {
  resolveWebviewView(webviewView) {
    void mountWebview(webviewView.webview)
  }
}

function activate(context) {
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('mcInstances.panel', new McInstancesProvider(), {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  )
  context.subscriptions.push(
    vscode.commands.registerCommand('mcInstances.openBeside', () => {
      const panel = vscode.window.createWebviewPanel(
        'mcInstancesBeside',
        '🎮 MC 实例管理器',
        vscode.ViewColumn.Beside,
        { enableScripts: true, retainContextWhenHidden: true },
      )
      void mountWebview(panel.webview)
    }),
  )
}

function deactivate() {}
module.exports = { activate, deactivate }
