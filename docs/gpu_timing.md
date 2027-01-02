# Sun Vulkan GPU timing

## Round 16 C1: exact mode-0 fill SDF fast paths (rejected, rolled back)

Round 16 C1 was evaluated on 2026-12-30 on the Linux x86_64 development host
and is linked to item 610. This record is docs-only: the implementation and
regenerated SPIR-V were rolled back before any PR was opened, so the tree
contains no production or test change from this slice. The only surviving
artifact is this file; all existing documentation sections remain untouched.

**Status: rejected.** The implementation was provably pixel-identical and
passed every correctness gate, but the timing acceptance gates failed on all
three matched targets. No re-pairing was attempted, no GPUI ratio was
recomputed, and no superiority, parity, `presentMs`, hardware-GPU, or
aggregate-ratio claim is made. The evidence boundary is
`llvmpipe-vulkan-timestamp-query-not-hardware` (software Vulkan on CPU, not a
hardware GPU).

**Repository base:** fresh `origin/main`
`af7d14f67ccc0300d53912ca164a560574db23a5` (Round 16 K2, PR #103).
`origin/main` did not advance during the work. The rejected implementation
tree snapshot was `2f38bac8e904ee6a04d80db6b1f7378eea4fff59`, whose only
changes were `moui_sun/gpu/vulkan/shaders/sun_visual.frag` and
`moui_sun/gpu/vulkan/native/sun_spirv.h`.

### Historical baseline context (not new measurements)

PR #95 measured the pinned GPUI commit
`dae5f99965b8da7f845223060411f6ad9058de72` against Sun base
`502f0763f337bf118c7af9cbe84bd4c6397ea7ec` on llvmpipe Vulkan (warmup 1,
samples 7, iterations 1, two block-alternated runs per side). The checked-in
paired evidence reports:

| scene | Sun median ms (p95) | GPUI median ms (p95) | median ratio | Sun hash (`correctnessHashA`) |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 2.4943 (2.8947) | 1.2435 (1.455) | 2.0059 | 15921560541601309477 |
| `rounded` | 2.1882 (2.3717) | 1.2740 (1.505) | 1.7176 | 10928731965471346477 |
| `gradient` | 1.2416 (1.3186) | 1.5335 (2.863) | 0.8097 | 936910569251625576 |

The read-only audit also established that the matched scenes have
`pass_count == 0`: one render-pass clear plus one six-vertex draw per item,
with no multi-pass, descriptor, or barrier plumbing executing. The audit's
gain estimates for C1 (rect 8-18%, rounded 5-12%, gradient 5-12%) were model
estimates only, not measured evidence; this slice does not confirm them. C1
could not close the 50.2%/41.8% GPUI gap on `rect`/`rounded` and must not be
described as approaching parity.

### Rejected implementation and exactness argument

The candidate changed only the mode-0 fill branch (implemented as
`mode <= 0.5`) in `sun_visual.frag`. The baseline evaluated
`rounded_box_sdf(v_local - half_size, half_size, params.box.z)` followed by
`1.0 - smoothstep(-0.5, 0.5, dist)` for every mode-0 fragment. The rejected
branch was:

```glsl
float r = min(params.box.z, min(half_size.x, half_size.y));
vec2 q = abs(v_local - half_size) - (half_size - vec2(r));
float m = max(q.x, q.y);
if (q.x <= 0.0 || q.y <= 0.0) {
  dist = m - r;
} else {
  dist = length(q) - r;
}
if (dist <= -0.5) {
  alpha = 1.0;
} else {
  alpha = 1.0 - smoothstep(-0.5, 0.5, dist);
}
```

Exactness argument, valid for all finite mode-0 fill geometry and not special
cased by scene:

- If `q.x <= 0.0 || q.y <= 0.0`, at most one component is positive. When both
  are non-positive, `length(max(q, vec2(0.0)))` is `0`,
  `min(m, 0.0)` is `m`, and the sum is exactly `m`. When one component is
  positive, `length(max(q, vec2(0.0)))` is that positive component and equals
  `m`, while `min(m, 0.0)` is `0`, again summing to exactly `m`. Therefore
  `dist = m - r` is the same IEEE result as the baseline without the square
  root. The corner branch (`q.x > 0.0 && q.y > 0.0`) keeps
  `dist = length(q) - r`.
- After exact `dist` is computed, `dist <= -0.5` makes
  `smoothstep(-0.5, 0.5, dist)` return exactly `0`, so
  `alpha = 1.0 - 0.0 = 1.0` exactly and the polynomial can be skipped. All
  other fragments keep the unchanged `1.0 - smoothstep(-0.5, 0.5, dist)`.

No approximation, epsilon, edge-band constant change, coverage rewrite, or
scene-ID check was introduced. Stroke (mode 1), shadow (mode 2), path
(mode > 2.5), brush colour/premultiply, blend, scissor, wire format, and scene
definitions kept their byte-for-byte baseline behaviour. The baseline and
rejected shader SHA-256 hashes were
`57e46277e9375d466b0609b809c96df62bd66f92573d6ac7dbe9914153720bab` and
`28eb410b63d0536a7dbd301175b6185aeb43c356e93ea932ba268a206130ccbc`;
the baseline and rejected SPIR-V headers were
`447d1c76b1925e80c36d81f141c746e429a91315dee5d7101ea394dde8b90173` and
`244991d357c5e61a2c2fc6e181347dad53bbdd4e83958805775c514baed6dd45`.
Both production files are restored to the baseline hashes now.

### SPIR-V regeneration and loaded-shader verification

A real `glslangValidator` 11.0.0 was built locally (the host PATH did not
contain one): `/tmp/glslang-11.0.0-extract/build/StandAlone/glslangValidator`.
Its `--version` output reports `Glslang Version: 10:11.0.0`, `GLSL Version:
4.60 glslang Khronos. 11.0.0`, and Khronos Tool ID 8. Both baseline and
candidate GLSL were compiled from the checked-in sources using
`glslangValidator -V --target-env vulkan1.0 <source>`; no SPIR-V word was
hand-edited. Regeneration reproduced the baseline header byte-for-byte and
generated the candidate header at `/tmp/sun_spirv_generated.h`.

SPIR-V word counts (base 3088 -> candidate 3409 for the visual shader):

| array | base words | candidate words | change |
| --- | ---: | ---: | --- |
| `visual` (`kSun_sun_visual_spirv`) | 3088 | 3409 | changed |
| `vert` (`kSun_sun_spirv`) | 608 | 608 | byte-identical |
| `text` (`kSun_sun_text_spirv`) | 400 | 400 | byte-identical |
| `image` (`kSun_sun_image_spirv`) | 324 | 324 | byte-identical |
| `composite` (`kSun_sun_composite_spirv`) | 1991 | 1991 | byte-identical |

The regenerated shader was actually embedded and loaded: the release timing
binaries were SHA-256 `853174298d502055dfa713cea3d29530c88113c8f9f83f25cb9d6a357417d185`
(base) and `e86c89efe93e3533ecaccac84380a7c83de25719a08e0900d12fbdb06b28919f`
(candidate). The base binary contains the 3088-word base visual SPIR-V and not
the candidate; the candidate binary contains the 3409-word candidate SPIR-V
and not the base; both contain the four unchanged arrays. Both binaries
compiled shaders and ran under llvmpipe (`llvmpipe (LLVM 20.1.2, 256 bits)`,
driver `104865800`, API `1.4.318`, device type CPU). No Vulkan test target
was skipped on this host.

### Correctness before timing

Across all eight timing blocks (four per arm), every one of the 192
run-scene entries (16 entries per scene per arm, 32 per scene across all
blocks, 14 samples each) had
`hashA == hashB == hashFinal` and `byteIdentical == true`, with
`nonClearPixelCount == 262144`:

| scene | captured FNV-1a hash |
| --- | ---: |
| `rect` | 15921560541601309477 |
| `rounded` | 10928731965471346477 |
| `gradient` | 936910569251625576 |
| `shadow` | 16775552230607113713 |
| `clip` | 11228695872846663205 |
| `transform` | 14480275062811796169 |

All three target hashes match PR #95, and the non-target timing scenes were
unchanged too.

Tests on the rejected implementation tree before rollback:

- `moon test moui_sun_renderer/vulkan --target native`: 31/31 passed.
- `moon test tests/gpu_timing --target native`: 7/7 passed.
- `moon test tests/gpu_timing/scenes_wbtest.mbt --target native`: 7/7 passed.
- `moon test tests/vulkan_smoke --target native`: 2/2 passed.
- `node --test scripts/gpu-timing/validate-report.test.mjs`: 17/17 passed.
- `node scripts/run-vulkan-smoke.mjs`: passed on llvmpipe with proof
  `fnv1a64=6107042109939097997` and 18 repeat-identical features.

The checked-in report validator pins 7 samples and 2 runs, so it validated its
own 17 schema/statistic tests but was not used to accept the larger-n 14/4
timing reports; those reports were analyzed from the retained raw samples
using the same sorted-median and nearest-rank p95 definitions. On the reverted
tree, the same suites re-passed (31/31, 7/7, 7/7, 2/2, 17/17, smoke passed),
`moon fmt --check` passed, and `bash scripts/check-release.sh --quick` reported
`PASS (21 checks, 2 explicit SKIP)` (Linux IME desktop build skipped for
missing GTK3/GLib development headers; macOS native IME smoke skipped because
the host is not macOS; the renderer suite's GLES hybrid test also skipped for
no EGL display).

### Timing protocol, host, and retained raw artifacts

Host: Intel Xeon Gold 5218 at 2.30 GHz, 32 online vCPUs, 62 GiB RAM, Ubuntu
24.04.3 LTS, kernel `6.8.0-147-generic`, KVM virtual environment, Mesa
`25.2.8-0ubuntu0.24.04.4`, llvmpipe `LLVM 20.1.2, 256 bits`, driver
`104865800`, API `1.4.318`. MoonBit `0.1.20261126 (ccd306a 2026-11-26)`,
Node `v26.13.0`.

Eight block-alternated invocations were run in exact order `pre-b1`, `post-b1`,
`pre-b2`, `post-b2`, `pre-b3`, `post-b3`, `pre-b4`, `post-b4`, using the
release `tests/gpu_timing` binary (pre and post builds respectively) with:

```sh
<binary> --backend vulkan --warmup 1 --samples 14 --runs 4 --iterations 1 \
  --json-out /tmp/c1-evidence/<block>/report.json
```

Each block exited 0 with `scenes=24 runs=4 samples_per_run=14`,
`sampleCount=14`, `queryCompleteCount=14`, `pairedRatio=null`,
`superiorityClaim=false`, and boundary
`llvmpipe-vulkan-timestamp-query-not-hardware`. Raw logs, reports, and host
snapshots are retained at `/tmp/c1-evidence/{pre,post}-b{1..4}/` (not
committed); report SHA-256 manifest:

```text
pre-b1  e2a4c48784e13e8cb7d98da143c9cdf877783d7d03c61c1a04e7d35750da1c65
pre-b2  f7cd81d4ea8073b7b9527ea2bb1494c2e9bf52ffa151e0a1acfba7b437dfc7d3
pre-b3  83cad28cf43c284fb496469feff6a7c1e45b1008ced76dfb713219a23214c5ca
pre-b4  6fcd5aa24a317db08acd09e690e098ceeddd3ce23b1bdcb2141b15a026ca598e
post-b1 21d550b14e130bef414013d52bc563579c0ddf3e2378ac7b2d97e7ea5c1c38be
post-b2 c59959ad8475783c1e42742281e6f97a67123ae34f35f45d4ba96df7e8d6ca63
post-b3 5d22eaf95fbf5c76463e22a5d40ecc0d09971c99dcce5e101f59adc3384d0ff1
post-b4 46a371a9bdccb520599cca6449268a64ff18204443166db28992287a660a2b24
```

Run medians below are sorted medians of each run's 14 raw `gpuNs` samples,
in ms. The harness log's `median_ns` field is the unsorted middle array
element (`run.gpu_ns[run.gpu_ns.length()/2]`) and was not used as a run
median; the raw samples are retained in each report.

Raw run medians, matched targets (run indexes 1-4 in order):

| block | `rect` | `rounded` | `gradient` |
| --- | --- | --- | --- |
| `pre-b1` | 2.7411, 2.1972, 2.1555, 2.1280 | 2.2388, 2.0893, 2.2553, 2.1474 | 1.3664, 1.3291, 1.2472, 1.2162 |
| `post-b1` | 2.7145, 2.1021, 2.0443, 2.2175 | 2.4929, 1.5312, 1.4709, 1.4392 | 1.3055, 1.3302, 1.2221, 1.1685 |
| `pre-b2` | 2.7507, 2.1397, 2.2261, 2.1968 | 2.2574, 1.4001, 1.3860, 1.3064 | 1.1444, 1.1883, 1.2542, 1.1553 |
| `post-b2` | 2.6162, 2.1729, 2.0582, 2.5491 | 1.3904, 1.4642, 1.5726, 1.4300 | 1.4688, 1.1488, 1.2322, 1.1734 |
| `pre-b3` | 2.7275, 2.1411, 2.0389, 2.1779 | 1.4349, 1.5866, 1.4425, 1.3887 | 1.1897, 1.1957, 1.2219, 1.2403 |
| `post-b3` | 2.6551, 2.0505, 2.1519, 2.0253 | 2.0614, 1.3928, 1.3754, 1.1747 | 1.3085, 1.1834, 1.1588, 1.1676 |
| `pre-b4` | 2.5960, 2.0611, 2.0774, 2.1519 | 1.3564, 1.4314, 1.3690, 1.2825 | 1.1803, 1.1426, 1.2109, 1.1191 |
| `post-b4` | 2.5381, 2.0742, 2.0627, 2.0345 | 2.0386, 1.4022, 1.3810, 1.4850 | 1.2048, 1.1551, 1.2229, 1.3261 |

Raw run medians, other harness scenes:

| block | `shadow` | `clip` | `transform` |
| --- | --- | --- | --- |
| `pre-b1` | 11.6153, 11.9855, 12.5235, 12.1852 | 2.4201, 2.4624, 2.3756, 2.3920 | 1.1652, 1.1560, 1.1811, 1.1316 |
| `post-b1` | 12.0319, 11.6357, 12.2032, 12.2584 | 2.2499, 2.1628, 2.5520, 2.2748 | 1.2095, 1.0861, 1.0956, 1.1380 |
| `pre-b2` | 11.9978, 12.6339, 12.6465, 12.0384 | 2.0992, 2.6499, 2.3011, 2.4066 | 1.1059, 1.1405, 1.1172, 1.1040 |
| `post-b2` | 11.5667, 11.5450, 12.1052, 12.0359 | 2.4189, 2.4885, 2.3455, 2.2361 | 1.1496, 1.1379, 1.1556, 1.2233 |
| `pre-b3` | 12.3450, 12.6188, 12.7480, 12.7002 | 2.2919, 2.4615, 2.2730, 2.4647 | 1.1471, 1.0963, 1.2299, 1.1410 |
| `post-b3` | 13.4059, 13.0867, 13.0717, 13.1016 | 2.2555, 2.5277, 2.1878, 2.2108 | 1.0443, 1.0607, 1.0341, 1.0423 |
| `pre-b4` | 12.4539, 13.1270, 12.9816, 13.0839 | 2.2631, 2.3033, 2.2815, 2.2709 | 1.0874, 1.0311, 1.0676, 1.0368 |
| `post-b4` | 13.0395, 13.1211, 12.9092, 13.0818 | 2.2563, 2.3404, 2.2947, 2.2578 | 1.1096, 1.1329, 1.0861, 1.1214 |

### Load and contamination disclosure

The host was not idle and was contaminated throughout; values are disclosed,
not corrected or normalized. `/proc/loadavg` (1m / 5m / 15m):

| block | before | after |
| --- | --- | --- |
| `pre-b1` | 1.88 / 1.69 / 1.53 | 2.37 / 1.81 / 1.57 |
| `post-b1` | 1.62 / 1.56 / 1.52 | 1.66 / 1.56 / 1.52 |
| `pre-b2` | 1.47 / 1.53 / 1.51 | 1.43 / 1.52 / 1.51 |
| `post-b2` | 1.43 / 1.52 / 1.51 | 1.48 / 1.52 / 1.51 |
| `pre-b3` | 1.48 / 1.52 / 1.51 | 3.60 / 1.96 / 1.65 |
| `post-b3` | 3.60 / 1.96 / 1.65 | 3.47 / 1.97 / 1.65 |
| `pre-b4` | 3.47 / 1.97 / 1.65 | 3.35 / 1.97 / 1.66 |
| `post-b4` | 3.35 / 1.97 / 1.66 | 5.81 / 2.50 / 1.83 |

Persistent background CPU load included `census.exe` at approximately 93-100%
in every snapshot, plus `codex` up to 15.4%, `opencode` up to 30.8% (`post-b3`
after snapshot), and `esbuild`, `magpie`, `orca-agent`, and `claude` around
7.1-7.7%. Top reported 1372 tasks with 548 zombies and 11 users. The host
drifted hotter from `pre-b3` onward. This contamination is part of the record
and is not excluded from the reports; it independently weighs against
accepting the timing pool, but the measured gate misses below already reject
the slice.

### Clean pooled statistics and acceptance

The pre-declared clean-pool rule, applied against each block's four-run batch
median per scene, excludes a scene-run whose run median exceeds 1.3x that
batch median. Excluded scene-runs were: `pre-b2#1` for `rounded` (2.2574 ms
vs block median 1.3931 ms, ratio 1.6205), and `post-b1#1` (2.4929 ms vs
1.5011 ms, ratio 1.6608), `post-b3#1` (2.0614 ms vs 1.3841 ms, ratio 1.4893),
and `post-b4#1` (2.0386 ms vs 1.4436 ms, ratio 1.4122) for `rounded`. No
other scene-run was excluded. All excluded runs remain in the raw reports.

Clean pooled statistics (median-of-medians / nearest-rank pooled p95, ms):

| scene | pre clean MoM | post clean MoM | median ratio | pre clean p95 | post clean p95 | p95 ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 2.1667 | 2.1270 | 0.9817 | 2.8481 | 2.8391 | 0.9968 |
| `rounded` | 1.4314 | 1.4300 | 0.9990 | 2.5187 | 1.7951 | 0.7127 |
| `gradient` | 1.2033 | 1.2135 | 1.0084 | 1.4315 | 1.4685 | 1.0259 |
| `shadow` | 12.5711 | 12.5838 | 1.0010 | 13.6308 | 13.5152 | 0.9915 |
| `clip` | 2.3395 | 2.2663 | 0.9687 | 2.8108 | 2.9395 | 1.0458 |
| `transform` | 1.1244 | 1.1155 | 0.9921 | 1.3261 | 1.3512 | 1.0189 |

Clean run/sample counts: `rect`, `gradient`, `shadow`, `clip`, and `transform`
each retain 16 runs / 224 samples per arm; clean `rounded` retains 15 runs /
210 samples pre and 13 runs / 182 samples post.

Target acceptance and PR #95 audit ceilings:

| scene | median <= 0.95 x pre | p95 <= 0.95 x pre | post MoM <= audit ceiling | post p95 <= audit ceiling |
| --- | --- | --- | --- | --- |
| `rect` | 0.9817 — FAIL | 0.9968 — FAIL | 2.1270 <= 2.3696 PASS | 2.8391 <= 2.750 FAIL |
| `rounded` | 0.9990 — FAIL | 0.7127 PASS | 1.4300 <= 2.0788 PASS | 1.7951 <= 2.253 PASS |
| `gradient` | 1.0084 — FAIL | 1.0259 — FAIL | 1.2135 <= 1.1795 FAIL | 1.4685 <= 1.252 FAIL |

The non-target scenes stayed within +5% on both median and p95 ratios
(`shadow` 1.0010/0.9915, `clip` 0.9687/1.0458, `transform` 0.9921/1.0189).
For transparency, raw (unclean) pooled medians/p95 were: pre
`rect` 2.1667/2.8481, `rounded` 1.4332/2.5438, `gradient` 1.2033/1.4315,
`shadow` 12.5711/13.6308, `clip` 2.3395/2.8108, `transform` 1.1244/1.3261;
post `rect` 2.1270/2.8391, `rounded` 1.4517/2.3911,
`gradient` 1.2135/1.4685, `shadow` 12.5838/13.5152, `clip` 2.2663/2.9395,
`transform` 1.1155/1.3512. If the exclusion rule is instead read across the
whole arm batch for `rounded`, pre additionally excludes `pre-b1#1`-`#4`
(2.2388, 2.0893, 2.2553, 2.1474) plus `pre-b2#1`; clean pre becomes 11 runs /
154 samples at MoM 1.3887 ms / p95 1.6357 ms vs post 1.4300/1.7951, failing
both target gates (+2.98% median, +9.74% p95). Other scenes are unchanged.
Either literal reading of the pre-declared rule fails acceptance.

### Verdict

**Round 16 C1 fails acceptance and is rejected.** Every target misses at
least one mandatory gate: `rect` misses both the 5% median and 5% p95 gates
and the p95 ceiling; `rounded` misses the 5% median gate despite passing p95
and both ceilings; `gradient` misses both 5% gates and both ceilings.
Correctness, parity, tests, validator, smoke, and loaded-SPIR-V checks all
pass, but performance acceptance does not. Production and test changes were
reverted; the tree contains only this docs-only rejection record. No GPUI
re-pairing was run because that step applies only to an accepted slice. No
hardware GPU, `presentMs`, aggregate ratio, GPUI parity, or superiority claim
is made.

## M0: Vulkan pipeline-statistics attribution counters (evidence only, GPU partial)

M0 was measured on 2026-12-30 on the Linux x86_64 development host and is
linked to item 610. It is a bounded measurement-completeness increment only:
the runtime reports `/tmp/m0-evidence/run1/report.json` and
`/tmp/m0-evidence/run2/report.json` are local evidence and are not committed.
Counters are llvmpipe software-Vulkan attribution evidence, not a timing win,
a hardware-GPU observation, `presentMs`, an ADR 0084 gate pass, competitor
parity, an aggregate ratio, or a superiority claim. GPU maturity remains
`partial`.

**Repository base:** fresh `origin/main`
`1ac30fd43a92d513717361087d8d7c719d481fa0` (PR #114 merged). The PR head
commit carries this record; exact head, PR URL, and CI state are recorded in
the PR and item 610 comment.

### Feature-checked query boundary

The timing session queries `VkPhysicalDeviceFeatures.pipelineStatisticsQuery`
and `VK_EXT_pipeline_statistics_query` only when creating the timing device
with `enable_pipeline_statistics=1`; normal proof and presentation contexts
keep `enable_pipeline_statistics=0`, so device selection and rendering
requirements are unchanged. The timing device enables the core feature when
advertised and enables the extension when advertised. If advertised support is
present but the query entry points or query-pool creation fail, session
creation fails closed instead of pretending counters were unavailable.

When neither the feature nor the extension is advertised, no statistics query
pool is created; the timing record carries `available=false`, reason code 1,
zero query flags, and zero counter slots. The MoonBit decoder rejects
non-zero counters in that unavailable record, and
`SunGpuPipelineStatistics::unavailable_reason()` emits:

`SKIP: pipeline statistics unavailable: VkPhysicalDeviceFeatures.pipelineStatisticsQuery is not advertised`

The report then has `pipelineStatistics.available=false`, the explicit
`SKIP:` reason, no `counts`/`model`/`deltas` fields, and `queryFlags=0`; the
runner validates that unavailable report and treats it as skipped, never
passed. Historical reports without a `pipelineStatistics` section remain
valid. The unsupported-device branch is covered by timing whitebox tests and
the report validator tests; it was not exercised at runtime on this host
because the feature is advertised here.

The statistics query pool is bounded: `queryCount=1` per frame,
`VkQueryType=VK_QUERY_TYPE_PIPELINE_STATISTICS`, and pipeline-statistics flag
mask `0x7FF` (2047), recording the 11 available counters:
input-assembly vertices and primitives, vertex-shader invocations,
geometry-shader invocations and primitives, clipping invocations and
primitives, fragment-shader invocations, tessellation-control patches,
tessellation-evaluation invocations, and compute invocations. The statistics
query is issued on a separate command buffer and query pool after the
timestamp window; it re-records the same frame outside the window, ignores
the statistics submit time, and does not change the timed timestamp query or
draw command stream. The evidence boundary is
`llvmpipe-vulkan-pipeline-statistics-outside-window-not-hardware`.

### Device, protocol, and attribution table

The probe ran twice with the fixed protocol:
`--backend vulkan --warmup 1 --samples 7 --runs 2 --iterations 1`. Host and
versions: Intel Xeon Gold 5218 @ 2.30 GHz, 32 online vCPUs, 62 GiB RAM,
Ubuntu 24.04.3 LTS, kernel `6.8.0-147-generic`, Mesa
`25.2.8-0ubuntu0.24.04.4`, MoonBit `0.1.20261126 (ccd306a 2026-11-26)`, and
Node `v26.13.0`. Device identity observed in both reports: llvmpipe
`(LLVM 20.1.2, 256 bits)`, driver version `104865800`, Vulkan API `1.4.318`,
device type `cpu`, timestamp period `1`, timestamp valid bits `64`.

Advertised support: `VkPhysicalDeviceFeatures.pipelineStatisticsQuery=true`
and `VK_EXT_pipeline_statistics_query=false`; counters were observed via the
advertised core feature, with `queryFlags=2047` and `queryCountPerFrame=1`.
The extension-advertised-only branch is accepted by the identity and
validator tests but was not observed at runtime on this llvmpipe host because
the extension is not advertised.

All six timing scenes produced identical observed counts in warmup, every
sample, both runs in a probe execution, and across the two probe executions:

| scene | IA vertices | IA primitives | vertex-shader invocations | clipping invocations / primitives | fragment-shader invocations | modeled raster area | edge allowance | fragment upper bound | fragment overdraw delta | upper-bound margin |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rect` | 384 | 128 | 384 | 128 / 0 | 200704 | 200704 | 14592 | 215296 | 0 | 14592 |
| `rounded` | 270 | 90 | 270 | 90 / 0 | 246420 | 246420 | 13500 | 259920 | 0 | 13500 |
| `gradient` | 72 | 24 | 72 | 24 / 0 | 306688 | 306688 | 11856 | 318544 | 0 | 11856 |
| `shadow` | 78 | 26 | 78 | 26 / 0 | 1035192 | 1035192 | 12928 | 1048120 | 0 | 12928 |
| `clip` | 432 | 144 | 432 | 144 / 0 | 180960 | 180960 | 16576 | 197536 | 0 | 16576 |
| `transform` | 66 | 22 | 66 | 22 / 4 | 220670 | 220670 | 6412 | 227082 | 0 | 6412 |

Geometry-shader invocations/primitives, tessellation-control patches,
tessellation-evaluation invocations, and compute invocations were all `0/0`
for every scene. Vertex-shader and input-assembly vertex counts match the
static geometry expectations for all six scenes (notably 384/270/72 for
`rect`/`rounded`/`gradient`), with vertex delta `0` and input-assembly
primitive/clipping-invocation deltas `0`. Fragment-shader invocations are
positive, at least the modeled item raster area, and within the modeled upper
bound. The allowance formula is
`per item: 2*(rasterWidth+rasterHeight)+4; software llvmpipe modeled bound, not hardware guarantee`;
`transform` uses rotated-footprint bounding boxes. The harness and validator
reject missing, malformed, repeated-drift, below-area, over-bound, or
inconsistent counters rather than copying report expectations.

### Repeatability and correctness hashes

The two probe executions reported the same counters, model bounds, deltas, and
hashes for every scene and run. Correctness captures A, B, and final were
byte-identical (`byteIdentical=true`), with `nonClearPixelCount=262144` for
every scene. The matched scenes retain the PR #95 hashes exactly:

| scene | hashA / hashB / hashFinal in runs 1 and 2 |
| --- | ---: |
| `rect` | 15921560541601309477 |
| `rounded` | 10928731965471346477 |
| `gradient` | 936910569251625576 |

The other timing scenes also repeated exactly across runs and executions:
`shadow` `16775552230607113713`, `clip` `11228695872846663205`, and
`transform` `14480275062811796169`.

### Tests and validator coverage

Local validation passed: full Vulkan package tests 35/35; timing whitebox
tests 10/10 (including identity flag parsing, available-counter decoding,
unavailable `SKIP:`/zero-slot decoding, and malformed-record rejection); scene
whitebox tests 7/7; `tests/gpu_timing` tests 7/7; report-validator tests
26/26; the validator CLI accepted both fixed-protocol reports;
`scripts/run-gpu-timing.mjs` accepted the fixed-protocol run and reported
`pipelineStatistics=available`; `moon fmt --check` and `moon check` passed.
The validator recomputes timing medians/p95, geometry expectations, raster
bounds, and deltas from its own constants, preserves all existing timing
fields and summaries, accepts historical reports without counters, accepts
explicit unavailable reports, and fails closed on mixed or partial presence,
availability/reason mismatches, negative/non-integer/unsafe/string/zero/
under-area/over-bound counters, geometry/tessellation/compute work, clipping
overflow, tampered model/deltas, repeatability or protocol mismatches, and
observed-counter fields on unavailable records.

CI state is not claimed in this docs record; it is recorded on the PR and item
610 comment after the branch is pushed.

### Host load and contamination disclosure

The host was not idle and was contaminated continuously; measurements were
disclosed, not normalized or corrected. `/proc/loadavg` (1m / 5m / 15m) and
census snapshots around the two probe executions (UTC):

| probe | before | after |
| --- | --- | --- |
| run 1 (2026-12-30T05:24:32Z to 05:24:36Z) | 1.81 / 1.75 / 2.42 | 1.83 / 1.76 / 2.42 |
| run 2 (2026-12-30T05:24:37Z to 05:24:40Z) | 1.83 / 1.76 / 2.42 | 1.92 / 1.78 / 2.42 |

The snapshot reported 3 users, 1421 tasks, and 548 zombies; the second probe
saw tasks 1421 then 1418 and the same 548 zombies. Persistent top CPU
consumers included `census.exe` at 99.9%, `qemu-system-x86` at 41.4%,
`MainThread` at 15.3%, `magpie` at 6.7%, multiple `codex` processes around
1.7-2.2%, `orca-agents` at 1.4%, and `ssh` at 2.6% in the before snapshot.
No timing comparison, improvement, or superiority claim is made from these
loaded probes; the counters are attribution evidence only.

### Evidence limits and unknowns

This slice observes only llvmpipe software Vulkan on this CPU host. No
hardware GPU, physical-desktop L3, `presentMs`, ADR 0084 gate pass, competitor
parity, aggregate ratio, or superiority is claimed. Runtime counters on
hardware adapters, macOS Metal, Windows, Android, or GLES/D3D12 are unobserved.
The runtime unavailable branch and extension-only branch were not exercised on
this host because llvmpipe advertises the core feature and not the extension;
both are covered by whitebox/validator tests. Because the statistics query is
outside the timestamp window on a separate command buffer, the counters
attribute the frame command stream without asserting statistics-query overhead
or timing neutrality beyond preserving the existing timed timestamp stream.

## macOS hosted-runner Metal GPU-command timing (bounded, GPU partial)

A bounded macOS Metal timing probe observed real `MTLCommandBuffer` GPU command
timestamps and separate CPU-submit durations on the hosted `macos-latest`
runner for the shared six GPU timing scenes. This section records fresh PR #150
CI run `53067211883` (terminal `success`, created `2027-01-01T01:10:38Z` and
completed `2027-01-01T01:30:30Z`), macOS job `164326019810` (success
`2027-01-01T01:10:41Z`–`2027-01-01T01:13:37Z`, runner
`GitHub Actions 1000006192`), artifact `18372098646`
(`moui-sun-macos-metal-timing-evidence`, 24621 bytes, digest
`sha256:a11b999d3ef0703ac51e4a46201bf263226b426d220585810f4107fa0148eb0b`)
at probe head `b2d3613def4f6b48e5b2b2dc7082f618813fb73f` on fresh base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`; the docs/scorecard follow-up does
not change probe code. Both independent invocations validated as `passed` under
boundary
`macos-hosted-runner-metal-gpu-timestamp-present-latency-not-physical-hardware-not-physical-desktop-L3`.

### Scope, scene mapping, and correctness before timing

The scene builders in `tests/macos_metal_timing/scenes.mbt` are byte-identical
to `tests/gpu_timing/scenes.mbt`: `rect`, `rounded`, `gradient`, `shadow`,
`clip`, and `transform`, in that order, at 512x512 scale factor 1 on an
`RGBA8Unorm` render target. Clear colors, geometry, brushes, transform
matrices, clip rectangles, shadow specifications, and the `shadow` scene's
blur filter are unchanged. The harness wraps the existing visual renderer
encoding in a timed proof-style offscreen command buffer; it does not alter
rendering behavior, pixels, blend/geometry semantics, or smoke markers.

Each scene is read back as 512x512 RGBA8 (`1048576` bytes; clear is
`(0.97, 0.98, 1.0)` for `rect` and the scene's own clear for the others).
Before timing, two captures are repeated for byte identity and a third final
capture runs after timing. GPU timing is admitted only when captures are
byte-identical, non-blank (`nonClearPixelCount > 0`), and have a recorded
FNV-1a64 hash. The validator rejects missing readback, blank captures, or
mismatched repeat facts.

| scene | FNV-1a64 correctness hash | non-clear pixels | repeat identical |
| --- | ---: | ---: | --- |
| `rect` | 15921560541601309477 | 262144 | true |
| `rounded` | 7233562865742005421 | 262144 | true |
| `gradient` | 5151462482196370831 | 262144 | true |
| `shadow` | 37245600029084612 | 262124 | true |
| `clip` | 15679298457604310437 | 262144 | true |
| `transform` | 9949599965890872057 | 262144 | true |

All three captures in every internal run and both independent invocations
matched these hashes and counts. They are Metal-specific observed values; they
are not claimed to equal the Vulkan/llvmpipe hashes in the sections above, and
this slice does not claim cross-backend pixel parity.

### Device identity, environment, and honest boundary

`MTLCreateSystemDefaultDevice()` returned `Apple Paravirtual device`
(`registryID=4294967697`), `unifiedMemory=true`, `lowPower=false`,
`removable=false`, `headless=false`. Advertised support was
`familyMask=1951` (`Apple1`, `Apple2`, `Apple3`, `Apple4`, `Apple5`,
`Common1`, `Common2`, `Common3`, `Mac2`) and `featureSetMask=31`
(`macOS_GPUFamily1_v1`, `_v2`, `_v3`, `_v4`, `macOS_GPUFamily2_v1`).
Metal SDK maximum allowed version was `260500` (macOS 26.5), minimum required
`260000` (macOS 26.0), clang `21.0`. The host reported OS `26.7.3` build
`25G342`, `Xcode 26.6; Build version 17F113`, Metal SDK `26.5 (25F70)`,
`Darwin 25.6.0 arm64`, and runner image
`ImageOS=macos26;ImageVersion=20261215.0569.1`.

The observed device identity is classified honestly as
`observed-metal-default-device-identity-not-physical-hardware`, with
`hardwareGpuProven=false`. The hosted runner's device is named `Apple
Paravirtual device`; this evidence does not establish physical GPU hardware,
physical-desktop L3, competitor parity, superiority, ADR gate pass, or timing
gate pass.

### Protocol, timestamp semantics, and statistics

Two independent invocations (`run-a` and `run-b`) each ran warmup 1, 7 samples
per run, 2 runs, and 1 iteration per sample (`14` pooled samples per scene
per invocation) with a 90000 ms timeout budget. GPU duration comes from real
`MTLCommandBuffer.GPUStartTime` and `GPUEndTime`, converted from host uptime
seconds with `(GPUEndTime - GPUStartTime) * 1000`; no Mach timebase is applied
to these host-second fields. CPU submit duration uses a separate
`mach_continuous_time()` window from command-buffer creation through commit
and `waitUntilCompleted`, converted through `mach_timebase_info` (`125/3`
ticks-to-nanoseconds on the runner) and kept separate from GPU time. Missing,
non-finite, negative, or non-positive GPU intervals fail closed; no fallback
timing is synthesized.

Medians are sorted medians and p95 is nearest-rank
(`rank = ceil(0.95*n)`, `index = rank-1`), matching
`scripts/gpu-timing/validate-report.mjs`. Values below are rounded to three
decimal places from the raw report statistics; timings naturally vary across
invocations and are not required to match.

| scene | run A GPU median / p95 ms | run A CPU median / p95 ms | run B GPU median / p95 ms | run B CPU median / p95 ms |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 1.480 / 3.136 | 1.945 / 3.832 | 1.370 / 2.149 | 1.740 / 2.660 |
| `rounded` | 1.311 / 32.923 | 1.872 / 33.560 | 1.583 / 2.827 | 2.062 / 3.253 |
| `gradient` | 1.501 / 42.202 | 2.033 / 42.769 | 1.570 / 9.270 | 1.953 / 9.617 |
| `shadow` | 1.797 / 21.709 | 2.363 / 22.137 | 2.642 / 3.001 | 3.087 / 3.627 |
| `clip` | 1.354 / 2.965 | 1.722 / 3.508 | 1.444 / 1.801 | 1.860 / 2.573 |
| `transform` | 1.154 / 2.313 | 1.572 / 2.601 | 1.530 / 1.797 | 1.971 / 2.396 |

### Present latency, cleanup, and repeat facts

No `CAMetalLayer` drawable, window, or `addPresentedHandler` presentation path
exists in this bounded offscreen slice. Both reports therefore record
`present-latency-unobserved` with reason
`no CAMetalLayer drawable/addPresentedHandler presentation path in bounded offscreen slice`,
`presentMs=null`, and per-scene present fields null. No present value is
fabricated, and `presentMs` measurement remains unobserved.

Both invocations report complete cleanup: `contextReleased=true`,
`commandBufferReleased=true`, `textureReleased=true`, `deviceReleased=true`,
`drawableCreated=false`, `layerCreated=false`, `windowCreated=false`, and
`complete=true`. Cross-run validation confirms equal status, boundary, device
identity, environment, protocol, scene set, correctness hashes, and non-clear
counts; timing values need not match and are not compared as equal.
All six claim flags remain `false`: `hardwareGpu`, `physicalDesktopL3`,
`competitorParity`, `superiority`, `adrGatePass`, and `timingGatePass`.

Raw report SHA-256s are `47fc5cce2bcd9ac7d851f6b6bae0e19721ae41f7dd72729c7bb7f25e86af2522`
(`run-a/report.json`) and
`1d9355fc5d9d93d30a829a728e6c9f2356636ea7f87090c8e2903ae718042250`
(`run-b/report.json`). The downloaded artifact archive SHA-256 matched the
recorded digest, and pair validation reported `status=passed` with
`deviceIdentityEqual=true`, `environmentEqual=true`, `protocolEqual=true`,
`sceneSetEqual=true`, `correctnessHashesEqual=true`, `nonClearCountsEqual=true`,
`stageEqual=true`, `reasonEqual=true`, and `timingNeedNotMatch=true`.

### Tests, validator, and remaining unknowns

The strict validator fails closed on missing, negative, infinite, or
non-positive timestamps, mixed GPU/CPU/present fields, missing or blank
readback, wrong scene set, wrong boundary, missing device identity, claimed
hardware/desktop/competitor/gate/superiority flags, malformed statistics, and
SKIP-as-passed shapes, while accepting explicit honest SKIP or failed reports
with concrete stage and reason. Local validation passed `node --check`,
validator/runner tests `24/24`, existing GPU timing validator tests `26/26`,
`tests/macos_metal_timing` `11/11`, `tests/gpu_timing` `7/7`,
`moui_sun_renderer/metal` `106/106`, `moon fmt --check`, and
`moon check --target native`. On Linux, the runner emitted explicit matching
SKIP reports with stage `metal-device` and reason
`Metal default device unavailable on this host`, and pair validation accepted
the honest SKIP shape.

Hardware GPU classification, physical-desktop L3, real present-handler
latency, paired GPUI Metal timing, runtime Metal behavior on a physical
machine, and cross-backend CPU parity remain unobserved. GPU maturity remains
`partial`; this bounded hosted-runner Metal command-timestamp slice is not a
hardware-GPU, present-latency, competitor-parity, superiority, or gate-pass
claim.
