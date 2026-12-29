# Paired Sun vs Skia performance benchmark (lab-only)

This directory holds the deterministic, same-host paired benchmark that
turns internal Sun CPU timings into paired evidence against Skia. It is
**lab-only**: nothing here enters the Sun production closure, `moon.work`
is unchanged, and Skia is linked only by the C++ reference adapter under
`lab/skia-adapter/` against a locally provided prebuilt package. The
registry dependency remains `wzzc-dev/moui@0.11.3`.

## Protocol

- Nine fixed 512x512 scenes at scale 1.0, identical to
  `tests/cpu_bench/scenes.mbt` (geometry, colors, fonts, image source).
  Scene batches and checksums are never edited to improve a result.
- Interleaved rounds: Sun, Skia, Skia, Sun, ... on the same host, so
  host drift affects both sides symmetrically. Raw `frameMs` samples are
  pooled across rounds; median and p95 (nearest rank) are recomputed
  from the pooled raw samples.
- `frameMs` is render-to-presentable-frame time only. `presentMs` is a
  separate submit-to-present interval, reported in `gate.present` and
  never folded into `frameMs`. Neither side of this CPU lab has a
  window, so `presentMs` is `null` on both sides; that absence is
  explicit evidence, not a zero.
- Gate (ADR 0084): Sun `frameMs` p95 <= 1.1x Skia `frameMs` p95 per
  scene on like hosts/scenarios. A single round is evidence, not a
  superiority claim.

## Run

```sh
# With a local Skia prebuilt (see lab/skia-adapter/README.md):
SKIA_PACKAGE=/path/to/linux-Release-x64-static/package \
  node benchmarks/paired/lab/run-paired.mjs \
    --out benchmarks/paired/evidence/<date>-paired.json \
    --md-out benchmarks/paired/evidence/<date>-paired.md \
    --host-cpu "exact CPU model" --power-mode "observed power mode" \
    --rounds 1 --samples 7 --warmup 1 --iterations 1
node benchmarks/paired/lab/validate-paired.mjs benchmarks/paired/evidence/<date>-paired.json
```

Without a Skia package the runner still runs Sun and writes
`status: "skip"` with stage diagnostics and `gate.status: "unmeasured"`.
It never invents a Skia timing. `--sun-report` / `--skia-report` reuse
existing reports for single-round pairing.

## Files

| Path | Purpose |
|---|---|
| `lab/run-paired.mjs` | Interleaved runner, pooling, gate evaluation, Markdown rendering. |
| `lab/paired-stats.mjs` | Median / p95 nearest-rank, summary recomputation, gate and present-evidence helpers. |
| `lab/paired-schema.json` | JSON Schema for the paired report. |
| `lab/validate-paired.mjs` | Fail-closed validator (scene set, recomputed statistics, gate, skip rules). |
| `lab/skia-adapter/` | C++ Skia reference adapter + build script (lab-only, no `moon` manifest). |
| `lab/competitors/` | Feasibility registry and template mappings for Rune, MyGo, GPUI, NSGo. |
| `evidence/` | Checked-in observed reports on this host. |

## Observed evidence

- `evidence/2026-12-27-paired.json` (SHA-256 in
  `evidence/2026-12-27-sha256.txt`): run 1, measured on Linux x86_64
  (Intel Xeon Gold 5218 @ 2.30 GHz, power mode `balanced`), Sun commit
  `239973f` vs Skia `dev-6d73578a36`. **Gate: fail** — Sun p95 exceeds
  1.1x Skia p95 on 7 of 9 scenes (`rect` 2.17x, `rounded` 3.35x,
  `gradient` 1.56x, `text` 3.47x, `clip` 4.76x, `transform` 7.51x,
  `layer` 7.89x); `shadow` (0.73x) and `image` (1.08x) pass. This is a
  real, reproducible failure of the ADR 0084 CPU gate on this host, not
  a pass and not a superiority claim in either direction. `presentMs`
  was unmeasured on both sides.
- `evidence/2026-12-27-paired-run2.json` plus
  `evidence/2026-12-27-repeat.md`: run 2, an independent second
  measurement with the same host/protocol/Skia identity (Sun commit
  advanced only by the harness/docs commit; no renderer or bench code
  changed). **Gate: fail again** — same 7 scenes fail (`rect` 2.06x,
  `rounded` 3.81x, `gradient` 1.81x, `text` 3.43x, `clip` 4.56x,
  `transform` 5.32x, `layer` 5.13x), same 2 pass (`shadow` 0.74x,
  `image` 1.00x). All 18 side-scene frame checksums are identical
  across runs, so double-run stability holds for the failure outcome;
  the gate is still not met and `presentMs` is still unmeasured.
