# Vendored MoUI source snapshot

This directory is a source snapshot of the MoUI repository used by the Sun
lab. It is not a nested MoonBit workspace. The workspace for this repository
is defined only by the root `moon.work`, which selects the modules Sun builds.

## Snapshot provenance

- Source: <https://github.com/wzzc-dev/MoUI>
- Release tag: `0.11.0`
- Commit SHA: `f07588e7291fdaad823602a6a83e155871039bc6`
- Snapshot date: `2026-12-18` (Asia/Shanghai)
- Snapshot method: `git archive --format=tar 0.11.0` from a clean checkout,
  extracted without `.git`
- License: Apache-2.0, preserved in `LICENSE`

The snapshot contains the tracked source tree at the release tag. Git
submodule contents are not included because this vendor tree carries no nested
checkouts; the modules Sun builds resolve their dependencies from Mooncakes.

## Workspace boundary

The upstream `moon.work` is kept as `moon.work.upstream` for reference and must
not be renamed back. In particular, upstream's workspace lists
`moui_skia`, `moui_skia_renderer`, and their examples; those are source
references only and must never become part of Sun's workspace or production
runtime closure.

Only the root `moon.work` decides what Sun builds. It currently includes:

- `./moui_sun`
- `./moui_sun_renderer`
- `./tests`
- `./tools`
- `./vendor/MoUI/moui`

Add `./vendor/MoUI/moui_text_providers` only if a real root `moon check`
demonstrates that the vendored `moui` module cannot resolve a required text
provider. Do not add any `moui_skia*` member.

## Upgrade procedure

1. Publish the desired MoUI release and verify the exact GitHub tag name. The
   0.11.0 tag is `0.11.0`, not `v0.11.0`.
2. From a clean MoUI checkout, export the complete tag snapshot into this
   directory:

   ```sh
   git -C /path/to/MoUI archive --format=tar <tag> |
     tar -xf - -C /path/to/MoUI-Sun/vendor/MoUI
   ```

   Do not copy `.git`, build outputs, `.mooncakes`, or generated artifacts.
3. Rename any restored upstream `moon.work` to `moon.work.upstream` and update
   the provenance fields above (tag, commit SHA, snapshot date).
4. Keep the root `moon.work` limited to `./vendor/MoUI/moui` (plus
   `./vendor/MoUI/moui_text_providers` only when proven necessary). Never add
   `moui_skia` or `moui_skia_renderer`.
5. Update the exact MoUI version pins in the release catalog and Sun module
   manifests when the release changes.
6. Run the closure and build evidence before committing:

   ```sh
   node --test tools/validate-release-closure.test.mjs
   node tools/validate-release-closure.mjs
   moon update
   moon check --target native
   moon test moui_sun_renderer --target native
   ```

Skia remains an optional, non-workspace parity/reference tool only. It is not
a production build dependency of Sun.
