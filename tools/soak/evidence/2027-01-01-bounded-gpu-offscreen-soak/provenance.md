# Bounded GPU offscreen soak provenance (lab-only)

This is one bounded real-process observation of the software Vulkan
llvmpipe offscreen workload, not a 72-hour observation, hardware-GPU proof,
physical-desktop L3 result, real-window presentation observation, or
performance qualification.

## Revision and command

- Fresh base verified at task start: `acc9bb467b2064b569204d518ddd2aa26f5c18e0` (`HEAD` and `origin/main` matched).
- Workload/implemented revision: `7695f50860a5a2d1efc6fbba4b71767d993defb7`.
- Exact executed command:

  ```sh
  SOAK_REVISION=7695f50860a5a2d1efc6fbba4b71767d993defb7 SOAK_BUILD=moon-native-lab \
    node tools/soak/run.mjs \
      --config tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak/config.json \
      --out artifacts/soak-gpu-offscreen -- \
      moon run tools/soak/gpu-workload --target native -- --duration-seconds 1800
  ```

- Workload command reported by the harness: `moon run tools/soak/gpu-workload --target native -- --duration-seconds 1800`.
- Reported launcher PID: `104787`; expected descendant `gpu-workload.exe` PID `105070` was disclosed during the run.
- Raw workload exit code and reported exit code: `0`; signal `null`; no timeout, kill escalation, spawn error, stdout overflow, or stderr truncation.

## Observation facts

- Window: `2027-01-01T17:12:49.811Z` to `2027-01-01T17:42:50.393Z`; requested `1800` seconds, actual `1800.582` seconds; timeout grace `60` seconds, kill escalation `5` seconds.
- Protocol `moui-sun-soak-jsonl-v1`: `20572` lines, `18851` real frame samples, `1721` real RSS memory samples, no events, `malformed=false`, `errors=[]`; no samples were excluded.
- Rendered frames: `18851` (`framesAttempted=18851`, `framesRendered=18851`).
- Scene: fixed deterministic `512x512`, scale factor `1.0`, every frame rendered through `@vulkan.vulkan_proof_pixels` as an offscreen call. `frameMs` scope is `offscreen-context-create-render-readback-release`, including context lifecycle and readback.
- Frame checksum: FNV-1a64 `2802790257287744407`; the workload verified the first frame and required every later frame to match.
- Recomputed frame timing summary (stability observation only): median `89.973` ms, p95 `98.861` ms, min `79.69630599999999` ms, max `158.248272` ms. These values do not measure window-present timing or `presentMs`.
- RSS summary: `1721` samples, first `71323648` bytes, last `360534016` bytes, growth `289210368` bytes. This records measured bounded-run RSS growth only, not a leak-free or 72-hour stability claim.
- Presentation fields: `framesPresented=0`, `droppedPresents=0`, `failedPresents=0`, `presentationObserved=false`; offscreen renders are not counted as presented frames.
- Outcome: `status=passed`, `resultKind=bounded-soak`, `exitCode=0`, `events=[]`, zero crash/termination/non-zero-exit, dropped-present, failed-present, GPU-device-loss, or CPU-fallback events; `windowAssessment.verdict=covered`, `covered=true`, `errors=[]`.
- Observed capabilities are only `crash-termination`, `frame-timing`, and `memory-growth`; `dropped-present`, `failed-present`, `gpu-device-loss`, `cpu-fallback`, `real-window-presentation`, and `physical-gpu` remain `unknown`.

## Adapter and host facts

- Host metadata: `ubunutu2404/linux/x64`, Linux x64, `32` CPUs, total memory `67418738688` bytes, build `moon-native-lab`, revision `7695f50860a5a2d1efc6fbba4b71767d993defb7`.
- Software Vulkan adapter: device `llvmpipe (LLVM 20.1.2, 256 bits)`, driver version `104865800`, API version `1.4.318`, device type `cpu`.
- Host-load disclosure before (`2027-01-01T17:12:49.725Z`): load `[1.37, 1.34, 1.33]`, memory available `53234601984` of `67418738688` bytes, `1416` unrelated process rows. `census.exe` PID `67395` was present at `99.9%` CPU; four `qemu-system-x86` rows were defunct; Orca, Magpie, Codex, and esbuild processes were present.
- Host-load disclosure during (`2027-01-01T17:27:49.819Z`): load `[3.96, 3.94, 2.98]`, memory available `51450122240` bytes, `1411` unrelated process rows. The expected `gpu-workload.exe` PID `105070` appeared at `134%` CPU and `0.4%` memory; five `moonc` link-core processes from sibling worktree `gpu-shared-transform-proof` appeared at `100%` to `102%` CPU; `census.exe` PID `67395` remained at `99.9%` CPU; four `qemu-system-x86` rows remained defunct; Orca, Magpie, Codex, and esbuild remained present.
- Host-load disclosure after (`2027-01-01T17:42:50.302Z`): load `[3.03, 3.17, 3]`, memory available `52909821952` bytes, `1411` unrelated process rows. `census.exe` PID `67395` remained at `99.9%` CPU; four `qemu-system-x86` rows remained defunct; Orca, Magpie, Codex, and esbuild remained present.

