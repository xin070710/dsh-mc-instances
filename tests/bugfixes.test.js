/**
 * Regression tests for all bugs fixed in v1.1.0 audit:
 *   1) Duplicate runConfigName disambiguation via instanceId + ambiguity rejection in Agent tools
 *   2) mc_instance_create writes IDE config for exact project.relPath (not ambiguous project.name)
 *   3) mc_mods remove rejects path traversal (`../`) & mc_mods only matches without `.jar`
 *   4) Kotlin DSL (`build.gradle.kts`) & standalone `settings.gradle` projects (no wrapper) detected
 *   5) probeWorkspace detects `gradlew`-only & non-`-Pinstance` projects consistently with scan()
 *   6) importMod self-copy guard (no truncation/error when source === target)
 *   7) launcher: commented `# org.gradle.java.home` ignored, no double `--args=--nogui`, rejects cmd metachars, bounded readLaunchLog
 *   8) panel-api: Windows case-insensitive activeLaunch + extrasCache actually used
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { scan, probeWorkspace, importMod, readLog } from '../src/profiles.js'
import { launchInstance, readLaunchLog, _buildLaunchSpec } from '../src/launcher.js'
import { apply } from '../src/index.js'

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function makeTwinProjects(root) {
  for (const rel of [path.join('Fabric', 'jojo'), path.join('NeoForge', 'jojo')]) {
    const dir = path.join(root, rel)
    fs.mkdirSync(path.join(dir, 'run', 'mods'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'gradlew.bat'), '@echo off\r\necho %*\r\n')
    const plugin = rel.startsWith('Fabric') ? "id 'fabric-loom' version '1.17.20'" : "id 'net.neoforged.moddev' version '2.0.142'"
    fs.writeFileSync(path.join(dir, 'build.gradle'), `plugins { ${plugin} }\ndef x = project.findProperty('instance')\n`)
    fs.writeFileSync(path.join(dir, 'gradle.properties'), 'minecraft_version=1.21.1\n')
  }
}

test('回归：Kotlin DSL (build.gradle.kts) 与无 wrapper 独立工程可被 scan 与 probeWorkspace 识别', () => {
  const ws = mkTmp('mc-kts-')
  try {
    // 1) Kotlin DSL + 仅 gradlew（无 -Pinstance）
    const ktsDir = path.join(ws, 'Fabric', 'modern_kts')
    fs.mkdirSync(path.join(ktsDir, 'run'), { recursive: true })
    fs.writeFileSync(path.join(ktsDir, 'gradlew'), '#!/bin/sh\n')
    fs.writeFileSync(path.join(ktsDir, 'build.gradle.kts'), 'plugins { id("fabric-loom") version "1.10" }\n')
    fs.writeFileSync(path.join(ktsDir, 'gradle.properties'), 'minecraft_version=1.21.4\nfabric_api_version=0.115.0\n')

    // 2) 独立工程（settings.gradle + build.gradle，无 gradlew.bat）
    const noWrap = path.join(ws, 'Fabric', 'aura_like')
    fs.mkdirSync(path.join(noWrap, 'run'), { recursive: true })
    fs.writeFileSync(path.join(noWrap, 'settings.gradle'), 'rootProject.name = "aura_like"\n')
    fs.writeFileSync(path.join(noWrap, 'build.gradle'), "plugins { id 'fabric-loom' version '1.9' }\n")
    fs.writeFileSync(path.join(noWrap, 'gradle.properties'), 'minecraft_version=1.21.1\n')

    const { projects } = scan(ws)
    assert.equal(projects.length, 2, `期望扫描到 2 个工程，实际: ${projects.map((p) => p.relPath).join(', ')}`)
    const probed = probeWorkspace(ws)
    assert.equal(probed.projectCount, 2, 'probeWorkspace 应与 scan 保持一致，不漏掉无 -Pinstance 与无 .bat 工程')
  } finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('回归：同名工程 (Fabric/jojo vs NeoForge/jojo) 在 Agent 工具中按 instanceId 精确消歧且拦截歧义', async () => {
  const ws = mkTmp('mc-twin-')
  try {
    makeTwinProjects(ws)
    const tools = new Map()
    apply({ tools: { register: (t) => tools.set(t.name, t) } }, { workspace: ws })

    // 传歧义 runConfigName="jojo" 应拒绝并提示两个 instanceId
    await assert.rejects(
      () => tools.get('mc_instances').execute({ action: 'detail', runConfigName: 'jojo' }),
      /重名|instanceId/,
    )

    // 传精确 instanceId="NeoForge/jojo::" 应命中 NeoForge 工程
    const det = await tools.get('mc_instances').execute({ action: 'detail', runConfigName: 'NeoForge/jojo::' })
    assert.equal(det.detail.loader, 'neoforge')
    assert.ok(det.detail.projectRelPath.includes('NeoForge'))

    // 给 NeoForge/jojo 建实例，生成的 IDE 运行配置必须指向 NeoForge/jojo 而不是 Fabric/jojo
    const created = await tools.get('mc_instance_create').execute({
      project: 'NeoForge/jojo',
      instance: 'dev2',
      writeIdeConfig: true,
    })
    assert.ok(created.runConfigFile && fs.existsSync(created.runConfigFile))
    const xml = fs.readFileSync(created.runConfigFile, 'utf8')
    assert.ok(xml.includes('NeoForge/jojo'), `运行配置应指向 NeoForge/jojo，实际:\n${xml}`)
  } finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('回归：mc_mods remove 阻断路径穿越，only 兼容省略 .jar，importMod 同路径自复制安全', async () => {
  const ws = mkTmp('mc-mods-sec-')
  try {
    const dir = path.join(ws, 'Fabric', 'demo')
    fs.mkdirSync(path.join(dir, 'run', 'mods'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'gradlew.bat'), '@echo off\n')
    fs.writeFileSync(path.join(dir, 'build.gradle'), "plugins { id 'fabric-loom' }\n")
    const optFile = path.join(dir, 'run', 'options.txt')
    fs.writeFileSync(optFile, 'fov:0.0\n')
    const jarA = path.join(dir, 'run', 'mods', 'alpha.jar')
    const jarB = path.join(dir, 'run', 'mods', 'beta.jar')
    fs.writeFileSync(jarA, 'JAR_A_DATA')
    fs.writeFileSync(jarB, 'JAR_B_DATA')

    const tools = new Map()
    apply({ tools: { register: (t) => tools.set(t.name, t) } }, { workspace: ws })

    // 路径穿越必须报错且不删 options.txt
    await assert.rejects(
      () => tools.get('mc_mods').execute({ action: 'remove', runConfigName: 'demo', mods: ['../options.txt'] }),
      /非法的 mod 文件名/,
    )
    assert.ok(fs.existsSync(optFile), 'options.txt 不能被路径穿越删除')

    // only 支持不带 .jar 后缀
    const onlyRes = await tools.get('mc_mods').execute({ action: 'only', runConfigName: 'demo', mods: ['alpha'] })
    assert.equal(onlyRes.mods.find((m) => m.fileName === 'alpha.jar')?.enabled, true)
    assert.equal(onlyRes.mods.find((m) => m.fileName === 'beta.jar')?.enabled, false)

    // importMod 同路径不截断、不抛错
    const { profiles } = scan(ws)
    importMod(profiles[0], jarA, true)
    assert.equal(fs.readFileSync(jarA, 'utf8'), 'JAR_A_DATA')
  } finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('回归：launcher 忽略注释掉的 org.gradle.java.home、拒绝 cmd 注入、不重复 --nogui、大日志有界读取', async () => {
  const ws = mkTmp('mc-launch-fix-')
  let child = null
  try {
    const dir = path.join(ws, 'Fabric', 'demo')
    fs.mkdirSync(path.join(dir, 'run', 'logs'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'gradlew.bat'), '@echo off\r\nexit /b 0\r\n')
    fs.writeFileSync(path.join(dir, 'build.gradle'), "plugins { id 'fabric-loom' }\ndef x = project.findProperty('instance')\n")
    // 注释掉的 org.gradle.java.home 指向一个存在的目录（ws），绝不能被误匹配！
    fs.writeFileSync(path.join(dir, 'gradle.properties'), `# org.gradle.java.home=${ws.replace(/\\/g, '\\\\')}\nminecraft_version=1.21.1\n`)

    const { projects, profiles } = scan(ws)
    // 1) 拒绝 cmd.exe 元字符注入
    assert.throws(
      () => launchInstance(projects[0], profiles[0], { side: 'client', extraArgs: ['--offline & calc.exe'] }),
      /不允许的 Windows Shell 特殊字符/,
    )
    // 2) 服务端传入 --args=--nogui 时不重复添加，且不误读注释中的 java.home
    const res = launchInstance(projects[0], profiles[0], { side: 'server', extraArgs: ['--args=--nogui'] })
    child = res.child
    assert.notEqual(res.javaHome, ws, '不能误读被 # 注释掉的 org.gradle.java.home')
    assert.equal((res.command.match(/--nogui/g) || []).length, 1, `不应重复 --nogui: ${res.command}`)

    // 3) 有界日志读取：构造 700 KiB 日志，readLog / readLaunchLog 只读末尾窗口不 OOM
    const bigLog = path.join(dir, 'run', 'logs', 'latest.log')
    fs.writeFileSync(bigLog, 'A'.repeat(650 * 1024) + '\nLINE_PENULTIMATE\nLINE_LAST\n')
    const tail = readLog(profiles[0], 5)
    assert.equal(tail.exists, true)
    assert.equal(tail.truncated, true)
    assert.ok(tail.text.includes('LINE_LAST'))
    const lTail = readLaunchLog(bigLog, 5, 64 * 1024)
    assert.equal(lTail.truncated, true)
    assert.ok(lTail.text.includes('LINE_LAST'))
  } finally {
    if (child && child.exitCode === null) {
      await new Promise((r) => { child.once('exit', r); setTimeout(r, 1500) })
    }
    try { fs.rmSync(ws, { recursive: true, force: true }) } catch { /* ignore */ }
  }
})

