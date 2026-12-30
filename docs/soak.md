# Sun long-running stability soak (lab-only)

`tools/soak/` is a **lab-only / reference-only** harness for Sun's
long-running renderer stability gate. It is not part of the production
runtime closure, it adds no runtime dependency, and it never links Skia.
The root `moon.work` is unchanged.

## Modes and evidence boundaries

- `bounded-smoke` — deterministic synthetic CI smoke (12 seconds, seed
  `20261227`, CPU `cpu-raster`, 24 frames). `resultKind` is `bounded-smoke`
  and the evidence boundary is
  `lab-only-reference-only-bounded-smoke-not-72h-observation`.
- `bounded-soak` — lab-only **real-process** bounded observation. The
  requested window must be 60–3600 seconds (one hour maximum, default and
  checked-in config 1800 seconds), far below the 72-hour gate. `resultKind`
  is `bounded-soak` and the evidence boundary is
  `lab-only-real-process-bounded-soak-not-72h-observation`. It observes real
  CPU raster frames and real process RSS from a spawned workload. It never
  claims real-window presentation or physical GPU behaviour.
- `soak` — the unchanged 72-hour gate. It requires an observation window of
  at least 259200 seconds (72h); command mode records only the workload exit
  code and stays `resultKind: "unknown"`.

## What it records

Every report uses schema version 1 (`moui-sun-soak-report`) and records:

- crash / termination / non-zero exit (`events` + `exitCode`);
- dropped presents and failed presentations;
- GPU device-loss events;
- CPU fallback events, each with a `reason` and `rendererPath`;
- RSS or allocated-memory samples with first/last/growth;
- `frameMs` samples with a median/p95 summary (recomputed by the validator
  from the samples, never trusted blindly);
- host, backend, scenario, build/revision, seed/config, and the
  observation window (`start`, `end`, `durationSeconds`).

A `bounded-soak` report additionally records the real workload protocol
version, sample source (`real-process-stdout`), exact wall-clock window
(start, end, actual duration, requested duration, timeout grace, kill
escalation), workload lifecycle (command, args, PID, raw/reported exit code,
signal, timeout/kill flags, spawn error), protocol line count and errors,
and ordered before/during/after host-load snapshots with unrelated-process
disclosure.

Capabilities that were not actually exercised stay `"unknown"`. A
`bounded-smoke` or `bounded-soak` report never claims 72-hour stability:
`claims72h` and `longRunClaimed` must be `false`, `72h-stable` is a
forbidden claim, and `72h-stable` cannot be listed in `summary.claims`.
For a CPU bounded-soak observation, `real-window-presentation` and
`physical-gpu` must stay `"unknown"`; `crash-termination`, `frame-timing`,
and `memory-growth` may be `"observed"` only when the real process actually
produced the corresponding evidence. GPU device loss, dropped/failed
presents, and CPU fallback stay `"unknown"` unless the protocol actually
reported such an event (the CPU bounded-soak validator rejects GPU/fallback
events, since they cannot be observed on the CPU workload).

## Bounded smoke (CI path)

```sh
node --test tools/soak/run.test.mjs tools/soak/validate.test.mjs \
  tools/soak/bounded-soak.test.mjs
node tools/soak/run.mjs --config tools/soak/bounded-smoke.json --deterministic \
  --out artifacts/soak
node tools/soak/run.mjs --deterministic --out artifacts/soak-repeat
cmp artifacts/soak/report.json artifacts/soak-repeat/report.json
node tools/soak/validate.mjs --expect-mode bounded-smoke artifacts/soak/report.json
node tools/soak/validate.mjs --expect-mode bounded-smoke artifacts/soak/config.json --config
```

The bounded smoke is deterministic: fixed seed `20261227`, CPU `cpu-raster`,
24 frames over 12 seconds, fixed host/build/revision/window. Two runs are
byte-identical. It validates the harness, schema, and failure handling; it
does **not** prove 72-hour stability, real-window presentation, or physical
GPU behaviour.

## Bounded real-process soak (lab-only, not CI)

The checked-in config `tools/soak/bounded-soak.json` selects CPU
`cpu-raster`, a 1800-second requested window, a 60-second hard-timeout grace,
protocol `moui-sun-soak-jsonl-v1`, and the bounded-soak evidence boundary.
The validator enforces 60 ≤ `durationSeconds` ≤ 3600 and
`timeoutGraceSeconds` ≤ 300.