This is a shared, busy host disclosure, not a quiet-host claim. No listed process was killed or normalized away.

## Validation and hashes

Validation commands passed:

```sh
node tools/soak/validate.mjs --expect-mode bounded-soak \
  tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak/report.json
node tools/soak/validate.mjs --expect-mode bounded-soak \
  tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak/config.json --config
node tools/soak/validate.mjs --expect-mode bounded-soak \
  tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak/config.json
```

Committed evidence SHA-256:

- `config.json`: `e4f1aaea7e927454e705d27a5dfd3524248377dbf77fca7914cce143e5d60a81` (676 bytes)
- `report.json`: `57e1463685ce22f1c7106caa79bba31c05d12418cf724b767b65535f2434b4da` (3101525 bytes)
- `run.log`: `31df4f79f0b9eebba2dfc4fc6c50c64a9a1e895c33f275789b5e806fa70ea2cf` (598829 bytes)

Raw generated logs remain under ignored `artifacts/soak-gpu-offscreen/`:

- `workload.stdout.jsonl`: `20572` lines, `1520358` bytes, SHA-256 `6ae864ec4e1a19cb0a35b48e13bc96a9b1fde1a05b80c7339438ce7668090939`
- `workload.stderr.log`: `5` lines, `950` bytes, SHA-256 `82a6a5011c10449dd930f4f261ae3fd5557476c4c691ab5fdc921246625dcc6d`
- `workload.stderr.log` content: three MoonBit legacy stdin prebuild warnings, the llvmpipe adapter disclosure line, and the workload summary line (`frames=18851 fnv1a64=2802790257287744407 frameMsScope=offscreen-context-create-render-readback-release scene=512x512 scale=1.0`).

## Short correctness runs

Two independent 2-second runs executed:

```sh
moon run tools/soak/gpu-workload --target native -- --duration-seconds 2
```

Both exited `0`; each had `24` stdout lines (`20` frames, `4` RSS samples, `0` events), the same frame checksum `2802790257287744407`, the same llvmpipe adapter facts, and the same `frameMs` scope. Each produced `5` stderr lines, including the three legacy prebuild warnings, adapter disclosure, and `frames=20 fnv1a64=2802790257287744407` summary; the two stderr logs are byte-identical with SHA-256 `14eece82c13bd76b175becf22f383a0d85fc1c27d59f5642abf23d03be2427ec`.

- Run A stdout SHA-256: `7ff5fec26132e08126c828ff5f7db85cec8d7d69f3a9676c8821d650d8206208`; RSS first `71393280`, last `108650496`.
- Run B stdout SHA-256: `47e5a21b52dd4b767c0b6d4a5b85c57588569ae4319daf3a055708cc0bd1306c`; RSS first `71409664`, last `107741184`.

The runs repeat the frame count and checksum identity; stdout is not byte-identical because the workload emits real monotonic timestamps and real RSS values, never synthetic ones. Both pass `node tools/soak/gpu-correctness.mjs` under boundary `correctness-check-not-soak-evidence`; they are correctness checks only and are not soak evidence.

## Explicit unknowns and non-claims

No hardware GPU, physical-desktop L3, real-window presentation, `presentMs`, quiet-host timing, 72-hour stability, dropped/failed-present behavior, GPU device loss, CPU fallback, paired timing, competitor parity or superiority, ADR 0084 gate pass, performance promotion, or release approval is claimed or observed. The 72-hour stability gate and the GPU-presentation/device-loss/fallback unknowns remain open.
