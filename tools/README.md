# Sun lab tooling

- `capabilities/` is a MoonBit test package that checks
  `sun_feature_capabilities()` against the catalog owned by this repository.
- `validate-release-closure.mjs` checks the release catalog, workspace
  members, module metadata, the exact registry MoUI base dependency, and the
  no-publish boundary, including the `0.12.0` module versions and renderer core
  pin pair. It rejects sibling workspace members, commit pins, Skia workspace
  members, and Skia resolution in the production runtime closure.
- `validate-release-closure.test.mjs` tests the validator and the checked-in
  release closure.
- `validate-release-readiness.mjs` checks changelog/version consistency,
  the released `0.12.0` version and `0.11.0` baseline, tag/release/registry
  evidence in release documentation, the exact `wzzc-dev/moui@0.11.3` base
  dependency, the exact
  root workspace, forbidden runtime dependencies, the gate/CI no-publish
  boundary, and the machine-readable released maturity scorecard with
  `publicationClaimed: true`; partial `stability` is allowed only when
  checked-in bounded-soak report/config/log evidence validates fail-closed.
- `validate-release-readiness.test.mjs` tests the readiness checks and
  checked-in status values.
- `soak/` is a lab-only/reference-only long-running stability harness. It
  records crashes, dropped/failed presents, GPU device loss, CPU fallback,
  memory growth, and `frameMs` median/p95 for configurable durations. It has
  a deterministic bounded smoke (12 seconds, seed `20261227`), a lab-only
  bounded real-process soak mode (60–3600s window, checked-in JSONL stdout
  protocol, hard timeout + grace kill, host-load disclosure), and the
  unchanged 72-hour gate. One authorized bounded real-process CPU observation
  was recorded on 2026-12-30 (1800s requested / 1804.104s actual, 40,858
  frames, 1,766 RSS samples, exit 0) with normalized report/config/run.log
  under `tools/soak/evidence/2026-12-30-bounded-soak/`; the scorecard records
  `stability: partial` for that bounded CPU scope while 72h, real-window
  presentation, physical GPU, and GPU device loss remain unknown. See
  `docs/soak.md`.

Run them from the repository root:

```sh
moon update
moon test tools/capabilities --target native
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
node --test tools/validate-release-readiness.test.mjs
node tools/validate-release-readiness.mjs
node --test tools/soak/run.test.mjs tools/soak/validate.test.mjs tools/soak/bounded-soak.test.mjs
node tools/soak/run.mjs --config tools/soak/bounded-smoke.json --deterministic --out artifacts/soak
node tools/soak/validate.mjs --expect-mode bounded-smoke artifacts/soak/report.json
node tools/soak/validate.mjs --expect-mode bounded-soak tools/soak/evidence/2026-12-30-bounded-soak/report.json
scripts/check-release.sh --quick
```

The example and benchmark directories are not workspace members because their
MoUI example modules are not selected by the default workspace. See the
repository README, `CHANGELOG.md`, `docs/releases/`, and
`docs/compatibility.md` for the registry, workspace, and release boundary.

## Sibling MoUI historical baseline diagnostic

`scripts/check-sibling-mo-ui.mjs` is a **local historical sibling-baseline
diagnostic only**. The authoritative Sun build/runtime dependency remains the
published Mooncakes release `wzzc-dev/moui@0.11.3`, and the default
clean-clone/CI flow neither requires nor uses a sibling checkout. Run
`node scripts/check-sibling-mo-ui.mjs --require-pinned` before any
sibling-based blocking comparison.

The guard is read-only and deliberately not wired into default CI or
`scripts/check-release.sh`. Its synthetic-fixture tests live in
`scripts/check-sibling-mo-ui.test.mjs`.
