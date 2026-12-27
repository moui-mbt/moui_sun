# CPUI headless probe

Standalone feasibility probe for the pinned CPUI release. It measures
`cpui_render::Renderer::offscreen_with` — a CPU rasterizer that draws into
memory with no window, GPU context, or display server — on fixed 512x512
scenes derived from Sun's `tests/cpu_bench` protocol. It is **not** part of
the Sun MoonBit workspace or production closure, and it does not add CPUI to
any Sun dependency.

## What was pinned

| item | value |
| --- | --- |
| Repository | `DEEIX-AI/cpui` (default branch `dev`) |
| Release | `v0.4.3`, published `2026-12-21T03:36:46Z` |
| Tag commit | `1ae45c625a4f63c00e7c4814a406711393dda7bc` |
| Workspace Rust version | `1.89` (measured with `rustc` 1.100.0) |
| Archive SHA-256 | `ec03bc562b9118043b9445204941614925db3b9aa1e7961e30c85af2c6db4a0f` (3,837,911 bytes) |
| Renderer class | `cpui_render::Renderer::offscreen_with`, CPU only |

`pin.json` is the machine-readable source of truth. `setup.sh` fails closed
on a commit, hash, size, version, or `rust-version` mismatch and never
installs system packages.

## Why `cpui_render`, not `cpui::Offscreen`

`cpui::Offscreen::new` / `with_fonts` hardcode a white background and have
no public `set_background`, so the Sun `Clear` colours could not be
reproduced through them. `Renderer::offscreen_with` takes the background
explicitly and is the same CPU image target the `cpui::Offscreen` wrapper
uses. The probe therefore links only `cpui-render` (path dependency into the
external cache) and draws through the public `Frame` API.

## Build and run

```sh
# 1. Lay out the pinned source in the external cache (bounded: 180s fetch).
tools/cpui-probe/setup.sh

# 2. Render once per scene and write JSON + PNG evidence.
CPUI_CARGO=/path/to/cargo tools/cpui-probe/run.sh \
  --out artifacts/cpui-probe/render-run1.json \
  --png-dir artifacts/cpui-probe/run1-png

# 3. Render again in a separate process; the reports must be byte-identical.
CPUI_CARGO=/path/to/cargo tools/cpui-probe/run.sh \
  --out artifacts/cpui-probe/render-run2.json \
  --png-dir artifacts/cpui-probe/run2-png
diff artifacts/cpui-probe/render-run1.json artifacts/cpui-probe/render-run2.json

# 4. Benchmark: warmup 1, 7 samples, 1 iteration per sample, release.
CPUI_CARGO=/path/to/cargo tools/cpui-probe/run.sh \
  --bench --warmup 1 --samples 7 --iterations 1 \
  --out artifacts/cpui-probe/bench-run1.json

# 5. Validate pin, bundled fonts, determinism, bench statistics,
#    equivalence classes and host capture.
node tools/cpui-probe/validate.mjs \
  --pin tools/cpui-probe/pin.json \
  --render artifacts/cpui-probe/render-run1.json \
  --render2 artifacts/cpui-probe/render-run2.json \
  --bench artifacts/cpui-probe/bench-run1.json \
  --equivalence tools/cpui-probe/equivalence.json \
  --host tools/cpui-probe/host.json

node --test tools/cpui-probe/validate.test.mjs
```

`run.sh` never downloads anything; it fails closed when `cargo` or the laid
out pinned source is missing. The probe target directory
(`tools/cpui-probe/probe/target/`) and the symlink (`tools/.cpui-src/`) are
gitignored build artifacts. The Rust toolchain used for the measurements was
a user-local install under `~/.cache/gpui-bench/rust/bin` (`rustc`/`cargo`
1.100.0); any Rust >= 1.89 works.

## Determinism gate (passed)

Two separate processes rendered all six scenes with identical SHA-256 over
the snapshot RGBA pixels and byte-identical PNG files:

