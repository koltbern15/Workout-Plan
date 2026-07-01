# Rebuild Protocol

A personal, single-user strength-training **PWA** for rebuilding lean mass while training *around* a conservatively-managed left rotator-cuff injury. It isn't a generic workout logger: it runs one specific program, drives progressive overload intelligently, and **protects the shoulder** by tracking pain per movement and surfacing regressions/swaps instead of pushing through.

> **Training tool, not medical advice — defer to your PT/provider on the shoulder.**

---

## What this build is

The original brief pinned a Next.js + Supabase stack. Per the owner's decision, this is instead a **dependency-free, no-build, offline-native HTML PWA** — *"just HTML, no API keys."* Everything runs client-side:

- **No backend, no accounts, no secrets.** Nothing to configure, nothing to leak.
- **Source of truth is your device** (IndexedDB). It works fully offline and installs to your home screen.
- **No fabricated data.** The only seed is the program definition itself (`js/program.js`). Charts and history render from genuinely logged rows, or show explicit empty states.

Back up or move your data any time with **Tools → Export** (CSV, or Obsidian-flavoured markdown).

## Features

- **Program** — the exact 3-day full-body program (Days A/B/C) with semantic shoulder-safety flags (`SAFE` · `CONTROLLED` · `CUFF` · `PAIN_FREE_ONLY`), cues, warm-up & cuff-prep checklist, and the two shoulder-rule callouts.
- **Session logging** — per-set reps/weight/RPE, per-set complete, rest timer, session duration.
- **Progression engine** — per-exercise suggestions ("add 5 lb, reset to 10 reps" / "pain logged — try Floor Press"), a start-light window for weeks 1–2, and deload triggers. Unit-tested.
- **Pain-aware auto-regression** — log 0–10 + sharp flag per movement; pain ≥ 3 or sharp surfaces the mapped substitution, logs the swap, and the engine refuses to push load on that movement.
- **Fuel** — bodyweight, protein, calories, sleep, energy. Weekly trend vs the +0.25–0.5 lb/wk target with auto-feedback, a "flat 2 weeks → add food" prompt, and a quiet bloodwork reminder when low energy repeats and weight is stuck.
- **Charts** — strength trend per lift (working weight + estimated 1RM), weekly volume, bodyweight trend, protein adherence, training streak. All from real logs, all with empty states.
- **Tools** — plate calculator, 1RM estimator (Epley/Brzycki), CSV export, Obsidian markdown export (frontmatter + tables), settings (units, increments, progression mode, phase start).

## Run it

No install, no build. Serve the folder over HTTP (a service worker + ES modules can't run from `file://`):

```bash
npm start          # → http://localhost:5173  (zero-dependency Node static server)
# or any static server, e.g.:
python3 -m http.server 5173
```

Open the URL on your phone (same network) and **Add to Home Screen** to install. After the first load it works offline.

### Requirements
- Any modern browser. To *serve* locally with `npm start` you need **Node ≥ 20** (no npm dependencies are installed).

## Tests

The progression engine and weekly-trend logic are unit-tested with Node's built-in runner — no dependencies:

```bash
npm test           # node --test tests/engine.test.mjs
```

## Project layout

```
index.html               app shell
manifest.webmanifest     PWA manifest
sw.js                    service worker (offline shell cache)
server.mjs               zero-dependency static server for `npm start`
css/styles.css           design system (exact tokens from the brief)
icons/                   app icons (SVG, incl. maskable)
js/
  program.js             authoritative program seed (exercises, flags, cues, substitutions, fuel targets)
  data.js                IndexedDB store + typed reads (source of truth)
  engine.js              progression engine, weekly-trend, estimators, plate calc (pure, tested)
  app.js                 UI, router, all screens
  charts.js              hand-rolled SVG charts + empty states
  exporters.js           CSV + Obsidian-markdown export of real data
tests/engine.test.mjs    unit tests
```

## Data & privacy

All data lives on the device in IndexedDB. There is no server, no telemetry, and no network dependency after first load. Use **Tools → Export** to back up; **Tools → Settings → Erase all data** clears it.

## Design

Field-manual / instrument-panel aesthetic. Colour is **semantic** (shoulder-safety status, not decoration): amber = effort/controlled, teal = safe, blue = cuff/prehab, red = pain-free-only/caution. Numbers are set in JetBrains Mono — the mono-for-data treatment is the signature. Responsive from 360px, keyboard-focusable, honours `prefers-reduced-motion`.

## Notes / deviations from the original brief

- **Stack swapped by request:** Supabase/Next.js → static HTML PWA with IndexedDB as the store. All Supabase-specific rules (system-of-record, migrations, service keys) are therefore N/A; the schema they described is realised as IndexedDB object stores + the seed constants in `program.js`.
- **Charts** are hand-drawn SVG rather than Recharts, and **tests** use Node's built-in runner rather than Vitest — both to keep the app genuinely build-free and dependency-free.
- The program spec (exercises, prescriptions, flags, cues, substitutions) is reproduced **verbatim** and unchanged.
