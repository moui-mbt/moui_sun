# MyGo headless CPU repeat consistency

- Status: `passed`
- Profile: `full`; protocol: `mygo-headless-cpu-512-v1`
- Runs: run 1 observed `2026-12-28T03:13:16+08:00` (UTC `2026-12-27T19:13:16Z`), run 2 observed `2026-12-28T03:13:18+08:00` (UTC `2026-12-27T19:13:18Z`).
- Protocol surface: 512x512 at scale 1.0, 2 warmup, 21 sample batches, 1 iteration per sample.
- Comparison mode: `repeat-determinism-and-separate-timings`; pooled: `no`; ratios computed: `no`; superiority claimed: `no`.
- Workload class: `full-headless-render-pipeline`; published baseline class: `renderer-frame-work-only`.
- Workload caveat: MyGo's ui.Render includes the full headless mount/layout/paint/raster/allocation pipeline. Published Sun and Skia paired evidence measures renderer-frame work only. These are separate workload classes: compare side-by-side labels only; do not pool data, compute ratios, or infer superiority.

## Metadata consistency

- Host: Ubuntu 24.04.3 LTS, x86_64, kernel `6.8.0-147-generic`, `Intel(R) Xeon(R) Gold 5218 CPU @ 2.30GHz`, linux, 32 logical CPUs (2 sockets, 32 physical cores, 1 thread/core), virtualization `kvm`.
- GPU: none observed; acceleration: no usable physical GPU observed; virtual display device only, not used by MYGO_GPU=0.
- Power mode: `unspecified-no-readable-profile` (/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor is absent or unreadable). Load average: run 1 14.46 / 10.80 / 8.85; run 2 14.02 / 10.77 / 8.85.
- Toolchain: `go1.27.5` (minimum `1.27.3`), `GOTOOLCHAIN=local`, `CGO_ENABLED=0`, Go `linux/amd64`; harness binary SHA-256 `sha256:c2292bd4e9fe4617d9ff568becb6fc30e8eb668f213f6abbbb124cc62cef829c`; Go binary SHA-256 `sha256:309fc42328fbde1e2e57f9f464c0114f7c2a87cd9096c054ea7fb258894168c9`.
- MyGo module: `github.com/egoist/mygo` `v1.0.0-beta.14`, checksum `h1:4H3bIkT94odXl/WHvI5QoVVt96+JXWMOJY/EyUUiw64=`, zip SHA-256 `sha256:947fde08adc78a2aef6bc68f4df242fe131483dfc56b37b6aada4d1b171fc796`, mod SHA-256 `sha256:cfc505739c6538d940370ecf375d1f4e6e97eafb7488f3dbb6c546cac41e740f`.
- MyGo identity: `v1.0.0-beta.14` at `de401c21db371f73ddabc8e84c596c78105f31ac` (published `2026-12-17T19:24:32Z`, minimum Go `1.27.3`); official main `e1c08b24ddae6ff8bc2cdbc88ef684e8415d2ae2`. Version difference: Official tags beta.15-beta.17 exist after beta.14. Both beta.14 and beta.17 declare go 1.27.3, but beta.17's module metadata adds direct compression/media dependencies (including klauspost/compress v1.18.6 and audio codec modules) absent from beta.14's direct requirements. This PR does not benchmark beta.17 or assert API/performance equivalence.
- Repository: root `/home/chuang/orca/workspaces/MoUI-Sun/mygo-bench`, branch `wzzc-dev/mygo-bench`, head `d543d44384a2843110e1407b4965d2d61998f8e5`, clean start `true`, harness fingerprint `sha256:87561f0d2c25c1e2c491807e86d917b70b4e6c6b913231bad9951dea1af5c19e`.
- Published baseline context: `benchmarks/competitors/mygo/baseline-context.json` SHA-256 `sha256:29845747ae560b4991523a4476fe92f812f77a3b18c796fa5e2ab55ee6abf600`, comparison `separate-label-only`, paired `no`, pooled `no`, ratios computed `no`, superiority claimed `no`.
- Correctness gate: `passed`; `MYGO_GPU=0`, `CGO_ENABLED=0`, `GOTOOLCHAIN=local`, headless render `yes`, CPU path `yes`, scale 1.0.
- Shadow control: `passed`; deterministic repeat `yes`, checksum match `yes`, control checksum `sha256:156b6725070715c5166c4a978ac41901a1b628ab7da9dde48048801267e31a25`; blur changed 32616 pixels (25186 inside y=252..344, 7430 outside that band).

## Consistency checks

| check | result |
| --- | --- |
| run 1 report validation | passed |
| run 2 report validation | passed |
| profile matches expected profile | passed |
| report envelope | passed |
| protocol | passed |
| host metadata excluding load average | passed |
| toolchain | passed |
| repository metadata | passed |
| harness fingerprint and source files | passed |
| MyGo identity | passed |
| baseline context reference | passed |
| workload boundary | passed |
| correctness gate | passed |
| correctness environment | passed |
| shadow blur control | passed |
| measured/unavailable scene sets | passed |
| scene metadata | passed |
| scene frames, dimensions, coverage, and checksums | passed |
| scene gates and deterministic repeat checksums | passed |
| explicit unavailable layer record | passed |

## Separate timings

