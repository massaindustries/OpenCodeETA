# opencode-eta

A thin **ETA / progress indicator in the OpenCode composer footer** for **any**
long-running task: training runs, evaluations, data downloads, batch jobs, CI
waits, anything that has a known step count.

It renders one compact line in the prompt footer:

```
ETA 51m23s  65/150
```

`ETA` is highlighted; the remaining time **ticks down every second** and the
fraction is `done/total`.

## How it works

- The TUI plugin reads a small JSON state file every second:
  `${OPENCODE_ETA_STATE:-${XDG_CACHE_HOME:-~/.cache}/opencode-eta.json}`.
- Anything (a script, a watcher, you) writes that file. The bundled `opencode-eta`
  CLI can write it for you, including a `watch` mode that tails a log and counts
  progress lines.

State format:

```json
{
  "label": "train",          // optional, shown before ETA
  "eta_s": 3082.5,           // remaining seconds (optional)
  "deadline": 1796507000,    // absolute unix seconds (preferred; ticks locally)
  "cur": 65,                 // steps done
  "total": 150,              // steps total
  "updated": 1796503466,     // unix seconds when written
  "done": false              // hide the line when true
}
```

If `deadline` is present the plugin counts down from it locally; otherwise it
uses `updated + eta_s`.

## Install

### Option A — global discovery (no npm)

OpenCode discovers plugins under the global config dir:

```sh
git clone https://github.com/massaindustries/OpenCodeETA \
  ~/.config/opencode/plugins/opencode-eta
```

Then `/reload` in the TUI (or restart OpenCode).

### Option B — `cli.json`

```json
{
  "plugins": ["/absolute/path/to/OpenCodeETA"]
}
```

(`~/.config/opencode/cli.json`; config reloads live.)

### Option C — npm (package name)

```json
{
  "plugins": ["opencode-eta"]
}
```

## CLI

```sh
# a fixed remaining time and step counter
opencode-eta set --label train --eta 51m --cur 65 --total 150

# or an absolute deadline (ISO 8601)
opencode-eta set --label eval --deadline 2026-12-05T18:30 --total 200

# watch a log: count lines matching a regex, estimate ETA from the rate
opencode-eta watch --label train --log run.log --pattern '^step ' --total 250 --poll 5

# clear / hide
opencode-eta done
```

`--eta` accepts `90`, `90s`, `51m`, `1h30m`.

## Examples

**Training loop** — print `step N` each step and watch it:

```sh
python train.py 2>&1 | tee run.log &
opencode-eta watch --label train --log run.log --pattern '^step ' --total 250
```

**From your own script** (no watcher), compute the deadline yourself:

```python
import json, time, os
state = os.path.expanduser("~/.cache/opencode-eta.json")
json.dump({"label": "job", "deadline": time.time() + 3600, "cur": 0, "total": 100,
           "updated": int(time.time()), "done": False}, open(state, "w"))
```

## Notes / limitations

- OpenCode's TUI exposes `prompt.footer` (a horizontal footer row) and
  `session.composer.top` (above the composer). There is **no** documented
  `session.composer.bottom` slot, so this plugin appends to the footer row.
  A dedicated composer-bottom slot is requested upstream (see the issue on
  `anomalyco/opencode`).
- The line hides automatically when `done` is true, when the state file is
  missing, or when it has not been updated for one hour.

## License

MIT
