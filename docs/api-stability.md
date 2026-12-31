# API stability policy

MoUI-Sun is experimental pre-1.0 lab software. There is no stable-API promise
yet. Both public modules hold the released `0.12.2` over the released
`0.12.1` baseline. `0.12.2` was released and published to Mooncakes, and the
annotated tag `0.12.2` points to commit
`dd47a89af14a6ac5123a4709083880d0277a4650`; GitHub release `MoUI-Sun 0.12.2`
is live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2`.
`0.12.1` was released and published to Mooncakes, and the annotated tag
`0.12.1` points to commit
`ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc`; GitHub release `MoUI-Sun 0.12.1`
is live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.1`.
`0.12.0` was released and published to Mooncakes, and the annotated tag
`0.12.0` points to commit `dc3d8e3a5200e1ab96607599363667cf4af9c671`.
The release does not imply a stable API at pre-1.0.

## Public API

The stability commitment covers the public provider entry points:

- `moui_sun_renderer::raster()` and its provider id `sun-raster`.
- The renderer descriptor and capability inspection functions used to
  negotiate the Sun backend.
- The documented `moui_sun` raster/text surfaces listed in the module READMEs.

Internal subpackages such as `backend`, `metal`, `vulkan`, and host-native
bindings are implementation surfaces. They may change without a deprecation
period. Provider internals are not a second public API.

## Deprecation

Deprecate a public name before removal when the change is not urgent. The
deprecation names the replacement, the first version in which it applies, and
the removal version. Keep the old entry point for at least one published minor
line when security and correctness allow it. An emergency removal may be
faster, but must be documented as a breaking change with its security reason.

## Breaking changes

Before 1.0, a minor release may contain a breaking API or capability change.
Patch releases must not deliberately break source compatibility. A breaking
change requires:

- a `Breaking` entry in the changelog;
- a migration note with before/after usage;
- updated capability or host evidence;
- a release-line decision that does not silently mix incompatible modules.

## Migration

Migration notes state the old and new dependency pins, the affected provider or
capability names, the code change, and the command that proves the migration.
Dependency migration follows the MoUI-first order: publish
`wzzc-dev/moui` before pinning it, then move Sun core and renderer together.
Consumers should pin exact versions and re-run the release closure and
readiness validators after a migration.

## Two-release-line compatibility

At most two adjacent Sun release lines are intended to coexist during a
migration window. They are separate release lines, not one shared API:

- `moui_sun` and `moui_sun_renderer` must always come from the same line.
- Mixing core and renderer modules across two lines is unsupported, even if
  both versions resolve.
- The older line is kept only for fixes approved by the owner; new features
  target the newer line.
- Source compatibility across the two lines is not implied before 1.0. Any
  cross-line-compatible surface must be documented in the newer line's
  migration note; otherwise consumers must migrate as a pair.
- Each line pins one exact, published MoUI base. Compatibility with a different
  MoUI line requires an explicit migration and evidence.
