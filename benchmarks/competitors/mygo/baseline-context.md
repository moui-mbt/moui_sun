# Published Sun and Skia baseline context

These values are copied verbatim from PR #42
`wzzc-dev/paired-performance` run 2. They are **separate baselines**, not
paired measurements against MyGo.

- Source: [`benchmarks/paired/evidence/2026-12-27-paired-run2.json`](https://github.com/moui-mbt/moui_sun/blob/8cc2812cd5b7b7c823c3ffa79cd1d3d13dfc92ec/benchmarks/paired/evidence/2026-12-27-paired-run2.json)
- PR head: `8cc2812cd5b7b7c823c3ffa79cd1d3d13dfc92ec`; evidence SHA-256 `sha256:48acc6f53269063b8f6ab4a25388bf49225a2c5be9953011c32de2ba71043ba1`; Git blob `5180c66c37ba45c7af934ff3287460d6e171fd4a`
- Observed: `2026-12-27` (`Asia/Shanghai`), Linux `x86_64`, kernel `6.8.0-147-generic`, Intel Xeon Gold 5218 @ 2.30 GHz, GPU `none`, power mode `balanced`
- Protocol: 512x512 at scale 1.0, 1 warmup, 7 samples, 1 iteration per sample, 1 alternating round, renderer-frame work only; per-iteration median and nearest-rank p95
- Published paired gate: `fail` (Sun p95 exceeded 1.1x Skia p95 on 7 of 9 scenes). That gate is about Sun vs Skia only and is not a MyGo comparison.

| scene | Sun median ms | Sun p95 ms | Skia median ms | Skia p95 ms |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 1.806293 | 1.909856 | 0.556700 | 0.927376 |
| `rounded` | 6.313720 | 7.784153 | 1.997715 | 2.040833 |
| `gradient` | 9.136999 | 11.169589 | 6.033807 | 6.176041 |
| `shadow` | 22.170387 | 22.505501 | 29.980875 | 30.303773 |
| `text` | 3.727843 | 3.873559 | 1.088359 | 1.130463 |
| `image` | 6.303745 | 6.377402 | 6.251923 | 6.362114 |
| `clip` | 6.881952 | 6.973525 | 1.493406 | 1.528185 |
| `transform` | 8.208716 | 8.407725 | 1.558703 | 1.580272 |
| `layer` | 31.905749 | 33.989832 | 6.544649 | 6.631270 |

Sun identity: MoUI/Sun `0.12.0`, commit `d17df578b5a6b182da7fed1362f1e33a2e01e2f1`,
`moon 0.1.20261126` native release build. Skia identity:
`dev-6d73578a36`, commit `6d73578a36506d10bc044e920cc71037982e481d`, local
C++20 `-O3` prebuilt adapter.

**Workload boundary:** these baselines time renderer frame work for a prebuilt
draw-command batch. MyGo's headless `ui.Render` measurement includes UI tree
mount/layout, public Painter command construction, CPU rasterization, and a
fresh RGBA frame allocation. They are different workload classes. Show labels
side by side only; do not pool data, compute ratios, or claim superiority.

**Paired raster method (this PR):** the harness's `--paired` mode builds
each scene once with `ui.NewTester` and times only `Tester.Image()`
rasterization of the prebuilt display list, which is the workload class
matching these baselines. It still does not compute Sun/MyGo ratios by
itself: a ratio requires running both harnesses interleaved on the same
host. `layer` remains unavailable on the MyGo side.
