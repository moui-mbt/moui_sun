# MyGo paired CPU raster benchmark

- Status: `measured`
- Observed: `2026-12-28T07:29:33+08:00` (UTC `2026-12-27T23:29:33Z`, `Asia/Shanghai`)
- Profile: `paired`, 1 warmup, 7 sample batches, 1 iteration per sample
- Surface: 512x512 at scale 1.0 on `MYGO_GPU=0`
- Workload class: `paired-raster-prebuilt-display-list`
- Caveat: Paired raster workload: the MyGo scene is built once (mount, layout, and paint excluded from timing) and each timed call only rasterizes the prebuilt display list; Sun's prebuilt draw-command batch is the matching renderer-frame work only workload class. This report contains no pooled full-pipeline timings and no superiority claim: do not pool the two workload classes; ratios may only be computed by a paired driver that runs both harnesses interleaved on the same host.

## Scene results

| scene | status | median ms | p95 ms | samples | checksum | nonclear coverage | correctness |
| --- | --- | ---: | ---: | ---: | --- | ---: | --- |
| rect | measured | 2.027119 | 2.888814 | 7 | `sha256:59c472869d7b4311c157f33675e83a2a6f4996e62970a354da4856b728ddc58d` | 0.7656 | passed |
| rounded | measured | 2.229138 | 3.287885 | 7 | `sha256:6cbac8f3cf1368d4d73ca396c3993a022ae3a8ecaa17b876dc3e9cebbd640379` | 0.7254 | passed |
| gradient | measured | 7.722199 | 9.610058 | 7 | `sha256:60fa2f71f27b4a7790fd36b9ff799e05e764dacb896d8198e668a20aecd91898` | 0.8947 | passed |
| shadow | measured | 11.686847 | 16.463017 | 7 | `sha256:bcb063fcea6f077aff87a92cc62409f5f439660c87ec06feed4ad5bcbf6cba2a` | 0.8758 | passed |
| text | measured | 2.528746 | 3.226762 | 7 | `sha256:2998b748597593906571c6a387d3681fbdfee4d2f49def08a0381cbf5f3e80b6` | 0.0902 | passed |
| image | measured | 10.024590 | 12.178118 | 7 | `sha256:7a678b975673ccf7d94c9eed2ec25259b1fcdead064b4636c98804c8f47ba331` | 0.6592 | passed |
| clip | measured | 2.013715 | 2.548567 | 7 | `sha256:a0f16924b6279e6ebc1772194b7258d6eb48c3939aec9f82bee7436c4de0f41e` | 0.6903 | passed |
| transform | measured | 9.706435 | 12.850847 | 7 | `sha256:5afd841b018fd211d3b5725d769ae856e1b89b698a2d167418b824d4ad954d03` | 0.7732 | passed |
| layer | unavailable | — | — | — | — | — | skipped: MyGo v1.0.0-beta.14 exposes grouped element opacity and masks, but no public full-surface layer/compositing API equivalent to Sun's PushLayer(opacity, SourceOver\|Multiply\|Screen) stack; timing or checksum is not invented. |

No timings exist for unavailable scenes. Timed values are CPU rasterization of a prebuilt display list only (mount, layout, and paint excluded); they are not comparable with full-pipeline `ui.Render` timings. This report contains no Sun/Skia ratios, pooled timings, or superiority claim.

## Correctness gate

- Status: `passed`; two fresh renders per scene matched byte-for-byte and by SHA-256.
- `MYGO_GPU=0`, CPU path observed, scale factor 1.0, headless `ui.Render` gate only; timed values are `Tester.Image()` rasterizations of the prebuilt display list built once per scene.
- Shadow blur was deterministic and changed 32616 pixels vs the no-blur control (25186 inside y=252..344, 7430 outside that band); control checksum `sha256:156b6725070715c5166c4a978ac41901a1b628ab7da9dde48048801267e31a25`.
- Timed/warmup renders matched the gate frame for every measured scene.

## Measurement metadata

- Host: Ubuntu 24.04.3 LTS, x86_64, kernel `6.8.0-147-generic`, `Intel(R) Xeon(R) Gold 5218 CPU @ 2.30GHz`, linux, 32 logical CPUs (2 sockets, 32 physical cores, 1 thread/core), virtualization `kvm`.
- GPU: none observed; acceleration: no usable physical GPU observed; virtual display device only, not used by MYGO_GPU=0.
- Power mode: `unspecified-no-readable-profile` (/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor is absent or unreadable). Load average: 11.62 / 10.00 / 8.98.
- Toolchain: `go1.27.5` (minimum `1.27.3`), `GOTOOLCHAIN=local`, `CGO_ENABLED=0`, Go `linux/amd64`.
- Harness binary SHA-256: `sha256:7654d6577649b70afd2d31b5f4a97fceaabed289d49f4f4949c87dcd2f1543cc`; Go binary SHA-256: `sha256:309fc42328fbde1e2e57f9f464c0114f7c2a87cd9096c054ea7fb258894168c9`.
- MyGo: `v1.0.0-beta.14` at `de401c21db371f73ddabc8e84c596c78105f31ac` (published `2026-12-17T19:24:32Z`); official main observed at `e1c08b24ddae6ff8bc2cdbc88ef684e8415d2ae2`.
- Repository: branch `wzzc-dev/mygo-paired-bench`, clean start `true`, head `6a6aba724347f59582633084af437cbb4c86766b`, harness fingerprint `sha256:7471db28f97e2a4cbcc6fb22795d96f21191dfcddcf963b725597f75d97998fd`.
- Baseline context: `benchmarks/competitors/mygo/baseline-context.json` at `sha256:ca1dd5e7a4758b5b3103bfe2098ed67138d2210102b38faa9abd89b7fe94a189`; separate labels only, paired=false, pooled=false, ratios=false, superiority=false.
