# Sun CPU raster benchmark

`tests/cpu_bench` is a deterministic native benchmark for the public Sun CPU
raster stack. It builds representative `moui` draw-command batches and renders
them through `SunRasterRenderer`; it does not time a private micro-kernel. The
benchmark stays inside the workspace `tests` member, consumes the registry MoUI
package, and never links Skia or a vendored MoUI checkout.

## Run it

From the workspace root:

```sh
moon run tests/cpu_bench --target native -- \
  --json-out artifacts/cpu-bench/report.json \
  --md-out artifacts/cpu-bench/report.md
```

Useful options:

```text
--warmup <n>             untimed iterations before sampling (default 1)
--samples <n>            measured samples per scene (default 7, minimum 5)
--iterations <n>         render iterations inside each sample (default 1)
--json-out <path>        machine-readable report
--md-out <path>          compact Markdown table
--compare-baseline <p>   structural and checksum comparison
--smoke                  CI mode: 1 warmup, 5 samples, 1 iteration
```

Compare a run with the checked-in baseline:

```sh
moon run tests/cpu_bench --target native -- \
  --json-out artifacts/cpu-bench/report.json \
  --md-out artifacts/cpu-bench/report.md \
  --compare-baseline tests/cpu_bench/baseline.json
```

The comparison prints `current / baseline` ratios per scene. It exits non-zero
only for unreadable or malformed baseline data, missing scenes, NaN statistics,
unsupported renderer commands, or a changed frame checksum. Wall-clock ratios
are evidence, not a merge gate.

For the bounded CI smoke:

```sh
moon run tests/cpu_bench --target native -- \
  --smoke \
  --json-out artifacts/cpu-bench/smoke.json \
  --md-out artifacts/cpu-bench/smoke.md
node tests/cpu_bench/validate_report.mjs \
  artifacts/cpu-bench/smoke.json \
  artifacts/cpu-bench/smoke.md \
  --smoke
```

`validate_report.mjs` checks the schema, fixed 512x512 scene size, complete
scene set, finite statistics, sample counts, checksums, and Markdown rows. It
does not compare absolute timings.

## Paired Sun vs Skia evidence

This document's timings are internal-only. Paired evidence against Skia is
produced lab-only by [`benchmarks/paired/`](../benchmarks/paired/README.md):
an interleaved same-host runner (`lab/run-paired.mjs`) pools raw `frameMs`
samples from `tests/cpu_bench` and a C++ Skia raster adapter built against
a local `wzzc-dev/skia` prebuilt, then evaluates the ADR 0084 gate (Sun
`frameMs` p95 <= 1.1x Skia p95 per scene). `presentMs` is reported
separately and never folded into `frameMs`.

Observed 2026-12-27 on Linux x86_64 (Intel Xeon Gold 5218 @ 2.30 GHz,
power mode `balanced`), Sun commit `239973f` vs Skia `dev-6d73578a36`
(`6d73578a36506d10bc044e920cc71037982e481d`), 1 round, 7 samples, warmup
1, iterations 1 — see
[`benchmarks/paired/evidence/2026-12-27-paired.json`](../benchmarks/paired/evidence/2026-12-27-paired.json):

| scene | Sun p95 ms | Skia p95 ms | ratio | gate |
| --- | ---: | ---: | ---: | --- |
| `rect` | 2.005 | 0.925 | 2.17x | fail |
| `rounded` | 6.892 | 2.059 | 3.35x | fail |
| `gradient` | 9.346 | 5.998 | 1.56x | fail |
| `shadow` | 22.543 | 30.983 | 0.73x | pass |
| `text` | 3.674 | 1.057 | 3.47x | fail |
| `image` | 6.517 | 6.031 | 1.08x | pass |
| `clip` | 6.936 | 1.457 | 4.76x | fail |
| `transform` | 11.483 | 1.529 | 7.51x | fail |
| `layer` | 49.938 | 6.334 | 7.89x | fail |

**The ADR 0084 CPU gate fails on this host.** `presentMs` was unmeasured
on both sides (no window/swapchain in this CPU lab). Merged competitor
evidence now exists in separate, bounded workload classes (MyGo, NSGo,
CPUI, and Rune paired raster/cold-full-repaint measurements, plus
GPUI headless capture/timing only); those classes do not match this
Sun-vs-Skia renderer-frame-work protocol, so no paired ratio or
superiority claim against any competitor follows from them. See
`benchmarks/paired/lab/competitors/competitor-adapters.json` and the
competitor sections below. This paired failure is evidence, not a merge
gate and not a superiority claim in either direction.

**Double-run repeat:** a second independent measurement with the same
host, protocol, and Skia identity (Sun commit advanced only by the
harness/docs commit; no `tests/cpu_bench`, `moui_sun`, or
`moui_sun_renderer` code changed) also **fails** the gate on the same
7 scenes — see
[`benchmarks/paired/evidence/2026-12-27-paired-run2.json`](../benchmarks/paired/evidence/2026-12-27-paired-run2.json)
and the repeat record
[`benchmarks/paired/evidence/2026-12-27-repeat.md`](../benchmarks/paired/evidence/2026-12-27-repeat.md).
All 18 side-scene frame checksums are identical across runs, so the
failure outcome is stable; the gate is still not met.

**Merged-tip re-measurement (2026-12-28, `840b906`):** after PRs
#42/#44/#47 merged, two independent runs with the same host, protocol,
and pinned Skia adapter (`dev-6d73578a36`) were measured on the exact
`origin/main` head `840b906359a40639a23eaf4d69ed105078522139` —
see
[`benchmarks/paired/evidence/2026-12-28-paired.json`](../benchmarks/paired/evidence/2026-12-28-paired.json),
[`benchmarks/paired/evidence/2026-12-28-paired-run2.json`](../benchmarks/paired/evidence/2026-12-28-paired-run2.json),
and the repeat record
[`benchmarks/paired/evidence/2026-12-28-repeat.md`](../benchmarks/paired/evidence/2026-12-28-repeat.md).
Both runs are `measured` and both **fail** the ADR 0084 gate on 7 of
9 scenes, with all 18 side-scene frame checksums identical across
runs and to 2026-12-27. Run 1: `rect` 2.38x, `rounded` 3.14x,
`gradient` 1.62x, `shadow` 0.61x (pass), `text` 2.34x, `image` 0.59x
(pass), `clip` 1.95x, `transform` 4.23x, `layer` 2.12x. Run 2:
`rect` 1.66x, `rounded` 2.40x, `gradient` 0.92x (pass), `shadow`
0.64x (pass), `text` 3.96x, `image` 1.43x, `clip` 2.18x,
`transform` 4.41x, `layer` 2.14x. The passing split is
host-noise-sensitive on `gradient` and `image`; only the `fail`
outcome (and `shadow` passing) repeats. The merged-tip optimizations
therefore do not close the gate on this host, and `presentMs` remains
null on both sides.

**Merged-tip re-measurement (2026-12-30, `20741d0`):** two independent
runs with the same host, protocol, and pinned Skia adapter
(`dev-6d73578a36`, binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`)
were measured on the exact `origin/main` head
`20741d066a42959c8d1abce3e1dc08d382e62229` (PR #87 merged) — see
[`benchmarks/paired/evidence/2026-12-30-paired.json`](../benchmarks/paired/evidence/2026-12-30-paired.json),
[`benchmarks/paired/evidence/2026-12-30-paired-run2.json`](../benchmarks/paired/evidence/2026-12-30-paired-run2.json),
and the repeat record
[`benchmarks/paired/evidence/2026-12-30-repeat.md`](../benchmarks/paired/evidence/2026-12-30-repeat.md).
Both runs are `measured` and both **fail** the ADR 0084 gate, on the
same 4 of 9 scenes. Run 1: `rect` 0.73x (pass), `rounded` 2.43x,
`gradient` 1.58x, `shadow` 0.29x (pass), `text` 0.96x (pass),
`image` 1.01x (pass), `clip` 0.95x (pass), `transform` 2.97x,
`layer` 1.47x. Run 2: `rect` 0.86x (pass), `rounded` 3.15x,
`gradient` 1.56x, `shadow` 0.30x (pass), `text` 0.93x (pass),
`image` 1.08x (pass), `clip` 1.09x (pass), `transform` 3.04x,
`layer` 1.51x. Full medians/p95s are in the JSON reports and the
repeat record. All 18 side-scene frame checksums are identical across
runs and to 2026-12-27/2026-12-28, so the failing set
(`rounded`, `gradient`, `transform`, `layer`) repeats; the narrower
failing set than 2026-12-28 (7 of 9) is consistent with merged
optimizations, but the gate is still not met, `presentMs` remains
null on both sides, and no superiority claim follows in either
direction.

**Fresh-main balanced 4+4 paired baseline re-pair (2027-01-01, `acc9bb4`):**
this is measurement-only evidence collected by the sole paired-timing owner
after the rect/clip Candidate 1 Phase 2 worker settled. Fresh `origin/main`
fetched immediately before the predeclaration at `2026-12-31T21:31:28Z` was
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` (`fix(metal): apply scope
transform once to glyph quads (#147)`), identical to the dispatch base, so
there is no CPU scene delta relative to base and no advance to measure. All
timing reports come from the detached measurement worktree
`/tmp/cpu-fresh-main-repair/measurement-wt` at that exact commit; no
production, test, benchmark scene, or checksum baseline changed.

The predeclared batch used `benchmarks/paired/lab/run-paired.mjs` with native
`--release`, 512x512 scenes at scale 1, warmup 1, samples 7, iterations 1,
and `--rounds 1`, for eight fresh paired reports: `sunfirst1..4` with
Sun-first order (`PAIRED_ORDER` unset) and `skiafirst1..4` with Skia-first
order (`PAIRED_ORDER=skia-first`). The established timing-only toggle patch
was retained at `/tmp/cpu-fresh-main-repair/paired/order-toggle.patch`
(SHA-256 `3621664bbc78a40c57dbe3e6c6c7b8b4d869b8b84b883af67d9342af9470072f`);
harness SHA-256 before/after toggle was
`760e17e0c037aee3a1577371a5dfb50e640502ec88367ca0e762e62f07d0cd43` /
`dc84befa5d2f9c193c26003d0cd0a78e7df5521927e567abd2ddc522b01c10ee`.
The toggle was reverted in the measurement worktree before delivery; the
post-revert harness SHA-256 is the original, `git status` is clean, and
`git diff --check` returned 0.

Verified host labels: Linux x86_64, Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, CPU model `Intel Xeon Gold 5218 at 2.30 GHz` (32 online
CPUs, 2 sockets x 16 cores x 1 thread), gpu `none`, power mode `balanced`
recorded as requested/observed (`/sys/firmware/acpi/platform_profile` absent
and `pm_profile` reads `0`; no hardware power telemetry claim). The pinned
Skia package was `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`; the adapter was built fresh in
the measurement worktree and its SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e` matched
the pinned `linux-Release-x64-static` adapter in all eight reports.

Validation totals: all eight reports passed
`benchmarks/paired/lab/validate-paired.mjs` as `status: measured` with a
computed gate (`gate: fail`) and non-unknown host metadata. All nine Sun and
all nine Skia scene checksums matched the PR #88 baselines
(`fnv1a32:1441775045/4159197229/1248592228/1010380470/3370805912/2153114261/
753448133/1044765007/1582491690` for Sun `rect..layer`; Skia
`skia-fnv1a32:1614474181/3405860623/2385483372/3664301760/2202395925/
3884442885/1201394245/2190809700/2336061255`). Repeat identity held across
all 72 Sun and 72 Skia observations (18 side-scene pairs; 0 checksum or
repeat problems). Protocol, host, Sun commit `acc9bb4`, Skia identity, and
adapter SHA metadata were identical across all eight reports; observed
process order in every load log matched the declared order (Sun-first for
`sunfirst1..4`, Skia-first for `skiafirst1..4`); `presentMs` was null on both
sides in all eight reports; zero unsupported commands and `correctnessGate:
passed` held on all 144 report-side-scene entries.

Per scene, raw pools used all 56 samples per side across the eight reports;
nearest-rank median/p95 were recomputed from those raw samples. The
predeclared clean-pool rule excluded a Sun scene-run only when its scene
median exceeded `1.3x` the combined eight-run Sun batch median for that
scene; Skia pools retained all eight runs (raw = clean for Skia). The three
predeclared exclusions were `rect/sunfirst4` (run median `0.966 ms`, batch
median `0.543 ms`, ratio `1.778x`, threshold `0.706 ms`), `rounded/sunfirst1`
(`8.616 ms` vs `4.883 ms`, `1.764x`, threshold `6.348 ms`), and
`rounded/sunfirst4` (`8.954 ms` vs `4.883 ms`, `1.834x`, threshold
`6.348 ms`). Retained clean Sun runs/samples were `rect` 7/49, `rounded`
6/42, and 8/56 for the other seven scenes.

**Pooled raw and clean median/p95 (milliseconds, nearest-rank; Skia all 8
runs = raw/clean) and matched Sun/Skia p95 ratios:**

| Scene | Raw Sun med / p95 | Skia med / p95 | Raw ratio / gate | Clean Sun runs/samples med / p95 | Clean ratio / gate |
| --- | --- | --- | --- | --- | --- |
| `rect` | `0.539 / 0.967` | `0.556 / 0.973` | `0.994x` pass | 7/49 `0.537 / 0.634` | `0.652x` pass |
| `rounded` | `4.879 / 8.957` | `2.029 / 2.114` | `4.238x` fail | 6/42 `4.826 / 5.180` | `2.451x` fail |
| `gradient` | `6.756 / 7.181` | `5.990 / 6.319` | `1.136x` fail | 8/56 `6.756 / 7.181` | `1.136x` fail |
| `shadow` | `8.127 / 11.534` | `29.069 / 30.350` | `0.380x` pass | 8/56 `8.127 / 11.534` | `0.380x` pass |
| `text` | `0.857 / 1.023` | `1.040 / 1.184` | `0.863x` pass | 8/56 `0.857 / 1.023` | `0.863x` pass |
| `image` | `5.944 / 6.389` | `6.029 / 6.570` | `0.972x` pass | 8/56 `5.944 / 6.389` | `0.972x` pass |
| `clip` | `1.484 / 1.574` | `1.452 / 1.525` | `1.032x` pass | 8/56 `1.484 / 1.574` | `1.032x` pass |
| `transform` | `4.133 / 4.379` | `1.536 / 1.644` | `2.664x` fail | 8/56 `4.133 / 4.379` | `2.664x` fail |
| `layer` | `5.537 / 6.092` | `6.388 / 6.690` | `0.911x` pass | 8/56 `5.537 / 6.092` | `0.911x` pass |

**ADR 0084 pooled gate:** raw and clean pools both fail `6 pass / 3 fail`
on `rounded`, `gradient`, and `transform`; all nine scenes pass only in a
per-scene count of 6, so the full gate status is `fail` (no gate-pass claim).
The fresh-main pooled failing set is narrower than the dated 2026-12-30
`20741d0` baseline records (four failures: `rounded`, `gradient`,
`transform`, `layer`): `layer` now measures `0.911x` (pass) here, but the
gate still fails and no superiority or promotion follows.

**Per-order pools (4 reports / 28 samples per side per scene):**

| Scene | Sun-first Sun med/p95 | Skia med/p95 | Ratio / gate | Skia-first Sun med/p95 | Skia med/p95 | Ratio / gate |
| --- | --- | --- | --- | --- | --- | --- |
| `rect` | `0.558 / 0.967` | `0.557 / 0.986` | `0.980x` pass | `0.535 / 0.604` | `0.555 / 0.939` | `0.643x` pass |
| `rounded` | `5.230 / 8.976` | `2.039 / 2.125` | `4.224x` fail | `4.661 / 4.977` | `2.027 / 2.099` | `2.370x` fail |
| `gradient` | `6.811 / 10.376` | `6.076 / 6.465` | `1.605x` fail | `6.620 / 6.990` | `5.949 / 6.108` | `1.144x` fail |
| `shadow` | `8.233 / 8.921` | `29.590 / 30.366` | `0.294x` pass | `8.042 / 11.653` | `28.816 / 29.621` | `0.393x` pass |
| `text` | `0.861 / 1.018` | `1.059 / 1.171` | `0.869x` pass | `0.850 / 1.023` | `1.034 / 1.188` | `0.861x` pass |
| `image` | `5.900 / 6.105` | `6.105 / 6.574` | `0.929x` pass | `6.069 / 6.570` | `5.948 / 6.383` | `1.029x` pass |
| `clip` | `1.483 / 1.567` | `1.472 / 1.530` | `1.024x` pass | `1.497 / 1.575` | `1.437 / 1.516` | `1.039x` pass |
| `transform` | `4.133 / 4.384` | `1.558 / 1.666` | `2.632x` fail | `4.138 / 4.326` | `1.514 / 1.614` | `2.680x` fail |
| `layer` | `5.519 / 5.807` | `6.447 / 6.706` | `0.866x` pass | `5.739 / 6.177` | `6.330 / 6.504` | `0.950x` pass |

Both order pools fail the gate on the same three scenes. Every individual
paired report also fails (`gate: fail`): `sunfirst1..4` and
`skiafirst1..2` each have 6 pass / 3 fail scenes; `skiafirst3` has 5 pass /
4 fail (`text` adds a fail at `1.123x`) and `skiafirst4` has 5 pass / 4 fail
(`image` adds a fail at `1.146x`). Exact per-report p95 ratios are retained
in `/tmp/cpu-fresh-main-repair/analysis/analysis.json` and `analysis.txt`.

Collection window was `2026-12-31T21:32:06Z` through `21:33:00Z`
(`2027-01-01 05:32-05:33` Asia/Shanghai). The host was not quiet and no
quiet-host claim is made: `/proc/loadavg` first-value snapshots were
`1.89-2.96` before (`1.89, 2.55, 2.55, 2.59, 2.59, 2.70, 2.70, 2.96`),
`1.98-2.96` early-during, `1.98-2.96` late-during, and `2.55-2.96` after,
on 32 vCPUs; the 0.5 s load stream recorded 100 samples in `1.89-2.96`.
Persistent unrelated load included `census.exe` at `99.9%` of one core in
all snapshots, a defunct `qemu-system-x86` entry at `38.6%` cumulative CPU,
Orca `MainThread` around `14.6%`, `magpie` around `6.8%`, several `codex`
processes at `0.3-2.4%`, `esbuild` services around `1.1-1.2%`, and
transient `gh` GraphQL work up to `250%` in seven snapshots plus one
defunct `git` entry at `66.6%`. Own measurement processes appeared as
expected (`moon`/`moonc`, `cpu_bench.exe`, `skia_bench`, paired `node`).
Contamination is disclosed rather than corrected; no unrelated process was
killed and no timed run was deleted.

Retained artifacts (nothing committed except this docs section):
`/tmp/cpu-fresh-main-repair/predeclaration/predeclaration.md` (SHA-256
`32ad23365f08e8c769baa49ce3d8dfaef99164e00c706e4ea64038f4c1d72bba`,
recorded before timing); `/tmp/cpu-fresh-main-repair/paired/` (order-toggle
patch, `run-one.sh`, `run-results.txt`, eight `.json`/`.md`/`.runner.log`
report artifacts, `post-revert-status.txt`); `/tmp/cpu-fresh-main-repair/load/`
(eight load logs with before/early/late/after snapshots, 0.5 s stream, and
observed-order markers); `/tmp/cpu-fresh-main-repair/analysis/`
(`validator.log`, `analyze.mjs`, `analysis.json`, `analysis.txt`); and the
detached measurement worktree `/tmp/cpu-fresh-main-repair/measurement-wt`.
The delivery branch `wzzc-dev/cpu-fresh-main-baseline-acc9bb4` contains only
this docs record; no production or test file, MoUI/version/pin/manifest,
registry, tag, release, competitor, benchmark scene, or checksum baseline
was touched, and item 610 remains `in_progress` with no maturity-scorecard
status change or performance promotion.

Boundary and claim flags: `competitor_parity=false`,
`competitor_superiority=false`, `hardware_gpu=false`, `quiet_host=false`,
`measured_present_ms=false`, `physical_desktop_or_device_l3=false`,
`gate_pass=false`. `presentMs` was unmeasured (null) on both sides. No
competitor parity/superiority, hardware-GPU, quiet-host, measured-`presentMs`,
physical-desktop/device-L3, or gate-pass claim is made beyond these
predeclared measurements; the failing ADR 0084 gate is reported honestly.

Historical merged-main CI run `50534867927` (Linux job `155929363786`, commit `f3d0b75`)
observed the bounded CPU smoke over all nine 512x512 scenes with one warmup,
five samples, and one iteration per sample, with the report schema and frame
checksums validated. This is bounded correctness/report evidence only: it is
not a paired competitor measurement, GPU benchmark, or physical-desktop
performance claim. The historical optimization rounds below remain tied to
their recorded local hosts and commits, not to CI smoke timings.

## Scenes

All scenes use a 512x512 physical surface at scale factor 1.0. Each scene starts
with a clear and then issues a fixed draw-command batch.

| id | representative work |
| --- | --- |
| `rect` | 64-cell grid of opaque and translucent axis-aligned `FillRect` |
| `rounded` | 36 rounded fills with mixed solid/brush paints and outline rings |
| `gradient` | four large diagonal linear-gradient rounded cards and eight bars |
| `shadow` | four rounded drop shadows plus a full-surface live blur filter |
| `text` | eight 32 px text runs with a warm glyph-mask cache |
| `image` | eight bilinear-scaled PNG image draws |
| `clip` | four narrow clip bands over 72 oversized rounded rows |
| `transform` | scaled rounded grid plus two rotated linear-gradient cards |
| `layer` | three full-surface layers with opacity, blending, gradients, and rounded content |

The scene batches are fixed geometry and colors. Do not change their size,
iteration count, or contents to make a noisy result look better.

## Methodology

- The clock is `moonbitlang/core/bench`'s native monotonic clock.
- A warmup batch runs before sampling. The default is one warmup.
- Each measured sample reports one iteration unless `--iterations` is greater
  than one; per-iteration values are used for statistics.
- The default run takes seven samples per scene. Five are the required minimum.
- `median_ms` is the per-iteration median. `p95_ms` uses nearest rank; `min_ms`,
  `max_ms`, `mean_ms`, `elapsed_ms`, raw samples, and `iterations_per_second`
  are also reported.
- Every result includes the scene id, description, fixed size, sample count,
  unsupported-command count, and an FNV-1a checksum of the presented RGBA frame.
- The committed baseline at `tests/cpu_bench/baseline.json` was recorded with
  two warmups and 21 samples on Linux x86_64. Its `history` object keeps every
  optimization round: round 1 records three independent 7-sample runs, and
  round 2 records six pre-change and three post-change 21-sample runs. Round 3
  records six pre-change and six post-change default-profile runs plus a
  supplemental release-profile comparison. Round 4 records six pre-change and
  six post-change default-profile runs with symmetric medians and p95s. Round 5
  records six pre-change and six post-change default-profile runs with
  symmetric medians and p95s, plus pre-change command-bucket profiling under
  the default and release profiles. Round 6 records six pre-change and six
  post-change default-profile runs with symmetric medians and p95s, plus
  pre-change command-bucket profiling under the default and release profiles.

The benchmark is intentionally a CPU raster benchmark. It does not claim GPU,
presentation-latency, or physical-desktop performance.

## NSGo headless Cairo probe (separate workload class)

`benchmarks/competitors/nsgo` measures NSGo's displayless Linux path
(`nsgotest.Render` over `internal/platform/linux.RenderDrawing`: Cairo image
surface + Pango) on the same fixed 512×512 geometry, pinned to NSGo
`v0.7.1-nightly.20261227` (`06aaa171e966189e5dfdf5729cbfae9d06911d65`).
It is headless Cairo drawing evidence only — not a GTK4/GSK native frame,
app, or presentation measurement — and must not be pooled with the Sun
timings above. Eight of nine scenes have exact public-API ports; the full
`shadow` scene (live full-surface blur filter) is unsupported and recorded
as `shadow-cards-only`. On 2026-12-28 two independent full runs on a Xeon
Gold 5218 reproduced every scene checksum and PNG SHA-256 exactly
(medians: rect 2.097, rounded 3.842, gradient 6.713, shadow-cards-only
14.038, text 4.894, image 3.586, clip 2.555, transform 2.838, layer
16.486 ms, 1 warmup / 7 samples, Go 1.27.5 debug build). No paired
comparison or superiority claim follows from this probe; see
`benchmarks/competitors/nsgo/README.md`.

## Round 1: gradient and transform

Medians below are the median of three independent 7-sample runs on the Linux
x86_64 development host. Ratios are `after / before`; speedups are
`before / after`.

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.466900 | 5.512434 | 1.0083 | 0.99x |
| `rounded` | 28.300609 | 28.262126 | 0.9986 | 1.00x |
| `gradient` | 151.564995 | 73.123682 | 0.4825 | 2.07x |
| `shadow` | 95.202002 | 91.055100 | 0.9564 | 1.05x |
| `text` | 7.802087 | 7.720104 | 0.9895 | 1.01x |
| `image` | 108.638030 | 105.961875 | 0.9754 | 1.03x |
| `clip` | 34.188378 | 33.201510 | 0.9711 | 1.03x |
| `transform` | 482.859039 | 36.464936 | 0.0755 | 13.24x |
| `layer` | 202.412272 | 195.676660 | 0.9667 | 1.03x |

Every non-optimized scene remains within 5% of the pre-optimization baseline.
The `rect` ratio is the only slower result and is 0.8% above the recorded
median, inside the guard band and within the host's run-to-run noise.

The two recorded optimizations are:

- `gradient`: hoist the linear-gradient geometry constants into the draw
  sampler and use an exact opaque-destination SourceOver coverage blend.
- `transform`: precompute path-edge ray intersections once per 4x4 sample row
  instead of recomputing them for every pixel sample.

Both changes keep the rendered frame checksums identical for all nine scenes.

## Round 2: layer compositing and shadow blur

Medians below are the median of six independent pre-change 21-sample runs
(three from the task worktree before editing and three from a clean worktree at
`de576fe`) and three independent post-change 21-sample runs on the same Linux
x86_64 host. Every run used two warmups, 21 samples, and one iteration per
sample. Ratios are `after / before`; speedups are `before / after`.

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.436620 | 5.356801 | 0.9853 | 1.01x |
| `rounded` | 27.734528 | 28.765060 | 1.0372 | 0.96x |
| `gradient` | 74.415333 | 75.037513 | 1.0084 | 0.99x |
| `shadow` | 92.139972 | 56.693136 | 0.6153 | 1.63x |
| `text` | 8.240096 | 7.836733 | 0.9510 | 1.05x |
| `image` | 107.187734 | 106.442846 | 0.9931 | 1.01x |
| `clip` | 32.896150 | 34.508645 | 1.0490 | 0.95x |
| `transform` | 35.706822 | 37.379266 | 1.0468 | 0.96x |
| `layer` | 194.360002 | 103.752791 | 0.5338 | 1.87x |

The two optimized scenes clear the round-2 targets: `layer` is 1.87x faster
and `shadow` is 1.63x faster. Every other scene stays within 5% of its
pre-change median; the two closest non-target scenes are `clip` at +4.90% and
`transform` at +4.68%.

The round-2 changes are:

- `layer`: `Canvas::draw_pixmap` and `Canvas::draw_pixmap_rect` now dispatch
  no-filter, no-mask Multiply and Screen composites to a row-wise pixel-buffer
  loop instead of the per-pixel guarded blend path. The new
  `Pixmap::blend_pixmap_multiply_screen` hoists the opacity LUT, source and
  destination row offsets, and dirty-rectangle tracking out of the pixel loop,
  and uses a 256x256 rounded byte-product table for both blend modes. The exact
  alpha compositing arithmetic and rounding are unchanged; SourceOver and
  masked composites still use the general path.
- `shadow`: the vertical separable box-blur pass walks output rows with one
  rolling window sum per column instead of walking columns down a 2048-byte
  stride. Both horizontal and vertical passes use unchecked in-bounds byte
  accesses. The three-pass Gaussian approximation, kernel LUT, and byte
  rounding are unchanged. The shadow mask cache was confirmed to hit for the
  four equal-footprint shadows: the benchmark records one miss and three hits
  per frame.

The rendered frame checksums are identical to round 1 for all nine scenes:

| scene | checksum |
| --- | --- |
| `rect` | `fnv1a32:1441775045` |
| `rounded` | `fnv1a32:4159197229` |
| `gradient` | `fnv1a32:1248592228` |
| `shadow` | `fnv1a32:1010380470` |
| `text` | `fnv1a32:3370805912` |
| `image` | `fnv1a32:2153114261` |
| `clip` | `fnv1a32:753448133` |
| `transform` | `fnv1a32:1044765007` |
| `layer` | `fnv1a32:1582491690` |

White-box coverage for round 2:

- `moui_sun/graphics/canvas_layer_blend_wbtest.mbt` compares the optimized
  Multiply and Screen rect composites against a per-pixel reference across
  opacity values, offsets, and dirty rectangles.
- `moui_sun_renderer/renderer_blur_wbtest.mbt` compares the optimized
  three-pass blur against a reference implementation over multiple sizes and
  radii.
- `moui_sun_renderer/renderer_shadow_cache_wbtest.mbt` checks that four
  equal-footprint shadows produce one cache entry with one miss and three hits,
  and that the counters remain correct on a second frame.

## Round 3: bilinear image scaling and gradient coverage

Round 3 was measured on the same Linux x86_64 development host:
Ubuntu 24.04.3 LTS (kernel `6.8.0-147-generic`), an Intel Xeon Gold 5218 at
2.30 GHz with two sockets, 16 cores per socket, and 32 online vCPUs under KVM.
The toolchain was MoonBit `0.1.20261126 (ccd306a 2026-11-26)` with Node
`v26.13.0`. The host is shared and periodically noisy (load average around
8-9 during the batches), so both sides were collected as six independent runs
and compared symmetric medians.

The checked-in baseline profile matches rounds 1 and 2: the default
non-release native build (`moon run tests/cpu_bench --target native`). The six
pre-change runs came from a clean worktree at `4f66153` and the six
post-change runs came from `1e38d2c` on the same host. An earlier six-run
pre-change batch in the task worktree was also recorded as a cross-check; its
medians agreed within host noise, so the symmetric clean-worktree comparison
below is reported. Because the round-3 task command specifies `--release`, a
supplemental six-pre/six-post release comparison is recorded as well. Every
run used `--warmup 2 --samples 21 --iterations 1`, kept the fixed scenes
unchanged, passed `tests/cpu_bench/validate_report.mjs`, and produced the same
frame checksums. Ratios are `after / before`; speedups are `before / after`.

Default baseline-compatible profile:

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.381196 | 5.470923 | 1.0167 | 0.98x |
| `rounded` | 28.348159 | 27.861461 | 0.9828 | 1.02x |
| `gradient` | 74.281495 | 52.622558 | 0.7084 | 1.41x |
| `shadow` | 55.923263 | 57.738245 | 1.0325 | 0.97x |
| `text` | 7.991511 | 7.959577 | 0.9960 | 1.00x |
| `image` | 106.769543 | 17.934732 | 0.1680 | 5.95x |
| `clip` | 33.446188 | 34.021421 | 1.0172 | 0.98x |
| `transform` | 36.450827 | 35.006447 | 0.9604 | 1.04x |
| `layer` | 100.932332 | 99.806776 | 0.9888 | 1.01x |

Supplemental `--release` profile:

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 1.984453 | 2.023880 | 1.0199 | 0.98x |
| `rounded` | 6.865054 | 7.120650 | 1.0372 | 0.96x |
| `gradient` | 24.052245 | 9.274557 | 0.3856 | 2.59x |
| `shadow` | 22.720830 | 22.167399 | 0.9756 | 1.02x |
| `text` | 3.623084 | 3.510702 | 0.9690 | 1.03x |
| `image` | 42.234192 | 6.288486 | 0.1489 | 6.72x |
| `clip` | 6.815836 | 7.143074 | 1.0480 | 0.95x |
| `transform` | 7.766730 | 7.941602 | 1.0225 | 0.98x |
| `layer` | 35.645544 | 33.189988 | 0.9311 | 1.07x |

Both profiles clear the round-3 targets: `image` is 5.95x faster in the
default profile and 6.72x faster with `--release`, while `gradient` is 1.41x
faster and 2.59x faster respectively. Every other scene stays within 5% of
its pre-change median; the largest non-target deltas are `shadow` at +3.25%
in the default profile and `clip` at +4.80% in the release profile.

The round-3 changes are:

- `image`: `Pixmap::blend_scaled_pixmap_rect_bilinear_source_over_fast`
  precomputes per-column source indices and interpolation fractions plus
  per-row source offsets and fractions once per draw. It premultiplies the
  sampled source region once, hoists the opacity LUT and destination-alpha
  dispatch, and runs separate opaque-destination and translucent straight-alpha
  SourceOver composite loops. Rect and full-bilinear draws dispatch to it when
  the filter is none or identity and the blend mode is SourceOver; filters,
  other blend modes, and degenerate inputs remain on the general path. The
  original bilinear double expressions and `Color::blend_over` rounding are
  unchanged.
- `gradient`: `Canvas::blend_linear_gradient_coverage_row` handles SourceOver
  coverage rows with no inverse transform and a plain linear sampler. It hoists
  the linear geometry, channel deltas, coverage rounding, spread sampling, and
  row term out of the column loop and writes directly into destination pixels.
  Opaque destinations use the exact inline rounded lerp/copy path;
  non-opaque destinations keep the general Porter-Duff helper. Radial
  samplers, transformed/filtered painters, and non-SourceOver blend modes
  retain the general fallback path.

The rendered frame checksums are identical to round 2 for all nine scenes:

| scene | checksum |
| --- | --- |
| `rect` | `fnv1a32:1441775045` |
| `rounded` | `fnv1a32:4159197229` |
| `gradient` | `fnv1a32:1248592228` |
| `shadow` | `fnv1a32:1010380470` |
| `text` | `fnv1a32:3370805912` |
| `image` | `fnv1a32:2153114261` |
| `clip` | `fnv1a32:753448133` |
| `transform` | `fnv1a32:1044765007` |
| `layer` | `fnv1a32:1582491690` |

White-box coverage for round 3:

- `moui_sun/graphics/canvas_image_bilinear_fast_path_wbtest.mbt` compares the
  optimized rect and full-pixmap bilinear draws against a per-pixel reference
  across scales, offsets, source rectangles, opaque and translucent source
  fixtures, opaque and non-opaque destinations, and opacity values.
- `moui_sun/graphics/canvas_shape_linear_gradient_wbtest.mbt` compares the
  optimized linear-gradient coverage row against a per-pixel reference across
  Clamp, Repeat, Mirror, and Decal spreads; opaque, translucent, and zero-alpha
  color pairs; degenerate, negative, NaN, and infinite geometries; coverage
  edge cases; clipping and dirty bounds; non-opaque destinations; eligibility
  limits (filter, opacity, radial sampler, color stops, local transform); and
  fallback paths including other blend modes.

## Round 4: transparent layer gradient coverage

Round 4 was measured on the same Linux x86_64 development host:
Ubuntu 24.04.3 LTS (kernel `6.8.0-147-generic`, `x86_64`), an Intel Xeon Gold
5218 at 2.30 GHz with two sockets, 16 cores per socket, and 32 online vCPUs
under KVM. The toolchain was MoonBit `0.1.20261126 (ccd306a 2026-11-26)` with
Node `v26.13.0`. The host is shared and noisy: sampled load averages were
`7.15-8.41` during the pre-change batch and `6.63-7.42` during the post-change
batch. Both sides therefore use six independent runs and symmetric medians.

The checked-in baseline profile matches rounds 1-3: the default non-release
native build (`moon run tests/cpu_bench --target native`). The six pre-change
runs came from a clean tree at `239973f94cd9a6b0865c815b721d668a5f35ed0b`
(`origin/main`), and the six post-change runs came from code commit
`2d54bb744c060633639b6048ee1e75ecda5176bb` on the same host. Every run used
`--warmup 2 --samples 21 --iterations 1`, kept the fixed scenes unchanged,
passed `tests/cpu_bench/validate_report.mjs`, reported zero unsupported
commands, and produced the same frame checksums. Reported before/after values
are the symmetric median across the six run-level benchmark statistics; each
median is the median of 21 samples and each p95 is the nearest-rank p95 of 21
samples in that run. Ratios are `after / before`; speedups are `before / after`.

Median comparison:

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.212563 | 5.350559 | 1.0265 | 0.97x |
| `rounded` | 27.354593 | 27.645509 | 1.0106 | 0.99x |
| `gradient` | 51.947445 | 50.487504 | 0.9719 | 1.03x |
| `shadow` | 56.099433 | 55.206888 | 0.9841 | 1.02x |
| `text` | 7.935791 | 7.842953 | 0.9883 | 1.01x |
| `image` | 17.181807 | 17.480194 | 1.0174 | 0.98x |
| `clip` | 33.491984 | 33.197948 | 0.9912 | 1.01x |
| `transform` | 34.898912 | 34.835902 | 0.9982 | 1.00x |
| `layer` | 95.838648 | 54.015574 | 0.5636 | 1.77x |

p95 comparison:

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 6.824421 | 6.796773 | 0.9959 | 1.00x |
| `rounded` | 29.708894 | 30.675262 | 1.0325 | 0.97x |
| `gradient` | 53.633051 | 52.960605 | 0.9875 | 1.01x |
| `shadow` | 57.962663 | 58.189188 | 1.0039 | 1.00x |
| `text` | 8.484868 | 8.260447 | 0.9736 | 1.03x |
| `image` | 17.880850 | 19.309013 | 1.0799 | 0.93x |
| `clip` | 34.419708 | 35.594196 | 1.0341 | 0.97x |
| `transform` | 36.544791 | 38.768290 | 1.0608 | 0.94x |
| `layer` | 103.459206 | 57.849815 | 0.5592 | 1.79x |

The target `layer` scene improves by 44.4% in median time (1.77x) and 44.1%
in p95 time (1.79x). Every non-target scene stays within 5% of its pre-change
median; the largest median delta is `rect` at +2.65%. Several non-target p95
values move by more than 5% under the shared host's run-to-run noise
(`image` at +8.0% and `transform` at +6.1%), while their medians do not
regress beyond the guard band.

Target selection used both the local profile below and the coordinator-supplied
2026-12-27 paired CPU p95 report from PR #42, which identifies `layer` as Sun's
largest relative gap ahead of `transform`. The paired report is unchanged and
is not reproduced here; it is not treated as performance qualification or a
superiority claim.

Profiling evidence:

- Host kernel `perf_event_paranoid` is `4`, so Linux `perf` event collection
  was unavailable. The renderer's opt-in command-bucket profiler
  (`MOUI_SUN_PROFILE=1`, disabled by default) was used instead. For this
  profile run, a temporary local hook wired the existing frame report into
  `SunRasterRenderer::render` (the entry point the benchmark calls); the hook
  was reverted before commits and measurements and is not part of this change.
- The profile run used `--warmup 1 --samples 5 --iterations 1` and printed 54
  frames. In the six `layer` frames (48-53), frame totals were
  `101.109-109.409` ms. `FillRoundedRectBrush` and its nested `BrushFillShader`
  bucket each recorded three hits at `77.819-81.719` ms, 74.7%-77.0% of the
  frame. The next buckets were `PopLayer` at `16.941-20.610` ms, the translucent
  solid rounded fill at `4.500-5.453` ms, and `PushLayer` at `1.141-1.803` ms.
  The outer and nested gradient-bucket readings measure the same three brush
  commands and are not additive.

The round-4 change is:

- `layer`: the scene's three offscreen layer pixmaps start fully transparent,
  so the round-3 `Canvas::blend_linear_gradient_coverage_row` fast path missed
  them and each gradient pixel fell back through `linear.sample` to the
  general per-pixel coverage/Porter-Duff path. Round 4 adds a direct
  transparent-destination branch to that row loop. It reuses the hoisted
  gradient geometry and channel deltas, writes the exact source RGB plus the
  coverage-scaled source alpha (`covered` for a fully opaque gradient, otherwise
  `(alpha_byte * covered + 127) / 255`), and skips the write when effective
  alpha is zero. This is byte-identical to `Color::blend_over` over `dst.a == 0`
  while preserving hidden RGB in alpha-zero destinations when no source alpha
  survives. Opaque destinations retain the existing inline path, translucent
  non-opaque destinations retain the general Porter-Duff helper, and
  transformed, filtered, opacity-adjusted, radial, non-SourceOver, and
  multi-stop paints retain the fallback paths.

The rendered frame checksums are identical to round 3 for all nine scenes:

| scene | checksum |
| --- | --- |
| `rect` | `fnv1a32:1441775045` |
| `rounded` | `fnv1a32:4159197229` |
| `gradient` | `fnv1a32:1248592228` |
| `shadow` | `fnv1a32:1010380470` |
| `text` | `fnv1a32:3370805912` |
| `image` | `fnv1a32:2153114261` |
| `clip` | `fnv1a32:753448133` |
| `transform` | `fnv1a32:1044765007` |
| `layer` | `fnv1a32:1582491690` |

White-box coverage for round 4:

- `moui_sun/graphics/canvas_shape_linear_gradient_wbtest.mbt` extends the
  existing optimized-row-versus-reference comparison with an all-transparent
  destination fixture whose alpha-zero pixels carry non-zero hidden RGB. The
  parameterized test still covers Clamp, Repeat, Mirror, and Decal spreads;
  opaque, translucent, and zero-alpha color pairs; degenerate, negative, NaN,
  and infinite geometries; partial and full coverage; clipping and dirty
  bounds; opaque, mixed non-opaque, and fully transparent destinations; and
  fallback paints and blend modes.

## Round 5: clipped rounded coverage and path crossing cursors

Round 5 was measured on 2026-12-27 on the same Linux x86_64 development host:
Ubuntu 24.04.3 LTS (kernel `6.8.0-147-generic`, `x86_64`), an Intel Xeon Gold
5218 at 2.30 GHz with two sockets, 16 cores per socket, 32 online vCPUs under
KVM, and 62 GiB of memory. The toolchain was MoonBit
`0.1.20261126 (ccd306a 2026-11-26)` with Node `v26.13.0`, and kernel
`perf_event_paranoid` was `4`. The
host is shared and noisy: sampled load averages were `8.16-9.31` during the
pre-change batch and `7.60-8.04` during the post-change batch. Both sides
therefore use six independent runs and symmetric medians.

The checked-in baseline profile matches rounds 1-4: the default non-release
native build (`moon run tests/cpu_bench --target native`). The six pre-change
runs came from a clean tree at `270b509ef5f37a0ad3cda8e936a2bc080ec751cd`
(`wzzc-dev/sun-cpu-perf-4`, PR #44 head), and the six post-change runs came
from code commit `7a96ef51c3eb118cb9bb7d5ba5cec786437724a2` on the same host.
Every run used `--warmup 2 --samples 21 --iterations 1`, kept the fixed scenes
unchanged, passed `tests/cpu_bench/validate_report.mjs`, reported zero
unsupported commands, and produced the same frame checksums. Reported
before/after values are the symmetric median across the six run-level benchmark
statistics; each median is the median of 21 samples and each p95 is the
nearest-rank p95 of 21 samples in that run. Ratios are `after / before`;
speedups are `before / after`. Raw JSON and Markdown reports are retained at
`artifacts/cpu-bench/round5-pre/run-{1..6}.{json,md}` and
`artifacts/cpu-bench/round5-post/run-{1..6}.{json,md}`, with host context and
the post-run load log at `artifacts/cpu-bench/round5-post/host-context.txt` and
`loads.txt`.

Median comparison:

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.156 | 5.374 | 1.0422 | 0.96x |
| `rounded` | 27.328 | 26.300 | 0.9624 | 1.04x |
| `gradient` | 50.438 | 50.759 | 1.0064 | 0.99x |
| `shadow` | 55.391 | 55.651 | 1.0047 | 1.00x |
| `text` | 7.804 | 7.789 | 0.9981 | 1.00x |
| `image` | 17.369 | 17.306 | 0.9964 | 1.00x |
| `clip` | 33.063 | 9.350 | 0.2828 | 3.54x |
| `transform` | 34.969 | 26.624 | 0.7614 | 1.31x |
| `layer` | 53.497 | 51.989 | 0.9718 | 1.03x |

p95 comparison:

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.449 | 6.764 | 1.2412 | 0.81x |
| `rounded` | 28.700 | 27.088 | 0.9438 | 1.06x |
| `gradient` | 52.904 | 53.633 | 1.0138 | 0.99x |
| `shadow` | 57.709 | 57.407 | 0.9948 | 1.01x |
| `text` | 8.220 | 8.235 | 1.0018 | 1.00x |
| `image` | 17.899 | 18.494 | 1.0333 | 0.97x |
| `clip` | 34.675 | 10.069 | 0.2904 | 3.44x |
| `transform` | 35.922 | 27.880 | 0.7761 | 1.29x |
| `layer` | 55.940 | 54.520 | 0.9746 | 1.03x |

The target `clip` scene improves by 71.7% in median time (3.54x) and 71.0% in
p95 time (3.44x). The target `transform` scene improves by 23.9% in median
time (1.31x) and 22.4% in p95 time (1.29x). Every non-target scene stays within
5% of its pre-change median; the largest median delta is `rect` at +4.22%.
`rect` p95 rises by 24.1% (5.449 to 6.764 ms) under the shared host's run-to-run
noise, although its median remains inside the guard band; `image` p95 rises by
3.3%, while `gradient` (+1.4%), `text` (+0.2%), and `shadow` (-0.5%) stay close
to pre-change and `rounded` (-5.6%) and `layer` (-2.5%) improve.

Target repeat stability supports the measured direction:

- `clip`: the six pre medians span `32.439-33.811` ms and the six post medians
  span `8.945-9.783` ms, with a 4.63% maximum deviation from the symmetric
  batch median and no overlap between pre and post runs. Pre p95s span
  `33.172-47.344` ms and post p95s span `9.474-12.201` ms, also separated.
- `transform`: five of six post medians cluster at `26.369-26.690` ms; run 4 is
  a `29.575` ms outlier, 11.08% above the symmetric batch median, coinciding
  with the highest sampled host load. It is still faster than every pre-change
  run (pre medians `34.029-35.693` ms), and post p95s (`26.781-31.103` ms) are
  all below pre p95s (`35.054-39.377` ms), so the repeat drift does not
  undermine the direction.

Target selection used both local pre-change command-bucket profiles and the
coordinator-supplied 2026-12-27 paired CPU p95 report from PR #42, which
identifies `transform` and `clip` among Sun's largest relative gaps. Across its
two paired runs, the reported p95 ratios were 7.51x and 5.32x for `transform`
and 4.76x and 4.56x for `clip`; that report measured PR #42's Sun commit
`239973f`, not this round's base `270b509`. The paired evidence is unchanged,
is not reproduced here, and is not treated as performance qualification or a
superiority claim.

Profiling evidence:

- Host kernel `perf_event_paranoid` is `4`, so Linux `perf` event collection
  was unavailable. The renderer's opt-in command-bucket profiler
  (`MOUI_SUN_PROFILE=1`, disabled by default) was used instead. For the profile
  run, a temporary local hook wired the existing frame report into
  `SunRasterRenderer::render`; the hook was reverted before commits and
  measurements and is not part of this change.
- The profile run used `--warmup 1 --samples 5 --iterations 1` and printed 54
  frames under both the default non-release build and `--release`. Raw outputs
  are in `artifacts/cpu-bench/profile-smoke.{json,md,stderr}` and
  `artifacts/cpu-bench/profile-release-smoke.{json,md,stderr}`.
- Default profile, `clip` frames 36-41: frame totals were `31.387-32.017` ms.
  The `FillRoundedRect` bucket recorded 144 hits at `62.292-63.626` ms, with
  nested `BrushFillSolid` at `31.112-31.776` ms (72 hits). Release `clip`
  frames 36-41 were `6.836-7.478` ms with `FillRoundedRect` at `13.312-14.552`
  ms and nested `BrushFillSolid` at `6.638-7.252` ms.
- Default profile, `transform` frames 42-47: frame totals were `33.789-33.930`
  ms. `FillRoundedRect` recorded 18 hits at `31.390-31.495` ms and
  `FillRoundedRectBrush` 4 hits at `35.695-35.922` ms, with nested
  `BrushFillShader` at `17.846-17.959` ms (2 hits) and nested
  `BrushFillSolid` at `15.690-15.742` ms (9 hits). Release `transform` frames
  42-47 were `7.742-7.934` ms with `FillRoundedRect` at `8.150-8.290` ms,
  `FillRoundedRectBrush` at `6.919-7.214` ms, `BrushFillShader` at
  `3.459-3.606` ms, and `BrushFillSolid` at `4.072-4.142` ms.
- Command buckets are inclusive and nested readings overlap, so bucket sums are
  not additive and should not be compared directly to frame totals.

The round-5 changes are:

- `clip`: `sun_clip_span` clamps rounded outer and hole spans to the integer
  device clip bounds before coverage accumulation. Curved rows whose clipped
  sub-scanline spans all collapse to the same full span now reuse the
  straight-row coverage/blit path. For straight full-coverage spans, a
  translucent solid `SourceOver` interior walks opaque destination pixels
  through the exact `SunSolidLerp` channel tables instead of recomputing
  coverage, weight, and dirty bounds per pixel. Non-opaque destinations,
  partially covered edge pixels, brushes and gradients, `Source` blend mode,
  hole geometry, NaN spans, and dirty bounds retain the existing paths.
- `transform`: generic `fill_path` scanlines now insertion-sort edge crossings,
  build suffix winding sums, and advance one cursor per sample row as sample x
  coordinates increase. This avoids rescanning every crossing for all sixteen
  samples of every pixel while preserving exact `NonZero` winding and
  `EvenOdd` parity. A NaN crossing falls back to the original containment scan,
  and clipping, transforms, paint sampling, and dirty bounds remain unchanged.

The rendered frame checksums are identical to round 4 for all nine scenes:

| scene | checksum |
| --- | --- |
| `rect` | `fnv1a32:1441775045` |
| `rounded` | `fnv1a32:4159197229` |
| `gradient` | `fnv1a32:1248592228` |
| `shadow` | `fnv1a32:1010380470` |
| `text` | `fnv1a32:3370805912` |
| `image` | `fnv1a32:2153114261` |
| `clip` | `fnv1a32:753448133` |
| `transform` | `fnv1a32:1044765007` |
| `layer` | `fnv1a32:1582491690` |

White-box coverage for round 5:

- `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt` updates the
  transformed 4x4 reference to apply the inverse transform when sampling paint
  colors, adds a direct comparison of the sorted crossing cursor against the
  unsorted containment scan for both fill rules, and checks clipped rotated
  solid and linear-gradient paths against the reference for `NonZero` and
  `EvenOdd`.
- `moui_sun/graphics/canvas_shape_test.mbt` compares clipped rounded fills and
  strokes against unclipped pixel results and the exact dirty region for opaque,
  translucent `SourceOver`, `Source`, and gradient paints, narrow bands,
  corners, sides, and hole geometry.

## Round 6: dirty-bounds layer compositing and analytic gradient spans

Round 6 was measured on 2026-12-28 on the same Linux x86_64 development host:
Ubuntu 24.04.3 LTS (kernel `6.8.0-147-generic`, `x86_64`), an Intel Xeon Gold
5218 at 2.30 GHz with two sockets, 16 cores per socket, 32 online vCPUs under
KVM, and 62 GiB of memory. The toolchain was MoonBit
`0.1.20261126 (ccd306a 2026-11-26)` with Node `v26.13.0`, and kernel
`perf_event_paranoid` was `4`. The host is shared and noisy: sampled load
averages were `9.24-9.44` during the pre-change batch and `8.85-9.29` during
the post-change batch. Both sides therefore use six independent runs and
symmetric medians.

The checked-in baseline profile matches rounds 1-5: the default non-release
native build (`moon run tests/cpu_bench --target native`). The six pre-change
runs came from a clean tree at `0287762c688bca07b5eab5407541c5662b5cb231`
(`wzzc-dev/sun-cpu-perf-5`, PR #47 head), and the six post-change runs came
from code commit `fd10218c20aab083ab985337cc2973d41945d3c5` on the same host. Every run used
`--warmup 2 --samples 21 --iterations 1`, kept the fixed scenes unchanged,
passed `tests/cpu_bench/validate_report.mjs`, reported zero unsupported
commands, and produced the same frame checksums. Reported before/after values
are the symmetric median across the six run-level benchmark statistics; each
median is the median of 21 samples and each p95 is the nearest-rank p95 of 21
samples in that run. Ratios are `after / before`; speedups are
`before / after`. Raw JSON and Markdown reports are retained at
`artifacts/cpu-bench/round6-pre-final/run-{1..6}.{json,md}` and
`artifacts/cpu-bench/round6-post-final/run-{1..6}.{json,md}`, with host context
and load logs at `artifacts/cpu-bench/round6-pre-final/host-context.txt`,
`artifacts/cpu-bench/round6-pre-final/loads.txt`,
`artifacts/cpu-bench/round6-post-final/host-context.txt`, and
`artifacts/cpu-bench/round6-post-final/loads.txt`.

Median comparison:

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.295 | 5.084 | 0.9603 | 1.04x |
| `rounded` | 25.525 | 25.338 | 0.9927 | 1.01x |
| `gradient` | 50.783 | 31.240 | 0.6152 | 1.63x |
| `shadow` | 55.681 | 45.151 | 0.8109 | 1.23x |
| `text` | 7.841 | 7.596 | 0.9687 | 1.03x |
| `image` | 17.129 | 17.000 | 0.9925 | 1.01x |
| `clip` | 9.110 | 9.153 | 1.0047 | 1.00x |
| `transform` | 26.774 | 25.900 | 0.9674 | 1.03x |
| `layer` | 52.788 | 29.331 | 0.5556 | 1.80x |

p95 comparison:

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.704 | 5.534 | 0.9703 | 1.03x |
| `rounded` | 26.706 | 27.603 | 1.0336 | 0.97x |
| `gradient` | 55.725 | 32.340 | 0.5804 | 1.72x |
| `shadow` | 58.376 | 48.860 | 0.8370 | 1.19x |
| `text` | 8.129 | 8.712 | 1.0717 | 0.93x |
| `image` | 18.043 | 18.531 | 1.0271 | 0.97x |
| `clip` | 9.448 | 9.542 | 1.0099 | 0.99x |
| `transform` | 27.905 | 26.787 | 0.9599 | 1.04x |
| `layer` | 56.065 | 32.500 | 0.5797 | 1.73x |

The primary target `layer` scene improves by 44.4% in median time (1.80x) and
42.0% in p95 time (1.73x). `gradient` also improves by 38.5% in median time
(1.63x) and 42.0% in p95 time (1.72x), and `shadow` by 18.9% in median time
(1.23x) and 16.3% in p95 time (1.19x). Every non-target scene stays within 5%
of its pre-change median; the largest median delta is `clip` at +0.47%.
`rounded`, `image`, and `text` p95 rise by 3.4%, 2.7%, and 7.2% respectively
under the shared host's run-to-run noise, although their medians stay inside
the guard band; `rect` and `transform` p95 improve.

Target repeat stability supports the measured direction:

- `layer`: the six pre medians span `51.708-53.806` ms and the six post
  medians span `28.964-30.696` ms, with no overlap between pre and post runs.
  Five of six post p95s cluster at `31.196-32.968` ms; run 5's p95 is a
  `47.337` ms outlier under the shared host's noise, but its median
  (`30.696` ms) remains below every pre-change median.
- `gradient`: the six pre medians span `50.484-52.075` ms and the six post
  medians span `30.154-32.168` ms, with no overlap between pre and post runs.
  Five of six post p95s cluster at `30.829-32.764` ms; run 5's p95 is a
  `36.444` ms outlier, but its median (`31.640` ms) remains below every
  pre-change median.

Target selection used pre-change command-bucket profiling with
`MOUI_SUN_PROFILE=1` on the round-6 base. `layer` frames 48-53 total
`52.857-56.458` ms in the default profile, with `BrushFillShader` at
`30.599-32.025` ms and `PopLayer` at `17.316-18.843` ms per frame — the
largest remaining layer-scene hotspot. `rounded`, `transform`, and `text`
frames were profiled in the same run and were not selected. The paired Skia
evidence and the 1.1x qualification boundary from the earlier rounds are
unchanged; this round's relative speedups are single-host Sun evidence only
and are not performance qualification or a superiority claim.

Profiling evidence:

- Host kernel `perf_event_paranoid` is `4`, so Linux `perf` event collection
  was unavailable. The renderer's opt-in command-bucket profiler
  (`MOUI_SUN_PROFILE=1`, disabled by default) was used instead. For the profile
  run, a temporary local hook wired the existing frame report into
  `SunRasterRenderer::render`; the hook was reverted before commits and
  measurements and is not part of this change.
- The profile run used `--warmup 1 --samples 5 --iterations 1` and printed 54
  frames under both the default non-release build and `--release`. Raw outputs
  are in `artifacts/cpu-bench/round6-profile/debug.{json,md,stderr}` and
  `artifacts/cpu-bench/round6-profile/release.{json,md,stderr}`.
- Default profile, `layer` frames 48-53: frame totals were `52.857-56.458` ms.
  `FillRoundedRectBrush` recorded 3 hits per frame at `30.603-32.030` ms with
  nested `BrushFillShader` at `30.599-32.025` ms, `PopLayer` at
  `17.316-18.843` ms (3 hits), `PushLayer` at `0.843-1.532` ms, and
  `FillRoundedRect` at `3.831-4.705` ms. Release `layer` frames 48-53 were
  `14.607-15.752` ms with `PopLayer` at `7.425-7.759` ms and
  `BrushFillShader` at `5.764-6.082` ms.
- Command buckets are inclusive and nested readings overlap, so bucket sums are
  not additive and should not be compared directly to frame totals.

The round-6 changes are:

- `layer`: `push_transparent_offscreen_canvas` no longer clears the fresh
  all-zero offscreen pixmap. At `PopLayer` the renderer captures the layer
  canvas dirty bounds and, for mask-less `SourceOver`, `Multiply`, and
  `Screen` layers, composites only that rectangle via `draw_pixmap_rect`;
  other blend modes and masked layers keep the full-surface fallback. The
  pixmap `SourceOver` and `Multiply`/`Screen` composites gain exact
  opaque-destination single-rounding lerp fast paths, and the `Multiply`/
  `Screen` byte-product table is cached once instead of paying 65,536 integer
  divisions per call.
- `gradient`: the linear-gradient row pixel math is extracted into one shared
  `blend_linear_gradient_pixel` used by both the coverage-array row and a new
  analytic straight-span row. The straight-span row writes full coverage for
  interior pixels and analytic overlaps at the two span edges, skipping the
  cover-array round trip. `sun_accumulate_span_coverage` fast-paths interior
  pixels and `sun_write_straight_span_cover` writes a straight row's coverage
  in one pass. Opaque, mixed-alpha, and fully transparent destinations and
  non-`SourceOver` blends retain the existing paths.

The rendered frame checksums are identical to round 5 for all nine scenes:

| scene | checksum |
| --- | --- |
| `rect` | `fnv1a32:1441775045` |
| `rounded` | `fnv1a32:4159197229` |
| `gradient` | `fnv1a32:1248592228` |
| `shadow` | `fnv1a32:1010380470` |
| `text` | `fnv1a32:3370805912` |
| `image` | `fnv1a32:2153114261` |
| `clip` | `fnv1a32:753448133` |
| `transform` | `fnv1a32:1044765007` |
| `layer` | `fnv1a32:1582491690` |

White-box coverage for round 6:

- `moui_sun/graphics/canvas_shape_linear_gradient_wbtest.mbt` adds a
  comparison of `blend_linear_gradient_span_row` against the coverage-array
  reference for integer and fractional span edges, sub-pixel spans, opaque,
  mixed-alpha, and fully transparent destinations, and empty span windows.
- `moui_sun/graphics/canvas_layer_blend_wbtest.mbt` compares the `SourceOver`,
  `Multiply`, and `Screen` pixmap composites (including the
  opaque-destination fast paths and the cached byte-product table) against the
  per-pixel `blend_pixel_with_mode` reference for opaque and mixed-alpha
  destinations, several opacities, and clipped positions.
- `moui_sun_renderer/renderer_layer_wbtest.mbt` renders mask-less
  `SourceOver`, `Multiply`, and `Screen` layers with a strict sub-rect dirty
  region and checks the blended interior and untouched exterior, plus
  full-fallback behavior for `Darken` and masked layers.

## Round 8: opaque-destination solid rect and generic-path lerp tables

Round 8 was measured on 2026-12-28 on the same Linux x86_64 development host
as rounds 6-7 (Ubuntu 24.04.3 LTS, kernel `6.8.0-147-generic`, Intel Xeon
Gold 5218 at 2.30 GHz, 32 online vCPUs under KVM, 62 GiB of memory, MoonBit
`0.1.20261126 (ccd306a 2026-11-26)`, Node `v26.13.0`). The paired protocol
uses the same host and Skia package as rounds 6-7: interleaved Sun/Skia runs
(`--warmup 1 --samples 7 --iterations 1`, 512x512, `native --release`), two
pre-change runs at the PR #64 head `1900bc3978b25d5eeb68b2d1a2e2ba9046db7648`
and three post-change runs from the final code, raw samples pooled per side.
Gate: Sun p95 <= 1.1x Skia p95. Raw artifacts are retained at
`/tmp/paired-r8-2026-12-28/pre/{paired,pre2}/` and
`/tmp/paired-r8-2026-12-28/post/final{1,2,3}/` (not committed). The paired
harness itself lives on `origin/wzzc-dev/paired-performance`; Sun runs came
from this checkout and the Skia adapter from the prebuilt
`dev-6d73578a36` package (`libskia.a` sha256
`f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).

Reported before/after values are medians across the run-level medians (two
pre, three post); ratios are `after / before` and speedups are
`before / after`.

| scene | before median ms | after median ms | speedup | before p95 ms | after p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| `rect` | 1.938 | 0.874 | 2.22x | 2.061 | 1.131 |
| `rounded` | 6.325 | 5.666 | 1.12x | 6.662 | 7.918 |
| `gradient` | 9.611 | 9.076 | 1.06x | 11.755 | 9.608 |
| `shadow` | 19.317 | 17.843 | 1.08x | 26.735 | 20.891 |
| `text` | 1.062 | 0.877 | 1.21x | 1.537 | 1.108 |
| `image` | 6.754 | 6.101 | 1.11x | 7.720 | 7.293 |
| `clip` | 3.017 | 2.936 | 1.03x | 3.105 | 3.258 |
| `transform` | 6.055 | 6.065 | 1.00x | 6.616 | 6.768 |
| `layer` | 9.033 | 9.358 | 0.97x | 10.183 | 10.519 |

The target `rect` scene improves 2.22x in median time. The pooled Sun p95 /
Skia p95 ratio improves from 2.03x (pre) to 1.23x (post); `rect` passes the
1.1x gate in one of the three post runs and fails in the other two, where
Skia's p95 outlier (0.89-0.92 ms) dominates the ratio. No non-target scene
regresses more than 5% in median (largest is `layer` at -3.3%, within run
noise); `rounded` and `clip` p95 rise under the shared host's noise while
their medians improve. `transform` and `clip` are essentially unchanged:
their work runs through the gradient and sampled-coverage paths, not the
solid rect path this round attacks.

**Honest gate status: the ADR 0084 gate still FAILS.** Pooled post ratios
are `rect` 1.23x, `rounded` 3.29x, `gradient` 1.54x, `shadow` 0.65x,
`text` 1.00x, `image` 1.09x, `clip` 2.05x, `transform` 4.01x, and `layer`
1.59x, so `rounded`, `gradient`, `clip`, `transform`, and `layer` still
fail. No superiority over Skia or any competitor is claimed.

Profiling evidence:

- Host kernel `perf_event_paranoid` is `4`, so Linux `perf` event collection
  was unavailable. The renderer's opt-in command-bucket profiler
  (`MOUI_SUN_PROFILE=1`, disabled by default) was used instead. For the
  profile run, a temporary local hook wired the existing frame report into
  `SunRasterRenderer::render`; the hook was reverted before commits and
  measurements and is not part of this change.
- The profile run used `--warmup 1 --samples 5 --iterations 1` under
  `--release`. `rect` frames 0-5 (65 commands) totalled 1.9-2.0 ms with
  `FillRect` at `2.845-3.095` ms (64 hits) and `Clear` at `0.057-0.094` ms.
  `clip` frames 36-41 totalled 2.7-2.8 ms with `FillRoundedRect` /
  `BrushFillSolid` at `2.685-2.803` ms (72 hits); `transform` frames 42-47
  totalled 5.9-6.0 ms with `FillRoundedRect` / `BrushFillSolid` at
  `2.464-2.494` ms (9 hits) and `FillRoundedRectBrush` / `BrushFillShader`
  at `3.306-3.376` ms (2 hits).
- Command buckets are inclusive and nested readings overlap, so bucket sums
  are not additive and should not be compared directly to frame totals.

The round-8 changes are:

- `rect`: `Pixmap::blend_rect_solid` now builds a 768-entry per-channel
  table once per call for translucent sources over opaque destinations
  (where `out_a == 255` and the premultiplied formula reduces to one
  single-rounding lerp) and bulk-blits one colour row for opaque sources,
  instead of three integer divisions per pixel through the guarded index
  access. Non-opaque destinations keep the general formula.
- `transform` / generic path: `Canvas::fill_path` precomputes one
  `SunSolidLerp` table per 4x4 coverage level for solid `SourceOver` paints
  and writes opaque destinations through the tables; shader paints and
  non-opaque destinations keep `blend_coverage_source_over_pixel`.
  `Canvas::blend_solid_coverage_row` (the sampled-coverage row used by
  `clip`'s corner rows) switches its in-bounds pixel access to
  `unsafe_get`/`unsafe_set`, matching the gradient row.

The rendered frame checksums are identical to round 7 for all nine scenes:

| scene | checksum |
| --- | --- |
| `rect` | `fnv1a32:1441775045` |
| `rounded` | `fnv1a32:4159197229` |
| `gradient` | `fnv1a32:1248592228` |
| `shadow` | `fnv1a32:1010380470` |
| `text` | `fnv1a32:3370805912` |
| `image` | `fnv1a32:2153114261` |
| `clip` | `fnv1a32:753448133` |
| `transform` | `fnv1a32:1044765007` |
| `layer` | `fnv1a32:1582491690` |

All 18 Sun and 18 Skia checksums are byte-identical across the two pre and
three post paired runs (Skia: `rect` `1614474181`, `rounded` `3405860623`,
`gradient` `2385483372`, `shadow` `3664301760`, `text` `2202395925`,
`image` `3884442885`, `clip` `1201394245`, `transform` `2190809700`,
`layer` `2336061255`).

White-box coverage for round 8:

- `moui_sun/graphics/pixmap_blend_test.mbt` compares `Pixmap::blend_rect`
  against `Color::blend_over` for opaque and translucent sources over
  opaque, mixed-alpha, and fully transparent destinations, including
  clipped rectangles starting off-pixmap.
- `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt` checks each of
  the sixteen `fill_path` solid lerp tables against `sun_lerp_channel` at
  the coverage-scaled weight and renders a rotated translucent solid fill
  against the 4x4 reference for three alphas.

## Correctness checks

The benchmark's checksum is a tripwire, not the complete pixel proof. Before
landing a raster change, run:

```sh
moon test moui_sun/graphics moui_sun/text moui_sun/renderer --target native
moon test moui_sun_renderer --target native
moon test tests/golden --target native
```

White-box tests in `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt`
compare the SourceOver coverage shortcut against the general blend path for
opaque and non-opaque destinations, compare the scanline path fill against a
direct implementation of the former 4x4 sample loop for both fill rules and an
affine transform, and cover the round-5 sorted-crossing cursor,
inverse-transformed paint sampling, and clipped rotated solid/gradient paths.
The clipped rounded fill/stroke pixel and dirty-region checks in
`moui_sun/graphics/canvas_shape_test.mbt` complement the benchmark checksum
tripwire.

## MyGo headless CPU evidence (separate workload class)

`benchmarks/competitors/mygo/` is a standalone harness that measures
`egoist/mygo` `v1.0.0-beta.14` (tag commit
`de401c21db371f73ddabc8e84c596c78105f31ac`) through headless
`ui.Render(view, 512, 512, 1)` with `MYGO_GPU=0`, `CGO_ENABLED=0`, and
`GOTOOLCHAIN=local`. It is not a paired comparison with Sun: MyGo timings
include UI mount/layout, Painter construction, CPU rasterization, and a fresh
RGBA allocation (full headless render pipeline), while the Sun and Skia values
in `benchmarks/competitors/mygo/baseline-context.json` time renderer frame
work for a prebuilt draw-command batch. Keep the labels separate; do not pool
timings, compute ratios, or claim superiority.

Recorded 2026-12-28 (Asia/Shanghai) on Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 @ 2.30 GHz (32 logical CPUs,
virtualization `kvm`), Go `go1.27.5` (minimum `1.27.3`), harness head
`d543d44` (`wzzc-dev/mygo-bench`). Full profile: 2 warmup, 21 sample batches,
1 fresh render per sample. Two independent runs passed the deterministic
correctness gate (byte-identical repeat frames, per-scene pixel/coverage
gates, shadow blur control) and `repeat-consistency.mjs` passed all 20 checks
with identical frames, checksums, and gates. `layer` is explicitly
unavailable: beta.14 has no public full-surface layer/compositing API
equivalent to Sun's `PushLayer` stack, so no timing or checksum is invented.

| scene | run 1 median ms | run 1 p95 ms | run 2 median ms | run 2 p95 ms |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 2.393329 | 3.316129 | 2.249194 | 3.643650 |
| `rounded` | 7.214773 | 12.000023 | 3.391581 | 4.233952 |
| `gradient` | 10.116107 | 12.075977 | 8.674498 | 9.801903 |
| `shadow` | 13.681910 | 18.433416 | 14.755568 | 18.946738 |
| `text` | 1.845240 | 2.406871 | 1.685176 | 2.719160 |
| `image` | 13.065590 | 17.264204 | 10.820209 | 18.904075 |
| `clip` | 2.381299 | 3.327034 | 2.775625 | 3.332701 |
| `transform` | 8.918043 | 11.302628 | 10.950597 | 14.525590 |
| `layer` | unavailable | unavailable | unavailable | unavailable |

Raw samples are retained in
`benchmarks/competitors/mygo/evidence/run1.json` and `run2.json`; the
comparison is in `evidence/repeat-consistency.md`, and a bounded smoke run
(1 warmup, 5 samples) is in `evidence/smoke.json`. The published Sun and Skia
baselines above are separate labels only. Newer official tags beta.15–beta.17
exist after beta.14; they were not benchmarked, and no API or performance
equivalence is asserted.

## Round 12 C4: transparent offscreen pooling (reverted)

Round 12 C4 attempted bounded pooling/reuse of the transparent
offscreen canvases allocated by `push_transparent_offscreen_canvas`
for `PushLayer`, `PushFilter`, and `PushRoundedClip`. The design
keyed a two-entry FIFO pool by `(width, height)`, restored a reused
canvas to fresh-canvas state (transform, clip, damage clip,
saved-state stack, and dirty tracking reset), and zeroed exactly the
union of the dirty rects recorded when the canvas was returned, so
no unrelated pixels were ever cleared. `PopLayer`, `PopFilter`, and
`PopRoundedClip` returned their canvas through one helper that
recorded its dirty rects; canvases with a non-empty saved-state stack
were dropped instead of pooled, and `resize`/`dispose` dropped the
whole pool. The dirty-region audit from round 12 C1 was reused as the
write-path invariant: every `Canvas` write path marks the pixels it
changes (or a superset), with the single exception of
`Pixmap::blend_rect_solid`'s `sa == 0` branch, which rewrites fully
transparent destinations to zero but is unreachable from
`fill_device_rect` (guarded by `should_blend_source_color`) and so
cannot leave a non-zero pixel outside the dirty rects.

The implementation passed all correctness gates: nine white-box
tests in `renderer_offscreen_pool_wbtest.mbt` (warm-pool frames
byte-identical to cold frames, nested layer-in-filter and
consecutive layers, disjoint dirty-rect unions, empty-dirty layers,
resize invalidation, depth-3 eviction, C1 shadow `PopFilter` and
rounded-clip scene repeats), `moon test moui_sun_renderer` (213
tests) and `moon test moui_sun/graphics moui_sun/text
moui_sun/renderer` (977 tests), and all 45 Sun scene checksums
across the paired runs below were byte-identical to the round-10
baseline. It did not pass the performance gates, so the production
change was reverted in full (no pool code remains in this tree) and
only this record is kept, following the round-10 Slice B precedent.

Paired protocol (same host as rounds 6-12: Ubuntu 24.04.3 LTS,
kernel `6.8.0-147-generic`, Intel Xeon Gold 5218, 32 vCPUs, MoonBit
`0.1.20261126`, `native --release`, `--warmup 1 --samples 7
--iterations 1`, 512x512, scale 1.0; host load 6.2-13.3 over the
round, sibling agents' builds). Two pre-change runs at the PR #82
head `f83a5ab` and six post-change runs were collected; raw
artifacts are retained at `/tmp/c4-paired/` (not committed). The
pre-declared contamination rule (a Sun scene max exceeding 1.3x its
run median) excluded no run: `post1` inflated uniformly across all
samples (layer 15.51 ms, text 1.57 ms, image 7.52 ms) rather than
spiking, so it is retained in the sensitivity figures and excluded
from the clean set on the uniform-inflation rule instead (all seven
of its layer samples sit at 13.0-15.7 ms against 8.8-9.6 ms in
every other run, while its rect samples stay in range). Clean
figures pool the 2 pre runs against the 5 clean post runs.

| scene | before median ms | after median ms | MoM before -> after | before p95 ms | after p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.654 | 0.671 | 0.654 -> 0.671 (+2.62%) | 0.916 | 1.140 |
| `rounded` | 5.737 | 4.910 | 5.737 -> 4.910 (-14.40%) | 8.340 | 10.067 |
| `gradient` | 9.082 | 9.245 | 9.082 -> 9.245 (+1.80%) | 10.418 | 10.076 |
| `shadow` | 8.212 | 8.188 | 8.212 -> 8.188 (-0.29%) | 8.921 | 8.720 |
| `text` | 0.884 | 0.885 | 0.884 -> 0.885 (+0.13%) | 1.128 | 1.448 |
| `image` | 6.273 | 6.205 | 6.273 -> 6.205 (-1.09%) | 6.508 | 6.371 |
| `clip` | 2.990 | 2.903 | 2.990 -> 2.903 (-2.91%) | 3.176 | 3.166 |
| `transform` | 5.450 | 5.332 | 5.450 -> 5.332 (-2.16%) | 5.600 | 5.742 |
| `layer` | 9.217 | 9.101 | 9.217 -> 9.101 (-1.26%) | 9.782 | 9.663 |

**Acceptance verdict: C4 FAILS and is reverted.** Layer
median-of-medians improves only 1.26% (9.217 -> 9.101 ms), far
short of the >= 5% / <= 8.28 ms gate, and clean pooled layer p95
is 9.663 ms against the <= 9.0 ms gate. Pooling all six post runs
including `post1` gives layer MoM 9.170 ms (-0.51%) and pooled
p95 15.534 ms, so the verdict is insensitive to the exclusion
choice. Every non-target scene stays within +5% MoM (worst `rect`
+2.62%) and all checksums are byte-identical, but the target gate
misses, and the spec requires reverting the production change in
that case. The likely cause is that the layer scene's dirty rects
cover nearly the whole surface, so the dirty-union zeroing costs
about as much as the fresh allocation's zero fill it replaces;
revisit only with a dirty-region representation that makes the
reuse cheaper than the allocation (for example row-run dirty
records instead of rect unions).

**Honest gate status: unchanged.** No ADR 0084 gate pass, no
superiority over Skia or any competitor, and no performance
qualification is claimed; single-host evidence stays `partial`.
## Round 9: fringe-fusion and active-edge gradient path hot paths

Round 9 was measured on 2026-12-28 on the same Linux x86_64 development
host as rounds 6-8 (Ubuntu 24.04.3 LTS, kernel `6.8.0-147-generic`, Intel
Xeon Gold 5218 at 2.30 GHz, 32 online vCPUs under KVM, 62 GiB of memory,
MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, Node `v26.13.0`). The paired
protocol uses the same host and Skia package as rounds 6-8: interleaved
Sun/Skia runs (`--warmup 1 --samples 7 --iterations 1`, 512x512,
`native --release`), two pre-change runs at the PR #70 head `c806764a`
and three post-change runs from the final code `d75a24d`, raw samples
pooled per side. The paired harness itself lives on
`origin/wzzc-dev/paired-performance`; Sun runs came from this checkout
and the Skia adapter from the prebuilt `dev-6d73578a36` package
(`libskia.a` sha256
`f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).
Raw artifacts are retained at `/tmp/paired-r9-2026-12-28/pre/pre{1,2}/`
and `/tmp/paired-r9-2026-12-28/final/final{1,2,3}/` (not committed); a
fourth post run (`final4`) was also collected and is reported separately
below. Gate: Sun p95 <= 1.1x Skia p95.

The host throttles between runs: `final2`'s Sun medians rise ~2x on
`rounded`/`image`/`text` while Skia's stay flat (rounded 2.115 ms,
transform 1.611 ms), so pooled p95 over the three required post runs is
dominated by that one run. The table therefore reports both the pooled
values and the median-of-medians (median across run-level medians, the
round-8 convention); neither is hidden.

| scene | before median ms | after median ms | speedup | before p95 ms | after p95 ms | before ratio | after ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.652 | 0.753 | 0.87x | 0.667 | 1.112 | 0.714x | 1.189x |
| `rounded` | 5.676 | 5.138 | 1.10x | 5.912 | 9.289 | 2.435x | 4.349x |
| `gradient` | 9.002 | 9.566 | 0.94x | 9.616 | 9.675 | 1.607x | 1.546x |
| `shadow` | 18.528 | 18.457 | 1.00x | 19.285 | 19.117 | 0.648x | 0.592x |
| `text` | 0.843 | 0.884 | 0.95x | 1.014 | 1.559 | 0.924x | 1.085x |
| `image` | 5.996 | 6.117 | 0.98x | 6.199 | 9.230 | 0.966x | 1.407x |
| `clip` | 2.887 | 2.805 | 1.03x | 2.944 | 2.880 | 2.027x | 1.724x |
| `transform` | 5.858 | 5.392 | 1.09x | 6.452 | 6.496 | 4.129x | 4.008x |
| `layer` | 8.669 | 8.906 | 0.97x | 9.469 | 9.584 | 1.482x | 1.416x |

Median-of-medians tells the same story without the throttle outlier:
`rounded` 5.652 -> 5.141 ms (1.10x), `transform` 5.773 -> 5.397 ms
(1.07x), `rect` 0.652 -> 0.753 ms (0.87x, driven by the same `final2`
run), `gradient` 8.793 -> 9.588 ms (0.92x), `layer` 8.578 -> 8.906 ms
(0.96x), the rest within 3%. The fourth post run (`final4`, clean host)
lands at `rounded` 4.663 ms and `transform` 5.402 ms, matching
`final1`/`final3`; pooling `final1`+`final3`+`final4` gives `rounded`
4.679 ms median / 5.305 ms p95 (ratio 2.58x) and `transform` 5.444 ms
median / 6.496 ms p95 (ratio 4.16x). The `rounded` target range
4.2-5.0 ms is met in the clean runs and missed in the pooled three-run
figure only because of `final2`; the `transform` target range
4.6-5.2 ms is missed in every run (5.29-5.45 ms). These are
gap-reduction measurements, not target passes.

**Honest gate status: the ADR 0084 gate still FAILS.** Pooled post
ratios are `rect` 1.19x, `rounded` 4.35x, `gradient` 1.55x, `shadow`
0.59x, `text` 1.09x, `image` 1.41x, `clip` 1.72x, `transform` 4.01x,
and `layer` 1.42x, so `rounded`, `rect`, `gradient`, `image`, `clip`,
`transform`, and `layer` fail. The pre-change pooled ratios were
`rect` 0.71x, `rounded` 2.44x, `gradient` 1.61x, `shadow` 0.65x, `text`
0.92x, `image` 0.97x, `clip` 2.03x, `transform` 4.13x, and `layer`
1.48x. No superiority over Skia or any competitor is claimed.

The round-9 changes are:

- `rounded` (R-A): sampled corner-band rows of a solid SourceOver fill
  now fuse the sixteen-span coverage accumulation with the blend. The
  band interior keeps the existing blit / `SunSolidLerp` lookup-table
  pass; each fringe window is blended by a fused pass that recomputes
  the pixel's covered value from the band overlap plus every sample's
  contribution outside `[band_lo, band_hi)`, in the same order and
  rounding as `sun_accumulate_span_coverage` /
  `sun_accumulate_span_outside`, skipping the `cover` zero/store and
  the second `blend_coverage_row` pass. The per-pixel solid blend was
  factored out of `blend_solid_coverage_row` into
  `blend_solid_coverage_pixel`, whose `unsafe_get`/`unsafe_set` access
  stays inside the clipped bounds. `sun_rounded_rect_span_at` now
  delegates to a `SunRoundedRectSpan` built once per shape, keeping the
  exact `dx = r - (r*r - dy*dy).max(0.0).sqrt()` expression order.
  Hole (stroke) and shader rows keep the buffered path.
- `transform` (T-B, active-edge part): `fill_path` maintains a
  `SunActiveEdgeSet` across the monotonically increasing sample rows,
  admitting an edge once at its `y_min` and dropping it at its `y_max`,
  and computes crossings only for active edges through the unchanged
  `edge_crosses_ray` and `edge_intersection_x`. The insertion sort and
  NaN fallback are unchanged. The gradient-row hoist from the design
  was measured and **aborted**: it cost ~0.25 ms on `transform` versus
  the active-edge scan alone (5.55-5.62 ms hoisted vs 5.29-5.40 ms
  active-edge only, two paired runs each), below the 5% guardrail, so
  it was reverted rather than shipped.

Sun-only pre/post check (`tests/cpu_bench`, `native --release`,
`--warmup 1 --samples 7 --iterations 1`): `rounded` 5.520 -> 4.699 ms
median, `transform` 5.879 -> 5.704 ms median, all nine Sun checksums
identical. The paired pre/post runs confirm all 18 Sun and 18 Skia
checksums are byte-identical (Sun: `rect` `fnv1a32:1441775045`,
`rounded` `fnv1a32:4159197229`, `gradient` `fnv1a32:1248592228`,
`shadow` `fnv1a32:1010380470`, `text` `fnv1a32:3370805912`, `image`
`fnv1a32:2153114261`, `clip` `fnv1a32:753448133`, `transform`
`fnv1a32:1044765007`, `layer` `fnv1a32:1582491690`; Skia: `rect`
`1614474181`, `rounded` `3405860623`, `gradient` `2385483372`,
`shadow` `3664301760`, `text` `2202395925`, `image` `3884442885`,
`clip` `1201394245`, `transform` `2190809700`, `layer`
`2336061255`).

White-box coverage for round 9:

- `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt` compares the
  fused fringe row against the zero/accumulate/blend cover-buffer
  reference for alphas 0.85/0.9 and radii 10/14/18/22 over opaque,
  mixed-alpha, and transparent destinations, including the two fringe
  windows the production path actually receives; compares the
  active-edge set against the full scan for rotated rounded-rect paths
  and both fill rules at boundary rows; and checks rotated gradient
  fills against the 4x4 reference for Clamp/Repeat/Mirror/Decal.

## Round 10: row-stepped rotated gradients (Slice A only; Slice B rejected)

Round 10 was measured on 2026-12-28 on the same Linux x86_64
development host as rounds 6-9 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, Node
`v26.13.0`), with the same interleaved paired protocol
(`--warmup 1 --samples 7 --iterations 1`, 512x512, `native --release`)
and the same Skia package (`dev-6d73578a36`, `libskia.a` sha256
`f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).
Two pre-change runs at the PR #78 head `16fa81f` and four post-change
runs from the final Slice-A-only code `56c4766` were collected; raw
artifacts are retained at `/tmp/paired-r10-2026-12-28/pre/pre{1,2}/`
and `/tmp/paired-r10-2026-12-28/post/final{1,2,3,4}/` (not committed).
The host was under sustained load (~7-8 average over 32 vCPUs from
sibling agents' `moonc` builds) for the whole round, so absolute
values run higher than the round-9 clean runs; the interleaved
protocol absorbs drift symmetrically (Skia medians stay flat across
runs), and both pooled and contamination-aware figures are reported
below.

Slice A (retained): `Canvas::fill_path` now precomputes the
inverse-transformed user-space coordinates once per device row and
steps them by `(inverse.a, inverse.c)`, re-anchoring with
`Transform::apply` every 32 pixels and after any coverage gap, then
samples through the exact `t` expression of
`SunLinearGradientSampler::sample` (factored as `sample_mapped`).
Only the plain linear-gradient fast path under SourceOver qualifies;
every other paint keeps `PaintSampler::sample`. `t` is never
accumulated, so the row stays bit-identical to per-pixel inverse
mapping.

Slice B (rejected, reverted in `56c4766`): the fused gradient
corner-band row (sixteen-span coverage accumulation fused with
`blend_linear_gradient_pixel`, following the solid fringe-fusion
pattern) measured +1.3%, +5.5%, and +11.1% on three back-to-back
HEAD-vs-baseline gradient runs (median-of-medians 8.62 vs 8.95 ms,
3.8%) after the band-interior sample-scan fix, below the 5%
guardrail, so it was reverted following the round-9 hoist precedent.
Slice C was not attempted in this PR.

| scene | before median ms | after median ms | speedup | before p95 ms | after p95 ms | before ratio | after ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.667 | 0.580 | 1.15x | 0.750 | 1.013 | 0.80x | 1.05x |
| `rounded` | 4.658 | 4.761 | 0.98x | 5.359 | 10.129 | 2.21x | 4.81x |
| `gradient` | 9.045 | 8.928 | 1.01x | 9.360 | 9.364 | 1.61x | 1.50x |
| `shadow` | 18.479 | 17.418 | 1.06x | 21.559 | 18.078 | 0.72x | 0.58x |
| `text` | 0.885 | 0.840 | 1.05x | 1.143 | 0.980 | 1.03x | 0.88x |
| `image` | 6.213 | 5.995 | 1.04x | 8.804 | 6.255 | 1.45x | 0.68x |
| `clip` | 3.010 | 2.852 | 1.06x | 3.571 | 2.907 | 2.48x | 1.52x |
| `transform` | 5.398 | 5.116 | 1.06x | 6.067 | 5.464 | 3.95x | 3.43x |
| `layer` | 8.787 | 8.795 | 1.00x | 10.544 | 10.270 | 1.63x | 1.54x |

The table pools the two pre runs against the three clean post runs
(`final2`+`final3`+`final4`, n=21 per side); `final1` is retained
and reported separately below, not deleted. Median-of-medians
(before -> clean after): `transform` 5.396 -> 5.110 ms (1.06x),
`gradient` 9.041 -> 8.911 ms (1.01x), `rect` 0.667 -> 0.557 ms,
`shadow` 18.388 -> 17.400 ms, `text` 0.875 -> 0.840 ms, `image`
6.361 -> 5.997 ms, `clip` 3.161 -> 2.868 ms, `rounded` 4.650 ->
4.795 ms, `layer` 8.892 -> 8.708 ms. Pooling all four post runs
gives `transform` 5.153 ms median / 6.358 ms p95 (ratio 3.99x) and
`gradient` 9.041 ms median / 10.702 ms p95 (ratio 1.71x), dominated
by `final1`'s host-inflated maxima (transform p95 8.21 ms, gradient
p95 10.98 ms, with Skia medians flat in the same run).

**Honest gate status: the ADR 0084 gate still FAILS, and the round
targets are only partly met.** The clean pooled `transform` p95 of
5.46 ms meets the <=6.0 ms target and the median-of-medians improves
5.4%, but the `gradient` p95 (9.36 ms) misses the <=9.2 ms target
and its median is unchanged (Slice B rejected), so the gradient
goal is not met. Clean pooled ratios fail for `rounded` (4.81x),
`gradient` (1.50x), `clip` (1.52x), `transform` (3.43x), and
`layer` (1.54x); `rect` (1.05x), `shadow` (0.58x), `text` (0.88x),
and `image` (0.68x) pass. No 1.1x gate pass and no superiority over
Skia or any competitor is claimed.

All 18 Sun and 18 Skia checksums are byte-identical to the round-9
baseline across every pre and post run (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

White-box coverage for round 10:

- `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt` checks
  rotated gradient fills against the per-pixel `Transform::apply`
  4x4 reference over 220-pixel rows and across coverage gaps for all
  four spreads (Clamp/Repeat/Mirror/Decal), and checks the stepped
  `sample_mapped` colours against `PaintSampler::sample` on 200-pixel
  rows. The Slice B fused-row tests (radii 10/14/18/22 against the
  cover-buffer reference) were removed with the rejected slice.

## Round 11: sorted-cursor interior 4x decision in `fill_path` (R1.2)

Round 11 was measured on 2026-12-28 on the same Linux x86_64
development host as rounds 6-10 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, Node
`v26.13.0`), with the same interleaved paired protocol
(`--warmup 1 --samples 7 --iterations 1`, 512x512, `native --release`)
and the same Skia package (`dev-6d73578a36`, `libskia.a` sha256
`f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).
The paired harness is the `wzzc-dev/paired-performance` branch's
`benchmarks/paired/lab/run-paired.mjs`, copied read-only into
`/tmp/r12-stage` with only the repository root and Skia adapter
directory made overridable; the sibling MoUI checkout was never
mutated. Four pre-change runs at the PR #79 head `20050b08` and five
post-change runs from the R1.2 candidate were collected; raw
artifacts are retained at `/tmp/paired-r11/{pre,post}/`
(not committed). Host load averaged ~9-10 over 32 vCPUs for the whole
round (recorded in `load_*.txt` beside each run), so absolute values
run higher than the round-10 clean runs; the interleaved protocol
absorbs drift symmetrically (Skia medians stay flat across runs, e.g.
`transform` 1.498-1.521 ms and `text` 1.020-1.062 ms on both sides).

R1.2 (retained): `sun_coverage_rows_contain_sorted` now pre-advances
the cursor past crossings `<= x + 0.125` (the first 4x4 sample). If
the next crossing is strictly beyond the last sample `x + 0.875` (or
none remains), the cursor cannot move for the other three samples, so
the even-odd parity or suffix-winding decision is evaluated once and
`covered` grows by 4 (or 0) instead of re-deciding per sample.
Otherwise the per-sample loop runs unchanged, and `row_cursor[sy]`
is written back exactly as before. The guard is only entered inside
`sun_coverage_rows_contain_sorted` (the non-`row_fallback` path), and
the strict `>` keeps a crossing exactly on the last sample in the old
loop, so the decision and the write-back are byte-identical.

| scene | before median ms | after median ms | speedup | before p95 ms | after p95 ms | before ratio | after ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.540 | 0.547 | 0.99x | 0.558 | 0.606 | 0.39x | 0.42x |
| `rounded` | 4.784 | 4.711 | 1.02x | 5.787 | 7.182 | 1.74x | 2.31x |
| `gradient` | 8.990 | 9.095 | 0.99x | 10.479 | 10.904 | 1.18x | 1.18x |
| `shadow` | 17.902 | 17.998 | 0.99x | 20.808 | 18.627 | 0.72x | 0.62x |
| `text` | 0.876 | 1.427 | 0.61x | 1.313 | 1.585 | 1.21x | 1.46x |
| `image` | 6.137 | 5.956 | 1.03x | 12.749 | 7.566 | 1.93x | 1.22x |
| `clip` | 2.873 | 2.819 | 1.02x | 3.086 | 2.968 | 2.11x | 1.96x |
| `transform` | 5.123 | 4.115 | 1.25x | 5.237 | 4.441 | 3.46x | 2.87x |
| `layer` | 8.661 | 8.777 | 0.99x | 8.775 | 15.135 | 1.35x | 2.31x |

The table pools the three clean pre runs (`pre2`+`pre3`+`pre4`,
n=21 per side) against the three clean post runs (`post3`+`post4`+
`post5`, n=21 per side), following the pre-declared contamination
rule (a run is excluded only when a Sun scene's max exceeds 1.3x its
run median while Skia medians stay flat, with host load recorded).
`pre1` is retained and reported separately below: its `rounded`
max/median was 1.34x (6.153 vs 4.583 ms) with Skia medians flat,
and its `transform` median (7.054 ms) was inflated by the same load
spike. `post1` and `post2` are likewise retained and reported
separately: both were taken under the same sustained load spike that
inflated `rect` (1.005/0.979 ms vs 0.53-0.55 ms in every clean run)
and `rounded` (10.056/9.146 ms vs 4.68-4.77 ms in every clean run)
uniformly across all seven samples, while Skia medians stayed flat
(`rounded` 2.879/2.051 ms, `rect` 0.721/0.550 ms). The pooled clean
figures are the symmetric counterpart of the round-10 clean pool;
pooling all four pre and five post runs instead gives `transform`
5.137 ms median / 8.254 ms p95 (MoM 5.137 ms) before and 4.130 ms
median / 4.602 ms p95 (MoM 4.133 ms) after, and every other scene
within the same few percent.

Median-of-medians (clean before -> clean after): `transform` 5.134
-> 4.105 ms (1.25x, a 20.0% improvement, exceeding the 5% target of
<=4.85 ms), `clip` 2.887 -> 2.829 ms, `rounded` 4.790 -> 4.710 ms,
`shadow` 17.902 -> 17.790 ms, `image` 6.035 -> 5.956 ms, `rect`
0.540 -> 0.542 ms, `gradient` 8.998 -> 9.016 ms, and `layer` 8.686
-> 8.829 ms. Clean pooled `transform` p95 of 4.44 ms stays within
the <=6.0 ms target. No scene's clean median-of-medians regresses
by more than 5% except `text` (0.847 -> 1.432 ms, +69.1% on the
clean pool), which is a host-load artifact, not a code effect: the
`text` scene renders only glyph-mask fills through `fill_rect` on
axis-aligned integer rectangles, which never call
`sun_coverage_rows_contain_sorted`, and the same uniform level
shift appears at the unmodified base `20050b08` (`pre4` text
median 1.284 ms, all seven samples 1.258-1.530 ms, while every
other scene in that run matched the clean pool). The `text` level
is bimodal on this host (0.82-0.96 ms in low runs, 1.28-1.44 ms in
high runs, on both sides of the change); the clean pool happens to
pair two high post runs against one high pre run, so the pooled
`text` median and ratio move without any change to the text path.
All other scenes stay within +/-2% on median-of-medians, and the
all-runs pool shows the same picture (`text` 0.847 -> 0.955 ms
across all nine runs, driven by the same bimodality).

**Honest gate status: the ADR 0084 gate still FAILS, and no
superiority over Skia or any competitor is claimed.** Clean pooled
ratios fail for `rounded` (2.31x), `gradient` (1.18x), `clip`
(1.96x), `transform` (2.87x), `layer` (2.31x), and `text` (1.46x,
host artifact as above); `rect` (0.42x), `shadow` (0.62x), and
`image` (1.22x) pass. R1.2 closes a real `transform` gap (20% on
median-of-medians, p95 5.24 -> 4.44 ms) but does not bring any
scene within the 1.1x gate.

All 18 Sun and 18 Skia checksums are byte-identical to the round-10
baseline across every pre and post run (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

White-box coverage for round 11:

- `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt` compares
  `sun_coverage_rows_contain_sorted` against the unsorted reference
  `sun_coverage_rows_contain` exhaustively over synthetic crossing
  sets with crossings exactly on every sample boundary
  (`x + 0.125`/`x + 0.375`/`x + 0.625`/`x + 0.875`), strictly
  interior crossings, duplicate crossings, empty crossing lists,
  large x offsets, and both fill rules, resetting `row_cursor`
  between pixels exactly as `fill_path` does. Rotated rounded-rect
  fills at five angles and three radii are checked pixel-for-pixel
  against the 4x4 per-sample reference for both fill rules.
## Round 11 (R1.3): clip-collapsed uniform-span pre-check

Round 11 (R1.3 only) was measured on 2026-12-28 on the same Linux
x86_64 development host as rounds 6-10 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, Node
`v26.13.0`), with the same interleaved paired protocol
(`--warmup 1 --samples 7 --iterations 1`, 512x512, `native --release`)
and the same Skia package (`dev-6d73578a36`, `libskia.a` sha256
`f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).
Two pre-change runs at the PR #79 head `20050b0` and three
post-change runs from the candidate head `bb1f552` were collected;
raw artifacts are retained at
`/tmp/paired-r11-2026-12-28/pre/pre{1,2}/` and
`/tmp/paired-r11-2026-12-28/post/final{1,2,3}/` (not committed).
The host was under sustained load (load average ~10 over 32 vCPUs
throughout the round), so absolute values run higher than the
round-10 clean pool; the interleaved protocol absorbs drift
symmetrically (Skia medians stay flat across runs), and both pooled
and contamination-aware figures are reported below.

R1.3: when a solid, hole-free, integer-bounded rounded-rect row is
wider than both clip edges by its clamped radius
(`x0 + radius_max <= clip_left` and `x1 - radius_max >= clip_right`),
every sub-scanline's span collapses to `(clip_left, clip_right)`, so
`fill_span_shape` skips the 16-sample `span_at` loop and calls the
existing `fill_solid_span_row` directly, evaluated once per shape
(not per row). Fractional bounds, holes, and non-solid paints keep
the generic sampled path. No arithmetic is reordered and the same
row function runs on the same span, so the frames are
byte-identical.

| scene | before median ms | after median ms | speedup | before p95 ms | after p95 ms | before ratio | after ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.548 | 0.571 | 0.96x | 0.584 | 1.082 | 0.57x | 1.07x |
| `rounded` | 4.783 | 4.698 | 1.02x | 4.945 | 9.724 | 2.32x | 2.67x |
| `gradient` | 8.965 | 8.972 | 1.00x | 9.152 | 9.682 | 1.29x | 1.22x |
| `shadow` | 17.834 | 17.543 | 1.02x | 18.596 | 18.589 | 0.62x | 0.58x |
| `text` | 0.857 | 0.847 | 1.01x | 1.024 | 1.094 | 0.99x | 0.99x |
| `image` | 6.161 | 6.010 | 1.03x | 7.050 | 6.153 | 0.83x | 0.98x |
| `clip` | 2.943 | 1.478 | 1.99x | 3.694 | 1.543 | 2.53x | 1.03x |
| `transform` | 5.283 | 5.319 | 0.99x | 5.598 | 5.458 | 3.67x | 3.52x |
| `layer` | 9.077 | 8.930 | 1.02x | 12.978 | 9.133 | 1.92x | 1.32x |

The table pools the two pre runs against the three post runs
(n=14 pre, n=21 post per side); ratios are pooled Sun p95 / pooled
Skia p95. Median-of-medians (before -> after): `clip` 2.985 ->
1.478 ms (50.5% better; target was <=2.725 ms), `rect` 0.550 ->
0.569 ms, `rounded` 4.786 -> 4.685 ms, `gradient` 8.969 -> 8.863 ms,
`shadow` 17.795 -> 17.687 ms, `text` 0.851 -> 0.863 ms, `image`
6.119 -> 6.008 ms, `transform` 5.283 -> 5.339 ms, `layer` 9.094 ->
8.895 ms. The pooled `clip` p95 of 1.543 ms meets the <=2.80 ms
target. Every non-target scene's median-of-medians stays within 5%
of its pre-change value; the worst is `transform` at +1.1% (its
trigger is false without a tight clip).

**Contamination, disclosed not deleted:** `final3` is host-inflated
on the Sun side only (all seven `rect` samples ~1.05-1.09 ms and
all seven `rounded` samples ~9.5-9.8 ms, while Skia's medians in
the same run are flat: `rect` 0.551, `rounded` 1.985,
`transform` 1.526 ms). No run meets the pre-declared exclusion
rule (Skia medians flat while a Sun scene's max exceeds 1.3x its
run median: the only candidates are `pre2` `layer` 1.42x and
`final3` `text` 1.73x, both single-sample outliers in otherwise
normal runs), so all five runs stay in the pooled figures above.
Excluding `final3` only for the pooled p95 (retained, reported
here) gives `rect` 0.616 ms, `rounded` 4.936 ms, and `clip`
1.585 ms; `clip` is unaffected either way.

**Honest gate status: the ADR 0084 gate still FAILS, and no
superiority over Skia or any competitor is claimed.** Pooled
post-change ratios fail for `rounded` (2.67x), `gradient` (1.22x),
`transform` (3.52x), and `layer` (1.32x); `rect` (1.07x),
`shadow` (0.58x), `text` (0.99x), `image` (0.98x), and `clip`
(1.03x) pass. R1.3 closes the `clip` gap on this host but does not
pass the 1.1x gate.

All 18 Sun and 18 Skia checksums are byte-identical to the round-10
baseline across every pre and post run (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

White-box coverage for R1.3:

- `moui_sun/graphics/canvas_shape_clip_collapsed_wbtest.mbt`
  compares the fast path against the generic sampled path
  pixel-for-pixel (and on dirty bounds) for equality at
  `x0 + r == clip_left`, one-pixel misses on each side, fractional
  `y0`/`y1`, a hole, a gradient paint, and the clamped effective
  radius, and counts `span_at` calls to prove the loop is skipped
  (0 calls) exactly when the pre-check fires and taken when it
  falls back.
- `moui_sun/graphics/canvas_shape_test.mbt` repeats the
  equality/miss/fractional and hole cases through the public
  `fill_rounded_rect` / `stroke_rounded_rect` entry points.



## Round 12 C3: sampled-row fringe monotone break (rejected, rolled back)

Round 12 C3 was measured on 2026-12-28 on the same Linux x86_64
development host as rounds 6-10 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, Node
`v26.13.0`), with the same interleaved paired protocol
(`--warmup 1 --samples 7 --iterations 1`, 512x512, `native --release`)
and the same Skia package (`dev-6d73578a36`, `libskia.a` sha256
`f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).
Two pre-change runs at the PR #79 head `20050b08e8abe99c8f3e13c19b67876b89591e9e`
and three post-change runs from the C3 commit `afbfeace776673b6345fc242fb4b3c790f6c0bb4`
were collected; raw artifacts are retained at
`/tmp/paired-r12-c3/pre/{pre1,pre2}/` and `/tmp/paired-r12-c3/post/{post1,post2,post3}/`
(not committed). The host was under sustained load (1-minute load
average 9.2-11.5 over 32 vCPUs) for the whole round, so absolute
values run higher than the round-10 clean runs; the interleaved
protocol absorbs drift symmetrically (Skia medians stay flat across
runs, except `gradient` in `pre2` where both sides are host-inflated).

C3 (rejected, reverted): `Canvas::blend_solid_fringe_row` simplified
the band-constant piece bounds when `band_ok` and broke the sample
scan on a side whose edge contracted monotonically toward its band
edge. The implementation was byte-identical in every focused and
broad gate (see below), but `rounded` median-of-medians improved
only 4.21% (5.288 -> 5.065 ms), below the 5% acceptance threshold
(target <= 4.56 ms against the round-10 baseline of 4.80 ms), so the
slice was rolled back before any PR was opened. No superiority or
ADR 0084 1.1x gate claim is made.

| scene | before median-of-medians ms | after median-of-medians ms | delta |
| --- | ---: | ---: | ---: |
| `rect` | 0.569 | 0.566 | -0.44% |
| `rounded` | 5.288 | 5.065 | -4.21% |
| `gradient` | 9.451 | 9.530 | +0.83% |
| `shadow` | 18.802 | 18.106 | -3.70% |
| `text` | 0.902 | 0.845 | -6.30% |
| `image` | 6.115 | 6.003 | -1.83% |
| `clip` | 2.964 | 2.841 | -4.14% |
| `transform` | 5.308 | 5.290 | -0.34% |
| `layer` | 9.061 | 8.742 | -3.52% |

Per-run Sun medians (ms): pre1 `rounded` 5.271, `gradient` 9.541,
`text` 0.855; pre2 `rounded` 5.306, `gradient` 9.362, `text` 0.949;
post1 `rounded` 4.925, `gradient` 9.666, `text` 0.836; post2
`rounded` 5.065, `gradient` 8.968, `text` 1.388; post3 `rounded`
5.254, `gradient` 9.530, `text` 0.845. Pooled Sun p95 (all runs):
`rect` 0.938 ms, `rounded` 7.955 ms, `gradient` 10.508 ms, `shadow`
20.165 ms, `text` 1.426 ms, `image` 9.022 ms, `clip` 3.028 ms,
`transform` 5.579 ms, `layer` 9.494 ms; pooled Skia p95 (all five
runs): `rect` 0.969 ms, `rounded` 2.796 ms, `gradient` 9.861 ms,
`shadow` 34.841 ms, `text` 1.250 ms, `image` 6.561 ms, `clip` 1.566 ms,
`transform` 1.729 ms, `layer` 6.805 ms. Contamination was disclosed
per the pre-declared rule: `pre1` `text` (max 1.40x run median),
`post2` `rect` (1.66x), `post3` `rounded` (1.71x) and `post3` `text`
(1.52x) exceed 1.3x their run median with Skia medians flat; the
affected runs are retained above and no exclusion changes the
verdict (dropping `post3` whole-run gives `rounded` 5.288 ->
4.995 ms, -5.54%, but `text` +23.29% and `image` +11.34%, so that
pooling is not clean either and was not used). The post2 `text`
and `image` runs are uniformly slow across all seven samples, not
single-sample spikes, which is host noise rather than a C3 effect
(C3 touches only the solid fringe row).

**Honest gate status: the ADR 0084 gate still FAILS, and the C3
target is not met.** Pooled Sun/Skia p95 ratios (all five runs) are
`rect` 0.97x, `rounded` 2.84x, `gradient` 1.07x, `shadow` 0.58x,
`text` 1.14x, `image` 1.38x, `clip` 1.93x, `transform` 3.23x, and
`layer` 1.40x, so `rounded`, `text`, `image`, `clip`, `transform`,
and `layer` fail; no 1.1x gate pass and no superiority over Skia or
any competitor is claimed. Every non-target scene median-of-medians
stays within +5% (worst is `gradient` at +0.83%), but the target
scene misses its 5% guardrail, so the slice is rejected.

All 18 Sun and 18 Skia checksums are byte-identical to the round-10
baseline across every pre and post run (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

Correctness evidence for the rejected C3 commit `afbfeac`:

- `moon test moui_sun/graphics moui_sun/text moui_sun/renderer
  --target native`: 977 passed.
- `moon test moui_sun_renderer --target native`: 193 passed.
- `moon test tests/golden --target native`: 4 passed.
- `moon fmt --check` and `node --test
  scripts/check-sibling-mo-ui.test.mjs`: passed; the sibling guard
  against `/home/chuang/Code/MoUI` reports the pinned commit
  `47f71a7416b986ee7f5413a82f92ee6c88c28a1b` present with HEAD drift
  (pre-existing, non-strict warning; MoUI was not modified).

White-box coverage for the rejected C3: the fringe row was compared
against the cover-buffer reference for radii 10/14/18/22, integer
and fractional shape origins, top and bottom corner rows, and the
bench alphas 216/230, plus synthetic monotone, expanding,
non-monotone, repeated, band-edge-equality, one-pixel-outside-band,
non-`band_ok`, and zero-weight cases; stroked rings (holes) kept the
buffered path. The implementation and its tests were reverted in
full; the branch returns to the PR #79 head `20050b08`.

Retarget notes (2026-12-29): PR #79 was merged into `main` as
`3476f9b8fea7692d1db182e6f07ef82b140445ea` (squash), so this
docs-only rejection record was rebased onto fresh `origin/main`
(`3476f9b`) and PR #83 was retargeted from
`wzzc-dev/sun-cpu-perf-10` to `main`. PR #81 (Round 11 R1.2) was
then merged into `main` as `829040b56d2e044a3d038a954aec28aea89a63e8`
(squash), so the record was rebased again onto fresh `origin/main`
(`829040b`), preserving both the Round 11 R1.2 section above and
this C3 section in full. R1.3 (PR #80, clip-collapsed uniform-span
pre-check) has since been merged into `main` as
`06575cd5b6647f138e292c21ef67a954ce3a6b46` and its
Round 11 (R1.3) section is preserved above. The C3 implementation and its tests remain reverted in
full; this section records the rejection only, with no superiority
or ADR 0084 gate claim.
## Round 12 C1: content-bounding-box `PopFilter` blur (merged-main base)

Round 12 C1 was re-measured on 2026-12-28 on the merged-main base
`840b906359a40639a23eaf4d69ed105078522139` (PRs #42/#44/#47 merged;
the earlier PR #79 stack base `20050b08` was never merged, so the
Round-12 evidence recorded against it is superseded). Host: Linux
x86_64, Ubuntu 24.04.3 LTS, kernel `6.8.0-147-generic`, Intel Xeon
Gold 5218 at 2.30 GHz, 32 online vCPUs under KVM, MoonBit
`0.1.20261126`, Node `v26.13.0`; same interleaved paired protocol
(`--warmup 1 --samples 7 --iterations 1`, 512x512,
`native --release`) and the same Skia package (`dev-6d73578a36`,
`libskia.a` sha256
`f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).
Pre-change head `840b906`; post-change head `8f2674e` (C1 crop
`fda183b` plus the offscreen dirty-mark fix). Raw artifacts are
retained at `/tmp/c1-main/{pre,post}/` (not committed).

Host load averaged 10.5-12.8 throughout this batch (sibling `moonc`
builds), higher than the earlier base's batch; every scene's absolute
values run higher than the Round-10 batch (e.g. `rect` ~1.9 ms vs
0.54 ms) while Skia medians stay flat, so the paired relative figures
below are the meaningful comparison. Three pre runs and four post
runs were collected. Runs with a Sun scene max above 1.3x its run
median (pre `paired2` gradient 1.76x, pre `paired3` text 1.74x, post
`paired1` rounded 1.94x/layer 1.42x, post `paired3` text 1.44x/clip
1.37x) are retained and listed; the all-runs pool is primary and the
flag-free subset (pre `paired1`, post `paired2`+`paired4`) agrees.

C1 crops the `PopFilter` layer pixmap to the dirty region inflated
by `3 * r` (device-space radius, truncated the same way
`sun_box_blur_pixmap` truncates it), runs the existing six box
passes on the crop, and composites the blurred crop at the crop
origin. The crop applies only when the dirty region is non-empty,
the truncated radius is at least 1, and the expanded area is at most
60% of the layer area (exact integer test
`5 * crop_area <= 3 * layer_area`); every other case keeps the
full-pixmap blur plus composite path unchanged. Non-Blur filters are
unchanged.

Merged-main re-audit: every `Canvas` write path gates dirty marking
on the same predicate that writes (or marks a superset). The #47
`outer_uniform` clip-collapsed path delegates to
`fill_solid_span_row`/`blend_coverage_row`, both of which mark per
row from their own write predicates; `fill_solid_span_row`'s lerp
interior walk marks `[lo, hi)` whenever `lerp` is present (guaranteed
non-zero translucent SourceOver) and non-opaque destinations fall
back to `fill_solid_span_pixel`'s return value. One merged-main
defect was found and fixed: `push_transparent_offscreen_canvas`
clears the filter canvas, and `Canvas::clear` marks the whole
surface dirty, so `PopFilter` always saw full-surface bounds and the
60% trigger never fired. The fix drops that initialization mark with
`clear_dirty_region()` after the transparent clear; a discriminating
test fails without it. `update_cached_layer` keeps its own clear
marking (no `PopFilter` crop there).

| scene | before median ms | after median ms | MoM before -> after | before p95 ms | after p95 ms |
| --- | ---: | ---: | --- | ---: | ---: |
| `rect` | 3.069 | 1.924 | 3.069 -> 1.924 (-37.30%) | 3.280 | 3.446 |
| `rounded` | 6.177 | 6.238 | 6.177 -> 6.238 (+1.00%) | 7.804 | 12.502 |
| `gradient` | 9.157 | 9.213 | 9.157 -> 9.213 (+0.61%) | 18.116 | 9.657 |
| `shadow` | 22.020 | 11.957 | 22.020 -> 11.957 (-45.70%) | 22.814 | 12.438 |
| `text` | 3.386 | 3.368 | 3.386 -> 3.368 (-0.53%) | 5.855 | 6.632 |
| `image` | 6.028 | 5.950 | 6.028 -> 5.950 (-1.29%) | 6.266 | 6.268 |
| `clip` | 2.845 | 2.832 | 2.845 -> 2.832 (-0.48%) | 3.068 | 3.499 |
| `transform` | 6.362 | 6.583 | 6.362 -> 6.583 (+3.47%) | 7.161 | 7.204 |
| `layer` | 12.879 | 13.341 | 12.879 -> 13.341 (+3.58%) | 13.461 | 16.962 |

The table pools all 3 pre runs (n=21) against all 4 post runs
(n=28); the p95 column is the pooled nearest-rank p95. Shadow pooled
median 22.020 -> 11.978 ms, pooled p95 22.814 -> 12.438 ms. The
flag-free subset gives the same shadow result (22.020 -> 11.939 ms,
pooled p95 25.261 -> 12.342 ms). The pooled shadow p95 misses the
12.0 ms target by 3.7% on this heavily loaded host; every post
shadow sample sits in 11.83-12.45 ms (no outliers), so this is host
elevation, not a crop regression. The relative gates pass
decisively: shadow median-of-medians improves 45.70% (far beyond the
>= 5% requirement and the <= 11 ms expectation at the old base's
faster host state) and every non-target scene is within +3.58%.

**Honest gate status: the ADR 0084 Sun-vs-Skia gate still FAILS.**
Post pooled p95 ratios: `rect` ~1.6x, `rounded` ~3.1x, `gradient`
~1.9x, `shadow` ~0.42x pass, `text` ~2.5x, `image` ~1.0x,
`clip` ~1.9x, `transform` ~4.1x, `layer` ~2.1x. C1 improves only
the already-passing `shadow` scene. No 1.1x gate pass, no superiority
over Skia or any competitor, and no ADR 0084 claim is made.
Hardware GPU/Metal, physical-device, and competitor-parity evidence
remain partial/unknown.

All 18 Sun and 18 Skia checksums are byte-identical to the
Round-10 baseline across all 7 runs (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

White-box coverage for round 12 C1 (merged-main base):

- `moui_sun_renderer/renderer_blur_crop_wbtest.mbt` checks
  full-pixmap vs expanded-crop blur/composite byte-identity on the
  shadow benchmark geometry for radii 1/2/8/14, on a 128x128
  scene with content touching every edge, and on a 32x32 corner
  scene; trigger boundaries (empty dirty region, zero and sub-1
  radius, area above 60%, exactly-60% inclusive, `3*r` expansion,
  truncation, and clamping); end-to-end `PopFilter` identity at
  scale 1 and 2, empty scope, zero radius, nested layer + filter,
  non-Blur Brightness fallback; and that a freshly pushed filter
  canvas starts with an empty dirty region.
- `moui_sun/graphics/canvas_dirty_audit_test.mbt` covers the
  pre-work audit on merged main: fills, paths, strokes, gradients
  under transforms, images, pixmaps, text masks, zero-weight
  writes (transparent fill, zero-opacity paint, Destination blend),
  clips, negative coordinates, `draw_pixel`, and `clear`, plus the
  #47 clip-collapsed `outer_uniform` rounded fill and translucent
  rounded fill interior/fringe marking.

## Round 13 C5: gradient straight-row run emission (rejected, rolled back)

Round 13 C5 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-12 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, Node
`v26.13.0`), with the same interleaved paired protocol
(`--warmup 1 --samples 7 --iterations 1`, 512x512, `native --release`)
and the same pinned Skia package (`dev-6d73578a36`, `libskia.a`
sha256 `f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).
Two pre-change runs at the exact `origin/main` base
`1911686c965bd2c03ea2ab78d942b35b5059d360` and three post-change
runs from the C5 commit `6e362a24f033a910df2017766fd82b27dfc75032`
(rejected C5 attempt; base `1911686c965bd2c03ea2ab78d942b35b5059d360`,
rebased onto the newest `origin/main` `9fe338530d4026b1c8bc58a8f7d851382a1f3eb6`
for this docs-only record) were collected; raw artifacts are retained at
`/tmp/paired-r13-c5/pre/{pre1,pre2}/` and
`/tmp/paired-r13-c5/post4/{post1,post2,post3}/` (not committed).
Host load was quiet (1-minute load average 1.93-3.83 over 32 vCPUs)
throughout.

C5 (rejected, reverted): `Canvas::blend_linear_gradient_span_row`
emitted its fully opaque interior as runs of one exact
`(red, green, blue)` tuple via `unsafe_set`, gated on a fully opaque
gradient, opaque destination, and non-degenerate gradient vector,
with every run boundary verified against the exact per-pixel
channel expressions at `boundary - 1` and `boundary` and the
per-pixel path as the fallback on any doubt. The implementation was
byte-identical in every correctness gate (see below), but the
`gradient` median-of-medians regressed 262.30% (9.251 -> 33.515 ms),
far above the 5% improvement the acceptance required, so the
production change was rolled back before any PR was opened and this
section is docs-only. No superiority or ADR 0084 1.1x gate claim is
made.

| scene | before median-of-medians ms | after median-of-medians ms | delta |
| --- | ---: | ---: | ---: |
| `rect` | 0.938 | 0.560 | -40.31% |
| `rounded` | 4.756 | 4.944 | +3.95% |
| `gradient` | 9.251 | 33.515 | +262.30% |
| `shadow` | 8.299 | 8.056 | -2.93% |
| `text` | 0.889 | 0.871 | -2.04% |
| `image` | 6.068 | 5.890 | -2.94% |
| `clip` | 1.447 | 1.483 | +2.54% |
| `transform` | 4.358 | 4.110 | -5.69% |
| `layer` | 8.784 | 8.650 | -1.53% |

Per-run Sun medians (ms): pre1 `gradient` 9.390, `layer` 8.614;
pre2 `gradient` 9.112, `layer` 8.955; post1 `gradient` 33.021,
`layer` 8.680; post2 `gradient` 34.196, `layer` 8.650; post3
`gradient` 33.515, `layer` 8.601. Pooled Sun p95 (pre 14 samples,
post 21 samples): `rect` 1.240 -> 0.661 ms, `rounded` 9.454 ->
5.237 ms, `gradient` 9.637 -> 34.728 ms, `shadow` 8.610 -> 8.246 ms,
`text` 1.105 -> 1.038 ms, `image` 6.272 -> 6.040 ms, `clip` 1.517
-> 1.543 ms, `transform` 4.833 -> 4.208 ms, `layer` 9.910 -> 9.716
ms. The clean pooled `gradient` p95 of 34.728 ms misses the 9.2 ms
acceptance ceiling; every non-target median and `layer` stayed
within +5% of the pre-change median-of-medians, and the ADR 0084
gate itself still fails (pooled post `gradient` Sun/Skia p95 ratio
remains above 1.1x, as does `rounded`).

Why it lost: run length is too short for the mandated verification
to pay. Across the four diagonal cards the exact tuple changes
every 1.75 px on average (59,536 interior pixels, 34,106 runs), and
the eight bars average 1.65 px. Verifying a run requires evaluating
the exact per-pixel channel expressions at `boundary - 1` and
`boundary`, i.e. at least two exact tuple evaluations per run, plus
a breakpoint predictor and a destination-alpha pre-scan per row.
At an average run length below 2 px, the verification alone costs
as much as the per-pixel work it was meant to skip, and the
predictor's per-run work is pure overhead on top. No amount of
predictor tuning changes that arithmetic, which is why the design
was rejected rather than tuned further.

**Acceptance verdict: C5 FAILS and is reverted.** `gradient`
median-of-medians worsened 262.30% (9.251 -> 33.515 ms) against a
required improvement of at least 5%, and clean pooled `gradient`
p95 was 34.728 ms against a 9.2 ms ceiling. The production change
and its tests were rolled back; this section is the only surviving
artifact. All 18 Sun and 18 Skia checksums were byte-identical to
the Round-10 baseline across all five runs (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

**Honest gate status: the ADR 0084 gate still FAILS.** No gate
pass, no superiority over Skia or any competitor, and no ADR 0084
claim is made.

Correctness evidence for the rejected C5 commit `6e362a2` (run
before rollback): `moon fmt --check` pass, `moon check --target
native` pass, `moon test moui_sun/graphics moui_sun/text
moui_sun/renderer --target native` 1002 passed, `moon test
moui_sun_renderer --target native` 215 passed, `moon test
tests/golden --target native` 4 passed, and `bash
scripts/check-release.sh --quick` PASS (21 checks, 2 explicit
SKIP). The rejected C5 white-box tests compared the run-emitting
straight-span row against the coverage-row reference for all four
spreads (`Clamp`, `Repeat`, `Mirror`, `Decal`), positive/negative
`dx`, `dx == 0`, thresholds landing exactly on pixel centres,
narrow runs, the benchmark's 244 px diagonal-card and 476 px bar
geometries, opaque destination with opaque gradient, and
alpha/non-opaque fallbacks; a white-box test proved verification
failure (a `Decal` interior the per-pixel path would not write)
returns `false` and leaves the row untouched before the per-pixel
fallback, and a predictor test proved a verified prediction equals
the first exact tuple change. The tests were reverted with the
production change; dirty-region accounting was preserved exactly
by construction (run interiors mark the same `[interior_first,
interior_last + 1)` range the per-pixel path marks when every
pixel writes, and fringe pixels keep the per-pixel path).

## Round 14 C1: `fill_path` interior-run decision skip (rejected, rolled back)

Round 14 C1 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-13 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, Node
`v26.13.0`), with the same interleaved paired protocol
(`--warmup 1 --samples 7 --iterations 1`, 512x512, `native --release`)
and the same pinned Skia package (`dev-6d73578a36`, adapter binary
sha256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
identical to PR #88). The base is `502f0763f337bf118c7af9cbe84bd4c6397ea7ec`
(the newest `origin/main` at measurement time; the dispatch expected
`9fe3385`, which main had advanced past before the work started).
Six pre-change runs at the base and six post-change runs from the
rejected C1 commit `cecfdc29379d77202ed585120339115527c0b1ae` (the
`cc051a5` implementation plus the `cecfdc2` arming variant) were
collected; raw artifacts are retained at
`/tmp/c1-paired/{pre,post}/` (not committed). Host load was quiet
(1-minute load average 2.4-3.1 over 32 vCPUs) throughout.

C1 (rejected, reverted): `fill_path` extended R1.2's per-pixel
interior decision to multi-pixel runs for solid SourceOver (LUT
path) or `rotated_linear` gradients. When every sub-row's next
crossing was strictly beyond the pixel's last sample (or no crossing
remained), `row_fallback` was false, and at least two pixels
qualified, the run end was `min over sy of ceil(next_crossing_sy -
0.875)` (or `x_end`), the same covered count (16 or 0 per sub-row)
and the same per-pixel blend were emitted for the whole run, and the
cursors were left at the first sample's decision. The implementation
was byte-identical in every correctness gate (see below), but the
non-target `rounded` median-of-medians regressed 6.3% on the clean
pool (4.800 -> 5.104 ms), above the +5% guardrail against the
PR #88 baseline (4.679 ms), so the slice was rolled back before any
PR was opened. No superiority or ADR 0084 1.1x gate claim is made.

| scene | before median-of-medians ms | after median-of-medians ms | delta |
| --- | ---: | ---: | ---: |
| `rect` | 0.660 | 0.570 | -13.6% |
| `rounded` | 4.800 | 5.104 | +6.3% |
| `gradient` | 9.408 | 9.474 | +0.7% |
| `shadow` | 8.314 | 8.472 | +1.9% |
| `text` | 0.859 | 0.835 | -2.8% |
| `image` | 5.974 | 5.998 | +0.4% |
| `clip` | 1.434 | 1.503 | +4.8% |
| `transform` | 4.222 | 3.609 | -14.5% |
| `layer` | 8.783 | 8.626 | -1.8% |

The table is the clean pool: five pre runs (`pre2`-`pre6`) and five
post runs (`post2`-`post6`), following the pre-declared
contamination rule used by earlier rounds (a run is excluded only
when a Sun scene's max exceeds 1.3x its run median while Skia
medians stay flat, with host load recorded). `pre1` is retained and
reported separately: its `clip` max/median was 1.52x (1.920 vs
1.261 ms) with Skia medians flat. `post1` is likewise retained and
reported separately: its `rect` max/median was 1.34x and its
`gradient` max/median was 1.32x, with Skia medians flat. The
all-runs pool (six pre, six post) agrees: `transform` 4.213 ->
3.594 ms, `rounded` 4.717 -> 5.109 ms. The clean pooled
`transform` p95 is 4.000 ms (post, n=35) against the acceptance
ceiling of 4.406 ms (0.95 x the PR #88 pooled p95 of 4.638 ms), and
the clean `transform` median-of-medians of 3.609 ms beats the 4.058
ms target (5% better than the PR #88 MoM of 4.271 ms) by 15.5%.
Against the PR #88 baseline directly, the clean post median-of-
medians are: `rect` 0.570 (-13.7%), `rounded` 5.104 (+9.1%),
`gradient` 9.474 (+3.0%), `shadow` 8.472 (+2.4%), `text` 0.835
(-2.8%), `image` 5.998 (-2.6%), `clip` 1.503 (+4.9%), `transform`
3.609 (-15.5%), `layer` 8.626 (+0.1%). Every non-target scene is
within +5% of its own pre-change clean median-of-medians except
`rounded` (+6.3%); the `rounded` excess is not host drift: the
pre-change clean pool sits within 2.6% of the PR #88 baseline
while the post-change pool sits 9.1% above it, and the same
~10% `rounded` gap appears in back-to-back Sun-only A/B runs at
both commits (pre 4.782/4.869 ms, post 5.349/5.107 ms). `rounded`
fills reach `fill_path` through the generic path (the span fast
path covers only the uniform-scale case), so the run probe runs
on every pixel of every row there, including corner rows where
the next crossing sits inside the pixel and the probe falls
through after paying a first-sample pass per row. Gating the
probe on the previous pixel being covered (`cecfdc2`) did not
close the gap (post5/post6 `rounded` 5.181/5.103 ms), because
corner rows are covered too. The target gain is real, but the
guardrail failure is decisive: the slice is rejected rather
than tuned further.

**Acceptance verdict: C1 FAILS and is reverted.** `transform`
passes both acceptance bounds (median-of-medians 3.609 ms <=
4.058 ms; clean pooled p95 4.000 ms <= 4.406 ms), but the
non-target `rounded` median-of-medians exceeds the +5%
guardrail (5.104 ms vs 4.679 ms baseline, +9.1%; +6.3% against
the same-batch clean pre pool). The production change and its
tests were rolled back; this section is the only surviving
artifact. All 18 Sun and 18 Skia checksums were byte-identical
to the PR #88 baseline across all twelve runs (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

**Honest gate status: the ADR 0084 gate still FAILS.** No gate
pass, no superiority over Skia or any competitor, and no ADR 0084
claim is made.

Correctness evidence for the rejected C1 commit `cc051a5` (run
before rollback): `moon fmt --check` pass, `moon check --target
native` pass, `moon test moui_sun/graphics moui_sun/text
moui_sun/renderer --target native` 1005 passed, `moon test
moui_sun_renderer --target native` 215 passed, `moon test
tests/golden --target native` 4 passed, Node paired-lab validators
18 passed, `node scripts/check-sibling-mo-ui.mjs --require-pinned`
failed only because the local MoUI checkout is at a newer HEAD
than the historical pin (pinned object present; pre-existing,
unrelated to this slice), and `bash scripts/check-release.sh
--quick` PASS (21 checks, 2 explicit SKIP). The rejected C1
white-box tests drove `sun_coverage_run_interior` against the
per-pixel sorted scan for run boundaries exactly at `x + 0.875`
(a crossing on the last sample ends the run), duplicate
crossings, empty crossing lists, both fill rules, and interior
spans; checked rotated rounded-rect fills at five angles
against the 4x4 per-sample reference for solid and gradient
paints; and covered trigger misses (run length 1, non-SourceOver
Multiply paint). A NaN-vertex trigger-miss test was dropped
during development: it failed identically on clean `origin/main`,
so it exercises a pre-existing NaN bounds divergence, not the
run skip. The tests were reverted with the production change;
dirty-region accounting was preserved exactly by construction
(one contiguous span over written pixels, gated on `did_blend`,
exactly as the per-pixel loop).
## Round 14 C2: gradient sampled-row band-interior direct blend (rejected, rolled back)

Round 14 C2 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-13 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, Node `v26.13.0`, g++ `13.3.0 -O3`), with the
same interleaved paired protocol (`--warmup 1 --samples 7
--iterations 1`, 512x512, `native --release`, alternating Sun/Skia)
and the same pinned Skia package (`dev-6d73578a36`, adapter binary
SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
`libskia.a` SHA-256
`f60af41f54487412cd09af1f9539a1aaa64586930be447316e69b6b14453ea15`).
Two pre-change runs at the exact `origin/main` base
`744d2752ecb7d5b5d891f2f54c4f34d37f7b6356` (PR #92 merged, the
docs-only Round 13 C5 record) and two post-change runs from the
rejected C2 commit `4ffd0d56310b710af42def42b8cbfd0b0c8ab094`
(rebased onto `origin/main` `502f0763f337bf118c7af9cbe84bd4c6397ea7ec`,
PR #90 merged, before validation) were collected; the docs-only
record was then rebased onto `3b0f3ff` (PR #93, Round 14 C1) after
main advanced again, resolving the appended-section conflict by
keeping both Round 14 sections intact; host load averaged 2.4-4.1 during the
four runs. Raw artifacts are retained at `/tmp/r14c2-pre1.json`,
`/tmp/r14c2-pre2.json`, `/tmp/r14c2-post1.json`, and
`/tmp/r14c2-post2.json` (not committed). The pre-declared
contamination rule (a Sun scene max exceeding 1.3x its run median)
excluded no run: the worst Sun max/median ratio across all four runs
was 1.438 (`clip` in `post2`, a single 2.165 ms sample against a
1.505 ms median — a Sun-only spike, since Skia `clip` stayed flat at
1.426 ms median), and the worst `gradient` max/median was 1.031.
Clean and all-runs figures therefore coincide for `gradient`, and
all four runs are retained in the figures below.

C2 (rejected, reverted): for a sampled (non-straight) row in
`fill_span_shape` with no hole, a SourceOver linear gradient with
`sampler.inverse is None`, `band_ok`, and a non-empty band pixel
range `[ceil(band_lo), floor(band_hi))`, the band-interior pixels
were painted directly with `blend_linear_gradient_pixel(...,
covered=255, ...)` from a new `blend_linear_gradient_band_row`,
reusing the coverage row's hoisted constants and `y_term`; the
cover buffer was then zeroed and accumulated only over the two
fringe windows `[first_px, lo)` and `[hi, end_px)`, blended through
the existing `blend_linear_gradient_coverage_row`. Straight rows,
holes/strokes, non-SourceOver blends, transformed gradients, radial
shaders, `band_ok == false`, and empty bands kept the buffered
path unchanged. The blend math, `t` expression, sample counts,
geometry, and AA semantics were untouched.

Results (median-of-medians = median of the two run medians; pooled
p95 = nearest-rank over the 14 pooled samples, so it is the pooled
maximum):

| scene | before median ms | after median ms | MoM before -> after | before p95 ms | after p95 ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.737 | 0.598 | 0.703 -> 0.574 (-18.26%) | 0.770 | 0.640 |
| `rounded` | 5.151 | 4.973 | 5.026 -> 4.985 (-0.81%) | 5.255 | 5.502 |
| `gradient` | 9.886 | 8.969 | 9.695 -> 9.289 (-4.19%) | 9.975 | 9.907 |
| `shadow` | 8.678 | 8.569 | 8.674 -> 8.551 (-1.42%) | 9.601 | 8.693 |
| `text` | 0.922 | 0.858 | 0.892 -> 0.889 (-0.44%) | 1.039 | 1.069 |
| `image` | 6.083 | 6.393 | 6.022 -> 6.274 (+4.19%) | 6.167 | 7.173 |
| `clip` | 1.488 | 1.505 | 1.454 -> 1.500 (+3.16%) | 1.510 | 2.165 |
| `transform` | 4.167 | 4.258 | 4.232 -> 4.251 (+0.46%) | 4.407 | 4.311 |
| `layer` | 8.477 | 8.991 | 8.699 -> 8.955 (+2.94%) | 9.976 | 10.140 |

Against the PR #88 paired baseline the acceptance bounds were
`gradient` MoM <= 8.739 ms and clean pooled `gradient` p95 <= 9.009
ms, with every non-target scene MoM at most +5% of its baseline
(`rect` 0.660, `rounded` 4.679, `shadow` 8.276, `text` 0.859,
`image` 6.160, `clip` 1.433, `transform` 4.271, `layer` 8.614 ms).
Post-change `gradient` MoM is 9.289 ms (+1.0% versus the PR #88
baseline, -4.19% versus the local pre-change runs) and clean pooled
`gradient` p95 is 9.907 ms, so both gates miss. The non-target
guardrails also miss on this host: `rounded` post-change MoM
4.985 ms is +6.5% versus its PR #88 baseline (and +0.81% versus
local pre), so the all-scene +5% rule fails on `rounded` even
though the target slice never touches rounded rows. The single
`clip` 2.165 ms sample in `post2` inflates only `clip`'s pooled
p95 (2.165 ms, max/median 1.438); `clip`'s MoM still stays within
+5% of its PR #88 baseline (1.500 ms, +4.7%). The `gradient` and
`layer` changes are within the run-to-run noise of this host
(local pre `gradient` MoM 9.695 ms versus the PR #88 baseline
9.199 ms, a 5.4% host drift), and the expected 8-14% `gradient`
gain did not materialise: the band-interior pass still pays the
per-pixel `blend_linear_gradient_pixel` call and the fringe still
pays the full sixteen-span accumulation.

**Acceptance verdict: C2 FAILS and is reverted.** `gradient`
improves only 4.19% locally (9.695 -> 9.289 ms MoM) and stays
above the PR #88 baseline (9.199 ms); clean pooled `gradient` p95
is 9.907 ms against the <= 9.009 ms gate. The production change
and its tests were rolled back; this section is the only surviving
artifact. All 18 Sun and 18 Skia frame checksums were byte-identical
across all four runs and to the PR #88 baseline (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

**Honest gate status: the ADR 0084 gate still FAILS.** No gate
pass, no superiority over Skia or any competitor, and no ADR 0084
claim is made.

Correctness evidence for the rejected C2 commit `4ffd0d5` (run
before rollback): `moon fmt --check` pass, `moon check --target
native` pass, `moon test moui_sun/graphics moui_sun/text
moui_sun/renderer --target native` 1001 passed (679 in
`moui_sun/graphics`, including the new white-box tests),
`moon test moui_sun_renderer --target native` 215 passed, `moon
test tests/golden --target native` 4 passed, and `bash
scripts/check-release.sh --quick` PASS (21 checks, 2 explicit
SKIP). `node scripts/check-sibling-mo-ui.mjs --require-pinned`
failed on this host for an unrelated pre-existing reason: no local
MoUI sibling checkout sits at the historical pin
`47f71a7416b986ee7f5413a82f92ee6c88c28a1b` (the two available
checkouts contain the pin object but have later HEADs, and the
default `../MoUI` path is absent); this slice touches no
dependency, pin, or manifest. The rejected C2 white-box tests
compared the direct band-interior painter against the
zero/accumulate/blend coverage reference for radii 10/14/18/22
and 42, opaque and translucent colour pairs, all four spreads,
fractional origins, opaque/mixed-alpha/transparent destinations,
and empty-band rows, plus trigger-miss paths (hole rows at stroke
widths 2 and 4, non-SourceOver blends, transformed gradients,
radial shaders); a mutation check (covered 255 -> 128 in the new
painter) failed 5 of the 679 graphics tests. The tests were
reverted with the production change; dirty-region accounting was
preserved by construction (interior pixels mark from each pixel
call's return value, fringe pixels keep the existing marking).

## Round 14 C3: stroke-ring sampled-row band direct blend (rejected, rolled back)

Round 14 C3 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-14 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, Node `v26.13.0`, g++ `13.3.0 -O3`), with the
same interleaved paired protocol (`--warmup 1 --samples 7
--iterations 1`, 512x512, `native --release`, alternating Sun/Skia)
and the same pinned Skia package (`dev-6d73578a36`, adapter binary
SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
identical to the PR #88 history). Three pre-change runs at the exact
`origin/main` base `3ea2bda0d57259c3d9e7e01b16fd518f9ddab7da` (PR #94
merged, the docs-only Round 14 C2 record) and three post-change runs
from the rejected C3 commit (the same base plus the ring-band change
and its white-box tests, built locally; the production commit is not
retained on `main`) were collected; `origin/main` did not advance
while the slice was worked, so base and head share the same base SHA.
Host load averaged 2.1-3.7 during the six runs. Raw artifacts are
retained at `/tmp/r14c3/pre/pre{1,2,3}.json` and
`/tmp/r14c3/post/post{1,2,3}.json` (not committed), plus three
Sun-only confirmation runs per side at
`/tmp/r14c3/pre/sunonly{1,2,3}.json` and
`/tmp/r14c3/post/sunonly{1,2,3}.json`. The pre-declared
contamination rule (a Sun scene max exceeding 1.3x its run median)
excluded exactly three scene-runs from the clean pools: `gradient`
in `pre2` (max 12.245 ms vs median 9.202 ms, ratio 1.331), `rect`
in `post2` (0.959 vs 0.682, ratio 1.405), and `image` in `post2`
(9.006 vs 6.091, ratio 1.479). All six runs are retained in the raw
record; the clean figures below use the remaining scene-runs (two
runs for the three excluded scenes, three otherwise). Sun-only
confirmation runs (no Skia interleaving) reproduced the paired
result exactly: `rounded` MoM 4.762 ms pre vs 5.714 ms post
(+20.0%), with `rect` 0.677 -> 0.663 ms and `gradient` 9.933 ->
9.266 ms, so the `rounded` regression is attributable to the
production change, not to pairing noise.

C3 (rejected, reverted): for a sampled (non-straight) row in
`fill_span_shape` with `hole_span_at is Some(_)`, `band_ok` and
`hole_band_ok` true, a solid SourceOver paint with `solid_pattern`
(opaque) or `solid_lerp` (translucent) present, and non-empty direct
intervals, the row tracked `hole_union_lo`/`hole_union_hi` (min/max
of the sixteen hole spans) alongside the existing hole band. Pixels
in the outer-band direct range `[ceil(band_lo), floor(band_hi))`
fully outside every hole span (`[direct_lo, floor(hole_union_lo))`
and `[ceil(hole_union_hi), direct_hi)`) were painted directly with
`covered = 255` — the opaque-pattern blit or
`blend_solid_coverage_pixel` — and pixels inside the hole-band
intersection `[ceil(hole_band_lo), floor(hole_band_hi))` were left
unblended at exact coverage 0. The remaining residual windows kept
the current accumulation order (outer band, sixteen outer outside
passes, hole band, sixteen hole outside passes) with spans clipped
to each residual integer window, blended through the existing
`blend_coverage_row`. Straight rows, no-hole rows, non-solid paints,
non-SourceOver blends, dashed strokes, non-uniform transforms,
`hole_band_ok == false`, and empty direct intervals kept the
buffered path unchanged. The blend math, geometry, sample count,
AA semantics, fixed point, and reciprocals were untouched; a
double-blend bug found by the paired tests (a residual window
extending past the hole interior into the right window) was fixed
before measurement by clamping both split bounds to the window.

Results (median-of-medians over clean scene-runs; pooled p95 =
nearest-rank over the clean pooled samples):

| scene | clean MoM before -> after | clean p95 before -> after |
| ---: | ---: | ---: |
| `rect` | 0.663 -> 0.665 (+0.23%) | 0.981 -> 0.711 |
| `rounded` | 4.718 -> 5.543 (+17.49%) | 5.091 -> 5.699 (1.119x) |
| `gradient` | 9.343 -> 9.079 (-2.82%) | 9.621 -> 9.304 |
| `shadow` | 8.132 -> 8.257 (+1.55%) | 8.718 -> 8.553 |
| `text` | 0.865 -> 0.893 (+3.25%) | 1.010 -> 1.436 |
| `image` | 6.033 -> 6.017 (-0.28%) | 6.318 -> 6.140 |
| `clip` | 1.423 -> 1.424 (+0.09%) | 1.439 -> 1.492 |
| `transform` | 4.219 -> 4.221 (+0.07%) | 4.299 -> 4.366 |
| `layer` | 8.710 -> 8.887 (+2.04%) | 9.021 -> 9.216 |

Against the PR #88 paired baseline the acceptance bounds were
`rounded` MoM <= 4.445 ms (5% better than 4.679 ms) and clean pooled
`rounded` p95 <= 6.003 ms (0.95x the PR #88 pooled p95 of 6.319 ms),
with every non-target scene MoM within +5% of its PR #88 baseline
(`rect` 0.660, `gradient` 9.199, `shadow` 8.276, `text` 0.859,
`image` 6.160, `clip` 1.433, `transform` 4.271, `layer` 8.614 ms).
The post-change clean `rounded` MoM is 5.543 ms (+18.5% versus the
PR #88 baseline, +17.49% versus the same-batch clean pre pool) and
clean pooled `rounded` p95 is 5.699 ms (0.902x the PR #88 pooled
p95, so the absolute p95 bound alone passes, but the MoM gate and
the same-batch causal gate both fail decisively). Non-target scenes
stay within +5% of their same-batch clean pre pools (worst: `text`
+3.25%), and the `rounded` regression is specific to the ring path:
the `rounded` scene's nine translucent stroke-2 rings go through
the new direct/residual split, while its 36 fills keep the existing
paths. The mechanism is visible in the numbers: the direct intervals
of a stroke-2 ring are only one to three pixels wide, so the split
saves almost no accumulation work while paying the per-window
zero/accumulate setup and a second blend pass over the residual
windows; the expected 5-8% gain did not materialise.

**Acceptance verdict: C3 FAILS and is reverted.** `rounded`
median-of-medians worsens 17.49% versus the same-batch clean
pre-change pool (4.718 -> 5.543 ms) and clean pooled `rounded` p95
worsens 1.119x (5.091 -> 5.699 ms); both primary gates miss by a
wide margin. The production change and its tests were rolled back;
this section is the only surviving artifact. All 18 Sun and 18 Skia
frame checksums were byte-identical across all six paired runs and
to the PR #88 baseline (Sun: `rect` `fnv1a32:1441775045`,
`rounded` `fnv1a32:4159197229`, `gradient` `fnv1a32:1248592228`,
`shadow` `fnv1a32:1010380470`, `text` `fnv1a32:3370805912`,
`image` `fnv1a32:2153114261`, `clip` `fnv1a32:753448133`,
`transform` `fnv1a32:1044765007`, `layer` `fnv1a32:1582491690`;
Skia: `rect` `1614474181`, `rounded` `3405860623`, `gradient`
`2385483372`, `shadow` `3664301760`, `text` `2202395925`, `image`
`3884442885`, `clip` `1201394245`, `transform` `2190809700`,
`layer` `2336061255`), and the post-change clean pooled `rounded`
p95 ratio versus Skia is 2.74x (Sun 5.699 ms vs Skia 2.082 ms).

**Honest gate status: the ADR 0084 gate still FAILS.** No gate
pass, no superiority over Skia or any competitor, and no ADR 0084
claim is made.

Correctness evidence for the rejected C3 commit (run before
rollback): `moon fmt --check` pass, `moon check --target native`
pass, `moon test moui_sun/graphics moui_sun/text
moui_sun/renderer --target native` 1004 passed (682 in
`moui_sun/graphics`, including the new white-box tests), `moon
test moui_sun_renderer --target native` 215 passed, `moon test
tests/golden --target native` 4 passed, Node paired-lab and
validator tests 162 passed, and `bash scripts/check-release.sh
--quick` PASS (21 checks, 2 explicit SKIP).
`node scripts/check-sibling-mo-ui.mjs --require-pinned` failed on
this host for an unrelated pre-existing reason: no local MoUI
sibling checkout exists at `/home/chuang/orca/workspaces/MoUI-Sun/MoUI`
(the default path is absent); this slice touches no dependency,
pin, or manifest. The rejected C3 white-box tests compared the
direct/residual split against an independently written buffered
ring reference for radii 10/14/18/22 and stroke widths 2 and 4,
opaque and translucent paints, opaque/mixed-alpha/transparent
destinations, integer and fractional origins, and full top/bottom
corner sweeps; they caught and verified the fix for the residual
window double-blend described above. Trigger-miss tests covered
gradient paints, non-SourceOver blends, dashed strokes,
non-uniform transforms, no-hole rows, and collapsed holes. The
tests were reverted with the production change; dirty-region
accounting was preserved exactly by construction (direct pixels
mark from the blit or from each pixel call's write return, residual
pixels keep the existing `blend_coverage_row` marking, and
hole-interior pixels are never written).

## Round 15: byte-exact div255 LUT for `PopLayer` SourceOver composite (rejected, rolled back)

Round 15 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-14 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, Node `v26.13.0`, g++ `13.3.0 -O3`), with
the same interleaved paired protocol (`--warmup 1 --samples 7
--iterations 1`, 512x512, `native --release`, alternating Sun/Skia)
and the same pinned Skia package (`dev-6d73578a36`, adapter binary
SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
identical to the PR #88 history). Five pre-change runs at the exact
`origin/main` base `298737f3e14ce200c38645515d211588b3352d8a`
(PR #96 merged, the docs-only Round 14 C3 record) and five
post-change runs from the rejected Round 15 commit (the same base
plus the cached `div255` table in `blend_pixmap_source_over` and
its white-box tests, built locally; the production commit is not
retained on `main`) were collected; `origin/main` did not advance
while the slice was worked, so base and head share the same base
SHA. Host load averaged 1.8-2.2 during the first three pre-change
runs and 2.7-3.9 during the post-change and confirmation runs
(another worker ran a heavy debug test process on the same host
throughout; the coordinator flagged the overlap). Raw artifacts are
retained at `/tmp/r15/pre/pre{1..5}.json` and
`/tmp/r15/post/post{1..5}.json` (not committed). The pre-declared
contamination rule (a Sun scene max exceeding 1.3x its run median)
excluded exactly three scene-runs from the clean pools: `clip` in
`pre5` (max 2.645 ms vs median 1.622 ms, ratio 1.630), and `rect`
in `post4` (0.726 vs 0.553, ratio 1.313) and `post5` (0.745 vs
0.565, ratio 1.319). No `layer` scene-run was excluded, and all ten
runs are retained in the raw record; the clean figures below use
the remaining scene-runs. The change was a cached,
content-independent 65,153-entry table mapping `x` to
`clamp_byte(x / 255)` over the exact reachable range of the
opaque-destination lerp (`src * sa + dst * (255 - sa) + 127`, max
`255 * 255 + 127 = 65152`), built once via a `Ref` cache (the same
pattern as `blend_byte_product_table`) and consulted by the
`da == 255` branch of `Pixmap::blend_pixmap_source_over` instead of
three integer divisions per pixel; the `sa == 255` straight copy,
zero-alpha skip, general `da != 255` formula, and dirty-bounds
tracking were unchanged. Correctness evidence for the rejected
commit (run before rollback): `moon fmt --check` pass,
`moon check --target native` pass, `moon test moui_sun/graphics
moui_sun/text moui_sun/renderer --target native` 1003 passed (681
in `moui_sun/graphics`, including the new white-box tests),
`moon test moui_sun_renderer --target native` 215 passed, Node
paired-lab and validator tests 162 passed, and `bash
scripts/check-release.sh --quick` PASS (21 checks, 2 explicit
SKIP). `node scripts/check-sibling-mo-ui.mjs --require-pinned`
failed on this host for an unrelated pre-existing reason: no local
MoUI sibling checkout sits at the historical pin
`47f71a7416b986ee7f5413a82f92ee6c88c28a1b` (the two available
checkouts contain the pin object but have later HEADs, and the
default `../MoUI` path is absent); this slice touches no
dependency, pin, or manifest. The rejected white-box tests
exhaustively verified the table against `clamp_byte(x / 255)` for
all 65,153 reachable `x`, swept every source alpha 0..255 against
six destination bytes and five destination alphas (0, 1, 128, 254,
255) plus the opacity/position fixture grid, and proved the
`da != 255` general-formula path, zero-alpha gaps, all-zero rows,
and dirty bounds byte-for-byte against an independently written
pre-table reference.

The acceptance bounds were `layer` median-of-medians <= 8.184 ms
(5% better than the PR #88 baseline of 8.614 ms) and clean pooled
`layer` p95 <= 9.071 ms (0.95x the PR #88 pooled p95 of 9.548 ms),
with every non-target scene MoM within +5% of its PR #88 baseline
(`rect` 0.660, `rounded` 4.679, `gradient` 9.199, `shadow` 8.276,
`text` 0.859, `image` 6.160, `clip` 1.433, `transform` 4.271). The
post-change clean `layer` MoM is 9.150 ms (+6.2% versus the PR #88
baseline, +6.5% versus the same-batch clean pre pool of 8.586 ms)
and clean pooled `layer` p95 is 9.737 ms (1.02x the PR #88 pooled
p95, and worse than the same-batch clean pre p95 of 13.017 ms only
because the pre pool's `pre1` wholesale-slow run, which the
pre-declared rule does not exclude since its layer max was not a
spike, inflates it). The five post-change run medians (9.446,
8.926, 9.288, 9.150, 8.572 ms) are all at or above the five
pre-change run medians (12.915, 8.527, 8.586, 8.938, 8.580 ms)
apart from the contaminated `pre1`, so the SourceOver-only slice
shows no measurable gain: the three divisions it replaces are
apparently not the bottleneck, and the table's extra index
arithmetic plus the first-call table build do not pay for
themselves. One non-target guardrail also failed: `rounded` MoM
5.450 ms is +16.5% versus the PR #88 baseline and +5.9% versus the
same-batch clean pre pool of 5.139 ms, though `rounded` is not a
scene the change touches and its post-change medians track the
same rising host load. The ADR 0084 bound for `layer` (p95 <= 1.1x
Skia pooled p95) is 9.737 ms vs Skia 6.655 ms (1.46x) and still
fails, as it did in PR #88.

**Acceptance verdict: Round 15 FAILS and is reverted.** `layer`
misses both primary gates (MoM 9.150 ms vs <= 8.184 ms, p95
9.737 ms vs <= 9.071 ms) and `rounded` breaches the +5%
non-target guardrail versus PR #88. The production change and its
tests were rolled back; this section is the only surviving
artifact. All 18 Sun and 18 Skia frame checksums were
byte-identical across all ten runs and to the PR #88 baseline
(Sun: `rect` `fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`,
`gradient` `fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`,
`text` `fnv1a32:3370805912`, `image` `fnv1a32:2153114261`,
`clip` `fnv1a32:753448133`, `transform` `fnv1a32:1044765007`,
`layer` `fnv1a32:1582491690`; Skia: `rect` `1614474181`,
`rounded` `3405860623`, `gradient` `2385483372`, `shadow`
`3664301760`, `text` `2202395925`, `image` `3884442885`,
`clip` `1201394245`, `transform` `2190809700`, `layer`
`2336061255`). The table was verified correct but not
beneficial for SourceOver alone, so the same div255 extension to
the Multiply/Screen `da == 255` branch was not attempted on this
slice; it would need its own exhaustive byte-parity proof and
paired measurement.

**Honest gate status: the ADR 0084 gate still FAILS.** No gate
pass, no superiority over Skia or any competitor, and no ADR 0084
claim is made.


## Round 15 C1: `fill_path` interior-run skip armed on `rotated_linear` only (rejected, rolled back)

Round 15 C1 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-15 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, Node
`v26.13.0`), with the same interleaved paired protocol
(`--warmup 1 --samples 7 --iterations 1`, 512x512, `native --release`)
and the same pinned Skia package (`dev-6d73578a36`, adapter binary
sha256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
identical to PR #88). The base is `15fca3c6fb5e5eddf89a4a040bcbf0659997b203`
(PR #98 merge; the CPU-relevant tip is `20741d0`). Eight pre-change
runs at the base and eight post-change runs from the rejected C1
commit `7abd9e77b69966509332289fe5137adfbe80e40a` were collected
(the first six interleaved pre/post, the last two as back-to-back
blocks); raw artifacts are retained at `/tmp/r15c1/{pre,post}/` (not
committed). Host load was 2.4-4.5 over 32 vCPUs throughout.

C1 (rejected, reverted): `fill_path` re-armed R14 C1's multi-pixel
interior-run decision skip for `rotated_linear` only (linear
gradient, `sampler.inverse is Some`, SourceOver), dropping the
solid-LUT branch. The arm is one `Option` test per `fill_path` call;
when every sub-row's next crossing was strictly beyond the pixel's
last sample (or no crossing remained), `row_fallback` was false, and
at least two pixels qualified, the run end was `min over sy of
ceil(next_crossing_sy - 0.875)` (or `x_end`), the same covered count
(16 or 0 per sub-row) and the same per-pixel blend were emitted for
the whole run, and the cursors were left at the first pixel's
decision. Solid `fill_path` callers, non-SourceOver paints, and
identity-transform gradients kept the per-pixel sorted-cursor path.
The implementation was byte-identical in every correctness gate
(see below), and `transform` cleared both acceptance bounds by a
wide margin, but the non-target `gradient` median-of-medians
exceeded the +5% guardrail against the PR #88 baseline, so the
slice was rolled back before any PR was opened. No superiority or
ADR 0084 1.1x gate claim is made.

| scene | before median-of-medians ms | after median-of-medians ms | delta |
| --- | ---: | ---: | ---: |
| `rect` | 0.660 | 0.556 | -15.8% |
| `rounded` | 4.684 | 4.887 | +4.3% |
| `gradient` | 9.409 | 9.824 | +4.4% |
| `shadow` | 8.213 | 8.364 | +1.8% |
| `text` | 0.851 | 0.870 | +2.2% |
| `image` | 5.946 | 6.049 | +1.7% |
| `clip` | 1.397 | 1.443 | +3.3% |
| `transform` | 4.211 | 3.494 | -17.0% |
| `layer` | 8.631 | 8.711 | +0.9% |

The table is the clean pool: all eight pre and post runs, with one
scene-run excluded under the pre-declared contamination rule (a Sun
scene median above 1.3x its batch median): `pre1` `text` (1.534 ms
vs 0.862 ms batch median). Against the PR #88 baseline directly, the
clean post median-of-medians are: `rect` 0.556 (-15.8%), `rounded`
4.887 (+4.4%), `gradient` 9.824 (+6.8%), `shadow` 8.364 (+1.1%),
`text` 0.870 (+1.3%), `image` 6.049 (-1.8%), `clip` 1.443 (+0.7%),
`transform` 3.494 (-18.2%), `layer` 8.711 (+1.1%). The clean pooled
`transform` p95 is 3.695 ms (post, n=56) against the acceptance
ceiling of 4.406 ms (0.95 x the PR #88 pooled p95 of 4.638 ms), and
the clean `transform` median-of-medians of 3.494 ms beats the 4.058
ms target (5% better than the PR #88 MoM of 4.271 ms) by 18.2%.
`gradient` is the only non-target scene above the +5% guardrail
against the PR #88 baseline (9.824 ms vs the 9.659 ms ceiling). The
pre pool itself sits +2.3% above the PR #88 `gradient` baseline
(9.409 ms), so the batch drifted upward for `gradient` overall; the
Skia `gradient` control is flat between the pools (MoM 5.974 ms pre
vs 5.970 ms post), and Sun-only A/B runs (4 pre, 4 post, no Skia)
measured `gradient` 9.120 -> 9.408 ms (+3.2%), `rounded` 4.956 ->
5.009 ms (+1.1%), `rect` 0.672 -> 0.552 ms (-17.8%), and
`transform` 4.353 -> 3.559 ms (-18.2%). `gradient` never enters
`fill_path` with an armed paint (identity transform, so
`sampler.inverse` is `None`, and all fills dispatch to
`fill_span_shape`), and `rect` uses the pixel-aligned
`fill_device_rect` path, so neither scene's code path changed; their
deltas are host noise at the guardrail boundary, not a slice effect.
The guardrail is nonetheless a hard acceptance bound, and the
literal reading (post MoM vs PR #88 baseline) fails for `gradient`,
so the slice is rejected rather than tuned further.

**Acceptance verdict: C1 FAILS and is reverted.** `transform`
passes both acceptance bounds (median-of-medians 3.494 ms <=
4.058 ms; clean pooled p95 3.695 ms <= 4.406 ms), but the
non-target `gradient` median-of-medians exceeds the +5% guardrail
(9.824 ms vs 9.199 ms baseline, +6.8%). The production change and
its tests were rolled back; this section is the only surviving
artifact. All 18 Sun and 18 Skia frame checksums were byte-identical
to the PR #88 baseline across all sixteen runs (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, `layer`
`fnv1a32:1582491690`; Skia: `rect` `1614474181`, `rounded`
`3405860623`, `gradient` `2385483372`, `shadow` `3664301760`,
`text` `2202395925`, `image` `3884442885`, `clip` `1201394245`,
`transform` `2190809700`, `layer` `2336061255`).

**Honest gate status: the ADR 0084 gate still FAILS.** No gate
pass, no superiority over Skia or any competitor, and no ADR 0084
claim is made.

Correctness evidence for the rejected C1 commit `7abd9e7` (run
before rollback): `moon fmt --check` pass, `moon check --target
native` pass, `moon test moui_sun/graphics moui_sun/text
moui_sun/renderer --target native` 1002 passed, `moon test
tests/golden --target native` 4 passed. The rejected C1
white-box tests drove `sun_coverage_run_interior` against the
per-pixel sorted scan for run boundaries exactly at `x + 0.875`
(a crossing on the last sample ends the run), duplicate crossings,
empty crossing lists, both fill rules, and `x_end` capping; checked
rotated rounded-rect gradient fills at five angles against the 4x4
per-sample reference; and covered trigger misses (solid SourceOver
`fill_path`, rotated linear with Multiply blend, identity-transform
linear gradient) plus a rounded-scene checksum proving
`fill_span_shape` dispatch unchanged. The tests were reverted with
the production change; dirty-region accounting was preserved
exactly by construction (one contiguous span over written pixels,
gated on `did_blend`, exactly as the per-pixel loop).

## Round 16 K1: native C/SSE2 opaque-destination gradient row kernel (accepted)

Round 16 K1 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-15 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, g++ `13.3.0`), with the same interleaved
paired protocol (`--warmup 1 --samples 7 --iterations 1`, 512x512,
`native --release`, alternating Sun/Skia via
`benchmarks/paired/lab/run-paired.mjs`) and the same pinned Skia
package (`dev-6d73578a36`, adapter binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`).
Four pre-change runs at the exact `origin/main` base
`b477be7ac67b53505e1a7f5e54f1f0e932c5109d` and four post-change
runs at the kernel head `f80e4940eebadb0deee91792e829c1c2ad203241`
were collected; raw artifacts are retained at `/tmp/r16k1/pre/pre{1..4}.json`
and `/tmp/r16k1/post/post{1..4}.json` (not committed). Host loadavg
was 2.0-2.2 (1-minute) throughout and no other timing worker was
live. The pre-declared clean-pool rule (a Sun scene-run excluded
when its median exceeds 1.3x the batch median for that scene)
excluded no scene-run: raw and clean figures are identical.

The change adds a native C kernel
(`moui_sun/graphics/gradient_kernel.c`, target-partitioned in
`moui_sun/graphics/moon.pkg`) for the opaque-destination linear
gradient copy path only. The two row callers
(`blend_linear_gradient_coverage_row` and
`blend_linear_gradient_span_row`) attempt the kernel over each
maximal contiguous covered == 255 run; the MoonBit side proves
Clamp spread, `use_length` and fully opaque endpoints, and the C
stub re-proves, before writing anything, that every input is
finite, `length_sq > 0`, the run is in range, the raw value is in
`[0, 1]` at both ends and at every pixel, and every destination
alpha in the run is 255. Any failure returns fail-closed with the
destination untouched and the row runs the unchanged scalar loop.
The SSE2 path (x86_64 baseline, `_mm_mul_pd`/`_mm_add_pd`/
`_mm_sub_pd`/`_mm_div_pd`, `_mm_cvttpd_epi32` truncating
conversion, compare-and-select clamp, unsigned pack) reproduces
`start + delta * raw + 0.5` in the scalar expression order with
true division and no fused multiply-add; a portable scalar C
fallback with `volatile` barriers serves every other native
architecture and the odd tail. Non-native targets (`wasm-gc`,
`js`, `wasm`) use a fail-closed pure-MoonBit fallback that never
claims the kernel. `llvm` is assigned the native
implementation instead: the generated
`_build/llvm/debug/check/packages.json` lists
`gradient_kernel_native.mbt` and `gradient_kernel_wbtest.mbt`
under backend `LLVM` (alongside `Native`), while
`gradient_kernel_fallback.mbt` is listed only for `Wasm`,
`WasmGC` and `Js`. `moon check --target llvm` passes on this
host, but `moon test moui_sun/graphics --target llvm` (debug
and release, with and without `--no-parallelize`) fails here
with `Error: LLVM backend is disabled` on this stable
toolchain, so no LLVM execution of the C FFI stub or the
kernel white-box tests was observed; the kernel's byte-exactness
evidence rests on the native target, and `llvm` remains
experimental/nightly-only.
Build-flag evidence observed on this host: `moon test
moui_sun/graphics --target native -v` compiles the stub with
`/usr/bin/cc ... -fwrapv -fno-strict-aliasing -ffp-contract=off
-Og` (debug) and `-O2` (release); the C file also compiles clean
with `-Werror` under gcc 13.3 at `-O2`, `-Og` and
`-ffp-contract=fast`, and the generated code uses `cvttpd2dq`
with no FMA instructions. macOS/Windows CI compilation of the
stub was not observed on this host and is not claimed.

Acceptance bounds: `gradient` clean pooled median-of-medians <=
8.739 ms (>=5% better than the PR #88 baseline of 9.199 ms) and
clean pooled p95 <= 9.009 ms (<=0.95x the PR #88 pooled p95 of
9.483 ms), with every non-target scene clean pooled MoM at most
+5% of its PR #88 baseline (`rect` 0.660, `rounded` 4.679,
`shadow` 8.276, `text` 0.859, `image` 6.160, `clip` 1.433,
`transform` 4.271, `layer` 8.614 ms).

| scene | pre MoM ms | post MoM ms | post vs PR #88 | post clean p95 ms |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 0.659 | 0.541 | -18.0% | 0.636 |
| `rounded` | 4.735 | 4.724 | +1.0% | 4.999 |
| `gradient` | 9.083 | 6.624 | -28.0% | 7.292 |
| `shadow` | 8.244 | 8.306 | +0.4% | 8.961 |
| `text` | 0.853 | 0.859 | -0.0% | 1.034 |
| `image` | 5.955 | 6.007 | -2.5% | 6.412 |
| `clip` | 1.406 | 1.442 | +0.6% | 1.529 |
| `transform` | 4.204 | 4.158 | -2.6% | 4.455 |
| `layer` | 8.724 | 8.796 | +2.1% | 9.149 |

**Acceptance verdict: K1 PASSES.** The post-change `gradient`
clean pooled median-of-medians is 6.624 ms (<= 8.739 ms target,
-27.9% versus the same-batch pre pool of 9.083 ms) and the clean
pooled p95 is 7.292 ms (<= 9.009 ms target, 0.77x the PR #88
pooled p95). Every non-target scene is within the +5% guardrail
against the PR #88 baseline. All 18 Sun and 18 Skia frame
checksums are byte-identical and repeat-identical across all
eight runs (Sun: `rect` `fnv1a32:1441775045`, `rounded`
`fnv1a32:4159197229`, `gradient` `fnv1a32:1248592228`, `shadow`
`fnv1a32:1010380470`, `text` `fnv1a32:3370805912`, `image`
`fnv1a32:2153114261`, `clip` `fnv1a32:753448133`, `transform`
`fnv1a32:1044765007`, `layer` `fnv1a32:1582491690`; Skia: `rect`
`1614474181`, `rounded` `3405860623`, `gradient` `2385483372`,
`shadow` `3664301760`, `text` `2202395925`, `image` `3884442885`,
`clip` `1201394245`, `transform` `2190809700`, `layer`
`2336061255`). The per-run paired gate still reports `fail`
(Sun p95 above 1.1x Skia p95 on several scenes); no ADR 0084
gate pass, no competitor superiority, and no unmeasured claim
is made.

Correctness evidence (run before the paired measurements):
`moon fmt --check` pass, `moon check --target native`,
`--target wasm-gc`, `--target js`, `--target wasm` and
`--target llvm` pass, `moon test moui_sun/graphics moui_sun/text
moui_sun/renderer --target native` 1009 passed, `moon test
moui_sun/graphics --target native --release` 687 passed, `moon
test moui_sun/graphics --target wasm-gc` 676 passed (the
native-only kernel wbtest correctly excluded), `moon test
tests/golden --target native` 4 passed, `moon test
moui_sun_renderer --target native` 215 passed, `node --test`
paired-lab suites 21 passed, `node
tests/cpu_bench/validate_report.mjs` accepts the bench reports,
and `bash scripts/check-release.sh --quick` PASS (21 checks, 2
explicit SKIP). `node scripts/check-sibling-mo-ui.mjs
--require-pinned` FAILs on this host for the pre-existing
reason that no local MoUI sibling checkout sits at the pin
(the default `../MoUI` path is absent); this slice touches no
dependency, pin or manifest. The new white-box differential
suite (`gradient_kernel_wbtest.mbt`, native only) compares the
kernel against an independently written MoonBit scalar reference
over raw boundaries {-1, -1e-9, 0, 0.5, 1, 1+1e-9, 2}, negative
and zero `dx`, NaN/+-Inf inputs, non-opaque destinations
(0, 1, 128, 254), empty and out-of-range segments, endpoint
colours at 0/255 extremes, odd tails (counts 1-16), the .5 and
negative-half truncation cases that distinguish
`_mm_cvttpd_epi32` from `_mm_cvtpd_epi32`, a 600-case
randomized differential fuzz, the eligibility gate (spread,
`use_length`, `fully_opaque`), and row-level dirty-bounds
equivalence for the coverage and span rows plus trigger misses
(non-Clamp, non-opaque endpoints, zero-length gradient, mixed
coverage) against the per-pixel reference. AVX2 runtime
dispatch and the layer `da == 0` kernel (K2) are follow-ups,
not part of this slice.

## Round 16 C1: `fill_path` interior-run skip armed on `rotated_linear` only, re-evaluated on the K1 baseline (rejected, rolled back)

Round 16 C1 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-16 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, Node `v26.13.0`), with the same interleaved
paired protocol (`--warmup 1 --samples 7 --iterations 1`, 512x512,
`native --release`, alternating Sun/Skia via
`benchmarks/paired/lab/run-paired.mjs`) and the same pinned Skia
package (`dev-6d73578a36`, adapter binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`).
Eight pre-change runs at the exact `origin/main` base
`88136a257b5a54c7d124217d5706bbd485da8041` (PR #100, Round 16 K1)
and eight post-change runs at the combined head
`a5f50d36e90bbe1030ce5d1eda6624fd2bf2b976` were collected; raw
artifacts are retained at `/tmp/r16c1/pre/run{3..10}.json` and
`/tmp/r16c1/post/run{3..10}.json` (not committed). No other timing
worker was live. Host load was 0.45-0.88 (1-minute) during the
first pre batch and 1.39-1.99 during the post and late-pre
batches, so the post batch ran measurably hotter than the early
pre batch; that drift is disclosed, not corrected for. The
pre-declared clean-pool rule (a Sun scene-run excluded when its
median exceeds 1.3x the batch median for that scene) excluded
exactly one scene-run, pre run 9 (`rect` 1.017 ms and `rounded`
9.207 ms against batch medians 0.552 ms and 4.844 ms); every
other scene-run was retained, and raw pooled p95 values are
reported alongside the clean figures below.

This is a re-evaluation of Round 15 C1 (commit
`7abd9e77b69966509332289fe5137adfbe80e40a`, rolled back and
recorded docs-only in PR #99), not an unchanged retry. Round 15
C1 passed `transform` (4.211 -> 3.494 ms) but was rejected
because `gradient` measured 9.824 ms, +6.8% above the PR #88
baseline 9.199 ms, when measured alone. Round 16 K1 has since
landed and measures `gradient` at 6.624 ms / p95 7.292 ms, so
the guardrail context that rejected the first attempt has
materially changed. The implementation re-applied here is the
same rotated-linear-only arming: `fill_path` evaluates the arm
once per call when `rotated_linear is Some` (linear gradient,
`sampler.inverse is Some`, SourceOver), and when every sub-row's
next crossing is strictly beyond the pixel's last sample
(`x + 0.875`, or no crossing remains) and `row_fallback` is
false, and at least two pixels qualify, emits the run end
`min over sy of ceil(next_crossing_sy - 0.875)` (or `x_end`)
with the same covered count (16 or 0) per sub-row, the same
per-pixel `blend_coverage_source_over_pixel` on
`linear.sample_mapped` with the 32-pixel re-anchor stepping, and
cursors left at the first sample's decision. One contiguous
dirty span over the run, gated on `did_blend` exactly as the
per-pixel loop. Solid `fill_path` and every non-armed caller
keep the unchanged scalar path, and rounded fills route to
`fill_span_shape`, never `fill_path`.

The implementation was byte-identical in every correctness gate
(see below) and `transform` cleared both acceptance bounds by a
wide margin, but two non-target scenes exceeded the +5%
guardrail against the PR #88 baselines, so the slice was rolled
back before any PR was opened. No superiority or ADR 0084 1.1x
gate claim is made.

| scene | pre clean MoM ms | post clean MoM ms | post vs PR #88 | post clean p95 ms | post raw p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.552 | 0.661 | +0.2% | 0.762 | 0.762 |
| `rounded` | 4.844 | 5.025 | +7.4% | 5.219 | 5.219 |
| `gradient` | 6.876 | 6.970 | -24.2% | 7.849 | 7.849 |
| `shadow` | 8.353 | 8.296 | +0.2% | 8.952 | 8.952 |
| `text` | 0.880 | 0.892 | +3.8% | 1.083 | 1.083 |
| `image` | 6.112 | 6.099 | -1.0% | 6.199 | 6.199 |
| `clip` | 1.483 | 1.550 | +8.2% | 1.609 | 1.609 |
| `transform` | 4.225 | 3.623 | -15.2% | 3.770 | 3.770 |
| `layer` | 8.983 | 8.968 | +4.1% | 9.652 | 9.652 |

The clean post `transform` median-of-medians of 3.623 ms beats
the 4.058 ms target (5% better than the PR #88 MoM of 4.271 ms)
by 15.2%, and the clean pooled `transform` p95 of 3.770 ms is
inside the 4.406 ms ceiling (0.95 x the PR #88 pooled p95 of
4.638 ms). The clean post `gradient` median-of-medians of
6.970 ms and p95 of 7.849 ms are inside its K1 target (<=
8.739 ms / <= 9.009 ms) and the +5% guardrail against the PR
#88 baseline of 9.199 ms, which is the context that changed
since Round 15. Same-batch A/B movement is consistent with the
slice: `transform` 4.225 -> 3.623 ms (-14.3%) while `gradient`
moves only 6.876 -> 6.970 ms (+1.4%), the Skia `gradient`
control is flat between the pools (MoM 5.969-6.034 ms pre vs
5.719-5.917 ms post), and the Skia `rounded`/`clip` controls
are likewise flat (2.004-2.054 ms and 1.435-1.513 ms pre vs
1.943-2.003 ms and 1.422-1.482 ms post). The breaching scenes
never reach the armed code: `rounded` and `clip` fills route
through `fill_rounded_rect_coverage` into `fill_span_shape`
under a uniform device scale, and `rect`/`text` do not enter
`fill_path` with an armed paint at all. Their post-pool
elevations (`rounded` +7.4%, `clip` +8.2%, and `rect` +19.8%
versus the pre pool while still passing its baseline) are host
drift at the guardrail boundary, not a slice effect; the
pre pool itself sat +3.5% above the PR #88 `rounded` and `clip`
baselines. The guardrail is nonetheless a hard acceptance
bound, and the literal reading (post clean MoM vs PR #88
baseline) fails for `rounded` (5.025 ms vs the 4.913 ms
ceiling) and `clip` (1.550 ms vs the 1.505 ms ceiling), so the
slice is rejected rather than tuned further.

**Acceptance verdict: Round 16 C1 FAILS and is reverted.**
`transform` passes both acceptance bounds (median-of-medians
3.623 ms <= 4.058 ms; clean pooled p95 3.770 ms <= 4.406 ms),
and `gradient` passes its K1 target and guardrail (6.970 ms <=
8.739 ms; p95 7.849 ms <= 9.009 ms), but the non-target
`rounded` and `clip` median-of-medians exceed the +5%
guardrails (5.025 ms vs 4.679 ms baseline, +7.4%; 1.550 ms vs
1.433 ms baseline, +8.2%). The production change and its tests
were rolled back; this section is the only surviving artifact.
All 18 Sun and 18 Skia frame checksums were byte-identical
and repeat-identical across all sixteen runs (Sun: `rect`
`fnv1a32:1441775045`, `rounded` `fnv1a32:4159197229`,
`gradient` `fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`,
`text` `fnv1a32:3370805912`, `image` `fnv1a32:2153114261`,
`clip` `fnv1a32:753448133`, `transform` `fnv1a32:1044765007`,
`layer` `fnv1a32:1582491690`; Skia: `rect` `1614474181`,
`rounded` `3405860623`, `gradient` `2385483372`, `shadow`
`3664301760`, `text` `2202395925`, `image` `3884442885`,
`clip` `1201394245`, `transform` `2190809700`, `layer`
`2336061255`).

**Honest gate status: the ADR 0084 gate still FAILS.** No gate
pass, no superiority over Skia or any competitor, and no ADR
0084 claim is made.

Correctness evidence for the rejected combined head
`a5f50d3` (run before rollback): `moon fmt --check` pass,
`moon check --target native`, `--target wasm-gc`, `--target
js`, `--target wasm` and `--target llvm` pass, `moon test
moui_sun/graphics moui_sun/text moui_sun/renderer --target
native` 1013 passed, `moon test tests/golden --target native`
4 passed, `moon test moui_sun_renderer --target native` 215
passed, `moon test moui_sun/graphics --target wasm-gc` 680
passed, `node --test` paired-lab and competitive-bench suites
26 passed, `node tests/cpu_bench/validate_report.mjs` accepts
the bench reports, and `bash scripts/check-release.sh --quick`
PASS (21 checks, 2 explicit SKIP). `node
scripts/check-sibling-mo-ui.mjs --require-pinned` FAILs on
this host for the pre-existing reason that no local MoUI
sibling checkout sits at the pin (the default `../MoUI` path
is absent); this slice touches no dependency, pin or manifest.
The white-box tests drove `sun_coverage_run_interior` against
the per-pixel sorted scan for run boundaries exactly at
`x + 0.875`, duplicate crossings, empty crossing lists, both
fill rules, and `x_end` capping; checked rotated rounded-rect
gradient fills at five angles against the 4x4 per-sample
reference; covered trigger misses (solid SourceOver
`fill_path`, rotated linear with Multiply blend, identity-
transform linear gradient) plus a rounded-scene checksum
proving `fill_span_shape` dispatch unchanged. The tests were
reverted with the production change; dirty-region accounting
was preserved exactly by construction (one contiguous span
over written pixels, gated on `did_blend`, exactly as the
per-pixel loop).

## Round 16 K2: native transparent-destination gradient kernel for layer (accepted)

Round 16 K2 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-16 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, Node `v26.13.0`, g++ `13.3.0`). A fresh
`origin/main` fetch confirmed the dispatch base was unchanged at
`8c3c06b0166cb48bc6e8fbbb563b59af5c114d46` (PR #101, Round 16 C1
record); the implementation head is
`7bf439f5718002df885067731c9bcdb8999d6b74`. The paired protocol
was the pinned interleaved protocol (`--warmup 1 --samples 7
--iterations 1`, 512x512, scale 1, `native --release`, alternating
Sun/Skia via `benchmarks/paired/lab/run-paired.mjs`) with the same
host/toolchain and pinned Skia package
`/home/chuang/Code/MoUI/moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`
(`dev-6d73578a36`; adapter binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`).
No other timing worker was running.

Eight independent pre-change runs at the exact base and eight
independent post-change runs at the exact implementation head were
retained. Four original runs of each side were followed by four
supplemental runs of each side; the supplemental runs were added
after the original batch, not used to delete evidence. Raw reports,
Markdown pairs, and available run logs are retained at
`/tmp/r16k2/pre/pre{1..4}.json`, `/tmp/r16k2/post/post{1..4}.json`,
`/tmp/r16k2/fresh-pre/fpre{1..4}.json`, and
`/tmp/r16k2/fresh-post/fpost{1..4}.json` (not committed). Every one
of the sixteen reports validates with
`benchmarks/paired/lab/validate-paired.mjs`; every report has
`status: measured`, `gate.status: fail`, and `presentMs: null` on
both sides.

Host load and contamination were not quiet in either batch, so none
of the measurements below is claimed as quiet-host evidence:

- The original four pre runs completed at `02:51:44`, `02:51:46`,
  `02:51:48`, and `02:51:49`; observed 1-minute loadavg was 1.30-1.84
  with external `census.exe` consuming about 100% of one CPU core.
- The original four post runs spanned `03:15:01`-`03:15:14`; start/end
  loadavg was `1.37-1.47 / 1.63-1.64 / 1.50` (1/5/15-minute), with
  `census.exe` at 99.9% CPU.
- During both batches, `ps` also listed a long-running defunct
  `qemu-system-x86` entry at 42.1% CPU.
- The supplemental four pre runs spanned `03:21:26`-`03:21:34`;
  loadavg was `1.50-1.54 / 1.42-1.43 / 1.41`, with a persistent
  unrelated `moonc` process at 100% CPU and the same defunct
  `qemu-system-x86` entry; `census.exe` was absent from the snapshots.
- The supplemental four post runs spanned `03:21:43`-`03:21:51`;
  loadavg was `1.60-1.66 / 1.44-1.46 / 1.42-1.43`, again with
  unrelated `moonc` at 100% CPU and the defunct `qemu-system-x86`
  entry; `census.exe` was absent.

The pre-declared clean-pool rule (exclude a Sun scene-run from the
clean pool when its median exceeds 1.3x the batch median for that
scene across the combined eight-run batch) excluded exactly one
scene-run: `post1` `shadow` had median 14.067111 ms against combined
batch median 8.3543145 ms (1.684x, threshold 10.86060885 ms). Every
other scene-run was retained; no pre scene-run was excluded. Here
`clean` names that rule's filtered pool, not a quiet-host
assertion. For context, the separate four-run pools measured `layer`
clean MoM/p95 as: original pre 8.866491 / 9.488319 ms, original post
7.007098 / 7.838114 ms, supplemental pre 9.048084 / 9.450793 ms, and
supplemental post 7.069332 / 8.008125 ms. Both independent post pools
pass the K2 layer bounds.

The implementation extends the merged K1 infrastructure rather than
introducing a parallel mechanism. A distinct fail-closed C entry
point, `moui_sun_gradient_kernel_try_transparent`, lives in the
already-linked `moui_sun/graphics/gradient_kernel.c`, so the opaque
`moui_sun_gradient_kernel_try` entry and Android manual-proof link
set are unchanged. The opaque kernel behavior remains byte-for-byte
K1 behavior, and its existing tests are unchanged. The MoonBit
eligibility proof and segment dispatcher select the opaque entry only
when the run begins at destination alpha 255 and the transparent entry
only when it begins at alpha 0; any other first alpha stays scalar.
The transparent C entry re-proves, before any write, pointer/range
bounds, finite inputs, `length_sq > 0`, both endpoint alphas 0 and both
endpoint raw values in `[0, 1]`, then proves every pixel in the segment
has destination alpha exactly 0 and recomputed raw in `[0, 1]`. Any
failure returns 0 with the destination untouched, so the existing
MoonBit scalar loop runs unchanged. On success it writes RGB as
`clamp_byte(trunc(start + delta * raw + 0.5))` with the scalar
expression order, true division, and no fused multiply-add, and writes
alpha 255. x86_64 keeps the SSE2 `_mm_cvttpd_epi32` truncating path
and the portable scalar C fallback (`volatile` barriers, scalar odd
tail); every other native architecture uses that scalar fallback.
`wasm-gc`, `js`, and `wasm` keep the pure-MoonBit fail-closed fallback
and never claim the kernel. Both existing analytic span and
coverage-row callers route each maximal contiguous `covered == 255`
run through the helper; partial coverage, non-Clamp spread,
`use_length == false`, non-opaque endpoints, alpha 1/128/254,
mixed-alpha rows, negative t, raw outside `[0, 1]`, NaN/Inf, and zero
length remain scalar. Clipping, AA edges, span boundaries,
re-anchoring, and dirty bounds are unchanged; the new tests prove
kernel-consumed and rejected runs mark identical dirty bounds.

| scene | pre raw=clean MoM ms | pre raw=clean p95 ms | post raw MoM ms | post clean MoM ms | post raw p95 ms | post clean p95 ms | post vs PR #88 | clean runs/samples |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.538529 | 0.652328 | 0.667962 | 0.667962 | 0.740154 | 0.740154 | +1.21% | 8/56 |
| `rounded` | 4.883106 | 5.240437 | 4.849799 | 4.849799 | 5.504155 | 5.504155 | +3.65% | 8/56 |
| `gradient` | 6.861987 | 7.319089 | 6.796110 | 6.796110 | 7.741126 | 7.741126 | -26.12% | 8/56 |
| `shadow` | 8.424222 | 8.652868 | 8.354314 | 8.275533 | 14.086337 | 9.104604 | -0.01% | 7/49 |
| `text` | 0.885410 | 1.047339 | 0.853643 | 0.853643 | 1.030680 | 1.030680 | -0.62% | 8/56 |
| `image` | 5.981633 | 6.410872 | 5.910932 | 5.910932 | 6.345614 | 6.345614 | -4.04% | 8/56 |
| `clip` | 1.427194 | 1.588752 | 1.408351 | 1.408351 | 1.765129 | 1.765129 | -1.72% | 8/56 |
| `transform` | 4.167454 | 4.485767 | 4.202073 | 4.202073 | 4.464039 | 4.464039 | -1.61% | 8/56 |
| `layer` | 8.976892 | 9.488319 | 7.069332 | 7.069332 | 7.919424 | 7.919424 | -17.93% | 8/56 |

Acceptance bounds for K2 are `layer` clean pooled median-of-medians
<= 8.184 ms and clean pooled p95 <= 9.071 ms, with every non-target
scene clean pooled MoM at most +5% of its PR #88 baseline (`rect`
0.660, `rounded` 4.679, `gradient` 9.199, `shadow` 8.276, `text`
0.859, `image` 6.160, `clip` 1.433, `transform` 4.271 ms), while K1's
target bounds remain `gradient` <= 8.739 / <= 9.009 ms. The combined
post clean pooled `layer` MoM is 7.069332 ms (<= 8.184 ms; -21.28%
versus the same-batch pre pool of 8.976892 ms and -17.93% vs the PR
#88 baseline of 8.614 ms) and clean pooled p95 is 7.919424 ms
(<= 9.071 ms). `gradient` is 6.796110 ms / p95 7.741126 ms, inside
the K1 target. Every non-target post clean MoM is inside its +5%
guardrail; the largest is `rounded` at +3.65%, followed by `rect` at
+1.21%. The host contamination disclosure above qualifies all of
these figures; they pass the numeric acceptance bounds but are not
presented as contamination-free evidence.

**Acceptance verdict: K2 PASSES the declared numeric bounds on a
disclosed non-quiet host and is retained.** The paired ADR 0084
frameMs-p95 gate nonetheless remains `fail` in every one of the
sixteen reports (the combined post `layer` Sun/Skia p95 ratio is
7.919424 / 6.706651 = 1.181x), and `presentMs` remains unmeasured on
both sides. No ADR 0084 full-gate pass, competitor superiority,
hardware-GPU, or unmeasured claim is made. All 18 Sun and 18 Skia
frame checksums were byte-identical and repeat-identical across all
sixteen runs and match PR #88 (Sun: `rect` `fnv1a32:1441775045`,
`rounded`
`fnv1a32:4159197229`, `gradient` `fnv1a32:1248592228`, `shadow`
`fnv1a32:1010380470`, `text` `fnv1a32:3370805912`, `image`
`fnv1a32:2153114261`, `clip` `fnv1a32:753448133`, `transform`
`fnv1a32:1044765007`, `layer` `fnv1a32:1582491690`; Skia: `rect`
`1614474181`, `rounded` `3405860623`, `gradient` `2385483372`,
`shadow` `3664301760`, `text` `2202395925`, `image` `3884442885`,
`clip` `1201394245`, `transform` `2190809700`, `layer`
`2336061255`).

Correctness evidence was collected before the paired measurements
and did not change the benchmark workload: `moon fmt --check` pass;
`moon check --target native` 297 tasks/193 warnings/0 errors,
`--target wasm-gc` 65/60/0, `--target js` 17/60/0, `--target wasm`
23/60/0, and `--target llvm` 147/60/0; `moon test moui_sun/graphics
moui_sun/text moui_sun/renderer --target native` 1023 passed,
`moon test moui_sun/graphics --target native --release` 701 passed,
`moon test moui_sun/graphics --target wasm-gc` 676 passed (the
native-only kernel tests are excluded and the pure-MoonBit fallback is
used), `moon test tests/golden --target native` 4 passed, and `moon
test moui_sun_renderer --target native` 215 passed with 0 failures
and environment skips logged for Metal, EGL/GLES, and SVG font
resolver availability. `node --test benchmarks/paired/lab/*.test.mjs
benchmarks/paired/lab/competitors/*.test.mjs` 21 passed plus
`node --test tools/competitive-bench/run.test.mjs` 8 passed (29
adjacent validator tests); Android proof native-stub tests 3 passed,
sibling guard unit tests 7 passed, and
`tests/cpu_bench/validate_report.mjs` accepted a 9-scene 512x512
5-sample smoke report. `bash scripts/check-release.sh --quick` PASS
(21 checks, 2 explicit SKIP: Linux GTK/GLib headers unavailable and
macOS native IME smoke unavailable). `node
scripts/check-sibling-mo-ui.mjs --require-pinned` FAILs on this host
for the pre-existing reason that `/home/chuang/orca/workspaces/MoUI-Sun/MoUI`
is absent; this slice touches no dependency, pin, version, manifest,
registry, tag, release, or competitor document. LLVM execution of the
C FFI stub is unavailable on this stable toolchain (`moon check
--target llvm` passes only), and macOS/Windows compilation of the C
stub was not observed here.

Observed build flags: native debug test compilation used `/usr/bin/cc
... -g -c -fwrapv -fno-strict-aliasing -ffp-contract=off -Og`; the
native release test stub trace observed the same `-g`/`-Og` flags,
while the native `--release` CPU bench trace compiled
`gradient_kernel.c` with `-c -fwrapv -fno-strict-aliasing
-ffp-contract=off -O2`. Recompiling the current C file with gcc 13.3
at `-O2` and `-Og`, each with `-ffp-contract=off` and
`-ffp-contract=fast`, passed `-std=c11 -Wall -Wextra -Werror -fwrapv
-fno-strict-aliasing`. The resulting objects export both
`moui_sun_gradient_kernel_try` and
`moui_sun_gradient_kernel_try_transparent`, contain `cvttpd2dq`
(truncating conversion), and contain no FMA instruction.

The native-only white-box suite adds 14 test blocks (25 total in
`moui_sun/graphics/gradient_kernel_wbtest.mbt`; the 11 K1 blocks are
unchanged) and compares the transparent kernel against an independent
MoonBit scalar reference. Coverage includes transparent alpha-0
success and alpha 1/128/254/255 bailouts; fully covered transparent
runs with partial edge pixels, empty runs, mixed-alpha rows,
non-Clamp spread, non-opaque endpoints, `use_length == false`,
`dx == 0` and negative `dx`, raw boundaries
`{-1, -1e-9, 0, 0.5, 1, 1+1e-9, 2}`, NaN/Inf and bad ranges, negative
t, zero length, endpoint colours at 0/255 extremes, odd tails, `.5`
and negative-half truncation cases that distinguish
`_mm_cvttpd_epi32` from rounding, 800 randomized transparent-kernel
differential cases, 240 coverage-row randomized differential cases,
and dirty-bounds equivalence for accepted, rejected, mixed-alpha,
partial-coverage, and edge-only writes. The unchanged K1 opaque
tests include its 600-case differential fuzz and still pass, and all
Sun/Skia scene checksums above remain byte-identical.

## Round 17 G/L1: fused SSE2 pre-write validation for K1/K2 (rejected, rolled back)

Round 17 G/L1 was measured on 2026-12-30 on the same Linux x86_64
development host as rounds 6-16 (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, `moonc v1.0.0-rc1+3c0520448`, Node
`v26.13.0`, GCC 13.3.0). The paired protocol used the pinned Linux
configuration (`--warmup 1 --samples 7 --iterations 1`, 512x512,
scale 1, `native --release`, alternating Sun/Skia via
`benchmarks/paired/lab/run-paired.mjs`) and the pinned Skia package
`/home/chuang/Code/MoUI/moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`
(`dev-6d73578a36`, adapter binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
matched in every run). No other paired-timing worker was live, and
the Vulkan/GPU lab was not used.

The dispatch base was `dd2ca693ad5bee1f029289405ac8efbbd639e736`
(PR #105 merge, with CPU-rendering delta zero versus
`c3c7730012ff1360ad7d8a6adb2a8d4bab86c693`). A fresh `origin/main`
fetch advanced to `bc602564fcb8373c60f909d5ac837e84f0a8a65f`
(PR #106, accessibility docs/scripts/tests/CI/scorecard only); the
CPU-relevant delta from `dd2ca69` to `bc60256` is zero bytes and zero
paths across `moui_sun`, `moui_sun_renderer`, `tests/cpu_bench`,
`tests/golden`, `benchmarks`, and `docs/cpu_benchmark.md`. The
attempted implementation head was
`fd17f3c78e0aee7e5467dbec6449f8a8cf3d1be9`; it was measured against
the exact dispatch base and then rolled back, resetting the tree to
fresh `origin/main` `bc60256`.

G/L1 kept both merged K1/K2 entry points,
`moui_sun_gradient_kernel_try` and
`moui_sun_gradient_kernel_try_transparent`, byte-for-byte callable
semantics: opaque requires destination alpha exactly 255, transparent
requires destination alpha exactly 0, and both require recomputed raw
in `[0, 1]` for every pixel. One static read-only C preflight helper
was shared by both entries. Before any write, it traversed the whole
segment two pixels per SSE2 iteration, evaluating
`((x - x0) * dx + y_term) / length_sq` with separate `_mm_sub_pd`,
`_mm_mul_pd`, `_mm_add_pd`, `_mm_div_pd`, true division, and no FMA;
`px` converted exactly to double under validated `Int32` bounds,
`x = px + 0.5`, each lane was compared independently with both
`>= 0.0` and `<= 1.0` so unordered NaN fails closed, and exact
destination alpha bytes were loaded (`255` opaque, `0` transparent).
The odd tail used the existing volatile scalar helper. Endpoint
raw/alpha checks, finite-input checks, `length_sq > 0`, pointer/range
checks, and `_mm_cvttpd_epi32` truncation remained in force.

Writes began only after the complete preflight passed. On any
predicate failure the entry returned 0 immediately with no pixel
write and no dirty update, so the unchanged MoonBit scalar reference
loop ran. The existing SSE2 pack/write loops, channel
truncation/clamp/pack, alpha writes, pixel order, and dirty-bounds
logic were not duplicated or changed. Eligibility and dispatch
(`gradient_kernel_eligible`, `Canvas::try_gradient_kernel_segment`,
and both gradient callers in `canvas_shape_coverage.mbt`) were
unchanged; no MoonBit API, LUT, caller gate, heap/scratch buffer, or
Skia dependency was added. x86_64 used baseline SSE2, other native
targets kept the portable scalar C fallback, and wasm-gc/js/wasm kept
the existing fail-closed pure-MoonBit fallback in `moon.pkg`.

Sixteen independent runs were collected and retained: four original
pre-change runs at the exact base (`pre1`-`pre4`), four original
post-change runs at the exact implementation head (`post1`-`post4`),
four supplemental pre-change runs (`fpre1`-`fpre4`), and four
supplemental post-change runs (`fpost1`-`fpost4`). Raw reports,
Markdown pairs, runner logs, and load snapshots remain at
`/tmp/r17gl1/` (not committed). The first setup attempt for `pre1`
failed before timing in its pre-run snapshot helper and was retained
as `pre-pre1.setup-fail.log`; the timed `pre1` run was rerun and
retained. No timed evidence was deleted. Every one of the sixteen
reports validates with `benchmarks/paired/lab/validate-paired.mjs`,
reports `status: measured`, `gate.status: fail`, and `presentMs: null`
on both Sun and Skia.

The clean-pool rule was pre-declared before collecting timing
evidence: exclude a Sun scene-run from the clean pool when its scene
median exceeds 1.3x the combined batch median for that scene across
the whole pre+post batch, and retain and report every excluded run.
Raw pooled values use all runs; clean pooled values use retained runs
with MoM as the median of run medians and p95 as the nearest-rank p95
of pooled raw samples. The rule excluded exactly one scene-run:
`fpre4` `rect` had median 1.161525 ms against combined batch median
0.6706735 ms (1.731878x, threshold 0.87187555 ms). Therefore `rect`
clean pools contain 7 runs / 49 samples, and every other scene contains
8 runs / 56 samples; every post pool retains all 8 runs / 56 samples.

Host load and contamination were not quiet in any batch, so none of
the figures below is quiet-host evidence. Start/end snapshot windows
and 1/5/15-minute load averages were:

| run | snapshot window (Asia/Shanghai) | load start | load end |
| --- | --- | --- | --- |
| `pre1` | `05:44:25`-`05:44:59` | 1.53 / 2.30 / 2.01 | 1.82 / 2.29 / 2.01 |
| `pre2` | `05:45:04`-`05:45:06` | 1.83 / 2.28 / 2.01 | 1.83 / 2.28 / 2.01 |
| `pre3` | `05:45:06`-`05:45:08` | 1.83 / 2.28 / 2.01 | 1.85 / 2.28 / 2.01 |
| `pre4` | `05:45:08`-`05:45:10` | 1.85 / 2.28 / 2.01 | 1.85 / 2.28 / 2.01 |
| `post1` | `05:45:18`-`05:45:53` | 1.72 / 2.23 / 2.00 | 2.01 / 2.25 / 2.01 |
| `post2` | `05:45:53`-`05:45:55` | 2.01 / 2.25 / 2.01 | 2.01 / 2.25 / 2.01 |
| `post3` | `05:45:55`-`05:45:57` | 2.01 / 2.25 / 2.01 | 2.01 / 2.25 / 2.01 |
| `post4` | `05:45:57`-`05:45:58` | 2.01 / 2.25 / 2.01 | 2.01 / 2.25 / 2.01 |
| `fpre1` | `05:47:11`-`05:47:12` | 1.34 / 2.00 / 1.94 | 1.34 / 2.00 / 1.94 |
| `fpre2` | `05:47:12`-`05:47:14` | 1.39 / 2.00 / 1.94 | 1.39 / 2.00 / 1.94 |
| `fpre3` | `05:47:14`-`05:47:16` | 1.39 / 2.00 / 1.94 | 1.39 / 2.00 / 1.94 |
| `fpre4` | `05:47:16`-`05:47:18` | 1.39 / 2.00 / 1.94 | 1.44 / 2.00 / 1.94 |
| `fpost1` | `05:47:19`-`05:47:21` | 1.44 / 2.00 / 1.94 | 1.44 / 2.00 / 1.94 |
| `fpost2` | `05:47:21`-`05:47:23` | 1.44 / 2.00 / 1.94 | 1.49 / 2.00 / 1.94 |
| `fpost3` | `05:47:23`-`05:47:25` | 1.49 / 2.00 / 1.94 | 1.49 / 2.00 / 1.94 |
| `fpost4` | `05:47:25`-`05:47:27` | 1.49 / 2.00 / 1.94 | 1.49 / 2.00 / 1.94 |

Every start and end snapshot listed persistent unrelated
`census.exe` PID 3345814 at 99.9% of one CPU core, long-running
defunct `qemu-system-x86` PID 3787195 reported at 42.0%, Orca main
Node PID 301899 at 15.4%, Magpie web PID 964211 at 6.6%, Codex
app-servers at 2.5/2.4/2.2/1.8%, and unrelated esbuild services at
1.2/1.1/1.1%. `post1` end and `post2` snapshots additionally listed
unrelated `gh` PID 3374508 at 11.4% and 10.7%. Supplemental post
snapshots also showed transient Orca `worker-read` Node activity
(120% in an `fpost1` snapshot and 116% in an `fpost2` snapshot) and
orchestration inspection Python/zsh work up to 6.6%; own run-driver
shells appeared at up to 60%. These snapshots and processes are
retained in `/tmp/r17gl1/load/`; the contamination is disclosed,
not corrected for, and the numeric results are not presented as
quiet-host evidence.

The pooled timing results are shown below with raw/clean pairs for
both MoM and p95 (milliseconds):

| scene | pre MoM raw / clean | pre p95 raw / clean | post MoM raw / clean | post p95 raw / clean | post vs PR #88 | clean runs/samples |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.671655 / 0.669054 | 1.181392 / 0.766593 | 0.665586 / 0.665586 | 0.784869 / 0.784869 | +0.85% | 7/49 |
| `rounded` | 5.026405 / 5.026405 | 6.595842 / 6.595842 | 4.774545 / 4.774545 | 5.794388 / 5.794388 | +2.04% | 8/56 |
| `gradient` | 6.863731 / 6.863731 | 7.297730 / 7.297730 | 6.293086 / 6.293086 | 7.165686 / 7.165686 | -31.59% | 8/56 |
| `shadow` | 8.513494 / 8.513494 | 9.026292 / 9.026292 | 8.240521 / 8.240521 | 11.818486 / 11.818486 | -0.43% | 8/56 |
| `text` | 0.891699 / 0.891699 | 1.109279 / 1.109279 | 0.878007 / 0.878007 | 1.096026 / 1.096026 | +2.21% | 8/56 |
| `image` | 6.070758 / 6.070758 | 7.370392 / 7.370392 | 5.992868 / 5.992868 | 6.458354 / 6.458354 | -2.71% | 8/56 |
| `clip` | 1.421188 / 1.421188 | 1.591870 / 1.591870 | 1.449918 / 1.449918 | 1.986619 / 1.986619 | +1.18% | 8/56 |
| `transform` | 4.236261 / 4.236261 | 4.664796 / 4.664796 | 4.318933 / 4.318933 | 4.622271 / 4.622271 | +1.12% | 8/56 |
| `layer` | 6.986846 / 6.986846 | 7.702573 / 7.702573 | 6.625967 / 6.625967 | 8.000619 / 8.000619 | -23.08% | 8/56 |

The clean post `gradient` MoM of 6.293086 ms passes the incremental
ceiling `<= 6.456304 ms` and the PR #88 bound `<= 8.739 ms`; its clean
pooled p95 of 7.165686 ms passes `<= 7.354070 ms` and `<= 9.009 ms`.
The clean post `layer` MoM of 6.625967 ms passes the incremental
ceiling `<= 6.715865 ms` and PR #88 bound `<= 8.184 ms`, and its p95
is inside the PR #88 bound `<= 9.071 ms`, but its clean pooled p95 of
8.000619 ms exceeds the incremental ceiling `<= 7.523453 ms`.
The clean post target scenes also remain below their PR #88 baseline
MoMs (`gradient` 9.199 ms, `layer` 8.614 ms).

All seven non-target scenes pass both +5% MoM guardrails: `rect`
0.665586 <= 0.693000 (PR #88) and 0.702507 (own pre pool); `rounded`
4.774545 <= 4.912950 and 5.277725; `shadow` 8.240521 <= 8.689800 and
8.939168; `text` 0.878007 <= 0.901950 and 0.936284; `image`
5.992868 <= 6.468000 and 6.374296; `clip` 1.449918 <= 1.504650 and
1.492247; `transform` 4.318933 <= 4.484550 and 4.448074.

ADR p95 closure against the pinned matched Skia adapter fails for
both target scenes. Post-pooled Skia p95 is 6.158570 ms for `gradient`
(Sun/Skia ratio 7.165686 / 6.158570 = 1.164x, above the
6.684039 ms / 1.1x closure) and 6.674236 ms for `layer` (Sun/Skia
ratio 8.000619 / 6.674236 = 1.199x, above the 7.377316 ms / 1.1x
closure). Every paired report's overall ADR 0084 gate is `fail`;
per-run target and scene p95 ratios are reported below (`P` means
Sun p95 <= 1.1x Skia p95, `F` means above):

| run | gate | rect | rounded | gradient | shadow | text | image | clip | transform | layer |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pre1` | fail | 0.782x P | 2.100x F | 1.088x P | 0.322x P | 1.057x P | 1.023x P | 1.026x P | 2.996x F | 1.119x F |
| `pre2` | fail | 0.663x P | 2.323x F | 1.132x F | 0.283x P | 0.963x P | 0.900x P | 0.895x P | 2.605x F | 1.063x P |
| `pre3` | fail | 0.830x P | 2.587x F | 1.144x F | 0.294x P | 0.948x P | 0.946x P | 0.913x P | 2.656x F | 1.053x P |
| `pre4` | fail | 0.772x P | 2.825x F | 1.257x F | 0.294x P | 1.002x P | 0.881x P | 0.964x P | 2.742x F | 1.155x F |
| `fpre1` | fail | 0.735x P | 2.414x F | 1.088x P | 0.305x P | 0.896x P | 1.375x F | 1.024x P | 2.769x F | 1.084x P |
| `fpre2` | fail | 0.853x P | 2.614x F | 1.254x F | 0.327x P | 1.023x P | 1.054x P | 1.028x P | 2.924x F | 1.278x F |
| `fpre3` | fail | 0.833x P | 3.356x F | 1.207x F | 0.297x P | 1.052x P | 0.977x P | 0.981x P | 2.336x F | 1.243x F |
| `fpre4` | fail | 1.374x F | 3.709x F | 1.031x P | 0.282x P | 1.023x P | 0.972x P | 0.945x P | 2.754x F | 1.067x P |
| `post1` | fail | 0.740x P | 2.779x F | 1.093x P | 0.285x P | 0.943x P | 0.953x P | 1.071x P | 2.743x F | 1.025x P |
| `post2` | fail | 0.752x P | 2.392x F | 1.055x P | 0.486x P | 0.951x P | 0.969x P | 1.021x P | 2.895x F | 1.139x F |
| `post3` | fail | 0.957x P | 2.936x F | 1.164x F | 0.329x P | 0.984x P | 0.991x P | 1.553x F | 2.893x F | 1.594x F |
| `post4` | fail | 0.717x P | 2.329x F | 1.007x P | 0.267x P | 0.948x P | 0.981x P | 0.992x P | 2.813x F | 1.274x F |
| `fpost1` | fail | 0.750x P | 2.430x F | 1.057x P | 0.276x P | 0.964x P | 1.011x P | 0.994x P | 2.985x F | 1.174x F |
| `fpost2` | fail | 0.867x P | 2.526x F | 1.208x F | 0.301x P | 0.905x P | 0.993x P | 1.345x F | 2.636x F | 1.228x F |
| `fpost3` | fail | 0.764x P | 2.534x F | 1.096x P | 0.279x P | 1.045x P | 0.912x P | 0.874x P | 2.753x F | 1.002x P |
| `fpost4` | fail | 0.853x P | 2.335x F | 1.042x P | 0.285x P | 1.007x P | 0.975x P | 1.018x P | 2.843x F | 1.103x F |

All 18 Sun and 18 Skia frame checksums were byte-identical and
repeat-identical across all sixteen retained runs and match PR #88:

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `fnv1a32:2336061255` |

**Acceptance verdict: Round 17 G/L1 FAILS and is reverted.**
`gradient` passes the incremental MoM/p95 bounds and PR #88 bounds
but fails the ADR p95 ceiling and 1.1x matched-Skia gate. `layer`
passes the MoM bounds and PR #88 bounds but fails the incremental p95
bound (`8.000619 > 7.523453`) and the ADR p95 ceiling/1.1x gate.
All non-target guardrails and checksum gates pass, but both targets
must pass; the paired numeric acceptance gate therefore misses. The
production kernel change and its tests were rolled back, the tree
was reset to fresh `origin/main` `bc60256`, and this docs-only section
is the surviving artifact. No ADR 0084 full-gate pass, superiority,
hardware-GPU, quiet-host, or `presentMs` claim is made (`presentMs`
was unmeasured/`null` on both sides in every report).

Correctness evidence was collected on attempted head
`fd17f3c` before the paired measurements and then reverted with the
production change. `moon fmt --check` passed. `moon check --target
native` ran 297 tasks with 193 warnings and 0 errors; wasm-gc ran
65 tasks/60 warnings/0 errors; js ran 17/60/0; wasm ran 23/60/0;
and llvm ran 147/60/0. Stable LLVM execution was check-only: linking
failed with `LLVM backend is disabled`, so no LLVM runtime claim is
made. `moon test moui_sun/graphics moui_sun/text moui_sun/renderer
--target native` reported 1032 passed and 0 failed; `moon test
moui_sun/graphics --target native --release` reported 710 passed and
0 failed (701 baseline tests plus 9 added test blocks); `moon test
moui_sun/graphics --target wasm-gc` reported 676 passed and 0 failed
(native-only kernel tests excluded, pure-MoonBit fallback exercised);
`moon test tests/golden --target native` reported 4 passed; and
`moon test moui_sun_renderer --target native` reported 215 passed
with environment skips recorded for Metal, EGL/GLES display, and the
SVG font resolver. Adjacent Node validators reported 21 paired-lab /
competitor tests, 8 competitive-bench tests, 3 Android proof
native-stub tests, and 7 sibling-guard unit tests passed. The
`node scripts/check-sibling-mo-ui.mjs --require-pinned` diagnostic
failed only because the local sibling MoUI checkout is absent; this
is diagnostic-only and no dependency, pin, version, manifest,
registry, tag, or release was touched. `bash
scripts/check-release.sh --quick` passed with 21 checks and 2
explicit SKIPs (Linux GTK/GLib headers unavailable and macOS native
IME smoke unavailable). A `native --release` 512x512 5-sample CPU
smoke report matched all nine Sun scene checksums and passed
`tests/cpu_bench/validate_report.mjs`.

Observed C compilation flags were `/usr/bin/cc ... -I/home/chuang/.moon/include -g -c -fwrapv -fno-strict-aliasing -ffp-contract=off -Og`
for the debug test trace, the same `-g`/`-Og` flags in the release
test artifact trace, and `-c -fwrapv -fno-strict-aliasing
-ffp-contract=off -O2` in the `native --release` CPU benchmark trace.
Recompiling the attempted C file with GCC 13.3 under
`-std=c11 -Wall -Wextra -Werror -fwrapv -fno-strict-aliasing` passed
all four combinations of `-O2`/`-Og` and `-ffp-contract=off`/`fast`.
All four objects contained the static preflight symbol and both
exported entry symbols, contained `cvttpd2dq`, contained no
FMA instruction (`fma`/`vfm`), and used SSE2 `xmm` operations only
(no `ymm` or `zmm`).

The native-only white-box suite added 9 test blocks (34 total in
`moui_sun/graphics/gradient_kernel_wbtest.mbt`; the existing 25
K1/K2 blocks were unchanged) and compared both entry points against
an independently written MoonBit scalar reference. Coverage included
success/failure differentials for every count 0..17 (odd tails and
pair boundaries), raw boundaries `{-1, -1e-9, -0, 0, 0.5, 1,
1+1e-9, 2, +/-Inf, NaN}`, negative/zero `dx`, zero/negative
`length_sq`, endpoint raw/alpha failures, interior failure with both
endpoints passing, alpha 255 all-opaque success and alpha 0
all-transparent success, and mixed-alpha rejections (254, 128, 1,
first/last mismatches) with full destination-byte and dirty-bounds
snapshots proving unchanged fallback output. It also covered
nonfinite x/y/color inputs, out-of-range `first_px/count/y`, width
edges, empty segments, endpoint-colour extremes, `.5` and
negative-half truncation distinguishing `_mm_cvttpd_epi32` from
`_mm_cvtpd_epi32`, 1,200 randomized differential cases per entry
point, row-level dirty-bounds equivalence for accepted, rejected,
mixed-alpha, partial-coverage, edge-only, multiple-run, and
zero-gap runs, explicit kernel-attempt/success/fail-closed/miss/no
duplicate-write assertions, and trigger misses for non-Clamp,
non-opaque endpoints, `use_length=false`, zero length, and
`covered < 255`. The existing K1/K2 tests, golden tests, and
rendering tests passed unchanged; all new tests were reverted with
the production change. The audit's deterministic attribution counters
(1,120 `gradient` K1 attempts/successes/0 failures and 299,072
written pixels; 690 `layer` K2 attempts/successes/0 failures and
170,454 written pixels; 38 scalar-tail writes preserved) were not
retained as instrumentation and are not reported as measured here.

## Round 17 L2-MS: layer-gated opaque-destination Multiply/Screen composite kernel (accepted)

Round 17 L2-MS was measured on 2026-12-30 on the same Linux x86_64
development host as recent rounds (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, `moonc v1.0.0-rc1+3c0520448`, Node `v26.13.0`,
GCC `13.3.0`, git `2.43.0`, gh `2.45.0`). A fresh `origin/main` fetch
confirmed main advanced from dispatch base
`dd2ca693ad5bee1f029289405ac8efbbd639e736` to
`22c4c3ef486182ad3ecf7b01fcb6294492bc8572` (PR #109), with zero
changed paths or bytes across the CPU-relevant trees `moui_sun`,
`moui_sun_renderer`, `tests/cpu_bench`, `tests/golden`, `benchmarks`,
and `tools`; only documentation advanced. The paired implementation
head measured here is
`8a0362c37d1267e0aa024d594050ae0220f2e4ae`; this record is a
subsequent docs-only commit. The paired protocol was the pinned
interleaved PR #88 protocol (`--warmup 1 --samples 7 --iterations 1`,
512x512, scale 1, `native --release`, alternating Sun/Skia via
`benchmarks/paired/lab/run-paired.mjs`) with the same host/toolchain
and pinned Skia package
`/home/chuang/Code/MoUI/moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`
(`dev-6d73578a36`; adapter binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
matched in every run). This slice invoked only one paired-timing
worker.

The implementation adds a distinct fail-closed native entry
`moui_sun_composite_kernel_try` in the new standard-C/SSE2 file
`moui_sun/graphics/composite_kernel.c`, registered as a `native-stub`
in `moui_sun/graphics/moon.pkg` alongside the existing gradient
kernel. Only `SunRasterRenderer::composite_layer_pixmap`'s `NoMask`
`Multiply`/`Screen` branch calls it, for fill paint, none/identity
filter, and a nonempty clipped rectangle; `draw_pixmap`,
`draw_pixmap_rect`, image/canvas paths, masks, `SourceOver`, and other
modes keep the unchanged MoonBit reference path. The gate checks
source/destination bounds and strides, byte lengths, non-null
pointers, non-overlap of source/destination/LUT/dirty buffers, and
the unchanged 256-byte monotone `source_alpha_lut` result, then
preflights every destination pixel in the clipped rectangle for
alpha exactly 255 before the first write. Any failure returns 0 with
destination bytes and dirty bounds untouched, so the caller runs the
unchanged MoonBit composite and produces baseline-identical output
and dirty bounds. Clipping, source-rect cropping and translation,
paint opacity/blend handling, dirty marking, and channel order are
preserved. The kernel borrows the existing source-alpha LUT; it
rebuilds no product table, creates no 65,536-entry div255 LUT, uses no
floating point or FMA, and keeps production closure Skia-free.

For every `sa > 0` pixel, destination alpha is proven 255 and the
per-channel inline arithmetic is
`clamp_byte((a * b + 127) / 255)` for Multiply and
`255 - clamp_byte(((255 - a) * (255 - b) + 127) / 255)` for Screen,
followed by `(blended * sa + dst * (255 - sa) + 127) / 255` and an
alpha-255 write. The largest reachable product or lerp numerator is
65,152. The x86_64 path processes two pixels per SSE2 iteration with
scalar special-case/tail handling and divides by the bounded exact
sequence `mulhi_epu16(numerator, 32897) >> 7`, proven equal to
`floor(numerator / 255)` over `0..65535`; the scalar path uses literal
unsigned `/ 255u` arithmetic matching MoonBit's nonnegative `Int32`
division. `sa == 0` pixels are skipped and contribute nothing to
dirty bounds; `sa == 255` follows the same formula. Dirty bounds use
the same `sa > 0` row min/max/top/bottom union as
`blend_pixmap_multiply_screen`, including a zero result when no pixel
writes. x86_64 uses baseline SSE2; other native architectures use the
portable scalar C fallback; `wasm-gc`, `js`, and `wasm` use the
unchanged MoonBit fallback wrapper returning "not taken" so the
reference loop runs. Android manual-link scripts
`scripts/android/build.sh` and `scripts/android/run-jvm-proof.sh`
compile and link `composite_kernel.c`, and
`scripts/android/android-proof-native-stubs.test.mjs` regression-guards
those link lists; `scripts/android/README.md` records the same link
set. No prohibited path, dependency, version, pin, manifest, registry,
tag, release, MoUI path, or GPU/Vulkan code was touched.

The audit's deterministic attribution expectation for the benchmark
`layer` scene was 2 Multiply/Screen composite calls, 113,160 bbox
pixels, 1,146 `sa == 0` skipped pixels, 112,014 opaque-destination
pixels, and 0 other destination alpha pixels. No throwaway-clone
instrumentation was retained, so these audit counters are an
expectation, not a fresh measurement claimed here; the white-box tests
prove written bytes, skip behavior, and dirty bounds unchanged.

Eight independent runs were retained: four pre-change (`pre1`-`pre4`)
at exact base `22c4c3e` and four post-change (`post1`-`post4`) at exact
implementation head `8a0362c`, with every run retained and none used to
delete evidence. Reports, Markdown pairs, runner logs, and load
snapshots remain under `/tmp/r17l2ms/pre/pre{1..4}.json`,
`/tmp/r17l2ms/post/post{1..4}.json`, and `/tmp/r17l2ms/load/` (not
committed). All eight reports validate as `status: measured`, have
`presentMs: null` for Sun and Skia, and report overall ADR 0084 gate
`fail`. The pre-declared clean-pool rule excludes a Sun scene-run when
its scene median exceeds 1.3x the combined pre+post batch median for
that scene (median of the eight per-run scene medians), retaining and
reporting excluded runs. Combined batch medians / 1.3x thresholds
were: `rect` 0.6722985 / 0.87398805; `rounded` 4.918715 / 6.3943295;
`gradient` 6.9243185 / 9.00161405; `shadow` 8.445509 / 10.9791617;
`text` 0.8849665 / 1.15045645; `image` 6.130575 / 7.9697475; `clip`
1.460497 / 1.8986461; `transform` 4.268359 / 5.5488667; `layer`
6.336425 / 8.2373525. No run exceeded its threshold, so no exclusion
was applied and raw and clean pools are identical (4 runs / 28 samples
per scene on each side). Raw pooled figures use all Sun samples;
clean pooled MoM is the median of retained run medians and p95 is the
nearest-rank p95 of pooled retained samples, in milliseconds:

| scene | pre raw=clean MoM / p95 | post raw=clean MoM / p95 | post vs PR #88 MoM | post vs pre MoM |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 0.670977 / 0.745345 | 0.672828 / 0.757248 | +1.94% | +0.28% |
| `rounded` | 4.952065 / 5.089335 | 4.834861 / 5.041106 | +3.33% | -2.37% |
| `gradient` | 6.980692 / 7.273215 | 6.869416 / 7.067765 | -25.32% | -1.59% |
| `shadow` | 8.496889 / 8.971342 | 8.443835 / 8.728525 | +2.03% | -0.62% |
| `text` | 0.936430 / 1.149553 | 0.865930 / 1.092916 | +0.81% | -7.53% |
| `image` | 6.166812 / 6.337322 | 6.023839 / 7.539909 | -2.21% | -2.32% |
| `clip` | 1.498128 / 1.570846 | 1.411998 / 1.505418 | -1.47% | -5.75% |
| `transform` | 4.279945 / 4.565749 | 4.218729 / 4.486536 | -1.22% | -1.43% |
| `layer` | 6.994301 / 7.297354 | 5.493650 / 6.029446 | -36.22% | -21.46% |

The clean post `layer` MoM of 5.493650 ms passes both the incremental
ceiling `<= 6.715865 ms` and the relative bound `<= 0.95x` the pre
clean pool `6.994301 ms` (0.785447x; threshold 6.644586 ms); its clean
p95 of 6.029446 ms passes `<= 7.523453 ms` and `<= 0.95x` the pre
clean pool `7.297354 ms` (0.826251x; threshold 6.932486 ms). Both are
also inside the PR #88 bounds `<= 8.184 ms` / `<= 9.071 ms`. Every
post clean non-target MoM stays inside both +5% guardrails: `rect`
0.672828 <= 0.693000 (PR #88) and 0.704526 (own pre pool); `rounded`
4.834861 <= 4.912950 and 5.199668; `gradient` 6.869416 <= 9.658950
and 7.329726; `shadow` 8.443835 <= 8.689800 and 8.921733; `text`
0.865930 <= 0.901950 and 0.983251; `image` 6.023839 <= 6.468000 and
6.475153; `clip` 1.411998 <= 1.504650 and 1.573034; `transform`
4.218729 <= 4.484550 and 4.493942. `gradient` also remains inside its
accepted K1 bounds: MoM 6.869416 <= 8.739 ms and p95 7.067765 <=
9.009 ms.

Matched-Skia post clean pool, Sun p95 / pooled Skia p95 ratio, and
layer ADR p95 closure (`<= 1.1x`) are shown below (`P` means the
scene ratio is at most 1.1x, `F` means above):

| scene | post Skia MoM / p95 ms | post Sun/Skia p95 ratio | gate |
| --- | ---: | ---: | --- |
| `rect` | 0.552863 / 0.921552 | 0.821709x | P |
| `rounded` | 2.015481 / 2.188457 | 2.303498x | F |
| `gradient` | 6.067550 / 6.562606 | 1.076975x | P |
| `shadow` | 29.333083 / 31.030405 | 0.281289x | P |
| `text` | 1.036425 / 1.056835 | 1.034141x | P |
| `image` | 6.080398 / 6.730977 | 1.120180x | F |
| `clip` | 1.469583 / 1.509494 | 0.997300x | P |
| `transform` | 1.543040 / 1.622477 | 2.765239x | F |
| `layer` | 6.302665 / 6.562938 | 0.918711x | P |

The post `layer` matched-Skia ratio 6.029446 / 6.562938 = 0.918711x
(0.919x) is inside 1.1x and inside the disclosed post-K2 ceiling
6.029446 <= 7.377316 ms, so layer ADR p95 closure is observed for this
pool. ADR 0084 full gate still `fail`s in every one of the eight
reports (combined post `rounded` 2.303x, `transform` 2.765x, `image`
1.120x fail); no ADR 0084 full-gate pass is claimed. Per-run gate
state and Sun/Skia p95 ratios (`P` = pass, `F` = fail) are:

| run | gate | rect | rounded | gradient | shadow | text | image | clip | transform | layer |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pre1` | fail | 0.792365x P | 2.423920x F | 1.208721x F | 0.314016x P | 0.950803x P | 1.025766x P | 1.051351x P | 2.826154x F | 1.159637x F |
| `pre2` | fail | 0.793120x P | 2.447878x F | 1.353287x F | 0.284951x P | 0.775061x P | 0.967944x P | 0.997123x P | 3.562524x F | 0.989504x P |
| `pre3` | fail | 0.809383x P | 2.484949x F | 1.087260x P | 0.285691x P | 1.060415x P | 0.997012x P | 1.055232x P | 2.838173x F | 1.112425x F |
| `pre4` | fail | 0.668917x P | 2.354125x F | 1.065436x P | 0.284221x P | 1.015097x P | 1.019530x P | 0.994609x P | 2.879115x F | 1.210893x F |
| `post1` | fail | 0.688048x P | 2.221055x F | 1.033611x P | 0.271093x P | 0.938966x P | 1.201004x F | 0.952317x P | 2.541523x F | 0.843934x P |
| `post2` | fail | 0.754672x P | 2.431929x F | 1.113407x F | 0.292698x P | 1.160896x F | 1.026490x P | 1.005302x P | 2.779935x F | 0.919429x P |
| `post3` | fail | 0.813697x P | 2.415244x F | 1.138706x F | 0.291322x P | 0.959500x P | 0.952035x P | 1.003178x P | 2.792391x F | 0.939852x P |
| `post4` | fail | 0.879669x P | 2.452793x F | 1.201414x F | 0.291801x P | 0.961239x P | 0.873248x P | 0.988776x P | 2.792174x F | 0.874794x P |

All nine Sun and nine Skia scene checksums (18 side-scene checksum
pairs; 72 Sun and 72 Skia observations) were byte-identical and
repeat-identical across all eight runs to PR #88:

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `fnv1a32:2336061255` |

Host load and contamination were not quiet, so none of the timing
figures is claimed as quiet-host evidence. Each run captured
before/during_early/during_late/after snapshots (UTC windows in the
table; Asia/Shanghai local time is UTC+8: 09:41:11-09:41:32) plus a
0.5-second load stream. Loadavg 1/5/15-minute values were:

| run | UTC window | before 1/5/15 | during early 1/5/15 | during late 1/5/15 | after 1/5/15 |
| --- | --- | ---: | ---: | ---: | ---: |
| `pre1` | `01:41:11`-`01:41:13` | 1.52/1.64/1.60 | 1.52/1.64/1.60 | 1.52/1.64/1.60 | 1.52/1.64/1.60 |
| `pre2` | `01:41:13`-`01:41:15` | 1.52/1.64/1.60 | 1.52/1.64/1.60 | 1.52/1.64/1.60 | 1.52/1.64/1.60 |
| `pre3` | `01:41:15`-`01:41:18` | 1.56/1.65/1.60 | 1.56/1.65/1.60 | 1.56/1.65/1.60 | 1.56/1.65/1.60 |
| `pre4` | `01:41:18`-`01:41:20` | 1.56/1.65/1.60 | 1.56/1.65/1.60 | 1.56/1.65/1.60 | 1.56/1.65/1.60 |
| `post1` | `01:41:23`-`01:41:25` | 1.51/1.63/1.60 | 1.51/1.63/1.60 | 1.51/1.63/1.60 | 1.51/1.63/1.60 |
| `post2` | `01:41:25`-`01:41:27` | 1.51/1.63/1.60 | 1.55/1.64/1.60 | 1.55/1.64/1.60 | 1.55/1.64/1.60 |
| `post3` | `01:41:27`-`01:41:30` | 1.55/1.64/1.60 | 1.55/1.64/1.60 | 1.55/1.64/1.60 | 1.55/1.64/1.60 |
| `post4` | `01:41:30`-`01:41:32` | 1.55/1.64/1.60 | 1.59/1.65/1.61 | 1.59/1.65/1.61 | 1.59/1.65/1.61 |

Persistent unrelated processes in the snapshots included
`census.exe` PID 3481471 at 99.9% of one CPU core, defunct
`qemu-system-x86` PID 3787195 at 41.7%, Orca main Node PID 301899 at
15.3%, Magpie web PID 964211 at 6.6%, Codex app-servers at
2.2/2.1/1.7/1.7/1.7/1.6%, and unrelated esbuild services at
1.2/1.1/1.1%. Own processes appearing during runs included
`cpu_bench.exe` at about 118-140% early, `moon` at about 50-55%, the
run driver at 13.4-19.2%, and the driver shell transiently; no `moonc`
appeared in these run snapshots. Snapshots are retained in
`/tmp/r17l2ms/load/`; contamination was disclosed, not corrected for,
and no unrelated process was killed. No quiet-host, superiority,
hardware-GPU, or measured `presentMs` claim is made.

Correctness evidence was collected before paired timing and did not
change the benchmark workload. `moon fmt --check` passed (544 tasks).
Native tests passed with zero failures: `moui_sun/graphics` 713/713
(701 baseline blocks plus 12 added white-box blocks), native release
`moui_sun/graphics` 713/713, `moui_sun_renderer` 216/216 (215 baseline
plus 1 added renderer block; environment skips logged for Metal,
EGL/GLES, and SVG font resolver availability), `moui_sun/text`
172/172, and `tests/golden` 4/4. `moon test moui_sun/graphics
--target wasm-gc` passed 676/676, exercising the unchanged
pure-MoonBit fallback with native-only kernel tests excluded;
`moui_sun_renderer` itself does not support wasm-gc (native-only
package error), and the combined text/renderer wasm-gc invocation ran
only `moui_sun/text` at 172/172. `moon check` ran native 39 tasks/193
warnings/0 errors, wasm-gc 65/60/0, js 17/60/0, wasm 23/60/0, and llvm
147/60/0. LLVM was check-only: stable execution failed with `LLVM
backend is disabled`, so no LLVM runtime claim is made. `node --test`
passed 23 tests, 0 failed (18 paired-lab validator tests and 5 Android
native-stub link regression tests). `bash scripts/check-release.sh
--quick` passed with 21 checks and 2 explicit SKIPs (Linux GTK/GLib
headers unavailable and macOS native IME smoke unavailable); its
embedded native run reported 1109/1109 combined tests, renderer
216/216, golden 4/4, capabilities 4/4, IME suites 20/20 and core 9/9,
IME hosts 48/48, and pure-C host-engine 127/127. Android host
build/JVM proof runs produced explicit SKIPs because
`ANDROID_NDK_HOME`/`ANDROID_NDK_ROOT`/`ANDROID_HOME` were unset and
`java`/`javac` were unavailable; the Node link-list regression tests
passed, and real NDK/JVM link confirmation is reported when observed
in PR CI (not claimed from the host run). The pinned sibling guard
diagnostic failed only because
`/home/chuang/orca/workspaces/MoUI-Sun/MoUI` is absent; this is
diagnostic-only and no dependency, pin, version, manifest, registry,
tag, release, or competitor document was touched.

Observed debug/release-test C flags were `/usr/bin/cc ... -I/home/chuang/.moon/include -g -c -fwrapv -fno-strict-aliasing -ffp-contract=off -Og`,
and the native release CPU bench trace compiled `composite_kernel.c`
with `-c -fwrapv -fno-strict-aliasing '-ffp-contract=off' -O2`.
Manual GCC 13.3 compiles passed `-std=c11 -Wall -Wextra -Werror
-fwrapv -fno-strict-aliasing` for all four combinations of
`-O2`/`-Og` with `-ffp-contract=off`/`fast`. Inspected manual and
release objects export `moui_sun_composite_kernel_try` and contain
the local scalar writer; the static preflight is inlined. Object
disassembly contains SSE2 integer `pmullw`, `pmulhuw`, `psrlw $0x7`,
`paddw`, `psubw`, `pminsw`, `pandn`, and `packuswb` in the intended
sequence, with no FMA (`fma`/`vfm`), no floating-point instructions,
no `cvttpd`, and no `ymm`/`zmm` in the inspected objects.

The native-only white-box suite adds 12 blocks in
`moui_sun/graphics/composite_kernel_wbtest.mbt` and 1 trigger-bypass
block in `moui_sun_renderer/renderer_layer_wbtest.mbt`; existing
`pixmap_blend_test`, `canvas_layer_blend_wbtest`, golden, and
rendering tests remain unchanged and pass. The exhaustive formula
test independently checks the SSE2 reciprocal sequence and literal
division against MoonBit division for every numerator `0..65152`,
checks all 65,536 byte pairs for Multiply and Screen product
complementation against `blend_byte_product_table`, checks both
lerp formulas and exact divisions over every `sa` 0..255 for all
65,536 pairs, and asserts both maximum numerators are 65,152. The FFI
suite matches the current MoonBit reference for all 65,536 byte pairs
in each mode (256x256 pixmap, opacity 1.0), channel extremes
0/1/127/254/255, all source alphas including `sa=0` skip and
`sa=255` exactness, opacity tables `NaN`, -1, 0, 0.37, 0.63, 1, and
2, and direct LUT checks for NaN/<0/>1. Geometry tests cover row and
column clipping, source/destination offsets, `PixelRect` and canvas
cropping, odd widths 1/3/5/7/9, tails, empty rectangles/pixmaps, and
custom-stride padding boundaries. Mixed destination alpha 254, 0, 1,
and 128 at first/middle/last pixel positions is rejected before any
write, with byte and dirty-bounds snapshots proving unchanged
fallback output. Dirty-bounds equivalence covers all `sa=0` rows,
separated written rows, one-pixel rows, `sa=255` rows, empty/no-write
results, and writes across rows. Raw-entry rejection covers
source/destination/LUT/dirty buffer overlap, short LUT/dirty/bytes,
non-monotone/incorrect-length LUT, short destination bytes,
source/destination strides, invalid rectangles/offsets, bad mode,
and a skipped-alpha preflight with all-zero source alpha. The
1,200-case randomized differential fuzz compares final RGBA bytes and
dirty results against the MoonBit reference across offsets, cropping,
opacity including NaN, filters, modes, mixed-alpha rejection, and
eligible opaque rectangles. Trigger/miss assertions prove the kernel
is taken only for layer no-mask Multiply/Screen (identity filter and
empty-source clipping included), misses for SourceOver/Darken/Add,
stroke paint, invert filter, empty rects, mixed alpha, masks, and
non-layer `draw_pixmap`/`draw_pixmap_rect` callers, and that a second
composite does not duplicate writes.

**Acceptance verdict: Round 17 L2-MS PASSES the declared numeric
bounds on a disclosed non-quiet host and is retained.** All
correctness, checksum, repeat-identical, non-target +5%, gradient K1,
layer incremental MoM/p95, and layer ADR p95 closure gates pass; the
production kernel and tests remain in the tree. ADR 0084 full gate
still fails in every report (rounded/transform/image), so no
full-gate, superiority, hardware-GPU, quiet-host, or `presentMs`
claim is made. The PR is left open for coordinator review under the
owner waiver; no merge was performed by this worker.

## Round 17 L2-SO: layer-gated opaque-destination SourceOver composite kernel (rejected, rolled back)

Round 17 L2-SO was measured on 2026-12-30 on the same Linux x86_64
development host as recent rounds (Ubuntu 24.04.3 LTS, kernel
`6.8.0-147-generic`, Intel Xeon Gold 5218 at 2.30 GHz, 32 online
vCPUs under KVM, power mode `balanced`, MoonBit `0.1.20261126
(ccd306a 2026-11-26)`, `moonc v1.0.0-rc1+3c0520448`, Node `v26.13.0`,
GCC `13.3.0`, git `2.43.0`, gh `2.45.0`). A fresh `origin/main` fetch
confirmed main advanced from the dispatch base
`14b28211032d772f73c45d3a18d2b006785b6708` (the accepted R17 L2-MS
merge) to
`b6ff5380b418e11c918d4575741eb9fbcd4d9836` (PR #112), with 25 changed
paths, 4,966 insertions, and 32 deletions. No path or byte changed in
`moui_sun/graphics`, `moui_sun_renderer`, `tests/cpu_bench`,
`tests/golden`, `benchmarks`, `tools`, or `docs/cpu_benchmark.md`; the
sole changed `moui_sun` path was
`moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm`. The
remaining changes were accessibility documentation, scripts, tests,
CI configuration, and the maturity scorecard. The implementation
measured here was head
`afd54f0b397a64bc444ef420cf490fe0a872ea51` atop base `14b2821`; it
was reverted after the paired gate missed, and this record is a
subsequent docs-only commit on fresh `origin/main` `b6ff538`.

Coordinator confirmation recorded that this was the only live
paired-timing worker. The protocol followed the pinned interleaved
PR #88 setup: `512x512`, scale 1, `native --release`, `--warmup 1
--samples 7 --iterations 1`, with alternating Sun/Skia order through
`benchmarks/paired/lab/run-paired.mjs` and the same pinned Skia
package
`/home/chuang/Code/MoUI/moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`
(`dev-6d73578a36`; adapter binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
matched in every run). Four independent paired reports were collected
per phase (`pre1`-`pre4` at exact base `14b2821`, `post1`-`post4` at
exact implementation head `afd54f0`), each with `--rounds 1`,
alternating Sun/Skia. That yields four paired Sun/Skia rounds per
phase and 28 raw samples per scene per side. All eight reports are
retained and none was deleted. Reports, Markdown pairs, runner logs,
validator logs, load snapshots, and analysis remain under
`/tmp/r17l2so/pre/pre{1..4}.json`,
`/tmp/r17l2so/post/post{1..4}.json`, `/tmp/r17l2so/load/`,
`/tmp/r17l2so/validate/`, and `/tmp/r17l2so/timing-analysis.json` (not
committed).

All eight reports validated through
`benchmarks/paired/lab/validate-paired.mjs` as `status: measured`
with `gate.status: fail`; every report recorded `presentMs: null` for
Sun and Skia. The current validator entry point reads only its first
argument and ignores extra arguments, so this records validator
acceptance only and makes no strict-schema-flag claim.

The attempted implementation added a distinct fail-closed native entry
`moui_sun_source_over_kernel_try` to the shared standard-C/SSE2
`moui_sun/graphics/composite_kernel.c` infrastructure introduced by
R17 L2-MS, plus a native wrapper, non-native fallback wrapper returning
0, and the MoonBit wrapper `Canvas::try_layer_source_over_composite`.
Only `SunRasterRenderer::composite_layer_pixmap`'s no-mask
`SourceOver` branch called it, for fill paint, none/identity filter,
and a nonempty clipped rectangle. The gate required valid destination
and source bounds, strides, and byte lengths; non-null pointers;
non-overlap of source, destination, LUT, and dirty buffers; and a
source-alpha LUT from the unchanged `source_alpha_lut`. Before any
destination write, it preflighted every pixel in the clipped rectangle
for destination alpha exactly 255. Any mixed destination alpha,
bounds, stride, length, overlap, LUT, or geometry failure returned 0;
the MoonBit wrapper returned false, leaving destination bytes and
dirty bounds untouched so the unchanged MoonBit reference loop ran
baseline-identically. Multiply/Screen, masks, stroke paint, filters
other than none/identity, other modes, empty rectangles, and non-layer
`draw_pixmap`/`draw_pixmap_rect` callers kept their unchanged paths.

The x86_64 SSE2 path processed pixel pairs. For `sa == 0` it neither
wrote nor contributed dirty bounds; for `sa == 255` it copied RGB and
wrote alpha 255; for `sa == 1..254` it computed each channel as
`(blended * sa + dst * (255 - sa) + 127) / 255` with the passed LUT
and the reused exact bounded division sequence
`mulhi_epu16(numerator, 32897) >> 7`, proven equal to integer division
by 255 over all reachable numerators. Other native architectures used
a portable scalar C fallback; `wasm-gc`, `js`, and `wasm` used the
unchanged MoonBit fallback wrapper returning "not taken". Dirty bounds
used the identical `sa > 0` row-major min/max/top/bottom union,
including an all-zero result when no pixel wrote. The kernel rebuilt
no product or div255 table, used no floating point or FMA, and kept
production closure Skia-free. No prohibited path, dependency,
version, pin, manifest, registry, tag, release, MoUI path, or
hardware-GPU/Vulkan code was touched.

The audit's deterministic attribution expectation for the benchmark
`layer` SourceOver composite was 59,800 covered pixels, 59,036 opaque
destination-alpha pixels, 764 skipped as `sa == 0`, and 0 pixels
eligible for an `sa == 255` shortcut. No throwaway instrumentation was
retained, so these counters are an expectation rather than a fresh
measurement claimed here; the white-box tests instead prove written
bytes, skip behavior, destination immutability on rejection, and dirty
bounds.

The clean-pool rule was predeclared before collecting timing evidence:
exclude a Sun scene-run when its scene median exceeds 1.3x the
combined pre+post batch median for that scene (median of the eight
per-run scene medians), retain and disclose every excluded run, and
never delete evidence or exclude runs post hoc. Combined batch medians
/ 1.3x thresholds were: `rect` 0.668229 / 0.8686977; `rounded`
4.8688515 / 6.32950695; `gradient` 6.8487455 / 8.90336915; `shadow`
8.223157 / 10.6901041; `text` 0.909126 / 1.1818638; `image`
6.1002105 / 7.93027365; `clip` 1.4826785 / 1.92748205; `transform`
4.3049585 / 5.59644605; `layer` 5.387658 / 7.0039554. Exactly one
run exceeded its threshold: `pre4` `text`, median 1.520473 ms versus
batch median 0.909126 ms, ratio 1.672456x. All other runs were
retained; no post run exceeded its threshold and none was excluded, so
no post-hoc deletion was possible or performed. Raw and clean pools
differ only for pre `text`; all other pre and post Sun pools retain
4 runs / 28 samples per scene, while pre clean `text` retains 3 runs /
21 samples. Raw pooled figures use all Sun samples; clean pooled MoM
is the median of retained run medians and p95 is the nearest-rank p95
of pooled retained samples, in milliseconds:

| scene | pre raw MoM / p95 (runs/samples) | pre clean MoM / p95 (runs/samples) | post raw MoM / p95 (runs/samples) | post clean MoM / p95 (runs/samples) | post vs PR #88 MoM | post vs pre clean MoM |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 0.668942 / 0.769031 (4/28) | 0.668942 / 0.769031 (4/28) | 0.666989 / 0.757130 (4/28) | 0.666989 / 0.757130 (4/28) | +1.06% | -0.29% |
| `rounded` | 4.797829 / 5.095178 (4/28) | 4.797829 / 5.095178 (4/28) | 4.916215 / 5.290412 (4/28) | 4.916215 / 5.290412 (4/28) | +5.07% | +2.47% |
| `gradient` | 6.832716 / 7.667287 (4/28) | 6.832716 / 7.667287 (4/28) | 6.848745 / 7.163374 (4/28) | 6.848745 / 7.163374 (4/28) | -25.55% | +0.23% |
| `shadow` | 8.171193 / 8.416737 (4/28) | 8.171193 / 8.416737 (4/28) | 8.295957 / 8.697285 (4/28) | 8.295957 / 8.697285 (4/28) | +0.24% | +1.53% |
| `text` | 0.889506 / 1.540192 (4/28) | 0.841301 / 0.994015 (3/21) | 0.909126 / 1.061030 (4/28) | 0.909126 / 1.061030 (4/28) | +5.84% | +8.06% |
| `image` | 5.939909 / 6.633012 (4/28) | 5.939909 / 6.633012 (4/28) | 6.172595 / 6.532404 (4/28) | 6.172595 / 6.532404 (4/28) | +0.20% | +3.92% |
| `clip` | 1.413104 / 1.681091 (4/28) | 1.413104 / 1.681091 (4/28) | 1.499879 / 1.613047 (4/28) | 1.499879 / 1.613047 (4/28) | +4.67% | +6.14% |
| `transform` | 4.226441 / 4.703606 (4/28) | 4.226441 / 4.703606 (4/28) | 4.392876 / 4.606677 (4/28) | 4.392876 / 4.606677 (4/28) | +2.85% | +3.94% |
| `layer` | 5.519058 / 6.129094 (4/28) | 5.519058 / 6.129094 (4/28) | 5.176089 / 5.480828 (4/28) | 5.176089 / 5.480828 (4/28) | -39.91% | -6.21% |

The target `layer` clean post MoM of 5.176089 ms passes all declared
numeric layer bounds: `<= 6.715865 ms`, `<= 0.95x` pre clean
5.519058 ms (ratio 0.937857x; threshold 5.243105 ms), and `<= 8.184
ms` (PR #88 bound). Its clean post p95 of 5.480828 ms passes
`<= 7.523453 ms`, `<= 0.95x` pre clean 6.129094 ms (ratio 0.894231x;
threshold 5.822639 ms), `<= 9.071 ms` (PR #88 bound), and the layer
ADR p95 closure conditions (ratio 0.791327x versus matched Skia
6.926125 ms, and disclosed post-K2 ceiling `<= 7.377316 ms`). All six
`layerChecks` in the analysis are true (`monoM`, `mono95`, `pr88M`,
`pr8895`, `improvementM`, `improvementP95`), but overall acceptance is
`false`.

The PR #88 MoM baselines were `rect` 0.660, `rounded` 4.679, `gradient`
9.199, `shadow` 8.276, `text` 0.859, `image` 6.160, `clip` 1.433,
`transform` 4.271, and `layer` 8.614 ms.

Every non-target scene had to remain inside +5% of both its PR #88 MoM
baseline and its own pre clean pool. The post clean MoM comparisons
were: `rect` 0.666989 <= 0.693000 (PR #88) and 0.702389 (own pre),
pass; `rounded` 4.916215 > 4.912950 (PR #88) but <= 5.037720 (own
pre), **fail on PR #88**; `gradient` 6.848745 <= 9.658950 and
7.174351, pass; `shadow` 8.295957 <= 8.689800 and 8.579752, pass;
`text` 0.909126 > 0.901950 (PR #88) and > 0.883366 (own pre), **fail
on both**; `image` 6.172595 <= 6.468000 and 6.236904, pass; `clip`
1.499879 <= 1.504650 (PR #88) but > 1.483759 (own pre), **fail on own
pre**; `transform` 4.392876 <= 4.484550 and 4.437764, pass. `gradient`
also remained inside its accepted K1 bounds: MoM 6.848745 <= 8.739 ms
and p95 7.163374 <= 9.009 ms.

Matched-Skia pools remain raw=clean because the predeclared clean-pool
rule applies only to Sun scene-runs; each side has 4 runs / 28 samples
per scene. Pre and post pooled Skia MoM / p95, post clean Sun p95 /
post pooled Skia p95 ratio, and the ADR 0084 per-scene `<= 1.1x` gate
(`P` pass, `F` fail) are:

| scene | pre Skia MoM / p95 ms | post Skia MoM / p95 ms | post Sun/Skia p95 ratio | gate |
| --- | ---: | ---: | ---: | --- |
| `rect` | 0.554196 / 0.917999 | 0.565648 / 0.946486 | 0.799938x | P |
| `rounded` | 1.956409 / 1.994602 | 2.030002 / 2.136193 | 2.476561x | F |
| `gradient` | 5.939766 / 6.910672 | 5.975563 / 6.376633 | 1.123379x | F |
| `shadow` | 29.031470 / 29.780828 | 29.532626 / 30.082164 | 0.289118x | P |
| `text` | 1.043561 / 1.091871 | 1.058354 / 1.110970 | 0.955048x | P |
| `image` | 6.117758 / 6.361053 | 6.210761 / 6.807752 | 0.959554x | P |
| `clip` | 1.485544 / 1.612411 | 1.497815 / 1.556483 | 1.036341x | P |
| `transform` | 1.536602 / 1.912992 | 1.554430 / 1.601393 | 2.876669x | F |
| `layer` | 6.352317 / 6.664275 | 6.428665 / 6.926125 | 0.791327x | P |

ADR 0084 full gate still fails in all eight reports; the post clean
matched-Skia p95 ratios fail for `rounded` 2.476561x, `gradient`
1.123379x, and `transform` 2.876669x. Per-run gate state and Sun/Skia
p95 ratios (`P` pass, `F` fail) were:

| run | gate | rect | rounded | gradient | shadow | text | image | clip | transform | layer |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pre1` | fail | 0.858950x P | 2.468367x F | 1.226485x F | 0.294490x P | 0.909062x P | 0.978851x P | 0.887637x P | 2.853655x F | 0.891192x P |
| `pre2` | fail | 0.826107x P | 2.575782x F | 1.479490x F | 0.276559x P | 1.034553x P | 1.048244x P | 1.138458x F | 3.024795x F | 0.969144x P |
| `pre3` | fail | 0.813089x P | 2.593910x F | 0.845115x P | 0.277057x P | 0.899587x P | 0.937213x P | 0.899463x P | 2.371098x F | 0.832856x P |
| `pre4` | fail | 0.760249x P | 2.379862x F | 1.122176x F | 0.285491x P | 1.589876x F | 0.949148x P | 1.013552x P | 2.764886x F | 0.861324x P |
| `post1` | fail | 0.778804x P | 2.255704x F | 1.085824x P | 0.281689x P | 0.798072x P | 0.923278x P | 0.955105x P | 2.926468x F | 0.789356x P |
| `post2` | fail | 0.762101x P | 2.248437x F | 1.179875x F | 0.287573x P | 0.959981x P | 1.003946x P | 0.970059x P | 2.639327x F | 0.770631x P |
| `post3` | fail | 0.823213x P | 2.454473x F | 1.161191x F | 0.338601x P | 1.022107x P | 1.053877x P | 1.084553x P | 3.005321x F | 0.889625x P |
| `post4` | fail | 0.797242x P | 2.526582x F | 1.095018x P | 0.289463x P | 0.960652x P | 0.993019x P | 1.069922x P | 2.896554x F | 0.801132x P |

All nine Sun and nine Skia scene checksum values (18 side-scene
checksum pairs; 72 Sun and 72 Skia observations across the eight runs)
were byte-identical and repeat-identical to PR #88; checksum problems
and repeat problems were both 0. Skia values retain the paired-report
`skia-fnv1a32:` prefix; their digits match PR #88's normalized
`fnv1a32:` values:

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

Host load was not quiet, so none of the timing figures is claimed as
quiet-host evidence. Each run captured before/during_early/during_late/
after snapshots plus a 0.5-second load stream. UTC windows are shown
below; Asia/Shanghai local time is UTC+8 and the collection covered
`03:00:30`-`03:01:56` UTC (`11:00:30`-`11:01:56` local). Loadavg
1/5/15-minute values were:

| run | UTC window | before 1/5/15 | during early 1/5/15 | during late 1/5/15 | after 1/5/15 |
| --- | --- | ---: | ---: | ---: | ---: |
| `pre1` | `03:00:30`-`03:01:05` | 1.69/2.00/1.87 | 1.69/2.00/1.87 | 1.71/2.00/1.87 | 1.95/2.03/1.89 |
| `pre2` | `03:01:06`-`03:01:08` | 1.95/2.03/1.89 | 2.03/2.05/1.89 | 2.03/2.05/1.89 | 2.03/2.05/1.89 |
| `pre3` | `03:01:08`-`03:01:10` | 2.03/2.05/1.89 | 2.03/2.05/1.89 | 2.03/2.05/1.89 | 2.03/2.05/1.89 |
| `pre4` | `03:01:10`-`03:01:13` | 2.03/2.05/1.89 | 2.03/2.05/1.89 | 2.03/2.05/1.89 | 2.03/2.05/1.89 |
| `post1` | `03:01:13`-`03:01:48` | 2.03/2.05/1.89 | 2.03/2.05/1.89 | 2.03/2.05/1.89 | 2.52/2.18/1.95 |
| `post2` | `03:01:49`-`03:01:51` | 2.52/2.18/1.95 | 2.52/2.18/1.95 | 2.52/2.18/1.95 | 2.52/2.18/1.95 |
| `post3` | `03:01:51`-`03:01:53` | 2.52/2.18/1.95 | 2.48/2.17/1.95 | 2.48/2.17/1.95 | 2.48/2.17/1.95 |
| `post4` | `03:01:53`-`03:01:55` | 2.48/2.17/1.95 | 2.48/2.17/1.95 | 2.48/2.17/1.95 | 2.48/2.17/1.95 |

Persistent unrelated processes in the snapshots included
`census.exe` PID 3541023 at 99.9% of one CPU core, defunct
`qemu-system-x86` PID 3787195 at 41.6%, Orca main Node PID 301899 at
15.3%, Magpie web PID 964211 at 6.6%, Codex app-servers at
0.3-2.9%, and unrelated esbuild services at 1.1-1.2%. Own processes
appearing during the runs included `moon` at about 36.8-145%,
`moonc` up to 225%, `cpu_bench.exe` at 121-166%, and the paired driver
`node-MainThread` at 4.1-19.2%. Snapshots remain in
`/tmp/r17l2so/load/`; contamination was disclosed, not corrected for,
and no unrelated process was killed. No quiet-host claim is made.

Correctness evidence was collected on attempted head `afd54f0` before
paired timing and then reverted with production and tests. `moon fmt
--check` passed (544 tasks). Native tests passed with zero failures:
`moui_sun/graphics` 724/724 debug (713 baseline plus 11 added L2-SO
white-box blocks), native release 724/724, `moui_sun_renderer` 217/217
(216 baseline plus 1 added renderer trigger-bypass block; environment
skips logged for Metal, EGL/GLES, and SVG font resolver availability),
`moui_sun/text` 172/172, and `tests/golden` 4/4. `moon test
moui_sun/graphics --target wasm-gc` passed 676/676, exercising the
unchanged pure-MoonBit fallback with native-only kernel tests excluded.
`moon check` ran native 3 tasks/54 warnings/0 errors, wasm-gc 3/54/0,
js 3/54/0, wasm 4/54/0, and llvm 133/54/0. LLVM was check-only:
stable execution failed with `LLVM backend is disabled` (the check log
also warns that the backend is experimental and nightly-only), so no
LLVM runtime claim is made. `node --test` passed 23 tests with 0
failures (18 paired-lab validator tests and 5 Android native-stub link
regression tests). `bash scripts/check-release.sh --quick` passed with
21 checks and 2 explicit SKIPs (Linux GTK/GLib headers unavailable and
macOS native IME smoke unavailable); its embedded native run reported
1120/1120 combined tests, renderer 217/217, golden 4/4, capabilities
4/4, IME suites 20/20 and core 9/9, IME hosts 48/48, and pure-C
host-engine 127/127.

The native-only white-box suite added 11 blocks in
`moui_sun/graphics/composite_kernel_wbtest.mbt` and 1 trigger-bypass
block in `moui_sun_renderer/renderer_layer_wbtest.mbt`; existing
`pixmap_blend_test`, `canvas_layer_blend_wbtest`, golden, and rendering
tests remained unchanged and passed. Coverage included an exhaustive
exact-division proof over every reachable numerator `0..<65153`
(maximum 65152) and all source/destination/`sa` combinations; channel
pair differential against the MoonBit formula and direct LUT checks;
`sa` values
`0/1/127/254/255`; RGB extremes `0/1/127/254/255`; opacity tables
`NaN`, -1, 0, 0.37, 0.63, 1, and 2; clipping, source-rect offsets,
translation, cropping, odd widths and tails, and empty rectangles;
overlap rejection; raw-entry rejection for invalid bounds, strides,
lengths, geometry, LUT shape/monotonicity, and source/destination/LUT/
dirty overlap; mixed destination alpha at pixel positions 0/2/4 with
bad alphas 254/0/1/128 preflighted before writes, including an
all-zero-source snapshot proving destination bytes and dirty bounds
unchanged; dirty-row equivalence including empty/no-write results;
kernel-attempt/success/fail-closed assertions and trigger/miss checks
showing eligible layer no-mask SourceOver is taken, with misses for
Multiply/Screen/Darken/Add, stroke paint, invert filter, empty rect,
mixed destination alpha, masks, and non-layer `draw_pixmap`/
`draw_pixmap_rect`; and 1,200 randomized differential fuzz cases
against the current MoonBit function with no duplicate writes. All new
tests were reverted with the production change.

Observed debug/release-test C flags were `/usr/bin/cc ...
-I/home/chuang/.moon/include -g -c -fwrapv -fno-strict-aliasing
-ffp-contract=off -Og`, and the native release CPU bench trace compiled
`composite_kernel.c` with `-c -fwrapv -fno-strict-aliasing
-ffp-contract=off -O2`. Manual GCC 13.3 compiles passed
`-std=c11 -Wall -Wextra -Werror -fwrapv -fno-strict-aliasing` for all
four combinations of `-O2`/`-Og` and `-ffp-contract=off`/`fast`.
Objects exported both `moui_sun_composite_kernel_try` and
`moui_sun_source_over_kernel_try`; `-O2` disassembly showed the SSE2
integer sequence (`pmulhuw`, `psrlw`, and related unpack/pack/add/min
operations) with zero `fma`/`vfm`, zero `cvttpd`, and zero
`ymm`/`zmm` instructions. No floating-point or FMA instruction was
observed in the inspected objects.

**Acceptance verdict: Round 17 L2-SO FAILS, is reverted, and is
recorded as a no-go.** All six target `layer` numeric sub-gates pass
(clean MoM 0.937857x and p95 0.894231x versus pre clean, PR #88 bounds,
matched-Skia p95 ratio 0.791327x, and post-K2 ceiling), but the
non-target guardrails fail: `rounded` post MoM exceeds the PR #88 +5%
limit, `text` exceeds both the PR #88 and own-pre +5% limits, and
`clip` exceeds the own-pre +5% limit. The only retained predeclared
exclusion is pre `text` `pre4`; no post run exceeded the predeclared
threshold, so the miss cannot be rescued by post-hoc deletion. ADR
0084 full gate fails in every report (`rounded`, `gradient`, and
`transform` matched-Skia p95 fail), and no full-gate-pass claim is
made. The attempted production kernel and tests were rolled back, the
branch was reset to fresh `origin/main` `b6ff538`, and this docs-only
record is the surviving artifact. The PR is left open for coordinator
review under the owner waiver; no merge was performed by this worker,
so no merge SHA exists. No superiority, competitor-parity,
hardware-GPU, quiet-host, gate-pass, or measured-`presentMs` claim is
made; `presentMs` was unmeasured/`null` for Sun and Skia in every
report. Explicit unknowns remain: native architectures other than
x86_64 used a scalar fallback in the attempted design but were not
runtime-executed, LLVM runtime execution was unavailable, `js` and
`wasm` were check-only rather than executed, host contamination was
disclosed rather than corrected, and no hardware-GPU measurement or
competitor comparison was performed.

## Round 18 C1: native scalar rotated-linear `fill_path` row kernel (experiment-only, rejected, rolled back)

This experiment-only slice was dispatched to item 610 after the R17
L2-SO rejection settled, with no other paired-timing worker live. It
tested whether replacing the generated MoonBit rotated-linear
`fill_path` row loop with a native scalar-exact C row kernel was
meaningfully faster on this host. The R18 structural audit's verdict
was that no candidate plausibly closes the `transform` ADR ceiling
(Sun p95 `4.464039` -> `<=1.785496`, a 60.0% reduction), so C1 was an
incremental experiment, never a gap-ready production change and never
an ADR full-gate candidate.

Paired timing was collected with four fresh pre runs at exact base
`9e10997406c239f476691787cac686ec0cceae25` and four post runs at
exact candidate head
`d3ebbf553702d42116fca2dfd2c7bf2105a65fbc`, each with `--rounds 1`
and alternating Sun/Skia. That gives four paired Sun/Skia rounds per
phase and 28 raw samples per scene per side. All eight reports were
retained: reports, Markdown pairs, runner logs, validator logs, load
snapshots, and analysis remain under `/tmp/r18c1/pre/pre{1..4}.json`,
`/tmp/r18c1/post/post{1..4}.json`, `/tmp/r18c1/pre/pre{1..4}.runner.log`,
`/tmp/r18c1/post/post{1..4}.runner.log`, `/tmp/r18c1/load/`,
`/tmp/r18c1/validate/`, `/tmp/r18c1/timing-analysis.json`, and
`/tmp/r18c1/timing-analysis.txt` (not committed).

All eight reports validated through
`benchmarks/paired/lab/validate-paired.mjs` as `status: measured`
with `gate.status: fail`; every report recorded `presentMs: null` for
Sun and Skia. The protocol used 512x512, scale 1, warmup 1, samples 7,
iterations 1, native `--release`, balanced power mode, and host GPU
label `none`. The pinned Skia package label was `dev-6d73578a36`, and
the adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`
matched all eight runs.

The attempted implementation added scalar standard-C
`moui_sun/graphics/path_kernel.c` (`845` lines), the wrapper
`path_kernel.mbt`, native and fallback wrappers
`path_kernel_native.mbt` and `path_kernel_fallback.mbt`, native-only
white-box/differential tests `path_kernel_wbtest.mbt` (`1,623` lines),
a `canvas_shape.mbt` hook, a `moon.pkg` native-stub/target partition,
and Android stub/link obligations in four Android script/doc/test
files. The full candidate commit changed `11` files with `2,835`
insertions and `5` deletions. It was eligible only for `Fill`,
`NonZero`, `SourceOver`, finite path edges and affine inverse, finite
linear-gradient parameters, and a clipped target area whose destination
alpha was exactly `255`. Any non-opaque destination pixel, NaN/Inf
geometry, non-linear paint, other blend mode or fill rule, or
unsupported spread/stop condition returned "not taken" before writing;
the caller then ran the unchanged MoonBit `fill_path` loop with a
fresh cursor and no altered MoonBit row state.

The C engine first built an immutable scan/coverage/anchor plan in
private scratch: pending edges in stable y-min order, the active-edge
sweep, stable crossing insertion sort, suffix winding, per-row cursors,
row-start, periodic-32, and after-gap gradient anchors versus stepped
additions, all four spreads, stop selection, byte lerp,
`coverage_to_byte`, alpha/destination branch, channel formulas, and
dirty intervals. It proved every planned sample, pixel, destination,
and dirty-bound predicate before entering the commit phase. Commit
wrote RGB pixels and one little-endian dirty record per written row;
no pixel or dirty-bound byte was written speculatively. The scalar
engine followed the reference floor/ceil clipping, `y + (sy + 0.5)/4`
and `x + (0.5 + sx)/4` sample coordinates, half-open `edge_crosses_ray`,
separate multiply/divide/add edge expressions, insertion-sort ties,
NaN fallback, suffix winding, `<=` cursor advancement, strict `>`
containment, `apply` anchor semantics, gradient stop/spread/byte lerp,
x-major write order, zero-coverage decisions, dirty min/max union, and
one dirty-bounds call per written row. It used only scalar C, no SSE2
pair lanes, no floating-point FMA, and volatile barriers to prevent
contraction. Native targets used the C wrapper; `wasm-gc`, `js`, and
`wasm` used a pure-MoonBit fallback returning "not taken"; LLVM was
check-only and its runtime execution was not claimed. `presentMs`
remained `null`, and no hardware-GPU/Vulkan path, prohibited version,
pin, manifest, registry, tag, release, dependency, competitor pin,
MoUI path, or merged PR was touched.

The audit's deterministic attribution expectation for the benchmark
scenes was: `transform` had two rotated-linear `fill_path` calls,
`200` edges, `224` rows, `896` sample rows, `25,088` evaluated pixels,
`17,874` covered pixels, and `7,214` uncovered pixels, with `896`
active-edge advances, `1,772` scans, `1,772` ray checks and edge
crossings, `0` NaN crossings, `188` admissions/drops, `200` pending
advances, `484` insertion-sort swaps, `1,772` suffix-winding
iterations, `896` cursor resets, `25,088` sorted `contain` calls,
`100,352` row iterations, `99,022` interior decisions, `5,320`
per-sample iterations, `442` cursor advances, `1,330` sample-cursor
advances, `17,874` mapped/spread/lerped samples, and `17,874`
SourceOver blends. The audit also counted nine rounded shapes, `132,300`
straight-table writes, `64,044` band lerps, `45` `fill_span_shape`
calls, `27,012` `span_at`, `23,936` `sqrt`, `113,072` straight-table
pixels, and no band blits in `rounded`. No throwaway instrumentation
was retained, so these counters remain audit expectations rather than
fresh profiling measurements claimed by this round.

Correctness checks passed before measurement. Native debug and release
`moui_sun/graphics` suites passed `721/721` tests (the `713`-test
baseline plus eight native-only blocks covering row-step anchors and
`31`/`32`/`33`/gap transitions, concave/self-intersecting/tied/
degenerate/clipped contours, raw commit and dirty-bounds equivalence,
fail-closed snapshots with zero byte or dirty-bound changes, eligibility
fallbacks, alpha `0`/`1`/`128`/254`/`255` margins, `160` randomized
kernel differential cases, and `80` randomized fallback differential
cases). Portable `moon test moui_sun/graphics` passed `676/676` on each
of `wasm-gc`, `js`, and `wasm`. `moon check` passed with zero errors on
native, `wasm-gc`, `js`, `wasm`, and LLVM check-only targets. Golden ran
`4/4`; `scripts/check-release.sh --quick` passed 21 checks with two
explicit skips, and its suites passed combined-package native
`1117/1117`, renderer `216/216`, capabilities `4/4`, IME `20/20`, core
`9/9`, hosts `48/48`, and pure-C host engine `127/127`. Validators
passed: `82/82` Node tests (including Android path-stub assertions),
`61/61` Python tests, release closure, and release readiness. Formatting
passed `549` tasks, and `git diff --check` passed. Manual C compilation
passed `-std=c11 -Wall -Wextra -Werror -fwrapv -fno-strict-aliasing
-ffp-contract={off|fast}` at both `-Og` and `-O2`; inspected objects
contained no `fma`, `vfm`, `ymm`, or `zmm` instructions and only the
expected truncating converts (`13` occurrences at `-Og`, `8` at `-O2`).

The clean-pool rule was predeclared before collecting timing evidence
at `2026-12-30T06:16Z`: exclude a Sun scene-run when its scene median
(the median of that run's raw frame samples for the scene) exceeds
`1.3x` the combined eight-run batch median for that scene. Raw pooling
used all runs; clean pooling retained runs per scene and used the
median of retained run medians for MoM and nearest-rank pooled retained
raw samples for p95. Skia pools retained all runs. The only exclusion
was post `gradient` in `post1`, median `10.698187` against batch median
`6.969622` (`1.534974x`, threshold `9.0605086`). No excluded run was
deleted and no post-hoc exclusion was applied.

Combined batch medians and clean-pool exclusion thresholds were:
`rect 0.644546500/0.837910450`, `rounded 4.843494500/6.296542850`,
`gradient 6.969622000/9.060508600`, `shadow 8.283173500/10.768125550`,
`text 0.830814000/1.080058200`, `image 6.043733500/7.856853550`,
`clip 1.425040500/1.852552650`, `transform 4.099479500/5.329323350`, and
`layer 5.705213000/7.416776900` (batch median / exclusion threshold).

**Raw and clean Sun pooled MoM / p95 (milliseconds, runs/samples):**

| Scene | Pre raw = clean | Post raw | Post clean |
| --- | --- | --- | --- |
| `rect` | `0.677690 / 0.873341` (4/28) | `0.594438 / 0.694807` (4/28) | `0.594438 / 0.694807` (4/28) |
| `rounded` | `4.817645 / 5.142998` (4/28) | `5.015932 / 6.805034` (4/28) | `5.015932 / 6.805034` (4/28) |
| `gradient` | `6.854072 / 7.074590` (4/28) | `7.196698 / 10.884596` (4/28) | `7.152183 / 7.472316` (3/21) |
| `shadow` | `8.558516 / 8.691199` (4/28) | `8.087506 / 8.461908` (4/28) | `8.087506 / 8.461908` (4/28) |
| `text` | `0.885984 / 1.080069` (4/28) | `0.812966 / 0.993042` (4/28) | `0.812966 / 0.993042` (4/28) |
| `image` | `6.184833 / 6.369943` (4/28) | `5.981323 / 6.599960` (4/28) | `5.981323 / 6.599960` (4/28) |
| `clip` | `1.451780 / 1.623725` (4/28) | `1.425041 / 1.621971` (4/28) | `1.425041 / 1.621971` (4/28) |
| `transform` | `4.404165 / 4.728566` (4/28) | `3.694292 / 4.108692` (4/28) | `3.694292 / 4.108692` (4/28) |
| `layer` | `5.786506 / 6.094456` (4/28) | `5.639247 / 7.471115` (4/28) | `5.639247 / 7.471115` (4/28) |

**Skia pooled MoM / p95 (milliseconds, runs/samples) and matched post clean Sun/Skia p95 ratios:**

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 | Gate |
| --- | --- | --- | --- | --- |
| `rect` | `0.553994 / 0.979055` (4/28) | `0.562955 / 0.913735` (4/28) | `0.760403x` | pass |
| `rounded` | `2.024801 / 2.099412` (4/28) | `1.975865 / 2.024456` (4/28) | `3.361414x` | fail |
| `gradient` | `5.965943 / 6.285710` (4/28) | `5.858267 / 5.988151` (4/28) | `1.247850x` | fail |
| `shadow` | `29.572255 / 30.492068` (4/28) | `29.519046 / 30.327416` (4/28) | `0.279018x` | pass |
| `text` | `1.047239 / 1.112399` (4/28) | `1.037897 / 1.104445` (4/28) | `0.899132x` | pass |
| `image` | `6.117638 / 7.338973` (4/28) | `6.145762 / 6.858993` (4/28) | `0.962235x` | pass |
| `clip` | `1.455912 / 1.518946` (4/28) | `1.486926 / 1.547810` (4/28) | `1.047914x` | pass |
| `transform` | `1.516638 / 1.605330` (4/28) | `1.539190 / 1.614904` (4/28) | `2.544233x` | fail |
| `layer` | `6.441799 / 6.839090` (4/28) | `6.236014 / 7.101119` (4/28) | `1.052104x` | pass |

The incremental `transform` target gates passed. Clean MoM was
`3.694292` versus fresh pre `4.404165`, a ratio of `0.838818x`, inside
the `0.95x` incremental threshold `4.183957` and inside the PR #88
bound `4.058`. Clean p95 was `4.108692` versus fresh pre `4.728566`, a
ratio of `0.868909x`, inside the incremental threshold `4.492138` and
inside the PR #88 bound `4.406`. The audit reference baseline was
`4.202073 / 4.464039`; fresh pre differed by `4.81% / 5.93%`, so the
audit's indicative absolute thresholds `3.991969 / 4.240837` were not
used as acceptance gates.

All non-target own-pre `+5%` guardrails passed, and all PR #88 `+5%`
guardrails passed except `rounded`. PR #88 baselines were `rect 0.660`,
`rounded 4.679`, `gradient 9.199`, `shadow 8.276`, `text 0.859`,
`image 6.160`, `clip 1.433`, `transform 4.271`, and `layer 8.614`.
Clean post MoM values against PR #88 `+5%` limits were: `rect 0.594438
<= 0.693000`, `rounded 5.015932 > 4.912950` (**fail**, `+7.20%`),
`gradient 7.152183 <= 9.658950`, `shadow 8.087506 <= 8.689800`,
`text 0.812966 <= 0.901950`, `image 5.981323 <= 6.468000`,
`clip 1.425041 <= 1.504650`, `layer 5.639247 <= 9.044700`. Against
each scene's own fresh pre clean pool, the `+5%` limits were:
`rect 0.711574`, `rounded 5.058528`, `gradient 7.196776`, `shadow
8.986442`, `text 0.930283`, `image 6.494074`, `clip 1.524369`, and
`layer 6.075831`; every scene passed those own-pre limits. `layer`
also stayed inside accepted L2-MS bounds: MoM `5.639247 <= 6.715865`
and p95 `7.471115 <= 7.523453`. `rounded` therefore fails the
non-target PR #88 guardrail despite the `transform` incremental gates
passing.

ADR 0084 full gate failed in every report. Matched-Skia pooled
post-clean Sun p95 ratios failed for `rounded` (`3.361414x`), `gradient`
(`1.247850x`), and `transform` (`2.544233x`), and the absolute ceilings
failed for `transform` (`4.108692 <= 1.785496`) and `rounded`
(`6.805034 <= 3.214241`). Per-run overall gate status was `fail` for
every run; per-run scene ratios and statuses, in scene order `rect`,
`rounded`, `gradient`, `shadow`, `text`, `image`, `clip`, `transform`,
`layer`, were: pre1 `0.742263x/pass`, `2.371201x/fail`,
`1.161893x/fail`, `0.294656x/pass`, `0.846852x/pass`,
`0.864270x/pass`, `1.074632x/pass`, `3.083182x/fail`,
`0.870848x/pass`; pre2 `0.837950x/pass`, `2.284977x/fail`,
`1.049327x/pass`, `0.273440x/pass`, `1.044989x/pass`,
`1.000646x/pass`, `1.122802x/fail`, `3.048849x/fail`,
`0.885674x/pass`; pre3 `0.763759x/pass`, `2.427784x/fail`,
`1.116083x/fail`, `0.278553x/pass`, `0.914243x/pass`,
`0.955305x/pass`, `1.109432x/fail`, `3.204701x/fail`,
`1.161814x/fail`; pre4 `0.922124x/pass`, `2.648897x/fail`,
`1.190377x/fail`, `0.289547x/pass`, `1.026795x/pass`,
`0.756872x/pass`, `0.942983x/pass`, `2.662763x/fail`,
`0.816802x/pass`; post1 `0.749320x/pass`, `4.278134x/fail`,
`1.907352x/fail`, `0.267886x/pass`, `0.893606x/pass`,
`0.981733x/pass`, `0.954574x/pass`, `2.297145x/fail`,
`0.857793x/pass`; post2 `0.776643x/pass`, `2.593976x/fail`,
`1.268878x/fail`, `0.273821x/pass`, `0.791107x/pass`,
`1.315323x/fail`, `1.058051x/pass`, `2.661029x/fail`,
`1.071378x/pass`; post3 `0.822401x/pass`, `2.547583x/fail`,
`1.213075x/fail`, `0.283710x/pass`, `0.965706x/pass`,
`1.080219x/pass`, `1.071204x/pass`, `2.566308x/fail`,
`0.954084x/pass`; post4 `0.723085x/pass`, `2.694276x/fail`,
`1.478453x/fail`, `0.283972x/pass`, `0.904374x/pass`,
`0.805361x/pass`, `0.758748x/pass`, `1.955764x/fail`,
`0.797286x/pass`. No ADR full-gate pass is claimed.

All nine Sun and nine Skia scene checksums matched PR #88 and were
repeat-identical across the 72 Sun and 72 Skia observations (`18`
side-scene pairs, `0` checksum problems, `0` repeat problems). The
checksum table was: `rect` `fnv1a32:1441775045` /
`skia-fnv1a32:1614474181`; `rounded` `4159197229` / `3405860623`;
`gradient` `1248592228` / `2385483372`; `shadow` `1010380470` /
`3664301760`; `text` `3370805912` / `2202395925`; `image`
`2153114261` / `3884442885`; `clip` `753448133` / `1201394245`;
`transform` `1044765007` / `2190809700`; `layer` `1582491690` /
`2336061255`.

The collection window was `2026-12-30T06:24:03Z` through
`06:24:22Z` (`14:24` local Asia/Shanghai), and the host was not quiet.
Load average before, during, and after sat at `1.89-1.99 / 2.18-2.19 /
2.18-2.19` on 32 vCPUs, so no quiet-host claim is made. Persistent
unrelated load included a `census.exe` process around one core's
scale and a defunct `qemu-system-x86` process at `41.3%` cumulative
CPU; a foreign MoonBit native suite at
`/home/chuang/orca/workspaces/moonbit-native/builtin-test-main-489`
compiled and tested during pre runs (its frontend compile/test reached
about `105%`, pre2 `moon test --target native frontend/...` reached
about `160%` and `moonc` `133-187%`), and from pre3 through post4 a
persistent `moonc link-core` process used roughly `100-116%` of one
core. Own measurement processes ran as expected (`cpu_bench.exe`
`175-700%`, `moon` `56-76%`, `skia_bench` `112-118%`, paired driver
`15%`). Load snapshots were recorded before, early-during, late-during,
and after each of the eight runs; contamination was disclosed rather
than corrected, and no clean-host or corrected-pollution claim is made.

**Acceptance verdict: Round 18 C1 is rejected and rolled back.** The
incremental `transform` MoM and p95 gates passed, and all checksums,
byte-identity tests, correctness checks, and build checks passed, but
the non-target PR #88 guardrail failed for `rounded` and ADR 0084 full
gate failed in every report. Under the spec's outcome rule, a guardrail
failure requires reverting all production code and tests and landing
only this honest docs-only record. Candidate commit `d3ebbf5` was
reverted from the delivery branch, which was rebased onto fresh main;
the production tree is clean and this documentation is the surviving
artifact. The rejected candidate remains only in a separate detached
worktree at `/tmp/r18c1/headwt`, not on the branch or a released
artifact. No production change is landed on a sub-gate result, and
the PR is left open for coordinator review under the owner waiver.
No merge was performed by this worker, so no merge SHA exists. No ADR
0084 full-gate pass, CPU/Skia superiority, hardware-GPU, quiet-host,
competitor-parity, measured-`presentMs`, or merged-PR claim is made.
Explicit unknowns remain: native architectures other than this
x86_64 host were never runtime-executed, LLVM execution was not
available and was check-only, `wasm-gc`/`js`/`wasm` used fallback
wrapper compilation and execution only without native-kernel execution,
the audit counters were expectations rather than fresh profiling,
`rounded`'s PR #88 guardrail miss is not explainable from retained
instrumentation, host contamination remains disclosed rather than
corrected, and no hardware-GPU or competitor comparison was performed.

## Round 18 C2: CPUI framework-overhead byte-exact slice (experiment-only, rejected, rolled back)

This incremental CPU framework-overhead slice targeted the CPUI
implementation audit's byte-exact candidates 2, 3 and 5-profiler:
`DirtyRegion::add_rect` containment early return, skipping the duplicate
first whole-surface `Clear` already performed by top-level preclear,
and skipping unconditional profiler clock reads when profiling is
disabled. It was not a CPUI-specific superiority claim and not a
successor to the stale CPUI paired evidence. The audit baseline
`4f3dab6` is not an ancestor of current main and predates Rounds 8 and
11 R1.3, so its measured CPUI gap was not used as a target, threshold,
or parity claim. Candidate 1 (`sun_clip_uniform_span_precheck`) was
already present in current main and was not re-added. Pixel blend
math, coverage formulas, `Paint` construction, scope-stack logic,
`Pixmap` layout, rounded coverage sampling, candidate 4 packed kernels,
and GPU/Vulkan code were untouched.

Phase 2 was authorized only after Round 18 C1 settled and was rejected,
with this worker confirmed as the sole live paired-timing worker.
Fresh `origin/main` was
`21325a21b7a64f1963dba8ef69b67e75c1827179` (PR #118, a docs-only
Round 18 C1 record); the dispatch's initial base
`7d32f1ed2a140d60c2c2221adbf47c9fd4ed0475` advanced only through
`docs/cpu_benchmark.md`. The Phase 1 audit commit
`aa8047e86ce6eb322d9f518396c013dd981fb018` was rebased onto fresh
main as candidate
`b8117bc21887d5d1c0d7408e2072881c6733a337`; the candidate patches had
identical SHA-256
`97b43633af03fb8fa6c5581e0a5d8fabcfef962e1f78c7d9a2a9806523fd8752`
and changed no CPU-relevant base code. Four fresh pre reports used the
exact fresh base and four post reports used the exact rebased candidate.

Paired timing was collected with `--rounds 1` per report, alternating
Sun/Skia ordering, 512x512 scenes, scale 1, warmup 1, samples 7,
iterations 1, native `--release`, balanced power mode, host GPU label
`none`, and pinned Skia label `dev-6d73578a36`
(`6d73578a36506d10bc044e920cc71037982e481d`). That gives four paired
Sun/Skia rounds per phase and 28 raw samples per scene per side. All
eight reports were retained: reports, Markdown pairs, runner logs,
validator logs, load snapshots, predeclaration, pool rule, candidate
patch, and analysis remain under `/tmp/cpui-c2-phase2/pre/pre{1..4}.json`,
`/tmp/cpui-c2-phase2/pre/pre{1..4}.md`,
`/tmp/cpui-c2-phase2/pre/pre{1..4}.runner.log`,
`/tmp/cpui-c2-phase2/post/post{1..4}.json`,
`/tmp/cpui-c2-phase2/post/post{1..4}.md`,
`/tmp/cpui-c2-phase2/post/post{1..4}.runner.log`,
`/tmp/cpui-c2-phase2/load/`, `/tmp/cpui-c2-phase2/validate/`,
`/tmp/cpui-c2-phase2/predeclaration.md`,
`/tmp/cpui-c2-phase2/pool-rule.txt`,
`/tmp/cpui-c2-phase2/candidate.patch`,
`/tmp/cpui-c2-phase2/timing-analysis.json`, and
`/tmp/cpui-c2-phase2/timing-analysis.txt` (not committed). All eight
reports validated through `benchmarks/paired/lab/validate-paired.mjs`
as `status: measured` with `gate.status: fail`; every report recorded
`presentMs: null` for Sun and Skia. The Skia adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`
matched all eight runs.

The attempted candidate commit changed seven files with 1,054
insertions and 14 deletions: `moui_sun/graphics/dirty_region.mbt`,
`moui_sun/graphics/dirty_region_containment_wbtest.mbt` (269 lines),
`moui_sun_renderer/renderer.mbt`,
`moui_sun_renderer/renderer_cached_layer.mbt`,
`moui_sun_renderer/renderer_commands.mbt`,
`moui_sun_renderer/renderer_frame.mbt`, and
`moui_sun_renderer/renderer_preclear_profile_wbtest.mbt` (682 lines).
In `DirtyRegion::add_rect`, a half-open `PixelRect` containment helper
checked whether an existing non-empty rect fully contained the new
non-empty rect (`existing.x <= rect.x`, `existing.y <= rect.y`,
`existing.right() >= rect.right()`,
`existing.bottom() >= rect.bottom()`) and returned before allocating
or rebuilding the list. Equal edges counted as containment; touching,
partially overlapping, adjacent, and disjoint rects retained the
unchanged union/merge path. The candidate tests covered equal,
strictly interior, shared-edge, empty, empty-region, partial-overlap,
touching, disjoint, multiple-rect, and reference union-fold equivalence
cases. It did not alter `PixelRect::contains`, `union`, or
`pixel_rects_can_merge`.

The duplicate-clear skip was added only through
`sun_should_skip_precleared_clear` and only on the two top-level
whole-surface paths: `SunRasterRenderer::render` and
`SunRasterRenderer::render_frame_command_stream` when its caller
precleared the whole surface. Command traversal started at index 1 only
when the command list was non-empty, command 0 was `Clear(color)`,
`clear_with_clip=false`, `sun_profile_enabled()` was false (checked
once per frame), and quantized
`sun_color(color) == sun_color(preclear_color)` matched the top-level
preclear (`@render.first_clear_color(commands)` for `render`,
`frame.clear_color` for the frame stream). The caller's commands array
was not mutated. Preclear, full-surface dirty registration, transform
and scale setup, scope validation, unsupported-command accounting,
cached-layer interception, completion state, frame stats, and present
behavior were preserved. Profiling enabled kept the original behavior
so profile tags and bucket hits stayed identical; the partial frame
path passed `clear_with_clip=true` and never skipped; nested cached-layer
commands were not skipped at the wrong level. Tests covered same-color
Clear, differing frame clear color, `clear_with_clip=true`, non-Clear
first command, empty commands, profiling enabled, nested cached layers,
full-surface dirty contents, and byte-identical pixels.

Profiler clock guards cached `sun_profile_enabled()` once per relevant
call and skipped both clock endpoints and `sun_profile_add` when
disabled for the three unconditional pairs in
`renderer_cached_layer.mbt`: the per-command tag bucket, cached composite
bucket 28, and cached miss bucket 29. The unconditional top-level
platform-view pair feeding bucket 30 in `renderer_frame.mbt` was also
guarded on the hot path; already-guarded profiler code and bucket
semantics when enabled were unchanged. Tests covered zero hits and
microseconds for all buckets when disabled, byte-identical rendering,
and the same non-zero buckets as baseline when enabled.

Phase 1 validation on `aa8047e` reported 1,042 combined native
`moui_sun/graphics`, `moui_sun/text`, and `moui_sun/renderer` tests,
226 `moui_sun_renderer` native tests, 4 golden tests, 864 `wasm-gc`
tests, and a passing quick release gate. After rebasing onto fresh main,
reruns passed 1,042/1,042, 226/226, and 4/4 with zero failures; native
`moon check` reported zero errors, `moon fmt --check` passed, and
`git diff --check` passed. The renderer suite explicitly skipped
Metal, GLES, and the SVG text resolver because no Metal device, EGL
display, or platform SVG font was available. Phase 2's eight reports
all recorded `unsupportedCommands: 0` and `correctnessGate: passed` for
every Sun and Skia scene.

The clean-pool rule was predeclared before evidence collection at
`2026-12-30T07:11:44Z`: exclude a Sun scene-run only when its scene
median (the median of that run's raw frame samples) exceeds `1.3x` the
combined eight-run batch median for that scene. Raw pooling used every
run; clean pooling retained runs per scene and used the median of
retained run medians for MoM and nearest-rank pooled retained raw
samples for p95. Skia pools retained all runs. No Sun scene-run exceeded
the threshold: the exclusion set was empty and raw pools equal clean
pools for all nine scenes (4 runs / 28 samples per scene per side).

Combined batch medians and clean-pool exclusion thresholds were:
`rect 0.614199500/0.798459350`, `rounded 4.511888000/5.865454400`,
`gradient 7.242979000/9.415872700`, `shadow 8.849889500/11.504856350`,
`text 0.826775500/1.074808150`, `image 6.096280000/7.925164000`,
`clip 1.378816500/1.792461450`, `transform 4.131575500/5.371048150`,
and `layer 5.685212000/7.390775600` (batch median / exclusion
threshold).

**Per-run raw Sun scene medians (milliseconds; pre1–pre4 | post1–post4):**

| Scene | Pre run medians | Post run medians |
| --- | --- | --- |
| `rect` | `0.662674, 0.677192, 0.657507, 0.706486` | `0.471837, 0.508138, 0.570892, 0.538806` |
| `rounded` | `4.586268, 5.146010, 4.947699, 4.890085` | `3.974625, 4.365831, 4.437508, 4.362332` |
| `gradient` | `6.690997, 7.344878, 6.471394, 7.621718` | `6.625111, 7.307686, 7.178272, 7.453620` |
| `shadow` | `8.671383, 8.859143, 8.200411, 8.919141` | `7.964801, 8.943958, 8.840636, 9.095877` |
| `text` | `0.835753, 0.927852, 0.997865, 0.831349` | `0.806780, 0.802579, 0.822202, 0.762948` |
| `image` | `5.856502, 6.127954, 6.452805, 5.927012` | `6.094284, 6.170330, 6.098276, 5.825487` |
| `clip` | `1.402772, 1.511258, 1.536913, 1.517059` | `1.337872, 1.335722, 1.354861, 1.255648` |
| `transform` | `4.187785, 4.407123, 4.405440, 4.179563` | `3.908973, 4.083588, 4.012036, 3.771072` |
| `layer` | `5.472178, 5.720760, 5.771158, 5.474361` | `5.649664, 5.922568, 5.796920, 5.471494` |

**Raw and clean Sun pooled MoM / p95 (milliseconds, runs/samples):**

| Scene | Pre raw = clean | Post raw = clean |
| --- | --- | --- |
| `rect` | `0.669933 / 0.731504` (4/28) | `0.523472 / 0.610425` (4/28) |
| `rounded` | `4.918892 / 5.336969` (4/28) | `4.364082 / 4.590816` (4/28) |
| `gradient` | `7.017938 / 7.758465` (4/28) | `7.242979 / 7.531474` (4/28) |
| `shadow` | `8.765263 / 8.982063` (4/28) | `8.892297 / 9.254429` (4/28) |
| `text` | `0.881803 / 1.042881` (4/28) | `0.804679 / 0.977620` (4/28) |
| `image` | `6.027483 / 6.721898` (4/28) | `6.096280 / 6.198025` (4/28) |
| `clip` | `1.514158 / 1.783301` (4/28) | `1.336797 / 1.398407` (4/28) |
| `transform` | `4.296613 / 4.477432` (4/28) | `3.960504 / 4.167934` (4/28) |
| `layer` | `5.597561 / 5.867889` (4/28) | `5.723292 / 5.928367` (4/28) |

**Skia pooled MoM / p95 (milliseconds, runs/samples) and matched post-clean Sun/Skia p95 ratios:**

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 | Gate |
| --- | --- | --- | --- | --- |
| `rect` | `0.555211 / 0.999126` (4/28) | `0.560744 / 0.996263` (4/28) | `0.612715x` | pass |
| `rounded` | `2.030959 / 2.057920` (4/28) | `2.036818 / 2.249237` (4/28) | `2.041055x` | fail |
| `gradient` | `5.945298 / 6.085476` (4/28) | `5.864940 / 6.311447` (4/28) | `1.193304x` | fail |
| `shadow` | `29.187389 / 30.264831` (4/28) | `29.547822 / 30.908811` (4/28) | `0.299411x` | pass |
| `text` | `1.075103 / 1.118120` (4/28) | `1.039979 / 1.089199` (4/28) | `0.897559x` | pass |
| `image` | `6.291300 / 6.572989` (4/28) | `5.988148 / 6.653689` (4/28) | `0.931517x` | pass |
| `clip` | `1.501278 / 1.559766` (4/28) | `1.437766 / 1.495358` (4/28) | `0.935165x` | pass |
| `transform` | `1.553182 / 1.600308` (4/28) | `1.518927 / 1.587469` (4/28) | `2.625522x` | fail |
| `layer` | `6.386735 / 6.724529` (4/28) | `6.179971 / 6.566919` (4/28) | `0.902762x` | pass |

**Gate 1 passed.** All nine Sun and nine Skia scene checksums matched
PR #88 and were repeat-identical across 72 Sun and 72 Skia observations
(18 side-scene pairs, 0 checksum problems, 0 repeat problems), with
zero unsupported commands and all correctness gates passed:

| Scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

**Gate 2 passed.** Clean `rect` MoM dropped from `0.669933` to
`0.523472` (`0.781380x`, inside the `0.95x` incremental limit
`0.636436` and the `0.693000` PR #88 ceiling), and clean p95 dropped
from `0.731504` to `0.610425` (`0.834479x`, inside the `0.95x` limit
`0.694929`). Clean `clip` MoM dropped from `1.514158` to `1.336797`
(`0.882865x`, inside the `0.95x` limit `1.438451` and the `1.504650`
ceiling), and clean p95 dropped from `1.783301` to `1.398407`
(`0.784168x`, inside the `0.95x` limit `1.694136`). `rounded` did not
regress: clean MoM `4.364082` was inside its own-pre `+5%` limit
`5.164837` and its `4.912950` ceiling; clean p95 `4.590816` was inside
the own-pre `+5%` limit `5.603817` and the `6.003` ceiling.

**Gate 3 passed every own-pre MoM and p95 guardrail but failed the
`shadow` MoM ceiling.** Every scene's clean MoM stayed within `1.05x` of
its own fresh pre clean pool (`rect 0.523472 <= 0.703430`; `clip
1.336797 <= 1.589866`; `rounded 4.364082 <= 5.164837`; `gradient
7.242979 <= 7.368834`; `shadow 8.892297 <= 9.203526`; `text 0.804679
<= 0.925893`; `image 6.096280 <= 6.328857`; `transform 3.960504 <=
4.511443`; `layer 5.723292 <= 5.877439`) and every clean p95 stayed
within `1.05x` of its own fresh pre p95 with no predeclared exception
(`shadow 9.254429 <= 9.431166`). Absolute and special guardrails passed
except `shadow`: `rect 0.523472 <= 0.693000`; `rounded 4.364082 <=
4.912950` and p95 `4.590816 <= 6.003`; `gradient` MoM `7.242979 <=
8.739` and p95 `7.531474 <= 9.009` (PR #88 `+5%` limit `9.658950`);
`text 0.804679 <= 0.901950`; `image 6.096280 <= 6.468000`; `clip
1.336797 <= 1.504650`; `transform 3.960504 <= 4.484550`; `layer` MoM
`5.723292 <= 6.715865` and PR #88 `+5%` limit `9.044700`, p95
`5.928367 <= 7.523453` and post-K2 ceiling `7.377316`. `shadow` clean
MoM `8.892297` exceeded the PR #88 `+5%` / absolute ceiling `8.689800`
(`+2.33%` over the ceiling, `+7.45%` versus PR #88 baseline) even
though its `1.05x` own-pre MoM guardrail (`1.014493x`) passed. This was
the sole Gate 3 failure, recorded as
`shadow_MoM_pr88_plus5 failed` and `shadow_MoM_absolute failed`.

**Gate 4 is reported honestly and does not pass.** ADR 0084 full gate
failed in every one of the eight reports, and both the pooled pre and
pooled post closure checks failed. Pooled post-clean Sun/Skia p95
ratios failed for `rounded` (`2.041055x`), `gradient` (`1.193304x`),
and `transform` (`2.625522x`); `rect`, `shadow`, `text`, `image`,
`clip`, and `layer` passed. Per-run overall gate status was `fail` for
every run; per-run scene ratios and statuses, in scene order `rect`,
`rounded`, `gradient`, `shadow`, `text`, `image`, `clip`, `transform`,
`layer`, were: pre1 `0.725878x/pass`, `2.334994x/fail`,
`1.286843x/fail`, `0.293243x/pass`, `0.841630x/pass`,
`0.901519x/pass`, `0.920923x/pass`, `2.623974x/fail`,
`0.849697x/pass`; pre2 `0.680255x/pass`, `2.527759x/fail`,
`1.224746x/fail`, `0.305493x/pass`, `0.866811x/pass`,
`1.063789x/pass`, `1.166288x/fail`, `2.806998x/fail`,
`0.859562x/pass`; pre3 `0.729688x/pass`, `2.869289x/fail`,
`1.129285x/fail`, `0.286636x/pass`, `1.041901x/pass`,
`1.042276x/pass`, `1.062419x/pass`, `2.839291x/fail`,
`0.903409x/pass`; pre4 `0.750653x/pass`, `2.660377x/fail`,
`1.325445x/fail`, `0.314382x/pass`, `0.879719x/pass`,
`0.979437x/pass`, `1.198732x/fail`, `2.875195x/fail`,
`0.823118x/pass`; post1 `0.546368x/pass`, `1.521394x/fail`,
`1.006939x/pass`, `0.263898x/pass`, `0.932082x/pass`,
`1.027863x/pass`, `0.899919x/pass`, `2.447933x/fail`,
`0.918749x/pass`; post2 `0.609740x/pass`, `2.251483x/fail`,
`1.206168x/fail`, `0.293362x/pass`, `0.818788x/pass`,
`0.915922x/pass`, `1.003240x/pass`, `2.810139x/fail`,
`0.952129x/pass`; post3 `0.701384x/pass`, `2.075089x/fail`,
`1.234300x/fail`, `0.308734x/pass`, `0.968492x/pass`,
`0.980529x/pass`, `0.923852x/pass`, `2.625522x/fail`,
`0.888328x/pass`; post4 `0.646540x/pass`, `1.945963x/fail`,
`1.288359x/fail`, `0.318021x/pass`, `0.864828x/pass`,
`1.004217x/pass`, `0.886326x/pass`, `2.503400x/fail`,
`0.846340x/pass`. No ADR 0084 full-gate pass, CPU/Skia superiority,
or CPUI parity claim is made.

The collection window was `2026-12-30T07:15:56Z` through
`07:16:15Z` (`15:15:56`–`15:16:15` Asia/Shanghai) on Ubuntu 24.04.3,
kernel `6.8.0-147-generic`, 32 vCPUs, Intel Xeon Gold 5218 at 2.30
GHz, GPU `none`, balanced power mode, `moon 0.1.20261126`, `moonc
v1.0.0-rc1+3c0520448`, Node `v26.13.0`, GCC `13.3.0`, git `2.43.0`,
and gh `2.45.0`. The host was not quiet. Load snapshots were taken
before, early during, late during, and after every run; their
one/five/fifteen-minute load averages were: pre1 `1.42/1.64/1.66` at
all four points; pre2 `1.42/1.64/1.66` before and early, then
`1.46/1.65/1.66` late and after; pre3 `1.46/1.65/1.66` at all points;
pre4 `1.46/1.65/1.66` before and early, then `1.59/1.67/1.67` late and
after; post1 `1.59/1.67/1.67` at all points; post2 `1.59/1.67/1.67`
before and early, then `1.62/1.67/1.67` late and after; post3
`1.62/1.67/1.67` at all points; and post4 `1.62/1.67/1.67` before and
early, then `1.65/1.68/1.67` late and after.

Persistent unrelated contamination appeared throughout the snapshots:
`census.exe` PID 3891905 ran at about `99.9%` of one core from
`/tmp/builtin-test-489/jobs/builtin.test-merged`; defunct
`qemu-system-x86` PID 3787195 accumulated about `41.3%` CPU; Orca
main Node PID 301899 ran about `15.2%`; Magpie web PID 964211 ran about
`6.7%`; Codex app-server processes ran about `0.8-2.9%`; esbuild
services ran about `1.1-1.2%`; Claude, opencode, and other low-usage
application processes were also present. Own measurement processes
appeared as expected (`cpu_bench.exe` roughly `171-300%` of a core in
snapshot samples, `moon` `57-79%`, `skia_bench` `110-113%` when sampled,
and the paired driver around `15%`); no `moonc` process appeared during
the paired runs. Contamination was disclosed, not corrected; unrelated
processes were never killed, and no quiet-host or corrected-pollution
claim is made.

**Acceptance verdict: Round 18 C2 is rejected and rolled back.** Gates
1 and 2 passed and all byte-exactness, repeat, correctness, build, and
format checks passed, but Gate 3 failed on `shadow` clean MoM
`8.892297 > 8.689800`, and ADR 0084 full gate failed in every report.
Under the spec's rejection path, all candidate production code and
tests were reverted to fresh base `21325a2`; only this honest docs-only
record survives on the delivery branch. Candidate commit `b8117bc`
remains only in the detached evidence worktree
`/tmp/cpui-c2-phase2/headwt`, not on the branch or a released artifact.
The PR carries only `docs/cpu_benchmark.md` against fresh main and is
left open for coordinator review. No production change lands on a
sub-gate result, no merge was performed by this worker, so no merge SHA
exists. No ADR 0084 full-gate pass, CPU/Skia superiority, CPUI parity,
hardware GPU/Metal, physical-desktop L3, `presentMs`, quiet-host, or
unmeasured-gain claim is made.

Explicit unknowns remain: the CPUI audit baseline `4f3dab6` is stale and
cannot support a CPUI target or parity claim; `presentMs` was
unmeasured (`null`) on both sides because this CPU lab has no
window/swapchain; host contamination remains disclosed rather than
corrected; no hardware GPU/Vulkan or competitor comparison was
performed; native architectures other than this x86_64 host were never
runtime-executed; Metal, GLES, and SVG font resolution were skipped by
the renderer environment; portable `wasm-gc` execution and the 864-test
count came from Phase 1 rather than Phase 2; JS/wasm and LLVM were not
re-executed in Phase 2; and the `shadow` ceiling miss cannot be causally
attributed from retained instrumentation. The paired numbers show the
measured `rect` and `clip` reductions against fresh pre, but the audit
was static and these values do not establish CPUI parity, CPU/Skia
superiority, or gains beyond what was measured.

## Round 17 B1: additive exact batch descriptor + Vulkan multi-item consumer (experiment-only, rejected, rolled back)

This bounded GPU structural prototype tested whether per-item Vulkan
draw state accounts for Sun's command-stream gap against GPUI. It added
an exact additive batch descriptor, a per-vertex shape sidecar, and a
multi-item Vulkan consumer while retaining byte-identical baseline
arrays. Fragment work saving was zero by design; the static audit
estimate was only 2-8% for `rect`, 2-6% for `rounded`, and 1-4% for
`gradient` central. This was never a superiority candidate and cannot
claim GPUI parity. The status remains `gpu: partial`, and the boundary
is `llvmpipe-vulkan-b1-exact-batch-experiment-not-hardware-gpu-not-presentms-not-parity-not-superiority`.

The Phase 1 candidate was
`28c57fd0c9ab2a2c5b88231ca033c0c66b3e6e8d`, followed by the explicit
Vulkan query-pool stride fix
`2f15fbe666398b7b6201100aa3c2d7a17b2bbd00`. After fetching fresh
`origin/main`, which had advanced past coordinator-cited `97cbf961` to
`b72d9530c5f14fa38b06c5d3ab01b0715c8dfb01`, the candidate was rebased
onto that base. The rejected candidate touched 16 files with 3,434
insertions and 422 deletions after its fixes: six Metal wire files
(`batch_wire.mbt`, `batch_wire_wbtest.mbt`, `pkg.generated.mbti`,
`text_wire.mbt`, `visual_texture_wire.mbt`, `visual_wire.mbt`), nine
Vulkan-related files (`sun_spirv.h`, `sun_vulkan.c`,
`sun_vulkan_unavailable.c`, `pkg.generated.mbti`, `presentation.mbt`,
`timing.mbt`, `vulkan.mbt`, and the `sun_batch.vert` and
`sun_visual_batch.frag` shaders), and `tests/gpu_timing/main.mbt`.

The additive wire keeps the existing baseline arrays byte-identical and
adds a 48-byte batch record of 12 `i32` fields: `first_item`,
`item_count`, `first_vertex`, `vertex_count`, exact clamped scissor
`x/y/w/h`, pipeline role, texture key, owner, and fallback/safe-batch
flag. Records cover all items in original order, including one-item
fallback records, so any consumer can reconstruct the exact baseline
sequence. The per-vertex sidecar duplicates the original first 16 `f32`
shape values as four `vec4` values per vertex (64 bytes, or 384 bytes
per batched item); the baseline 76-byte vertex stream and 144-byte
shape stream remain intact. Metal, GLES, and D3D12 retain baseline item
arrays and do not consume the additive records, so their
proof/presentation paths remain unchanged. Their runtime proofs could
not be executed on this host because no Metal device and no EGL display
or D3D12 loader/shader compiler were available.

The rejected Vulkan visual pipeline variant used binding 0 for the
unchanged 76-byte vertex stream and binding 1 for the 64-byte shape
attributes. Its vertex shader forwarded the four `vec4` values as flat
outputs; its fragment shader computed the same box/edge arithmetic from
those exact bits while preserving source-over blending, triangle lists,
single sampling, culling, and the pass transform. An 80-byte pass push
occurred once per batch. For each safe batch it issued one bind, one
scissor, one binding 0/1 setup, one pass push, and
`vkCmdDraw(vertex_count, 1, first_vertex, 0)`; fallback records used the
current four-command per-item path. Eligibility came only from record
fields and conservative transformed raster bounds, never scene IDs:
contiguous items had to share owner/pass, pipeline role, texture key,
blend state, exact pass transform, and exact clamped scissor, with six
contiguous vertices per item and pairwise-disjoint clipped bounds.
Static builder counts (not runtime command counters and excluding
one-time per-pass viewport/vertex-binding setup) were: `rect` one safe
batch for 64 items (256 baseline calls to 5 candidate calls); `rounded`
nine safe batches covering 44 items plus one fallback (180 to 49);
`gradient` two batches of four cards and eight bars, preserving
cards-then-bars order (48 to 10); `shadow` one three-item batch plus ten
fallbacks (52 to 45); `clip` four batches of 18 items (288 to 20); and
`transform` batches of nine and two items (44 to 10).

Static parity evidence compiled and compared the embedded SPIR-V:
baseline visual SPIR-V remained 3,088 words; candidate batch vertex
SPIR-V matched `sun_batch.vert` at 760 words; candidate batch fragment
SPIR-V matched `sun_visual_batch.frag` at 3,122 words; and the other
baseline shader modules were unchanged. The baseline
`sun_visual.frag` SHA-256 was
`57e46277e9375d466b0609b809c96df62bd66f92573d6ac7dbe9914153720bab`,
and candidate shader SHA-256 values were
`8311f9907027e3bc6424f569387fabb9edebdf7784633d6613b05b3a9973337e`
for `sun_batch.vert` and
`ffa6e96a7532211142cb72a90e7b7296be5df2fc73cbcbb40eb777b8f242f6e3`
for `sun_visual_batch.frag`; `ALL_SPIRV_MATCH=yes`.

Targeted candidate checks passed: Vulkan package 35/35,
`tests/gpu_timing` 7/7, scene whitebox tests 7/7, Vulkan presentation
2/2, Vulkan smoke 2/2, Metal package 95/95 (runtime device tests
skipped with "no Metal device"), GLES package 19/19 (EGL proof tests
skipped), D3D12 package 23/23 (loader/shader proof tests skipped), and
Node validator 26/26. The `node scripts/run-vulkan-smoke.mjs` runner
passed with `fnv1a64=6107042109939097997` and 18 repeat-identical
features. `moon fmt --check`, `moon check --target native`, and
`git diff --check` passed. Full native-release suites were deferred
during the other workers' timing window and were not rerun in Phase 2.

Activation disclosure: the original `28c57fd` consumer read the 12
record fields as byte offsets `0..11` instead of the correct offsets
`0, 4, 8, ..., 44`. It therefore saw `record_items=0` and
`batch_status=0`, and every post draw fell into the baseline fallback
path. The original `p2-*` paired reports are retained but are invalid
as batch-state evidence and are not used in the verdict. Commit
`f7256275abc695cf9d0801c11d9bcf385e533df1` corrected all 45 field
reads to `i32` byte offsets and removed temporary debug prints before
the reported paired run. A post-offset debug run confirmed
`batch_status=3`, `has_safe=1`, and `session_use_batch=1` on all six
scenes, and a separate 7-sample/2-run report passed the Node validator.
The reported 14-sample/4-run `p3-*` reports were generated by the fixed
`post-f725-binary.exe` (SHA-256
`6da6d5a1983526242ca615b789d7fab7424f4e43a628cd9df4bad7870f83065a`,
with no `DEBUG B1` strings), not by the broken original binary.
Because the validator's fixed protocol is 7 samples/2 runs, the p3
14/4 reports were pooled directly using the pinned median and p95
definitions. The pre binary was exact fresh main `b72d953` (SHA-256
`5c8b1e7e93f40a6b0108aaa5be10c3f2af29394b14df408f78f12eae1997f511`).

Phase 2 used `--backend vulkan --warmup 1 --samples 14 --runs 4
--iterations 1` on llvmpipe `(LLVM 20.1.2, 256 bits)`, driver
`104865800`, API `1.4.318`, device type `cpu`, timestamp period 1, and
64 valid timestamp bits. Pipeline-statistics queries were available
outside the timestamp window with core feature true, extension false,
flag mask 2047, one query per frame, and query type
`VK_QUERY_TYPE_PIPELINE_STATISTICS`; boundaries were
`llvmpipe-vulkan-timestamp-query-not-hardware` and
`llvmpipe-vulkan-pipeline-statistics-outside-window-not-hardware`. Eight
reports were collected in alternating blocks `p3-pre-b1`, `p3-post-b1`,
`p3-post-b2`, `p3-pre-b2`, `p3-pre-b3`, `p3-post-b3`, `p3-post-b4`,
and `p3-pre-b4`; each report contained four runs for each of six scenes
and 14 samples, for 192 run-scene entries and 224 samples per scene per
arm. All eight reports exited 0, recorded `pairedRatio:null` and
`superiorityClaim:false`, and are retained with a SHA-256 manifest under
`/tmp/b1-evidence/p3-report-sha256.txt`. Acceptance thresholds and the
clean-pool rule were predeclared in
`/tmp/b1-evidence/predeclared-thresholds-p3.md`: target clean median and
p95 ratios must both be `<= 0.95`, post clean ceilings are
`rect 2.3696/2.750 ms`, `rounded 2.0788/2.253 ms`, and
`gradient 1.1795/1.252 ms`; non-target clean median and p95 must stay
within +5% of pre.

The host was contaminated throughout collection
(`2026-12-30T13:17:47Z` to `13:20:14Z`) and is disclosed, not corrected.
On 32 vCPUs, host snapshots ranged `35.87-43.92/36.04-38.74/36.44-37.38`
(one/five/fifteen-minute load) before blocks and
`38.90-43.92/36.69-38.74/36.64-37.38` after; persistent workloads were
`clang++=34` and `census.exe=1`, with 1,481-1,511 tasks (36-40
running), 3,575-3,617 threads, 549-550 zombies, 64,295.5 MiB total
memory with 5,386.6-8,087.6 MiB free, and 8,191.9 of 8,192.0 MiB swap
used. `cpupower frequency-info` exposed no frequency driver/governor,
so balanced power mode was unavailable/unverified rather than
normalized. No quiet-host GPUI re-pairing was performed; historical
about-2 ms targets versus observed about-9-10 ms reflect the loaded
host.

The clean-pool rule retained every raw report and excluded a scene-run
when its median exceeded `1.3x` that block/scene four-run median. Only
two shadow runs were excluded: pre `p3-pre-b1#1` at 48.9908 ms and post
`p3-post-b3#1` at 49.2301 ms. No target scene was excluded. Raw shadow
pool pre/post was 38.7973/55.1964 ms (16 runs/224 samples) and
38.5924/53.5812 ms (16/224); clean shadow was 38.7936/52.9531 ms
(15/210) and 38.3899/49.7840 ms (15/210). For `rect`, `rounded`,
`gradient`, `clip`, and `transform`, raw and clean pools were identical.

| scene | clean pre MoM/p95 ms | clean post MoM/p95 ms | post/pre ratios | ceilings | gate |
| --- | ---: | ---: | ---: | ---: | --- |
| `rect` | 10.5710/17.2123 | 8.9197/14.9180 | 0.8438/0.8667 | 2.3696/2.750 | fail |
| `rounded` | 9.4609/14.9424 | 9.7855/16.8486 | 1.0343/1.1276 | 2.0788/2.253 | fail |
| `gradient` | 9.8958/16.7906 | 9.7097/16.5720 | 0.9812/0.9870 | 1.1795/1.252 | fail |
| `shadow` | 38.7936/52.9531 | 38.3899/49.7840 | 0.9896/0.9402 | within +5% | pass |
| `clip` | 10.1566/16.5578 | 10.0318/15.4292 | 0.9877/0.9318 | within +5% | pass |
| `transform` | 10.1832/17.2504 | 9.5776/15.8631 | 0.9405/0.9196 | within +5% | pass |

`rect` improved its clean ratios enough to clear the relative `<= 0.95`
thresholds, but both absolute post ceilings failed (8.9197 > 2.3696 ms
median and 14.9180 > 2.750 ms p95). `rounded` failed both relative
ratios (1.0343/1.1276) and both ceilings, while `gradient` failed both
relative ratios (0.9812/0.9870) and both ceilings. Shadow, clip, and
transform passed the +5% non-target gate. The overall perf gate was
therefore `false`, while the correctness gate was `true`.

Correctness held across all 192 run-scene entries: every entry had
`hashA == hashB == hashFinal`, `byteIdentical=true`, and
`nonClearPixelCount=262144`. All pinned hashes matched: `rect`
`15921560541601309477`, `rounded` `10928731965471346477`, `gradient`
`936910569251625576`, `shadow` `16775552230607113713`, `clip`
`11228695872846663205`, and `transform` `14480275062811796169`. All 11
pipeline-statistics counters repeated identically within each arm and
across blocks per scene; 10 stable counters matched across arms and
`fragmentShaderInvocations` stayed unchanged at 200704 for `rect`,
246420 for `rounded`, 306688 for `gradient`, 1035192 for `shadow`,
180960 for `clip`, and 220670 for `transform`, confirming zero fragment
work saving by design.

A separate latent base ABI bug must be disclosed: base `b72d953`'s
`SunPfnGetQueryPoolResults` omitted `VkDeviceSize stride` before flags,
so lavapipe read stack garbage for the flags argument. The pre binary
passed the fixed protocol by relying on that stack garbage supplying a
64-bit flag; `2f15fbe` added the explicit `sizeof(element)` stride and
made `clippingPrimitives` report actual values. That counter was
differential: pre `0/0/0/0/0/4` versus post `128/88/24/6/144/22` for
`rect`, `rounded`, `gradient`, `shadow`, `clip`, and `transform`. The
fix is outside the timestamp window and was a candidate differential;
it was reverted with the no-go candidate and should be considered as a
separate follow-up rather than landed in this docs-only record.

**Acceptance verdict: Round 17 B1 is rejected and rolled back.** The
prototype met byte-exact hash/capture, shader parity, and correctness
gates, but `rect` missed both absolute ceilings and `rounded`/`gradient`
missed both relative thresholds and ceilings under a contaminated host.
The measured reduction is below the experiment's acceptance thresholds
and supplies no fragment-work gain by design; it cannot support GPUI
parity or a superiority claim. Candidate commits remain in the evidence
history and `/tmp/b1-evidence` snapshots only, not on the delivery
branch; production and tests are rolled back to fresh base
`b72d9530c5f14fa38b06c5d3ab01b0715c8dfb01`. The delivery branch carries
only this docs-only no-go record. It is left open for coordinator
review, no merge was performed, so no merge SHA exists, and the
`gpu: partial` status and boundary
`llvmpipe-vulkan-b1-exact-batch-experiment-not-hardware-gpu-not-presentms-not-parity-not-superiority`
remain unchanged.

Explicit unknowns remain: this lab has no hardware GPU and cannot run
Metal runtime proofs; no physical-desktop `presentMs` was measured; no
ADR 0084 full-gate pass, aggregate ratio, GPUI parity, or superiority
was established; host contamination was disclosed rather than
corrected; balanced power mode was unavailable/unverified; the query
stride ABI fix was reverted and not landed; full native-release suites
were deferred and non-Vulkan runtime proofs were skipped; and no merge
SHA exists because this worker does not merge.

## Round 19 C1: native C/SSE2 exact Bilinear SourceOver opaque-destination kernel (experiment-only, rejected, rolled back)

This experiment-only slice was dispatched to item 610 after the Round 19
image architecture audit at
`/tmp/sun-cpu-r19-image-architecture-design.md`. That audit's deterministic
attribution counters prove only that a byte-exact native-kernel target
exists, not that it closes any p95 gate; C1 was therefore only an incremental
test of native-kernel gain on this host, not a gap-ready production change,
not an ADR 0084 full-gate candidate, and no CPU/Skia superiority claim
follows. Candidate 2 temporary-table caching and Candidate 3 specialization
were not attempted.

Fresh `origin/main` at timing was
`a4d4b54b67596e12d1780b47b03153780e8ffaa6` (docs-only PR #126). Main
advanced to `c0439db567dd903663376de8e777f736e5f79c4d` (PR #137 iOS
accessibility proof) before delivery; that commit touched no
`moui_sun/graphics`, benchmark, or CPU-scene path, so the measured CPU
image source and scenes remain unchanged. The audit base/tip were
`b9821e8d8d722bafbc442b16443e817718f38c84` /
`db28e7294ad7a58e0e8cbc60142be1f3d5b98e38`; the diff
`db28e729..a4d4b54` and `db28e729..c0439db` over
`moui_sun/graphics`, `benchmarks`, `tests/cpu_bench`, and `tests/golden`
was empty. The deterministic audit counters therefore remain valid on that
unchanged source rather than freshly profiled: the `image` scene has 8
Bilinear SourceOver opaque-destination calls, 172,800 clipped pixels,
764,160 bytes of rebuilt temporary tables per frame, 1,105,248 divisions,
and 1,211,648 `clamp_byte` calls. Its source is the 64x64 checker PNG drawn
at 120x180 with opacity 0.95 over the 512x512 canvas.

Paired timing was collected with four fresh pre-change reports at exact
base `a4d4b54b67596e12d1780b47b03153780e8ffaa6` and four post-change
reports at exact candidate head
`d3d92ea172d3f40d2cc707e663f9572b1e411c5f`, each report one paired round
(`--rounds 1`) in alternating Sun/Skia order. That gives four paired
Sun/Skia rounds per phase and 28 raw samples per scene per side. Protocol
settings were 512x512 scenes, scale 1, warmup 1, samples 7, iterations 1,
native `--release`, balanced power mode recorded as requested/observed,
host CPU label `Intel Xeon Gold 5218 at 2.30 GHz`, and host GPU label
`none`. The pinned Skia package label was `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`; adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`
matched all eight runs. Thresholds, protocol, and the contamination rule
were predeclared before collecting timing at `2026-12-30T23:15Z` in
`/tmp/r19c1/predeclaration-dir/predeclaration.md` and `pool-rule.txt`. All
eight reports validated through `benchmarks/paired/lab/validate-paired.mjs`
as `status: measured` and `gate: fail`; every report recorded `presentMs:
null` for Sun and Skia. Reports, Markdown pairs, runner logs, validator
logs, load snapshots, raw/clean analysis, predeclaration, compiled/
disassembly objects, and the candidate diff were retained under
`/tmp/r19c1/` (not committed).

The predeclared clean-pool rule excluded a Sun scene-run only when that
run's scene median exceeded `1.3x` the combined eight-run batch median for
that scene, where the batch median is the median of the eight per-run scene
medians across the four pre and four post Sun reports. Raw pooling used all
runs; clean pooling retained runs per scene and used the median of retained
run medians for MoM and nearest-rank p95 of pooled retained raw samples;
matched Skia pools retained all runs. No run exceeded a threshold, so no
exclusions were made and raw and clean Sun pools are identical for every
scene. Combined batch median / exclusion threshold values were: `rect
0.649214 / 0.843978`, `rounded 4.899418 / 6.369243`, `gradient 6.802325 /
8.843023`, `shadow 8.370434 / 10.881564`, `text 0.877192 / 1.140350`,
`image 5.623968 / 7.311158`, `clip 1.450361 / 1.885469`, `transform
4.280720 / 5.564936`, and `layer 5.657482 / 7.354726`.

The attempted candidate changed 11 files (`3,764` insertions, `25`
deletions): `moui_sun/graphics/bilinear_kernel.c` (`1,228` lines), native
wrapper `bilinear_kernel_native.mbt` (`65`), portable fallback wrapper
`bilinear_kernel_fallback.mbt` (`38`), native white-box/differential suite
`bilinear_kernel_wbtest.mbt` (`2,215`), portable fallback suite
`bilinear_kernel_portable_wbtest.mbt` (`34`), `moon.pkg` target/stub
partition, and `pixmap.mbt` whole-rectangle dispatch hooks around the
region fast path and full-source dispatcher. Android manual-proof
obligations were added to `scripts/android/README.md`, `build.sh`,
`run-jvm-proof.sh`, and `android-proof-native-stubs.test.mjs`, preserving
wildcard linking and `-Wl,--no-undefined`. C1 added a whole-rectangle
native bilinear kernel taking only Bilinear sampling, SourceOver, filter
none/identity, valid positive dimensions/strides/in-range byte buffers,
nonempty clipped source/destination rects with the fast path's source-rect
clipping, finite geometry/opacity matching `normalize_opacity`, valid
column/row/table/LUT indices, and every destination pixel alpha exactly
`255`; all predicates were proved before the first destination write. Any
non-255 destination alpha returned 0 to the unchanged MoonBit fast path,
preserving the general Porter-Duff branch. The kernel snapshotted source
pixels into scratch when source and destination aliased and rejected other
alias/pointer/stride/overflow/scratch/table/LUT failures before the first
write; rejected calls left destination bytes and dirty state untouched,
with no rollback-by-retry after partial SourceOver writes. Tables were
rebuilt from current source bytes every call so `set_pixel`, fill/clear,
codec ops, `get_pixels` escape, and cache replacement were visible. The C
code preserved the exact scaled-position, truncation/correction, clamp,
clipped `tx`/`ty` and separate `1.0-tx`/`1.0-ty`, table build, bilinear
order, alpha rounding, LUT lookup, branch boundaries, unpremul guard,
opaque `inverse`, numerator/integer `/255`, clamp, channel and
row-major/column-major write order, and no writes for `scaled_alpha <= 0`.
x86_64 SSE2 used separate `_mm_mul_pd`, `_mm_add_pd`, `_mm_sub_pd`,
`_mm_div_pd`, and truncating conversions; the scalar fallback used separate
statements with volatile ordering barriers, with no FMA, fast-math,
reciprocal division, approximate rounding, or nearest-even substitution.
Non-native wrappers (`wasm-gc`/`js`/`wasm`) always returned "not taken" and
used the pure MoonBit fallback; LLVM was check-only with no execution
claim. No benchmark scene changed, no Candidate 2/3 work was combined, and
no forbidden path (MoUI, versions, pins, manifests, registry, tags,
releases, production dependencies, competitor pins, or merged PRs) was
edited.

Correctness gates passed before measurement. Focused native kernel
white-box/differential suites passed `12/12` in debug and `12/12` in
release. The full native-release graphics suite passed `725/725`; portable
fallback suites passed `1/1` each on `wasm-gc`, `js`, and `wasm`. Portable
`moon check` targets `native`, `wasm-gc`, `js`, `wasm`, and LLVM completed
with `0` errors (pre-existing warnings only). `tests/golden --target
native` passed `4/4`; renderer/graphics suites passed `226/226` with
explicit GLES/font/Metal SKIPs. Validators passed `88` Node tests
(including Android stub assertions), release closure, and release
readiness. Strict C compiles of the gradient/composite/bilinear objects at
`-O0` and `-O2` with `-std=gnu11 -fwrapv -fno-strict-aliasing
-ffp-contract=off -fno-fast-math -Wall -Wextra -Werror` passed. The
release disassembly audit found no FMA or nearest-even rounding, three
scalar `divsd` and three vector `divpd` exact double divisions, and
truncating conversions. `moon fmt --check` and `git diff --check` passed.
The native differential/fuzz tests covered counts `0..17` including odd
tails and pair boundaries, small sizes, up/down/equal scaling,
negative/zero/subpixel offsets, clipped edges, crops and translations,
alias snapshots, channel extremes, the source/destination alpha set
`0,1,2,126,127,128,254,255`, opacity
NaN/-Inf/-1/-0/0/0.5/0.95/1/+Inf/2, interpolation and rounding boundaries
near `tx`/`ty` 0/1, premultiplied sums near .5, negative-half truncation,
clamp 0/255, scaled-alpha transitions 0/1/254/255, destination alpha
254/255, fixed-seed randomized differential/fuzz, fail-closed snapshots
including mixed destination alpha, mutation visibility for `set_pixel`,
`get_pixels`, clear, fill, cache replacement and alias, and dirty/golden/
checksum checks. The CPU smoke matched all nine Sun checksums to
`tests/cpu_bench/baseline.json`/PR #88 and repeated identically with 0
unsupported commands; the Skia adapter smoke ran twice and matched all
nine Skia checksums to PR #88, repeated identically, with 0 unsupported
commands.

All nine Sun and nine Skia scene checksums matched PR #88 and remained
repeat-identical across 72 Sun and 72 Skia observations (`18` side-scene
pairs, `0` checksum problems, `0` repeat problems). The checksum table
was:

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

**Raw and clean Sun pooled MoM / p95 (milliseconds, runs/samples):**

| Scene | Pre raw = clean | Post raw = clean |
| --- | --- | --- |
| `rect` | `0.550318 / 0.653143` (4/28) | `0.680267 / 0.768791` (4/28) |
| `rounded` | `5.022736 / 5.363595` (4/28) | `4.866203 / 5.060228` (4/28) |
| `gradient` | `7.233591 / 7.399615` (4/28) | `6.747082 / 6.890898` (4/28) |
| `shadow` | `8.533429 / 8.860458` (4/28) | `8.325823 / 8.856272` (4/28) |
| `text` | `0.891417 / 1.030021` (4/28) | `0.872758 / 1.117802` (4/28) |
| `image` | `6.094149 / 6.231352` (4/28) | `5.339938 / 5.521388` (4/28) |
| `clip` | `1.502773 / 1.685769` (4/28) | `1.434442 / 1.512135` (4/28) |
| `transform` | `4.262749 / 4.605485` (4/28) | `4.280720 / 4.371261` (4/28) |
| `layer` | `5.777581 / 6.279969` (4/28) | `5.627562 / 5.831202` (4/28) |

**Skia pooled MoM / p95 (milliseconds, runs/samples) and matched post
clean Sun/Skia p95 ratios:**

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 | Gate |
| --- | --- | --- | --- | --- |
| `rect` | `0.551563 / 0.913018` (4/28) | `0.553287 / 0.912693` (4/28) | `0.842333x` | pass |
| `rounded` | `1.979217 / 2.077056` (4/28) | `2.012425 / 2.143723` (4/28) | `2.360486x` | fail |
| `gradient` | `5.775790 / 6.304112` (4/28) | `5.816153 / 6.250389` (4/28) | `1.102475x` | fail |
| `shadow` | `28.838517 / 29.687215` (4/28) | `29.064816 / 29.553438` (4/28) | `0.299670x` | pass |
| `text` | `1.044913 / 1.127789` (4/28) | `1.054362 / 1.112675` (4/28) | `1.004608x` | pass |
| `image` | `6.127795 / 6.362110` (4/28) | `6.224387 / 6.502644` (4/28) | `0.849099x` | pass |
| `clip` | `1.445662 / 1.513654` (4/28) | `1.456114 / 1.501121` (4/28) | `1.007337x` | pass |
| `transform` | `1.532976 / 1.591660` (4/28) | `1.539842 / 1.578213` (4/28) | `2.769754x` | fail |
| `layer` | `6.393728 / 6.761288` (4/28) | `6.432306 / 6.900828` (4/28) | `0.845000x` | pass |

The incremental `image` target gates passed. Post clean MoM was
`5.339938` versus fresh pre `6.094149`, a ratio of `0.876240x`, inside
the predeclared `0.95x` incremental limit `5.789441` and inside the own-pre
`1.05x` ceiling `6.398856`. Post clean p95 was `5.521388` versus fresh
pre `6.231352`, a ratio of `0.886066x`, inside the `0.95x` limit
`5.919784` and the `1.05x` ceiling `6.542920`. PR #88 absolute bounds
also passed: MoM `5.339938 <= 6.468000` and pooled p95 `5.521388 <=
6.15006535`. The disclosed post-L2-MS baseline was `6.023839 /
7.539909`; fresh pre differed by `+1.17% / -17.36%`, so it did not
reproduce the disclosed baseline within 5% and the disclosed context p95
target `7.162914` was not applicable (observed `5.521388` is reference
only). Matched-Skia ADR p95 passed for `image`: `5.521388 / 6.502644 =
0.849099x <= 1.1x`, and the disclosed post-Skia ceiling `7.404075` passed.

Non-target PR #88 `+5%` guardrails all passed, but the own-pre `+5%`
guardrail failed for `rect`. Clean post MoM comparisons against PR #88
baselines (`+5%` limits) and own fresh pre clean pools (`+5%` limits)
were:

| Scene | Post clean MoM | PR #88 `+5%` limit | Own-pre `+5%` limit | Gate |
| --- | ---: | ---: | ---: | --- |
| `rect` | `0.680267` | `0.693000` | `0.577834` | PR #88 pass; own-pre **fail** |
| `rounded` | `4.866203` | `4.912950` | `5.273873` | pass / pass |
| `gradient` | `6.747082` | `9.658950` | `7.595270` | pass / pass |
| `shadow` | `8.325823` | `8.689800` | `8.960100` | pass / pass |
| `text` | `0.872758` | `0.901950` | `0.935987` | pass / pass |
| `clip` | `1.434442` | `1.504650` | `1.577912` | pass / pass |
| `transform` | `4.280720` | `4.484550` | `4.475886` | pass / pass |
| `layer` | `5.627562` | `9.044700` | `6.066460` | pass / pass |

`rect` post clean MoM `0.680267` exceeded its own-pre `+5%` limit
`0.577834` (`0.550318` fresh pre clean MoM times `1.05`) by `23.61%`;
even though it stayed inside the PR #88 limit `0.693000` (`+3.07%` over
the `0.660` baseline), the own-pre gate failed. `layer` also stayed inside
its accepted L2-MS bounds: MoM `5.627562 <= 6.715865` and p95 `5.831202
<= 7.523453`.

ADR 0084 full gate failed in every report, and the broader ADR pool still
fails other scenes: matched post clean Sun/Skia p95 ratios failed for
`rounded` (`2.360486x`, ceiling `2.358095`), `gradient` (`1.102475x`,
ceiling `6.875428`), and `transform` (`2.769754x`, ceiling `1.736034`).
Every report's overall ADR gate status was `fail`. Image per-run
Sun/Skia ratios and ceilings (`1.1x` each run's Skia p95) were: pre1
`0.980634x` (Sun p95 `6.206965`, Skia `6.329546`, ceiling `6.962501`),
pre2 `0.949786x` (`5.861697` / `6.171598`, ceiling `6.788758`), pre3
`0.975654x` (`6.231352` / `6.386843`, ceiling `7.025527`), pre4
`1.026380x` (`6.313148` / `6.150889`, ceiling `6.765978`), post1
`0.971074x` (`5.899838` / `6.075579`, ceiling `6.683137`), post2
`0.849099x` (`5.521388` / `6.502644`, ceiling `7.152908`), post3
`0.847440x` (`5.412310` / `6.386659`, ceiling `7.025325`), and post4
`0.693794x` (`5.467444` / `7.880502`, ceiling `8.668552`); all eight
image scene gates passed. Per-run scene ratios and statuses, in scene
order `rect`, `rounded`, `gradient`, `shadow`, `text`, `image`, `clip`,
`transform`, `layer`, were: pre1 `0.692376x/pass`, `2.566982x/fail`,
`1.284274x/fail`, `0.303557x/pass`, `0.915703x/pass`, `0.980634x/pass`,
`1.165265x/fail`, `2.966353x/fail`, `0.950019x/pass`; pre2
`0.558473x/pass`, `2.435119x/fail`, `1.221861x/fail`, `0.294025x/pass`,
`0.960402x/pass`, `0.949786x/pass`, `1.035030x/pass`, `2.677111x/fail`,
`1.320516x/fail`; pre3 `0.619977x/pass`, `3.744035x/fail`,
`1.135876x/fail`, `0.284659x/pass`, `0.943733x/pass`, `0.975654x/pass`,
`1.011576x/pass`, `2.699804x/fail`, `0.853898x/pass`; pre4
`0.790877x/pass`, `2.722652x/fail`, `1.163620x/fail`, `0.310078x/pass`,
`0.926925x/pass`, `1.026380x/pass`, `1.016026x/pass`, `2.943960x/fail`,
`0.917450x/pass`; post1 `0.812392x/pass`, `2.427920x/fail`,
`1.152460x/fail`, `0.287521x/pass`, `0.976319x/pass`, `0.971074x/pass`,
`0.993725x/pass`, `2.664435x/fail`, `0.811461x/pass`; post2
`0.745071x/pass`, `2.270254x/fail`, `1.105247x/fail`, `0.273236x/pass`,
`0.927510x/pass`, `0.849099x/pass`, `0.996314x/pass`, `2.753939x/fail`,
`0.845000x/pass`; post3 `0.871052x/pass`, `2.468838x/fail`,
`1.141868x/fail`, `0.307965x/pass`, `1.154824x/fail`, `0.847440x/pass`,
`0.992645x/pass`, `2.743566x/fail`, `0.899566x/pass`; post4
`0.812927x/pass`, `2.488555x/fail`, `1.188663x/fail`, `0.300475x/pass`,
`1.047930x/pass`, `0.693794x/pass`, `1.019834x/pass`, `2.865377x/fail`,
`0.859569x/pass`. No ADR 0084 full-gate pass or CPU/Skia superiority is
claimed.

The collection window was `2026-12-30T23:18:50Z` through
`2026-12-30T23:19:11Z` (`2026-12-31T07:18-07:19` Asia/Shanghai), and the
host was not quiet. Load snapshots were recorded before, early-during,
late-during, and after each of the eight runs; pre runs showed load average
`2.45-2.58 / 2.14-2.18 / 1.82-1.83` and post runs `2.38-2.41 / 2.15 /
1.82` on 32 vCPUs, so no quiet-host claim is made. Persistent unrelated
load included `census.exe` around `99.9%` CPU, a defunct `qemu-system-x86`
entry at `40.1%` cumulative CPU, `MainThread` around `15.1%`, a `gh` API
request around `17.1%`, `magpie` around `6.8%`, and several `codex`
processes around `2-3%`; own measurement processes ran as expected
(`moon` about `62-64%` during the Sun run and paired driver `node` about
`17%`). Contamination was disclosed rather than corrected; no unrelated
process was killed, and no clean-host or corrected-pollution claim is made.

**Acceptance verdict: Round 19 C1 is rejected and rolled back.** The
incremental `image` MoM/p95 gates, PR #88 image ceilings, matched-Skia
image ratio, disclosed post-Skia ceiling, all checksums, checksum repeats,
and correctness/build/test gates passed, but the non-target own-pre `+5%`
guardrail failed for `rect` and the broader ADR 0084 pool failed on
`rounded`, `gradient`, and `transform`. Under the spec's outcome rule, any
correctness/hash/non-target/5% gate failure requires reverting all
production code and tests and landing only this honest docs-only record.
Candidate commit `d3d92ea` was removed from the delivery branch; the branch
was reset onto fresh `origin/main` `c0439db`, and the production/test tree
is clean at that base. The rejected candidate remains only in the detached
evidence worktree `/tmp/r19c1/postwt` and `/tmp/r19c1/candidate.diff`, not
on the branch or a released artifact. No production change is landed on a
sub-gate result; the PR is left open for coordinator review under the owner
waiver, and no merge was performed by this worker, so no merge SHA exists.
No ADR 0084 full-gate pass, CPU/Skia superiority, hardware-GPU,
quiet-host, competitor-parity, or measured-`presentMs` claim is made.

Explicit unknowns remain: the `rect` pre/post drift on this shared noisy
host is not explained by the bilinear-only candidate diff and cannot be
attributed between host noise and code-layout effects from retained
evidence; native architectures other than this x86_64 host were never
runtime-executed; LLVM was check-only; `wasm-gc`/`js`/`wasm` compiled and
ran only the pure-MoonBit fallback, not the native kernel; the audit
counters are deterministic counts on unchanged source rather than fresh
profiling; Android manual proof builds/device runs were not executed here
(only link obligations and stub assertions were checked); host
contamination remains disclosed rather than corrected; balanced power mode
was recorded as requested/observed; no hardware-GPU or competitor comparison
was performed; and CI state at PR opening must be reported honestly rather
than claimed as passed.

## Round 20 R1: exact native solid-LUT run kernel (experiment-only, rejected, rolled back)

This experiment-only slice was dispatched to item 610 after the Round 20
rounded/transform attribution audit at
`/tmp/sun-cpu-r20-rounded-transform-attribution.md` (SHA-256
`107a427bda2a802d8a54096a1b3a580ddff61ae6eeed9961d6446f4fe777a1d3`).
The audit is deterministic attribution only: its counters prove that a
byte-exact native rounded solid-LUT run target exists, not that it delivers a
time gain or closes a gate. R1 was therefore only an incremental native-kernel
experiment on this host, not an ADR 0084 full-gate candidate, not a production
gap closure, and no CPU/Skia superiority, competitor-parity, hardware-GPU/
Metal, physical-device/L3, measured-`presentMs`, or quiet-host claim follows.
R2/R3 coverage or LUT caching, transform work, scene shortcuts, benchmark
edits, and unrelated cleanup were not attempted.

Timing used fresh base
`8b03a96001072a80a66c267f4c4a07711a10ecb8` and candidate head
`ea546c9344665a54ff1eb15bedc3103e62929220` (parent
`8b03a96001072a80a66c267f4c4a07711a10ecb8`). Delivery fresh `origin/main`
advanced to `dd47a89af14a6ac5123a4709083880d0277a4650` (PR #144 0.12.2
release prep): 17 changed files covering versions, scorecard, release docs,
validators, and module manifests, with no
`moui_sun/graphics`, `tests/cpu_bench`, `benchmarks/paired`, or `tests/golden`
drift. The audit ran at
`c0439db567dd903663376de8e777f736e5f79c4d4`; tracked-path diff against
`8b03a960` over `moui_sun/graphics`, `tests/cpu_bench`,
`benchmarks/paired`, and `tests/golden` was zero lines, and candidate-vs-base
drift in `tests/cpu_bench`, `benchmarks/paired`, and `tests/golden` was zero
paths. The audit counters therefore remain deterministic attribution on
unchanged source rather than fresh profiling: the rounded scene has 45 shape
paints and 3,348 rows (2,014 straight and 1,334 sampled), 27,012 `span_at`
calls and 23,936 `sqrt` calls; the straight-row direct path is 1,528 calls /
113,072 pixels / 339,216 LUT lookups, and the sampled full-covered band is
73,500 pixels / 220,500 lookups. The candidate's 186,572 full-covered pixels
and 559,716 lookups are 97.7% of all 573,096 LUT lookup events. The two
counter snapshots `/tmp/sun-r20-counters2.txt` and
`/tmp/sun-r20-counters3.txt` were 18,999 bytes each and byte-identical at
SHA-256 `0a86ef9b521487c5f6005aee10c9aaebe25e91115c57dde421bf7330a3fdd30f`.

The attempted candidate changed 11 files (`3,513` insertions, `51`
deletions): `moui_sun/graphics/solid_lerp_run_kernel.c` (`167` lines),
native wrapper `solid_lerp_run_kernel_native.mbt` (`47`),
portable wrapper/fallback `solid_lerp_run_kernel.mbt` (`52`) and
`solid_lerp_run_kernel_fallback.mbt` (`28`), native
white-box/differential suite `solid_lerp_run_kernel_wbtest.mbt` (`3,010`),
`canvas_shape_coverage.mbt` (`+61/-32`) dispatch hooks and `moon.pkg`
target/stub registration, plus Android manual-link obligations in
`scripts/android/README.md`, `build.sh`, `run-jvm-proof.sh`, and
`android-proof-native-stubs.test.mjs`. It added dispatch only at
`Canvas::fill_solid_span_row` and the full-covered sampled-band loop of
`Canvas::fill_span_shape`; MoonBit bounds, coverage classification, LUT
construction, and dirty-region computation remained unchanged. Eligibility
required SourceOver, `lerp is Some`, coverage `255`, valid row/width/height,
`lo < hi`, every destination byte inside the pixmap, exact 256-byte RGB
tables, and every destination alpha byte in the whole run exactly `255`.
The scalar C implementation checked pixel-count and run arithmetic,
pointer/length ranges and overlap, table coverage for values `0..255`, and
preflighted every alpha byte before its first destination write. Any failure
returned false with all destination bytes untouched, after which the
unchanged MoonBit per-pixel loop preserved general nonopaque-destination
SourceOver fallback, write order, and dirty bounds. On success it left alpha
unchanged and mapped red/green/blue as `table_red[old_r]`,
`table_green[old_g]`, and `table_blue[old_b]` in ascending pixel order from
the same live `FixedArray[Byte]`, with immutable paint-state tables and no
pixel copying/caching. The initial kernel was portable scalar C with no
SSE2; non-native targets (`wasm-gc`, `js`, `wasm`, and check-only `llvm`)
returned "not taken" so pure MoonBit remained. Android wildcard object
linking, `-Wl,--no-undefined`, and `-Werror` were preserved, and stub tests
included the new fallback. No benchmark scene, forbidden path (MoUI, Sun/
MoUI versions, pins, manifests, registry, tags, releases, production
dependencies, competitor pins, or merged PRs), generated artifact, or
`.pyc` path was changed.

Correctness gates passed before measurement. Focused native kernel and
consumer suites passed `16/16` in debug and `16/16` in release; full native
graphics passed `729/729` in debug and `729/729` in release; renderer passed
`228/228` with explicit GLES/font/Metal SKIPs; `tests/golden --target native`
passed `4/4`; portable graphics suites passed `676/676` each on `wasm-gc`,
`js`, and `wasm`; and `moon check` for `native`, `wasm-gc`, `js`, `wasm`, and
LLVM completed with `0` errors (warnings only). The combined Node suite passed
`156/156`, including Android native-stub assertions `8/8` (two equivalent
runs, covering every-ABI stub compilation, host proof compilation, `-Werror`,
and all kernels/LLVM fallback declarations); release validators passed `7/7`;
release closure and readiness passed; and `scripts/check-release.sh --quick`
reported PASS (`21` checks, `2` explicit SKIPs for unavailable Linux GTK3/GLib
development headers and unavailable macOS native IME smoke). `moon fmt
--check` and `git diff --check` returned 0. Strict standalone C compilation
passed at `-O0` and `-O2` with `-std=c11 -Wall -Wextra -Werror -pedantic
-fwrapv -fno-strict-aliasing -ffp-contract=off`; the `-O2` object SHA-256
`e5fc2cdafb95b3c3103d476ae528b8e6ef0da8951118c1988f2d1fd493bcf42e`
matched the Moon native object, while the standalone `-O0` object was
`df6542bdd602f95433b637213acc5120e9eb1bd34caa031f2270d13fd92decec`. The
native C compile flags observed in Moon's release build were
`-I/home/chuang/.moon/include -c -fwrapv -fno-strict-aliasing
-ffp-contract=off -O2`; the release disassembly contained symbol
`moui_sun_solid_lerp_run_kernel_try`, no SIMD/vector registers, no
floating-point or SIMD mnemonics, and only scalar integer operations. The
differential/correctness tests exercised every alpha `0..255` and destination
byte value for all three tables, widths `1..256` including odd tails, row/
clip boundaries, full/partial/mixed destination alpha including a non-255
byte in the last run pixel, each failed predicate with untouched snapshots,
malformed table lengths and pointer overlaps, repeated calls, live pixel
mutations, `set_pixel`/`get_pixels`, clear/fill, cache replacement, both
dispatch loops, rounded fills/strokes, Source/SourceOver paints, opacity/
clip/transform/save-restore consumers, retained/dirty-composited/replaced
layers, and exact dirty-region equality against the unchanged MoonBit loop
and an independent pure-MoonBit reference.

Build provenance was recorded as pre `cpu_bench.exe` SHA-256
`9fcec9f3464d03ca3801da375e18c8dfedf716d622a1a7c49172477a95d43fa0`
(`1,402,752` bytes), post `cpu_bench.exe` SHA-256
`8d63ccaac443e88fe60e60e3f912ab1ea4544a05561febed216719494fa32c6d`
(`1,403,016` bytes), and native `solid_lerp_run_kernel.o` SHA-256
`e5fc2cdafb95b3c3103d476ae528b8e6ef0da8951118c1988f2d1fd493bcf42e`
(`1,880` bytes). Sun used `moon build --target native --release
tests/cpu_bench`; Skia used `-std=c++20 -O3`. Toolchains were GCC/G++
`13.3.0`, Moon `0.1.20261126 (ccd306a 2026-11-26)`, and moonc
`v1.0.0-rc1+3c0520448 (2026-11-26)`. The pinned Skia package
`/home/chuang/Code/MoUI/moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`
at version `dev-6d73578a36` / commit
`6d73578a36506d10bc044e920cc71037982e481d` had adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`
(`6,385,664` bytes). The reverted candidate diff was 11 files, `3,513`
insertions / `51` deletions, SHA-256
`47cc6b5bf20d80559317fd66d919cf67d932dec60bd131cff9faf769bb3bf86c`.

All nine Sun and nine Skia scene checksums matched PR #88 and repeated
identically across all eight paired reports (72 Sun and 72 Skia timing
observations), with 0 unsupported commands; the two pre-change Sun/Skia
smoke runs also matched and repeated. The checksum table was:

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

**Predeclared paired protocol and clean-pool handling.**
The protocol was recorded before collecting fresh pre timing at
`/tmp/r20-final/protocol-8b03.txt` (SHA-256
`cadb0a4f55cd7055ecc6361dc6bd76366b474f0caa470b8e8a03eb24189b537e`).
It specified four alternating Sun/Skia runs `pre1`-`pre4` at fresh pre head
`8b03a96001072a80a66c267f4c4a07711a10ecb8` and four post runs
`post1`-`post4` at candidate head
`ea546c9344665a54ff1eb15bedc3103e62929220`, with pinned Skia package
`/home/chuang/Code/MoUI/moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`
(adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`).
Every run used `benchmarks/paired/lab/run-paired.mjs` with settings
`512x512`, scale `1`, native `--release`, warmup `1`, samples `7`,
iterations `1`, and rounds `1`, reporting host CPU `Intel Xeon Gold 5218
at 2.30 GHz`, GPU `none`, power mode `balanced`, and kernel
`6.8.0-147-generic`. Each run's JSON report, Markdown pair, runner log,
and before/during/after load snapshots were retained under
`/tmp/r20-final/` (not committed). All eight reports were validated by
`benchmarks/paired/lab/validate-paired.mjs`, then recomputed by
`paired-stats.mjs`. Every report had status `measured`, overall paired
gate `fail`, both Sun and Skia `presentMs: null`, both sides
`correctnessGate: passed`, and `unsupportedCommands: 0`; each scene
therefore retained 4 runs x 7 samples = 28 observations per phase/side.
The predeclaration prose recorded the PR #88 MoM bound as `4.445035`,
while the exact task bound and `paired-stats.mjs` recomputation use
`4.44505` ms (`0.95 x 4.679`); either bound fails because observed clean
post MoM `4.562995` exceeds both.

The predeclared clean-pool rule computed, per scene, the combined median
across all eight run scene medians and excluded a Sun scene-run only when
its scene median exceeded `1.3x` that combined median, applied
symmetrically and before timing was declared; Skia retained all runs.
No pre or post Sun scene-run exceeded the threshold on any scene, so there
were zero exclusions and raw and clean Sun pools are identical. The
combined medians and `1.3x` exclusion thresholds (milliseconds) were:

| scene | combined median | `1.3x` threshold | excluded pre/post | retained pre/post |
| --- | ---: | ---: | --- | --- |
| `rect` | `0.561554` | `0.730020` | none / none | 4/4 and 4/4 |
| `rounded` | `4.717778` | `6.133111` | none / none | 4/4 and 4/4 |
| `gradient` | `6.914943` | `8.989426` | none / none | 4/4 and 4/4 |
| `shadow` | `8.629683` | `11.218588` | none / none | 4/4 and 4/4 |
| `text` | `0.913579` | `1.187653` | none / none | 4/4 and 4/4 |
| `image` | `6.176844` | `8.029898` | none / none | 4/4 and 4/4 |
| `clip` | `1.358989` | `1.766685` | none / none | 4/4 and 4/4 |
| `transform` | `4.201897` | `5.462467` | none / none | 4/4 and 4/4 |
| `layer` | `5.749970` | `7.474961` | none / none | 4/4 and 4/4 |

**Raw and clean pooled MoM / p95 (milliseconds, runs/samples):**

| scene | pre Sun raw=clean MoM / p95 (4/28) | post Sun raw=clean MoM / p95 (4/28) | post/pre MoM | post/pre p95 |
| --- | ---: | ---: | ---: | ---: |
| `rect` | `0.545439 / 0.657312` | `0.567484 / 0.663134` | `1.040418x` | `1.008857x` |
| `rounded` | `4.931651 / 5.313812` | `4.562995 / 4.743964` | `0.925247x` | `0.892761x` |
| `gradient` | `6.961627 / 7.253518` | `6.914943 / 7.098827` | `0.993294x` | `0.978674x` |
| `shadow` | `8.632165 / 9.071436` | `8.629683 / 9.060096` | `0.999712x` | `0.998750x` |
| `text` | `0.880180 / 0.996064` | `0.924508 / 1.165004` | `1.050363x` | `1.169608x` |
| `image` | `6.165933 / 6.662393` | `6.257150 / 6.518962` | `1.014794x` | `0.978472x` |
| `clip` | `1.568207 / 1.725641` | `1.216038 / 1.340525` | `0.775432x` | `0.776827x` |
| `transform` | `4.303076 / 4.618855` | `4.005834 / 7.260379` | `0.930923x` | `1.571900x` |
| `layer` | `5.783581 / 6.118039` | `5.713510 / 6.298423` | `0.987884x` | `1.029484x` |

Skia raw and clean pools are identical because the rule excludes only Sun
scene-runs and every Skia run/sample was retained. Pre and post pooled
Skia MoM / p95, matched post clean Sun/Skia p95 ratio and `1.1x` ceiling,
gate state, and the raw report gate were:

| scene | pre Skia raw=clean MoM / p95 (4/28) | post Skia raw=clean MoM / p95 (4/28) | post Sun/Skia p95 | `1.1x` Sun ceiling ms | ADR gate |
| --- | ---: | ---: | ---: | ---: | --- |
| `rect` | `0.553373 / 0.971541` | `0.551599 / 0.966179` | `0.686347x` | `1.062797` | pass |
| `rounded` | `2.017440 / 2.167000` | `1.974960 / 2.235649` | `2.121963x` | `2.459214` | fail |
| `gradient` | `6.080802 / 6.437843` | `5.784705 / 6.705618` | `1.058639x` | `7.376180` | pass |
| `shadow` | `29.531323 / 30.815286` | `29.015917 / 30.083403` | `0.301166x` | `33.091743` | pass |
| `text` | `1.066717 / 1.123170` | `1.038078 / 1.082515` | `1.076201x` | `1.190767` | pass |
| `image` | `6.315071 / 6.649127` | `6.105222 / 6.322897` | `1.031009x` | `6.955187` | pass |
| `clip` | `1.506670 / 1.662083` | `1.466237 / 1.516029` | `0.884234x` | `1.667632` | pass |
| `transform` | `1.547732 / 1.633200` | `1.530546 / 1.598186` | `4.542887x` | `1.758005` | fail |
| `layer` | `6.640750 / 6.857913` | `6.310262 / 6.591990` | `0.955466x` | `7.251189` | pass |

**Incremental target gates for `rounded` (clean pools, raw=clean):**

| gate | predeclared bound | observed | ratio to bound / ceiling | result |
| --- | ---: | ---: | ---: | --- |
| own-pre MoM | `<= 4.685068` ms (`0.95 x 4.931651`) | `4.562995` ms (`0.925247x` pre) | `0.973944x` | pass |
| own-pre p95 | `<= 5.048121` ms (`0.95 x 5.313812`) | `4.743964` ms (`0.892761x` pre) | `0.939748x` | pass |
| PR #88 MoM | `<= 4.44505` ms | `4.562995` ms | `1.026534x` (+2.653%) | **fail** |
| PR #88 p95 | `<= 6.00305` ms | `4.743964` ms | `0.790259x` | pass |
| matched-Skia ADR | Sun/Skia p95 `<= 1.1x` | `2.121963x` (`4.743964` / `2.235649`) | `1.929057x` over the `1.1x` ratio (`2.459214` ms ceiling) | **fail** |

The `rounded` own-pre incremental improvement passed, and the PR #88 p95
bound passed, but post clean MoM `4.562995` exceeded the PR #88 absolute
ceiling `4.44505` by `2.653%`, and the matched-Skia ADR ratio `2.121963x`
exceeded `1.1x` (`1.929057x` the allowed ratio; Sun p95 `4.743964`
exceeded the `2.459214` ms ceiling). The eight `rounded` run values and
ratios to those ceilings (all raw=clean) were:

| run | Sun MoM ms | Sun p95 ms | MoM / pre pool | p95 / pre pool | MoM / `4.44505` | p95 / `6.00305` | Skia p95 ms | Sun/Skia ADR | Sun ceiling ms | ADR gate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `pre1` | `4.957898` | `5.214641` | `1.005322x` | `0.981337x` | `1.115375x` | `0.868665x` | `1.983340` | `2.629222x` | `2.181674` | fail |
| `pre2` | `5.274855` | `5.314517` | `1.069592x` | `1.000133x` | `1.186681x` | `0.885303x` | `2.148393` | `2.473717x` | `2.363232` | fail |
| `pre3` | `4.786725` | `4.809664` | `0.970613x` | `0.905125x` | `1.076866x` | `0.801203x` | `2.203466` | `2.182772x` | `2.423813` | fail |
| `pre4` | `4.905404` | `5.029954` | `0.994678x` | `0.946581x` | `1.103566x` | `0.837900x` | `2.125333` | `2.366666x` | `2.337866` | fail |
| `post1` | `4.648831` | `4.766759` | `0.942652x` | `0.897051x` | `1.045844x` | `0.794056x` | `2.235649` | `2.132159x` | `2.459214` | fail |
| `post2` | `4.497242` | `4.622061` | `0.911914x` | `0.869820x` | `1.011742x` | `0.769952x` | `2.262851` | `2.042583x` | `2.489136` | fail |
| `post3` | `4.628747` | `4.743964` | `0.938580x` | `0.892761x` | `1.041326x` | `0.790259x` | `2.002820` | `2.368642x` | `2.203102` | fail |
| `post4` | `4.406413` | `4.510383` | `0.893497x` | `0.848804x` | `0.991308x` | `0.751349x` | `2.024443` | `2.227962x` | `2.226887` | fail |

**Non-target PR #88 and own-pre `+5%` MoM guardrails.** All non-target
guardrails compare post clean pooled MoM against both the scene's own fresh
pre clean pool (limit `pre x 1.05`) and its PR #88 baseline (limit
`baseline x 1.05`). Ratios and percent deltas relative to the baseline or
pre pool are shown, followed by pass/fail:

| scene | pre clean MoM ms | post clean MoM ms | own-pre `1.05x` ceiling (ratio, delta; gate) | PR #88 `1.05x` ceiling (ratio, delta; gate) | overall |
| --- | ---: | ---: | --- | --- | --- |
| `rect` | `0.545439` | `0.567484` | `0.572710` (`1.040418x`, +4.042%; pass) | `0.693000` (`0.859824x`, -14.018%; pass) | pass/pass |
| `gradient` | `6.961627` | `6.914943` | `7.309708` (`0.993294x`, -0.671%; pass) | `9.658950` (`0.751706x`, -24.829%; pass) | pass/pass |
| `shadow` | `8.632165` | `8.629683` | `9.063773` (`0.999712x`, -0.029%; pass) | `8.689800` (`1.042736x`, +4.274%; pass) | pass/pass |
| `text` | `0.880180` | `0.924508` | `0.924188` (`1.050363x`, +5.036%; **fail**) | `0.901950` (`1.076261x`, +7.626%; **fail**) | **fail/fail** |
| `image` | `6.165933` | `6.257150` | `6.474230` (`1.014794x`, +1.479%; pass) | `6.468000` (`1.015771x`, +1.577%; pass) | pass/pass |
| `clip` | `1.568207` | `1.216038` | `1.646617` (`0.775432x`, -22.457%; pass) | `1.504650` (`0.848596x`, -15.140%; pass) | pass/pass |
| `transform` | `4.303076` | `4.005834` | `4.518230` (`0.930923x`, -6.908%; pass) | `4.484550` (`0.937915x`, -6.209%; pass) | pass/pass |
| `layer` | `5.783581` | `5.713510` | `6.072760` (`0.987884x`, -1.212%; pass) | `9.044700` (`0.663282x`, -33.672%; pass) | pass/pass |

`text` is the only non-target own-pre/PR #88 MoM guardrail failure:
post clean MoM `0.924508` exceeds its own fresh-pre `+5%` ceiling
`0.924188` (`+5.036%` versus pre) and its PR #88 `+5%` ceiling
`0.901950` (`+7.626%` versus the `0.859` baseline). All other non-target
MoM guardrails stayed within both limits.

**Broader ADR 0084 pooled gate and per-run ratios.** Every one of the
eight raw paired reports had overall ADR gate `fail`, and the post clean
pool fails the ADR `<= 1.1x` Sun/Skia p95 gate for `rounded` (`2.121963x`)
and `transform` (`4.542887x`); all other scenes' pooled ADR ratios pass,
although `text` still fails its non-target MoM guardrail. Pooled post
clean Sun p95, Skia p95, Sun/Skia ratio, `1.1x` Sun ceiling, and gate:

| scene | post clean Sun p95 ms | post clean Skia p95 ms | Sun/Skia p95 | `1.1x` Sun ceiling ms | ADR gate |
| --- | ---: | ---: | ---: | ---: | --- |
| `rect` | `0.663134` | `0.966179` | `0.686347x` | `1.062797` | pass |
| `rounded` | `4.743964` | `2.235649` | `2.121963x` | `2.459214` | **fail** |
| `gradient` | `7.098827` | `6.705618` | `1.058639x` | `7.376180` | pass |
| `shadow` | `9.060096` | `30.083403` | `0.301166x` | `33.091743` | pass |
| `text` | `1.165004` | `1.082515` | `1.076201x` | `1.190767` | pass |
| `image` | `6.518962` | `6.322897` | `1.031009x` | `6.955187` | pass |
| `clip` | `1.340525` | `1.516029` | `0.884234x` | `1.667632` | pass |
| `transform` | `7.260379` | `1.598186` | `4.542887x` | `1.758005` | **fail** |
| `layer` | `6.298423` | `6.591990` | `0.955466x` | `7.251189` | pass |

Per-run ADR gate ratios used each run's own Sun/Skia p95 ratio against
that run's `1.1x` Skia-p95 ceiling. In scene order `rect`, `rounded`,
`gradient`, `shadow`, `text`, `image`, `clip`, `transform`, `layer`, the
ratio/status pairs (`P` pass, `F` fail) were:

| run | report gate | `rect` | `rounded` | `gradient` | `shadow` | `text` | `image` | `clip` | `transform` | `layer` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pre1` | fail | `0.635712x/P` | `2.629222x/F` | `1.201600x/F` | `0.290107x/P` | `0.928445x/P` | `1.044832x/P` | `1.049794x/P` | `3.064228x/F` | `0.794432x/P` |
| `pre2` | fail | `0.738527x/P` | `2.473717x/F` | `1.107444x/F` | `0.302868x/P` | `0.906615x/P` | `0.984005x/P` | `1.007819x/P` | `2.776272x/F` | `0.908201x/P` |
| `pre3` | fail | `0.628395x/P` | `2.182772x/F` | `1.100849x/F` | `0.275438x/P` | `0.905459x/P` | `1.016451x/P` | `0.980342x/P` | `2.804364x/F` | `0.857258x/P` |
| `pre4` | fail | `0.651125x/P` | `2.366666x/F` | `1.164112x/F` | `0.292505x/P` | `0.886833x/P` | `1.111684x/F` | `0.960536x/P` | `2.610191x/F` | `0.849713x/P` |
| `post1` | fail | `0.572847x/P` | `2.132159x/F` | `1.071542x/P` | `0.288394x/P` | `1.016640x/P` | `1.023285x/P` | `0.905392x/P` | `2.740850x/F` | `0.947165x/P` |
| `post2` | fail | `0.702430x/P` | `2.042583x/F` | `1.225103x/F` | `0.309805x/P` | `0.956153x/P` | `1.006384x/P` | `0.812377x/P` | `2.368329x/F` | `0.942094x/P` |
| `post3` | fail | `0.733591x/P` | `2.368642x/F` | `1.058639x/P` | `0.317183x/P` | `1.171937x/F` | `0.927971x/P` | `0.876303x/P` | `2.621967x/F` | `0.965417x/P` |
| `post4` | fail | `0.637083x/P` | `2.227962x/F` | `1.161940x/F` | `0.295304x/P` | `1.076995x/P` | `1.044829x/P` | `0.907973x/P` | `5.069991x/F` | `0.898487x/P` |

The broader ADR gate therefore fails overall; a `rounded` incremental
pass (which did not occur) would not imply full ADR 0084 closure. The
`rounded` target also fails the matched-Skia ADR gate, and the pooled
ADR gate fails `transform` independently.

**Host load and contamination.** Collection occurred
`2026-12-31T09:07:02Z`-`09:08:01Z` for `pre1`-`pre4` and
`09:12:23Z`-`09:13:47Z` for `post1`-`post4` (Asia/Shanghai `17:07`-
`17:13`); before/during/after snapshots and 0.2-second load streams were
retained for every run. This worker ran the eight blocks sequentially and
started no overlapping paired blocks. The host was not quiet. Load average
1/5/15-minute values were:

| run | UTC window | before 1/5/15 | during range 1/5/15 | after 1/5/15 |
| --- | --- | ---: | ---: | ---: |
| `pre1` | `09:07:02`-`09:07:04` | `1.58 / 2.37 / 2.22` | `1.58-1.62 / 2.36-2.37 / 2.21-2.22` | `1.62 / 2.36 / 2.21` |
| `pre2` | `09:07:55`-`09:07:57` | `1.39 / 2.18 / 2.16` | `1.39 / 2.18 / 2.16` | `1.39 / 2.18 / 2.16` |
| `pre3` | `09:07:57`-`09:07:59` | `1.39 / 2.18 / 2.16` | `1.39-1.52 / 2.18-2.19 / 2.16` | `1.52 / 2.19 / 2.16` |
| `pre4` | `09:07:59`-`09:08:01` | `1.52 / 2.19 / 2.16` | `1.52 / 2.19 / 2.16` | `1.52 / 2.19 / 2.16` |
| `post1` | `09:12:23`-`09:12:25` | `3.41 / 2.10 / 2.07` | `3.62 / 2.17 / 2.09` | `3.62 / 2.17 / 2.09` |
| `post2` | `09:13:40`-`09:13:42` | `2.64 / 2.26 / 2.13` | `2.64 / 2.26 / 2.13` | `2.64 / 2.26 / 2.13` |
| `post3` | `09:13:43`-`09:13:45` | `2.64 / 2.26 / 2.13` | `2.64-2.67 / 2.26-2.27 / 2.13-2.14` | `2.67 / 2.27 / 2.14` |
| `post4` | `09:13:45`-`09:13:47` | `2.67 / 2.27 / 2.14` | `2.67 / 2.27 / 2.14` | `2.67 / 2.27 / 2.14` |

Pre contamination included `census.exe` at `99.9%` in `pre1` snapshots (it
was absent in later pre/post snapshots), a persistent defunct
`qemu-system-x86` entry at `39.5%` cumulative CPU, unrelated
`MainThread`/`orcad.js` at `14.8%`, `magpie web` at `6.7%`, `magpie tui`
at `0.9%`, `gh` bursts to `300%` in `pre2` and `75%` in `pre4`, unrelated
`python3` at `10%` in `pre4`, and `codex`/`claude`/`esbuild` around
`0.4-2.5%`; own measurement processes reported `moon` at `466-700%`
multicore, `skia_bench` at `109-130%`, `cpu_bench.exe` at `80.9-115%`,
and paired-driver `node` at `66.6-75%`. Post contamination included the
same persistent defunct `qemu-system-x86` at `39.4-39.5%`,
`MainThread`/`orcad.js` at `14.8%`, `magpie web` at `6.7%`, `magpie tui`
at `0.9%`, and `codex`/`claude`/`esbuild` around `0.5-2.6%`; `census.exe`
was absent. Concurrent unrelated Moonbit work appeared as five
`moonc link-core` processes at `100%` each in `post1` (PIDs `2233225`,
`2233227`, `2233232`, `2233235`, `2233258`, from
`/home/chuang/orca/workspaces/moonbit-native/builtin-test-main-489`) and
one `100%` `moonc link-core` PID `2239739` in `post2`-`post4`; unrelated
`python3` reached `300%` in `post1`; `gh` reached `137%` in `post3` and
`400%` in `post4`; and `node --test` appeared at `0.6-1.1%` in `post1`.
Own measurement processes reported `moon` at `466-1000%` multicore,
`skia_bench` at `109-137%`, `cpu_bench.exe` at `114-133%`, and paired
driver `node` at `66.6-75%`. Coordinator-side context at `01:01Z` was
load approximately `1.25/1.20/1.25` with `census.exe` around `100%`,
`qemu-system-x86` around `40%`, and `MainThread` around `15%`; that is a
coordinator observation, not this worker's measurement. Contamination
was disclosed rather than corrected, no unrelated process was killed,
balanced power mode was requested/observed, and no clean-host or
quiet-host claim is made.

**Historical fresh-main CI context (not this docs-only PR's CI).** The
coordinator reported exact-head main push run `52891076441` (attempt 1,
created `2026-12-31T03:04:44Z`) completed success at `03:29:56Z` for
`9576cd4333177515340f37535c998ef306919ac0`, with all six jobs success and
no rerun: HarmonyOS `163745218474` (`03:10:08`-`03:11:17Z`), macOS
`163745218463` (`03:10:09`-`03:12:50Z`), Linux `163745218720`
(`03:10:08`-`03:14:29Z`), Windows `163745218124`
(`03:10:08`-`03:14:48Z`), iOS `163745218744` (`03:15:09`-`03:21:09Z`),
and Android `163745218490` (`03:10:09`-`03:29:55Z`). Android was green
only via an honest boot-timeout SKIP, not a runtime pass: artifact
`18300771261` contained `device-proof.json` (`1,642` bytes, SHA-256
`78e45757db0e309c0d54c4217d9e2c9dbd48df00611bd7794c49b4458021c9ef`)
with status `skipped`, bootStatus `timeout`, bootDurationSeconds `901`,
accelerationMode `tcg-software`, evidenceBoundary
`android-emulator-software-tcg-not-physical-device-L3`, and null
packageService/activityReport/checksums/readback/text fields; Android
proof artifact `18301270114` had zero `MOUI_ANDROID_PROOF` emission
lines. This context concerns main at `9576cd43`, not this PR. The docs-only
PR based on fresh main `5349933` is left open for fresh CI; no PR CI was
observed at commit time and no rerun or polling loop was performed.

**Acceptance verdict: Round 20 R1 is rejected and rolled back.** All
correctness, build/compiler, portable-check, golden, validator, checksum,
repeat-identity, and unsupported-command gates passed, as did the
`rounded` own-pre incremental MoM/p95 bounds and PR #88 p95 ceiling. The
PR #88 `rounded` MoM ceiling failed (`4.562995 > 4.44505`, `+2.653%`),
the matched-Skia ADR target failed (`2.121963x > 1.1x`), the non-target
`text` guardrail failed on both own-pre (`+5.036%`) and PR #88 (`+7.626%`),
and the broader ADR clean pool failed on `rounded` and `transform`. Under
the outcome rule, any target/non-target/ADR miss requires reverting
production and tests and landing only this docs-only record. Candidate
commit `ea546c9344665a54ff1eb15bedc3103e62929220` (parent
`8b03a96001072a80a66c267f4c4a07711a10ecb8`) was removed from the delivery
branch, which now contains only the docs/cpu_benchmark.md record on fresh
`origin/main` `53499337eca5e5cece31c467545682654bc454b8` (PR #145 release
record; `docs/cpu_benchmark.md` untouched by that diff). Production and
tests match fresh main and the working tree has no production/test edit.
The rejected candidate is preserved only as detached commit evidence and
`/tmp/r20-final/candidate.diff` (SHA-256
`47cc6b5bf20d80559317fd66d919cf67d932dec60bd131cff9faf769bb3bf86c`),
not on the delivery branch or a released artifact. The docs-only PR is
left open for coordinator review under the owner waiver; this worker did
not merge it, so no merge SHA exists.

Explicit boundaries and unknowns: the audit counters are deterministic
source attribution on unchanged code, not a fresh timing profile; native
runtime execution covered this x86_64 Linux host only, not other native
architectures; LLVM was check-only and the portable targets used the
fallback; `wasm-gc`/`js`/`wasm` compiled and ran only pure-MoonBit fallback
paths (676/676 portable graphics tests each), not the native kernel;
Android manual proof builds and device runs were not executed (link
obligations and stub assertions were checked); hardware GPU/Metal,
physical-device/desktop L3, competitor parity, CPU/Skia superiority,
quiet-host evidence, full ADR 0084 gate closure, and measured `presentMs`
are not claimed; host contamination remains disclosed rather than
corrected; balanced power mode was recorded as requested/observed; and
this docs-only PR is presented for fresh CI rather than as an already-green
PR. No production code, test, benchmark scene, forbidden path (MoUI, Sun/
MoUI versions, pins, manifests, registry, tags, releases, production
dependencies, competitor pins, or merged PRs), generated artifact, or
`.pyc` path is included.

## Round 20 T1: exact native scalar generic-path 4x4 scanline coverage planner (experiment-only, rejected, rolled back)

This experiment-only slice was dispatched to item 610 as a correctness-first
paired-timing CPU candidate after the Round 20 audit at
`/tmp/sun-cpu-r20-rounded-transform-attribution.md`. The audit counters are
context only; they do not establish that a native planner closes any p95 gate.
The candidate therefore tested one incremental change against the generic
`Canvas::fill_path` 4x4 scanline route and did not claim a gap-ready production
change, an ADR 0084 full-gate pass, or CPU/Skia superiority.

Fresh `origin/main` at task start was
`53499337eca5e5cece31c467545682654bc454b8` (PR #145 release facts). The audit
tip was `c0439db567dd903663376de8e777f736e5f79c4d`; the diff
`c0439db..53499337` over `moui_sun/graphics`, `tests/cpu_bench`,
`benchmarks/paired`, and `tests/golden` was empty, so the audited CPU, scene,
and graphics source was unchanged. Main advanced only through release,
GPU/backend, accessibility, and documentation changes in that interval; the
audit's deterministic counters remain expectations on unchanged source rather
than fresh profiling. Fresh-base evidence retained under `/tmp/r20t1/base-evidence`
recorded graphics debug/release tests at `713/713`, golden `4/4`, native
`cpu_bench.exe` SHA-256
`8ec6c7ab9ac47907124137e9d1c85d747b00bde972ce9405c3a75b2c3de844d0`, and
repeat-identical base checksums.

The candidate commit was
`f9ec6742d52d282c93622e0123d18ce82a40a2f2`, descending from the fresh base.
It changed only eight `moui_sun/graphics` files (`2,267` insertions, `1`
deletion): `canvas.mbt` (`17` lines), `canvas_shape.mbt` (`120` lines added),
`moon.pkg` target selectors, native C planner
`path_coverage_kernel.c` (`681` lines), MoonBit wrapper
`path_coverage_kernel.mbt` (`173` lines), native wrapper
`path_coverage_kernel_native.mbt` (`52` lines), fallback wrapper
`path_coverage_kernel_fallback.mbt` (`31` lines), and
`path_coverage_kernel_wbtest.mbt` (`1,185` lines). No MoUI, manifest, version,
pin, registry, tag, release, competitor-pin, benchmark-scene, or checksum
baseline file changed.

MoonBit remained responsible for path construction, quadratic/cubic
flattening, edge building, transformed edge order, bounds and clipping, paint
sampling, pixmap blending, dirty marking, and every mutation-visible write.
C consumed only already transformed finite packed edges, validated clipped
integer bounds, and the fill rule, and wrote exact `0..16` coverage bytes into
caller-owned borrowed typed scratch. The Canvas-owned scratch buffers were
capacity-checked and reused across calls; the C kernel performed no hot-path
heap allocation (`nm -u` showed only `__stack_chk_fail` and `memcpy`, with no
`malloc`/`calloc`/`realloc`/`free`). Validation completed before any scratch
write and proved non-null lengths, overflow-safe required capacities, five-way
pointer-range non-overlap, valid clipped bounds, supported even-odd/nonzero
rules, finite edge coordinates, finite sample x/y coordinates, and finite
exact-order crossing expressions for every active edge/sample pair. Any failed
proof returned failure without publishing scratch or pixels; MoonBit then ran
the unchanged `row_fallback` or sorted reference path for every pixel, with no
partial native write visible. The scalar C kernel preserved
`sample_y = y + (sy + 0.5) / 4.0`, the half-open vertical predicate
`(y0 <= py && y1 > py) || (y1 <= py && y0 > py)`, the crossing expression
`x0 + (py-y0)*(x1-x0)/(y1-y0)`, active-edge `y_min` insertion sorting with
stable equal keys, drop/admission at `sample_y < y_max` and
`y_min <= sample_y`, crossing insertion sorting with strict `>` and equal-key
stability, suffix winding order, cursor reset and `<=` advance, and the
interior test `cursor == count || next_x > x + 0.875`. MoonBit iterated pixels
in the unchanged order and ran the unchanged gradient/solid coverage blend
path. `wasm-gc`, `js`, and `wasm` selected the unchanged MoonBit fallback;
`llvm` was check-only and no LLVM runtime execution was claimed.

The bounded native white-box tests checked both fill rules against an
independent unchanged MoonBit brute-force reference, sample boundaries and
sort ties, shared vertices, horizontal and vertical edges, tiny spans,
negative coordinates, clipping, random transforms/paths/flattenings/path
order/scratch shrink and grow, and failed eligibility preserving scratch,
pixels, and dirty regions before fallback. Three Canvas tests covered
failed-proof pixel/scratch/dirty preservation and fallback output, reusable
scratch across shared consumers (arbitrary quadratic/cubic paths, fractional
rect, circle, ellipse, rounded corners, polygon, gradient, solid, and
multiply, including scratch shrink after growth), and an affine transform with
clip and damage followed by repeated full pixels and dirty-region equality.
This was the coordinator-directed bounded minimum; dedicated retained/cached
layer, opacity/filter, and renderer-replay differentials were not added, and
the unchanged renderer and golden suites were run instead.

Focused candidate checks passed: native graphics `722/722` in debug and
`722/722` in release (fresh base `713/713`, plus nine tests), portable fallback
graphics `676/676`, renderer `228/228` in debug and `228/228` in release,
golden `4/4`, `moon check --no-mbti --target llvm` with `0` errors (check-only),
and fallback checks for `wasm-gc`, `js`, and `wasm` with `0` errors each.
`moon fmt` passed. A broad whole-workspace native build attempt was blocked by
the host's missing Objective-C compiler `cc1obj` for unrelated MoUI macOS
stubs; reported native runtime evidence comes from targeted
graphics/renderer/golden/cpu_bench builds and tests, not a whole-workspace
native build.

The candidate C source SHA-256 was
`60f904d1b3af071c528206db9228dcc9c6b951600c1e41c722ba3994a170cfdf`.
Wrapper/source hashes were: `canvas.mbt`
`1cff3c7c598633ac04249c0406500e97c014ceb0cba348c0867dc2372c5a872b`,
`canvas_shape.mbt`
`ba3b22948a020a84438740d69b8275ab93bd5e465447af97068b59c47cc4b28a`,
`moon.pkg`
`ab1bda5e95a2ddcedd5508df319b9d4a54c2e2385277b2e26cdefbb05d181123`,
`path_coverage_kernel.mbt`
`dd517f7734579ce10c76d19d123deef7f67080cdefb0b62cd086e15834ee9295`,
native wrapper
`4eeb4503c861a4af30d4492658b5a53991a441b5031417d9d9a542d816ea1e3f`,
and fallback wrapper
`4d762a9704fd8425e92256a7fecb1fe31ba86e27a5ce17b8383bb01ee84d4ddf`.
The candidate native release `cpu_bench.exe` SHA-256 was
`0b0457a10d09b1d828e640964bfaa9025df1ef47d0d0aa1f3c659a93cd08ca45`;
the native debug white-box test object was
`669a8e70f81537fab1682f82a6244b621dfa207af5dbc8de364db338ba2511ab`
(45,080 bytes), and the native release planner object was
`06a1579075bd812ab20fc65aba52493a45be02b3cfc99d71c9c52e1ae3a17e67`
(6,680 bytes). Base kernel object hashes are retained in
`/tmp/r20t1/base-evidence/kernel-objects.sha256`; all raw build/disassembly
logs are retained under `/tmp/r20t1/objects`.

MoonBit's traced native-stub compiler invocation used GCC 13.3 `cc1` with
`-march=x86-64 -mtune=generic`, release `-O2` (debug `-g -Og`), `-fwrapv`,
`-fno-strict-aliasing`, `-ffp-contract=off`, and the distribution hardening
flags; MoonBit did not add `-fno-fast-math` or `-Werror` itself. Manual strict
C11 compiles passed `-Wall`, `-Wextra`, `-Werror`, `-fwrapv`,
`-fno-strict-aliasing`, `-ffp-contract=off`, and `-fno-fast-math` at `-O2`
and `-O0`; the strict `-O2` object
hash exactly matched the MoonBit release object `06a157...`, and the strict
`-O0` object was `9ef13d7b05104b85484a6c40ce110002f79357f9962e6c7ea2c64c1c167d757c`.
Debug and release disassembly contained no `fma`/`fmsub`, `vfm`, `ymm`/`zmm`,
`vcvt`, or rounding instruction, no unintended wider SIMD or reciprocal
division, and separate scalar `subsd`/`mulsd`/`divsd`/`addsd` operations with
the divisor held as volatile `4.0`. The scalar expression order and true
division were preserved.

All eight paired reports preserved the checksums and repeat identity. Each
report had nine Sun and nine Skia scenes; across the eight reports the 72 Sun
and 72 Skia observations matched the fresh-base/PR #88 expectations and were
repeat-identical (`0` checksum problems, `0` repeat problems). Unsupported
commands were `0`, correctness gates were recorded `passed`, and `presentMs`
stayed null on both sides. Checksum identity is a tripwire, not arbitrary-input
correctness proof; the native differentials, fallback/failure tests, and
unchanged suites supplied the correctness evidence.

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248595228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

Paired timing protocol was predeclared before collection at
`2026-12-31T12:37Z` (`20:37` Asia/Shanghai) in
`/tmp/r20t1/predeclaration-dir/predeclaration.md` and `pool-rule.txt`.
Four fresh pre-change reports were collected at exact base
`53499337eca5e5cece31c467545682654bc454b8` and four post-change reports at
exact candidate head `f9ec6742d52d282c93622e0123d18ce82a40a2f2`. Each report
ran one paired round through `benchmarks/paired/lab/run-paired.mjs` with
`--rounds 1` and the runner's alternating-order protocol; because each report
contains one round, each report records one Sun-then-Skia pair, yielding four
paired Sun/Skia rounds per phase and 28 raw samples per scene per side. The
protocol settings were 512x512 scenes, scale 1, warmup 1, samples 7,
iterations 1, native `--release`, host CPU label
`Intel Xeon Gold 5218 at 2.30 GHz`, host GPU label `none`,
Linux `x86_64` kernel `6.8.0-147-generic`,
and power mode requested/observed as `balanced` (the host exposes no hardware
power-profile sysfs controls, so no stronger assertion is made). The pinned
Skia package was `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`; the pinned adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`
matched all eight runs. Sun used `moon 0.1.20261126` native `--release`. All
eight reports validated through the pinned
`benchmarks/paired/lab/validate-paired.mjs` as `status: measured` and
`gate: fail`; report commits were base-only before and candidate-only after.
Reports, Markdown pairs, runner logs, validator logs, load traces, raw/clean
analysis, predeclaration, object hashes/disassembly, and candidate evidence
remain under `/tmp/r20t1` (not committed).

The predeclared clean-pool rule excluded a Sun scene-run only when that run's
scene median exceeded `1.3x` the combined eight-run batch median for that
scene. Combined batch median / threshold values were:
`rect 0.663674 / 0.862776`, `rounded 4.836016 / 6.286821`,
`gradient 6.721691 / 8.738198`, `shadow 8.275550 / 10.758201`,
`text 0.865154 / 1.124700`, `image 5.965879 / 7.755643`,
`clip 1.477576 / 1.920848`, `transform 4.101981 / 5.332575`, and
`layer 5.559917 / 7.227892`. Exactly one run was excluded: `rect` pre3,
median `0.900213`, batch median `0.663674`, ratio `1.356408x`
(`threshold 0.862776`). No post run was excluded, no other scene exceeded
its threshold,
and matched Skia pools retained all runs. Raw and clean Sun pools therefore
match for every scene except `rect` pre (`4/28` raw, `3/21` clean); no
exclusion was reversed after seeing a favorable result.

**Raw and clean Sun pooled MoM / p95 (milliseconds, runs/samples):**

| Scene | Pre raw | Pre clean | Post raw | Post clean |
| --- | --- | --- | --- | --- |
| `rect` | `0.654353 / 0.919093` (4/28) | `0.564157 / 0.897051` (3/21) | `0.663674 / 0.752110` (4/28) | `0.663674 / 0.752110` (4/28) |
| `rounded` | `5.024458 / 5.241657` (4/28) | `5.024458 / 5.241657` (4/28) | `4.789949 / 5.261478` (4/28) | `4.789949 / 5.261478` (4/28) |
| `gradient` | `6.891576 / 7.382142` (4/28) | `6.891576 / 7.382142` (4/28) | `6.674033 / 7.124213` (4/28) | `6.674033 / 7.124213` (4/28) |
| `shadow` | `8.275540 / 9.141075` (4/28) | `8.275540 / 9.141075` (4/28) | `8.271655 / 9.181573` (4/28) | `8.271655 / 9.181573` (4/28) |
| `text` | `0.860878 / 1.015682` (4/28) | `0.860878 / 1.015682` (4/28) | `0.901579 / 1.085775` (4/28) | `0.901579 / 1.085775` (4/28) |
| `image` | `5.965879 / 6.256923` (4/28) | `5.965879 / 6.256923` (4/28) | `6.009848 / 6.365765` (4/28) | `6.009848 / 6.365765` (4/28) |
| `clip` | `1.504457 / 1.583904` (4/28) | `1.504457 / 1.583904` (4/28) | `1.444377 / 1.507478` (4/28) | `1.444377 / 1.507478` (4/28) |
| `transform` | `4.159007 / 4.370399` (4/28) | `4.159007 / 4.370399` (4/28) | `3.857032 / 4.365151` (4/28) | `3.857032 / 4.365151` (4/28) |
| `layer` | `5.560973 / 6.588969` (4/28) | `5.560973 / 6.588969` (4/28) | `5.480669 / 6.026173` (4/28) | `5.480669 / 6.026173` (4/28) |

Clean post-vs-pre MoM / p95 changes and post clean MoM vs PR #88 were:
`rect +17.64% / -16.16%` (`+0.56%` vs PR #88),
`rounded -4.67% / +0.38%` (`+2.37%`),
`gradient -3.16% / -3.49%` (`-27.45%`),
`shadow -0.05% / +0.44%` (`-0.05%`),
`text +4.73% / +6.90%` (`+4.96%`),
`image +0.74% / +1.74%` (`-2.44%`),
`clip -3.99% / -4.83%` (`+0.79%`),
`transform -7.26% / -0.12%` (`-9.69%`), and
`layer -1.44% / -8.54%` (`-36.37%`).

**Skia pooled MoM / p95 (milliseconds, runs/samples) and matched post
clean Sun/Skia p95 ratios:**

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 | Gate |
| --- | --- | --- | --- | --- |
| `rect` | `0.548179 / 0.931856` (4/28) | `0.567196 / 0.981903` (4/28) | `0.765972x` | pass |
| `rounded` | `2.019875 / 2.063561` (4/28) | `2.041311 / 2.119997` (4/28) | `2.481833x` | fail |
| `gradient` | `6.000364 / 6.215611` (4/28) | `5.967197 / 6.063563` (4/28) | `1.174922x` | fail |
| `shadow` | `29.254031 / 30.111145` (4/28) | `29.047910 / 29.519788` (4/28) | `0.311031x` | pass |
| `text` | `1.075436 / 1.112247` (4/28) | `1.028066 / 1.106032` (4/28) | `0.981685x` | pass |
| `image` | `6.158124 / 6.658309` (4/28) | `5.996068 / 6.257392` (4/28) | `1.017319x` | pass |
| `clip` | `1.489300 / 1.573152` (4/28) | `1.463485 / 1.537022` (4/28) | `0.980778x` | pass |
| `transform` | `1.555404 / 1.627432` (4/28) | `1.505864 / 1.692287` (4/28) | `2.579439x` | fail |
| `layer` | `6.487620 / 6.871118` (4/28) | `6.320289 / 6.551101` (4/28) | `0.919872x` | pass |

The target `transform` clean MoM `3.857032` passed the incremental `0.95x`
own-pre ceiling `3.951056` (`0.927393x` vs `4.159007`), the own-pre `1.05x`
ceiling `4.366957`, and the PR #88-derived `0.95x` ceiling `4.057450`. The
target clean p95 `4.365151` passed the own-pre `1.05x` ceiling `4.588919`
and the PR #88-derived `0.95x` ceiling `4.406100`, but **failed** the
required incremental `0.95x` own-pre ceiling `4.151879`: ratio `0.998799x`
against `4.370399`, a `0.12%` p95 improvement instead of the required `5%`.
The matched-Skia ADR p95 ratio was `4.365151 / 1.692287 = 2.579439x`, which
**failed** the `<= 1.1x` target gate.

Non-target own-pre and PR #88 `+5%` MoM guardrails used clean pools:

| Scene | Post clean MoM | PR #88 `+5%` limit | Own-pre `+5%` limit | Gate |
| --- | ---: | ---: | ---: | --- |
| `rect` | `0.663674` | `0.693000` | `0.592365` | PR #88 pass; own-pre **fail** |
| `rounded` | `4.789949` | `4.912950` | `5.275681` | pass / pass |
| `gradient` | `6.674033` | `9.658950` | `7.236155` | pass / pass |
| `shadow` | `8.271655` | `8.689800` | `8.689316` | pass / pass |
| `text` | `0.901579` | `0.901950` | `0.903922` | pass / pass |
| `image` | `6.009848` | `6.468000` | `6.264173` | pass / pass |
| `clip` | `1.444377` | `1.504650` | `1.579679` | pass / pass |
| `layer` | `5.480669` | `9.044700` | `5.839021` | pass / pass |

`rect` failed the own-pre clean guardrail: `0.663674` exceeded `0.592365`
(`0.564157 * 1.05`) by `17.64%` (`1.176408x`), although it passed the
PR #88 limit `0.693000`. This clean failure depends on the predeclared `rect`
pre3 exclusion; the raw `rect` pool would compare `0.663674` against raw
`0.654353` (`+1.44%`) and pass the own-pre MoM guardrail. The predeclared
clean rule is authoritative and was not reversed after seeing the result, so
the gate fails closed. All other non-target scenes passed both own-pre and
PR #88 `+5%` guardrails.

ADR 0084 full gate failed in every report, and broader ADR pooling failed
`rounded` (`2.481833x`) and `gradient` (`1.174922x`) in addition to
`transform` (`2.579439x`). Per-run overall status was `fail` for all eight
reports; every per-run scene ratio and status follows, in scene order `rect`,
`rounded`, `gradient`, `shadow`, `text`, `image`, `clip`, `transform`,
`layer`.

| Run | Overall | Failing scene ratios | Passing scene ratios |
| --- | --- | --- | --- |
| pre1 | fail | `rounded 2.667857x`, `gradient 1.223718x`, `transform 2.526080x` | `rect 0.702357x`, `shadow 0.307433x`, `text 0.849770x`, `image 0.864316x`, `clip 0.934894x`, `layer 0.908450x` |
| pre2 | fail | `rounded 3.657958x`, `gradient 1.337488x`, `transform 2.810891x` | `rect 0.967671x`, `shadow 0.284223x`, `text 0.957417x`, `image 0.999030x`, `clip 1.043605x`, `layer 0.895642x` |
| pre3 | fail | `rounded 2.464290x`, `gradient 1.169625x`, `transform 2.627299x` | `rect 1.028127x`, `shadow 0.307966x`, `text 0.927301x`, `image 0.979940x`, `clip 0.978929x`, `layer 0.915836x` |
| pre4 | fail | `rounded 2.240615x`, `gradient 1.155315x`, `clip 1.161903x`, `transform 2.820351x` | `rect 0.618607x`, `shadow 0.267470x`, `text 0.985661x`, `image 1.009719x`, `layer 0.899348x` |
| post1 | fail | `rounded 2.840354x`, `gradient 1.194736x`, `text 1.162885x`, `transform 2.523091x` | `rect 0.765203x`, `shadow 0.302985x`, `image 1.015099x`, `clip 1.002641x`, `layer 0.881667x` |
| post2 | fail | `rounded 2.371604x`, `gradient 1.125788x`, `transform 2.516151x` | `rect 0.744668x`, `shadow 0.292774x`, `text 0.970651x`, `image 1.040745x`, `clip 0.973867x`, `layer 0.927569x` |
| post3 | fail | `rounded 2.341038x`, `gradient 1.167806x`, `transform 2.869410x` | `rect 0.869586x`, `shadow 0.310033x`, `text 0.887064x`, `image 1.051210x`, `clip 0.985190x`, `layer 0.858968x` |
| post4 | fail | `rounded 2.452515x`, `transform 2.628837x` | `rect 0.816186x`, `gradient 0.981199x`, `shadow 0.348981x`, `text 0.929898x`, `image 1.087750x`, `clip 0.879935x`, `layer 1.010757x` |

Timing collection occurred in two separated windows: pre runs
`2026-12-31T12:46:02Z` through `12:46:19Z` (`20:46` Asia/Shanghai), and post
runs `2026-12-31T14:57:59Z` through `14:58:08Z` (`22:58` Asia/Shanghai),
with implementation, builds, and tests between the phases. The host was not
quiet (32 vCPUs): pre load snapshots were
`1.75-1.89 / 2.15-2.19 / 2.10-2.12` and post snapshots
`2.27-2.41 / 2.01-2.04 / 1.71-1.72`.
Persistent unrelated load included `census.exe` around `99.9%`, a defunct
`qemu-system-x86` entry around `39.1-39.2%` cumulative, `MainThread` around
`14.7%`, `magpie` around `6.8%`, several `codex` processes around `1-4%`,
`esbuild` around `1.1%`, and other agent/runtime processes. During post1 and
post2, a foreign `macos-metal-timing-probe` test produced `moonc` around
`140%` and `moon`/`zsh` up to `100-300%`; Android proof-runner fake-emulator
scripts appeared at `0.4-0.8%` during post runs, and a `node-MainThread`
Android test appeared at `400%` after the post4 snapshot. Own measurement
processes appeared at expected snapshot values (`cpu_bench.exe` about
`125-175%`, `moon` about `62-77%`, `skia_bench` about `106-108%`). Load was
collected with `/proc/loadavg`, UTC/Asia-Shanghai timestamps, process
snapshots before/early/late/after each run, and a 0.5-second stream. Observed
contamination was disclosed rather than corrected; no unrelated process was
killed, and no quiet-host or corrected-pollution claim is made.

**Acceptance verdict: Round 20 T1 is rejected and rolled back.** Correctness,
checksums, repeat identity, unsupported-command, build/test, transform MoM,
PR #88-derived ceilings, and the eight non-target PR #88 MoM guardrails
passed, but three required gates failed: transform own-pre incremental p95
(`0.998799x > 0.95x`), transform matched-Skia ADR p95 (`2.579439x > 1.1x`),
and non-target `rect` own-pre `+5%` clean MoM (`1.176408x > 1.05x`). Under
the spec's fail-closed rule, the candidate commit was removed from the
delivery branch, production code and tests were completely reverted, and the
branch was reset hard to fresh base
`53499337eca5e5cece31c467545682654bc454b8`; `git status` is clean and only
this docs-only rejection record survives on the branch. The rejected
candidate remains detached at `/tmp/r20t1/candidate-worktree` (commit
`f9ec6742d52d282c93622e0123d18ce82a40a2f2`) and as
`/tmp/r20t1/candidate.diff` (SHA-256
`2d36dd4926874f309f5ee261a5b81a76907460c521cc720bcd8916be072fe344`), not
on the branch and not as a released artifact. Reports, validation logs, load
logs, object evidence, predeclaration, base evidence, and candidate evidence
remain under `/tmp/r20t1`.

The docs-only rejection PR is left open and unmerged for coordinator review;
no merge or merge SHA is created by this worker, and PR CI is not claimed
green here. Item 610 remains `in_progress`; no other item status was promoted,
and no performance promotion was made. Explicit unknowns and boundaries
remain: host contamination and shared-host noise make the timing drift
unattributable between code-layout and noise effects; the `rect` own-pre
guardrail differs between raw and predeclared clean pooling and fails closed
on the clean pool; each single-round report recorded Sun before Skia under the
harness protocol, so no cross-report order-swap claim is made; the bounded
Canvas tests do not supply dedicated retained/cached-layer, opacity/filter,
or renderer-replay differentials; native architectures other than this
x86_64 host were not runtime-executed; LLVM was check-only; `wasm-gc`/`js`/
`wasm` compiled and ran only the unchanged MoonBit fallback, not the native
kernel; the broad native workspace build was blocked by unrelated macOS
`cc1obj` stubs; audit counters were expectations rather than fresh profiling;
no hardware-GPU or competitor comparison was performed; `presentMs` is
unmeasured/null on both sides; and no ADR 0084 full-gate pass, CPU/Skia
superiority, quiet-host, competitor-parity, or measured-`presentMs` claim is
made.

## Round 20 G1/L1: one validated compute-and-stage pass for K1/K2 linear-gradient kernels (experiment-only, rejected, rolled back)

This experiment-only slice was dispatched to item 610 as a correctness-first
paired-timing CPU candidate after the Round 20 audit at
`/tmp/sun-cpu-r20-gradient-layer-attribution.md`. The candidate tested G1 and
L1 as the same architecture change in the accepted native K1/K2
linear-gradient kernels: stage exact channel bytes from one validated
computation pass, then commit them only after every pixel passes. The audit
counters are context only; they do not establish that this candidate closes
any p95 gate. No gap-ready production change, ADR 0084 full-gate pass,
CPU/Skia superiority, parity, or measured-`presentMs` claim is made.

The dispatch base was
`53499337eca5e5cece31c467545682654bc454b8`; fresh `origin/main` advanced to
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` (PR #147, Metal glyph quads)
before candidate commit and timing. The diff `c0439db..acc9bb4` over
`moui_sun/graphics`, `benchmarks`, `tests/cpu_bench`, and `tests/golden` was
empty, and the `53499333..acc9bb4` interval changed only
`moui_sun_renderer/metal/metal_geometry.mbt` and
`metal_text_wbtest.mbt`. The audited CPU graphics, scene, and golden source
was therefore unchanged; fresh pre-change timing was collected at `acc9bb4`
itself. The candidate commit descended from that exact main tip and changed
only six graphics paths.

The attempted candidate commit was
`705b6584ce30e1146d6c4f82d830ea032c9d86aa` (`perf(cpu): stage validated
K1/K2 linear-gradient kernels`). It changed six `moui_sun/graphics` files
(`2,571` insertions, `271` deletions): `canvas.mbt` (`+5/-0`),
`gradient_kernel.c` (`+338/-139`), `gradient_kernel.mbt` (`+113/-5`),
`gradient_kernel_fallback.mbt` (`+6/-0`),
`gradient_kernel_native.mbt` (`+26/-6`), and
`gradient_kernel_wbtest.mbt` (`+2083/-121`). No MoUI, manifest, version, pin,
registry, tag, release, competitor-pin, benchmark-scene, checksum-baseline,
Android script, or native-stub file changed.

MoonBit eligibility remained unchanged: plain linear gradient, `Clamp`
spread, length-based raw, fully opaque endpoints, contiguous
`covered == 255` segment, valid row bounds, and destination alpha `255` for
K1 or `0` for K2. The first alpha byte still selected K1 or K2; both C kernels
then re-proved pointer/width/y/first-pixel/count validity, staging capacity
and byte-range validity, destination-versus-scratch range non-overlap,
finite geometry and color inputs, positive `length_sq`, endpoint raw in
`[0, 1]`, per-pixel raw in `[0, 1]`, and per-pixel destination alpha `255`
or `0`. MoonBit wrappers additionally checked actual `FixedArray` lengths,
buffer bounds, and identical-array destination/staging aliasing. Failures
returned `0` without publishing destination bytes or dirty accounting and
invalidated scratch when that range was provably safe, leaving the unchanged
MoonBit scalar row path to run for every pixel.

The staging buffer was owned and reused by `Canvas` as a
`FixedArray[Byte]`; its capacity requirement was `count * 4` bytes and it
grew only when required, so no per-segment heap allocation entered the
benchmark path. Every call overwrote all four bytes of every active slot
before commit and never read a stale tail; failed attempts invalidated the
scratch and it was never treated as destination state. The C kernels retained
both existing entry symbols and added a staging pointer and byte length to
their existing signatures, with no new native entry symbol or linked C file.
The Android native stubs remained unchanged and their Node assertions passed.
`wasm-gc`, `js`, and `wasm` routed to unchanged fallbacks; `llvm` was
check-only.

Both lanes of the existing SSE2 pair shape and the scalar tail traversed
pixels in strictly ascending order. Lane 0 held the lower `px`. Each pixel
evaluated `((px + 0.5 - x0) * dx + y_term) / length_sq` exactly once using
separate subtraction, multiplication, addition, and true division before
`start + delta * raw + 0.5`, truncation, and `[0, 255]` clamp; lane mapping
and channel pack order preserved R/G/B and alpha behavior. K1 staged RGB in
its 4-byte slots and committed only RGB, never destination alpha; K2 staged
RGBA with alpha `255` and committed all four bytes. Commit occurred only
after every pixel passed, in ascending order, so no failed segment published
staged bytes and no later staged pixel committed before an earlier failure
was known. Dirty bounds were marked only by the unchanged caller after a
successful whole-segment return.

The candidate C source SHA-256 was
`d91409b341eb35963f0bb64d32ac9f45a50d8a1fe2dd150aa2276b0568f5caad`.
Wrapper/source hashes were: `canvas.mbt`
`0f7eed5d5236b5f7234d17767481431ec33b3dfa879cce7f197c19f002849c26`,
`gradient_kernel.mbt`
`60a69fef1b081b62a3fc28cd6010fb0caa3856518f530a14bc1007de011bee0b`,
`gradient_kernel_native.mbt`
`deaadeae369665e2557c08685a96c5594e30e9e8565336464abdc09bd620e5c7`,
fallback wrapper
`673b8144252d3c01bc3c2d6c9ec7d783eaf6e0b7b37624614108e24cc7b09ce8`,
and test file
`deae4d889d498f5c5186aa9a83fa1e23b219d498ed8e997606f9a112fac3bbab`.
Manual strict C compiles passed
`-std=gnu11 -fwrapv -fno-strict-aliasing -ffp-contract=off -fno-fast-math
-Wall -Wextra -Werror` at debug `-Og` and release `-O2`. Strict debug/release
objects were
`bd28f6a7e8337a32ce42cd3d08cb0ec835c845fc8c68e5c055738e5c1747bdcc`
and
`2216adf89599bcc72125c15633b21907ae3fd5e17cb48f2dcb8ed7869ee056ae`;
strict disassembly SHA-256 values were
`7710a2c57a2bf7f079288558d961a26b31ed4cb04d00865301f656647ce0168b`
(debug) and
`f5825532a342436f89f41d8abc23dba359f15d0a2f201f1a483d0e55c308e27f`
(release). Both had no FMA, no `ymm`/`zmm` wider SIMD, no nearest-even
conversion, no reciprocal division, and separate multiply/add/sub/div with
truncating conversion. Candidate `_build` artifacts disappeared when the
delivery worktree was reset, so no candidate executable hash is claimed;
source diff, strict objects, and disassembly remain retained.

The bounded native white-box tests expanded the gradient kernel test file to
39 focused tests. Candidate native graphics passed `727/727` in debug and
`727/727` in release (`logs/focus-committed-debug.log` and
`logs/focus-committed-release.log`; fresh-base count `713/713`), renderer
passed `228/228` in both debug and release, golden passed `4/4`, and native,
LLVM, `wasm-gc`, `js`, and `wasm` checks reported `0` errors. Android stub
Node tests passed `5/5`; release closure passed `16/16` and readiness passed
`46/46`; `moon fmt --check` and `git diff --check` passed. The tests compared
full destination bytes and dirty snapshots against an independent unchanged
MoonBit scalar reference across every count `0..17`, opaque counts
`162..474`, transparent counts `198..260`, odd/even tails and wider `600`/
`777` segments; raw boundaries around signed zero, zero, `0.5`, `1`,
`1 +/- ulp`, `1 + 1e-9`, `2`, NaN, and infinities; negative/zero `dx`,
zero/negative length, nonfinite geometry/color; endpoint-only success,
endpoint failure, interior failure after endpoint proofs, mixed destination
alpha at first/middle/last, alpha `0/1/128/254/255`, and untouched full
pixel-plus-dirty snapshots on every rejection. `.5` and negative-half
truncation, channel extremes, opaque/transparent endpoints, staged-byte
ordering, scratch reuse, stale tails, failed-attempt invalidation, invalid
staging lengths, short buffers, destination/scratch aliasing and overlap
rejection were covered. K1 randomized differential fuzz ran 2,500 cases;
K2 ran 3,000 cases; K2 coverage-call row fuzzing added 240 mixed-spread cases.
Straight-span and sampled-coverage callers were checked for multiple
spans/runs/gaps, partial coverage, rejected-run fallback, and dirty-bounds
equivalence. Dedicated retained/cached-layer, opacity/filter offscreen, and
renderer-replay differential tests were not added; the unchanged graphics,
renderer, and golden suites supplied those shared-consumer smoke checks. All
base-scene CPU smoke JSONs retained under `/tmp/r20gl1l1/checks` carry base
commit `acc9bb4` and are sanity evidence only, not candidate gate evidence.

All eight paired reports preserved the checksums and repeat identity. Across
the eight reports, 72 Sun and 72 Skia scene observations (eight reports times
nine scenes) matched PR #88 expectations and repeated byte-identically:
`0` checksum problems, `0` repeat problems, `0` unsupported commands, and
correctness gates `passed` on every side/scene; `presentMs` remained
`null`/unmeasured on both sides. Checksum identity is a tripwire, not
arbitrary-input proof; the native differential/fuzz, row, fallback, and
correctness suites supplied that proof. The retained predeclaration's phrase
`all 18 Sun and 18 Skia` is a clerical count error; the executed check and
analysis covered all 72 observations per side.

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

The paired timing protocol was predeclared before collection at
`2026-12-31T20:03:49Z` (`2027-01-01T04:03:49+08:00` Asia/Shanghai) in
`/tmp/r20gl1l1/paired/predeclaration.md` (SHA-256
`a233bd26a5f7e48181fbcf7b69087b743d0a7a9d7a25b2df0603adca40a9fff1`).
Four fresh pre-change reports were collected at exact base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` and four post-change reports at
exact candidate head
`705b6584ce30e1146d6c4f82d830ea032c9d86aa`. Each report ran one paired round
through `benchmarks/paired/lab/run-paired.mjs` with `--rounds 1`, warmup `1`,
7 samples, `1` iteration, 512x512 scenes at scale 1, native `--release`,
28 raw Sun samples and 28 raw Skia samples per scene per side, and
host CPU label `Intel Xeon Gold 5218 at 2.30 GHz`, GPU label `none`, Linux
`x86_64` kernel `6.8.0-147-generic`, and balanced power-mode label (the host
lacks hardware power-profile sysfs control, so no stronger assertion is
made). Pinned Skia was `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`, with adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`.
Sun used `moon 0.1.20261126` native `--release`. The pinned validator
`benchmarks/paired/lab/validate-paired.mjs` SHA-256 was
`cc13d772ca414e878cfbe9ef83697661c2b7e90b5394d8bb187426c953a44608`
and the pinned schema SHA-256 was
`ea91c9a15c473884c5dbd6a263eb7cce9c5c5e720214466dcb28ffa6ca1578cb`.

Actual measured side order alternated to honor the task requirement:
`pre1`/`post1` and `pre3`/`post3` ran Sun then Skia; `pre2`/`post2` and
`pre4`/`post4` ran Skia then Sun. Because the pinned runner starts Sun-first
with `--rounds 1`, a timing-only environment-gated parity toggle
(`PAIRED_ORDER=skia-first`) was applied to the runner in both measurement
worktrees, retained verbatim at `/tmp/r20gl1l1/paired/order-toggle.patch`
(SHA-256
`3621664bbc78a40c57dbe3e6c6c7b8b4d869b8b84b883af67d9342af9470072f`), and
reverted before delivery. The toggle selected only which measured side ran
first; protocol fields, metrics, validator, and Skia adapter were unchanged.
No claim is made that this toggle isolates host-order effects.

All eight reports passed the pinned ordinary validator as
`status: measured`, `gate: fail`. The validator usage text documents
`--strict-json-schema`, but its implementation reads only the first argument
and ignores that flag; this was observed and disclosed rather than hidden.
Independent Draft 2020-12 JSON Schema validation using Python `jsonschema
4.10.3` against `paired-schema.json` passed all eight reports. Sun identity
commits were base-only before and candidate-only after; Skia identity commit
and adapter SHA matched; metadata and alternate orders were valid; `presentMs`
was `null` on both sides. The pinned ordinary validator logs, the strict
schema logs, and the strict-flag observation log remain under
`/tmp/r20gl1l1/validate`.

The predeclared clean-pool rule excluded a Sun scene-run only when its scene
median exceeded `1.3x` the combined eight-run batch median for that scene.
Combined batch median / threshold values were:
`rect 0.622938 / 0.809819`, `rounded 4.873496 / 6.335545`,
`gradient 7.174772 / 9.327203`, `shadow 8.260908 / 10.739180`,
`text 0.854775 / 1.111207`, `image 6.045242 / 7.858815`,
`clip 1.485098 / 1.930627`, `transform 4.286092 / 5.571920`, and
`layer 5.851128 / 7.606466`. No run exceeded its threshold, so exclusions
were empty and raw and clean pools match for every scene (`4/28` each side);
matched Skia pools retained all runs. No exclusion was reversed after seeing
a favorable result.

**Raw and clean Sun pooled MoM / p95 (milliseconds, 4 runs / 28 samples each):**

| Scene | Pre raw = clean | Post raw = clean | Post/pre MoM, p95 ratios |
| --- | --- | --- | --- |
| `rect` | `0.563102 / 0.654742` | `0.659780 / 0.733100` | `1.171687x`, `1.119678x` |
| `rounded` | `5.047319 / 5.577729` | `4.807177 / 5.001236` | `0.952422x`, `0.896644x` |
| `gradient` | `6.892200 / 7.223224` | `7.492303 / 7.696251` | `1.087070x`, `1.065487x` |
| `shadow` | `8.365042 / 9.258018` | `8.154625 / 8.334655` | `0.974846x`, `0.900263x` |
| `text` | `0.880981 / 1.022095` | `0.850254 / 1.018459` | `0.965122x`, `0.996443x` |
| `image` | `6.137351 / 6.693370` | `5.932911 / 6.177184` | `0.966689x`, `0.922881x` |
| `clip` | `1.572768 / 1.777520` | `1.404859 / 1.506149` | `0.893240x`, `0.847332x` |
| `transform` | `4.345785 / 4.874564` | `4.207247 / 4.440237` | `0.968121x`, `0.910899x` |
| `layer` | `5.762706 / 6.357692` | `5.891071 / 6.194227` | `1.022275x`, `0.974289x` |

**Skia pooled MoM / p95 (milliseconds, 4 runs / 28 samples each) and matched post clean Sun/Skia p95 ratios:**

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 | Gate |
| --- | --- | --- | --- | --- |
| `rect` | `0.547366 / 0.912329` | `0.560043 / 0.978939` | `0.748872x` | pass |
| `rounded` | `2.035668 / 2.158761` | `2.069923 / 2.184780` | `2.289126x` | fail |
| `gradient` | `5.902436 / 6.662704` | `6.137212 / 6.320855` | `1.217597x` | fail |
| `shadow` | `29.061270 / 30.769202` | `29.583955 / 30.272561` | `0.275320x` | pass |
| `text` | `1.058967 / 1.085500` | `1.056919 / 1.129304` | `0.901847x` | pass |
| `image` | `6.104654 / 6.519365` | `6.239471 / 6.351533` | `0.972550x` | pass |
| `clip` | `1.456795 / 1.719616` | `1.494251 / 1.560334` | `0.965273x` | pass |
| `transform` | `1.510793 / 1.677039` | `1.559052 / 1.628034` | `2.727361x` | fail |
| `layer` | `6.265360 / 6.581661` | `6.511041 / 6.780311` | `0.913561x` | pass |

Target `gradient` failed every own-pre improvement and matched-Skia gate
despite passing both PR #88-derived ceilings. Its clean MoM `7.492303`
was `1.087070x` (`+8.71%`) against own-pre `6.892200`, exceeding the required
incremental `<= 0.95x` ceiling `6.547590` and the own-pre absolute `<= 1.05x`
ceiling `7.236809`; its clean p95 `7.696251` was `1.065487x` (`+6.55%`)
against own-pre `7.223224`, exceeding the incremental `<= 0.95x` ceiling
`6.862063` and absolute `<= 1.05x` ceiling `7.584385`. The PR #88 ceilings
`8.739050` (MoM) and `9.008850` (p95) passed. Its matched-Skia post p95
`7.696251 / 6.320855 = 1.217597x` failed the `<= 1.1x` ADR target gate.

Target `layer` passed its PR #88-derived ceilings, both own-pre absolute
ceilings, and the matched-Skia gate, but failed both required incremental
5% improvements. Its clean MoM `5.891071` was `1.022275x` (`+2.23%`)
against own-pre `5.762706`, not `<= 0.95x` (`5.474570`), and its clean p95
`6.194227` was `0.974289x` (`-2.57%`) against own-pre `6.357692`, not
`<= 0.95x` (`6.039807`). The absolute `<= 1.05x` ceilings
`6.050841` (MoM) and `6.675577` (p95), PR #88 ceilings `8.183300` and
`9.070600`, and matched-Skia ratio
`6.194227 / 6.780311 = 0.913561x` all passed.

Non-target own-pre and PR #88 `+5%` MoM guardrails used clean pools:

| Scene | Post clean MoM | PR #88 `+5%` limit | Own-pre `+5%` limit | Gate |
| --- | ---: | ---: | ---: | --- |
| `rect` | `0.659780` | `0.693000` | `0.591257` | PR #88 pass; own-pre **fail** |
| `rounded` | `4.807177` | `4.912950` | `5.299684` | pass / pass |
| `shadow` | `8.154625` | `8.689800` | `8.783294` | pass / pass |
| `text` | `0.850254` | `0.901950` | `0.925030` | pass / pass |
| `image` | `5.932911` | `6.468000` | `6.444218` | pass / pass |
| `clip` | `1.404859` | `1.504650` | `1.651406` | pass / pass |
| `transform` | `4.207247` | `4.484550` | `4.563074` | pass / pass |

`rect` failed the own-pre clean guardrail: `0.659780` exceeded `0.591257`
(`0.563102 * 1.05`) by `17.17%` (`1.171687x`), although it passed the
PR #88 limit `0.693000`. All other six non-target scenes passed both
own-pre and PR #88 `+5%` MoM guardrails. ADR 0084 full gate still failed in
every report because the broader matched-Skia pool failed `rounded`
(`2.289126x`) and `transform` (`2.727361x`) in addition to target
`gradient` (`1.217597x`); these failures were recorded and never converted
into an ADR 0084 full-gate pass.

Per-run matched-Skia target p95 ratios and gate statuses were:
pre1 gradient `1.086011x/pass`, layer `0.961870x/pass`; pre2 gradient
`1.165196x/fail`, layer `0.893647x/pass`; pre3 gradient `1.187130x/fail`,
layer `0.822168x/pass`; pre4 gradient `1.183784x/fail`, layer
`1.064480x/pass`; post1 gradient `1.235333x/fail`, layer
`0.911997x/pass`; post2 gradient `1.172218x/fail`, layer
`0.921391x/pass`; post3 gradient `1.217597x/fail`, layer
`0.919202x/pass`; post4 gradient `1.261354x/fail`, layer `0.945338x/pass`.
All eight reports had overall ADR gate status `fail`. Every per-run scene
ratio/status follows, in scene order `rect`, `rounded`, `gradient`, `shadow`,
`text`, `image`, `clip`, `transform`, `layer`.

| Run | Failing scene ratios (`> 1.1x`) | Passing scene ratios (`<= 1.1x`) |
| --- | --- | --- |
| pre1 | `rounded 2.432059x`, `image 1.105613x`, `clip 1.282397x`, `transform 3.191317x` | `rect 0.757854x`, `gradient 1.086011x`, `shadow 0.295157x`, `text 1.021204x`, `layer 0.961870x` |
| pre2 | `rounded 2.484065x`, `gradient 1.165196x`, `transform 3.130498x` | `rect 0.720033x`, `shadow 0.288948x`, `text 0.902059x`, `image 0.906876x`, `clip 1.050917x`, `layer 0.893647x` |
| pre3 | `rounded 2.074494x`, `gradient 1.187130x`, `transform 2.509079x` | `rect 0.622764x`, `shadow 0.300698x`, `text 0.921061x`, `image 0.969666x`, `clip 0.925797x`, `layer 0.822168x` |
| pre4 | `rounded 2.690597x`, `gradient 1.183784x`, `transform 2.674175x` | `rect 0.708496x`, `shadow 0.329203x`, `text 0.941589x`, `image 0.976522x`, `clip 0.999031x`, `layer 1.064480x` |
| post1 | `rounded 2.302667x`, `gradient 1.235333x`, `transform 2.717818x` | `rect 0.754619x`, `shadow 0.276802x`, `text 0.900331x`, `image 1.028045x`, `clip 0.900597x`, `layer 0.911997x` |
| post2 | `rounded 2.526700x`, `gradient 1.172218x`, `transform 2.765432x` | `rect 0.680195x`, `shadow 0.270132x`, `text 1.002823x`, `image 0.969259x`, `clip 1.008684x`, `layer 0.921391x` |
| post3 | `rounded 2.271435x`, `gradient 1.217597x`, `transform 2.658163x` | `rect 0.742248x`, `shadow 0.281942x`, `text 0.897432x`, `image 0.951696x`, `clip 0.927758x`, `layer 0.919202x` |
| post4 | `rounded 2.414306x`, `gradient 1.261354x`, `transform 2.607494x` | `rect 0.755990x`, `shadow 0.277490x`, `text 0.872655x`, `image 0.943706x`, `clip 0.908099x`, `layer 0.945338x` |

The collection window was `2026-12-31T20:05:03Z` through
`2026-12-31T20:08:56Z` (`2027-01-01T04:05:03-04:08:56+08:00`
Asia/Shanghai): pre1 ran `20:05:03-20:05:39Z`, pre2-pre4 ran
`20:08:19-20:08:47Z`, and post1-post4 ran `20:08:47-20:08:56Z`. The host
was not quiet (32 online CPUs); four-point `/proc/loadavg` snapshots were
recorded before, early during, late during, and after every run, plus a
0.5-second stream into retained load logs. Snapshot ranges were pre runs
`1.47-1.91` before/early/late and `1.47-2.37` including after, and post runs
`1.59-1.62` before/early/late and `1.59-1.65` including after. Persistent
unrelated load included `census.exe` around `99.9%` of one core, a defunct
`qemu-system-x86` entry around `38.7%` cumulative CPU, Orca `MainThread`
around `14.6%`, `magpie` around `6.8%`, and several Codex processes around
`2-4%`. Foreign contamination observed during pre1 included early `moonc`
around `150%`, late `cc1` Vulkan work around `103%`, and `gh` download
activity around `12-13%` after the snapshot. Own measurement processes
appeared as expected (`moon`/`cpu_bench.exe` and `skia_bench`), and own and
foreign CPU use was recorded rather than corrected. No unrelated process was
killed, and no quiet-host or corrected-pollution claim is made.

**Acceptance verdict: Round 20 G1/L1 is rejected and rolled back.** Correctness,
full pixel/dirty differentials, repeat checks, zero unsupported commands,
checksum identity, PR #88-derived target ceilings, layer own-pre absolute
ceilings, layer matched-Skia ratio, and six non-target own-pre/PR #88
guardrails passed. Required gates failed: target `gradient` own-pre
incremental MoM/p95, gradient own-pre absolute MoM/p95, gradient matched-Skia
ADR p95, target `layer` own-pre incremental MoM/p95, non-target `rect`
own-pre clean MoM, and the broader ADR pool on `rounded`/`transform`. Under
the fail-closed rule, the candidate commit was removed from the delivery
branch, production code and tests were completely reverted, and branch
`wzzc-dev/cpu-r20-g1l1-single-pass-staging-acc9bb` was reset hard to fresh
base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`. `git diff` now contains
only this docs-only rejection record; no production or test file remains
modified. The rejected candidate remains detached at
`/tmp/r20gl1l1/candidate-evidence` (commit
`705b6584ce30e1146d6c4f82d830ea032c9d86aa`) and as
`/tmp/r20gl1l1/candidate.diff` (SHA-256
`7c59ca6dc8b11c2e73383ad46ff77bede57a8eba654d22c6c46325e52a3d7f5a`),
not on the branch and not as a released artifact. The timing-only order
toggle was removed from both measurement worktrees; `/tmp/r20gl1l1/pre-worktree`
is clean at detached `acc9bb4`.

Retained paired reports and Markdown pairs are under `/tmp/r20gl1l1/pre`
and `/tmp/r20gl1l1/post`; runner logs, load logs, validator/ordinary/strict
schema logs, raw/clean analysis, predeclaration, order-toggle patch,
candidate diff/evidence, strict objects/disassembly, and focused test/build
logs remain under `/tmp/r20gl1l1` (`load`, `validate`, `paired`, `logs`,
`objects-final`, `disasm-final`, `checks`). Analysis JSON/log are
`/tmp/r20gl1l1/validate/analysis.json` and
`/tmp/r20gl1l1/validate/analysis.log`. None of these artifacts is committed.
The docs-only rejection PR is left open and unmerged for coordinator review;
no merge or merge SHA is created by this worker, and PR CI state is not
claimed green here. Item 610 remains `in_progress`; no other item status was
promoted, and no performance promotion was made.

Explicit unknowns and boundaries remain: host contamination and shared-host
noise make the timing drift unattributable between code-layout and noise
effects; the alternating order required a disclosed timing-only runner
toggle; the pinned CLI did not implement its documented strict-schema flag,
so schema validation used the pinned schema independently; dedicated
retained/cached-layer, opacity/filter offscreen, and renderer-replay
differential tests were not added; native architectures other than this
x86_64 host were not runtime-executed; LLVM was check-only; `wasm-gc`/`js`/
`wasm` only checked the unchanged MoonBit fallback; Android manual proof
builds/device runs were not executed (only unchanged stubs and Node tests
were checked); audit counters were expectations rather than fresh profiling;
no hardware-GPU or competitor comparison was performed; `presentMs` is
unmeasured/null on both sides; and no ADR 0084 full-gate pass, CPU/Skia
superiority, quiet-host, competitor-parity, or measured-`presentMs` claim is
made.

## CPU rect/clip Candidate 1 Phase 2: per-Canvas `SunSolidLerp` cache (experiment-only, rejected, rolled back)

This experiment-only slice was dispatched to item 610 as the sole paired-timing
owner for rect/clip Candidate 1 after the Round 20 G1/L1 worker settled. Source
audit: `/tmp/sun-cpu-rect-clip-attribution.md`. The candidate was the single
byte-exact Candidate 1: cache the per-Canvas 768-entry `SunSolidLerp` table
used by translucent `fill_span_shape`, keyed by the exact `(r, g, b, a)` paint
bytes and rebuilt only on a key/length mismatch. Candidate 2 (translucent rect
`opaque_table` reuse) was out of scope; `rect` is not a target. The only target
scene was `clip`; the other eight scenes (`rect`, `rounded`, `gradient`,
`shadow`, `text`, `image`, `transform`, `layer`) were non-target guardrails.
No per-scene shortcut, approximation, fast-math, global table, benchmark
checksum special case, or predicate weakening was applied. Fail-closed
predicates, per-Canvas ownership, alpha-byte key distinction, and the separate
`fill_path` `with_alpha` key space were preserved.

Fresh `origin/main` fetched at timing was
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` (PR #147 Metal glyph quads), and
remained unchanged through the pre-fetch check; no CPU scene delta was found
and no rebase was needed. The candidate commit was
`75c3769e9adfbebf73a4a7fde53b62602bb07838` (`perf(graphics): cache per-Canvas
SunSolidLerp table in fill_span_shape`), descending from `acc9bb4`. Its
verified diff changed exactly three files: `moui_sun/graphics/canvas.mbt`
(+25), `moui_sun/graphics/canvas_shape_coverage.mbt` (+38/-1), and
`moui_sun/graphics/canvas_shape_solid_lerp_cache_wbtest.mbt` (+181), total
243 insertions and 1 deletion; exported diff SHA-256
`9e5c4492522006d56229c1a8dcc17df6297ae43a82856ad30d292d18b86edc15`.
Detached measurement worktrees were created in the unique directory
`/tmp/solidlerp-phase2/`: `prewt` at exact base `acc9bb4` and `postwt` at exact
candidate `75c3769`, without reusing another worker's active worktree.

Correctness evidence was recorded before timing at
`/tmp/solidlerp-phase2/checks/correctness-evidence.md` (SHA-256
`ec7eb83f698d771c14bb960ad88e55f7c22af46abb03c233ccec8844e08cf20c`,
recorded `2026-12-31T21:01:53Z`). All correctness gates passed on the
candidate before any paired timing: native graphics debug and release
`719/719` each; the six dedicated cache whitebox tests `6/6`; portable target
checks native/wasm-gc/js/wasm/llvm `0` errors each (existing warnings
`194/60/60/60/60`; plain `moon check` `0` errors); renderer suite `228/228`;
golden suite `4/4`; Sun CPU smoke (debug and release, twice each) and Skia
adapter smoke (twice) retained valid reports with zero unsupported commands
and repeat-identical checksums; Node tests `85/85` (paired-lab stats/runner/
validator, Android native-stub assertions, closure/readiness); release
closure PASS; release readiness PASS; `moon fmt --check` PASS (567 tasks);
and `git diff --check acc9bb4..75c3769` PASS (empty). The candidate preserved
per-Canvas ownership, exact alpha-byte keys (`191`/`192`), reuse/rebuild/return
behavior, the one-table repeated-shape case, `fill_path` key-space separation,
and non-opaque-destination fail-closed behavior.

All nine scene checksums were byte-identical to PR #88 on both sides in all
eight paired reports and repeated identically across reports:

| Scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

Paired timing was predeclared before any report was collected at
`2026-12-31T21:10:18Z` in
`/tmp/solidlerp-phase2/paired/predeclaration.md` (SHA-256
`98dc0d71fce78ab1340f55500a0710b5ae9cc562beaeb482664c5cef72d05bd8`). Four
fresh pre reports ran at exact base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` and four fresh post reports at
exact candidate `75c3769e9adfbebf73a4a7fde53b62602bb07838`, with protocol
warmup 1, samples 7, iterations 1, `--rounds 1`, 512x512 scenes at scale 1,
native `--release`, four paired rounds per phase and 28 raw samples per scene
per side. Sun/Skia order alternated (Sun-first for reports 1/3, Skia-first for
2/4) via the established temporary `PAIRED_ORDER=skia-first` parity toggle;
the retained patch is
`/tmp/solidlerp-phase2/paired/order-toggle.patch` (SHA-256
`3621664bbc78a40c57dbe3e6c6c7b8b4d869b8b84b883af67d9342af9470072f`) and was
applied to the harness in both measurement worktrees only. Patched harness
SHA-256 was `dc84befa5d2f9c193c26003d0cd0a78e7df5521927e567abd2ddc522b01c10ee`
in both worktrees; the toggle was reverted before delivery, leaving harness
SHA-256 `760e17e0c037aee3a1577371a5dfb50e640502ec88367ca0e762e62f07d0cd43`
and clean status in both worktrees. Reports retained `interleaving:
alternating` metadata, and each load log recorded the observed order matching
the predeclared sequence.

The Skia package label was `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`; adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e` matched
all eight runs and was verified in both measurement worktrees. Host labels
were verified fresh rather than copied: Linux x86_64, Ubuntu 24.04.3 LTS,
kernel `6.8.0-147-generic`, CPU model `Intel(R) Xeon(R) Gold 5218 CPU @
2.30GHz` (32 online CPUs, 2 sockets x 16 cores x 1 thread), supplied runner
labels `Intel Xeon Gold 5218 at 2.30 GHz`, GPU `none`, and power mode
`balanced`. Power-mode disclosure: `/sys/firmware/acpi/platform_profile` is
absent and `pm_profile` reads `0`; `balanced` is a requested protocol label,
not verified hardware power telemetry. `presentMs` was `null` and unmeasured
on both Sun and Skia in every report; no measured-`presentMs` claim is made.

All eight reports validated through the pinned lab validator
`benchmarks/paired/lab/validate-paired.mjs` as `status: measured` and
`gate: fail`, with logs retained under `/tmp/solidlerp-phase2/validate/`.
The pinned validator's documented `--strict-json-schema` flag is not
implemented, so only ordinary pinned-validator validation was run and no
strict-schema pass is claimed. The predeclared analyzer
`/tmp/solidlerp-phase2/analyze.mjs` (SHA-256
`2a1f27853190340b869211c1eb4df57ce0b1ec0a20b63ef730e532c42cad5e8d`) reported
zero validation, checksum, repeat, metadata, observed-order, `presentMs`,
unsupported-command, correctness, or missing-evidence problems before
evaluating performance gates: all 72 Sun and 72 Skia scene observations
matched the PR #88 baselines and repeated byte-identically, every side had
zero unsupported commands and `correctnessGate: passed`, every report had
seven samples per scene, and all identities/hashes/order markers matched.

The predeclared clean-pool rule fixed before outcomes excluded a Sun
scene-run only when that run's scene median exceeded `1.3x` the combined
eight-run batch median for that scene (median of the four pre and four post
per-run Sun scene medians). Raw pools used all four runs per phase; clean
pools retained runs per scene, using the median of retained run medians for
MoM and nearest-rank pooled p95 over retained raw samples; matched Skia pools
retained all runs. Combined batch median / exclusion threshold values were:
`rect 0.549345 / 0.714148`, `rounded 4.900244 / 6.370318`, `gradient
6.934738 / 9.015159`, `shadow 8.315797 / 10.810535`, `text 0.869022 /
1.129728`, `image 6.028986 / 7.837682`, `clip 1.461602 / 1.900083`,
`transform 4.170738 / 5.421959`, and `layer 5.747613 / 7.471898`.

One exclusion was made by the predeclared rule: `shadow` pre3 had scene
median `14.239779` ms, exceeding the batch median `8.315797` ms by
`1.712377x` above the `10.810535` ms threshold. No other Sun scene-run
exceeded its threshold, and no exclusion was chosen after seeing a favorable
result. Accordingly, raw and clean pools are identical (`4/28` each) for every
scene except `shadow` pre, whose raw pool is `4/28` (median `8.315797`,
p95 `14.470616`) and clean pool is `3/21` (median `8.276423`, p95 `8.459037`).

Raw and clean Sun pools (MoM / pooled p95 in ms; all counts are `4/28`
unless shown):

| Scene | Raw pre | Raw post | Clean pre | Clean post |
| --- | --- | --- | --- | --- |
| `rect` | `0.549345 / 0.656809` | `0.552007 / 0.862127` | `0.549345 / 0.656809` | `0.552007 / 0.862127` |
| `rounded` | `4.886902 / 5.394208` | `4.900244 / 5.620635` | `4.886902 / 5.394208` | `4.900244 / 5.620635` |
| `gradient` | `6.800757 / 7.041804` | `7.020805 / 7.461144` | `6.800757 / 7.041804` | `7.020805 / 7.461144` |
| `shadow` | `8.315797 / 14.470616` | `8.282277 / 10.208877` | `8.276423 / 8.459037` (`3/21`) | `8.282277 / 10.208877` |
| `text` | `0.863724 / 1.053091` | `0.869022 / 1.166306` | `0.863724 / 1.053091` | `0.869022 / 1.166306` |
| `image` | `6.131379 / 6.551300` | `5.909068 / 6.355690` | `6.131379 / 6.551300` | `5.909068 / 6.355690` |
| `clip` | `1.532696 / 1.777306` | `1.350667 / 1.555691` | `1.532696 / 1.777306` | `1.350667 / 1.555691` |
| `transform` | `4.170738 / 4.423584` | `4.202790 / 4.649267` | `4.170738 / 4.423584` | `4.202790 / 4.649267` |
| `layer` | `5.686810 / 5.890802` | `5.747613 / 6.544972` | `5.686810 / 5.890802` | `5.747613 / 6.544972` |

Matched Skia pools retained all eight runs per phase (`4/28` pre and `4/28`
post) and used the same nearest-rank pooled p95:

| Scene | Pre Skia MoM / p95 | Post Skia MoM / p95 | Post clean-Sun / pooled-Skia p95 |
| --- | --- | --- | --- |
| `rect` | `0.573605 / 0.988418` | `0.554744 / 0.942665` | `0.914563x` |
| `rounded` | `1.966017 / 2.127277` | `2.004840 / 2.152072` | `2.611732x` |
| `gradient` | `5.784647 / 6.261586` | `5.835541 / 6.236960` | `1.196279x` |
| `shadow` | `28.943759 / 31.084486` | `28.977317 / 30.540075` | `0.334278x` |
| `text` | `1.030965 / 1.424562` | `1.075377 / 1.327356` | `0.878669x` |
| `image` | `6.091794 / 8.372338` | `6.056814 / 6.512344` | `0.975945x` |
| `clip` | `1.438150 / 1.574027` | `1.453738 / 1.494213` | `1.041144x` |
| `transform` | `1.516771 / 1.621451` | `1.518660 / 1.551994` | `2.995673x` |
| `layer` | `6.241102 / 6.634045` | `6.290893 / 6.574089` | `0.995571x` |

Target `clip` gates used clean pools. Own-pre incremental gates passed: clean
post MoM `1.350667` against clean pre `1.532696` was `0.881236x` (`-11.88%`),
inside the `<= 0.95x` incremental ceiling `1.456061` and the `<= 1.05x`
absolute ceiling `1.609331`; clean post pooled p95 `1.555691` against clean
pre `1.777306` was `0.875308x` (`-12.47%`), inside `<= 0.95x` (`1.688441`)
and `<= 1.05x` (`1.866171`). The PR #88-derived MoM ceiling passed: baseline
`1.433` ms x 0.95 = `1.361350` ms, and post clean MoM `1.350667` met it.
The matched post-clean-Sun / pooled-post-Skia p95 ratio was
`1.555691 / 1.494213 = 1.041144x`, passing the `<= 1.1x` ADR 0084 target
ratio.

The sole failing gate was the PR #88-derived incremental pooled-p95 ceiling.
The committed PR #88 evidence has clip run p95s `1.417396` and `1.555862` over
seven samples each; the nearest-rank p95 over the 14 pooled Sun samples is
`1.555862` ms (rounded docs label `1.556`). The predeclared `0.95x` ceiling is
therefore `1.478069` ms (rounded `1.478`), explicitly correcting the stale
Round 20 table value `1.640`, which committed PR #88 evidence does not support
and which was not used. Post-clean clip pooled p95 `1.555691` exceeded
`1.478069` (`1.052516x` the ceiling; `0.999890x` the PR #88 baseline, only
`-0.01%` versus baseline and not the required 5% improvement). This is the
only gate failure recorded by the analyzer, which exited `1` with
`SPEC_GATES_PASS=false`.

The eight non-target scenes each passed both their own fresh-pre `+5%` clean
MoM guardrail and their PR #88 `+5%` clean MoM guardrail:

| Scene | Clean post MoM | Own-pre `+5%` limit | Own-pre gate | PR #88 baseline | PR #88 `+5%` limit | PR #88 gate |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| `rect` | `0.552007` | `0.576812` | pass | `0.660` | `0.693000` | pass |
| `rounded` | `4.900244` | `5.131247` | pass | `4.679` | `4.912950` | pass |
| `gradient` | `7.020805` | `7.140794` | pass | `9.199` | `9.658950` | pass |
| `shadow` | `8.282277` | `8.690244` | pass | `8.276` | `8.689800` | pass |
| `text` | `0.869022` | `0.906910` | pass | `0.859` | `0.901950` | pass |
| `image` | `5.909068` | `6.437948` | pass | `6.160` | `6.468000` | pass |
| `transform` | `4.202790` | `4.379275` | pass | `4.271` | `4.484550` | pass |
| `layer` | `5.747613` | `5.971151` | pass | `8.614` | `9.044700` | pass |

Incidental non-target clean MoM drifts versus own fresh pre were honestly
recorded as: `rect` `1.004846x` (+0.48%), `rounded` `1.002730x` (+0.27%),
`gradient` `1.032357x` (+3.24%), `shadow` `1.000707x` (+0.07%), `text`
`1.006134x` (+0.61%), `image` `0.963742x` (-3.63%), `transform` `1.007685x`
(+0.77%), and `layer` `1.010692x` (+1.07%). None was promoted as a target
pass; `clip` was the only target.

All eight reports had overall ADR gate status `fail`; per-run matched-Skia
scene ratios and statuses were:

| Run | Failing scene ratios (`> 1.1x`) | Passing scene ratios (`<= 1.1x`) |
| --- | --- | --- |
| pre1 | `rounded 2.744936x`, `gradient 1.211190x`, `transform 2.470827x` | `rect 0.547289x`, `shadow 0.289056x`, `text 0.911643x`, `image 0.929972x`, `clip 0.975523x`, `layer 0.952994x` |
| pre2 | `rounded 2.559436x`, `gradient 1.164229x`, `text 1.146557x`, `clip 1.367762x`, `transform 2.905112x` | `rect 0.715113x`, `shadow 0.290834x`, `image 1.098848x`, `layer 0.834967x` |
| pre3 | `rounded 2.508795x`, `gradient 1.205914x`, `transform 2.657674x` | `rect 0.576745x`, `shadow 0.451243x`, `text 0.987307x`, `image 0.759499x`, `clip 1.011773x`, `layer 0.865283x` |
| pre4 | `rounded 2.170342x`, `clip 1.120600x`, `transform 2.697575x` | `rect 0.603627x`, `gradient 1.058964x`, `shadow 0.261473x`, `text 0.689724x`, `image 1.017357x`, `layer 0.887965x` |
| post1 | `rounded 2.235421x`, `clip 1.342345x`, `transform 3.323718x`, `layer 1.172236x` | `rect 0.902318x`, `gradient 1.092124x`, `shadow 0.282784x`, `text 0.909841x`, `image 0.985943x` |
| post2 | `rounded 2.180209x`, `gradient 1.268004x`, `text 1.149340x`, `transform 2.682417x` | `rect 0.761170x`, `shadow 0.286916x`, `image 0.966771x`, `clip 0.989624x`, `layer 0.896536x` |
| post3 | `rounded 2.850238x`, `gradient 1.292688x`, `transform 2.937365x` | `rect 0.834225x`, `shadow 0.381045x`, `text 1.004485x`, `image 0.954661x`, `clip 0.989749x`, `layer 0.888130x` |
| post4 | `rounded 2.476735x`, `gradient 1.205228x`, `transform 2.633562x` | `rect 0.643359x`, `shadow 0.289843x`, `text 0.702037x`, `image 0.964615x`, `clip 0.944015x`, `layer 0.990848x` |

The collection window was `2026-12-31T21:12:15Z` through
`2026-12-31T21:13:08Z` (`2027-01-01T05:12:15-05:13:08+08:00`
Asia/Shanghai): pre1 ran `21:12:15-21:12:51Z` (first launch/build), pre2
`21:12:51-21:12:53Z`, pre3 `21:12:53-21:12:56Z`, pre4 `21:12:56-21:12:58Z`;
post1 `21:12:58-21:13:01Z`, post2 `21:13:01-21:13:03Z`, post3
`21:13:03-21:13:05Z`, and post4 `21:13:05-21:13:08Z`. All eight runs exited
`0` and no timed run was deleted. The host was not quiet (32 online CPUs);
four-point `/proc/loadavg` snapshots (before, early during, late during,
after) plus a 0.5-second stream were retained per run under
`/tmp/solidlerp-phase2/load/`. Snapshot ranges were pre1 `1.34-1.39` before/
early/late with `1.91` after; pre2-pre3 around `2.08`; pre4 `2.08` to `2.31`;
post runs `2.26-2.31` throughout. Persistent unrelated load included
`census.exe` around `99.9%` of one core, a defunct `qemu-system-x86` entry
around `38.7%` cumulative CPU, Orca `MainThread` around `14.6%`, `magpie`
around `6.8%`, and several Codex/Claude app servers. Own measurement
processes appeared as expected (`moon`/`cpu_bench.exe` and `skia_bench`), and
shared-host load rose during the batch; contamination was disclosed rather
than corrected, no unrelated process was killed, and no quiet-host or
corrected-pollution claim is made.

**Acceptance verdict: CPU rect/clip Candidate 1 Phase 2 is rejected and
rolled back.** Correctness, all checksum identities and repeats, validation,
metadata, order, `presentMs` nullity, zero unsupported commands, own-pre clip
incremental and absolute MoM/p95 gates, PR #88 clip MoM ceiling, matched-Skia
clip p95 ratio, and all eight non-target own-pre and PR #88 guardrails passed.
The sole failing gate was the PR #88-derived clip incremental pooled-p95
ceiling (`1.555691` post clean versus `1.478069` ceiling). Under the
fail-closed rule, production code and tests were completely reverted; branch
`wzzc-dev/feat-sun-solidlerp-table` was reset hard to fresh base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, and `git diff` now contains only
this docs-only rejection record. The rejected candidate remains detached at
`/tmp/solidlerp-phase2/postwt` (commit
`75c3769e9adfbebf73a4a7fde53b62602bb07838`) and as
`/tmp/solidlerp-phase2/candidate.diff` (SHA-256
`9e5c4492522006d56229c1a8dcc17df6297ae43a82856ad30d292d18b86edc15`), not on
the branch and not pushed as a candidate.

Retained paired reports and Markdown pairs are under `/tmp/solidlerp-phase2/pre`
and `/tmp/solidlerp-phase2/post`; runner logs, load logs, validator logs,
predeclaration, order-toggle patch, run helper/results, pre-batch snapshot,
candidate diff, correctness evidence, and raw/clean analysis remain under
`/tmp/solidlerp-phase2` (`paired`, `load`, `validate`, `checks`, `logs`).
Analysis JSON and text are `/tmp/solidlerp-phase2/validate/analysis.json` and
`/tmp/solidlerp-phase2/validate/analysis.txt`. None of these artifacts is
committed. The docs-only rejection PR is left open and unmerged for
coordinator review; no merge or merge SHA was created by this worker, and PR
CI state is reported honestly rather than claimed as passed here. Item 610
remains `in_progress`; no other item status was promoted and no performance
promotion was made.

Explicit unknowns and boundaries remain: host contamination and shared-host
noise make timing drift unattributable between code-layout and noise effects;
the alternating order required a disclosed timing-only runner toggle; the
pinned validator did not implement its documented strict-schema flag, so no
strict-schema pass is claimed; LLVM was check-only; `wasm-gc`/`js`/`wasm`
checked the portable target but did not runtime-execute the native kernel;
native architectures other than this x86_64 host were not runtime-executed;
Android manual proof builds/device runs were not executed here (only link
obligations and native-stub assertions were checked); no hardware-GPU,
competitor parity/superiority, competitor comparison, quiet-host,
physical-desktop/device-L3, measured-`presentMs`, or ADR 0084 full-gate-pass
claim is made; no MoUI, version, pin, manifest, registry, tag, release,
competitor pin/doc, benchmark scene, or checksum baseline was modified; and
`docs/cpu_benchmark.md` received only this final measured outcome record.

## Round 20 R2: exact native analytic coverage planner (experiment-only, rejected, rolled back)

This experiment-only slice was dispatched to item 610 after R20 R1 and
T1/G1L1 settled, using the source audit
`/tmp/sun-cpu-r20-rounded-transform-attribution.md` (SHA-256
`107a427bda2a802d8a54096a1a3b580ddff61ae6eeed9961d6446f4fe777a1d3`,
R2 section). Fresh `origin/main` was `acc9bb467b2064b569204d518ddd2aa26f5c18e0`;
the audit tip was `c0439db567dd903663376de8e777f736e5f79c4d`.
Between those commits the CPU/scene/graphics/renderer/golden source delta
was empty; the remaining changes were unrelated fixes, docs, and release
preparation. No unrelated tip work was imported.

The candidate commit was
`f04ba718dd4a946ebd1000bc3a10adafb89789c1`, a 14-file diff
(`+3311/-17`) whose retained patch has SHA-256
`d47452d4761e4c4ae4192bc44cc1892e645d04f8f8047186cc0fb2a1ae174c55`.
The delivery branch was reset to the fresh base, so the production/test
tree is clean at `acc9bb467b2064b569204d518ddd2aa26f5c18e0`. The rejected
candidate remains only as detached evidence in
`/tmp/r20-r2-final/postwt` and `/tmp/r20-r2-final/candidate.diff`, not on
the delivery branch or a released artifact.

Architecture and scope: MoonBit retained span construction, `sqrt`,
clipping, band selection, eligibility, ordered lookup/direct blending, and
dirty marks in ascending pixel order. A scalar exact C planner consumed the
MoonBit-materialized finite outer/hole arrays, bands, and `1/16` step and
returned coverage bytes for the clipped row; MoonBit performed the
unchanged blend and mutation. Production dispatch was limited to sampled
fringe and ring side windows; straight rows stayed on the MoonBit path
after an exploratory straight native dispatch regressed. The C kernel
re-proved bounds and finite intermediates, computed into borrowed
scratch, and published only on success; failed eligibility returned false
with no pixmap write and ran the unchanged MoonBit coverage/blend path.
`wasm-gc`, `js`, and `wasm` routed to the unchanged MoonBit fallback;
`llvm` was check-only and did not execute the native kernel. Span
construction, transform multiplication, clipping, and the radius
expression remained in MoonBit. The candidate used no scene-specific
shortcut, approximation, fast-math, FMA, reassociation, reciprocal
division, vectorized reduction, geometry rewrite, or checksum special
case.

Build and correctness provenance: the C stub compiled with GCC 13.3.0
under `-std=c11 -Wall -Wextra -Werror -pedantic -fwrapv
-fno-strict-aliasing -ffp-contract=off -fno-fast-math`; MoonBit was
`0.1.20261126 (ccd306a 2026-11-26)`. The strict O2 native object SHA-256
was `245d6a603463904b734c50152acbab4bc35051347b45317369f9276087f1f3dd`,
the Og object was
`ef05dcf98e586964948d6ca5138df2cbf324aef9e1cdb860f18f566fe187f5d9`,
and the release object matched the O2 hash. Object inspection found no
FMA or `ymm`/`zmm` wider SIMD; the code remained scalar SSE2 with
class-dispatch calls. The debug native object SHA-256 was
`cd50efd84609b52e547fae9d890a0bfd27f7d57c53087c400936a58f7a3fad3f`.
The candidate release `cpu_bench.exe` was 1,411,760 bytes with SHA-256
`274f5a9d006b29b8c77f367134895a4bea2fd39ca8b55416810ebd2023ac570e`;
the fresh-pre binary was 1,402,768 bytes with SHA-256
`db3a13c3a904e57ac7d5287fad20e71eb09793485ea29c72c2f7a13cd910aa8e`.

The focused native differential/fuzz suite passed 13/13 in debug and
release (`/tmp/r20-r2-audit/focused-split.log`), covering the independent
unchanged MoonBit reference, all 16-sample slot/coverage combinations,
band blits and repeats, window-only writes, straight thresholds, rings,
radii/clipping/holes/transforms, signed zero, subnormals, exact ties,
rounding boundaries, randomized finite spans, intentionally nonfinite
fallback, and untouched scratch/pixel bytes after failed eligibility.
Native graphics passed 726/726 in debug and release; portable graphics
passed 677/677 in each of `wasm-gc`, `js`, and `wasm`; renderer passed
228/228 and golden passed 4/4. `moon check` had zero errors for native,
`llvm`, `wasm-gc`, `js`, and `wasm` (55 pre-existing warnings); Android
native-stub tests passed 7/7 and retained wildcard/`--no-undefined` link
obligations. `moon fmt --check` and `git diff --check` passed.

All nine Sun checksums and all nine Skia checksums matched the expected
values, with repeat runs byte-identical and `unsupportedCommands=0`.
The Sun `rounded` checksum remained `fnv1a32:4159197229` and the paired
Skia `rounded` checksum remained `skia-fnv1a32:3405860623`. Sun scene
checksums were `rect` `fnv1a32:1441775045`, `gradient`
`fnv1a32:1248592228`, `shadow` `fnv1a32:1010380470`, `text`
`fnv1a32:3370805912`, `image` `fnv1a32:2153114261`, `clip`
`fnv1a32:753448133`, `transform` `fnv1a32:1044765007`, and `layer`
`fnv1a32:1582491690`. Checksum identity is a tripwire, not arbitrary-input
proof.

Paired timing protocol: `/tmp/r20-r2-final/protocol.txt` (SHA-256
`cadf3b9d1450bb176e7db7f254eec825758caf54743c456e279a33865c49fc92`)
was recorded before fresh pre collection. Settings were 512x512, scale 1,
native release, warmup 1, samples 7, iterations 1, and `--rounds 2` per
report so the harness executed Sun/Skia in alternating order within each
report. Four fresh-pre reports (`pre1`-`pre4`) and four post reports
(`post1`-`post4`) gave eight paired rounds per phase and 56 raw samples
per phase per side. Pre used the clean worktree
`/tmp/r20-r2-audit/pre-worktree` at `acc9bb4`; post used the candidate
worktree at `f04ba71`. Host CPU was Intel Xeon Gold 5218 at 2.30 GHz,
GPU none, kernel 6.8.0-147-generic, power mode balanced. The pinned Skia
adapter was `/tmp/r20-final/checksums/skia_bench` (SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`,
6,385,664 bytes) using the pinned package
`/home/chuang/Code/MoUI/moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`.
All eight reports validated with `benchmarks/paired/lab/validate-paired.mjs`;
measured timing and null/unmeasured `presentMs` were recorded on both
sides. Raw reports, Markdown pairs, logs, load snapshots, and analysis
remain under `/tmp/r20-r2-final` (analysis SHA-256
`a9686b33e1b669ba7a35e287c2784115e5a00db4f57e32ed148a893e4b55e2bd`),
not committed. A predeclaration typo wrote the Skia `text` expectation as
`skia-fnv1a32:2202392925`; established normalized docs and all eight raw
reports use `skia-fnv1a32:2202395925`. Analysis disclosed and corrected
that expectation; checksum verification passed and the verdict is
unaffected.

Clean-pool rule: for each scene, the combined median of the eight per-run
scene medians was multiplied by 1.3; a Sun scene-run above that threshold
was excluded. All four post `gradient` Sun runs were excluded (post
medians 16.937300-17.822177 ms exceeded the 15.499079 ms threshold from
combined median 11.922369 ms), leaving an empty clean post `gradient`
pool. No other Sun run was excluded; Skia retained every run. Raw pooled
values use all samples. Clean pooled MoM is the median of retained run
medians and clean p95 is the nearest-rank p95 over retained raw samples.

Sun pooled MoM / p95 in milliseconds (raw pre, raw post, clean pre,
clean post):

| Scene | Raw pre Sun | Raw post Sun | Clean pre Sun | Clean post Sun | Exclusions |
| --- | --- | --- | --- | --- | --- |
| `rect` | `0.549938 / 0.872788` (56) | `0.564978 / 0.665661` (56) | `0.554488 / 0.872788` (4/56) | `0.564302 / 0.665661` (4/56) | none |
| `rounded` | `4.891033 / 5.139705` (56) | `6.785137 / 7.380508` (56) | `4.911534 / 5.139705` (4/56) | `6.671994 / 7.380508` (4/56) | none |
| `gradient` | `6.791607 / 7.115650` (56) | `17.389103 / 22.259040` (56) | `6.885015 / 7.115650` (4/56) | none | all 4 post runs |
| `shadow` | `8.151060 / 8.479799` (56) | `8.230788 / 9.013828` (56) | `8.232034 / 8.479799` (4/56) | `8.309309 / 9.013828` (4/56) | none |
| `text` | `0.838026 / 1.046526` (56) | `0.797751 / 1.043078` (56) | `0.840629 / 1.046526` (4/56) | `0.823307 / 1.043078` (4/56) | none |
| `image` | `6.048854 / 6.505509` (56) | `5.920967 / 6.174447` (56) | `6.015045 / 6.505509` (4/56) | `5.950781 / 6.174447` (4/56) | none |
| `clip` | `1.490000 / 1.679988` (56) | `1.386965 / 1.518828` (56) | `1.486987 / 1.679988` (4/56) | `1.398888 / 1.518828` (4/56) | none |
| `transform` | `4.153960 / 4.392683` (56) | `4.306953 / 5.647595` (56) | `4.151070 / 4.392683` (4/56) | `4.363638 / 5.647595` (4/56) | none |
| `layer` | `5.592135 / 6.104994` (56) | `8.418403 / 9.148971` (56) | `5.556719 / 6.104994` (4/56) | `8.359118 / 9.148971` (4/56) | none |

Skia pooled MoM / p95 in milliseconds (raw and clean pools retain all
runs/samples):

| Scene | Pre Skia raw | Post Skia raw | Pre Skia clean | Post Skia clean |
| --- | --- | --- | --- | --- |
| `rect` | `0.548209 / 0.898521` (56) | `0.551715 / 0.958456` (56) | `0.547376 / 0.898521` (4/56) | `0.548748 / 0.958456` (4/56) |
| `rounded` | `1.981025 / 2.069760` (56) | `1.994168 / 2.095594` (56) | `1.984050 / 2.069760` (4/56) | `1.998528 / 2.095594` (4/56) |
| `gradient` | `5.785728 / 6.049321` (56) | `5.891839 / 6.246445` (56) | `5.834531 / 6.049321` (4/56) | `5.927060 / 6.246445` (4/56) |
| `shadow` | `28.810798 / 29.600953` (56) | `29.343023 / 30.148520` (56) | `28.764389 / 29.600953` (4/56) | `29.252951 / 30.148520` (4/56) |
| `text` | `1.032626 / 1.099611` (56) | `1.046244 / 1.099346` (56) | `1.037924 / 1.099611` (4/56) | `1.048173 / 1.099346` (4/56) |
| `image` | `6.054390 / 7.304394` (56) | `6.090213 / 6.734556` (56) | `6.042428 / 7.304394` (4/56) | `6.136933 / 6.734556` (4/56) |
| `clip` | `1.441308 / 1.517577` (56) | `1.435395 / 1.571589` (56) | `1.442927 / 1.517577` (4/56) | `1.444901 / 1.571589` (4/56) |
| `transform` | `1.515577 / 1.613882` (56) | `1.519600 / 1.845179` (56) | `1.513503 / 1.613882` (4/56) | `1.522017 / 1.845179` (4/56) |
| `layer` | `6.256118 / 6.561745` (56) | `6.356398 / 6.508330` (56) | `6.233941 / 6.561745` (4/56) | `6.380936 / 6.508330` (4/56) |

Target `rounded` gate failures:

| Gate | Fresh-pre or threshold | Declared ceiling | Observed post clean | Result |
| --- | --- | --- | --- | --- |
| Own-pre incremental MoM | `4.911534` ms | `4.665958` ms (`<= 0.95x`) | `6.671994` ms (`1.358434x` pre) | fail |
| Own-pre incremental p95 | `5.139705` ms | `4.882720` ms (`<= 0.95x`) | `7.380508` ms (`1.435979x` pre) | fail |
| PR #88-derived MoM | baseline `4.679` ms | `4.445050` ms (`<= 0.95x`) | `6.671994` ms (`1.500994x` ceiling) | fail |
| PR #88-derived p95 | baseline `6.319` ms | `6.003050` ms (`<= 0.95x`) | `7.380508` ms (`1.229460x` ceiling) | fail |
| Matched-Skia ADR p95 | clean post Skia `2.095594` ms | `<= 1.1x` | `7.380508 / 2.095594 = 3.521917x` | fail |

Rounded per-report Sun/Skia medians and p95 (milliseconds) and ADR
Sun/Skia p95 ratios; the rounded ADR gate failed in all eight reports:

| Report | Sun median / p95 | Skia median / p95 | ADR p95 ratio | ADR gate |
| --- | --- | --- | --- | --- |
| `pre1` | `4.757126 / 4.933410` | `1.978911 / 2.052176` | `2.403990x` | fail |
| `pre2` | `4.868330 / 5.157996` | `1.989190 / 2.114070` | `2.439842x` | fail |
| `pre3` | `4.954739 / 5.194968` | `1.969671 / 2.038084` | `2.548947x` | fail |
| `pre4` | `4.995089 / 5.117623` | `2.020558 / 2.304447` | `2.220760x` | fail |
| `post1` | `6.711056 / 6.842463` | `2.028378 / 2.095594` | `3.265166x` | fail |
| `post2` | `7.097976 / 7.533404` | `1.983584 / 2.166720` | `3.476870x` | fail |
| `post3` | `6.559044 / 7.067238` | `2.013472 / 2.072925` | `3.409307x` | fail |
| `post4` | `6.632932 / 7.075486` | `1.943756 / 1.990498` | `3.554631x` | fail |

Every report's overall ADR 0084 gate status was `fail`. Non-target
clean-pool MoM guardrails compared with own fresh-pre `+5%` ceilings and
PR #88 baselines `+5%` ceilings. Own ratio is post/fresh-pre; PR #88 ratio
is post/PR #88 baseline; a pass requires the ratio `<= 1.05x`:

| Scene | Clean pre MoM | Clean post MoM | Own `+5%` limit | Own ratio | PR #88 `+5%` limit | PR #88 ratio | Gate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `rect` | `0.554488` | `0.564302` | `0.582212` | `1.017699` | `0.693000` | `0.855003` | pass |
| `gradient` | `6.885015` | empty (all excluded) | `7.229266` | incomplete | `9.658950` | incomplete | fail closed |
| `shadow` | `8.232034` | `8.309309` | `8.643635` | `1.009387` | `8.689800` | `1.004025` | pass |
| `text` | `0.840629` | `0.823307` | `0.882660` | `0.979394` | `0.901950` | `0.958448` | pass |
| `image` | `6.015045` | `5.950781` | `6.315797` | `0.989316` | `6.468000` | `0.966036` | pass |
| `clip` | `1.486987` | `1.398888` | `1.561336` | `0.940753` | `1.504650` | `0.976195` | pass |
| `transform` | `4.151070` | `4.363638` | `4.358624` | `1.051208` | `4.484550` | `1.021690` | own **fail**; PR pass |
| `layer` | `5.556719` | `8.359118` | `5.834555` | `1.504326` | `9.044700` | `0.970411` | own **fail**; PR pass |

The target `rounded` scene failed every own-pre, PR #88, and matched-Skia
ADR gate. Non-target own-pre `+5%` guardrails failed for `transform`
and `layer`. `gradient` had no clean post pool because the predeclared
rule excluded all four post runs; its raw post/pre MoM ratio was
`2.560381x` and raw post `17.389103` ms exceeded the PR #88 `+5%` ceiling
`9.658950` ms by `1.800310x` (`1.8904x` against the `9.199` ms baseline),
so the incomplete guardrail fails closed. Every report's broad ADR 0084
gate failed. No target ceiling, ADR ratio, non-target guardrail, or
overall gate passed as a basis for acceptance.

Collection ran from `2026-12-31T23:20:32Z` through
`2026-12-31T23:21:13Z` (`2027-01-01T07:20-07:21` Asia/Shanghai). The host
was not quiet: load average snapshots were about `1.26-1.45` during pre
and `1.46-1.61` during post, while unrelated `census.exe` consumed near
`99.9%` CPU, defunct `qemu-system-x86` entries showed about `38-40%`
cumulative CPU, `MainThread`/`orcad.js` about `14.5%`, `magpie` web
activity about `6.8%`, and `codex`/`claude`/`esbuild` about `0.3-2.6%`.
The worker's own `moon` build/test processes ran multicore as expected.
Contamination was disclosed rather than corrected or filtered beyond the
predeclared clean-pool rule, and no quiet-host claim is made.

**Acceptance verdict: Round 20 R2 is rejected and rolled back.** The
candidate's focused differential/fuzz tests, native and portable builds,
renderer/golden runs, checksum identity, repeat identity, and fallback
correctness gates passed, but the `rounded` own-pre MoM and p95 ceilings,
PR #88 MoM and p95 ceilings, and matched-Skia ADR ratio all failed; the
non-target own-pre guardrails failed for `transform` and `layer`, the
clean `gradient` pool was incomplete, and all eight report ADR gate
statuses failed. Under the outcome rule, production code and tests were
completely reverted to fresh `origin/main`
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, and only this docs-only
rejection record is landed. Item 610 remains `in_progress`; no status
was promoted. No ADR 0084 full-gate pass, CPU/Skia superiority,
hardware-GPU, competitor-parity, quiet-host, or measured-`presentMs`
claim is made. The PR is left open and unmerged for coordinator review.

Explicit unknowns remain: host contamination was disclosed, not
corrected; balanced power mode was recorded as requested/observed;
LLVM was check-only; `wasm-gc`/`js`/`wasm` compiled and ran only the
unchanged MoonBit fallback, not the native kernel; native architectures
other than this x86_64 host were not runtime-executed; Android manual
proof builds and device runs were not executed (only link obligations
and stub assertions were checked); the source audit counters are
deterministic counts on unchanged source rather than fresh profiling;
no hardware-GPU or competitor comparison was performed; and CI state at
PR opening is reported honestly rather than claimed as passed.

## Round 20 T2: native scalar rotated-linear mapped-gradient row kernel (experiment-only, rejected, rolled back)

This experiment-only CPU candidate was dispatched to item 610 after R20 R1,
T1, G1L1, and R2 settled. It was the sole paired-timing owner while active.
The target scene was `transform`; the other eight scenes (`rect`, `rounded`,
`gradient`, `shadow`, `text`, `image`, `clip`, `layer`) were non-target
guardrails. It tested a dedicated fail-closed native scalar row kernel for
the nonidentity-transformed rotated-linear mapped-gradient route in
`Canvas::fill_path`, with no scene-specific shortcut, approximation,
fast-math, FMA, reassociation, reciprocal division, vector reduction,
geometry rewrite, or checksum special case.

Fresh `origin/main` at dispatch was
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, and the candidate was built in a
fresh new-child worktree/branch
`wzzc-dev/cpu-r20-t2-rotated-linear-kernel-acc9bb4`. The audit attribution
tip `c0439db567dd903663376de8e777f736e5f79c4d` versus fresh base had an
**empty delta** over `moui_sun/graphics`, `benchmarks`, `tests/cpu_bench`,
and `tests/golden` (0 files); only unrelated Metal/glyph/release-doc commits
sit between them. The attempted candidate head was
`cc7f49fb929a2d3c2a039583d86664bab4785084` (eight commits above base), with
an 11-file diff of `2,262` insertions and `7` deletions: the changed files
were `moui_sun/graphics/canvas_shape.mbt`, `moon.pkg`,
`rotated_linear_kernel.c` (411 lines), `rotated_linear_kernel.mbt`, native
and fallback wrappers `rotated_linear_kernel_native.mbt` /
`rotated_linear_kernel_fallback.mbt`, focused native tests
`rotated_linear_kernel_wbtest.mbt` (1,344 lines), and Android native-stub
registration in `scripts/android/README.md` plus three Android script/test
files. No MoUI, manifest/version/pin, registry/tag/release, competitor-pin,
benchmark-scene, checksum-baseline, or paired-harness change was committed.
The detached candidate diff SHA-256 was
`e07636bcc0ed2930f98337fdcf75cb5ddf2a04c8add3c100470e086bf8dd79ae`.

### Architecture and Round 18 C1 comparison

The design note answering the Round 18 C1 rejection precondition was
recorded before timing at `/tmp/r20t2/design-note.md` (SHA-256
`727052eb0f1a7f5acaf43fd992399e47cacf04e7f1ecf4fc97b6d251201dae80`) and
retained with the working report. Round 18 C1 replaced the whole
`fill_path` scanline engine with an 845-line scalar C engine that moved
pending-edge sorting, active-edge sweep, crossing insertion sort, suffix
winding, row cursors, coverage decisions, 4x4 sampling, anchors, and even
dirty-bounds records into C. Its incremental `transform` MoM/p95 ceilings
were met (`3.694292 / 4.108692` ms), but the non-target PR #88 `rounded`
guardrail failed (`5.015932 > 4.912950`, `+7.20%`) and ADR 0084 full gate
failed in every report; it was rejected and rolled back.

Round 20 T2 is materially different rather than a relocated copy of that
scalar row loop:

1. **Dedicated covered-run scope.** MoonBit retained path-edge rasterization,
   sorted/suffix-winding coverage decisions, gap resets, and dirty bounds.
   MoonBit identifies maximal contiguous `covered > 0` runs and passes only
   those proved coverage inputs to the native kernel; C performs no edge
   sorting, winding, containment, clipping, or dirty-record writes.
2. **Whole-run transactional pre-proof.** C proved the complete run at once
   before any write: valid pixmap pointer/width/y/first/count, finite inverse
   and sampler constants, `length_sq > 1e-9`, every destination alpha byte
   exactly 255, and every coverage value in `1..16`. It computed the run's
   output colors transactionally, then committed RGB bytes (alpha preserved)
   in ascending pixel order. Any proof failure returned `0` with the pixmap
   byte-for-byte untouched, after which MoonBit ran the unchanged generic
   `PaintSampler::sample` plus coverage blend path and derived dirty bounds
   from the same covered pixels.
3. **Opaque-destination eligibility gate owned by MoonBit and re-proved by
   C.** MoonBit gated only nonidentity finite invertible Canvas transforms
   (unchanged `Transform::inverse` expression order and `abs(determinant) >
   1e-9`), the fast linear sampler with no filter/local transform and opacity
   1.0, finite constants with `length_sq > 1e-9`, SourceOver, and valid clipped
   bounds. C independently re-proved bounds, finiteness, length, alpha
   uniformity, and coverage. Nonopaque/mixed alpha, nonfinite transform or
   sample, bad length, or unsupported spread behavior fell back before any
   write; an exact general-alpha branch was not attempted.
4. **Prevalidated sampler/anchor constants consumed from MoonBit.** MoonBit
   built the inverse with the unchanged expression/guard and supplied
   `inverse.a/b/c/d/tx/ty` and `SunLinearGradientSampler` constants. C
   preserved the unchanged route's exact anchor/step expression: direct
   `Transform::apply` (`a*x + b*y + tx`, `c*x + d*y + ty`) at covered run
   pixel 0 and every 32 stepped covered pixels (the 33rd, 66th, ... pixel),
   separate additions `row_sx + inverse.a` / `row_sy + inverse.c` between
   anchors, gap resets on uncovered pixels, `(sx-x0)*dx + (sy-y0)*dy` divided
   by `length_sq`, NaN/Inf spread guards, Clamp/Repeat/Mirror/Decal
   boundaries, byte lerp `(start + (end-start)*t + 0.5).to_int` clamp,
   coverage `(covered*255 + 8)/16`, alpha weight `(color.a*coverage + 127)/255`,
   and full/partial/zero SourceOver channel-order semantics.
5. **Strict scalar C and portable fallback.** The C stub used the existing
   native-kernel flags (`-fwrapv`, `-fno-strict-aliasing`, `-ffp-contract=off`,
   GCC default non-fast-math) and a strict review compile with `-std=c11`,
   `-Wall -Wextra -Werror`, `-fno-fast-math`. Object inspection showed no FMA,
   no wider SIMD (`ymm`/`zmm`), two scalar `divsd`, zero nearest-even FP
   conversions, and truncating `cvtt` conversions (3 at `-Og`, 4 at `-O2`).
   SSE2 2-lane execution was not used. `wasm-gc`, `js`, and `wasm` kept the
   unchanged MoonBit sampler through the fallback wrapper; `llvm` was
   check-only and no LLVM runtime execution is claimed.

Disclosed semantic caveat: for arbitrary transforms, the unchanged route's
anchor-plus-step expression can differ by one ULP from a literal per-pixel
direct `Transform::apply` reference. `/tmp/r20t2/probe-test.log` records drift
for `a=-0.23 b=0.705 c=0.893 d=-0.421 tx=76.75 ty=81.875` at pixel 5. The
kernel therefore preserves the route's anchor/step expression for pixel
identity; arbitrary-transform tests compare against that unchanged baseline,
and literal direct per-pixel comparisons were used only for transforms proved
bit-identical. No universal literal direct-apply identity is claimed.

### Correctness and checksums before timing

Correctness evidence was recorded before timing at
`/tmp/r20t2/checks/correctness-evidence.md` (SHA-256
`2b81fe37bce111083a932303faf47559c0d079adf379da12d4bd83d57391bc08`). At
exact candidate `cc7f49f`, native graphics debug and release were 728/728
each (including unchanged `canvas_shape_source_over_wbtest.mbt`), `wasm-gc`,
`js`, and `wasm` graphics were 676/676 each, and the focused rotated-linear
debug and release suites were 15/15 each. The focused tests exercised
220-pixel rows with coverage gaps 0/1/31/32/33, all four spreads with exact
0/1/spread boundaries and signed zero, computed NaN/infinite `t`, every byte
color and alpha-weight boundary, subnormal/threshold `length_sq` rejected
untouched, nonopaque/mixed alpha rejected before any write, invalid input
and coverage rejected untouched, transform mutations and near-singular
determinants, randomized differential fuzz, repeated pixel/dirty equality,
ordinary paths, clip scopes/restore, filter/opacity pure-sampler fallback,
mixed-alpha Canvas fallback, and retained/cached layers preserving pixels and
dirty state. Native checks reported 194 warnings and 0 errors; `wasm-gc`,
`js`, `wasm`, and `llvm` checks reported 60 warnings and 0 errors each
(LLVM check-only). Renderer was 228/228 (log noted Metal parity and GLES
hybrid tests skipped for no device/display), golden 4/4, Android native-stub
Node tests 7/7 (Node assertions only; no NDK/JVM execution), and
`moon fmt --check` plus `git diff --check` returned 0.

C compiler flags were captured fresh from the native-stub invocation:
release `-march=x86-64 -mtune=generic -O2 -fwrapv -fno-strict-aliasing
-ffp-contract=off`, test `-g -Og` with the same flags, no fast-math, and the
strict review compile flags above with zero diagnostics. A tracing rebuild
compiled the candidate stub but later failed on an unrelated MoUI macOS
Objective-C stub (`cc1obj` unavailable), so it is not used as full
revalidation evidence; the exact-head `postwt` build succeeded and produced
the measured candidate binary. Recorded binary/object hashes included
`prewt` `cpu_bench.exe` `ff2dec73...`, `libgraphics.a` `c58171ff...`;
`postwt` `cpu_bench.exe` `54c1e518...`, `libgraphics.a` `efaae79c...`,
release kernel object `984b10f7...`; strict `-Og` object `d6ef2ac4...`;
debug/release test object `b58f0d3b...`.

Fresh-base and post-change Sun smoke runs 1/2 per side and Skia smoke runs
1/2 per side were validated; Sun report `git_sha` matched base `acc9bb4` vs
candidate `cc7f49f`, and Skia identity was `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`. All nine Sun and nine Skia scene
checksums matched PR #88 and were repeat-identical on fresh base, candidate,
repeat, and PR #88 (sun validator logs rc 0, Skia smoke rc 0):

| Scene | Sun | Skia |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

Checksum identity is a tripwire, not arbitrary-input proof.

### Paired protocol, host, and clean-pool rule

The protocol was predeclared at `2027-01-01T01:37:25Z` before any timed
report at `/tmp/r20t2/paired/predeclaration.md`. Paired timing used four
fresh-pre reports at exact base `acc9bb4` in `/tmp/r20t2/prewt` (`pre1`..`pre4`)
and four post-change reports at exact candidate head `cc7f49f` in
`/tmp/r20t2/postwt` (`post1`..`post4`), one at a time with `--rounds 1`,
512x512 scenes, scale 1, warmup 1, samples 7, iterations 1, native
`--release`, host CPU label `Intel Xeon Gold 5218 at 2.30 GHz`, host GPU
label `none`, and requested power mode `balanced`. That gave 4 runs / 28
raw samples per scene per phase per side. Order alternated within each
phase: `pre1/post1` Sun-first, `pre2/post2` Skia-first, `pre3/post3`
Sun-first, `pre4/post4` Skia-first. The established temporary PR #158
`PAIRED_ORDER=skia-first` toggle patch was retained at
`/tmp/r20t2/paired/order-toggle.patch` (SHA-256
`3621664bbc78a40c57dbe3e6c6c7b8b4d869b8b84b883af67d9342af9470072f`), applied
only to the measurement-worktree harness for the four Skia-first runs,
and fully reverted after each run; base harness SHA-256
`760e17e0...` and patched harness SHA-256 `dc84befa...` were verified
before/after at every run, with post-run worktrees and heads clean. No
harness or scene change remains in delivery. Reports preserve the runner's
`interleaving: alternating` metadata; the analyzer checked observed order
and per-order harness hash from each run's retained load log.

The pinned Skia package was `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d` (package
`/home/chuang/Code/MoUI/moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`),
adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e` in both
worktrees. Pinned validator `validate-paired.mjs` SHA-256 `cc13d772...` and
paired-stats `paired-stats.mjs` SHA-256 `a3be3c23...` matched both
worktrees. All eight reports validated via the validator CLI (rc 0,
`status: measured`, `gate: fail`) and the analyzer's validation. Every
report recorded `presentMs: null` for Sun and Skia, unsupported commands
zero, correctness gates passed, zero checksum/repeat/metadata/order/
presentMs/validation/missing-evidence problems. Per-run overall ADR gate
status was `fail` for every report; no ADR 0084 full-gate pass is claimed.

Host facts were observed fresh: Linux `6.8.0-147-generic` x86_64, Ubuntu
24.04.3 LTS, Intel Xeon Gold 5218 at 2.30 GHz, 32 online CPUs, 2 sockets x
16 cores x 1 thread. `/sys/firmware/acpi/platform_profile` and
`/proc/pm_profile` were absent, so `balanced` was a requested protocol
label, not verified hardware power telemetry. The collection window was
`2027-01-01T01:39:16Z` through `01:39:57Z` (`09:39` Asia/Shanghai), with
pre-batch load average `1.75 1.49 1.57` on 32 vCPUs; the host was not
quiet and no quiet-host claim is made. Persistent unrelated load included
`census.exe` near 99.9% of one core, a defunct `qemu-system-x86` entry,
Orca `MainThread` around 14.5%, `magpie` around 6.8%, several
codex/claude app servers, and esbuild servers; own runs also appeared in
the snapshots. Before, early-during, late-during, after, and 0.5-second
stream load snapshots were retained per run under `/tmp/r20t2/load/`; no
unrelated process was killed and contamination was disclosed rather than
corrected. No competing paired runner was active at pre-batch.

The predeclared clean-pool rule excluded a Sun scene-run only when its scene
median strictly exceeded `1.3x` the combined eight-run batch median for
that scene (median of the eight per-run Sun medians across pre/post). Raw
pooling retained all runs; clean pooling retained runs per scene; MoM was
the median of retained run medians; pooled p95 was nearest-rank p95 over
pooled retained raw samples; matched Skia retained all runs. Combined batch
median / exclusion threshold values (ms) were `rect 0.576399 / 0.749319`,
`rounded 4.825487 / 6.273134`, `gradient 6.839656 / 8.891552`,
`shadow 8.262394 / 10.741112`, `text 0.869141 / 1.129883`,
`image 6.054477 / 7.870821`, `clip 1.500608 / 1.950790`,
`transform 4.065721 / 5.285437`, and `layer 5.589116 / 7.265851`. **No run
exceeded a threshold**, so there were no exclusions (EXCLUSIONS none) and
raw and clean Sun pools are identical for every scene.

**Raw and clean Sun pooled MoM / p95 (milliseconds, runs/samples):**

| Scene | Pre raw = clean | Post raw = clean |
| --- | --- | --- |
| `rect` | `0.541853 / 0.629640` (4/28) | `0.651683 / 0.742056` (4/28) |
| `rounded` | `4.955062 / 5.250463` (4/28) | `4.649559 / 4.907762` (4/28) |
| `gradient` | `6.887840 / 7.270333` (4/28) | `6.776117 / 7.240705` (4/28) |
| `shadow` | `8.258427 / 9.471368` (4/28) | `8.273990 / 8.747298` (4/28) |
| `text` | `0.870369 / 1.078595` (4/28) | `0.869141 / 1.023166` (4/28) |
| `image` | `6.218204 / 6.664869` (4/28) | `5.950716 / 6.179745` (4/28) |
| `clip` | `1.586928 / 1.673817` (4/28) | `1.413703 / 1.523837` (4/28) |
| `transform` | `4.361351 / 4.607098` (4/28) | `3.599574 / 5.109512` (4/28) |
| `layer` | `5.690276 / 5.970015` (4/28) | `5.371915 / 5.855948` (4/28) |

**Skia pooled MoM / p95 (milliseconds, runs/samples) and matched post-clean-Sun/post-Skia p95 ratios:**

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 |
| --- | --- | --- | --- |
| `rect` | `0.551805 / 0.917350` (4/28) | `0.564906 / 0.969332` (4/28) | `0.765533x` |
| `rounded` | `1.971108 / 2.089844` (4/28) | `2.029389 / 2.162979` (4/28) | `2.268983x` |
| `gradient` | `5.925493 / 6.377685` (4/28) | `5.856031 / 6.283573` (4/28) | `1.152323x` |
| `shadow` | `29.269830 / 31.480952` (4/28) | `29.113480 / 30.024752` (4/28) | `0.291336x` |
| `text` | `1.050088 / 1.422199` (4/28) | `1.063682 / 1.137203` (4/28) | `0.899722x` |
| `image` | `6.131761 / 7.379938` (4/28) | `6.088083 / 6.771765` (4/28) | `0.912575x` |
| `clip` | `1.468006 / 1.621232` (4/28) | `1.461838 / 1.544929` (4/28) | `0.986348x` |
| `transform` | `1.566615 / 1.710384` (4/28) | `1.514873 / 1.595678` (4/28) | **`3.202095x`** |
| `layer` | `6.362682 / 9.500829` (4/28) | `6.476494 / 7.218141` (4/28) | `0.811282x` |

For the target, per-run matched-Skia p95 ratios against each run's Skia p95
(ADR limit `1.1x`) were all over the limit: pre1 `2.860011x`, pre2
`2.908556x`, pre3 `2.851827x`, pre4 `2.618263x`, post1 `2.289810x`, post2
`2.473170x`, post3 `2.236446x`, post4 `3.911098x`.

### Target and non-target measured ceilings

For target `transform`, clean MoM was `3.599574` versus fresh-pre clean
MoM `4.361351`, a ratio of `0.825335x` (a `17.47%` reduction). It was
inside the predeclared incremental limit `4.143283` (`0.95x` own pre),
inside the own-pre absolute ceiling `4.579419` (`1.05x` own pre), and
inside the PR #88 MoM ceiling `4.057450` (`0.95 x 4.271`). The MoM
ceilings were met.

Clean pooled p95 failed all target p95 ceilings: post was `5.109512` versus
fresh-pre `4.607098`, a ratio of `1.109052x` (**10.91% worse**), exceeding
the incremental `0.95x` limit `4.376743`, the own-pre absolute `1.05x`
ceiling `4.837453`, and the PR #88-derived ceiling `4.406110` (`0.95 x
4.638011`). The matched post clean-pooled Sun/Skia p95 ratio was
`5.109512 / 1.595678 = 3.202095x`, exceeding the ADR `1.1x` limit.
The incremental `transform` candidate therefore failed its p95 and
matched-Skia ceilings despite meeting its MoM ceilings.

Every non-target scene stayed inside its PR #88 `+5%` clean-MoM limit;
`rect` failed its own-pre `+5%` clean-MoM limit. Comparisons:

| Scene | Post clean MoM | PR #88 `+5%` limit | Own-pre `+5%` limit | Result |
| --- | ---: | ---: | ---: | --- |
| `rect` | `0.651683` | `0.693000` | `0.568946` | PR #88 within; own-pre **over** |
| `rounded` | `4.649559` | `4.912950` | `5.202815` | within / within |
| `gradient` | `6.776117` | `9.658950` | `7.232232` | within / within |
| `shadow` | `8.273990` | `8.689800` | `8.671349` | within / within |
| `text` | `0.869141` | `0.901950` | `0.913887` | within / within |
| `image` | `5.950716` | `6.468000` | `6.529114` | within / within |
| `clip` | `1.413703` | `1.504650` | `1.666275` | within / within |
| `layer` | `5.371915` | `9.044700` | `5.974790` | within / within |

`rect` post clean MoM `0.651683` exceeded its own fresh-pre clean MoM
`0.541853` by `20.27%` and exceeded the own-pre `+5%` limit `0.568946`;
it was `-1.26%` below the PR #88 `0.660` baseline and within the PR #88
limit `0.693000`. Non-target clean p95 was reported honestly but not gated
by the established analyzer criterion; raw and clean pools were identical
because no exclusions occurred.

Per-run scene ratios and statuses (scene order `rect`, `rounded`, `gradient`,
`shadow`, `text`, `image`, `clip`, `transform`, `layer`; overall gate
`fail` in all eight) were: pre1 `0.745316x/pass`, `2.627397x/fail`,
`1.211418x/fail`, `0.366776x/pass`, `0.984558x/pass`, `1.002906x/pass`,
`1.140921x/fail`, `2.860011x/fail`, `0.943595x/pass`; pre2
`0.585688x/pass`, `2.372019x/fail`, `1.316577x/fail`, `0.242678x/pass`,
`0.712213x/pass`, `0.655018x/pass`, `1.100960x/fail`, `2.908556x/fail`,
`0.626142x/pass`; pre3 `0.643925x/pass`, `2.597405x/fail`,
`1.027049x/pass`, `0.268018x/pass`, `0.983075x/pass`, `0.987520x/pass`,
`0.988972x/pass`, `2.851827x/fail`, `0.806411x/pass`; pre4
`0.698911x/pass`, `2.443776x/fail`, `1.105920x/fail`, `0.278284x/pass`,
`1.021683x/pass`, `1.056408x/pass`, `1.044793x/pass`, `2.618263x/fail`,
`0.924849x/pass`; post1 `0.688707x/pass`, `2.307608x/fail`,
`1.164756x/fail`, `0.284379x/pass`, `0.872129x/pass`, `0.910390x/pass`,
`0.956161x/pass`, `2.289810x/fail`, `0.826300x/pass`; post2
`0.769716x/pass`, `2.570845x/fail`, `0.965664x/pass`, `0.311786x/pass`,
`0.936606x/pass`, `1.201198x/fail`, `1.050506x/pass`, `2.473170x/fail`,
`0.882263x/pass`; post3 `0.719258x/pass`, `2.015145x/fail`,
`1.192646x/fail`, `0.288275x/pass`, `0.901053x/pass`, `0.707487x/pass`,
`0.957752x/pass`, `2.236446x/fail`, `0.627322x/pass`; post4
`0.734424x/pass`, `2.195412x/fail`, `1.122843x/fail`, `0.274573x/pass`,
`0.932839x/pass`, `0.992101x/pass`, `0.946792x/pass`, `3.911098x/fail`,
`0.825199x/pass`. No ADR 0084 full-gate pass is claimed.

### Acceptance verdict

**Acceptance verdict: Round 20 T2 is rejected and rolled back.** Correctness,
full pixel/dirty differentials, repeat checks, zero unsupported commands,
all checksum identities, validator/metadata/order/harness checks, and
predeclared evidence completeness were all satisfied. However, the target
`transform` clean pooled p95 failed own-pre incremental, own-pre absolute,
and PR #88 p95 ceilings, the matched post clean-Sun/Skia p95 ratio failed
the ADR `1.1x` limit, and the non-target `rect` own-pre `+5%` clean-MoM
guardrail failed. Under the spec's outcome rule, any required target or
non-target gate failure fails closed: all production and test changes must
be reverted to fresh base and only a bounded docs-only rejection record may
land, with item 610 left `in_progress`.

Candidate commit `cc7f49fb929a2d3c2a039583d86664bab4785084` was removed from
the delivery branch; the branch was reset to fresh `origin/main`
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` (rollback UTC
`2027-01-01T01:42:06Z`), and the delivery tree contains only this docs
change. The rejected candidate and all timing evidence remain detached under
`/tmp/r20t2/` (`postwt` at `cc7f49f`, `candidate.diff`, `design-note.md`,
`checks/correctness-evidence.md`, `paired/predeclaration.md`,
`paired/order-toggle.patch` reverted everywhere, `pre/` and `post/` reports
plus runner logs, `load/` snapshots, `validate/` CLI logs and
`analysis.{txt,json}`, `prewt` at base, and `postwt` at candidate), not on
the delivery branch or a released artifact. The docs-only PR is left open
and unmerged for coordinator review; this worker did not merge or rerun PR
CI. No ADR 0084 full-gate pass, CPU/Skia superiority, hardware-GPU,
quiet-host, competitor-parity, measured-`presentMs`, or merged-PR claim is
made.

Explicit unknowns remain: the `rect` pre/post drift cannot be attributed
between host noise/code-layout effects and the rotated-linear candidate
diff from retained evidence; host contamination was disclosed rather than
corrected; native architectures other than this x86_64 host were never
runtime-executed; LLVM was check-only; `wasm-gc`/`js`/`wasm` compiled and
ran only the pure-MoonBit fallback, not the native kernel; Android executed
only Node stub assertions, not NDK/JVM or device builds; balanced power mode
was a requested label with no hardware telemetry; the anchor-expression
one-ULP caveat for arbitrary transforms is disclosed rather than claimed
away; and CI state at PR opening must be reported honestly rather than
claimed as passed.

## Round 21 R1: rounded full native sampled-coverage + solid-LUT kernel (experiment-only, rejected, rolled back)

This conditional Round 21 R1 experiment tested whether a whole-shape native
kernel for operation-proved eligible rounded solid `SourceOver` fill rows
could close the ADR 0084 `rounded` gap while preserving every pixel, dirty
region, checksum, shared consumer, and fail-closed fallback. It was dispatched
as item 610 under dispatch `ctx_86905745f9db` and worker
`task_7cceb969e542`, after the Round 20 T2 paired-timing owner settled. The
fresh base was `origin/main`
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` (verified before collecting
evidence and again before this record). The candidate worktree commit was
`37539cb44c75942e59bfde0a56b0309e9a2b176a`, with that base as its parent.
The experiment is rejected and completely rolled back: the branch was reset
to `acc9bb4`, and this docs record is the only landed change.

Before timing, the design note `/tmp/r21-r1/rounded-full-kernel-design.md`
(SHA-256
`519e15e4c331515b647a522e5add6dbb17ac285aa97f216b1650550f7a007817`)
explained why the candidate was materially stronger than the two rejected
scalar variants rather than another scalar-LUT retry:

- **Whole-shape transaction pre-proof.** MoonBit proved operation-level
  eligibility and materialized the shape's clipped row spans and bands
  before calling native code. The native kernel preflighted every row, span,
  pixel bound, destination alpha byte, pointer/range, LUT length, and staged
  arithmetic result; it staged coverage, thresholded bytes, RGB outputs, and
  apply masks and committed only after every check passed. Any failed
  predicate left the pixmap and dirty region untouched and fell back to the
  unchanged MoonBit path for the whole shape/row.
- **Operation-based eligibility.** Eligibility required `SourceOver`, a
  solid color via `sampler.is_solid`, `solid_lerp is Some`,
  `row_pattern is None`, no hole/edge-only fallback, finite positive rounded
  device geometry and clip, exact 16 samples with `step = 1.0/16.0`, exact
  3x256 RGB LUT tables, valid pixmap dimensions and row bounds, no
  pointer/range alias, and destination alpha `255` in every intended write
  pixel. It did not select by scene, dimensions, or color values.
- **MoonBit-proved spans and constants consumed by native.** MoonBit retained
  `SunRoundedRectSpan::new`, `span_at`, and `sun_clip_span` anchors,
  including MoonBit max/min NaN and signed-zero behavior and `sqrt`; it
  passed finite clipped spans/bands, exact sample constants, direct color
  bytes, and prebuilt LUT tables to the native kernel. Hole/ring/stroke and
  collapsed/uniform edge cases stayed on unchanged MoonBit fallback.
- **Coverage, fringe, and blend fused in native.** The native scalar kernel
  mirrored the hole-free coverage and outside-span accumulation, ascending
  pixel order, full/partial threshold conversion, `src_a * covered + 127`
  divide, opaque LUT lookup, direct channel lerp, and fringe window order.
  It did not reduce to R1's full-covered LUT lookup only or R2's analytic
  per-pixel planner.
- **Dirty bounds remained MoonBit-derived.** Coverage/apply masks used the
  same covered pixels; MoonBit scanned them to extend `dirty_start` and
  `dirty_end`, calling the unchanged `mark_dirty_bounds` only when
  `dirty_start < dirty_end`. No native-computed dirty bounds were accepted.

The candidate diff touched 12 files: the rounded span/sampling/coverage
path, `canvas.mbt` solid blend/LUT/threshold/dirty integration,
`canvas_shape_coverage.mbt`, `moon.pkg` target selectors, a new scalar C
stub and native/fallback wrappers, focused differential/fuzz tests, and the
Android proof native-stub assertions/build scripts. Its complete diff is
detached at `/tmp/r21-r1/candidate-evidence/candidate.diff` (SHA-256
`e8bea8d3cfa56fb02b801c994df61e5356b7e2754525885c3a4f1753c73294c4`)
and commit-recorded at
`/tmp/r21-r1/candidate-evidence/candidate-commit.txt`.

### Correctness and portability evidence before timing

Correctness, differential, fuzz, repeat, checksum, and build gates passed
before timing was collected:

- Focused rounded native debug and release suites: `15/15` each. Focused
  SourceOver (`canvas_shape_source_over_wbtest.mbt`): `20/20`. Renderer:
  `228/228`. Golden: `4/4`. Broad native
  graphics/text/renderer: `1056/1056`. Portable graphics fallback on
  `wasm-gc`, `js`, and `wasm`: `676/676` each.
- `moon check` for native, `wasm-gc`, `js`, `wasm`, and `llvm`: zero errors.
- Strict scalar C compiles at `-O0`, `-O2`, and `-O3` passed
  `-std=c17 -Wall -Wextra -Werror -pedantic -fwrapv -fno-strict-aliasing
  -ffp-contract=off`; object inspection found no FMA, AVX/ZMM, wider SIMD,
  or non-truncating float conversion differences.
- Differential tests compared exact pixels and dirty regions against the
  unchanged MoonBit path and an independent pure-MoonBit reference, not
  checksums alone. They covered exhaustive 0..255 source/destination/alpha
  channel values, odd tail widths, malformed/aligned tables, pointer and
  wrap bounds, repeated calls, live pixmap/cache consumers, rounded
  geometry/clip/subnormal/NaN/Inf fallbacks, threshold boundaries, alpha
  modes, and hole/ring/stroke/transform/layer consumers.
- Android proof-native-stub assertions: `7/7`. Manual device runs were not
  performed; no runtime claim was made for Android, `wasm-gc`, `js`, or
  `wasm`. LLVM remained check-only.
- Final repeat Sun checksum reports matched all nine tip Sun checksums:
  `rect 1441775045`, `rounded 4159197229`, `gradient 1248592228`,
  `shadow 1010380470`, `text 3370805912`, `image 2153114261`,
  `clip 753448133`, `transform 1044765007`, `layer 1582491690`.
  The paired rounded Skia checksum was `3405860623`, and all paired reports
  recorded zero unsupported commands.

### Paired timing protocol and pools

The timing predeclaration is retained at
`/tmp/r21-r1/timing-predeclaration.md` (SHA-256
`f749f274931d265f820edcaefe2cc68fbbd5579bd45e177b300fddf71b1a5e6a`).
It declared warmup `1`, samples `7`, iterations `1`, fixed 512x512, scale
`1`, native `--release`, four fresh pre reports and four fresh post reports,
alternating Sun/Skia order, raw-log retention, disclosed host/process/load
collection, and the combined-batch `1.3x` clean-pool exclusion rule before
any timing. The existing paired lab harness was used with temporary
out-of-history order toggle `/tmp/r21-r1/order-toggle.patch` (SHA-256
`b0431055ad49c627acaefd54dc812cd3628b9bb703ea2e57af71a0e835999d0c`),
reverted before the repository commit. The pinned validator SHA-256 was
`cc13d772ca414e878cfbe9ef83697661c2b7e90b5394d8bb187426c953a44608`;
the pinned Skia adapter was package `dev-6d73578a36`, binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`.

All eight paired reports (`/tmp/r21-r1/paired/pre/1..4.json` and
`/tmp/r21-r1/paired/post/1..4.json`) passed the pinned validator and
retained raw runner logs, Markdown reports, validator logs, and
`samples_ms` pools. Order alternated across all eight runs as declared, and
observed order matched declaration. `presentMs` was null/unmeasured on both
Sun and Skia. Every report's `gate.status` was `fail`.

Raw and clean Sun pooled MoM / p95 in milliseconds (4 runs / 28 raw samples
per scene per side):

| Scene | Pre raw = clean | Post raw | Post clean |
| --- | ---: | ---: | ---: |
| `rect` | `0.535427 / 0.623528` | `0.659192 / 0.694501` | `0.659192 / 0.694501` |
| `rounded` | `4.859741 / 5.110426` | `6.599677 / 11.987743` | `6.519136 / 6.856078` |
| `gradient` | `6.707611 / 6.994457` | `6.894467 / 7.150812` | `6.894467 / 7.150812` |
| `shadow` | `8.059405 / 14.718292` | `8.333410 / 15.806257` | `8.333410 / 15.806257` |
| `text` | `0.852697 / 1.007594` | `0.879713 / 1.485931` | `0.879092 / 1.011526` |
| `image` | `5.954341 / 6.181592` | `6.089376 / 9.128244` | `6.010727 / 6.284132` |
| `clip` | `1.486570 / 1.580884` | `1.441519 / 1.535832` | `1.441519 / 1.535832` |
| `transform` | `4.157843 / 4.548651` | `5.509697 / 5.709301` | `5.509697 / 5.709301` |
| `layer` | `5.544583 / 6.078609` | `6.130885 / 8.012207` | `6.130885 / 8.012207` |

No pre Sun scene-run met the predeclared exclusion threshold, so pre raw and
clean pools are identical. Three post Sun scene-runs were excluded before
analysis by the predeclared rule and retained in `/tmp/r21-r1/paired/post/`:

- `post/4 rounded`: run median `7.409526` versus combined-batch median
  `5.695729`, threshold `7.4044477`, ratio `1.300892`.
- `post/2 text`: run median `1.464884` versus batch median `0.8686615`,
  threshold `1.12925995`, ratio `1.686369`.
- `post/2 image`: run median `9.117715` versus batch median `5.987974`,
  threshold `7.7843662`, ratio `1.522671`.

Exclusions were applied only under that rule, never chosen after a favorable
result, and excluded raw runs remain in the raw pools. Host snapshots under
`/tmp/r21-r1/load/` showed load averages roughly `1.75-2.02` and persistent
unrelated `census.exe` around `99.9%` CPU during the runs. This was not a
quiet host, and no quiet-host claim is made.

### Target and non-target gate failures

The `rounded` target failed every declared clean-pool gate. Fresh pre clean
MoM/p95 was `4.859741 / 5.110426`; post clean MoM/p95 was
`6.519136 / 6.856078`, regressing to `1.3415x / 1.3416x` instead of meeting
the incremental `<=0.95x` own-pre limit. The declared absolute post/pre
MoM/p95 ceilings `4.5847 / 4.9210` failed (`6.519136 / 6.856078`), and the
PR #88-derived ceilings `4.445035 / 6.002735` also failed. The ADR-derived
absolute p95 ceiling `2.3254` failed, and matched post clean Skia p95 was
`2.129411`, giving a Sun/Skia ratio of `3.219706x` against the `<=1.1x`
ceiling. Every target check was false.

All non-target own-pre and PR #88 guardrails were evaluated. Values below are
clean post MoM / clean post p95, own-pre limits (fresh pre `+5%`), and the
fixed PR #88 MoM ceiling:

| Scene | Post clean MoM / p95 | Own-pre MoM / p95 limit | PR #88 MoM limit | Result |
| --- | ---: | ---: | ---: | --- |
| `rect` | `0.659192 / 0.694501` | `0.562199 / 0.654704` | `0.693000` | own-pre MoM/p95 **fail**; PR #88 pass |
| `gradient` | `6.894467 / 7.150812` | `7.042992 / 7.344180` | `9.658950` | pass |
| `shadow` | `8.333410 / 15.806257` | `8.462375 / 15.454207` | `8.689800` | own-pre p95 **fail**; MoM pass |
| `text` | `0.879092 / 1.011526` | `0.895332 / 1.057974` | `0.901950` | pass |
| `image` | `6.010727 / 6.284132` | `6.252059 / 6.490672` | `6.468000` | pass |
| `clip` | `1.441519 / 1.535832` | `1.560898 / 1.659928` | `1.504650` | pass |
| `transform` | `5.509697 / 5.709301` | `4.365735 / 4.776084` | `4.484550` | own-pre MoM/p95 and PR #88 MoM **fail** |
| `layer` | `6.130885 / 8.012207` | `5.821813 / 6.382539` | `9.044700` | own-pre MoM/p95 **fail**; PR #88 pass |

Thus four of the eight non-target scenes failed at least one guardrail.
`rect`, `shadow`, `transform`, and `layer` regressed against own fresh pre;
`transform` also exceeded its PR #88 MoM ceiling. The broader ADR gate failed
in every paired report.

### Relationship to rejected R1 and R2

- Prior R1 PR #146 candidate `ea546c934466...` passed correctness and clear
  own-pre p95 at `0.892761x`, but matched Skia ADR failed at `2.121963x`,
  PR #88 rounded MoM failed at `4.562995 > 4.44505`, and non-target text
  own-pre MoM/p95 regressed `+5.036% / +16.96%`. It offloaded `97.7%` of
  LUT lookups (`186,572` pixels) yet produced only about `10.7%` p95
  reduction.
- Prior R2 PR #160 candidate `f04ba718dd4a...` passed correctness, but clean
  post/pre MoM and p95 regressed to `1.358434x / 1.435979x`, matched Skia
  ADR failed at `3.521917x`, and non-target transform/layer own-pre
  guardrails failed.
- Round 21 R1 addressed more of the operation than R1 or R2, but its measured
  result was worse on `rounded` and also regressed several non-target
  scenes. It therefore does not supersede the structural verdict of the
  Round 20 audit or justify another timing claim.

### Final outcome and retained evidence

Because correctness passed but target and non-target gates failed, the
production/tests candidate was reverted completely to fresh base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`. The delivery branch is clean at
that base plus this docs-only record; item 610 remains `in_progress`. The
analysis is retained at `/tmp/r21-r1/analysis.json` (SHA-256
`4e9b925394c58d040127dac69eac97870fc6645b16f10bca209e88c7961fde2e`),
`/tmp/r21-r1/analysis.txt` (SHA-256
`1ac9e4006b4a83fea9bba3ab0a82e6862b2b015a0bca835a761e9d3b713b1cac`),
and `/tmp/r21-r1/analyze.mjs`, with reports, raw logs, validator logs,
host/load snapshots, checksum reports, test logs, strict object files, and
design/predeclaration files under `/tmp/r21-r1/`. An accidental zsh argument
splitting error during the first pre collection produced invalid
Sun-first-only reports retained under `/tmp/r21-r1/invalid-pre-split/`;
those reports were excluded from analysis and replaced by the four declared
pre reports in `/tmp/r21-r1/paired/pre/`, with explicit order arguments.

No superiority, competitor parity, hardware-GPU, quiet-host, measured-
`presentMs`, full ADR gate-pass, or performance-promotion claim is made.
Checksum identity was treated as a tripwire, not arbitrary-input proof. The
record is submitted for coordinator review through an unmerged PR; no merge
was performed by this worker.

## Round 22 R1: exact SSE2 full-covered opaque-destination solid blend kernel (experiment-only, rejected, rolled back)

This experiment-only slice was dispatched to item 610 after the rect/clip
attribution audit at `/tmp/sun-cpu-rect-clip-attribution.md` and the
rounded/gradient/transform audit at `/tmp/sun-cpu-r20-r3-design.md`. Those
audits were NO-GO for a new clip geometry path (existing fast paths already
cover 100%) and supplied deterministic attribution anchors, not a p95-gate
claim. The immediately preceding rejected R21 R1 candidate (PR #167, rounded
full native sampled-coverage+solid-LUT kernel `37539cb4...`) failed every
rounded timing gate and regressed untouched scenes under host contention.
R22 R1 was required to be materially different: a leaf blend kernel for
full-covered SourceOver solid pixels over opaque destinations, using baseline
SSE2 on four-pixel lanes with exact 16-bit integer products/sums and an exact
divide-by-255, eliminating the per-pixel three-lookup `SunSolidLerp` walk and,
only for provably whole-operation eligible volumes, the identical translucent
`opaque_table` rebuilds. It did not compute or alter geometry, coverage, sqrt,
fringe, accumulation, thresholds, alpha-weight derivation, dirty bounds, or
fallback policy. No CPUI rerun, pin change, or CPUI claim was made. PR #168
CPUI facts are cited descriptively only: pooled 28-sample medians/p95s were
rect Sun `0.567378/0.766182` vs CPUI `0.124197/0.153202` (p95 `5.001123x`),
rounded Sun `4.853615/5.159823` vs CPUI `1.169793/1.265489` (`4.077335x`),
and clip Sun `1.435097/1.556912` vs CPUI `0.193520/0.274119` (`5.679694x`);
the CPUI host was non-quiet. No hardware-GPU, competitor-parity/superiority,
quiet-host, measured-`presentMs`, physical-desktop/device L3, ADR-0084
gate-pass, performance-promotion, or CPUI-beating claim follows.

Fresh `origin/main` was verified before dispatch and before delivery as
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, and remained that exact SHA after
reversion. The candidate commit was
`5a50e8ea71fc183ce64022d09176a5298ba629bb` (parent `acc9bb46`,
`12` files, `+1851/-41`) in a child worktree. The candidate changed
`moui_sun/graphics/canvas_shape_coverage.mbt`, `moon.pkg`, and `pixmap.mbt`;
added `solid_kernel.c` (`327` lines), `solid_kernel.mbt` (`101`),
`solid_kernel_fallback.mbt` (`50`), `solid_kernel_native.mbt` (`85`), and
`solid_kernel_wbtest.mbt` (`1129`); and updated Android manual-proof
obligations in `scripts/android/README.md`,
`scripts/android/android-proof-native-stubs.test.mjs`, `build.sh`, and
`run-jvm-proof.sh` preserving wildcard linking and `-Wl,--no-undefined`.
No MoUI, version/pin/manifest/registry/tag/release file, competitor
pin/evidence, CPU scene, checksum baseline, `docs/cpu_benchmark.md` history,
or merged-PR branch was touched. The candidate commit was removed from the
delivery branch; its diff remains detached at
`/tmp/r22-r1/candidate.diff` (SHA-256
`afeeb029265d562a5e92c43bb395906f7ec973852bd987f9162e31711808ac9c`).

The kernel used baseline SSE2 guarded by native target macros, four pixels
per vector iteration with a scalar tail; exact byte lerp
`clamp_byte((src_channel * weight + dst_channel * inverse + 127) / 255)` with
`weight = src_a`, `inverse = 255 - weight`, integer truncating/floor division,
RGB channel order, and every destination alpha byte untouched. The 16-bit
arithmetic was proven wrap-free (`src*w <= 65025`, `dst*inv <= 65025`,
sum+127 <= `65152` < `65535`) and used the exhaustively verified div255
`(x + 1 + (x >> 8)) >> 8` for `x` in `0..65152`, including boundaries `0`,
`254`, `255`, and `65152`. RGB bytes were loaded/stored in place with
unaligned-safe access, preserved pixel ordering and width bounds. Eligibility
was operation-based and general, never keyed on scene names, dimensions,
colors, or benchmark geometry: translucent solid SourceOver full-covered
ranges; no row pattern/edge branch; full coverage 255; every destination alpha
byte 255 in the intended range; valid finite bounds/clip/pixmap dimensions,
exact widths, valid `weight`/`inverse` (`weight+inverse == 255`, both in
`0..255`), no pointer/range alias, and no unsupported target. Any precondition
failure returned false with every pixel and dirty region untouched and the
unchanged MoonBit path ran. Opaque `sa==255` bulk blits stayed unchanged;
Source, nonopaque or mixed destination alpha, partial coverage, patterns,
gradients, general/fractional/rounded paths, and malformed data kept the
existing fallback. For an operation proven eligible as a whole (translucent
rect over opaque destinations, or `clip_collapsed_uniform` rounded shapes with
no fallback pixels), a read-only whole-region preflight allowed the identical
`SunSolidLerp`/translucent `opaque_table` build to be skipped; otherwise the
table was still built byte-identically before use. A defensive row-kernel
decline after a skipped build used the unchanged scalar formula through
`fill_solid_span_pixel`. Dirty bounds remained MoonBit-derived and
`Canvas::mark_dirty_bounds`/`dirty_region.add_rect` order stayed unchanged.
Non-SSE2 native targets, wasm-gc/js/wasm, and Android stubs stayed on the
unchanged MoonBit fallback; LLVM was check-only with no runtime claim. Strict
C compiled with `-ffp-contract=off`, `-fno-strict-aliasing`,
warnings-as-errors; debug/release/native object inspection found SSE2 ops and
the scalar integer tail, with no unintended wider SIMD, conversions, or FMA.
No geometry, coverage, sqrt, normalization, approximation, or dirty-bounds
computation entered the kernel. Focused witness tests exhaustively compared
every `src` 0..255, `dst` 0..255, and `weight` 0..255 against the formula and
`SunSolidLerp`, plus widths/tails/repeated calls/unaligned/clip bands/
translucent edges/zero alpha/opaque and nonopaque destinations/Source/
patterns/gradients/layers/save-restore/replace and fail-closed untouched
pixel/dirty snapshots.

The deterministic audit anchors were: `rect` has 21 translucent
`FillRect` calls over `65,856` opaque-destination pixels, `16,128`
table-build divisions, and `65,856 x 3` lookups (43 opaque rects bulk-blit
`134,848` pixels); `clip` has 72 rounded shapes, `1,560` collapsed-uniform
rows, `180,960` interior pixels with fringe 0, `55,296` table-build
divisions, and `180,960 x 3` lookups. These are deterministic counts from the
unchanged-source audits, not fresh instrumented candidate eligibility counts.

Correctness gates passed before measurement. Focused native graphics suites
passed `725/725` in debug and `725/725` in release; broad native release
passed `1135/1135`; portable graphics suites passed `676/676` each on
`wasm-gc`, `js`, and `wasm`; the `canvas_shape_source_over_wbtest` witness
passed `20/20` in debug and `20/20` in release; renderer passed `228/228`,
text `178/178`, and golden `4/4`; Android node stub assertions passed `7/7`;
strict C compiles passed at `-O0`, `-O2`, and Android; portable `moon check`
targets `native`, `wasm-gc`, `js`, `wasm`, and LLVM finished with `0` errors
pre-existing warnings only; `moon fmt --check` passed; and the disassembly
audit found no `ymm`/`zmm`, conversions, FMA, or reassociation. Two standalone
Sun `cpu_bench` runs validated with `9` scenes, `512x512`, `7` samples, exact
Sun checksum repeats, and `0` unsupported commands. Logs were retained under
`/tmp/r22-r1/` (`focused-debug.log`, `focused-release.log`,
`broad-native-release.log`, `graphics-js.log`, `graphics-wasm.log`,
`graphics-wasm-gc.log`, `check-*.log`, `fmt-check.log`, `compiler/`,
`sun-checksum-1/2.*`, and `sun-checksum-validate.log`).

Paired timing was collected with four fresh pre-change reports at exact base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` in detached worktree
`/tmp/r22-r1/pre-wt` and four post-change reports at exact candidate head
`5a50e8ea71fc183ce64022d09176a5298ba629bb`, each report one paired round
(`--rounds 1`) in alternating Sun/Skia order. That gives four paired
Sun/Skia rounds per phase and `28` raw samples per scene per side. Protocol
settings were `512x512` scenes, scale `1`, warmup `1`, samples `7`,
iterations `1`, native `--release`, balanced power mode recorded as
requested/observed, host CPU label `Intel Xeon Gold 5218 at 2.30 GHz`,
host GPU label `none`, Linux `x86_64`, kernel `6.8.0-147-generic`, `32`
vCPUs. The pinned Skia package label was `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`; adapter SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`
matched all eight runs; validator SHA-256
`cc13d772ca414e878cfbe9ef83697661c2b7e90b5394d8bb187426c953a44608`.
An out-of-history harness order-toggle patch (`PAIRED_ORDER=skia-first`)
was applied temporarily to both worktrees to declare the alternating order
and reverted before delivery; base harness SHA-256
`760e17e0c037aee3a1577371a5dfb50e640502ec88367ca0e762e62f07d0cd43`
was restored. All eight reports validated through
`benchmarks/paired/lab/validate-paired.mjs` as `status: measured` and
`gate: fail`; every reported `presentMs: null` for Sun and Skia; every
observed order matched the declaration. Thresholds, protocol, order, and
clean-pool/contamination rules were predeclared before collecting timing at
`2027-01-01T15:11:17+08:00` (`07:11:17Z`) in
`/tmp/r22-r1/timing-predeclaration.md`. Reports, Markdown pairs, runner logs,
validator logs, load snapshots/streams, order observations, raw samples,
predeclaration, analysis tooling, and the candidate diff were retained under
`/tmp/r22-r1/` (`paired/pre`, `paired/post`, `load`, `validate`,
`analysis.json`, `analysis.txt`, `order-toggle.patch`) and not committed.

The predeclared clean-pool rule excluded a Sun scene-run only when that run's
scene median exceeded `1.3x` the combined eight-run batch median for that
scene, where the batch median is the median of the eight per-run scene medians
across the four pre and four post Sun reports. Raw Sun pools retain all runs;
clean Sun MoM is the median of retained run medians and clean Sun p95 is
nearest-rank over retained raw samples; matched Skia pools retain all runs.
No post-hoc exclusion or evidence deletion was permitted. Combined batch
median / exclusion threshold values were: `rect 0.414707 / 0.539119`,
`rounded 4.762709 / 6.191522`, `gradient 6.885791 / 8.951528`, `shadow
8.276651 / 10.759647`, `text 0.863355 / 1.122361`, `image 5.947283 /
7.731468`, `clip 1.188854 / 1.545510`, `transform 3.997305 / 5.196497`, and
`layer 5.535018 / 7.195524`.

The rule excluded all four fresh-pre `rect` runs: pre1 median `0.566231`
(`1.365376x` threshold), pre2 `0.568083` (`1.369842x`), pre3 `0.544681`
(`1.313412x`), and pre4 `0.547640` (`1.320547x`) all exceeded the `0.539119`
threshold. The combined eight-run batch median sat between the faster post
`rect` medians and the pre medians, so the predeclared clean rule zeroed the fresh-pre
`rect` clean pool (`0` runs / `0` samples); raw pre `rect` (`4` runs / `28`
samples) remains retained, and no other scene-run exceeded a threshold. Every
excluded run and threshold is disclosed in `analysis.json`/`analysis.txt`.

All nine Sun and nine Skia scene checksums matched PR #88 and remained
repeat-identical across `72` Sun and `72` Skia observations (`18` side-scene
pairs, `0` checksum problems, `0` repeat problems), with zero unsupported
commands in every report. The checksum table was:

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

**Raw and clean Sun pooled MoM / p95 (milliseconds, runs/samples):**

| Scene | Pre raw | Pre clean | Post raw = clean |
| --- | --- | --- | --- |
| `rect` | `0.556936 / 0.668273` (4/28) | `n/a / n/a` (0/0) | `0.281376 / 0.348752` (4/28) |
| `rounded` | `4.949034 / 5.354669` (4/28) | `4.949034 / 5.354669` (4/28) | `4.532720 / 4.753347` (4/28) |
| `gradient` | `6.781322 / 7.008195` (4/28) | `6.781322 / 7.008195` (4/28) | `7.011321 / 8.385651` (4/28) |
| `shadow` | `8.283580 / 9.006097` (4/28) | `8.283580 / 9.006097` (4/28) | `8.276651 / 9.023816` (4/28) |
| `text` | `0.845966 / 0.995904` (4/28) | `0.845966 / 0.995904` (4/28) | `0.866294 / 1.120524` (4/28) |
| `image` | `5.947283 / 6.235660` (4/28) | `5.947283 / 6.235660` (4/28) | `5.977792 / 6.679036` (4/28) |
| `clip` | `1.467089 / 1.587975` (4/28) | `1.467089 / 1.587975` (4/28) | `0.870792 / 0.924688` (4/28) |
| `transform` | `4.128073 / 4.325542` (4/28) | `4.128073 / 4.325542` (4/28) | `3.881582 / 4.080182` (4/28) |
| `layer` | `5.535018 / 5.794677` (4/28) | `5.535018 / 5.794677` (4/28) | `5.527757 / 5.689902` (4/28) |

**Skia pooled MoM / p95 (milliseconds, runs/samples), matched post clean
Sun/Skia p95 ratios, and ADR scene status:**

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 | ADR scene |
| --- | --- | --- | --- | --- |
| `rect` | `0.560245 / 0.952766` (4/28) | `0.557277 / 0.904971` (4/28) | `0.385374x` | pass |
| `rounded` | `2.009835 / 2.105436` (4/28) | `2.007748 / 2.086869` (4/28) | `2.277741x` | fail |
| `gradient` | `5.946758 / 6.246868` (4/28) | `5.901846 / 6.186642` (4/28) | `1.355445x` | fail |
| `shadow` | `29.186962 / 29.736151` (4/28) | `29.649031 / 30.388824` (4/28) | `0.296945x` | pass |
| `text` | `1.040052 / 1.089493` (4/28) | `1.078452 / 1.204093` (4/28) | `0.930596x` | pass |
| `image` | `6.027859 / 6.452551` (4/28) | `6.299449 / 6.455317` (4/28) | `1.034657x` | pass |
| `clip` | `1.450012 / 1.521770` (4/28) | `1.502123 / 1.528074` (4/28) | `0.605133x` | pass |
| `transform` | `1.539776 / 1.711329` (4/28) | `1.553826 / 1.585974` (4/28) | `2.572666x` | fail |
| `layer` | `6.409949 / 6.577788` (4/28) | `6.466286 / 6.597574` (4/28) | `0.862423x` | pass |

ADR 0084 full gate failed in every report (`gate: fail`); matched post clean
Sun/Skia p95 ratios failed `rounded` (`2.277741x`), `gradient` (`1.355445x`),
and `transform` (`2.572666x`) against the `<=1.1x` ADR limit. No ADR-0084
gate-pass claim is made.

**Target scenes:**

`rect` post clean MoM/p95 was `0.281376 / 0.348752` vs raw fresh pre
`0.556936 / 0.668273` (descriptive raw ratios `0.505222x / 0.521871x`), and
it passed both absolute fresh ceilings (`0.281376 <= 0.510165`,
`0.348752 <= 0.602383`) and both PR #88-derived ceilings (`<= 0.627252`,
`<= 0.717668`). Its matched-Skia ADR p95 `0.385374x <= 1.1x` and absolute
ADR ceiling `0.348752 <= 1.070372` passed. However, the predeclared own-pre
clean-pool incremental gate could not be evaluated because all four fresh-pre
`rect` runs were excluded by the predeclared rule, leaving `0` clean pre runs;
the incremental clean `post <= 0.95x pre` check therefore failed closed rather
than substituting raw or absolute ceilings. `rect` target pass is **false**.

`clip` post clean MoM/p95 was `0.870792 / 0.924688` vs fresh pre clean
`1.467089 / 1.587975`; own-pre incremental ratios were `0.593551x / 0.582306x`,
inside the `0.95x` limits and own-pre ceilings `1.393735 / 1.508576`. It
passed absolute fresh ceilings (`0.870792 <= 1.409742`, `0.924688 <=
1.495726`), PR #88-derived ceilings (`<= 1.361317`, `<= 1.478069`), and
matched-Skia ADR p95 `0.605133x <= 1.1x` with absolute ADR ceiling
`0.924688 <= 1.677705`. `clip` target pass is **true**, but it does not rescue
the failed `rect` target gate or the experiment.

**Non-target guardrails.** All seven MoM comparisons passed, but three
own-pre pooled-p95 guardrails failed and `text` also exceeded the descriptive
PR #88 p95 +5% ceiling:

| Scene | Post clean MoM | Own-pre `+5%` limit | PR #88 `+5%` limit | MoM gate |
| --- | ---: | ---: | ---: | --- |
| `rounded` | `4.532720` | `5.196486` | `4.912950` | pass / pass |
| `gradient` | `7.011321` | `7.120388` | `9.658950` | pass / pass |
| `shadow` | `8.276651` | `8.697758` | `8.689800` | pass / pass |
| `text` | `0.866294` | `0.888264` | `0.901950` | pass / pass |
| `image` | `5.977792` | `6.244647` | `6.468000` | pass / pass |
| `transform` | `3.881582` | `4.334477` | `4.484550` | pass / pass |
| `layer` | `5.527757` | `5.811769` | `9.044700` | pass / pass |

| Scene | Post clean p95 | Own-pre p95 limit | Own-pre ratio | Own-pre gate | PR #88 p95 baseline / `+5%` ceiling / within |
| --- | ---: | ---: | ---: | --- | --- |
| `rounded` | `4.753347` | `5.622402` | `0.887701x` | pass | `6.318669 / 6.634602 / true` |
| `gradient` | `8.385651` | `7.358605` | `1.196549x` | **fail** | `9.482698 / 9.956833 / true` |
| `shadow` | `9.023816` | `9.456402` | `1.001967x` | pass | `8.610924 / 9.041470 / true` |
| `text` | `1.120524` | `1.045699` | `1.125133x` | **fail** | `1.021940 / 1.073037 / false` |
| `image` | `6.679036` | `6.547443` | `1.071103x` | **fail** | `6.473753 / 6.797441 / true` |
| `transform` | `4.080182` | `4.541819` | `0.943276x` | pass | `4.638011 / 4.869912 / true` |
| `layer` | `5.689902` | `6.084411` | `0.981919x` | pass | `9.548191 / 10.025601 / true` |

PR #88 pooled-p95 comparisons are descriptive alongside the predeclared gate,
not substituted for the own-pre p95 guardrail. Non-target gate fails for
`gradient`, `text`, and `image`; `rounded`, `shadow`, `transform`, and `layer`
pass. `text` additionally exceeded its PR #88 p95 descriptive ceiling
(`1.120524 > 1.073037`, ratio `1.096468x`). Non-target pass is **false**;
overall verdict is **fail** (`targetsPass=false`, `nonTargetsPass=false`,
`overallPass=false`).

The collection window was `2027-01-01T07:30:29Z` through
`2027-01-01T07:33:24Z` (`2027-01-01T15:30:29-15:33:24` Asia/Shanghai).
The fresh-pre worktree's first report spent about 36 seconds preparing/building
before its benchmark samples; the remaining reports completed in about 2-3
seconds once builds were cached. Host snapshots/streams recorded load average
`1.43 / 1.73 / 2.03` before pre1, `1.56-2.34` during pre1, pre2
`2.19-2.21` (before `2.21 / 1.92 / 2.08`), pre3 `1.61`, pre4 `1.52`, and post
runs `1.37`, `1.29`, `1.32`, `1.30`. The host was not quiet: persistent
unrelated `census.exe` consumed near `99.9%` of one core in every one of the
eight runs, alongside a defunct `qemu-system-x86` entry at `38.0%` cumulative
CPU, `MainThread` around `14.4%`, `magpie` around `6.7%`, and several
`codex`/`esbuild` processes around `1-3%`. The predeclaration at `07:11Z`
recorded loadavg `2.00 / 2.04 / 2.22`, `census.exe` near `99.9%`, and an
unrelated `cc1` near `100%`; the first fresh-pre run's early snapshot also
captured own build-time `cc1`/`moonc` compiling the Vulkan/native artifacts,
after which the benchmark samples ran. Post-phase loadavg was lower than
pre-phase loadavg while `census.exe` persisted; this phase load asymmetry is
disclosed, no unrelated process was killed, no corrected-pollution or
quiet-host claim is made, and no target gain or non-target regression is
attributed solely to the candidate diff. Untouched scenes did not regress
uniformly (`rounded` p95 `0.887701x`, `transform` `0.943276x`, `layer`
`0.981919x`, `shadow` `1.001967x`; `gradient` `1.196549x`, `text` `1.125133x`,
`image` `1.071103x`), so the uniform-contamination clause was not triggered;
the result is treated as a fail-closed rejection/no-accept with host noise
disclosed.

Compared with the rejected ledger, this slice is not a recurrence of the
scalar rounded solid-LUT kernel (PR #146 R1 `ea546c93...`: correctness passed,
own-pre p95 `0.892761x`, ADR rounded `2.121963x` failed, PR #88 MoM ceiling
failed; it offloaded `97.7%` of lookups for only about `10.7%` p95 reduction).
R22 R1 used four-pixel SSE2 exact integer lanes, eliminated per-pixel table
lookups, and targeted rect translucent/clip collapsed-uniform whole-operation
volumes plus eligible full-covered straight runs over opaque destinations; it
did not reduce to a scalar table-lookup loop. It is not the PR #160 R2
analytic rounded coverage planner (`f04ba718...`, which regressed rounded and
non-target transform/layer guardrails), nor the PR #167 R21 R1 rounded full
native sampled-coverage+solid-LUT kernel (`37539cb4...`, rejected on every
rounded gate under noisy host). R22 R1 did not compute or alter sampled
coverage, geometry, sqrt, or normalization; it is a leaf blend kernel. It is
also not the rejected PR #163 T2 rotated-linear row kernel, the rejected
T1/T3/T4/G1/L1/G2 or clip cache phases, or the PR #157 clip Phase 2 cache
(which failed the PR #88 pooled-p95 ceiling `1.555691 > 1.478069`). Although
`clip` passed all of its own target gates here, the overall experiment failed
on the `rect` clean-pool gate and the three non-target p95 guardrails, so no
clip cache/phase or performance claim follows.

**Acceptance verdict: Round 22 R1 is rejected and rolled back.** Checksums,
repeat identity, validator/adapter facts, observed order, zero unsupported
commands, correctness/build/test gates, `clip` target gates, `rect`
absolute/PR #88/ADR ceilings, all seven non-target MoM gates, and
`presentMs: null` facts passed. Measured fail-closed failures were: `rect`
own-pre clean incremental gate unavailable because the predeclared `1.3x`
combined-batch clean rule excluded all four fresh-pre `rect` runs (`0`
clean pre runs); `gradient`, `text`, and `image` post clean pooled p95 exceeded
their own-pre `+5%` limits (`1.196549x`, `1.125133x`, `1.071103x`), with
`text` also above its PR #88 p95 descriptive ceiling; and the broader ADR
0084 gate failed `rounded`, `gradient`, and `transform` in every report.
Host noise (`census.exe` near `99.9%` in all eight runs) and phase load
asymmetry are disclosed; no clean-host, corrected-pollution, or candidate-only
attribution claim is made. Under the spec's outcome rule, production code and
tests were reverted completely to fresh `origin/main`
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`; the harness order-toggle patch was
reverted to base SHA `760e17...`; the branch contains only this docs-only
rejection record, and the candidate commit `5a50e8e` is detached in
`/tmp/r22-r1/candidate.diff`, not on the delivery branch or any released
artifact. The PR is left open and unmerged for coordinator review; no merge
SHA exists, and item 610 remains `in_progress`. No hardware-GPU,
competitor-parity/superiority, quiet-host, measured-`presentMs`, physical-
desktop/device L3, ADR-0084 gate-pass, performance-promotion, or CPUI-beating
claim is made; accepted timing was not obtained.

Explicit unknowns remain: `rect`/`clip` gains and non-target p95 regressions
cannot be attributed between host noise and code-layout effects on this noisy
shared host; the eligible pixel/table-build counters are deterministic audit
counts on unchanged source rather than fresh candidate profiling; native
architectures other than this x86_64 host were never runtime-executed; LLVM
was check-only; `wasm-gc`/`js`/`wasm` compiled and ran only the pure-MoonBit
fallback, not the native kernel; Android manual proof builds/device runs were
not executed here (only link obligations and stub assertions were checked);
balanced power mode was recorded as requested/observed; no hardware-GPU or
competitor comparison was performed; and CI state at PR opening is reported
honestly from the opened PR rather than claimed as passed.

## Round 23 R1: clean-window retime of retained Round 22 R1 exact SSE2 solid-blend kernel (rejected, rolled back)

Round 23 R1 retimed exactly the retained Round 22 R1 candidate on fresh
`origin/main` in a cleaner-window trial, with no new production optimization
and no protocol drift. Correctness, checksums, repeat identity, report
validation, pinned Skia adapter facts, observed alternating order, and zero
unsupported commands passed. Timing still fails closed: the predeclared clean
rule left the fresh-pre `rect` clean pool empty (so the own-pre incremental
target gate was unavailable/failed), and the non-target `text` guardrail
failed. The outcome is a docs-only rejection/no-accept record; production and
tests were reverted completely to fresh `origin/main`, and the candidate
remains detached in the local object store and `/tmp/r22-r1/candidate.diff`,
not on the delivery branch.

### Fresh base, candidate identity, and delivery hygiene

Fresh `origin/main` was fetched and verified exactly
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`. Retained
`/tmp/r22-r1/candidate.diff` is `56,427` bytes with SHA-256
`afeeb029265d562a5e92c43bb395906f7ec973852bd987f9162e31711808ac9c`.
Local object `5a50e8ea71fc183ce64022d09176a5298ba629bb`
(`perf(cpu): exact SSE2 solid blend kernel for full-covered opaque destinations`)
exists, and its tree diff against `acc9bb467b...` equals the retained diff
byte-for-byte. The diff passed `git apply --check` and applied cleanly to the
fresh base; a candidate commit
`03cb84e540ab110ca0ee297a6faa7024b738ef9a` (parent `acc9bb467b...`, 12 files,
`+1851/-41`) was then built with no additional production or test edits.
The candidate changed those 12 retained files: `moui_sun/graphics/canvas_shape_coverage.mbt`,
`moui_sun/graphics/moon.pkg`, `moui_sun/graphics/pixmap.mbt`, new
`moui_sun/graphics/solid_kernel.c`, `solid_kernel.mbt`,
`solid_kernel_fallback.mbt`, `solid_kernel_native.mbt`,
`solid_kernel_wbtest.mbt`, and Android proof obligations in
`scripts/android/README.md`, `android-proof-native-stubs.test.mjs`,
`build.sh`, and `run-jvm-proof.sh`.

This retime added no design: the candidate is the same baseline-SSE2 leaf
blend kernel (four pixels per vector iteration plus scalar tail; exact byte
clamp lerp and proven div255), with operation-based eligibility for translucent
solid SourceOver full-covered ranges and unchanged fallback, geometry,
coverage, dirty-bounds, and table construction outside proven whole-operation
eligibility. The deterministic audit counters remain unchanged-source counts,
not fresh candidate profiling: `rect` has 21 translucent `FillRect` calls over
65,856 opaque-destination pixels, 16,128 table-build divisions, and
65,856 x 3 lookups (43 opaque rects bulk-blit 134,848 pixels); `clip` has 72
rounded shapes, 1,560 collapsed-uniform rows, 180,960 fringe-0 interior
pixels, 55,296 table-build divisions, and 180,960 x 3 lookups.

Before timing, the delivery branch was reset completely to
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, removing the candidate production
and tests; the retained object is off-branch and the temporary harness order
patch never entered repository commits. The final branch carries only this new
`docs/cpu_benchmark.md` section.

### Pre-timing correctness, build, and checksum gates

All correctness gates were run at candidate head `03cb84e...` before any timed
launch and passed:

- `moon fmt --check` passed.
- `moon check --target native` finished with 0 errors and the recorded
  pre-existing 194 warnings; portable `wasm-gc`, `js`, and `wasm` checks
  finished with 0 errors and 60 pre-existing warnings each; LLVM was check-only
  (60 warnings, 0 errors).
- Focused native `moui_sun/graphics` suites passed `725/725` debug and
  `725/725` release, including `solid_kernel_wbtest.mbt` exhaustive lane/table
  differentials, tails, unaligned/clip/failure preconditions, dirty-region
  equality, and fallback paths.
- `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt` passed `20/20`
  debug and `20/20` release.
- Broad native suites passed `1135/1135` debug and release; individual release
  counts were renderer `228/228`, text `178/178`, golden `4/4`, host `9/9`,
  `tests/host_adapter` `4/4`, softbuffer `61/61`, accessibility `12/12`, and
  renderer/accessibility `3/3`.
- Portable graphics fallback suites passed `676/676` each for `wasm-gc`, `js`,
  and `wasm` (all available portable targets).
- Android native host JVM proof stub assertions passed `7/7` in Node.
- Strict scalar C builds passed `gcc -std=c11 -pedantic -Wall -Wextra -Werror
  -fno-fast-math` at `-O0`, `-O2`, and `-D__ANDROID__`; object/disassembly checks
  found baseline SSE2 operations and the scalar integer tail with no unintended
  wider SIMD, floating-point, FMA, or conversion instructions, including the
  MoonBit native release object.
- Two standalone Sun `cpu_bench` checksum runs (`--warmup 1 --samples 7
  --iterations 1`, native `--release`) validated nine scenes at 512x512 with
  seven samples, repeated identically, and had zero unsupported commands.
  Paired reports repeated the same Sun and Skia checksums identically (eight
  reports x nine scenes per side), with zero unsupported commands.

Logs and raw outputs are retained under `/tmp/r23-r1/` (`fmt-check.log`,
`check-*.log`, `focused-debug.log`, `focused-release.log`, `broad-native.log`,
`broad-native-release.log`, `source-over-*.log`, `graphics-*.log`,
`android-stubs.log`, `compiler/`, `sun-checksum-1/2.*`, and
`sun-checksum-validate-*.log`).

The repeated checksums were:

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

### Fresh paired timing protocol and facts

`/tmp/r23-r1/timing-predeclaration.md` was written before the first timed launch
(declared `2027-01-01T10:37:01Z`; file output `2027-01-01T18:38:39+08:00`) and
froze fresh base `acc9bb467b...`, candidate `03cb84e...`, both measurement
worktrees, harness/validator/pinned-Skia hashes, protocol, alternating order,
host facts, exclusion rule, and retention paths. Measurement worktrees were
detached fresh-base `/tmp/r23-r1/pre-wt` at `acc9bb467b...` and candidate
`/tmp/r23-r1/post-wt` at `03cb84e...`; neither is the delivery branch.

Base `benchmarks/paired/lab/run-paired.mjs` SHA-256 was
`760e17e0c037aee3a1577371a5dfb50e640502ec88367ca0e762e62f07d0cd43`. The exact
retained `/tmp/r22-r1/order-toggle.patch` SHA-256
`b0431055ad49c627acaefd54dc812cd3628b9bb703ea2e57af71a0e835999d0c` was applied
only in both temporary measurement worktrees; patched harness SHA-256 in both
was `dc84befa5d2f9c193c26003d0cd0a78e7df5521927e567abd2ddc522b01c10ee`,
matching the R22 predeclaration. The toggle patch is reverted/absent from the
delivery tree and does not enter a repository commit. Validator
`benchmarks/paired/lab/validate-paired.mjs` SHA-256
`cc13d772ca414e878cfbe9ef83697661c2b7e90b5394d8bb187426c953a44608` ran on every
report. Pinned Skia package `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`; adapter binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e` was
verified in both measurement worktrees.

Protocol was frozen as warmup 1, samples 7, iterations 1, rounds 1 per report,
512x512, scale 1, native `--release`. Four fresh pre reports (`pre/1..4`) and
four fresh post reports (`post/1..4`) each contributed one paired Sun/Skia
round, giving 28 raw samples per scene per side per phase. Declared and
observed order matched exactly: `pre/1` Sun-first, `pre/2` Skia-first,
`pre/3` Sun-first, `pre/4` Skia-first, `post/1` Sun-first, `post/2`
Skia-first, `post/3` Sun-first, `post/4` Skia-first. Every report passed the
pinned validator with `status=measured gate=fail`, and `presentMs` was
null/unmeasured on both Sun and Skia in all eight reports. Reports, paired
Markdown, runner/validator logs, raw samples, load snapshots/streams, analyzer,
and predeclaration are retained under `/tmp/r23-r1/` (`paired/pre/1..4.*`,
`paired/post/1..4.*`, `validate/`, `load/`, `analysis.json`, `analysis.txt`).

### Clean-pool rule, exclusions, and Sun pools

The frozen R22 exclusion rule excludes a Sun scene-run from the clean pool only
if that run's scene median exceeds `1.3x` the combined eight-run batch median
(median of eight per-run medians across pre+post); raw pools keep every run and
sample, Skia keeps all runs, and no post-hoc exclusion, report deletion, or
rule relaxation was permitted. Combined batch medians and `1.3x` thresholds
were:

| scene | batch median | threshold |
| --- | ---: | ---: |
| `rect` | `0.4126795` | `0.53648335` |
| `rounded` | `4.7262105` | `6.14407365` |
| `gradient` | `6.7599285` | `8.78790705` |
| `shadow` | `7.9619855` | `10.35058115` |
| `text` | `0.8528925` | `1.10876025` |
| `image` | `5.7531265` | `7.47906445` |
| `clip` | `1.1542855` | `1.50057115` |
| `transform` | `4.072173` | `5.2938249` |
| `layer` | `5.4998405` | `7.14979265` |

All four fresh-pre `rect` runs were excluded (pre1 median `0.612433`, ratio
`1.484040x`; pre2 `0.968358`, `2.346513x`; pre3 `0.538686`, `1.305337x`;
pre4 `0.614835`, `1.489861x`); no other scene-run was excluded. Pre clean
`rect` is 0 runs / 0 samples, while raw pre `rect` remains 4 runs / 28 samples
and is disclosed.

Raw and clean Sun pooled MoM / p95 (ms, runs / samples):

| Scene | Pre raw | Pre clean | Post raw = post clean |
| --- | ---: | ---: | ---: |
| `rect` | `0.613634 / 0.975406` (4/28) | `n/a / n/a` (0/0) | `0.284253 / 0.309832` (4/28) |
| `rounded` | `5.000792 / 5.570443` (4/28) | same | `4.337981 / 4.763470` (4/28) |
| `gradient` | `6.853235 / 7.171729` (4/28) | same | `6.708808 / 7.071684` (4/28) |
| `shadow` | `7.967487 / 8.551446` (4/28) | same | `7.947620 / 8.907449` (4/28) |
| `text` | `0.832810 / 1.011499` (4/28) | same | `0.892816 / 1.091011` (4/28) |
| `image` | `5.777455 / 6.357842` (4/28) | same | `5.722683 / 6.244802` (4/28) |
| `clip` | `1.463942 / 1.530170` (4/28) | same | `0.850208 / 0.886616` (4/28) |
| `transform` | `4.141723 / 4.601172` (4/28) | same | `3.859166 / 4.125594` (4/28) |
| `layer` | `5.523663 / 5.859424` (4/28) | same | `5.472031 / 5.983334` (4/28) |

Skia pooled MoM / p95 (ms, 4 runs / 28 samples) and matched post clean
Sun/Skia p95:

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 | ADR scene |
| --- | ---: | ---: | ---: | --- |
| `rect` | `0.559964 / 0.910456` | `0.555624 / 0.927943` | `0.333891x` | pass |
| `rounded` | `2.001864 / 2.052543` | `1.996490 / 2.073898` | `2.296868x` | fail |
| `gradient` | `6.035014 / 6.179863` | `5.889250 / 6.621114` | `1.068050x` | pass |
| `shadow` | `29.003793 / 29.428477` | `28.877164 / 31.301251` | `0.284572x` | pass |
| `text` | `1.044471 / 1.094702` | `1.047077 / 1.087021` | `1.003671x` | pass |
| `image` | `6.132993 / 6.326390` | `6.211826 / 6.470568` | `0.965109x` | pass |
| `clip` | `1.454591 / 1.548593` | `1.469119 / 1.579333` | `0.561386x` | pass |
| `transform` | `1.524791 / 1.550756` | `1.519796 / 1.774670` | `2.324711x` | fail |
| `layer` | `6.281556 / 6.699580` | `6.454347 / 6.892853` | `0.868049x` | pass |

### Gate verdict

Analyzer report, scene, repeat, order, and validator checks were all true; the
overall verdict was `fail` with `targets=false` and `nonTargets=false`.

`rect` target gates: post clean `0.284253 / 0.309832` passed absolute fresh
ceilings (`<=0.510165` MoM, `<=0.602383` p95), PR #88 ceilings
(`<=0.627252 / <=0.717668`), ADR ratio `0.333891x <=1.1x`, and absolute ADR
ceiling `0.309832 <=1.070372`. The own-pre clean incremental gate failed closed:
fresh-pre clean `rect` is empty, so `post <=0.95x pre` has no pre clean value
(`NaN` ratios); raw pre or another phase was not substituted. `rect` target
pass is false.

`clip` target gates: post clean `0.850208 / 0.886616` versus fresh pre clean
`1.463942 / 1.530170`, own-pre ratios `0.580766x / 0.579423x` within ceilings
`1.390744 / 1.453661`; absolute fresh ceilings passed
(`<=1.409742 / <=1.495726`), PR #88 ceilings passed
(`<=1.361317 / <=1.478069`), ADR ratio `0.561386x <=1.1x`, and absolute ADR
ceiling `0.886616 <=1.677705`. All clip target checks pass, but the overall
target gate fails on `rect`.

Non-target own-pre `+5%` MoM/p95, PR #88 MoM, and PR #88 descriptive p95
comparisons:

| Scene | Post MoM | Own-pre MoM ceiling | Post p95 | Own-pre p95 ceiling | PR #88 MoM ceiling | Gate |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `rounded` | `4.337981` | `5.250832` | `4.763470` | `5.848965` | `4.912950` | pass |
| `gradient` | `6.708808` | `7.195897` | `7.071684` | `7.530315` | `9.658950` | pass |
| `shadow` | `7.947620` | `8.365861` | `8.907449` | `8.979018` | `8.689800` | pass |
| `text` | `0.892816` | `0.874451` | `1.091011` | `1.062074` | `0.901950` | **fail** |
| `image` | `5.722683` | `6.066328` | `6.244802` | `6.675734` | `6.468000` | pass |
| `transform` | `3.859166` | `4.348809` | `4.125594` | `4.831231` | `4.484550` | pass |
| `layer` | `5.472031` | `5.799846` | `5.983334` | `6.152395` | `9.044700` | pass |

`text` failed own-pre MoM `0.892816 > 0.874451` (`1.072052x`) and own-pre p95
`1.091011 > 1.062074` (`1.078608x`); it also exceeded its PR #88 descriptive
p95 ceiling `1.073037` (`1.091011 > 1.073037`, baseline `1.021940`), while
PR #88 MoM `0.892816 <= 0.901950` passed. All other non-target own-pre and
PR #88 MoM guardrails passed; improvements count as pass. ADR 0084 full gate
failed in every report because matched post ratios `rounded 2.296868x` and
`transform 2.324711x` exceeded `1.1x`; no ADR full-gate pass is claimed.

Untouched scenes did not regress uniformly: rounded p95 was `0.855133x` own-pre,
transform `0.896640x`, layer `1.021147x`, shadow `1.041631x`, gradient
`0.986050x`, image `0.982220x`, while text regressed to `1.078608x`. The
uniform-contamination clause is therefore not invoked; the timing result is
fail-closed rejection/no-accept, not a contamination-only claim.

### Host load and noise disclosure

Collection window was `2027-01-01T10:40:19Z` through `10:42:04Z`
(`18:40:19-18:42:04` Asia/Shanghai). Fresh-pre report 1 and post report 1 each
spent about 36 seconds preparing/building before samples; remaining reports
took about 2-3 seconds once cached. Host facts were Linux x86_64,
`6.8.0-147-generic`, 32 vCPUs, CPU `Intel Xeon Gold 5218 at 2.30 GHz`, GPU
`none`, balanced power recorded as requested/observed.

Before, during-early, during-late, and after snapshots plus a 0.5 s load
stream were retained for every run under `/tmp/r23-r1/load/`. Snapshot load1
values and stream load1 ranges were:

| Report | Snapshot load1 before / early-late / after | Stream load1 range |
| --- | --- | ---: |
| `pre/1` | `1.07 / 1.07-1.07 / 1.85` | `1.07-1.92` |
| `pre/2` | `1.85 / 1.85-1.78 / 1.78` | `1.78-1.85` |
| `pre/3` | `1.64 / 1.64-1.64 / 1.64` | `1.64` |
| `pre/4` | `1.64 / 1.67-1.67 / 1.67` | `1.64-1.67` |
| `post/1` | `1.67 / 1.69-1.69 / 1.90` | `1.69-1.90` |
| `post/2` | `1.75 / 1.75-1.75 / 1.75` | `1.75` |
| `post/3` | `1.75 / 1.75-1.69 / 1.69` | `1.69-1.75` |
| `post/4` | `1.69 / 1.69-1.69 / 1.69` | `1.69` |

Full load triples stayed around `1.07-1.90 / 1.53-1.72 / 1.75-1.80`.
The host was not quiet. Predeclaration text recorded load
`1.68/1.96/1.92` at `10:37:01Z`, unrelated `census.exe` near `99.9%` of one
core (pid 3767731), `gh` around `22.2%`, `MainThread` around `14.3%`,
`magpie` around `6.7%`, defunct `qemu-system-x86` cumulative `37.8%`, and
several codex/esbuild/orca processes around `1-2%`. A pre-run host snapshot at
`10:40:14Z`, still before the first timed report, observed load
`1.07/1.54/1.76` with `census.exe` near `99.9%`. However, every timed
before/early/late/after snapshot and stream for all eight reports contained
zero `census.exe` process lines; no sustained census contention during the
timed window is claimed.

Timed snapshots still showed persistent unrelated load: `MainThread` up to
`17.6%`, `magpie` `6.7%`, and defunct `qemu-system-x86` cumulative `37.8%`,
plus transient `gh`/`zsh` query bursts (including one post4 snapshot up to
`160%` for a short-lived query); own first-report build processes (`cc1`,
`moonc`) were also visible. No unrelated process was killed, load was disclosed
rather than corrected, and no quiet-host or candidate-only attribution claim is
made. The collection window had phase load drift (pre1/post1 builds pushed
load after samples), so timing remains fail-closed with host noise disclosed.

### Rejected-ledger comparison and non-claim boundaries

- PR #172 is the docs-only rejection record for Round 22 R1, the exact retained
  candidate retimed here. This Round 23 R1 trial introduced no new production
  design; retiming the same kernel again still rejects because fresh-pre
  `rect` clean is empty and `text` fails non-target guardrails on this host
  window.
- PR #146 R1 scalar rounded solid-LUT kernel `ea546c93...` is distinct: this
  kernel is 4-pixel SSE2 exact integer lanes without scalar per-pixel lookups,
  targeting rect/clip whole-operation and eligible straight runs.
- PR #160 R2 analytic rounded coverage planner `f04ba718...` is distinct: this
  retime changes no coverage planner, geometry, sqrt, or normalization.
- PR #167 R21 R1 rounded full native sampled-coverage+solid-LUT kernel
  `37539cb4...` is materially different: this retime is the retained R22 leaf
  blend kernel with no sampled coverage or rounded coverage change.
- PR #163 T2 rotated-linear row kernel and T1/T3/T4/G1/L1/G2/clip cache phases
  are distinct; PR #157 clip Phase 2 cache failed PR #88 pooled-p95
  `1.555691 > 1.478069`. Here `clip` passed its own gates, but the overall
  experiment still fails closed and is rejected.

**Acceptance verdict: Round 23 R1 is rejected / no-accept and rolled back.**
All correctness, checksum, repeat, validator, adapter, and order checks passed,
`clip` passed every target gate, and `rect` passed absolute/PR #88/ADR checks,
but `rect` own-pre incremental failed because the frozen clean rule left the
fresh-pre pool empty, `text` failed own-pre MoM/p95 and PR #88 p95 descriptive
bound, and ADR full gate failed `rounded` and `transform` in every report. Per
spec, any target or non-target gate failure reverts production/tests completely
to fresh `origin/main` and lands only a docs-only rejection record. The branch
contains only this section; candidate commit `03cb84e...` is off-branch,
candidate commit `5a50e8e...` remains in the local object store, and no merge
is performed by this worker.

No hardware-GPU, competitor-parity/superiority, quiet-host, measured-`presentMs`,
physical-desktop/device L3, ADR-0084 gate-pass, performance-promotion, or
CPUI-beating claim is made. No CPUI rerun, pin change, or CPUI claim occurred;
PR #168 descriptive CPUI context is only: rect Sun `0.567378/0.766182` vs CPUI
`0.124197/0.153202`; rounded Sun `4.853615/5.159823` vs CPUI
`1.169793/1.265489`; clip Sun `1.435097/1.556912` vs CPUI
`0.193520/0.274119`, on a non-quiet host. Any correct bounded result would be
matched rect/clip incremental Sun/Skia evidence only, never parity or
superiority; here no timing acceptance exists.

Explicit unknowns remain: host noise versus code-layout attribution; audit
counters are unchanged-source deterministic counts rather than fresh profiling;
native architectures other than this x86_64 host were not runtime-executed;
LLVM was check-only; `wasm-gc`/`js`/`wasm` compiled and ran only the
pure-MoonBit fallback, not the native kernel; Android manual proof builds/device
runs were not executed here (only link obligations and native-stub assertions);
balanced power mode was recorded as requested/observed; CI state is reported
honestly in the PR body rather than claimed passed; item 610 remains
`in_progress`.

## Round 24 R1: keyed reuse of translucent rect opaque-destination table
(Candidate 2, rejected, rolled back)

Round 24 R1 implemented one bounded byte-exact counter-reduction candidate
from the rect/clip attribution audit
`/tmp/sun-cpu-rect-clip-attribution.md` (SHA-256
`0ed68389f7abb8a1f92418e4e816bc6ef9017467842f74015d30991596a62c5f`),
Candidate 2: reuse the translucent opaque-destination blend table across
identical rect fills. The candidate adds a per-`Pixmap` cache for the existing
768-entry opaque-destination SourceOver table in `Pixmap::blend_rect_solid`,
keyed by all four exact source RGBA bytes (`r`, `g`, `b`, `a`). It rebuilds
only on key mismatch and preserves the existing pixel formula, fast paths,
fallbacks, eligibility, and dirty-region logic. Pre-timing correctness,
checksum, differential, repeat, and counter gates all passed, but the fresh
paired timing failed closed: the `rect` target own-pre incremental and absolute
ceilings failed, PR #88 p95 failed, and non-target `rounded`, `text`, and
`clip` PR #88 p95 ceilings failed. The outcome is a docs-only rejection /
no-accept record; production and tests were reverted completely to fresh
`origin/main`, and the candidate remains detached in the local object store and
`/tmp/r24-r1/candidate.diff`, not on the delivery branch.

### Fresh base, candidate identity, and delivery hygiene

Fresh `origin/main` was fetched and verified before editing, before the timing
predeclaration, and again after timing at exactly
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`. The candidate production/test
commit is `e823de47f0007f0108d99322dfc220471e8dd472` (`perf(cpu): reuse
translucent rect opaque-destination table`, parent `acc9bb467b...`, two files,
`+293/-12`): `moui_sun/graphics/pixmap.mbt` and the new
`moui_sun/graphics/pixmap_opaque_table_wbtest.mbt`. The retained candidate diff
`/tmp/r24-r1/candidate.diff` is 350 lines / 13,303 bytes with SHA-256
`dd46666e9b975b3e79e27de0e39287453e2c501a6103f4ed84c1f7d659d7ccba`; it equals
the candidate commit tree diff against `acc9bb467b...`.

The implementation uses the least invasive keyed Pixmap accessor variant.
`Pixmap` gains a private 773-byte per-pixmap cache: 768 table bytes plus four
source-key bytes (`r`, `g`, `b`, `a`) and one validity byte. `Pixmap::new` and
`Pixmap::copy` start with an empty cache, so there is no cross-Pixmap or
copy-inherited reuse. Before the `sa == 255` opaque branch and the `sa == 0`
branch return unchanged, `blend_rect_solid` computes `sr`, `sg`, `sb`, `sa`,
and `inv_sa`; for translucent calls it obtains the table through
`opaque_table_for(color)`. That accessor returns the cached table only when
the validity byte is set and all four key bytes match exactly; otherwise it
rebuilds all three 256-entry channels with the original
`clamp_byte((src*sa + dst*inv_sa + 127)/255)` loop, stores the four key bytes
and validity byte, and returns the table. `blend_rect_solid` keeps the same
opaque-destination lookup loop (`pixels[idx]`, `256 + g`, `512 + b`), the same
general Porter-Duff formula for non-opaque destinations, and the same bounds
and dirty-region behavior. No pixel formula, SIMD, kernel, coverage, geometry,
sqrt, normalization, scene, baseline, expected-checksum, shader, or
non-SourceOver path changed; `fill_span_shape` and Candidate 1's `SunSolidLerp`
path were untouched.

The deterministic counters come from disposable audit instrumentation copies
under `/tmp/r24-r1/counter-base-wt` and `/tmp/r24-r1/counter-candidate-wt`
(not production and not delivery content). For `rect`, base builds `21`
tables, performs `16,128` divisions, writes `65,856` opaque-destination
pixels, and performs `197,568` lookups; candidate builds `1` table, performs
`768` divisions, and keeps `65,856` destination pixels and `197,568` lookups
unchanged, with checksum `fnv1a32:1441775045` and zero unsupported commands
on both. For untouched `clip`, base and candidate counters are identical:
rect-cache counters all `0`; existing solid-Lerp table builds `72`, divisions
`55,296`; `fill_solid_span_row` rows `1,560`, opaque pixels `180,960`,
lookups `542,880`; checksum `fnv1a32:753448133` and zero unsupported commands
on both. These are deterministic unchanged-source/audit counts rather than
fresh profiling of the candidate.

### Pre-timing correctness, build, and checksum gates

All correctness gates were run at candidate head `e823de47...` before any
timed launch and passed:

- `moon fmt --check` exited 0 (567 tasks, now up to date).
- `moon check --target native` finished with 0 errors and `194` pre-existing
  warnings, matching the recorded native warning baseline; portable `wasm-gc`,
  `js`, and `wasm` checks each finished with 0 errors and `60` pre-existing
  warnings.
- Focused native `moui_sun/graphics` suites passed `719/719` debug and
  `719/719` release. Fresh-base focused release measured `713/713`, not the
  task-cited `725/725`; the candidate adds six white-box tests
  (`713 + 6 = 719`).
- `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt` passed `20/20`
  debug and `20/20` release.
- Broad native suites passed `1111/1111` debug and `1111/1111` release. Fresh
  base broad release measured `1105/1105`, not the task-cited `1135/1135`;
  the candidate adds the same six tests (`1105 + 6 = 1111`). Individual
  release suites passed renderer `228/228`, text `178/178`, golden `4/4`,
  host `9/9`, `tests/host_adapter` `4/4` (`13/13` combined host-adapter),
  and GLES `21/21` with explicit EGL-display SKIP lines.
- Portable graphics fallback suites passed `682/682` each for `wasm-gc`, `js`,
  and `wasm`, with the six added tests; fresh-base `wasm-gc` measured
  `676/676`.
- Android native host JVM proof stub assertions passed `5/5` in Node. The
  task's `7/7` figure corresponds to R22's extra Android proof obligations;
  this candidate touches no Android proof files, and the fresh-tree assertion
  count was observed honestly as `5/5`.

The six new white-box tests in `pixmap_opaque_table_wbtest.mbt` verify:
repeated identical translucent rects reuse one table build (a sentinel entry
survives repeats, so the first build is `1` and later calls rebuild `0`
times); different RGB colors and distinct alpha bytes (`191` vs `192`)
rebuild; every 768-byte table entry matches an independent original per-call
reference for nine source colors including boundary and adjacent alpha bytes;
non-opaque destinations using 256 alpha bytes x 256 varying RGBA byte samples
per source match `Color::blend_over` byte-for-byte while opaque rows use the
cache; the `sa == 255` opaque branch and `sa == 0` branch are unchanged and
never populate the table cache; `copy` and an independent `Pixmap` start empty
and stay isolated; and cached rect fills preserve clipped dirty bounds and
bytes, including the translucent clipped case.

Two standalone Sun `cpu_bench` checksum runs (`--warmup 1 --samples 7
--iterations 1`, native `--release`) validated nine scenes at 512x512 with
seven samples, repeated identically, and had zero unsupported commands. Paired
reports repeated the same Sun and Skia checksums identically (eight reports x
nine scenes per side), with zero unsupported commands and `correctnessGate:
passed` for every scene. No new expected checksum was hard-coded.

The repeated checksums were:

| scene | Sun checksum | Skia checksum |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

Logs and raw outputs are retained under `/tmp/r24-r1/` (`fmt-check.log`,
`check-native.log`, `check-wasm-gc.log`, `check-js.log`, `check-wasm.log`,
`focused-debug.log`, `focused-release.log`, `broad-native.log`,
`broad-native-release.log`, `source-over-debug.log`,
`source-over-release.log`, `graphics-wasm-gc.log`, `graphics-js.log`,
`graphics-wasm.log`, `renderer.log`, `text.log`, `golden.log`,
`host-adapter.log`, `gles.log`, `android-stubs.log`, `sun-checksum-1/2.*`,
and `sun-checksum-validate-*.log`).

### Fresh paired timing protocol and facts

`/tmp/r24-r1/timing-predeclaration.md` (SHA-256
`83f5549970553898376ed830831d22ff080207aa85193b59e948d2dfd3a2144e`) was
written before the first timed launch (declared `2027-01-01T13:28:09Z`; first
run began `13:28:59Z`) and froze fresh base `acc9bb467b...`, candidate
`e823de47...`, both measurement worktrees, harness/validator/pinned-Skia
hashes, protocol, alternating order, host facts, exclusion rule, PR #88
basis/ceilings, and retention paths. Measurement worktrees were detached
fresh-base `/tmp/r24-r1/pre-wt` at `acc9bb467b...` and candidate
`/tmp/r24-r1/post-wt` at `e823de47...`; neither is the delivery branch.

Base `benchmarks/paired/lab/run-paired.mjs` SHA-256 was
`760e17e0c037aee3a1577371a5dfb50e640502ec88367ca0e762e62f07d0cd43`. The exact
retained `/tmp/r22-r1/order-toggle.patch` SHA-256
`b0431055ad49c627acaefd54dc812cd3628b9bb703ea2e57af71a0e835999d0c` was applied
only in both temporary measurement worktrees; patched harness SHA-256 in both
was `dc84befa5d2f9c193c26003d0cd0a78e7df5521927e567abd2ddc522b01c10ee`,
matching the R22/R23 predeclaration. The patch selects zero-based round order
through `PAIRED_ORDER=skia-first`; it never enters committed content and was
reverted in both measurement worktrees before this docs record was committed.
Validator `benchmarks/paired/lab/validate-paired.mjs` SHA-256
`cc13d772ca414e878cfbe9ef83697661c2b7e90b5394d8bb187426c953a44608` ran on every
report. Pinned Skia package `dev-6d73578a36` at commit
`6d73578a36506d10bc044e920cc71037982e481d`; the adapter was built in both
measurement worktrees and its binary SHA-256
`86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e` was verified
in both and in every report. Every report passed the pinned validator with
`status=measured gate=fail`, and `presentMs` was null/unmeasured on both Sun
and Skia in all eight reports.

Protocol was frozen as warmup `1`, samples `7`, iterations `1`, rounds `1` per
report, fixed 512x512, scale `1`, native `--release`. Four fresh pre reports
(`pre/1..4`) and four fresh post reports (`post/1..4`) each contributed one
paired Sun/Skia round, giving 28 raw samples per scene per side per phase.
Declared and observed order matched exactly: `pre/1` Sun-first, `pre/2`
Skia-first, `pre/3` Sun-first, `pre/4` Skia-first, `post/1` Sun-first, `post/2`
Skia-first, `post/3` Sun-first, `post/4` Skia-first. Reports, paired Markdown,
raw sample pools, runner/validator logs, host snapshots/streams, analyzer, and
predeclaration are retained under `/tmp/r24-r1/` (`paired/pre/1..4.*`,
`paired/post/1..4.*`, `validate/`, `load/`, `analysis.json`, `analysis.txt`).

### PR #88 committed-evidence baseline derivation

Derived from committed PR #88 evidence, not stale docs labels:

- `benchmarks/paired/evidence/2026-12-30-paired.json` SHA-256
  `92294d29351c2535a6db74ffc5283dd996a3f64e20143111b32cda85b41fd02d`: Sun
  `rect` run median `0.664068`, run p95 `0.724605`.
- `benchmarks/paired/evidence/2026-12-30-paired-run2.json` SHA-256
  `f275dd23af042771f6004d1a919e2b48232be18f8e889b03ffb256ee37cbcfdd`: Sun
  `rect` run median `0.656462`, run p95 `0.75544`.
- Pooled 14-sample Sun `rect` MoM is the median of the two run medians:
  `median([0.664068, 0.656462]) = 0.660265`. Pooled 14-sample p95 is nearest-rank
  over the sorted 14 raw samples; rank `ceil(0.95 * 14) = 14`, so pooled p95 =
  `0.75544` (the two committed per-run p95s are `0.724605` / `0.75544`). The
  PR #88-derived incremental ceilings at `0.95x` are `rect` MoM
  `0.95 * 0.660265 = 0.62725175` recorded as `0.627252`, and p95
  `0.95 * 0.75544 = 0.717668`.
- The same committed-evidence pooling gives non-target pooled 14-sample
  baselines (MoM / p95): `rounded` `4.678687 / 6.318669`, `gradient`
  `9.1986125 / 9.482698`, `shadow` `8.2760875 / 8.610924`, `text`
  `0.859387 / 1.021940`, `image` `6.1597385 / 6.473753`, `clip`
  `1.432965 / 1.555862`, `transform` `4.2711385 / 4.638011`, `layer`
  `8.614364 / 9.548191`; their PR #88 `+5%` ceilings are `4.91262135 /
  6.63460245`, `9.658543125 / 9.9568329`, `8.689891875 / 9.0414702`,
  `0.90235635 / 1.073037`, `6.467725425 / 6.79744065`,
  `1.50461325 / 1.6336551`, `4.484695425 / 4.86991155`, and
  `9.0450822 / 10.02560055`, respectively.
- Retained absolute fresh ceilings (fresh PR #158 clean pool, frozen in the
  R22/R23 predeclaration and unchanged here): `rect` MoM `0.510165`, p95
  `0.602383`, absolute ADR-derived `rect` p95 `1.070372`.

### Clean-pool rule, exclusions, and Sun pools

The frozen R22/R23 exclusion rule excludes a Sun scene-run from the clean pool
only if that run's scene median (median of seven samples) exceeds `1.3x` the
combined eight-run batch median for that scene (median of the eight per-run
scene medians across pre+post); raw pools keep every run and sample, Skia
keeps every run, and no post-hoc exclusion, report deletion, or rule
relaxation was permitted. Combined batch medians and `1.3x` thresholds were:

| scene | batch median | threshold |
| --- | ---: | ---: |
| `rect` | `0.575087` | `0.7476131` |
| `rounded` | `4.9776575` | `6.47095475` |
| `gradient` | `6.944995` | `9.0284935` |
| `shadow` | `8.3326685` | `10.83246905` |
| `text` | `0.8513575` | `1.10676475` |
| `image` | `6.019996` | `7.8259948` |
| `clip` | `1.5189255` | `1.97460315` |
| `transform` | `4.241758` | `5.5142854` |
| `layer` | `5.7748565` | `7.50731345` |

No Sun scene-run was excluded: `excludedRuns=[]` across all 72 scene-runs, and
raw pools equal clean pools for every scene. For `rect`, run medians were
`pre1 0.545544`, `pre2 0.539343`, `pre3 0.557696`, `pre4 0.568213`, `post1
0.676441`, `post2 0.585197`, `post3 0.581961`, `post4 0.649623`; none exceeds
the `0.7476131` threshold (ratios `0.948629x`, `0.937846x`, `0.969759x`,
`0.988047x`, `1.176241x`, `1.017580x`, `1.011953x`, `1.129608x`), so the
fresh-pre `rect` clean pool is non-empty (4 runs / 28 samples).

Raw and clean Sun pooled MoM / p95 (ms, runs / samples):

| Scene | Pre raw = pre clean | Post raw = post clean |
| --- | ---: | ---: |
| `rect` | `0.551620 / 0.644468` (4/28) | `0.617410 / 0.728906` (4/28) |
| `rounded` | `4.9776575 / 5.200811` (4/28) | `5.039030 / 5.570631` (4/28) |
| `gradient` | `6.915234 / 7.150756` (4/28) | `7.088951 / 7.321516` (4/28) |
| `shadow` | `8.350398 / 8.554013` (4/28) | `8.320906 / 8.870624` (4/28) |
| `text` | `0.851357 / 1.088996` (4/28) | `0.855395 / 1.080744` (4/28) |
| `image` | `6.045298 / 6.660585` (4/28) | `5.972613 / 6.415707` (4/28) |
| `clip` | `1.556170 / 1.702878` (4/28) | `1.484106 / 1.677067` (4/28) |
| `transform` | `4.261322 / 4.710538` (4/28) | `4.183583 / 4.617017` (4/28) |
| `layer` | `5.774857 / 6.197762` (4/28) | `5.865570 / 6.131007` (4/28) |

Skia pooled MoM / p95 (ms, 4 runs / 28 samples) and matched post clean
Sun/Skia p95:

| Scene | Pre Skia | Post Skia | Post Sun/Skia p95 | ADR scene |
| --- | ---: | ---: | ---: | --- |
| `rect` | `0.559464 / 0.981697` | `0.558846 / 0.898420` | `0.811320x` | pass |
| `rounded` | `2.026065 / 2.117505` | `1.994433 / 2.136407` | `2.607476x` | fail |
| `gradient` | `5.950102 / 6.300308` | `5.876788 / 7.533794` | `0.971823x` | pass |
| `shadow` | `29.344251 / 31.445880` | `29.101793 / 29.759192` | `0.298080x` | pass |
| `text` | `1.065405 / 1.145661` | `1.050800 / 1.074226` | `1.006068x` | pass |
| `image` | `6.165614 / 6.234260` | `5.952294 / 6.355835` | `1.009420x` | pass |
| `clip` | `1.472008 / 1.800773` | `1.434804 / 1.516535` | `1.105854x` | fail |
| `transform` | `1.546625 / 1.612765` | `1.510794 / 1.571215` | `2.938501x` | fail |
| `layer` | `6.417274 / 6.971261` | `6.195715 / 6.485849` | `0.945290x` | pass |

### Gate verdict

Analyzer report, scene, repeat, order, and validator checks were all true; the
overall verdict was `fail` with `targets=false` and `nonTargets=false`.

`rect` is the only target scene. Post clean `0.617410 / 0.728906` versus fresh
pre clean `0.551620 / 0.644468` gave own-pre ceilings `0.524039 / 0.612245`
and ratios `1.119267x / 1.131020x`, both exceeding `1.0x` and failing the
incremental bound; the retained absolute fresh ceilings `0.510165 / 0.602383`
also failed. PR #88 MoM passed (`0.617410 <= 0.627252`) but PR #88 p95 failed
(`0.728906 > 0.717668`). The matched-Skia ADR ratio passed
(`0.728906 / 0.898420 = 0.811320x <= 1.1x`) and the absolute ADR ceiling passed
(`0.728906 <= 1.070372`). Target check booleans were `ownPreMom=false`,
`ownPreP95=false`, `absoluteFreshMom=false`, `absoluteFreshP95=false`,
`pr88Mom=true`, `pr88P95=false`, `adrRatio=true`, `adrAbsolute=true`, so the
`rect` target pass is false.

Non-target own-pre `+5%` MoM/p95 and PR #88 `+5%` MoM/p95 comparisons:

| Scene | Post MoM | Own-pre MoM ceiling | Post p95 | Own-pre p95 ceiling | PR #88 MoM ceiling | PR #88 p95 ceiling | Gate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `rounded` | `5.039030` | `5.226540` | `5.570631` | `5.460852` | `4.912621` | `6.634602` | **fail** |
| `gradient` | `7.088951` | `7.260996` | `7.321516` | `7.508294` | `9.658543` | `9.956833` | pass |
| `shadow` | `8.320906` | `8.767918` | `8.870624` | `8.981714` | `8.689892` | `9.041470` | pass |
| `text` | `0.855395` | `0.893925` | `1.080744` | `1.143446` | `0.902356` | `1.073037` | **fail** |
| `image` | `5.972613` | `6.347563` | `6.415707` | `6.993614` | `6.467725` | `6.797441` | pass |
| `clip` | `1.484106` | `1.633979` | `1.677067` | `1.788022` | `1.504613` | `1.633655` | **fail** |
| `transform` | `4.183583` | `4.474388` | `4.617017` | `4.946065` | `4.484695` | `4.869912` | pass |
| `layer` | `5.865570` | `6.063599` | `6.131007` | `6.507650` | `9.045082` | `10.025601` | pass |

`rounded` passed own-pre MoM (`1.012330x`, `5.039030 <= 5.226540`) but failed
own-pre p95 (`1.071108x`, `5.570631 > 5.460852`) and PR #88 MoM
(`1.077018x`, `5.039030 > 4.912621`), while PR #88 p95 passed (`0.881615x`).
`gradient` passed all four (`1.025121x / 1.023880x` own-pre; `0.770654x /
0.772092x` PR #88); `shadow` passed all four (`0.996468x / 1.037013x`;
`1.005415x / 1.030159x`); `text` passed own-pre MoM/p95 (`1.004743x /
0.992422x`) and PR #88 MoM (`0.995355x`) but failed PR #88 p95 (`1.057542x`,
`1.080744 > 1.073037`); `image` passed all four (`0.987977x / 0.963235x`;
`0.969621x / 0.991034x`); `clip` passed own-pre MoM/p95 (`0.953691x /
0.984843x`) and PR #88 MoM (`1.035689x`) but failed PR #88 p95 (`1.077902x`,
`1.677067 > 1.633655`); `transform` passed all four (`0.981757x / 0.980146x`;
`0.979501x / 0.995473x`); `layer` passed all four (`1.015708x / 0.989229x`;
`0.680906x / 0.642112x`). Improvements count as pass.

ADR 0084 full gate status was `fail` in every report because matched post
pooled p95 ratios exceeded `1.1x` for `rounded` (`2.607476x`), `clip`
(`1.105854x`), and `transform` (`2.938501x`); the matched `rect` ratio passed
(`0.811320x`). These ADR pooled ratios are descriptive and were not substituted
for the own-pre guardrails; no ADR 0084 full-gate pass is claimed.

Untouched scenes did not regress uniformly: `rounded` own-pre p95 was
`1.071108x`, `text` PR #88 p95 was `1.057542x`, and `clip` PR #88 p95 was
`1.077902x`, while `gradient` (`1.025121x / 1.023880x`), `shadow`
(`0.996468x / 1.037013x`), `image` (`0.987977x / 0.963235x`), `transform`
(`0.981757x / 0.980146x`), and `layer` (`1.015708x / 0.989229x`) were mixed
or improved. All four post `rect` run medians exceeded all four pre `rect` run
medians, while untouched scenes were mixed. The uniform-contamination clause
is therefore not invoked; the timing result is fail-closed rejection /
no-accept, not a contamination-only claim or an unexplained failure blame.

### Host load and noise disclosure

Collection window was `2027-01-01T13:28:59Z` through `13:30:28Z`
(`21:28:59-21:30:28` Asia/Shanghai). Host facts were Linux x86_64,
`6.8.0-147-generic`, 32 vCPUs, CPU `Intel Xeon Gold 5218 at 2.30 GHz`, GPU
`none`, balanced power mode recorded as requested/observed. The predeclaration
host snapshot at `13:18:53Z` recorded load `1.38/1.38/1.52` and uptime 63 days
23h28m. The host was not quiet and no quiet-host claim is made.

Before, during-early, during-late, and after snapshots of UTC/Shanghai time,
load average, uptime, top processes including unrelated `census.exe`, plus a
0.5 s load stream were retained for every run under `/tmp/r24-r1/load/`.
Snapshot load1 values and stream load1 ranges were:

| Report | Snapshot load1 before / early-late / after | Stream load1 range |
| --- | --- | ---: |
| `pre/1` | `1.07 / 1.07-1.07 / 2.17` | `1.07-2.17` |
| `pre/2` | `2.17 / 2.17-2.17 / 2.07` | `2.17` |
| `pre/3` | `2.07 / 2.07-2.07 / 2.07` | `2.07` |
| `pre/4` | `2.07 / 2.07-2.07 / 2.07` | `2.07` |
| `post/1` | `2.07 / 2.07-2.07 / 2.83` | `2.07-2.83` |
| `post/2` | `2.83 / 2.83-2.83 / 2.83` | `2.83` |
| `post/3` | `2.83 / 2.84-2.84 / 2.84` | `2.83-2.84` |
| `post/4` | `2.84 / 2.84-2.84 / 2.84` | `2.84` |

Full load triples ranged about `1.07-2.84 / 1.23-1.77 / 1.38-1.56`.
Persistent unrelated `census.exe` (pid 3976267) consumed `99.9%` of one core
throughout every timed snapshot, including before, early, late, and after each
of the eight reports; defunct `qemu-system-x86` cumulative CPU was about
`37.7%`, `MainThread` about `14.2%`, `magpie` about `6.7%`, `orca-agents` about
`1.4%`, `gh`/`esbuild`/`codex`/`zsh`/`claude` processes about `0.2-2.7%`, and
own build/timing processes (`moonc`, `moon`, `cpu_bench`, `skia_bench`,
`node`) appeared during runs as expected. No unrelated process was killed or
altered; load was disclosed rather than corrected, and phase load drift
(pre1/post1 build prep raised load after samples) remains disclosed. No
quiet-host or candidate-only attribution claim is made.

### Rejected-ledger comparison and non-claim boundaries

- This candidate is a bounded reuse of the existing Round 8
  `Pixmap::blend_rect_solid` opaque-destination table, not a new pixel formula
  or kernel. It builds the same 768 bytes from the same four source bytes and
  only caches them per Pixmap; per-pixel lookups and divisions-per-build remain
  unchanged in kind (`21` builds -> `1`, `16,128` divisions -> `768`), and
  `clip` counters are identical.
- It is distinct from the rejected PR #146 R1 scalar rounded solid-LUT kernel
  `ea546c93...` (rounded-targeted lookup offload; `97.7%` lookup reduction for
  about `10.7%` p95 improvement, ADR rounded `2.121963x` and PR #88 MoM
  ceiling failed) and from the rejected PR #160 R2 analytic rounded coverage
  planner `f04ba718...` (coverage/geometry planner that regressed rounded and
  non-target transform/layer guardrails). This candidate touches no coverage
  planner, geometry, sampled coverage, sqrt, normalization, or rounded-targeted
  code.
- It is distinct from PR #167 R21 R1 rounded full native sampled-coverage +
  solid-LUT kernel `37539cb4...` (sampled coverage and rounded kernel) and
  from PR #163 T2 rotated-linear row kernel and T1/T3/T4/G1/L1/G2/cache phases.
  It also differs from PR #157 clip Phase 2 cache, which failed its PR #88
  pooled-p95 ceiling (`1.555691 > 1.478069`): here `clip` has zero candidate
  counters and no clip cache change, and its guardrail failure is a PR #88 p95
  timing ceiling, not a clip code change.
- It is distinct from the retained R22 R1 exact SSE2 full-covered solid-blend
  kernel (PR #172 docs-only rejection record for R22; R23 R1 retime rejected
  on empty fresh-pre `rect` clean pool and `text` guardrail). That kernel used
  four-pixel SSE2 lanes and eliminated per-pixel lookups; this candidate keeps
  the scalar lookup loop and only reuses the table across identical rect
  calls. Here fresh-pre `rect` clean is non-empty (4/28), but `rect` own-pre
  MoM/p95, absolute fresh MoM/p95, and PR #88 p95 fail, and non-target
  `rounded`, `text`, and `clip` fail PR #88 p95 ceilings. The rejection is not
  attributed to host noise alone because untouched scenes did not regress
  uniformly.

**Acceptance verdict: Round 24 R1 is rejected / no-accept and rolled back.**
All correctness, checksum, repeat, differential, validator, adapter, and order
checks passed, but `rect` target gates failed closed: own-pre MoM/p95 ratios
`1.119267x / 1.131020x` exceeded the predeclared incremental ceilings, the
retained absolute fresh MoM/p95 ceilings failed, and PR #88 p95
`0.728906 > 0.717668` failed (PR #88 MoM passed). Non-target guardrails failed
on `rounded` (own-pre p95 and PR #88 MoM), `text` (PR #88 p95), and `clip`
(PR #88 p95); ADR 0084 pooled ratios failed `rounded`, `clip`, and `transform`.
Per spec, any target or non-target gate failure reverts production/tests
completely to fresh `origin/main` and lands only this docs-only record. The
branch carries only this new section, candidate commit `e823de47...` is
off-branch/detached, candidate diff `/tmp/r24-r1/candidate.diff` is retained
with SHA-256 `dd46666e...`, the temporary harness toggle patch was reverted in
both measurement worktrees and never committed, and no merge was performed by
this worker.

No CPUI rerun, pin change, or CPUI claim occurred; PR #168 CPUI facts are
descriptive context only: pooled 28-sample Sun `rect` `0.567378 / 0.766182`
vs CPUI `0.124197 / 0.153202`, and Sun `clip` `1.435097 / 1.556912` vs CPUI
`0.193520 / 0.274119`, on a non-quiet host. No CPUI-beating, parity,
superiority, promotion, hardware-GPU, quiet-host, measured-`presentMs`,
physical-desktop/device L3, ADR-0084 full gate-pass, competitor-ranking,
performance-promotion, or release claim is made. Performance and all
dimensions remain partial; no MoUI, version, pin, manifest, registry, tag,
release, CPU scene, baseline, expected-checksum, competitor-pin, historical
docs section, or other PR body was changed. Item 610 remains `in_progress`.

Explicit unknowns remain: host noise versus code-layout attribution for the
`rect` drift cannot be separated from retained evidence; deterministic audit
counters are unchanged-source/audit counts rather than fresh candidate
profiling; fresh-base focused/broad counts observed `713/713` and `1105/1105`
rather than task-cited `725/725` and `1135/1135`, and Android stub assertions
observed `5/5` rather than task-cited `7/7`; native architectures other than
this x86_64 host were not runtime-executed; LLVM was not run in this trial;
`wasm-gc`/`js`/`wasm` compiled and ran only the pure-MoonBit fallback, not a
native kernel; Android manual proof builds/device runs were not executed here
(only the fresh-tree native-stub assertions were checked); balanced power mode
was recorded as requested/observed; host contamination remains disclosed
rather than corrected; and CI state is reported honestly in the PR body rather
than claimed passed.

## Round 25 R1: retime of retained R22 R1 exact SSE2 solid-blend kernel with symmetric per-phase outlier exclusion (rejected, rolled back)

Round 25 R1 retimed exactly the retained Round 22 R1 exact SSE2
full-covered opaque-destination solid-blend candidate on fresh
`origin/main`, with no new production optimization. The only protocol
change from R22/R23/R24 was the predeclared symmetric per-phase outlier
rule described below. All correctness, checksum, validator, pinned-adapter,
and observed-order gates passed. Both target scenes (`rect` and `clip`)
passed every own-pre, absolute-fresh, PR #88-incremental, and matched-Skia
ADR target gate. The trial nevertheless failed closed because five
non-target scenes failed guardrails and the ADR nine-scene gate failed four
scenes. Production and tests were reverted completely; only this docs-only
rejection record remains. Item 610 remains `in_progress`.

### Scope and candidate hygiene

- Task `task_0efd77946558`, dispatch `ctx_7d36795b6ae4`, item `610`, worker
  session `orca_session_id:c9727f14-5bc2-44cd-bf1b-5536fe5f5419`; sole paired
  timing owner while active. No CPUI rerun, pin change, CPUI claim, or
  competitor timing beyond the pinned Skia paired baseline was performed.
- Fresh base: `origin/main` fetched and verified before editing and before
  delivery as `acc9bb467b2064b569204d518ddd2aa26f5c18e0`.
- Retained diff: `/tmp/r22-r1/candidate.diff`, 56,427 bytes, 12 files,
  SHA-256 `afeeb029265d562a5e92c43bb395906f7ec973852bd987f9162e31711808ac9c`.
  Retained candidate commit `5a50e8ea71fc183ce64022d09176a5298ba629bb` exists
  in the object store and its tree diff against `acc9bb467b...` is
  byte-identical to that retained diff.
- The diff passed `git apply --check` and `git apply` cleanly on fresh
  `origin/main`; the applied diff was byte-identical to the retained diff.
  A candidate commit `c172c21f1cbd44451871c901d76b0518f6bd2d84` was built on
  the delivery branch, parent `acc9bb467b...`, with no additional
  production/test edits beyond the retained candidate. Its 12 files were:
  `moui_sun/graphics/canvas_shape_coverage.mbt` (129 lines changed),
  `moui_sun/graphics/moon.pkg` (5), `moui_sun/graphics/pixmap.mbt` (9),
  new `solid_kernel.c` (327), `solid_kernel.mbt` (101),
  `solid_kernel_fallback.mbt` (50), `solid_kernel_native.mbt` (85),
  `solid_kernel_wbtest.mbt` (1129), and Android proof obligations in
  `scripts/android/README.md` (7),
  `scripts/android/android-proof-native-stubs.test.mjs` (44),
  `scripts/android/build.sh` (3), and
  `scripts/android/run-jvm-proof.sh` (3); `1851` insertions and `41`
  deletions total.
- After timing, the delivery branch was reset to fresh `origin/main`
  `acc9bb467b...`, removing the candidate commit from branch history. The
  candidate diff was exported to `/tmp/r25-r1/candidate.diff` with the same
  SHA-256 `afeeb029...`; `/tmp/r25-r1/post-wt` remains detached at the
  candidate commit for retained evidence. The production/test tree is clean
  at the base.
- No MoUI, version/pin/manifest/registry/tag/release, competitor pin/evidence,
  CPU scene, baseline checksum, historical benchmark section, other PR body,
  CI rerun/cancel, or merge was touched.

### Retained candidate summary (unchanged from R22/R23)

The candidate is a native SSE2 leaf blend kernel operating on four pixels per
vector iteration with a scalar tail. It computes the exact byte lerp
`clamp_byte((src_channel * weight + dst_channel * inverse + 127) / 255)` with
`weight = src_a`, `inverse = 255 - weight`, integer floor division, RGB order,
and untouched alpha bytes. Its 16-bit lane arithmetic was checked for
wraplessness (`<=65152 < 65535`), and `div255` `(x + 1 + (x >> 8)) >> 8` was
exhaustively compared over `0..65152`. Eligibility is operation-based, not
scene/dimension/color/benchmark-keyed: translucent solid SourceOver
full-covered rows with coverage 255 and opaque destination alpha 255, no row
pattern, finite bounds/clips, LUT-free weight/inverse/dimensions, no alias,
and a supported target. Failure returns false untouched and falls back to the
unchanged MoonBit path. Opaque `sa == 255` bulk blits, Source, nonopaque or
mixed destination alpha, partial coverage, patterns/gradients, and
general/fractional/rounded paths retain existing paths. Whole-operation
read-only preflight skips the identical table build only for proven eligible
rect or collapsed-uniform shapes with no fallback pixels; otherwise tables
are built byte-identically, and a defensive row decline uses the unchanged
scalar formula. Non-SSE2 native targets, wasm-gc/js/wasm, and Android stubs
stay on the pure-MoonBit fallback; LLVM was check-only.

Deterministic audit anchors (unchanged-source counts, not fresh candidate
profiling): `rect` has 21 translucent `FillRect` calls over `65,856`
opaque-destination pixels, `16,128` table-build divisions, `65,856 x 3`
lookups, and 43 opaque rects bulk-blitting `134,848` pixels; `clip` has 72
rounded shapes, `1,560` collapsed-uniform rows, `180,960` fringe-0 interior
pixels, `55,296` table-build divisions, and `180,960 x 3` lookups.

### Pre-timing correctness gates

All correctness gates were executed at the candidate head before any timed
paired launch, and all passed:

- `moon fmt --check`: passed.
- `moon check --target native`: 319 tasks, `0` errors, `194` pre-existing
  warnings. `wasm-gc`, `js`, `wasm`, and LLVM check targets each had `0`
  errors and `60` warnings (`wasm-gc` 65 tasks, `js` 12, `wasm` 17, LLVM 142);
  LLVM remained check-only.
- Focused native graphics suites: `725/725` debug and `725/725` release.
- `canvas_shape_source_over_wbtest`: `20/20` debug and `20/20` release.
- Broad native suite: `1135/1135` debug and `1135/1135` release. Renderer:
  `228/228`; text: `178/178`; golden: `4/4`; Sun renderer debug/release
  `150/150` each (additional suite). Platform-unavailable skips were recorded
  honestly (`platform font unavailable for svg text resolver`, no Metal
  device, no EGL display).
- Portable graphics suites on `wasm-gc`, `js`, and `wasm`: `676/676` each,
  exercising the pure-MoonBit fallback rather than the native kernel.
- Android proof native stubs (Node): `7/7` assertions, including every ABI's
  solid native stub compilation and host/Android stub declarations.
- Strict scalar C builds of `solid_kernel.c` at `-O0`, `-O2`, and Android with
  `-std=c11 -pedantic -Wall -Wextra -Werror -fno-fast-math -fwrapv
  -fno-strict-aliasing -ffp-contract=off` compiled successfully. Object and
  disassembly checks confirmed the SSE2 integer x86_64 path, no wider SIMD
  (`ymm`/`zmm`), no FMA, no floating conversions, and no fast-math; the
  Android compile contained no SSE2 operations and stayed on the scalar/stub
  route. Native release disassembly was checked as well.
- Two standalone Sun `tests/cpu_bench` runs (`512x512`, warmup 1, samples 7,
  iterations 1, native release, baseline compare) were validated by
  `tests/cpu_bench/validate_report.mjs` (`9 scenes, 512x512, 7 samples`).
  Both runs produced the exact required Sun checksums below with zero
  unsupported commands.
- Logs are retained under `/tmp/r25-r1/`: `fmt-check.log`,
  `check-native.log`, `check-wasm-gc.log`, `check-js.log`, `check-wasm.log`,
  `check-llvm.log`, `focused-debug.log`, `focused-release.log`,
  `broad-native.log`, `broad-native-release.log`, `renderer.log`,
  `golden.log`, `text.log`, `source-over-debug.log`,
  `source-over-release.log`, `sun-renderer-debug.log`,
  `sun-renderer-release.log`, `graphics-wasm-gc.log`, `graphics-js.log`,
  `graphics-wasm.log`, `android-stubs.log`, `compiler/`, and
  `sun-checksum-1/2.*`.

### Fresh paired timing protocol

- Predeclaration was written before the first timed launch at
  `2027-01-01T15:24:31Z` (`2027-01-01T23:24:31+08:00`) to
  `/tmp/r25-r1/timing-predeclaration.md` (SHA-256
  `679043ca1f8db44f06b7e88b511a4254368f35cf85500f64e175db003c599ff9`).
  It named the fresh base/candidate SHAs, measurement worktrees, harness and
  validator hashes, pinned Skia adapter hash, protocol, alternating order,
  host facts, PR #88 pooling derivation, revised exclusion rule, ceilings,
  gates, retention paths, and non-claims.
- Measurement worktrees: `/tmp/r25-r1/pre-wt` detached at exact
  `acc9bb467b...`; `/tmp/r25-r1/post-wt` detached at exact candidate
  `c172c21f...`. Both are temporary worktrees outside the delivery branch.
- Harness base SHA-256:
  `760e17e0c037aee3a1577371a5dfb50e640502ec88367ca0e762e62f07d0cd43`; the
  exact retained out-of-history order-toggle patch
  `/tmp/r22-r1/order-toggle.patch` SHA-256
  `b0431055ad49c627acaefd54dc812cd3628b9bb703ea2e57af71a0e835999d0c` was
  applied only in the two measurement worktrees and never committed. The
  patched harness SHA-256 was
  `dc84befa5d2f9c193c26003d0cd0a78e7df5521927e567abd2ddc522b01c10ee` in
  both worktrees. Validator SHA-256 was
  `cc13d772ca414e878cfbe9ef83697661c2b7e90b5394d8bb187426c953a44608` in
  both. Pinned Skia package `dev-6d73578a36` (commit
  `6d73578a36506d10bc044e920cc71037982e481d`) built adapter
  SHA-256 `86db112f1d041a7963530b62c93f6c9fce46d07308ddc086431b47c8cfe9c85e`
  in both worktrees and matched every report.
- Frozen protocol: warmup `1`, samples `7`, iterations `1`, rounds `1` per
  report, fixed `512x512`, scale `1`, native `--release`. Four fresh pre
  reports (`pre/1..4`) and four fresh post reports (`post/1..4`), each one
  paired Sun/Skia round; 28 raw samples per scene per side per phase. All
  eight reports, raw logs, raw sample pools, load records, and validator
  logs were retained; none was deleted.
- Declared order, starting Sun-first and strictly alternating: `pre/1`
  Sun-first, `pre/2` Skia-first, `pre/3` Sun-first, `pre/4` Skia-first,
  `post/1` Sun-first, `post/2` Skia-first, `post/3` Sun-first, `post/4`
  Skia-first. The 0.02 s load/order watcher observed the declared first
  process/report in all eight runs (`pre/1` Sun, `pre/2` Skia, `pre/3` Sun,
  `pre/4` Skia, `post/1` Sun, `post/2` Skia, `post/3` Sun, `post/4` Skia);
  analyzer order checks passed all eight entries.
- Every report validated (`paired report valid`, `status=measured`,
  `gate=fail`) with the pinned validator; pinned adapter SHA and
  `presentMs` null/unmeasured on both Sun and Skia were verified in every
  report. Sun pre identity was `acc9bb467b...`, post identity was
  `c172c21f...`; Skia identity stayed pinned `6d73578a36...`.
- Nine Sun checksums and nine paired Skia checksums were repeat-identical
  across all eight reports (72 observations per side; one unique checksum
  per side-scene, zero unsupported commands in every scene/report). Both
  standalone Sun repeat runs matched the required nine checksums and
  baseline comparison validation. No new expected checksum was hard-coded.

| Scene | Sun checksum (required; repeated) | Skia checksum (`skia-fnv1a32`; repeated, unchanged) |
| --- | --- | --- |
| `rect` | `fnv1a32:1441775045` | `skia-fnv1a32:1614474181` |
| `rounded` | `fnv1a32:4159197229` | `skia-fnv1a32:3405860623` |
| `gradient` | `fnv1a32:1248592228` | `skia-fnv1a32:2385483372` |
| `shadow` | `fnv1a32:1010380470` | `skia-fnv1a32:3664301760` |
| `text` | `fnv1a32:3370805912` | `skia-fnv1a32:2202395925` |
| `image` | `fnv1a32:2153114261` | `skia-fnv1a32:3884442885` |
| `clip` | `fnv1a32:753448133` | `skia-fnv1a32:1201394245` |
| `transform` | `fnv1a32:1044765007` | `skia-fnv1a32:2190809700` |
| `layer` | `fnv1a32:1582491690` | `skia-fnv1a32:2336061255` |

### Revised symmetric per-phase exclusion (only protocol change)

For each phase (`pre` or `post`) and scene independently, the phase-local
batch median is the median of that phase's four Sun run medians (each run
median is the median of its seven raw samples for that scene). If the unique
highest run median exceeds `1.3x` that phase-local median, only that single
unique highest run is excluded from that phase's clean pool; a tied highest
or no run above the threshold excludes none. Raw pools always retain all
four runs/28 samples, Skia retains every run, and at most one run per
phase/scene is excluded, so every clean pool retains at least three runs.
Clean Sun MoM is the median of retained run medians; clean pooled p95 is
nearest-rank over retained raw samples. No combined-batch rule, post-hoc
exclusion, favorable-result selection, report deletion, or rule relaxation
was used. No clean pool emptied.

All phase-local medians, thresholds, highest ratios, and exclusion decisions
(six-decimal display; exact floating values are in
`/tmp/r25-r1/analysis.json`):

| Phase | Scene | Phase-local batch median | Threshold (`1.3x`) | Unique highest run median | Highest / median | Highest count | Excluded run |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `pre` | `rect` | 0.573371 | 0.745383 | 0.968760 | 1.689585x | 1 | `pre/3` |
| `pre` | `rounded` | 4.966668 | 6.456668 | 8.941762 | 1.800354x | 1 | `pre/3` |
| `pre` | `gradient` | 6.870980 | 8.932273 | 7.076804 | 1.029956x | 1 | none |
| `pre` | `shadow` | 8.233313 | 10.703306 | 8.750390 | 1.062803x | 1 | none |
| `pre` | `text` | 0.881915 | 1.146489 | 0.938164 | 1.063781x | 1 | none |
| `pre` | `image` | 6.250011 | 8.125014 | 6.361166 | 1.017785x | 1 | none |
| `pre` | `clip` | 1.569345 | 2.040148 | 1.630711 | 1.039103x | 1 | none |
| `pre` | `transform` | 4.289297 | 5.576087 | 4.487702 | 1.046256x | 1 | none |
| `pre` | `layer` | 5.831127 | 7.580465 | 5.911802 | 1.013835x | 1 | none |
| `post` | `rect` | 0.286343 | 0.372247 | 0.334852 | 1.169407x | 1 | none |
| `post` | `rounded` | 4.667877 | 6.068239 | 4.808309 | 1.030085x | 1 | none |
| `post` | `gradient` | 6.963818 | 9.052963 | 7.198338 | 1.033677x | 1 | none |
| `post` | `shadow` | 8.466347 | 11.006252 | 13.750043 | 1.624082x | 1 | `post/3` |
| `post` | `text` | 0.927320 | 1.205516 | 0.971031 | 1.047137x | 1 | none |
| `post` | `image` | 6.163661 | 8.012759 | 6.418324 | 1.041317x | 1 | none |
| `post` | `clip` | 0.942162 | 1.224811 | 0.970062 | 1.029613x | 1 | none |
| `post` | `transform` | 4.043610 | 5.256692 | 4.168862 | 1.030975x | 1 | none |
| `post` | `layer` | 5.770656 | 7.501853 | 6.353432 | 1.100990x | 1 | none |

Excluded runs were exactly: `pre/3 rect` (run median 0.968760, ratio
1.689585x), `pre/3 rounded` (8.941762, 1.800354x), and `post/3 shadow`
(13.750043, 1.624082x); every exclusion was a single unique highest above
`1.3x`. Consequently clean pools retain 3 runs/21 samples for `pre rect`,
`pre rounded`, and `post shadow`; all other clean pools retain 4 runs/28
samples.

### Raw and clean pools (ms, Sun MoM/p95 with runs/samples; Skia retains all)

| Phase | Scene | Sun raw MoM/p95 (runs/samples) | Sun clean MoM/p95 (runs/samples) | Skia raw = clean MoM/p95 (4/28) |
| --- | --- | --- | --- | --- |
| `pre` | `rect` | 0.573371/0.971610 (4/28) | 0.569660/0.647755 (3/21) | 0.551986/0.951273 |
| `pre` | `rounded` | 4.966668/8.959112 (4/28) | 4.917759/5.078380 (3/21) | 2.073910/2.151442 |
| `pre` | `gradient` | 6.870980/7.357833 (4/28) | 6.870980/7.357833 (4/28) | 6.028400/6.303069 |
| `pre` | `shadow` | 8.233313/8.868547 (4/28) | 8.233313/8.868547 (4/28) | 29.120095/29.725839 |
| `pre` | `text` | 0.881915/1.083924 (4/28) | 0.881915/1.083924 (4/28) | 1.051694/1.099168 |
| `pre` | `image` | 6.250011/6.644439 (4/28) | 6.250011/6.644439 (4/28) | 6.152832/6.311814 |
| `pre` | `clip` | 1.569345/1.711276 (4/28) | 1.569345/1.711276 (4/28) | 1.439128/1.500374 |
| `pre` | `transform` | 4.289297/4.678340 (4/28) | 4.289297/4.678340 (4/28) | 1.505362/1.563178 |
| `pre` | `layer` | 5.831127/6.354539 (4/28) | 5.831127/6.354539 (4/28) | 6.405116/6.542416 |
| `post` | `rect` | 0.286343/0.361775 (4/28) | 0.286343/0.361775 (4/28) | 0.575058/1.041648 |
| `post` | `rounded` | 4.667877/5.460837 (4/28) | 4.667877/5.460837 (4/28) | 2.073485/3.533824 |
| `post` | `gradient` | 6.963818/8.481232 (4/28) | 6.963818/8.481232 (4/28) | 5.938658/6.139686 |
| `post` | `shadow` | 8.466347/14.573711 (4/28) | 8.463256/8.600101 (3/21) | 29.500304/30.231372 |
| `post` | `text` | 0.927320/1.103941 (4/28) | 0.927320/1.103941 (4/28) | 1.061230/1.121180 |
| `post` | `image` | 6.163661/9.003554 (4/28) | 6.163661/9.003554 (4/28) | 6.198553/6.355545 |
| `post` | `clip` | 0.942162/1.000763 (4/28) | 0.942162/1.000763 (4/28) | 1.494268/1.544605 |
| `post` | `transform` | 4.043610/4.197843 (4/28) | 4.043610/4.197843 (4/28) | 1.557297/1.656672 |
| `post` | `layer` | 5.770656/7.069380 (4/28) | 5.770656/7.069380 (4/28) | 6.421385/7.150509 |

### Target gates

PR #88 committed-evidence pooling derivation was verified from
`benchmarks/paired/evidence/2026-12-30-paired.json` SHA-256
`92294d29351c2535a6db74ffc5283dd996a3f64e20143111b32cda85b41fd02d` and
`benchmarks/paired/evidence/2026-12-30-paired-run2.json` SHA-256
`f275dd23af042771f6004d1a919e2b48232be18f8e889b03ffb256ee37cbcfdd`.
Rendered PR #88 ceilings were `rect` MoM `0.627252` / p95 `0.717668`
(`0.95x` pooled baseline `0.660265`/`0.755440`) and `clip` MoM `1.361317` /
p95 `1.478069` (`0.95x` pooled baseline `1.432965`/`1.555862`). Frozen
absolute fresh ceilings were `rect` MoM `0.510165`/p95 `0.602383` and
`clip` MoM `1.409742`/p95 `1.495726`; ADR absolute ceilings were `rect`
post Sun p95 `<=1.070372` and `clip` `<=1.677705`.

Both targets passed all eight checks:

| Target | Pre clean Sun MoM/p95 | Post clean Sun MoM/p95 | Own-pre ceilings (`0.95x` pre) | Own-pre ratios | Absolute fresh ceilings | PR #88 ceilings | Post Skia p95 | ADR Sun/Skia ratio (`<=1.1x`) | ADR absolute (`<=` ceiling) | Result |
| --- | --- | --- | --- | --- | --- | --- | ---: | ---: | --- | --- |
| `rect` | 0.569660/0.647755 | 0.286343/0.361775 | 0.541177/0.615367 | 0.502657x/0.558506x | 0.510165/0.602383 | 0.627252/0.717668 | 1.041648 | 0.347310x | 0.361775 <= 1.070372 | **pass** |
| `clip` | 1.569345/1.711276 | 0.942162/1.000763 | 1.490877/1.625712 | 0.600354x/0.584805x | 1.409742/1.495726 | 1.361317/1.478069 | 1.544605 | 0.647909x | 1.000763 <= 1.677705 | **pass** |

`rect`'s own-pre gate was available in this trial because the symmetric
rule retained three fresh-pre `rect` runs (21 samples). Its clean post
improves by `0.502657x` MoM and `0.558506x` p95 against clean pre. `clip`
improves by `0.600354x`/`0.584805x`. These are measured target-scene
improvements on the disclosed noisy host; they do not rescue the failed
non-target and ADR gates, and no acceptance or superiority claim follows.

### Non-target guardrails (fail closed)

Each non-target gate requires clean post MoM and clean pooled p95 to be
`<=1.05x` its own fresh-pre clean value and within the exact PR #88 `+5%`
ceilings. Improvements pass; failures below are strict `>` comparisons.

| Scene | Pre clean Sun MoM/p95 | Post clean Sun MoM/p95 | Own-pre `+5%` ceilings | Own-pre ratios (MoM/p95) | PR #88 MoM ceiling | PR #88 p95 ceiling | Failed checks | Result |
| --- | --- | --- | --- | --- | ---: | ---: | --- | --- |
| `rounded` | 4.917759/5.078380 | 4.667877/5.460837 | 5.163647/5.332299 | 0.949188x/1.075311x | 4.91262135 | 6.63460245 | own-pre p95 | **fail** |
| `gradient` | 6.870980/7.357833 | 6.963818/8.481232 | 7.214528/7.725725 | 1.013512x/1.152681x | 9.658543125 | 9.9568329 | own-pre p95 | **fail** |
| `shadow` | 8.233313/8.868547 | 8.463256/8.600101 | 8.644978/9.311974 | 1.027928x/0.969731x | 8.689891875 | 9.0414702 | none | **pass** |
| `text` | 0.881915/1.083924 | 0.927320/1.103941 | 0.926010/1.138120 | 1.051485x/1.018467x | 0.90235635 | 1.073037 | own-pre MoM; PR #88 MoM and p95 | **fail** |
| `image` | 6.250011/6.644439 | 6.163661/9.003554 | 6.562512/6.976661 | 0.986184x/1.355051x | 6.467725425 | 6.79744065 | own-pre p95; PR #88 p95 | **fail** |
| `transform` | 4.289297/4.678340 | 4.043610/4.197843 | 4.503762/4.912257 | 0.942721x/0.897293x | 4.484695425 | 4.86991155 | none | **pass** |
| `layer` | 5.831127/6.354539 | 5.770656/7.069380 | 6.122683/6.672266 | 0.989630x/1.112493x | 9.0450822 | 10.02560055 | own-pre p95 | **fail** |

Five non-target scenes failed: `rounded`, `gradient`, `text`, `image`, and
`layer`. `shadow` and `transform` passed all four non-target checks.
Improvements (ratios below `1.0x`) passed; the strict failures are not
rounded to passes.

### Matched-Skia ratios and ADR full-gate status

Matched-Skia ratios are reported descriptively for every scene below
(clean pooled Sun p95 / Skia p95; Skia retains all runs). ADR absolute
ceilings apply only to the two target scenes; the full nine-scene ADR gate
requires every post clean Sun/Skia ratio `<=1.1x` and is reported honestly
instead of being replaced by the target-only gate.

| Scene | Clean Sun/Skia p95 ratio, pre | Clean Sun/Skia p95 ratio, post | ADR post scene status |
| --- | ---: | ---: | --- |
| `rect` | 0.680935x | 0.347310x | pass |
| `rounded` | 2.360454x | 1.545305x | **fail** |
| `gradient` | 1.167341x | 1.381379x | **fail** |
| `shadow` | 0.298345x | 0.284476x | pass |
| `text` | 0.986131x | 0.984624x | pass |
| `image` | 1.052699x | 1.416645x | **fail** |
| `clip` | 1.140566x | 0.647909x | pass |
| `transform` | 2.992839x | 2.533901x | **fail** |
| `layer` | 0.971283x | 0.988654x | pass |

The ADR full nine-scene gate status is **fail** (`adrFullGatePass=false`);
`rounded`, `gradient`, `image`, and `transform` exceed `1.1x` on clean post
Sun/Skia p95. No ADR 0084 full-gate pass is claimed.

### Host facts and contamination disclosure

Timing collection ran from `2027-01-01T15:25:08Z` through
`2027-01-01T15:26:36Z` (`23:25:08`-`23:26:36` Asia/Shanghai). Fresh pre/1
and post/1 spent about 37s each preparing/building before their samples;
remaining reports were ~2s once cached. Host: Linux
`6.8.0-147-generic` x86_64, 32 vCPUs, CPU recorded as `Intel Xeon Gold
5218 at 2.30 GHz`, GPU `none`, power mode requested/recorded `balanced`,
uptime 64 days 1h32-1h35m. Predeclaration load average was
`2.15/2.35/1.99` at `15:22:42Z` (`23:22:42+08:00`).

The host was not quiet. Persistent unrelated `census.exe` (PID 4049330)
consumed near `99.9%` of one core and was present in every before, early-
during, late-during, and after snapshot and watcher for all eight runs;
defunct `qemu-system-x86` showed cumulative `37.5%`, `MainThread` ~`14.2%`,
`magpie` ~`6.7%`, and several `codex`/`esbuild`/`orca-agents` processes
around `1-1.6%`. A 0.5 s load stream and UTC/Shanghai, load-average, uptime,
and top-process snapshots were retained for each run under
`/tmp/r25-r1/load/`. No unrelated process was killed or altered.

Load snapshots/streams were:

- `pre/1`: before `1.40/1.98/1.91`, stream `1.40-2.36`, after `2.36/2.16/1.97`.
- `pre/2`: `2.33/2.15/1.97` snapshots, stream `2.33`.
- `pre/3`: `2.33/2.15/1.97` snapshots, stream `2.33`.
- `pre/4`: before `2.33/2.15/1.97`, stream `2.31`, after `2.31/2.15/1.97`.
- `post/1`: before `2.31/2.15/1.97`, stream `2.31-2.82`, after `2.75/2.29/2.02`.
- `post/2`: before `2.75/2.29/2.02`, stream `2.75-2.77`, after `2.77/2.30/2.03`.
- `post/3`: `2.77/2.30/2.03` snapshots, stream `2.77`.
- `post/4`: before `2.77/2.30/2.03`, stream `2.77-2.87`, after `2.87/2.33/2.04`.

Phase load rose from pre (`~2.31-2.36`) to post (`~2.75-2.87`) while
`census.exe` ran throughout. Noise and phase asymmetry are disclosed, not
corrected; no quiet-host or corrected-pollution claim is made. Untouched
scenes did not regress uniformly: `rect`/`clip` targets improved strongly and
`shadow`/`transform` passed non-target own-pre gates, while `rounded`,
`gradient`, `text`, `image`, and `layer` failed at least one own-pre p95 or
MoM guardrail. The uniform-regression contamination clause therefore was not
invoked; this is a fail-closed rejection with host noise disclosed, not a
contamination-only excuse and not a candidate-only attribution claim.

### Gate result and protocol comparison

Analyzer facts (`/tmp/r25-r1/analysis.json` SHA-256
`5cd32bf5e766c5de2d31f6bbc1b8d8dc25f213b8ad8937d030c46812df74a11f`,
text `/tmp/r25-r1/analysis.txt` SHA-256
`3ed5d66bbd418109f6d8267b666f88375a42c4844f57b96b5bb97a71580472c5`):
`verdict=fail`, `overallPass=false`, `reportChecksPass=true`,
`sceneChecksPass=true`, `repeatChecksPass=true`, `orderChecksPass=true`,
`validatorChecksPass=true`, `targetsPass=true`, `nonTargetsPass=false`,
`adrFullGatePass=false`, `adrFullGateFailingScenes=[rounded, gradient,
image, transform]`. All correctness/checksum/unsupported/repeat/protocol/
validator/adapter/order gates passed; target gates passed; non-target gates
failed five scenes; ADR full nine-scene gate failed four scenes. There was
no exclusion defect or empty pool: all clean pools retained at least three
runs. Fail-closed outcome: **rejected/no-accept, production and tests rolled
back, docs-only record**.

Protocol-change comparison to R22/R23/R24: R22 R1 and R23 R1 used the frozen
combined eight-run batch-median rule across pre+post. When post improved,
that combined median/threshold dropped and all four fresh-pre `rect` runs
were excluded; the rect own-pre target gate became unavailable/empty and
both trials rejected fail-closed. Round 25 R1 changed only that rule to the
symmetric per-phase rule: it excludes at most the single unique highest run
per phase/scene above `1.3x` the phase-local median. Only three runs were
excluded here (`pre/3 rect`, `pre/3 rounded`, `post/3 shadow`); pre `rect`
retained 3 runs/21 samples and its own-pre gate could be evaluated and
passed. The candidate diff, correctness gates, protocol parameters, pinned
Skia baseline, ceiling derivations, alternating order, load monitoring, and
all other R22/R23/R24 details were unchanged. PR #88 committed-evidence
baselines/ceilings (two evidence file SHA-256s above) were cloned from
`/tmp/r24-r1/timing-predeclaration.md`, not stale docs labels.

Rejected-ledger comparison:

- R22 R1 (`5a50e8ea...`, PR #172 docs-only rejection) is the exact retained
  candidate retimed here. Its rejection rested on the combined-rule empty
  fresh-pre `rect` clean pool plus non-target failures (`gradient`, `text`,
  and `image` pooled p95, and ADR full fail on `rounded`, `gradient`,
  `transform`). Round 25's protocol repair restores the rect own-pre gate
  and still rejects on five non-target failures and ADR full fail on four
  scenes; no design change was attempted.
- R23 R1 retimed the same retained candidate with the same combined rule,
  again excluding all four fresh-pre `rect` runs and failing on non-target
  guardrails; it did not repair the protocol. Round 25 is the paired
  retime with the one predeclared symmetric per-phase rule; it does not
  alter or erase R22/R23/R24 evidence.
- R24 R1 (`e823de47f0007f0108d99322dfc220471e8dd472`) was a different
  candidate (`reuse translucent rect opaque-destination table`), rejected
  on target `rect` own-pre/absolute/PR #88 p95 ceilings, target `clip` PR #88
  p95, and non-target `rounded`/`text`/`clip` guardrails. Round 25 did not
  retime that candidate; it retimed R22 R1's exact SSE2 leaf kernel. R24's
  PR #88 pooling derivation was reused only for committed baseline ceilings.
- PR #168 CPUI facts are descriptive context only, with no CPUI rerun, pin
  change, parity, or superiority claim: pooled 28-sample medians/p95s ms
  `rect` Sun `0.567378/0.766182` vs CPUI `0.124197/0.153202`; `clip` Sun
  `1.435097/1.556912` vs CPUI `0.193520/0.274119`; CPUI host non-quiet.

No hardware-GPU, competitor-parity/superiority, quiet-host, measured-
`presentMs`, physical-desktop/device L3, ADR-0084 full-gate-pass,
performance-promotion, or CPUI-beating claim is made. Any hypothetical
accepted result would be bounded matched `rect`/`clip` incremental Sun/Skia
evidence only; here the trial is rejected and nothing is promoted.

Explicit unknowns remain: host noise vs candidate/code-layout attribution on
the shared noisy host; deterministic audit counters are unchanged-source
counts rather than fresh candidate profiling; native architectures other
than x86_64 were not runtime-executed; LLVM was check-only;
`wasm-gc`/`js`/`wasm` compiled and ran only the pure-MoonBit fallback, not
the native kernel; Android manual proof builds/device runs were not executed
locally (only link obligations, native stub assertions, and strict compile/
disassembly checks); balanced power mode was recorded as requested/observed;
and CI state/artifact facts are reported in the PR only from the
exact-head terminal run rather than assumed passed.
