#!/usr/bin/env node
/**
 * opencode-eta — write the ETA state consumed by the OpenCode ETA TUI plugin.
 *
 *   opencode-eta set --eta 51m --cur 65 --total 150 [--label "train"]
 *   opencode-eta set --deadline 2026-12-05T18:30 [--total 150]
 *   opencode-eta watch --log train.log --pattern 'step \\d+' --total 250 [--poll 5]
 *   opencode-eta done
 *
 * State file: ${OPENCODE_ETA_STATE:-${XDG_CACHE_HOME:-~/.cache}/opencode-eta.json}
 */
import { mkdirSync, writeFileSync, renameSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join, dirname } from "node:path"

const STATE =
  process.env.OPENCODE_ETA_STATE ||
  join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "opencode-eta.json")

function writeState(obj) {
  mkdirSync(dirname(STATE), { recursive: true })
  const tmp = STATE + ".tmp"
  writeFileSync(tmp, JSON.stringify(obj))
  renameSync(tmp, STATE)
}

function parseDuration(input) {
  if (input === undefined || input === null) return undefined
  const s = String(input).trim()
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s)
  const re = /(\d+(?:\.\d+)?)\s*([hms])/gi
  let total = 0
  let found = false
  let m
  while ((m = re.exec(s))) {
    found = true
    const v = parseFloat(m[1])
    const unit = m[2].toLowerCase()
    total += v * (unit === "h" ? 3600 : unit === "m" ? 60 : 1)
  }
  return found ? total : undefined
}

function flags(args) {
  const out = {}
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (!a.startsWith("--")) continue
    const key = a.slice(2)
    const next = args[i + 1]
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next
      i++
    } else {
      out[key] = true
    }
  }
  return out
}

const [cmd, ...rest] = process.argv.slice(2)
const now = Date.now() / 1000

if (cmd === "set") {
  const o = flags(rest)
  let eta_s = parseDuration(o.eta)
  let deadline = o.deadline !== undefined ? Date.parse(String(o.deadline)) / 1000 : undefined
  if (deadline !== undefined && Number.isNaN(deadline)) {
    console.error("invalid --deadline (use ISO 8601)")
    process.exit(2)
  }
  if (deadline === undefined && eta_s !== undefined) deadline = now + eta_s
  if (eta_s === undefined && deadline !== undefined) eta_s = Math.max(0, deadline - now)
  writeState({
    label: o.label,
    eta_s,
    deadline,
    cur: o.cur !== undefined ? Number(o.cur) : undefined,
    total: o.total !== undefined ? Number(o.total) : undefined,
    updated: Math.round(now),
    done: false,
  })
  console.log(`wrote ${STATE}`)
} else if (cmd === "done") {
  const o = flags(rest)
  writeState({ done: true, updated: Math.round(now), cur: o.cur, total: o.total })
  console.log(`done ${STATE}`)
} else if (cmd === "watch") {
  const o = flags(rest)
  if (!o.log || !o.pattern || !o.total) {
    console.error("watch needs --log FILE --pattern REGEX --total N")
    process.exit(2)
  }
  const total = Number(o.total)
  const pollMs = Math.max(1, Number(o.poll || 5)) * 1000
  const label = o.label
  let hist = []
  for (;;) {
    let text = ""
    try {
      text = readFileSync(String(o.log), "utf8")
    } catch {
      text = ""
    }
    const count = (text.match(new RegExp(String(o.pattern), "g")) || []).length
    const t = Date.now() / 1000
    hist.push([t, count])
    hist = hist.slice(-20)
    let eta_s
    if (hist.length >= 2) {
      const [t0, c0] = hist[0]
      const [t1, c1] = hist[hist.length - 1]
      const dt = t1 - t0
      const rate = dt > 0 ? (c1 - c0) / dt : 0
      if (rate > 1e-9 && count < total) eta_s = (total - count) / rate
    }
    const done = count >= total
    writeState({
      label,
      eta_s,
      deadline: eta_s !== undefined ? t + eta_s : undefined,
      cur: count,
      total,
      updated: Math.round(t),
      done,
    })
    if (done) break
    await new Promise((r) => setTimeout(r, pollMs))
  }
  console.log(`done ${STATE}`)
} else {
  console.log(`opencode-eta <set|done|watch>

  set   --eta <51m|3600> | --deadline <ISO>  [--cur N] [--total N] [--label TEXT]
  watch --log FILE --pattern REGEX --total N [--poll SEC] [--label TEXT]
  done
`)
}