### Workload JSONL stdout protocol

The harness spawns the real workload and parses its stdout as strict JSONL.
Each line must be a JSON object with an exact key set:

- frame sample: `{"type":"frame","timestampSeconds":0.039,"frameMs":37.52}`
  with positive finite `frameMs` and a non-negative finite
  `timestampSeconds`;
- memory sample: `{"type":"memory","timestampSeconds":1.002,"rssBytes":5230592}`
  with a positive safe-integer RSS byte count;
- optional real event:
  `{"type":"crash","timestampSeconds":12.5,"node":"workload","reason":"real CPU raster render failed"}`.
  Event types are `crash`, `non-zero-exit` (optional non-negative integer
  `exitCode`), `cpu-fallback` (optional `rendererPath`), `dropped-present`,
  `failed-present`, and `gpu-device-loss`. `node` and `reason` must be
  non-empty strings.

`timestampSeconds` values are workload-relative monotonic seconds and must
be globally non-decreasing across all protocol lines. Malformed JSON, empty
lines, unknown types, unknown keys, non-finite values, non-positive
`frameMs`, invalid/zero/fractional `rssBytes`, and backward timestamps are
rejected; the parser never fills missing values.

### Real workload

`tools/soak/workload/` is the minimal real workload. It repeatedly renders
the CPU benchmark's 512x512 gradient scene through
`SunRasterRenderer::render`, emits one frame sample per real render using
the native monotonic clock, and emits a real current-process RSS sample at
start, about once per second, and at the end (Linux `/proc/self/statm`,
macOS `task_info`, Windows `GetProcessMemoryInfo`). A render or RSS-probe
failure emits a `crash` event and exits 1. It never sleeps, seeds, or fills
timestamps or memory values.

```sh
moon fmt --check tools/soak/workload
moon check tools/soak/workload --target native
moon run tools/soak/workload --target native -- --duration-seconds 2 \
  > /tmp/soak-workload-short.jsonl
```

This short correctness check is not evidence; only a complete real window
that passes the validator is eligible for bounded observation evidence.

### Harness, timeout, and host disclosure

```sh
node tools/soak/run.mjs --config tools/soak/bounded-soak.json \
  --out artifacts/soak-bounded -- \
  moon run tools/soak/workload --target native -- --duration-seconds 1800
node tools/soak/validate.mjs --expect-mode bounded-soak \
  artifacts/soak-bounded/report.json
node tools/soak/validate.mjs --expect-mode bounded-soak --config \
  artifacts/soak-bounded/config.json
```

The harness runs with a hard timeout of requested duration + grace, sends
`SIGTERM` on timeout, and escalates to `SIGKILL` after 5 seconds (the
documented kill escalation). It captures stdout/stderr capped at 64 MiB /
4 MiB; exceeding the stdout cap kills the workload and is a protocol error.
It writes `config.json`, `report.json`, `workload.stdout.jsonl`,
`workload.stderr.log`, and `run.log` under the output directory. `run.log`
records host, build, revision, window timestamps, protocol details, summary,
and the before/during/after host-load snapshots.

Host metadata uses `HOSTNAME`/`COMPUTERNAME` when set and falls back to the
OS hostname, platform, and architecture, `SOAK_BUILD` (default
`moon-native-lab`), and `SOAK_REVISION` or git `HEAD`; `unknown`,
`unknown/...`, synthetic, and deterministic values are rejected. Host-load
disclosure records load average, CPU count, available/total memory,
platform/arch, and `unrelatedProcesses` via `ps` (status `observed` or
`unavailable`, filtering harness and direct launcher PIDs); a descendant
workload row may still be disclosed and is identified as the expected
workload, as in the recorded observation. It is disclosure, not a quiet-host
claim, and the validator requires ordered before ≤ during ≤ after snapshots
anchored to the observation window.

The validator documented window tolerances are 5 seconds: actual wall-clock
duration must be at least requested − 5s and at most requested + grace +
5s kill escalation + 5s tolerance; the first sample timestamp must be within
5s of the workload origin, the last sample must reach requested − 5s, and no
sample may exceed requested + grace + 5s + 5s.

### Outcomes and fail-closed validator

