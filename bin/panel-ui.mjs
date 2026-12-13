/**
 * Self-contained PCL2-style Minecraft Mod-Testing Instance Manager UI.
 * Works identically in:
 *   - Standalone HTTP mode (http://127.0.0.1:3412/embed — VS Code / OpenCode / Kimi / Browser / MCP Apps)
 *   - Antigravity Sidecar relay mode (?transport=relay — authenticated window.sidecar.fetch + auto workspace detection)
 */
export function buildPanelHtml({ transport = 'http', initialWorkspace = '' } = {}) {
  const isRelay = transport === 'relay'
  const preload = isRelay ? '<script src="/preload.js"></script>' : ''
  const initWsJson = JSON.stringify(initialWorkspace || '')
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>MC 实例管理器</title>
${preload}
<style>
  :root {
    --bg0: #0f131a; --bg1: #161c26; --bg2: #1d2533; --line: rgba(148,163,184,0.16); --line2: rgba(148,163,184,0.28);
    --fg: #e7edf6; --fg2: #a5b2c5; --fg3: #6f7d93;
    --acc: #34d399; --acc2: #38bdf8; --warn: #fbbf24; --bad: #f87171;
    --fabric: #d8c7a1; --neoforge: #f97316; --forge: #60a5fa;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; overflow: hidden; background: var(--bg0); color: var(--fg); font: 12.5px/1.45 "Segoe UI Variable","Segoe UI","Microsoft YaHei UI",system-ui,sans-serif; -webkit-font-smoothing: antialiased; }
  #app { display: flex; flex-direction: column; height: 100vh; width: 100vw; overflow: hidden; }

  header { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: linear-gradient(180deg, var(--bg1), var(--bg0)); border-bottom: 1px solid var(--line); }
  .logo { width: 28px; height: 28px; border-radius: 8px; flex: none; display: grid; place-items: center; background: linear-gradient(135deg, #22c55e, #10b981); box-shadow: 0 2px 10px rgba(34,197,94,0.3); font-size: 15px; }
  .htitle { flex: 1; min-width: 0; }
  .htitle h1 { font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .htitle .sub { font-size: 10.5px; color: var(--fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .btn { height: 28px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 0 9px; border-radius: 8px; border: 1px solid var(--line); background: rgba(255,255,255,0.04); color: var(--fg); cursor: pointer; font-size: 11.5px; white-space: nowrap; transition: all .14s; }
  .btn:hover { background: rgba(255,255,255,0.09); border-color: var(--line2); }
  .btn:disabled { opacity: .45; cursor: not-allowed; }
  .btn.sm { height: 24px; padding: 0 7px; font-size: 11px; border-radius: 7px; }
  .btn.icon { width: 28px; padding: 0; }
  .btn.primary { background: linear-gradient(135deg, #10b981, #059669); border-color: transparent; color: #fff; font-weight: 600; }
  .btn.primary:hover { filter: brightness(1.08); }
  .btn.danger { background: rgba(248,113,113,0.14); border-color: rgba(248,113,113,0.4); color: #fca5a5; }
  .btn.danger:hover { background: rgba(248,113,113,0.24); }

  .toolbar { flex: none; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; border-bottom: 1px solid var(--line); background: var(--bg1); }
  .row { display: flex; gap: 6px; align-items: center; min-width: 0; }
  .inp, select.inp { height: 28px; border-radius: 8px; border: 1px solid var(--line); background: rgba(255,255,255,0.04); color: var(--fg); padding: 0 8px; outline: none; font-size: 11.5px; min-width: 0; }
  select.inp { background: var(--bg2); }
  .inp:focus { border-color: rgba(52,211,153,0.65); }
  .chips { display: flex; gap: 4px; flex-wrap: wrap; }
  .chip { height: 22px; padding: 0 8px; border-radius: 999px; border: 1px solid var(--line); background: rgba(255,255,255,0.03); color: var(--fg2); font-size: 11px; cursor: pointer; }
  .chip.on { background: rgba(52,211,153,0.18); border-color: rgba(52,211,153,0.55); color: #a7f3d0; font-weight: 600; }

  main { flex: 1; overflow-y: auto; padding: 10px; min-height: 0; }
  main::-webkit-scrollbar { width: 8px; }
  main::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.25); border-radius: 8px; }

  .group { margin-bottom: 12px; }
  .ghead { display: flex; align-items: center; gap: 6px; padding: 3px 2px 6px; font-size: 11px; color: var(--fg2); }
  .ghead b { color: var(--fg); font-size: 12px; }
  .badge { font-size: 10px; padding: 1px 6px; border-radius: 999px; font-weight: 600; }
  .badge.fabric { background: rgba(216,199,161,0.18); color: var(--fabric); }
  .badge.neoforge { background: rgba(249,115,22,0.18); color: #fdba74; }
  .badge.forge { background: rgba(96,165,250,0.18); color: #93c5fd; }
  .badge.unknown { background: rgba(148,163,184,0.18); color: var(--fg2); }
  .badge.run { background: rgba(52,211,153,0.2); color: #6ee7b7; }
  .badge.mc { background: rgba(56,189,248,0.14); color: #7dd3fc; }

  .card { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--line); background: rgba(255,255,255,0.03); margin-bottom: 6px; cursor: pointer; transition: all .14s; }
  .card:hover { background: rgba(255,255,255,0.06); border-color: var(--line2); }
  .card.running { border-color: rgba(52,211,153,0.55); background: rgba(52,211,153,0.07); }
  .cinfo { flex: 1; min-width: 0; }
  .cname { font-weight: 600; font-size: 12.5px; display: flex; align-items: center; gap: 6px; }
  .cmeta { font-size: 10.5px; color: var(--fg3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px; }
  .cacts { display: flex; gap: 4px; flex: none; }

  /* detail view */
  .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); padding-bottom: 8px; margin-bottom: 10px; }
  .kv { display: grid; grid-template-columns: 78px 1fr; gap: 5px 8px; font-size: 11.5px; padding: 10px; border-radius: 10px; border: 1px solid var(--line); background: rgba(255,255,255,0.02); margin-bottom: 10px; }
  .kv span:nth-child(odd) { color: var(--fg3); }
  .kv span:nth-child(even) { color: var(--fg); word-break: break-all; }
  .mod-row { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--line); background: rgba(255,255,255,0.02); margin-bottom: 5px; }
  .mod-row.off { opacity: .55; }
  .mod-row .mname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  pre.log { background: #0a0d12; border: 1px solid var(--line); border-radius: 9px; padding: 10px; font: 11px/1.45 ui-monospace, Consolas, monospace; color: #cbd5e1; white-space: pre-wrap; word-break: break-word; max-height: 58vh; overflow: auto; user-select: text; }

  .empty { text-align: center; padding: 34px 18px; color: var(--fg2); }
  .toast { position: fixed; bottom: 12px; left: 50%; transform: translateX(-50%); background: rgba(15,19,26,0.95); border: 1px solid var(--line2); color: var(--fg); padding: 7px 14px; border-radius: 999px; font-size: 11.5px; z-index: 50; opacity: 0; pointer-events: none; transition: opacity .18s; max-width: 90%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .toast.show { opacity: 1; }
  .toast.err { border-color: rgba(248,113,113,0.6); color: #fecaca; }

  .modal-bg { position: fixed; inset: 0; background: rgba(6,9,14,0.72); backdrop-filter: blur(5px); display: none; align-items: center; justify-content: center; padding: 14px; z-index: 40; }
  .modal-bg.open { display: flex; }
  .modal { width: min(410px, 100%); background: var(--bg1); border: 1px solid var(--line2); border-radius: 12px; overflow: hidden; box-shadow: 0 20px 50px rgba(0,0,0,0.5); }
  .mhead { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid var(--line); font-weight: 600; }
  .mbody { padding: 12px; display: flex; flex-direction: column; gap: 8px; max-height: 70vh; overflow: auto; }
  .mfoot { display: flex; justify-content: flex-end; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--line); }
  label.fld { font-size: 11px; color: var(--fg2); display: flex; flex-direction: column; gap: 4px; }
</style>
</head>
<body>
<div id="app">
  <header>
    <div class="logo">🎮</div>
    <div class="htitle">
      <h1 id="hdrTitle">MC 实例管理器</h1>
      <div class="sub" id="hdrSub">正在扫描工作区…</div>
    </div>
    <button id="createBtn" class="btn sm primary" title="新建隔离测试实例">+ 新建</button>
    <button id="ideAllBtn" class="btn sm" title="为全部实例生成 IntelliJ 运行配置">IDE配置</button>
    <button id="refreshBtn" class="btn icon" title="重新扫描">↻</button>
  </header>

  <div class="toolbar" id="listToolbar">
    <div class="row">
      <input id="wsInp" class="inp" style="flex:1" placeholder="工作区根目录（如 <workspace>）"/>
      <button id="wsGoBtn" class="btn sm">切换</button>
    </div>
    <div class="row">
      <input id="qInp" class="inp" style="flex:1" placeholder="搜索工程 / 实例 / MC 版本…"/>
      <select id="verSel" class="inp" style="width:86px"><option value="all">全部版本</option></select>
    </div>
    <div class="chips" id="loaderChips">
      <button class="chip on" data-loader="all">全部</button>
      <button class="chip" data-loader="running">运行中</button>
      <button class="chip" data-loader="fabric">Fabric</button>
      <button class="chip" data-loader="neoforge">NeoForge</button>
      <button class="chip" data-loader="forge">Forge</button>
    </div>
  </div>

  <main id="main"><div class="empty">正在加载 Minecraft 测试实例…</div></main>
  <div id="toast" class="toast"></div>

  <div id="modalBg" class="modal-bg">
    <div class="modal">
      <div class="mhead"><span id="mTitle">操作</span><button class="btn icon sm" id="mClose">✕</button></div>
      <div class="mbody" id="mBody"></div>
      <div class="mfoot"><button class="btn sm" id="mCancel">取消</button><button class="btn sm primary" id="mOk">确定</button></div>
    </div>
  </div>
</div>

<script>
(function () {
  "use strict";
  var IS_RELAY = ${isRelay ? 'true' : 'false'};
  var INITIAL_WS = ${initWsJson};
  var $ = function (id) { return document.getElementById(id); };
  var state = null;
  var launches = [];
  var workspace = new URLSearchParams(location.search).get("workspace") || INITIAL_WS || "";
  var loaderFilter = "all";
  var verFilter = "all";
  var query = "";
  var selectedId = null;
  var detailTab = "overview";
  var detailLog = null;
  var modalOkFn = null;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function sfetch(url, opt) { return (window.sidecar && window.sidecar.fetch ? window.sidecar.fetch : fetch)(url, opt); }
  function toast(msg, isErr) {
    var t = $("toast");
    t.textContent = msg;
    t.className = "toast show" + (isErr ? " err" : "");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 2800);
  }
  function fmtSize(b) {
    var n = Number(b) || 0;
    return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB";
  }
  function normUri(raw) {
    if (!raw) return "";
    var s = String(raw).trim();
    if (/^file:\\/\\//i.test(s)) {
      try {
        var u = new URL(s);
        s = decodeURIComponent(u.pathname || "");
        if (/^\\/[a-zA-Z]:/.test(s)) s = s.slice(1);
        s = s.split("/").join("\\\\");
      } catch (e) {}
    }
    return s;
  }

  function apiState(ws) {
    var q = "?workspace=" + encodeURIComponent(ws || "") + "&probeRoots=1";
    var url = IS_RELAY ? ("/relay/state" + q) : ("/dsh-mc-panel/api/state" + q);
    return sfetch(url, { headers: { "x-dsh-mc-panel": "1" }, cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (b) { if (!b || !b.ok) throw new Error((b && b.error && b.error.message) || "加载状态失败"); return b.data; });
  }
  function apiAction(payload) {
    var url = IS_RELAY ? "/relay/action" : "/dsh-mc-panel/api/action";
    var body = Object.assign({ workspace: workspace || (state && state.workspace) || "" }, payload);
    return sfetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-dsh-mc-panel": "1" },
      body: JSON.stringify(body),
      cache: "no-store"
    }).then(function (r) { return r.json(); })
      .then(function (b) { if (!b || !b.ok) throw new Error((b && b.error && b.error.message) || "操作失败"); return b.data; });
  }

  function activeLaunchOf(inst) {
    var wsLow = ((state && state.workspace) || workspace || "").toLowerCase();
    for (var i = 0; i < launches.length; i++) {
      var l = launches[i];
      if (l.status !== "starting" && l.status !== "running" && l.status !== "stopping") continue;
      if (wsLow && l.workspace && String(l.workspace).toLowerCase() !== wsLow) continue;
      if (l.instanceId === inst.instanceId) return l;
    }
    return null;
  }
  function attachToAi(label, text) {
    var sc = window.sidecar;
    if (sc && sc.ui && typeof sc.ui.addArtifactComment === "function") {
      sc.ui.addArtifactComment({ id: "mc-inst-" + Date.now(), uri: "mc-instances://" + encodeURIComponent(label), comment: text, selection: label, pageTitle: "MC 实例 · " + label });
      toast("📋 已附加到 Antigravity 对话");
      return;
    }
    try { window.parent.postMessage({ type: "mc-instances-attach", label: label, subject: text }, "*"); } catch (e) {}
    try { navigator.clipboard.writeText(text); } catch (e) {}
    toast("📋 已复制到剪贴板 / 发送到宿主聊天框");
  }

  function loadState(silent) {
    if (!silent) $("hdrSub").textContent = "正在扫描工作区…";
    return apiState(workspace).then(function (d) {
      state = d;
      launches = d.launches || [];
      if (!workspace && d.workspace) workspace = d.workspace;
      if (document.activeElement !== $("wsInp")) $("wsInp").value = d.workspace || workspace;
      var runCnt = (d.instances || []).filter(function (x) { return !!activeLaunchOf(x); }).length;
      $("hdrTitle").textContent = "MC 实例管理器" + (d.workspaceTitle ? " · " + d.workspaceTitle : "");
      $("hdrSub").textContent = (d.projects || []).length + " 工程 · " + (d.instances || []).length + " 实例" + (runCnt ? (" · " + runCnt + " 运行中") : "");
      // populate versions
      var vers = [];
      (d.instances || []).forEach(function (it) { if (it.mcVersion && vers.indexOf(it.mcVersion) < 0) vers.push(it.mcVersion); });
      vers.sort().reverse();
      var prevV = $("verSel").value;
      $("verSel").innerHTML = '<option value="all">全部版本</option>' + vers.map(function (v) { return '<option value="' + esc(v) + '">MC ' + esc(v) + '</option>'; }).join("");
      if (vers.indexOf(prevV) >= 0) $("verSel").value = prevV; else verFilter = "all";
      render();
    }).catch(function (err) {
      $("hdrSub").textContent = "加载失败";
      $("main").innerHTML = '<div class="empty"><b>无法读取 MC 实例</b><div style="margin-top:6px;color:var(--fg3)">' + esc(err.message) + '</div></div>';
    });
  }

  function render() {
    $("listToolbar").style.display = selectedId ? "none" : "";
    if (!state) return;
    if (selectedId) {
      var inst = (state.instances || []).find(function (x) { return x.instanceId === selectedId; });
      if (!inst) { selectedId = null; render(); return; }
      renderDetail(inst);
      return;
    }
    var list = (state.instances || []).filter(function (it) {
      if (loaderFilter === "running" && !activeLaunchOf(it)) return false;
      if (loaderFilter !== "all" && loaderFilter !== "running" && it.loader !== loaderFilter) return false;
      if (verFilter !== "all" && it.mcVersion !== verFilter) return false;
      if (query) {
        var hay = (it.projectRelPath + " " + it.displayName + " " + it.runConfigName + " " + it.mcVersion + " " + it.loader).toLowerCase();
        if (hay.indexOf(query) < 0) return false;
      }
      return true;
    });
    if (!list.length) {
      $("main").innerHTML = '<div class="empty"><b>' + (state.detected ? "没有匹配的实例" : "当前工作区未检测到 Minecraft 模组工程") + '</b><div style="margin-top:6px;color:var(--fg3)">在上方输入含 Gradle 模组工程的工作区路径并点击「切换」</div></div>';
      return;
    }
    var groups = {};
    list.forEach(function (it) { (groups[it.projectRelPath] = groups[it.projectRelPath] || []).push(it); });
    var html = "";
    Object.keys(groups).forEach(function (rel) {
      var items = groups[rel];
      var p = items[0];
      html += '<div class="group"><div class="ghead"><b>' + esc(rel) + '</b><span class="badge ' + esc(p.loader) + '">' + esc(p.loader) + '</span>' +
        (p.mcVersion ? '<span class="badge mc">MC ' + esc(p.mcVersion) + '</span>' : '') +
        (p.java ? '<span style="color:var(--fg3)">JDK ' + p.java + '</span>' : '') + '</div>';
      items.forEach(function (it) {
        var l = activeLaunchOf(it);
        var actBtn = l
          ? '<button class="btn sm danger" data-stop="' + esc(l.id) + '">■ 停止</button>'
          : '<button class="btn sm primary" data-launch="' + esc(it.instanceId) + '">▶ 启动</button>';
        html += '<div class="card' + (l ? " running" : "") + '" data-open="' + esc(it.instanceId) + '">' +
          '<div class="cinfo"><div class="cname">' + esc(it.displayName) + (l ? '<span class="badge run">' + esc(l.status) + ' · PID ' + l.pid + '</span>' : '') + '</div>' +
          '<div class="cmeta">' + it.enabledModCount + '/' + (it.mods || []).length + ' mods · ' + esc(it.runConfigName) + (it.supportsInstance ? ' · 多实例' : ' · 默认run/') + '</div></div>' +
          '<div class="cacts">' + actBtn + '<button class="btn sm" data-folder="' + esc(it.exists ? it.gameDir : it.projectDir) + '" title="打开目录">📁</button></div></div>';
      });
      html += '</div>';
    });
    $("main").innerHTML = html;
  }

  function renderDetail(inst) {
    var l = activeLaunchOf(inst);
    var head = '<div class="row" style="margin-bottom:10px">' +
      '<button class="btn sm" id="backBtn">← 返回</button>' +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(inst.projectRelPath + " › " + inst.displayName) + '</b>' +
      (l ? '<button class="btn sm danger" data-stop="' + esc(l.id) + '">■ 停止</button>' : '<button class="btn sm primary" data-launch="' + esc(inst.instanceId) + '">▶ 启动客户端</button>') +
      '</div>';
    var tabs = '<div class="tabs">' +
      '<button class="chip' + (detailTab === "overview" ? " on" : "") + '" data-dtab="overview">概览</button>' +
      '<button class="chip' + (detailTab === "mods" ? " on" : "") + '" data-dtab="mods">Mod (' + (inst.mods || []).length + ')</button>' +
      '<button class="chip' + (detailTab === "gamelog" ? " on" : "") + '" data-dtab="gamelog">游戏日志</button>' +
      '<button class="chip' + (detailTab === "launchlog" ? " on" : "") + '" data-dtab="launchlog">Gradle日志</button>' +
      '</div>';
    var body = "";
    if (detailTab === "overview") {
      body = '<div class="kv">' +
        '<span>工程路径</span><span>' + esc(inst.projectRelPath) + '</span>' +
        '<span>加载器</span><span>' + esc(inst.loader) + ' · MC ' + esc(inst.mcVersion || "未知") + ' · JDK ' + esc(inst.java || "?") + '</span>' +
        '<span>运行配置</span><span>' + esc(inst.runConfigName) + ' (' + esc(inst.instanceId) + ')</span>' +
        '<span>游戏目录</span><span>' + esc(inst.gameDir) + '</span>' +
        '<span>存档/崩溃</span><span>' + ((inst.extras && inst.extras.saves) || 0) + ' 存档 · ' + ((inst.extras && inst.extras.crashReports) || 0) + ' 崩溃报告</span>' +
        '</div>' +
        '<div class="row" style="flex-wrap:wrap">' +
        '<button class="btn sm" data-launch-server="' + esc(inst.instanceId) + '">▶ 启动服务端</button>' +
        '<button class="btn sm" data-folder="' + esc(inst.exists ? inst.gameDir : inst.projectDir) + '">📁 打开目录</button>' +
        '<button class="btn sm" data-ide-one="' + esc(inst.projectRelPath) + '">⚙ 生成 IDE 配置</button>' +
        (inst.name ? '<button class="btn sm danger" data-del="' + esc(inst.instanceId) + '">🗑 删除实例</button>' : '') +
        '</div>';
    } else if (detailTab === "mods") {
      body = '<div class="row" style="margin-bottom:8px"><button class="btn sm primary" id="importModBtn">+ 从工作区导入 Mod</button></div>';
      var mods = inst.mods || [];
      if (!mods.length) body += '<div class="empty">该实例 mods/ 目录为空</div>';
      else body += mods.map(function (m) {
        return '<div class="mod-row' + (m.enabled ? "" : " off") + '">' +
          '<button class="btn sm" data-mtoggle="' + esc(m.fileName) + '" data-men="' + (m.enabled ? "0" : "1") + '">' + (m.enabled ? "✔ 已启用" : "已禁用") + '</button>' +
          '<span class="mname" title="' + esc(m.fileName) + '">' + esc(m.fileName) + '</span>' +
          '<span style="color:var(--fg3);font-size:10.5px">' + fmtSize(m.sizeBytes) + '</span>' +
          '<button class="btn sm" data-monly="' + esc(m.fileName) + '" title="仅保留此 mod">仅此</button>' +
          '<button class="btn sm danger" data-mrm="' + esc(m.fileName) + '">删</button></div>';
      }).join("");
    } else {
      var kind = detailTab === "gamelog" ? "game" : "launch";
      body = '<div class="row" style="margin-bottom:8px">' +
        '<button class="btn sm" id="reloadLogBtn">↻ 刷新日志</button>' +
        '<button class="btn sm" id="attachLogBtn">📋 附加日志给 AI</button>' +
        '<span style="color:var(--fg3);font-size:10.5px;flex:1;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc((detailLog && detailLog.path) || "") + '</span></div>' +
        '<pre class="log">' + esc((detailLog && detailLog.exists) ? detailLog.text : (detailLog ? "尚未生成日志文件" : "正在读取日志…")) + '</pre>';
    }
    $("main").innerHTML = head + tabs + body;
  }

  function fetchDetailLog(inst) {
    detailLog = null;
    render();
    var kind = detailTab === "gamelog" ? "game" : "launch";
    apiAction({ op: "log", instanceId: inst.instanceId, kind: kind, tail: 200 }).then(function (r) {
      detailLog = r;
      render();
    }).catch(function (err) { toast(err.message, true); });
  }

  function openModal(title, html, okLabel, onOk) {
    $("mTitle").textContent = title;
    $("mBody").innerHTML = html;
    $("mOk").textContent = okLabel || "确定";
    modalOkFn = onOk;
    $("modalBg").classList.add("open");
  }
  function closeModal() { $("modalBg").classList.remove("open"); modalOkFn = null; }
  $("mClose").onclick = closeModal;
  $("mCancel").onclick = closeModal;
  $("modalBg").onclick = function (e) { if (e.target === $("modalBg")) closeModal(); };
  $("mOk").onclick = function () { if (modalOkFn) modalOkFn(); };

  $("createBtn").onclick = function () {
    var projs = (state && state.projects || []).filter(function (p) { return p.supportsInstance; });
    if (!projs.length) return toast("当前工作区没有支持 -Pinstance 隔离的工程", true);
    var opts = projs.map(function (p) { return '<option value="' + esc(p.relPath) + '">' + esc(p.relPath) + '</option>'; }).join("");
    openModal("新建隔离测试实例",
      '<label class="fld">所属工程<select id="cProj" class="inp">' + opts + '</select></label>' +
      '<label class="fld">实例名（如 dev2 / 测试B）<input id="cName" class="inp" placeholder="dev2"/></label>',
      "创建实例",
      function () {
        var proj = $("cProj").value, name = $("cName").value.trim();
        if (!name) return toast("请填写实例名", true);
        closeModal();
        apiAction({ op: "create", project: proj, instance: name }).then(function () {
          toast("✅ 已创建实例 " + name);
          loadState(true);
        }).catch(function (e) { toast(e.message, true); });
      });
  };

  $("ideAllBtn").onclick = function () {
    apiAction({ op: "ide" }).then(function (r) {
      toast("⚙ 已生成 " + (r.written ? r.written.length : 0) + " 个 IDE 运行配置");
    }).catch(function (e) { toast(e.message, true); });
  };
  $("refreshBtn").onclick = function () { loadState(false); };
  $("wsGoBtn").onclick = function () { workspace = $("wsInp").value.trim(); selectedId = null; loadState(false); };
  $("wsInp").addEventListener("keydown", function (e) { if (e.key === "Enter") $("wsGoBtn").click(); });
  $("qInp").addEventListener("input", function () { query = this.value.trim().toLowerCase(); render(); });
  $("verSel").addEventListener("change", function () { verFilter = this.value; render(); });
  $("loaderChips").addEventListener("click", function (e) {
    var ch = e.target.closest(".chip");
    if (!ch) return;
    loaderFilter = ch.dataset.loader;
    document.querySelectorAll("#loaderChips .chip").forEach(function (b) { b.classList.toggle("on", b === ch); });
    render();
  });

  $("main").addEventListener("click", function (e) {
    var b;
    if (e.target.closest("#backBtn")) { selectedId = null; detailLog = null; render(); return; }
    if ((b = e.target.closest("[data-dtab]"))) {
      detailTab = b.dataset.dtab;
      var inst = (state.instances || []).find(function (x) { return x.instanceId === selectedId; });
      if ((detailTab === "gamelog" || detailTab === "launchlog") && inst) fetchDetailLog(inst);
      else render();
      return;
    }
    if (e.target.closest("#reloadLogBtn")) {
      var instR = (state.instances || []).find(function (x) { return x.instanceId === selectedId; });
      if (instR) fetchDetailLog(instR);
      return;
    }
    if (e.target.closest("#attachLogBtn")) {
      var instA = (state.instances || []).find(function (x) { return x.instanceId === selectedId; });
      if (instA && detailLog && detailLog.text) attachToAi(instA.runConfigName + " log", detailLog.text.slice(-6000));
      else toast("暂无日志内容可附加", true);
      return;
    }
    if ((b = e.target.closest("[data-launch]"))) {
      e.stopPropagation();
      apiAction({ op: "launch", instanceId: b.dataset.launch, side: "client" }).then(function (r) {
        toast("🚀 已启动客户端 (PID " + r.launch.pid + ")");
        loadState(true);
      }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if ((b = e.target.closest("[data-launch-server]"))) {
      apiAction({ op: "launch", instanceId: b.dataset.launchServer, side: "server" }).then(function (r) {
        toast("🚀 已启动服务端 (PID " + r.launch.pid + ")");
        loadState(true);
      }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if ((b = e.target.closest("[data-stop]"))) {
      e.stopPropagation();
      apiAction({ op: "stop", launchId: b.dataset.stop }).then(function () {
        toast("⏹ 已发送停止信号");
        loadState(true);
      }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if ((b = e.target.closest("[data-folder]"))) {
      e.stopPropagation();
      apiAction({ op: "open", path: b.dataset.folder }).then(function () { toast("📁 已打开目录"); }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if ((b = e.target.closest("[data-ide-one]"))) {
      apiAction({ op: "ide", project: b.dataset.ideOne }).then(function (r) { toast("⚙ 已生成 " + (r.written ? r.written.length : 0) + " 个配置"); }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if ((b = e.target.closest("[data-del]"))) {
      var idDel = b.dataset.del;
      openModal("确认删除实例", '<div>将永久删除该隔离实例目录（run/&lt;name&gt;/），默认 run/ 不可删除。确定继续？</div>', "确认删除", function () {
        closeModal();
        apiAction({ op: "delete", instanceId: idDel, confirm: true }).then(function () {
          toast("🗑 实例已删除");
          selectedId = null;
          loadState(true);
        }).catch(function (err) { toast(err.message, true); });
      });
      return;
    }
    if ((b = e.target.closest("[data-mtoggle]"))) {
      var act = b.dataset.men === "1" ? "enable" : "disable";
      apiAction({ op: "mods", action: act, instanceId: selectedId, mods: [b.dataset.mtoggle] }).then(function () { loadState(true); }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if ((b = e.target.closest("[data-monly]"))) {
      apiAction({ op: "mods", action: "only", instanceId: selectedId, mods: [b.dataset.monly] }).then(function () { toast("已仅保留 " + b.dataset.monly); loadState(true); }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if ((b = e.target.closest("[data-mrm]"))) {
      apiAction({ op: "mods", action: "remove", instanceId: selectedId, mods: [b.dataset.mrm] }).then(function () { toast("已删除 " + b.dataset.mrm); loadState(true); }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if (e.target.closest("#importModBtn")) {
      apiAction({ op: "mods", action: "candidates", instanceId: selectedId }).then(function (r) {
        var cands = r.candidates || [];
        if (!cands.length) return toast("工作区里未发现可导入的候选 mod", true);
        var html = cands.map(function (c, i) {
          return '<label style="display:flex;gap:6px;align-items:center;font-size:11.5px"><input type="checkbox" data-cpath="' + esc(c.path) + '"/><span>' + esc(c.fileName) + ' <span style="color:var(--fg3)">(' + esc(c.source) + ', ' + fmtSize(c.sizeBytes) + ')</span></span></label>';
        }).join("");
        openModal("从工作区导入 Mod", html, "导入选中", function () {
          var paths = Array.from(document.querySelectorAll("#mBody input:checked")).map(function (el) { return el.dataset.cpath; });
          if (!paths.length) return toast("请至少勾选一个 mod", true);
          closeModal();
          apiAction({ op: "mods", action: "import", instanceId: selectedId, paths: paths }).then(function () { toast("✅ 导入完成"); loadState(true); }).catch(function (err) { toast(err.message, true); });
        });
      }).catch(function (err) { toast(err.message, true); });
      return;
    }
    if ((b = e.target.closest("[data-open]"))) {
      selectedId = b.dataset.open;
      detailTab = "overview";
      detailLog = null;
      render();
    }
  });

  // Poll launch status every 3s
  setInterval(function () {
    if (!state) return;
    apiAction({ op: "launches" }).then(function (r) {
      if (r && Array.isArray(r.launches)) { launches = r.launches; render(); }
    }).catch(function () {});
  }, 3000);

  // Auto-detect Antigravity workspace when running inside sidecar
  if (IS_RELAY && window.sidecar && typeof window.sidecar.getWorkspaceUris === "function") {
    window.sidecar.getWorkspaceUris().then(function (uris) {
      if (!workspace && Array.isArray(uris) && uris.length) workspace = normUri(uris[0]);
      loadState(false);
    }).catch(function () { loadState(false); });
    if (typeof window.sidecar.onWorkspaceChange === "function") {
      window.sidecar.onWorkspaceChange(function (uris) {
        if (Array.isArray(uris) && uris.length) { workspace = normUri(uris[0]); selectedId = null; loadState(false); }
      });
    }
  } else {
    loadState(false);
  }
})();
</script>
</body>
</html>`
}
