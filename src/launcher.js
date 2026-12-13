/**
 * 启动模组工程的开发实例：在后台拉起 `gradlew <task> -Pinstance=<名字>`。
 *
 * 设计要点：
 * - **立即返回**，游戏在后台跑；输出重定向到文件（`logs/launch-<实例>.log`），
 *   既避免管道捕获（本机沙箱下 Node 的 `stdio: 'pipe'` 会 EPERM），
 *   也让游戏进程与工具调用解耦——这就是「启动后游戏继续跑」的基本要求。
 * - **JAVA_HOME 自动匹配**：工程 `org.gradle.java.home` 优先；否则按工程需要的 JDK 主版本
 *   从环境变量与常见安装位置挑一个；找不到就交给系统 PATH。
 * - 不在此处杀进程：Windows 上要连带结束 Gradle fork 出的游戏 JVM 需要 taskkill /T，
 *   容易误伤用户自己开的实例，所以只提供「启动 + 读日志」。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

/**
 * 可选的 JDK 搜索根目录。只放通用的安装位置；个人机器上的特殊目录用
 * DSH_MC_JDK17 / DSH_MC_JDK21 / DSH_MC_JDK25 环境变量补。
 */
const JDK_ROOTS = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Java'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Eclipse Adoptium'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Amazon Corretto'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Java'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Eclipse Adoptium'),
  path.join(os.homedir(), '.jdks'),
  '/usr/lib/jvm',
  '/Library/Java/JavaVirtualMachines',
].filter(Boolean)

function hasJava(dir) {
  return fs.existsSync(path.join(dir, 'bin', 'java.exe')) || fs.existsSync(path.join(dir, 'bin', 'java'))
}

/** Windows 上寻找 GUI 子系统的 javaw.exe，避免拉起 Gradle / MC 时弹出黑色终端窗口。 */
function findJavawInDir(dir) {
  if (!dir) return null
  const p = path.join(dir, 'bin', 'javaw.exe')
  return fs.existsSync(p) ? p : null
}

function resolveJavawExe(javaHome, javaVersion) {
  if (process.platform !== 'win32') return null
  const direct = findJavawInDir(javaHome)
  if (direct) return direct
  const envHome = findJavawInDir(process.env.JAVA_HOME)
  if (envHome) return envHome
  const pathEnv = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
  for (const dir of pathEnv) {
    const cand = path.join(dir, 'javaw.exe')
    if (fs.existsSync(cand)) return cand
  }
  for (const cand of javaCandidates(javaVersion || 21)) {
    const found = findJavawInDir(cand)
    if (found) return found
  }
  return null
}

/** 按空白拆解 JAVA_OPTS / GRADLE_OPTS（支持双引号包裹含空格的参数）。 */
function splitJvmOpts(raw) {
  if (!raw || typeof raw !== 'string') return []
  const out = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m
  while ((m = re.exec(raw)) !== null) {
    const val = m[1] ?? m[2] ?? m[3]
    if (val) out.push(val)
  }
  return out
}

/** 查找系统 gradle.bat 所在发行版的启动 jar（供 javaw.exe 无黑窗直启）。 */
function findGradleDistJars(gradleBatPath) {
  const gradleHome = path.dirname(path.dirname(gradleBatPath))
  const libDir = path.join(gradleHome, 'lib')
  if (!fs.existsSync(libDir)) return null
  let entries = []
  try { entries = fs.readdirSync(libDir) } catch { return null }
  const mainJarName =
    entries.find((f) => /^gradle-gradle-cli-main-.*\.jar$/i.test(f)) ||
    entries.find((f) => /^gradle-launcher-.*\.jar$/i.test(f))
  if (!mainJarName) return null
  let agentJar = null
  const agentsDir = path.join(libDir, 'agents')
  if (fs.existsSync(agentsDir)) {
    try {
      const a = fs.readdirSync(agentsDir).find((f) => /^gradle-instrumentation-agent-.*\.jar$/i.test(f))
      if (a) agentJar = path.join(agentsDir, a)
    } catch { /* ignore */ }
  }
  return { mainJar: path.join(libDir, mainJarName), agentJar }
}