| scene | SHA-256 (RGBA pixels) | PNG SHA-256 |
| --- | --- | --- |
| `rect` | `59c472869d7b4311c157f33675e83a2a6f4996e62970a354da4856b728ddc58d` | `ec596bc7a6ca684b9f04c9d56c25a4a1489b423a7edb5f443727bf1c01e8298a` |
| `rounded` | `6850ffe3604fe2011e57b9f36b178cd70b85f78bf0c9f607edae6068ff8bac7c` | `24bd13f3faa89d128a4bc14275551cf2a1cda2f1de89742dbcd57aadf6ba639b` |
| `gradient` | `c9b9fd8ae970e043d761c6c5bb4d2a51f1c4f06eb7f3684d1e2a0ba24f077175` | `c15d07d2994289cfe60887469404c52aaede92632a17131b063e0dd7ca75c6b2` |
| `clip` | `42a399abc87c3fe3be42573051afecf2b99361dae43d5d026a079777cccf6189` | `9e417ba9b94e66b098a254fe70853b42568efced2323ca93faf1c1a2381700cf` |
| `image` | `8caedd43d75d1224b579f986c4bf15622992ac552249fc147605463ce96a0e6b` | `b297e0b8895e528f2f2a9ff371e657cde01ac536dcd7831cbe58d0ad709d1d18` |
| `text` | `d9d11a96a153ddf857cb8073e5682ab8c7cf4872e00e18af367010d5450e9efc` | `aa10a36464715e43e44e702f816d0d257c303b655da87317f95caaf3e617969f` |

Determinism is pinned by embedded fonts (`FontSpec::Path` into the bundled
Inter/GeistMono files, SHA-256-checked against `pin.json`), the fixed Sun
`Clear` backgrounds, scale 1.0, grayscale offscreen text antialiasing, and
`Renderer::invalidate()` before every frame so no partial-redraw cache path
is taken. No wall clock, system font, or display state enters a frame.

## Measurements (CPUI-only workload class)

Host: Ubuntu 24.04.3 LTS, x86_64, Intel(R) Xeon(R) Gold 5218 @ 2.30 GHz,
no GPU/display required; `rustc`/`cargo` 1.100.0; release profile
(opt-level 2, LTO fat, codegen-units 1). Three independent bench runs
(warmup 1, 7 samples, 1 iteration per sample); the table reports the
median across the three runs' medians and p95s. Checksums matched the
determinism gate in every run.

| scene | median ms (median of 3 run medians) | p95 ms (median of 3 run p95s) | class |
| --- | ---: | ---: | --- |
| `rect` | 0.129 | 0.147 | geometry-only |
| `rounded` | 1.181 | 1.405 | geometry-only |
| `gradient` | 5.542 | 5.717 | geometry-only, raster differs |
| `clip` | 0.193 | 0.208 | geometry-only, raster differs |
| `image` | 1.239 | 1.272 | geometry-only, raster differs |
| `text` | 0.127 | 0.186 | CPUI-only (warm glyph cache) |

These six-scene timings are **CPUI offscreen-frame** timings from the
standalone probe. Paired ratios are computed only for the three matched
scenes (`rect`, `rounded`, `clip`) by the paired protocol above, and
the gate failed on every round. The remaining scenes stay CPUI-only
(unmatched) or unsupported, and no ratio is computed for them. Upstream `docs/performance.md` numbers are
single-machine claims on Apple M4 Pro/macOS and are not cited here.

## Paired Sun/CPUI benchmark (matched scenes only)

PR #53 measured CPUI alone and computed no paired ratio. This branch
resolves that workload-class mismatch: only three of the nine fixed
scenes execute the same command semantics on both sides, and only those
three are paired.

### Workload contract

`workload-contract.json` is the machine-checked contract. `rect`,
`rounded` and `clip` are **matched**: solid fills only, identical
geometry, counts, colours, alpha, radii, clip bounds and source-over
blending, with both sides quantizing channels as `(v*255+0.5)`. Only
backend antialiasing/pixel rounding may differ — `rect` and `clip`
report identical non-clear pixel counts on both sides (200704 and
180960), `rounded` differs by 272 edge AA pixels.