- `passed` requires exit code 0, no crash/termination/non-zero-exit event,
  an unmalformed protocol, at least one real frame sample, at least two
  valid real RSS samples, positive finite frameMs values, monotonic
  timestamps, recomputed frame/memory summaries matching the samples, and
  window coverage within tolerance.
- `failed` is recorded for non-zero exit, spawn error, timeout, terminating
  signal, stdout overflow, malformed protocol, a CPU fallback/GPU event on a
  CPU workload, or a short/overlong observation window.
- `unknown` is recorded when the workload exits 0 but frame or memory
  observations are missing. It is not a pass: the validator still reports
  errors and exits 1.

`tools/soak/validate.mjs` exits 1 for every `failed` and `unknown`
bounded-soak report; only a complete, internally consistent real bounded
observation prints `PASS`. Wrong mode/resultKind/boundary, synthetic
metadata/sample source, non-RSS memory, wrong summary values, unsupported
capabilities, or 72h claims are rejected.

## Recorded bounded observation (2026-12-30)

One authorized lab observation on the CPU `cpu-raster` workload ran once with
the checked-in `tools/soak/bounded-soak.json` config; it was not rerun:

```sh
SOAK_REVISION=337a13b995d2fa665a9b7bebd2c353ce7acb0af3 \
  SOAK_BUILD=moon-native-lab \
  node tools/soak/run.mjs --config tools/soak/bounded-soak.json \
  --out artifacts/soak-bounded -- \
  moon run tools/soak/workload --target native -- --duration-seconds 1800
```

- Host/build/revision: `ubunutu2404/linux/x64` (Linux x64, 32 CPUs), build
  `moon-native-lab`, revision `337a13b995d2fa665a9b7bebd2c353ce7acb0af3`;
  backend `cpu`, scenario `cpu-raster`, rendererPath `cpu`, protocol
  `moui-sun-soak-jsonl-v1`, boundary
  `lab-only-real-process-bounded-soak-not-72h-observation`.
- Window: `2026-12-30T08:45:00.536Z` to `2026-12-30T09:15:04.640Z`,
  requested duration 1800s, actual wall-clock duration 1804.104s, 60s
  timeout grace, 5s kill escalation.
- Lifecycle: the `moon` launcher PID 4093390 spawned and the expected
  `workload.exe` PID 4094269 was observed at 99.9% CPU in the during
  host-load row; raw and reported exit code 0, no signal, timeout, kill
  escalation, spawn error, stdout overflow, or stderr truncation.
- Protocol: 42,624 lines, malformed `false`, errors `[]`, events `[]`; no
  crash, non-zero-exit, cpu-fallback, dropped-present, failed-present, or
  gpu-device-loss event was recorded.
- Samples: 40,858 real frames with median 42.084 ms, p95 59.864 ms, min
  37.88001800000001 ms, max 72.041161 ms; 1,766 real RSS memory samples
  with first 5,234,688 bytes, last 5,488,640 bytes, and growth 253,952
  bytes.

Host-load disclosure (all snapshots observed with 32 CPUs, Linux x64,
memory total 67,418,738,688 bytes):

| Snapshot | observedAt | Load 1/5/15 min | Memory available | Process rows |
| --- | --- | --- | --- | --- |
| before | 2026-12-30T08:45:00.418Z | [36.07, 35.99, 32.79] | 49,615,474,688 | 1,488 |
| during | 2026-12-30T09:00:00.544Z | [36.2, 36.49, 35.22] | 48,749,940,736 | 1,466 |
| after | 2026-12-30T09:15:04.519Z | [36.51, 36.58, 36.13] | 42,997,096,448 | 1,483 |

The host is a busy shared lab host, not a quiet host. `census.exe` PID
4019285 at 99.2% CPU appeared before and during and was absent after; four
`qemu-system-x86` rows labelled `<defunct>` appeared in all snapshots (PID
3787195 reported 41.1% CPU, PIDs 3772834/3772836/3787193 reported 0%).
Orca rows (including `MainThread` PID 301899 at 15.2% CPU / 2.8% memory),
Magpie rows (PID 964211 at 6.7% CPU / 0.8% memory), Codex rows, and seven
`esbuild` rows remained present throughout alongside high-CPU `clang++`,
`rustc`, and `moonc` builds. No unrelated host process was killed.