test('无终端弹窗：Windows 下优先 javaw.exe 直启 wrapper/gradle，兜底 cmd.exe 也禁用 detached 避免弹黑窗', async () => {
  if (process.platform !== 'win32') return
  const ws = mkTmp('mc-noconsole-')
  let child = null
  try {
    // 1) 有 gradle-wrapper.jar 的标准工程 -> javaw-wrapper（GUI 子系统，detached: true 不弹黑框）
    const projWrap = path.join(ws, 'Fabric', 'with_wrapper')
    fs.mkdirSync(path.join(projWrap, 'gradle', 'wrapper'), { recursive: true })
    fs.mkdirSync(path.join(projWrap, 'run'), { recursive: true })
    fs.writeFileSync(path.join(projWrap, 'gradlew.bat'), '@echo off\r\nexit /b 0\r\n')
    fs.writeFileSync(path.join(projWrap, 'gradle', 'wrapper', 'gradle-wrapper.jar'), 'stub')
    fs.writeFileSync(path.join(projWrap, 'build.gradle'), "plugins { id 'fabric-loom' }\n")
    fs.writeFileSync(path.join(projWrap, 'gradle.properties'), 'minecraft_version=1.21.1\n')

    const { projects } = scan(ws)
    const specWrap = _buildLaunchSpec({
      project: projects[0],
      wrapper: path.join(projWrap, 'gradlew.bat'),
      isBat: true,
      isBareGradle: false,
      bash: null,
      javaHome: null,
      args: ['--console=plain', '--no-daemon', 'runClient'],
      envGradleOpts: '-Dfile.encoding=UTF-8',
    })
    assert.equal(specWrap.launchMode, 'javaw-wrapper')
    assert.ok(specWrap.command.toLowerCase().endsWith('javaw.exe'), `应直接调用 javaw.exe，实际: ${specWrap.command}`)
    assert.equal(specWrap.detached, true)
    assert.ok(specWrap.commandArgs.includes('-jar'))

    // 2) 无 gradle-wrapper.jar 的自定义 .bat 兜底 -> cmd-no-window（必须 detached: false 才能让 libuv 走 CREATE_NO_WINDOW）
    const projBat = path.join(ws, 'Fabric', 'bat_only')
    fs.mkdirSync(path.join(projBat, 'run'), { recursive: true })
    fs.writeFileSync(path.join(projBat, 'gradlew.bat'), '@echo off\r\necho NO_POPUP_OK\r\nexit /b 0\r\n')
    fs.writeFileSync(path.join(projBat, 'build.gradle'), "plugins { id 'fabric-loom' }\n")
    const scanned2 = scan(ws)
    const pBat = scanned2.projects.find((p) => p.name === 'bat_only')
    const profBat = scanned2.profiles.find((p) => p.projectRelPath === pBat.relPath)
    const specBat = _buildLaunchSpec({
      project: pBat,
      wrapper: path.join(projBat, 'gradlew.bat'),
      isBat: true,
      isBareGradle: false,
      bash: null,
      javaHome: null,
      args: ['runClient'],
      envGradleOpts: '-Dfile.encoding=UTF-8',
    })
    assert.equal(specBat.launchMode, 'cmd-no-window')
    assert.equal(specBat.detached, false, 'Windows 上 cmd.exe 必须 detached: false 避免触发 CREATE_NEW_CONSOLE 弹黑框')

    // 3) 实跑 bat_only 验证日志正常落盘、进程正常退出且标记 noConsole
    const launched = launchInstance(pBat, profBat, { side: 'client' })
    child = launched.child
    assert.equal(launched.noConsole, true)
    assert.equal(launched.launchMode, 'cmd-no-window')
    await new Promise((r) => {
      if (child.exitCode !== null) r()
      else { child.once('exit', r); setTimeout(r, 2000) }
    })
    const log = readLaunchLog(launched.logFile, 20)
    assert.ok(log.text.includes('无终端弹窗'), `日志头应标注无终端弹窗:\n${log.text}`)
    assert.ok(log.text.includes('NO_POPUP_OK'), `日志应捕获标准输出:\n${log.text}`)

    // 4) 验证 bin/run-hidden.vbs 存在供 MCP/VSCode/OpenCode 无黑窗拉起后台服务
    const vbsPath = path.resolve(import.meta.dirname, '..', 'bin', 'run-hidden.vbs')
    assert.ok(fs.existsSync(vbsPath), 'bin/run-hidden.vbs 应存在')
  } finally {
    if (child && child.exitCode === null) {
      await new Promise((r) => { child.once('exit', r); setTimeout(r, 1500) })
    }
    try { fs.rmSync(ws, { recursive: true, force: true }) } catch { /* ignore */ }
  }
})
