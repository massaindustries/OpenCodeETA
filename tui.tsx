import { Plugin, usePlugin } from "@opencode/plugin/tui"
import { Show, createSignal, onCleanup, onMount } from "solid-js"
import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const STATE =
  process.env.OPENCODE_ETA_STATE ||
  join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "opencode-eta.json")

type Eta = {
  label?: string
  eta_s?: number
  deadline?: number
  cur?: number
  total?: number
  updated?: number
  done?: boolean
}

function fmt(sec?: number): string {
  if (sec === undefined || !isFinite(sec) || sec < 0) return "--"
  const s = Math.round(sec)
  if (s >= 3600) return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`
}

function EtaBar() {
  const ctx = usePlugin()
  const [st, setSt] = createSignal<Eta | null>(null)
  const [now, setNow] = createSignal(Date.now() / 1000)

  onMount(() => {
    const read = () => {
      try {
        setSt(JSON.parse(readFileSync(STATE, "utf8")))
      } catch {
        setSt(null)
      }
    }
    read()
    const readTimer = setInterval(read, 2000) // re-read the file every 2s
    const nowTimer = setInterval(() => setNow(Date.now() / 1000), 1000) // tick every 1s
    onCleanup(() => {
      clearInterval(readTimer)
      clearInterval(nowTimer)
    })
  })

  // Recomputes every second from the tracked `now` signal, so the remaining time
  // ticks even though the state file only changes on the watcher's poll.
  const remaining = () => {
    const s = st()
    if (!s) return undefined
    if (typeof s.deadline === "number") return Math.max(0, s.deadline - now())
    if (typeof s.eta_s === "number" && typeof s.updated === "number") {
      return Math.max(0, s.updated + s.eta_s - now())
    }
    return s.eta_s
  }

  const show = () => {
    const s = st()
    return !!s && !s.done && typeof s.updated === "number" && Date.now() / 1000 - s.updated < 3600
  }

  return (
    <Show when={show()}>
      <box flexDirection="row">
        <Show when={st()?.label}>
          <text fg={ctx.theme.text.base}>{`${st()!.label}  `}</text>
        </Show>
        <text fg="#ff9d00">ETA </text>
        <text fg={ctx.theme.text.base}>
          {`${fmt(remaining())}  ${st()!.cur ?? 0}/${st()!.total ?? 0}`}
        </text>
      </box>
    </Show>
  )
}

export default Plugin.define({
  id: "opencode.eta.tui",
  setup(context) {
    context.ui.slot({
      append: "prompt.footer",
      render: () => <EtaBar />,
    })
  },
})