Capabilities: `crash-termination`, `frame-timing`, and `memory-growth` are
observed; `dropped-present`, `failed-present`, `gpu-device-loss`,
`cpu-fallback`, `real-window-presentation`, and `physical-gpu` are unknown.
The 72-hour gate remains explicitly unknown.

Evidence is checked in under `tools/soak/evidence/2026-12-30-bounded-soak/`
as `report.json`, `config.json`, and `run.log`; raw generated logs remain
under the ignored `artifacts/soak-bounded/` directory. The raw report
originally emitted `metadata.host` as `unknown/linux/x64` because
`HOSTNAME`/`COMPUTERNAME` were unset in the terminal environment. The
normalized report and log use the verified hostname `ubunutu2404/linux/x64`;
only `metadata.host` and the log `host=` line changed, with a normalization
note in `run.log`, while all samples, timestamps, lifecycle fields,
summaries, and host-load snapshots were left unchanged. The harness now
falls back to `os.hostname()`, and the validator rejects `unknown/`
metadata.

```sh
node tools/soak/validate.mjs --expect-mode bounded-soak \
  tools/soak/evidence/2026-12-30-bounded-soak/report.json
node tools/soak/validate.mjs --expect-mode bounded-soak --config \
  tools/soak/evidence/2026-12-30-bounded-soak/config.json
```

This bounded CPU observation supports at most `stability: partial` with the
bounded scope above; it is not a 72-hour observation and makes no
real-window presentation, physical GPU, GPU device loss, quiet-host,
timing/gate qualification, competitor parity, or superiority claim.

## Real soak (lab host, not CI)

```sh
node tools/soak/run.mjs --mode soak --backend vulkan \
  --scenario gpu-presentation --renderer-path vulkan \
  --seed 20261227 --frames 259200 --duration-seconds 259200 \
  --out artifacts/soak-72h -- <your-workload-command> [args...]
node tools/soak/validate.mjs artifacts/soak-72h/report.json
```

Command mode records only what the workload proves: its exit code. Frame
timing and memory are not observed, so they stay empty/`unknown` rather than
being synthesised. Such a report is `resultKind: "unknown"` with
`outcome: "unknown"` and the harness exits 1 even when the workload exits 0:
unobserved is not passed. `--deterministic` is bounded-smoke only and is
refused for both `bounded-soak` and `soak` mode.

## Schema and validator

- `tools/soak/report_schema.mjs` — constants, modes, backends, capabilities.
- `tools/soak/deterministic.mjs` — seeded sample generation (LCG, no
  `Math.random` or wall clock) for bounded smoke.
- `tools/soak/protocol.mjs` — strict workload JSONL parser and window
  assessment.
- `tools/soak/bounded.mjs` — real-process spawn/timeout harness, host-load
  disclosure, report builder, and run-log formatter.
- `tools/soak/run.mjs` — CLI; writes `config.json` and `report.json`
  (plus raw workload logs for bounded-soak).
- `tools/soak/validate.mjs` — fail-closed validator. Missing, malformed, or
  internally inconsistent data is an error; event counts must match the
  counters, the frame summary and memory summary must match their samples,
  and a crash/non-zero exit can never pass.
- `tools/soak/bounded-soak.test.mjs` — valid/invalid/truncated/exit-failure/
  memory-growth/timeout tests for the bounded real-process mode.

## Honest status

- Bounded smoke: observed in CI, repeat-identical.
- Bounded real-process soak: one authorized lab observation was recorded on
  2026-12-30 for 1800s requested / 1804.104s actual wall-clock coverage
  (40,858 real frames, median 42.084 ms / p95 59.864 ms; 1,766 real RSS
  samples, growth 253,952 bytes; exit 0; no recorded events). The normalized
  report, config, and run log are checked in under
  `tools/soak/evidence/2026-12-30-bounded-soak/` and accepted by the
  fail-closed validator. `checks/maturity-scorecard.json` records
  `stability: partial` with the bounded CPU scope, host-load/process
  disclosure, and explicit unknowns.
- Real 72-hour soak: **unknown** — no observation recorded. Do not claim
  72-hour pass from the bounded smoke or from a bounded real-process run.
- Real-window presentation, physical GPU, GPU device loss, dropped/failed
  presents, and CPU fallback remain unknown; this single bounded CPU run
  cannot support any claim beyond bounded CPU frame/RSS/clean-exit
  observation.
