import { createSignal, onCleanup, Show } from "solid-js"
import { Command, MenuItem, Panel, Plugin, Slot, Style, type PanelTab } from "@opencode/plugin/gui"
import { McInstancesRpc, type McInstancesStatus } from "./rpc.js"

const GRASS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">
  <rect x="7.5" y="13.5" width="21" height="15" fill="#8f6a4a"/>
  <rect x="7.5" y="7.5" width="21" height="6" fill="#5f9e4f"/>
  <path d="M15 18 L22 21.5 L15 25 Z" fill="#dd8f3c" stroke="#4a3524" stroke-width="1.6" stroke-linejoin="round"/>
</svg>`

const CSS = `
.mci-pill{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border-radius:999px;border:1px solid rgba(52,211,153,0.35);background:rgba(52,211,153,0.1);color:inherit;font-size:11.5px;font-weight:500;cursor:pointer;white-space:nowrap}
.mci-pill:hover{background:rgba(52,211,153,0.2)}
.mci-frame{flex:1;width:100%;height:100%;min-height:0;border:none;background:#0f131a}
.mci-pane{display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden}
`

export default Plugin.define({
  icons: { grass: GRASS_SVG },
  i18n: {
    en: { title: "MC Instances", "panel.title": "MC Instances", "cmd.toggle": "Toggle MC Instances Sidebar" },
    zh: { title: "MC 实例", "panel.title": "MC 实例管理器", "cmd.toggle": "打开/关闭 MC 实例管理器侧边栏" },
  },
  setup(ctx) {
    ctx.add(Style, CSS)
    const [status, setStatus] = createSignal<McInstancesStatus>({
      online: false,
      embedUrl: "http://127.0.0.1:3412/embed",
      runningCount: 0,
    })
    const [hasMc, setHasMc] = createSignal<boolean>(true)
    const [nonce, setNonce] = createSignal(Date.now())

    const ensure = async () => {
      try {
        const res = (await ctx.client.rpc(McInstancesRpc).ensureServer({})) as McInstancesStatus
        if (res) setStatus(res)
      } catch {
        // ignore transient rpc error
      }
    }

    const checkSessionWs = async () => {
      const dir = (ctx.sessions.current() as { directory?: string } | undefined)?.directory
      if (!dir) return
      try {
        const res = (await ctx.client.rpc(McInstancesRpc).probeWorkspace({ workspace: dir })) as {
          hasProjects: boolean
          projectCount: number
        }
        setHasMc(!!res?.hasProjects)
      } catch {
        setHasMc(true)
      }
    }

    void checkSessionWs()
    const timer = setInterval(() => void checkSessionWs(), 12000)
    onCleanup(() => clearInterval(timer))

    const onMessage = (ev: MessageEvent) => {
      const data = ev.data
      if (!data || typeof data !== "object" || data.type !== "mc-instances-attach") return
      const composer = ctx.screen.current()?.composer
      if (!composer || typeof data.subject !== "string") return
      composer.attach({
        type: "note",
        origin: ctx.id,
        commentID: crypto.randomUUID(),
        label: String(data.label || "MC Instance Log"),
        icon: ctx.icons.grass,
        subject: data.subject,
        comment: "",
      })
      composer.focus()
      ctx.toast.show({ variant: "success", title: "已将 MC 实例日志附加到输入框" })
    }
    window.addEventListener("message", onMessage)
    onCleanup(() => window.removeEventListener("message", onMessage))

    ctx.add(Slot, {
      at: "session.header",
      order: 7,
      render: (input) => (
        <Show when={hasMc()}>
          <ctx.ui.Tooltip value="在右侧栏打开/关闭 MC 实例管理器 (/mc-instances)">
            <button
              type="button"
              class="mci-pill"
              onClick={() => {
                void ensure()
                ctx.layout.toggle(`${ctx.id}:panel`, input.session)
              }}
            >
              <span>🎮 MC 实例</span>
            </button>
          </ctx.ui.Tooltip>
        </Show>
      ),
    })

    const panelTab: PanelTab = {
      id: "panel",
      get title() {
        return ctx.t("panel.title")
      },
      closable: "compact",
      fallback: true,
    }

    ctx.add(MenuItem, (): MenuItem => {
      const session = ctx.sessions.current()
      return {
        menu: "session.panel",
        id: "open-mc-panel",
        title: ctx.t("panel.title"),
        icon: ctx.icons.grass,
        keybind: `${ctx.id}.toggle`,
        description: status().runningCount > 0 ? `${status().runningCount} 个实例运行中` : "PCL2 风格 MC 模组实例管理",
        opened: !!session && ctx.layout.state(`${ctx.id}:panel`, session) !== "closed",
        run: () => {
          void ensure()
          const s = ctx.sessions.current()
          if (s) ctx.layout.open(`${ctx.id}:panel`, s, { tab: "select" })
        },
      }
    })

    ctx.add(Panel, {
      id: "panel",
      region: "side",
      width: 440,
      wide: true,
      list: (input) => (input.open.includes("panel") ? [panelTab] : []),
      render: (props) => {
        void ensure()
        const dir = (props.session as { directory?: string } | undefined)?.directory
        const src = dir
          ? `${status().embedUrl}?t=${nonce()}&workspace=${encodeURIComponent(dir)}`
          : `${status().embedUrl}?t=${nonce()}`
        return (
          <div class="mci-pane">
            <iframe class="mci-frame" src={src} allow="clipboard-read; clipboard-write" />
          </div>
        )
      },
    })

    ctx.add(
      Command,
      (): Command => ({
        id: "toggle",
        title: ctx.t("cmd.toggle"),
        description: "打开或关闭右侧栏 MC 实例管理器面板",
        keywords: "mc minecraft instances launcher mod 实例 启动器",
        group: ctx.t("title"),
        section: "session",
        bind: "mod+shift+m",
        slash: { name: "mc-instances" },
        featured: true,
        enabled: !!ctx.sessions.current(),
        run: () => {
          void ensure()
          const s = ctx.sessions.current()
          if (s) ctx.layout.toggle(`${ctx.id}:panel`, s)
        },
      }),
    )
  },
})