- `evidence/2026-12-28-paired.json` and
  `evidence/2026-12-28-paired-run2.json` plus
  `evidence/2026-12-28-repeat.md` (SHA-256 in
  `evidence/2026-12-28-sha256.txt`): merged-tip re-measurement on
  2026-12-28 at exact `origin/main` head
  `840b906359a40639a23eaf4d69ed105078522139` (PR #47 merged,
  including merged #42/#44/#47), same host/protocol and pinned Skia
  `dev-6d73578a36`. **Gate: fail in both independent runs** (7 of 9
  scenes each). Run 1: `rect` 2.38x, `rounded` 3.14x, `gradient`
  1.62x, `shadow` 0.61x, `text` 2.34x, `image` 0.59x, `clip` 1.95x,
  `transform` 4.23x, `layer` 2.12x. Run 2: `rect` 1.66x, `rounded`
  2.40x, `gradient` 0.92x, `shadow` 0.64x, `text` 3.96x, `image`
  1.43x, `clip` 2.18x, `transform` 4.41x, `layer` 2.14x. All 18
  side-scene frame checksums are identical across runs and to
  2026-12-27, so the failure outcome repeats; the `gradient`/`image`
  passing split is host-noise-sensitive and no per-scene pass is
  stable evidence. The #44/#47 optimizations do not close the gate on
  this host. `presentMs` is null (unmeasured) on both sides.

- `evidence/2026-12-30-paired.json` and
  `evidence/2026-12-30-paired-run2.json` plus
  `evidence/2026-12-30-repeat.md` (SHA-256 in
  `evidence/2026-12-30-sha256.txt`): fresh re-measurement on
  2026-12-30 at exact `origin/main` head
  `20741d066a42959c8d1abce3e1dc08d382e62229` (PR #87 merged), same
  host/protocol and pinned Skia `dev-6d73578a36` (adapter binary
  SHA-256 `86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
  identical to the 2026-12-28 build). **Gate: fail in both
  independent runs**, on the same 4 of 9 scenes. Run 1: `rect` 0.73x
  (pass), `rounded` 2.43x, `gradient` 1.58x, `shadow` 0.29x (pass),
  `text` 0.96x (pass), `image` 1.01x (pass), `clip` 0.95x (pass),
  `transform` 2.97x, `layer` 1.47x. Run 2: `rect` 0.86x (pass),
  `rounded` 3.15x, `gradient` 1.56x, `shadow` 0.30x (pass),
  `text` 0.93x (pass), `image` 1.08x (pass), `clip` 1.09x (pass),
  `transform` 3.04x, `layer` 1.51x. All 18 side-scene frame
  checksums are identical across runs and to 2026-12-27/2026-12-28;
  the failing set (`rounded`, `gradient`, `transform`, `layer`)
  repeats, so the gate is still not met and `presentMs` is null
  (unmeasured) on both sides. The narrower failing set than
  2026-12-28 (7 of 9) is consistent with merged optimizations but is
  not a pass and not a superiority claim.

## Competitors

Competitor evidence now exists, merged, in separate bounded workload
classes; it is not pooled with the Sun-vs-Skia paired protocol above
and supports no paired ratio or superiority claim where the workload
classes do not match. `lab/competitors/competitor-adapters.json`
remains the feasibility registry of exact repo/release/commit,
language, and workload mapping; the evidence below supersedes its
"not yet run" status for the named paths:

- **MyGo** — `benchmarks/competitors/mygo/`: paired prebuilt
  display-list raster comparison (`evidence/paired/comparison.json`,
  AB/BA, 8 of 9 scenes, `layer` unavailable), plus a separate
  full-pipeline headless `ui.Render` measurement
  (`evidence/run1.json`, `run2.json`). MyGo `v1.0.0-beta.14`
  (`de401c2`), Go 1.27.5, Sun head `6a6aba7`. Full-pipeline numbers
  are a different workload class and are `not-comparable`.
- **NSGo** — `benchmarks/competitors/nsgo/`: paired raster-playback
  evidence (`paired-evidence/summary.json`, two interleaved rounds,
  8 matched scenes; `shadow` is cards-only and not paired), NSGo
  `v0.7.1-nightly.20261227` (`06aaa17`), Sun `f945f84`, observed
  2026-12-28 under shared-host load ~7.5-9.8.
- **CPUI** — `tools/cpui-probe/`: paired evidence on matched
  `rect`/`rounded`/`clip` only (`evidence/paired/evidence.json`,
  3 rounds), CPUI `v0.4.3` (`1ae45c6`), observed 2026-12-28.
- **Rune** — `benchmarks/competitors/rune/`: paired
  cold/full-repaint evidence on 7 jointly supported scenes
  (`paired-evidence.json`, gate not passed overall), Rune
  `285d8f1`, Sun `935ef97`, observed 2026-12-28.
- **GPUI** — `benchmarks/competitors/gpui/`: headless capture
  (`evidence.json`) and GPUI-only scene timing
  (`timing-evidence.json`, no Sun backend, no paired gate),
  pinned commit `dae5f99`, observed 2026-12-28 on llvmpipe
  software Vulkan, not a native CPU raster path.

The existing `tools/competitive-bench` harness remains the generic
pairing entry point for adapter reports of this same shape.