/**
 * Windows 无终端弹窗命令构建：
 * 1) 优先用 GUI 子系统的 `javaw.exe` 直接拉起 gradle-wrapper.jar / gradle 发行版 jar：
 *    - `detached: true` 不会触发 `CREATE_NEW_CONSOLE` 弹黑框；
 *    - `child.pid` 直接就是 Gradle JVM PID，stdout/stderr 仍完整重定向进日志文件；
 *    - 因父进程无控制台，Gradle fork 出的 MC 客户端 `java.exe` 也会被 OpenJDK 自动加 `CREATE_NO_WINDOW`，只弹游戏窗口。
 * 2) 无 wrapper jar（如测试桩 .bat 或缺少 javaw）时兜底 `cmd.exe`，使用 `detached: false + windowsHide: true`
 *    让 libuv 走 `CREATE_NO_WINDOW` 同样不弹黑框。
 */
export function _buildLaunchSpec({ project, wrapper, isBat, isBareGradle, bash, javaHome, args, envGradleOpts }) {
  if (process.platform === 'win32') {
    const javaw = resolveJavawExe(javaHome, project.java)
    const wrapperJar = path.join(project.dir, 'gradle', 'wrapper', 'gradle-wrapper.jar')
    const baseName = path.basename(wrapper).toLowerCase()
    const isProjectWrapper = baseName === 'gradlew.bat' || baseName === 'gradlew'
    const jvmOpts = [
      ...splitJvmOpts(process.env.JAVA_OPTS),
      ...splitJvmOpts(envGradleOpts),
    ]
    if (javaw && isProjectWrapper && fs.existsSync(wrapperJar)) {
      return {
        command: javaw,
        commandArgs: ['-Xmx64m', '-Xms64m', ...jvmOpts, '-Dorg.gradle.appname=gradlew', '-jar', wrapperJar, ...args],
        detached: true,
        launchMode: 'javaw-wrapper',
      }
    }
    if (javaw && baseName === 'gradle.bat') {
      const dist = findGradleDistJars(wrapper)
      if (dist) {
        const distArgs = ['-Xmx64m', '-Xms64m']
        if (dist.agentJar) distArgs.push(`-javaagent:${dist.agentJar}`)
        distArgs.push(...jvmOpts, '-Dorg.gradle.appname=gradle', '-jar', dist.mainJar, ...args)
        return {
          command: javaw,
          commandArgs: distArgs,
          detached: true,
          launchMode: 'javaw-gradle',
        }
      }
    }
    // 兜底：控制台程序（cmd.exe / bash.exe）在 Windows 上禁止 detached: true，改用 CREATE_NO_WINDOW
    return {
      command: isBat ? 'cmd.exe' : isBareGradle ? wrapper : bash ?? 'sh',
      commandArgs: isBat
        ? ['/c', wrapper, ...args]
        : isBareGradle
          ? args
          : [wrapper.replace(/\\/g, '/'), ...args],
      detached: false,
      launchMode: isBat ? 'cmd-no-window' : 'shell-no-window',
    }
  }
  return {
    command: isBareGradle ? wrapper : 'sh',
    commandArgs: isBareGradle ? args : [wrapper, ...args],
    detached: true,
    launchMode: 'unix-detached',
  }
}

/** 读 release 文件里的 JAVA_VERSION；支持 "1.8.0_xxx" -> 8 与 "21.0.2" -> 21；读不到返回 null。 */
function javaMajor(dir) {
  try {
    const text = fs.readFileSync(path.join(dir, 'release'), 'utf8')
    const match = /JAVA_VERSION="(?:1\.)?(\d+)/.exec(text)
    return match ? Number(match[1]) : null
  } catch {
    return null
  }
}

