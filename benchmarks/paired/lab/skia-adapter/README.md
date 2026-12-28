# Skia reference adapter (lab-only)

`skia_bench.cpp` renders the same nine fixed 512x512 scenes as
`tests/cpu_bench/scenes.mbt` through Skia's raster `SkCanvas` and emits a
`moui-sun-competitive-bench-report` JSON document, so the existing
`tools/competitive-bench` pairing gates apply unchanged. It is **not**
part of the Sun production closure: it is never compiled by `moon`, never
listed in `moon.work`, and links only a locally provided Skia prebuilt.
`tools/validate-release-closure.mjs` exempts `benchmarks/performance_budget`
and `tests/parity/skia_matrix`; this directory contains no MoonBit
manifests, so the closure scan is unaffected.

## Build

```sh
SKIA_PACKAGE=/path/to/linux-Release-x64-static/package \
  benchmarks/paired/lab/skia-adapter/build.sh
# -> artifacts/paired/skia-adapter/skia_bench
```

`SKIA_PACKAGE` must be a `wzzc-dev/skia` release package
(`dev-6d73578a36`, `linux-Release-x64-static`) containing `include/`,
`out/Release-linux-x64/*.a`, plus system FontConfig headers
(`libfontconfig-dev`). A known
local layout is the sibling MoUI checkout's
`moui_skia/.skia-cache/release/dev-6d73578a36/linux-Release-x64-static/package`.
No download is attempted: a missing package or `g++` exits with an
explicit `SKIP:` diagnostic (exit 2) and the paired runner records
`status: "skip"`.

## Run

```sh
artifacts/paired/skia-adapter/skia_bench \
  --out artifacts/paired/skia.json --observed-at 2026-12-27 \
  --host-cpu "exact CPU model" --power-mode "observed power mode" \
  --warmup 1 --samples 7 --iterations 1
```

`--host-cpu` and `--power-mode` are required; `unknown` is rejected so a
report can never silently pair against an unlabelled host. Font files
default to `/usr/share/fonts/truetype/dejavu/DejaVuSans{,-Bold}.ttf`
(override with `--font` / `--font-bold`).

## Workload mapping (documented, not silent)

| Scene | Skia mapping |
|---|---|
| `rect`, `rounded`, `gradient`, `clip` | Direct `drawRect` / `drawRoundRect` / `SkShaders::LinearGradient` / `clipRect` equivalents, same geometry and colors. |
| `shadow` | No `DrawShadow` in Skia: blurred offset copy (`SkImageFilters::Blur`) plus white card; bars under a `SaveLayerRec` carrying a Blur filter. Approximate work, not pixel-equivalent. |
| `text` | DejaVu Sans Bold via FontConfig/FreeType, `drawString` at frame top + 32 px, size 32. Sun uses its glyph-mask cache; Skia uses FreeType shaping-free `drawString`. |
| `image` | The Sun 64x64 checker source re-encoded as a raw BGRA pixmap (byte-identical pattern), cover-fit by height, bilinear sampling, alpha 0.95. |
| `transform` | `translate`/`rotate`/`translate` about (256, 256) matching Sun's rotation matrix; gradient cards drawn in local coordinates. |
| `layer` | `saveLayer` with opacity 0.7 and `kSrcOver`/`kMultiply`/`kScreen` blend modes. |

Checksums are Skia-specific FNV-1a hashes of the premultiplied BGRA
frame. They are recorded for repeatability and are **never** compared
with Sun's `fnv1a32:` values. `frameMs` times canvas drawing only, on a
fresh raster surface per sample; `presentMs` is always null because this
adapter has no window or swapchain.
