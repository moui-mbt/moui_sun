# Sun release index

This directory is the release index for the external MoUI-Sun lab. It defines
the version policy and the owner-approved release path. It does not publish,
tag, or create registry releases.

**Current status:** `0.12.0` is released. Owner approval for `0.12.0` was
recorded on 2026-12-20. `0.12.0` was released and published to Mooncakes in
the owner-approved publication order `wzzc-dev/moui_sun` ->
`wzzc-dev/moui_sun_renderer`; both public modules and the renderer/core pin
pair are `0.12.0` over the previous `0.11.0` baseline. The annotated tag
`0.12.0` points to commit `dc3d8e3a5200e1ab96607599363667cf4af9c671`, and
GitHub release `MoUI-Sun 0.12.0` is live at
`https://github.com/moui-mbt/moui_sun/releases/tag/0.12.0`, published
`2026-12-22T02:53:08Z`. Registry verification on 2026-12-22 via
`moon search` reports `wzzc-dev/moui_sun@0.12.0` and
`wzzc-dev/moui_sun_renderer@0.12.0`, with exact dependency
`wzzc-dev/moui@0.11.2`; a clean temporary consumer resolved both exact modules
from Mooncakes with no local path override and passed
`moon check --target native`. The MoUI pin remains unchanged at the
already-published registry release `wzzc-dev/moui@0.11.2`; no new MoUI
publication was required.

## Version policy

MoUI-Sun is pre-1.0 lab software. The `0.minor.patch` line is deliberately
conservative:

| Change | Version action | Compatibility rule |
|---|---|---|
| Fixes, evidence, docs, and internal implementation only | Patch or no bump | Public behavior and source API should remain compatible. |
| New public capability, new host route, or a new required compatible dependency pin | Minor | The minor is the recommended release boundary; pre-1.0 source breaks require a migration note. |
| Breaking API or capability contract change | Minor before 1.0, major after 1.0 | Document the break, migration, and affected release line. |

Both public modules move together. `moui_sun` and `moui_sun_renderer` must
never publish different versions on the same line, and the renderer must pin
the matching core line. Version bumps and publication require recorded owner
authorization; the repository alone does not authorize them.

The owner-approved minor is `0.12.0`, recorded on 2026-12-20, and both public
modules carry `0.12.0` as the released feature/evidence boundary over the
`0.11.0` baseline. Since `0.11.0`, the lab merged new host routes, a new browser
route, a new internal Vulkan backend, the exact `moui@0.11.2` dependency
migration, and substantial executable evidence. The version bump is now a
verified release record: `0.12.0` was released and published to Mooncakes in
the owner-approved order, and the annotated tag and GitHub release are live.

## MoUI-first dependency order

1. Publish the required `wzzc-dev/moui` release to Mooncakes first.
2. Record its exact version in `checks/release-modules.json` and both Sun
   module manifests.
3. Publish `wzzc-dev/moui_sun` before `wzzc-dev/moui_sun_renderer`; the
   renderer depends on the core package.
4. Only then publish the renderer and create the Sun tag/release.

`wzzc-dev/moui` must be published before any Sun manifest pins it. Do not pin a
private build, a sibling checkout, a commit, or an unpublished version.

The owner-approved publication order remains `wzzc-dev/moui_sun` ->
`wzzc-dev/moui_sun_renderer`. No new MoUI publication is needed before this
Sun release because `wzzc-dev/moui@0.11.2` is already published and unchanged.
Publication, annotated tag creation, GitHub release publication, and registry
resolution for `0.12.0` are complete and verified in that order.

## Release documents

- [0.12.0 checklist](0.12.0-checklist.md)
- [API stability policy](../api-stability.md)
- [Changelog](../../CHANGELOG.md)
- [Compatibility boundary](../compatibility.md)
- [Host target matrix](../host-targets.md)

## Local gate

Run the gates from the repository root:

```sh
scripts/check-release.sh --quick
scripts/check-release.sh --full
scripts/check-release.sh --package-dry-run
node --test tools/validate-release-readiness.test.mjs
node tools/validate-release-readiness.mjs
```

`--quick` is the bounded pull-request gate. `--full` adds text conformance,
wasm, CPU benchmark, parity/competitive, and optional Vulkan evidence.
`--package-dry-run` prints an explicit `SKIP:` when this MoonBit toolchain
cannot provide a side-effect-free packaging check.

## Evidence rule

The released `0.12.0` evidence in
[0.12.0-checklist.md](0.12.0-checklist.md) is attached to the owner release
record: tag/commit and GitHub release facts, registry resolution, main CI run
and job evidence, local gate counts, and every explicit `SKIP:` reason. A
`SKIP:` is visible evidence of an unavailable check, never a pass. Missing or
unsupported device evidence keeps the corresponding maturity status `partial`
or `unknown`; no capability is promoted by the release. Post-release docs are
updated only from verified registry, tag, release, and CI facts.
