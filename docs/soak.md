# Sun long-running stability soak (lab-only)

`tools/soak/` is a **lab-only / reference-only** harness for Sun's
long-running renderer stability gate. It is not part of the production
runtime closure, it adds no runtime dependency, and it never links Skia.
The root `moon.work` is unchanged.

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

Capabilities that were not actually exercised stay `"unknown"`. A
`bounded-smoke` report never claims 72-hour stability: `claims72h` and
`longRunClaimed` must be `false`, `72h-stable` is a forbidden claim, and
`resultKind` must be `bounded-smoke`. A `soak` report requires an
observation window of at least 259200 seconds (72h).

## Bounded smoke (CI path)

```sh
node --test tools/soak/run.test.mjs tools/soak/validate.test.mjs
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
GPU behaviour. The maturity scorecard keeps `stability: unknown` until a
real 72-hour observation is recorded.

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
refused for `soak` mode.

## Schema and validator

- `tools/soak/report_schema.mjs` — constants, modes, backends, capabilities.
- `tools/soak/deterministic.mjs` — seeded sample generation (LCG, no
  `Math.random` or wall clock).
- `tools/soak/run.mjs` — CLI; writes `config.json` and `report.json`.
- `tools/soak/validate.mjs` — fail-closed validator. Missing, malformed, or
  internally inconsistent data is an error; event counts must match the
  counters, the frame summary and memory summary must match their samples,
  and a crash/non-zero exit can never pass.

## Honest status

- Bounded smoke: observed in CI, repeat-identical.
- Real 72-hour soak: **unknown** — no observation recorded. Do not claim
  72-hour pass from the bounded smoke.