| scene | status | run 1 median ms | run 1 p95 ms | run 1 batches | run 2 median ms | run 2 p95 ms | run 2 batches | note |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| rect | measured | 2.393329 | 3.316129 | 21 | 2.249194 | 3.643650 | 21 | separate per-run timing; not pooled |
| rounded | measured | 7.214773 | 12.000023 | 21 | 3.391581 | 4.233952 | 21 | separate per-run timing; not pooled |
| gradient | measured | 10.116107 | 12.075977 | 21 | 8.674498 | 9.801903 | 21 | separate per-run timing; not pooled |
| shadow | measured | 13.681910 | 18.433416 | 21 | 14.755568 | 18.946738 | 21 | separate per-run timing; not pooled |
| text | measured | 1.845240 | 2.406871 | 21 | 1.685176 | 2.719160 | 21 | separate per-run timing; not pooled |
| image | measured | 13.065590 | 17.264204 | 21 | 10.820209 | 18.904075 | 21 | separate per-run timing; not pooled |
| clip | measured | 2.381299 | 3.327034 | 21 | 2.775625 | 3.332701 | 21 | separate per-run timing; not pooled |
| transform | measured | 8.918043 | 11.302628 | 21 | 10.950597 | 14.525590 | 21 | separate per-run timing; not pooled |
| layer | unavailable | — | — | — | — | — | — | MyGo v1.0.0-beta.14 exposes grouped element opacity and masks, but no public full-surface layer/compositing API equivalent to Sun's PushLayer(opacity, SourceOver\|Multiply\|Screen) stack; timing or checksum is not invented. |

## Frame and gate consistency

| scene | status | run 1 checksum | run 2 checksum | run 1 coverage | run 2 coverage | frame/gate checks |
| --- | --- | --- | --- | ---: | ---: | --- |
| rect | measured | `sha256:59c472869d7b4311c157f33675e83a2a6f4996e62970a354da4856b728ddc58d` | `sha256:59c472869d7b4311c157f33675e83a2a6f4996e62970a354da4856b728ddc58d` | 0.7656 | 0.7656 | dimensions yes; coverage yes; checksum yes; gate yes |
| rounded | measured | `sha256:6cbac8f3cf1368d4d73ca396c3993a022ae3a8ecaa17b876dc3e9cebbd640379` | `sha256:6cbac8f3cf1368d4d73ca396c3993a022ae3a8ecaa17b876dc3e9cebbd640379` | 0.7254 | 0.7254 | dimensions yes; coverage yes; checksum yes; gate yes |
| gradient | measured | `sha256:60fa2f71f27b4a7790fd36b9ff799e05e764dacb896d8198e668a20aecd91898` | `sha256:60fa2f71f27b4a7790fd36b9ff799e05e764dacb896d8198e668a20aecd91898` | 0.8947 | 0.8947 | dimensions yes; coverage yes; checksum yes; gate yes |
| shadow | measured | `sha256:bcb063fcea6f077aff87a92cc62409f5f439660c87ec06feed4ad5bcbf6cba2a` | `sha256:bcb063fcea6f077aff87a92cc62409f5f439660c87ec06feed4ad5bcbf6cba2a` | 0.8758 | 0.8758 | dimensions yes; coverage yes; checksum yes; gate yes |
| text | measured | `sha256:2998b748597593906571c6a387d3681fbdfee4d2f49def08a0381cbf5f3e80b6` | `sha256:2998b748597593906571c6a387d3681fbdfee4d2f49def08a0381cbf5f3e80b6` | 0.0902 | 0.0902 | dimensions yes; coverage yes; checksum yes; gate yes |
| image | measured | `sha256:c84f2dbd5fa136bbeea48b5db0d77d856228be70cbadad7bced5f48f6185040e` | `sha256:c84f2dbd5fa136bbeea48b5db0d77d856228be70cbadad7bced5f48f6185040e` | 0.6592 | 0.6592 | dimensions yes; coverage yes; checksum yes; gate yes |
| clip | measured | `sha256:a0f16924b6279e6ebc1772194b7258d6eb48c3939aec9f82bee7436c4de0f41e` | `sha256:a0f16924b6279e6ebc1772194b7258d6eb48c3939aec9f82bee7436c4de0f41e` | 0.6903 | 0.6903 | dimensions yes; coverage yes; checksum yes; gate yes |
| transform | measured | `sha256:5afd841b018fd211d3b5725d769ae856e1b89b698a2d167418b824d4ad954d03` | `sha256:5afd841b018fd211d3b5725d769ae856e1b89b698a2d167418b824d4ad954d03` | 0.7732 | 0.7732 | dimensions yes; coverage yes; checksum yes; gate yes |
| layer | unavailable | `—` | `—` | — | — | not applicable |

## Notes

- Raw timing samples are retained in the JSON evidence as `samplesMs` for run 1 and run 2; Markdown shows median, nearest-rank p95, and sample-batch counts.
- Timings from run 1 and run 2 remain separate and are not pooled. No ratios are computed and no superiority is claimed. Unavailable scenes have no timing or checksum.
- Published Sun and Skia values are renderer-frame-work-only baselines; display them side by side with MyGo's full-headless-render-pipeline label only, never pool or compare them as paired workload measurements.