`gradient`, `image` and `text` are **unmatched**: CPUI interpolates
gradients in premultiplied linear light and dithers (Sun: sRGB bytes),
CPUI stretches the image with nearest-neighbour sampling and no Cover
crop (Sun: bilinear `ImageFit::Cover`), and CPUI shapes with HarfBuzz
against bundled Inter (Sun: host font, frame-based placement). CPUI's
public API exposes no control to match any of those semantics, so they
stay CPUI-only timings.

`shadow`, `transform` and `layer` stay **unsupported** (no live blur
filter, no general affine transform, no Multiply/Screen blend modes or
offscreen layer compositing). Capability-matrix and scorecard cells are
unchanged; there is no nine-scene pass claim.

### Retained state, compared

Sun's `SunRasterRenderer::render(commands)` retains its canvas, text,
image and shadow caches across calls; warmup 1 leaves them warm, as in
`tests/cpu_bench`. CPUI's retained `Renderer` is used the same way:
`Renderer::invalidate()` before every draw (no partial-redraw path) and
`Renderer::with_threads(1)` so no helper threads enter a timed frame.
Both harnesses build the scene inside the timed region (Sun: the
command builder closure; CPUI: the draw closure), so neither side is
timed cold.

### Protocol and commands

Same host, separate processes, interleaved rounds alternating side
order. Correctness runs before timing on each side: 512x512,
byte-identical repeat renders, non-blank frames, distinct-colour
invariants, `unsupportedCommands == 0`. Warmup 1, 7 samples, iterations
1, release builds. Raw samples are retained per round.

```sh
tools/cpui-probe/setup.sh
tools/cpui-probe/run-paired.sh --rounds 3 --out artifacts/cpui-paired
node tools/cpui-probe/assemble-paired-evidence.mjs \
  --out tools/cpui-probe/evidence/paired/evidence.json \
  --host tools/cpui-probe/evidence/paired/host.json \
  --commands tools/cpui-probe/evidence/paired/commands.txt \
  --sun tools/cpui-probe/evidence/paired/sun-round-1.json \
  --cpui tools/cpui-probe/evidence/paired/cpui-round-1.json \
  --sun tools/cpui-probe/evidence/paired/sun-round-2.json \
  --cpui tools/cpui-probe/evidence/paired/cpui-round-2.json \
  --sun tools/cpui-probe/evidence/paired/sun-round-3.json \
  --cpui tools/cpui-probe/evidence/paired/cpui-round-3.json
node tools/cpui-probe/validate-paired.mjs \
  --pin tools/cpui-probe/pin.json \
  --contract tools/cpui-probe/workload-contract.json \
  --evidence tools/cpui-probe/evidence/paired/evidence.json \
  --cpui-correctness tools/cpui-probe/evidence/paired/cpui-correctness-1.json \
  --cpui-correctness2 tools/cpui-probe/evidence/paired/cpui-correctness-2.json \
  --sun-correctness tools/cpui-probe/evidence/paired/sun-correctness-1.json \
  --sun-correctness2 tools/cpui-probe/evidence/paired/sun-correctness-2.json \
  --sun tools/cpui-probe/evidence/paired/sun-round-1.json \
  --cpui tools/cpui-probe/evidence/paired/cpui-round-1.json \
  --sun tools/cpui-probe/evidence/paired/sun-round-2.json \
  --cpui tools/cpui-probe/evidence/paired/cpui-round-2.json \
  --sun tools/cpui-probe/evidence/paired/sun-round-3.json \
  --cpui tools/cpui-probe/evidence/paired/cpui-round-3.json
node --test tools/cpui-probe/validate-paired.test.mjs
```

The Sun side is `tests/cpui_paired` (`moon run --release
tests/cpui_paired --target native -- --warmup 1 --samples 7
--iterations 1`); the CPUI side is `run.sh --paired` (and
`--correctness-only` for the gate).

