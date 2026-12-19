# Changelog

MoUI-Sun is pre-1.0 lab software. This file records verified repository
changes, not inferred publication dates. The current module versions and the
release boundary are defined by `moui_sun/moon.mod`,
`moui_sun_renderer/moon.mod`, and `checks/release-modules.json`.

## Unreleased

No Sun release, tag, or Mooncakes publication is made by this entry. The next
owner-approved minor is recommended as `0.12.0`; see
[the release plan](docs/releases/README.md) and
[the 0.12.0 checklist](docs/releases/0.12.0-checklist.md). `0.12.0` is not
released.

### Added

- An explicit host-adapter boundary with surface/present, asset, and font
  contracts, deterministic in-memory adapters, and native probes.
- A 17-capability by 6-platform parity evidence matrix and a local Node
  harness that refuses to turn missing evidence into a pass.
- A deterministic text-conformance suite covering CJK, emoji clusters, bidi,
  combining marks, line breaking, and fallback with generated faces.
- A nine-scene CPU benchmark, bounded smoke report, and source-backed
  competitive evidence matrix.
- A wasm-gc CPU/browser route with a canvas2d host surface and a native-checksum
  comparison smoke.
- An internal Vulkan visual backend for the proved offscreen rect,
  rounded-rect, and gradient subset, with one-shot CPU fallback.
- iOS CPU/CoreText, Android CPU/JNI, and source-only HarmonyOS host routes with
  checked-in proof or host-check routes and explicit evidence boundaries.
- Repeatable local release and capability validation through the release
  closure validator, the release-readiness validator, and
  `scripts/check-release.sh`.

### Changed

- MoUI is consumed only as the exact Mooncakes package
  `wzzc-dev/moui@0.11.2`; the earlier vendored source snapshot was removed.
- The root `moon.work` remains exactly the Sun core, renderer provider, tests,
  and tools members.
- Gradient and transform raster paths, frame-damage handling, layer
  compositing, shadow blur, and font startup work were optimized with
  checksum-preserving evidence.
- The single public provider remains `raster()` with provider id `sun-raster`;
  CPU, Metal, and Vulkan selection stays behind that boundary.

### Fixed

- Caret, selection, line-breaking, and fallback handling now snap to grapheme
  clusters for the exercised combining, emoji, and CJK cases.
- CJK fallback and cache invariants were added so committed IME text does not
  silently fall back to placeholder glyphs.
- Image decoding, retry, async lifecycle, and cached-layer behavior gained
  executable regression coverage.

### Evidence and Security

- Production modules and their runtime closure remain Skia-free. Skia is
  confined to the optional, non-default performance benchmark and future
  owner-managed reference tooling.
- CI and local Vulkan output distinguish `SKIP:` from success; a missing
  loader or device never becomes a pass.
- This repository does not publish modules, create release tags, or add
  release automation. Publishing remains an owner decision.

## 0.11.0 baseline

The repository tag `0.11.0` points to commit `580cd26` and is the changelog
baseline for the external Sun lab.

### Added

- `wzzc-dev/moui_sun@0.11.0`, the experimental MoonBit-native CPU raster and
  text stack.
- `wzzc-dev/moui_sun_renderer@0.11.0`, with one public MoUI provider
  `raster()` (`sun-raster`) and bind-time CPU/Metal backend selection.

### Dependencies

- At the `0.11.0` tag, the renderer pinned the exact registry release
  `wzzc-dev/moui@0.11.0`. The later exact pin is
  `wzzc-dev/moui@0.11.2`, recorded under Unreleased.