function javaCandidates(version) {
  const out = []
  const env = process.env[`DSH_MC_JDK${version}`]
  if (env) out.push(env)
  if (process.env.JAVA_HOME) out.push(process.env.JAVA_HOME)
  for (const root of JDK_ROOTS) {
    let entries = []
    try { entries = fs.readdirSync(root, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (!/jdk|jre|java|temurin|corretto|zulu/i.test(entry.name)) continue
      out.push(path.join(root, entry.name))
      // macOS 的 JDK 在 *.jdk/Contents/Home
      out.push(path.join(root, entry.name, 'Contents', 'Home'))
    }
  }
  return [...new Set(out)]
}

function resolveJavaHome(javaVersion) {
  if (!javaVersion) return null
  const want = Number(javaVersion)
  let unknownFallback = null
  for (const cand of javaCandidates(javaVersion)) {
    if (!hasJava(cand)) continue
    const major = javaMajor(cand)
    if (major === want) return cand
    if (major === null && unknownFallback === null) unknownFallback = cand
  }
  return unknownFallback
}

/** 没有 wrapper 时兜底查找工作区 _tools/gradle-* 或系统 PATH 上的 gradle。 */
function findSystemGradle(projectDir) {
  const exe = process.platform === 'win32' ? 'gradle.bat' : 'gradle'
  // 向上查找最多 3 层中的 _tools/gradle-*/bin/gradle(.bat)
  let cur = projectDir
  for (let i = 0; i < 4; i++) {
    const toolsDir = path.join(cur, '_tools')
    try {
      for (const e of fs.readdirSync(toolsDir, { withFileTypes: true })) {
        if (!e.isDirectory() || !/^gradle/i.test(e.name)) continue
        const cand = path.join(toolsDir, e.name, 'bin', exe)
        if (fs.existsSync(cand)) return cand
      }
    } catch { /* ignore */ }
    const parent = path.dirname(cur)
    if (parent === cur) break
    cur = parent
  }
  const pathEnv = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
  for (const dir of pathEnv) {
    const cand = path.join(dir, exe)
    if (fs.existsSync(cand)) return cand
  }
  return null
}

/** Windows 上没有 gradlew.bat 时，Git Bash 的 bash.exe 可以执行 gradlew。 */
function findBash() {
  if (process.env.DSH_MC_BASH && fs.existsSync(process.env.DSH_MC_BASH)) return process.env.DSH_MC_BASH
  for (const candidate of [
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
    'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
  ]) {
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

/** 启动/运行期的错误也写进启动日志，便于事后排查。 */
function LogError(message) {
  try {
    fs.appendFileSync(
      path.join(process.env.TEMP || '.', 'mc-instances-launch-error.log'),
      `[${new Date().toISOString()}] ${message}\n`,
    )
  } catch { /* 忽略 */ }
}

function probeGradleJavaHome(projectDir) {
  try {
    const text = fs.readFileSync(path.join(projectDir, 'gradle.properties'), 'utf8')
    // 跳过以 # 或 ! 开头的注释行
    const m = /^\s*org\.gradle\.java\.home\s*=\s*(.+)$/m.exec(text)
    if (!m) return null
    // 形如 D:\\tools\\jdk-25 ：先把 gradle.properties 里转义的反斜杠还原
    const p = m[1].trim().replace(/\\\\/g, '\\')
    return fs.existsSync(p) ? p : null
  } catch {
    return null
  }
}

/** 校验 extraArgs 防止经由 cmd.exe /c 产生命令注入。 */
function sanitizeExtraArgs(extraArgs, viaCmd) {
  const list = Array.isArray(extraArgs) ? extraArgs.filter((a) => typeof a === 'string' && a.trim() !== '') : []
  if (!viaCmd) return list
  for (const a of list) {
    if (/[&|<>^%\r\n]/.test(a)) {
      throw new Error(`extraArgs 包含不允许的 Windows Shell 特殊字符：${a}`)
    }
  }
  return list
}

/**
 * 后台启动一个实例。
 *
 * @returns {{pid:number, logFile:string, command:string, javaHome:string|null, side:string, instance:string}}
 */
export function launchInstance(project, profile, { side = 'client', extraArgs = [] } = {}) {
  const bat = path.join(project.dir, 'gradlew.bat')
  const sh = path.join(project.dir, 'gradlew')
  const wrapper = fs.existsSync(bat) ? bat : fs.existsSync(sh) ? sh : findSystemGradle(project.dir)
  if (!wrapper) {
    throw new Error(`工程目录里没有 Gradle wrapper（gradlew.bat / gradlew），且未找到系统 gradle：${project.dir}`)
  }
  const isBat = wrapper.toLowerCase().endsWith('.bat')
  const isBareGradle = path.basename(wrapper).toLowerCase() === 'gradle'
  const bash = !isBat && !isBareGradle && process.platform === 'win32' ? findBash() : null
  if (!isBat && !isBareGradle && process.platform === 'win32' && !bash) {
    throw new Error('工程只有 gradlew（没有 gradlew.bat），且没找到 Git Bash；请补一个 gradlew.bat 或安装 Git for Windows')
  }

  const task = side === 'server' ? 'runServer' : 'runClient'
  // 工程显式写死的 org.gradle.java.home 优先；否则按工程需要的主版本自动找。
  const javaHome = probeGradleJavaHome(project.dir) ?? resolveJavaHome(project.java)

  const cleanExtra = sanitizeExtraArgs(extraArgs, isBat)
  // 参数顺序：先 -Pinstance，再任务名（不要手动外包引号，Node spawn 会正确转义空格参数）
  const args = ['--console=plain', '--no-daemon']
  if (profile.name) {
    if (isBat && /[&|<>^%\r\n]/.test(profile.name)) {
      throw new Error(`实例名包含不允许的 Windows Shell 特殊字符：${profile.name}`)
    }
    args.push(`-Pinstance=${profile.name}`)
  }
  args.push(task)
  if (side === 'server' && !cleanExtra.some((a) => /--nogui\b/.test(a))) {
    args.push('--args=--nogui')
  }
  args.push(...cleanExtra)

  const logDir = path.join(project.dir, 'logs')
  fs.mkdirSync(logDir, { recursive: true })
  const logFile = path.join(logDir, `launch-${profile.name || 'default'}-${side}.log`)
  const fd = fs.openSync(logFile, 'w')

  const envGradleOpts = [process.env.GRADLE_OPTS, '-Dfile.encoding=UTF-8'].filter(Boolean).join(' ')
  const spec = _buildLaunchSpec({
    project,
    wrapper,
    isBat,
    isBareGradle,
    bash,
    javaHome,
    args,
    envGradleOpts,
  })

  const header = [
    `# ${new Date().toISOString()}  启动 ${project.relPath} › ${profile.displayName}`,
    `# task=${task}${profile.name ? ` -Pinstance=${profile.name}` : ''}`,
    `# JAVA_HOME=${javaHome ?? '(系统 PATH)'}`,
    `# 启动模式=${spec.launchMode} (无终端弹窗)`,
    `# 游戏目录=${profile.gameDir}`,
    '',
  ].join('\n')
  fs.writeSync(fd, header)

  const child = spawn(spec.command, spec.commandArgs, {
    cwd: project.dir,
    detached: spec.detached,
    windowsHide: true,
    stdio: ['ignore', fd, fd],
    env: {
      ...process.env,
      ...(javaHome ? { JAVA_HOME: javaHome } : {}),
      // 中文路径 / 中文实例名：统一 UTF-8，避免 Gradle 输出乱码
      GRADLE_OPTS: envGradleOpts,
    },
  })
  child.on('error', (err) => {
    LogError(`启动失败：${err.message}`)
  })

  const pid = child.pid ?? -1
  child.unref()
  // 父进程这边关掉自己的 fd 副本，让子进程独立持有
  try { fs.closeSync(fd) } catch { /* 忽略 */ }

  return {
    pid,
    logFile,
    command: `gradlew ${args.join(' ')}`,
    javaHome,
    side,
    instance: profile.displayName,
    noConsole: true,
    launchMode: spec.launchMode,
    // 面板 API 用它在进程退出时更新状态；Agent 工具不会序列化这个字段。
    child,
  }
}

/** 读启动日志尾部（有界读取最后 512 KiB，防止超大崩溃日志把进程撑爆）。 */
export function readLaunchLog(logFile, tailLines = 80, maxBytes = 512 * 1024) {
  let st
  try { st = fs.statSync(logFile) } catch { return { exists: false, text: '', path: logFile } }
  if (!st.isFile()) return { exists: false, text: '', path: logFile }
  const start = Math.max(0, st.size - maxBytes)
  let raw = ''
  const fd = fs.openSync(logFile, 'r')
  try {
    const buf = Buffer.alloc(st.size - start)
    fs.readSync(fd, buf, 0, buf.length, start)
    raw = buf.toString('utf8')
  } finally {
    fs.closeSync(fd)
  }
  if (start > 0) {
    const nl = raw.indexOf('\n')
    raw = nl >= 0 ? raw.slice(nl + 1) : ''
  }
  const lines = raw.split(/\r?\n/)
  return {
    exists: true,
    path: logFile,
    totalLines: lines.length,
    truncated: start > 0,
    text: lines.slice(Math.max(0, lines.length - tailLines)).join('\n'),
  }
}

/** 判断某个启动日志对应的进程是否还在跑（按日志文件是否仍被独占判断不可靠，这里用 pid 探测）。 */
export function isRunning(pid) {
  if (!pid || pid < 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