### Measured result (2026-12-28, honest failure)

Gate: **Sun p95 <= 1.1x CPUI p95** per matched scene, nearest-rank p95
over the 7 raw samples per round. The gate **FAILED on every round for
every matched scene** — Sun is slower than CPUI on this matched
workload. No superiority claim is made.

| round | scene | Sun p95 ms | CPUI p95 ms | ratio | gate |
| --- | --- | ---: | ---: | ---: | --- |
| 1 (sun-first) | `rect` | 1.912 | 0.142 | 13.43 | fail |
| 1 (sun-first) | `rounded` | 11.845 | 1.191 | 9.95 | fail |
| 1 (sun-first) | `clip` | 9.487 | 0.231 | 41.15 | fail |
| 2 (cpui-first) | `rect` | 3.237 | 0.146 | 22.11 | fail |
| 2 (cpui-first) | `rounded` | 12.959 | 1.212 | 10.69 | fail |
| 2 (cpui-first) | `clip` | 7.051 | 0.205 | 34.37 | fail |
| 3 (sun-first) | `rect` | 2.052 | 0.151 | 13.55 | fail |
| 3 (sun-first) | `rounded` | 6.965 | 1.208 | 5.77 | fail |
| 3 (sun-first) | `clip` | 7.369 | 0.210 | 35.09 | fail |

Host load was high during the run (load average ~10 on 32 vCPUs), which
inflates some Sun rounds (round 2 `rect` p95 3.24 ms vs 1.91 ms in
round 1); the medians confirm the gap is not a load artifact (Sun
medians 1.86–7.82 ms vs CPUI 0.12–1.18 ms). Full raw samples,
checksums and commands are in `evidence/paired/`. The next route is Sun
raster work on these three matched scenes (fill/AA/clip paths), not a
redefinition of the workload: `gradient`, `image` and `text` cannot be
paired through CPUI's public API without semantic controls CPUI does
not expose, and `shadow`/`transform`/`layer` need new CPUI public
APIs before they can be measured at all.

## Equivalence boundaries

`equivalence.json` (machine-checked by `validate.mjs`) classifies all nine
fixed scenes:

- **geometry-only** — `rect`, `rounded`: same geometry, colours, radii and
  counts; rasterization may differ.
- **geometry-only, raster differs** — `gradient` (CPUI interpolates in
  linear light and dithers; Sun interpolates in sRGB bytes), `clip`
  (physical-pixel limit vs draw-command clip), `image` (CPUI
  nearest-neighbour scaling and full-source stretch vs Sun bilinear
  `ImageFit::Cover`).
- **CPUI-only** — `text`: same strings, size, weight and ink colour;
  CPUI shapes with HarfBuzz against bundled Inter, Sun resolves a
  different font/shaper and uses frame-based placement.
- **unsupported** — `shadow` (no public live blur filter), `transform`
  (no general affine transform), `layer` (no Multiply/Screen blend modes
  or offscreen layer compositing).

The three unsupported scenes stay `unknown` for CPUI in the competitive
matrix. No partial cell is promoted to verified, and no CPUI evidence row
is added to `docs/competitive-matrix.json`: the existing 60-cell matrix
records source-backed capability facts, and this probe adds no new
capability claim.

## Scope

- No production code, CI/release scripts, version, MoUI pin, registry
  dependency, tags, or releases were touched.
- CI does not run this probe: it needs a Rust toolchain and a network
  fetch of the pinned archive, both outside the MoonBit CI contract.
  The Node validator and its tests are the CI-safe checks.
- The sibling MoUI guard (`node scripts/check-sibling-mo-ui.mjs
  --require-pinned`) reports FAIL because the sibling checkout is missing
  at the expected path; the authoritative dependency remains the
  published `wzzc-dev/moui@0.11.3`, and the guard is not wired into CI.
  The sibling was not created, edited, or re-pinned.
