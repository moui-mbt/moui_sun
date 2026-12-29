# MyGo headless CPU benchmark

- Status: `measured`
- Observed: `2026-12-28T03:13:16+08:00` (UTC `2026-12-27T19:13:16Z`, `Asia/Shanghai`)
- Profile: `full`, 2 warmup, 21 sample batches, 1 iteration per sample
- Surface: 512x512 at scale 1.0 on `MYGO_GPU=0`
- Workload class: `full-headless-render-pipeline`
- Caveat: MyGo's ui.Render includes the full headless mount/layout/paint/raster/allocation pipeline. Published Sun and Skia paired evidence measures renderer-frame work only. These are separate workload classes: compare side-by-side labels only; do not pool data, compute ratios, or infer superiority.

## Scene results

| scene | status | median ms | p95 ms | samples | checksum | nonclear coverage | correctness |
| --- | --- | ---: | ---: | ---: | --- | ---: | --- |
| rect | measured | 2.393329 | 3.316129 | 21 | `sha256:59c472869d7b4311c157f33675e83a2a6f4996e62970a354da4856b728ddc58d` | 0.7656 | passed |
| rounded | measured | 7.214773 | 12.000023 | 21 | `sha256:6cbac8f3cf1368d4d73ca396c3993a022ae3a8ecaa17b876dc3e9cebbd640379` | 0.7254 | passed |
| gradient | measured | 10.116107 | 12.075977 | 21 | `sha256:60fa2f71f27b4a7790fd36b9ff799e05e764dacb896d8198e668a20aecd91898` | 0.8947 | passed |
| shadow | measured | 13.681910 | 18.433416 | 21 | `sha256:bcb063fcea6f077aff87a92cc62409f5f439660c87ec06feed4ad5bcbf6cba2a` | 0.8758 | passed |
| text | measured | 1.845240 | 2.406871 | 21 | `sha256:2998b748597593906571c6a387d3681fbdfee4d2f49def08a0381cbf5f3e80b6` | 0.0902 | passed |
| image | measured | 13.065590 | 17.264204 | 21 | `sha256:c84f2dbd5fa136bbeea48b5db0d77d856228be70cbadad7bced5f48f6185040e` | 0.6592 | passed |
| clip | measured | 2.381299 | 3.327034 | 21 | `sha256:a0f16924b6279e6ebc1772194b7258d6eb48c3939aec9f82bee7436c4de0f41e` | 0.6903 | passed |
| transform | measured | 8.918043 | 11.302628 | 21 | `sha256:5afd841b018fd211d3b5725d769ae856e1b89b698a2d167418b824d4ad954d03` | 0.7732 | passed |
| layer | unavailable | — | — | — | — | — | skipped: MyGo v1.0.0-beta.14 exposes grouped element opacity and masks, but no public full-surface layer/compositing API equivalent to Sun's PushLayer(opacity, SourceOver\|Multiply\|Screen) stack; timing or checksum is not invented. |

No timings exist for unavailable scenes. This report contains no Sun/Skia ratios, pooled timings, or superiority claim.

## Correctness gate

- Status: `passed`; two fresh renders per scene matched byte-for-byte and by SHA-256.
- `MYGO_GPU=0`, CPU path observed, scale factor 1.0, headless `ui.Render` only.
- Shadow blur was deterministic and changed 32616 pixels vs the no-blur control (25186 inside y=252..344, 7430 outside that band); control checksum `sha256:156b6725070715c5166c4a978ac41901a1b628ab7da9dde48048801267e31a25`.
- Timed/warmup renders matched the gate frame for every measured scene.

## Measurement metadata

- Host: Ubuntu 24.04.3 LTS, x86_64, kernel `6.8.0-147-generic`, `Intel(R) Xeon(R) Gold 5218 CPU @ 2.30GHz`, linux, 32 logical CPUs (2 sockets, 32 physical cores, 1 thread/core), virtualization `kvm`.
- GPU: none observed; acceleration: no usable physical GPU observed; virtual display device only, not used by MYGO_GPU=0.
- Power mode: `unspecified-no-readable-profile` (/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor is absent or unreadable). Load average: 14.46 / 10.80 / 8.85.
- Toolchain: `go1.27.5` (minimum `1.27.3`), `GOTOOLCHAIN=local`, `CGO_ENABLED=0`, Go `linux/amd64`.
- Harness binary SHA-256: `sha256:c2292bd4e9fe4617d9ff568becb6fc30e8eb668f213f6abbbb124cc62cef829c`; Go binary SHA-256: `sha256:309fc42328fbde1e2e57f9f464c0114f7c2a87cd9096c054ea7fb258894168c9`.
- MyGo: `v1.0.0-beta.14` at `de401c21db371f73ddabc8e84c596c78105f31ac` (published `2026-12-17T19:24:32Z`); official main observed at `e1c08b24ddae6ff8bc2cdbc88ef684e8415d2ae2`.
- Repository: branch `wzzc-dev/mygo-bench`, clean start `true`, head `d543d44384a2843110e1407b4965d2d61998f8e5`, harness fingerprint `sha256:87561f0d2c25c1e2c491807e86d917b70b4e6c6b913231bad9951dea1af5c19e`.
- Baseline context: `benchmarks/competitors/mygo/baseline-context.json` at `sha256:29845747ae560b4991523a4476fe92f812f77a3b18c796fa5e2ab55ee6abf600`; separate labels only, paired=false, pooled=false, ratios=false, superiority=false.
