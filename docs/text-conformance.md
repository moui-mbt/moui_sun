# Sun text conformance

`tests/text_conformance`, `tests/text_v2`, and `tests/text_v3` are
deterministic, native-only executable suites for the text contracts that the
Sun CPU text stack exposes. They are executable evidence, not golden-image
fixtures, and they never depend on fonts installed on the host.

`tests/text_conformance` covers grapheme clusters, caret and selection
geometry, font fallback spans, bidi run ordering, Unicode 16 BN removal and
LRM/RLM/ALM classes, and line breaking.

`tests/text_v2` covers the shared `BidiPlan`, grapheme-cluster mapping, paired
ASCII bracket mirroring, renderer visual-order and caret consumption, lazy
COLR v0 + CPAL v0/v1 color-glyph masks, alpha compositing, frame clipping,
malformed/absent monochrome fallback, color diagnostics, and pixel
determinism.

`tests/text_v3` covers a bounded UAX #9 embedding/override/isolate subset with
per-character levels and resolved directions, level-aware visual reordering,
canonical paired-bracket and glyph mirroring, BD16 canonical-equivalent angle
bracket pairing, Unicode 16 BN removal and LRM/RLM/ALM classes, renderer caret
consumption of isolate levels, and bounded COLR v1 paint consumption for solids,
linear/radial/sweep gradients, layer lists, glyph clips, transforms,
foreground paint, alpha, and malformed fallback.

## Commands

From the repository root:

```sh
moon run tests/text_conformance --target native -- --out artifacts/text-conformance
moon run tests/text_v2 --target native -- --out artifacts/text-v2
moon run tests/text_v3 --target native -- --out artifacts/text-v3
```

Each runner writes two artifacts:

- `artifacts/text-conformance/report.json` — the machine-readable report
- `artifacts/text-conformance/summary.md` — the readable Markdown summary
- `artifacts/text-v2/report.json` — the machine-readable report
- `artifacts/text-v2/summary.md` — the readable Markdown summary
- `artifacts/text-v3/report.json` — the machine-readable report
- `artifacts/text-v3/summary.md` — the readable Markdown summary

`artifacts/` is gitignored, matching the existing golden, visual-matrix, and
parity pattern. CI uploads all three text report directories as behavior
evidence;
generated reports are not checked in. Each runner exits with status 1 when any
case fails, so a conformance regression fails CI rather than only changing a
report value.

The JSON reports have no timestamp, absolute path, host name, or duration
field. The Linux CI job runs each suite twice into its normal directory and a
`-repeat` directory, and byte-compares both `report.json` and `summary.md`.
Historical merged-main CI run `50534867927` (Linux job `155929363786`, commit `f3d0b75`)
observed `30/30` conformance cases, `19/19` text-v2 cases, and `23/23`
text-v3 cases, with repeat-identical report and summary pairs for all three.
Wall-clock limits are enforced only as a CI step timeout; no case asserts on
elapsed time.

## JSON schema (version 1)

```json
{
  "schemaVersion": 1,
  "kind": "moui-sun-text-conformance",
  "suite": "tests/text_conformance",
  "totals": { "cases": 33, "passed": 33, "failed": 0 },
  "cases": [
    {
      "id": "combining.caret.boundaries",
      "category": "combining",
      "input": "e\u0301o\u0308\u0308",
      "expectedInvariant": "caret inside a base+mark cluster snaps to a cluster boundary",
      "observed": "index1=index=0 line=0 x=0 index4=index=5 line=0 x=40",
      "status": "pass"
    }
  ]
}
```

Every case has a stable `id`, a `category`, the exact input string, the
expected invariant in prose, the observed value, and `pass`/`fail` status.
`totals` is derived from the case array. Inputs are serialized as JSON string
escapes, so non-ASCII text, combining marks, and surrogate pairs are preserved
without host encoding differences.

`tests/text_v2` emits the same per-case shape with its own identity:

```json
{
  "schemaVersion": 1,
  "kind": "moui-sun-text-v2",
  "suite": "tests/text_v2",
  "totals": { "cases": 19, "passed": 19, "failed": 0 },
  "cases": [
    {
      "id": "bidi.brackets.display_mirroring",
      "category": "bidi",
      "input": "א([{ב<]}) | ABC ([x])",
      "expectedInvariant": "RTL paired ASCII brackets mirror in visual text and LTR brackets stay unchanged",
      "observed": "rtl=({[>ב}])א ltr=ABC ([x])",
      "status": "pass"
    }
  ]
}
```

`tests/text_v3` also emits the same per-case shape with its own identity:

```json
{
  "schemaVersion": 1,
  "kind": "moui-sun-text-v3",
  "suite": "tests/text_v3",
  "totals": { "cases": 27, "passed": 27, "failed": 0 },
  "cases": [
    {
      "id": "uba.isolate.nested",
      "category": "bidi",
      "input": "A\u2067\u0627\u2066BC\u2069\u0645\u2069D",
      "expectedInvariant": "nested RLI/LRI isolates compute levels 1 and 2 and reorder each isolating sequence",
      "observed": "levels=[0,0,1,1,2,2,1,1,0,0] directions=[0,0,1,1,0,0,1,1,0,0] visual=A\u0645BC\u0627D",
      "status": "pass"
    }
  ]
}
```

## Fixture policy

Every pass/fail decision that needs a font uses generated in-memory TrueType
faces from `tests/text_conformance/fixtures.mbt`, `tests/text_v2/fixtures.mbt`,
and `tests/text_v3/fixtures.mbt`. `tests/text_v3/cases.mbt` bidi probes call the
shared `BidiPlan` directly; its color probes use generated fonts. A fixture is
built from an explicit code-point list plus fixed metrics:

- 10 units per em, ascent 10, and a 5-unit advance for every glyph
- required `head`, `hhea`, `hmtx`, `maxp`, `loca`, empty `glyf`, and format 12
  `cmap` tables
- one glyph per requested scalar, sorted and deduplicated by the builder

The faces model coverage and metrics, not real ink: their outlines are empty.
That is sufficient for segmentation, fallback selection, caret math, selection
rectangles, and line wrapping. `tests/text_v2/fixtures.mbt` adds generated
COLR v0 and CPAL v1 tables, a foreground layer (`palette_index = 0xFFFF`), a
malformed COLR version 1 table, and two-layer fixtures whose coverage masks
paint deterministic left/right regions. `tests/text_v3/fixtures.mbt` adds
10-unit rectangular glyph outlines plus generated COLR v1 BaseGlyphList,
LayerList, ColorLine, PaintSolid, PaintLinearGradient, PaintRadialGradient,
PaintSweepGradient, PaintColrLayers, PaintGlyph, PaintTransform, and malformed
paint graphs, with CPAL v1 palettes. Those fixtures prove level/mirroring
invariants, mask geometry, gradient probes, transform clipping, alpha blending,
and fallback behavior without host fonts, but not real color-glyph ink or
variation. These generated fixture suites contain no checked-in binary font
files and no HarfBuzz, CoreText, DirectWrite, ICU, Skia, or MoUI source
snapshot. The separate desktop bridge proofs described below link only system
text libraries on their matching hosts. MoUI remains the registry dependency
`wzzc-dev/moui@0.11.3`.

## Coverage

The `tests/text_conformance` suite currently runs 33 cases across these
categories:

- `cjk`: Han, hiragana, katakana, and Hangul runs mixed with Latin; fallback
  span order and missing-glyph counts; caret indices.
- `emoji`: ZWJ family sequences, skin-tone modifiers, regional-indicator flags,
  variation selectors (including the keycap sequence), cluster boundaries,
  caret movement, and selection rectangles.
- `bidi`: Latin + Hebrew and Latin + Arabic runs; first-strong base direction;
  RTL base run reversal; neutral and digit resolution; caret at run boundaries;
  Unicode 16 canonical-equivalent angle-bracket pairing (`U+2329`/`U+3008`
  and `U+232A`/`U+3009`); all Unicode 16 DerivedBidiClass BN ranges removed at
  their explicit stack levels with post-X9 W/N/I sequences unchanged; and
  corrected LRM=L, RLM=R, and ALM=AL classes.
- `combining`: base + combining acute and double-diaeresis clusters; cluster
  counts; caret, hit-test, and selection snapping.
- `linebreak`: CJK without spaces, emoji, Latin word boundaries, and hyphenated
  Latin words; every line ending is checked against grapheme boundaries.
- `fallback`: deterministic fake faces with limited coverage; span order,
  missing-glyph count, first-face preference, and span boundaries.
- `fixtures`: generated-face parsing and coverage of Latin, combining, Hebrew,
  Arabic, kana, Han, Hangul, emoji, and ZWJ scalars.

The `tests/text_v2` suite runs 19 cases across three categories:

- `bidi`: RTL-base multi-run visual ordering (`אבABCגד123הו` visualizes as
  `וה123דגABCבא`; 5 runs, differs from source); mixed-script grapheme clusters
  with a combining acute; paired ASCII bracket mirroring (`א([{ב<]})`
  visualizes as `({[>ב}])א`, while LTR `ABC ([x])` stays unchanged);
  grapheme-boundary integrity and source-to-visual mapping round-trips;
  LTR-base caret Xs `[0,10,20,30,50,40,30]`; RTL-base caret Xs
  `[120,110,100,80,90,100,60,50,30,40,50,10,0]`.
- `renderer`: shared-plan agreement across four bidi inputs (`agreement=true`,
  cluster counts match); renderer visual order differs from source for RTL;
  COLR/CPAL pixel compositing (opaque left red `255,0,0,255`, right green
  blended at alpha 128 `127,255,127,255`, white background); frame clipping at
  width 4; malformed and absent fallback dark pixels `0,0,0,255`; color
  diagnostics (`colr-cpal-color-mask`, ready=true) versus malformed/absent
  `coverage-mask`; pixel byte stability across a fresh renderer and repeat pass
  (`bytes_equal=true`, FNV-1a64 `8147800148013351881`).
- `color`: lazy COLR v0 + CPAL v1 RGBA palette decode (`255,0,0,255` and
  `0,255,0,128`), layer ids, palette indices, and alphas; foreground index
  `0xFFFF`; two layer masks sharing one offset box; typed errors
  `UnsupportedColorTableVersion(COLR,1)` and `ColorTableMissing(COLR)`.

The `tests/text_v3` suite runs 27 cases across two categories:

- `bidi` (19 cases): `uba.nested.embeddings`, `uba.override.lro`,
  `uba.override.rlo`, `uba.isolate.rli`, `uba.isolate.nested`,
  `uba.fsi.ltr`, `uba.fsi.rtl`, `uba.lri.rtl_content`,
  `uba.reorder.level_sample`, `bidi.canonical.table`, `bidi.brackets.ornate`,
  `bidi.brackets.nested_canonical`, `bidi.brackets.opposite_direction`,
  `bidi.brackets.isolate`, `bidi.mirror.non_bracket_symbol`, and
  `bidi.mirror.fd3e_exception`, `bidi.bd16.canonical.cross`,
  `bidi.bd16.bn_classes`, and `bidi.lrm_rlm_alm.classes`. The cases assert
  nested explicit levels, overrides, isolate scanning, implicit I1 levels,
  level-based reordering, the sorted 130-entry Unicode 16.0 BidiBrackets table
  mapped through the sorted 438-entry BidiMirroring table,
  nested/opposite/isolate N0 pairs, cross-pair canonical-equivalent brackets
  with preserved top-of-stack order, non-bracket mirroring (`U+2208` to
  `U+220B`), the canonical exclusion of `U+FD3E`/`U+FD3F` from bracket
  pairing, all 37 Unicode 16 DerivedBidiClass BN ranges (4016 codepoints),
  and LRM/RLM/ALM behavior under the applicable W/N/I rules.
- `color` (8 cases): `color.v1.transform_solid`,
  `color.v1.linear_gradient`, `color.v1.radial_gradient`,
  `color.v1.radial_gradient_two_circle`,
  `color.v1.sweep_gradient`, `color.v1.paint_colr_layers_alpha`,
  `color.v1.foreground_solid`, and `color.v1.malformed_fallback`. The cases
  assert PaintTransform clip movement, linear/radial/sweep pixel probes,
  bottom-up PaintColrLayers alpha compositing, foreground PaintSolid, typed
  unsupported/cycle diagnostics, and monochrome rendering fallback.

## Fixed gaps and evidence

This change makes the following gaps executable and fixes them:

- **Combining-mark carets**: `moui_sun/text/grapheme.mbt` adds a deterministic
  UAX #29 subset and `TextSystem` caret, hit-test, and selection indices now
  snap to cluster boundaries. Focused tests live in
  `moui_sun/text/text_system_cluster_test.mbt`.
- **Emoji ZWJ carets**: ZWJ sequences, modifiers, variation selectors, tags,
  and flag pairs are single clusters, so caret movement cannot land inside
  them. Focused tests are in `moui_sun/text/grapheme_test.mbt` and
  `moui_sun/text/text_system_cluster_test.mbt`.
- **Line breaking inside clusters**: `layout.mbt` only splits an unspaced token
  at a grapheme boundary, and `unicode_linebreak.mbt` refuses breaks before
  combining marks, emoji modifiers, ZWJ, and flag pairs. Hyphenated Latin words
  split after the hyphen, not before it.
- **Bidi levels and mirroring**: `moui_sun/text/bidi.mbt` exposes a shared
  deterministic `BidiPlan` with a bounded UAX #9 subset covering explicit
  embedding, override, and isolate levels (X1-X8), isolating run sequences
  (BD13), weak/numeric rules W1-W7, bracket and neutral rules N0-N2, implicit
  levels I1-I2, line resets L1, level reordering L2, and glyph mirroring L4.
  `moui_sun/text/bidi_tables.mbt` carries the canonical Unicode 16.0
  BidiBrackets table (130 entries), BidiMirroring table (438 entries), and the
  37-row DerivedBidiClass BN range table (4016 codepoints). N0 compares
  canonical-normalized bracket codepoints, implementing only the two
  single-code-point Unicode 16 canonical equivalences verified from
  `UnicodeData.txt` (`U+2329` -> `U+3008`, `U+232A` -> `U+3009`); both direct
  pairs remain in BidiBrackets/BidiMirroring, nested direct pairs preserve
  top-of-stack pairing order, malformed/unpaired sequences stay unresolved,
  and L4 continues to use the existing canonical mirror table. X9 removes BN
  codepoints and retains their explicit stack-top levels, with post-X9 W/N/I
  behavior tested separately. The corrected classes map `U+200E` to L,
  `U+200F` to R, and `U+061C` to AL rather than BN. The legacy ASCII bracket
  case in `tests/text_v2` remains passing.
  `BidiPlan` exposes per-source level, resolved-direction, mirroring, and
  logical/visual mapping queries, and `moui_sun_renderer/renderer_text_layout.mbt`
  plus `renderer_text_draw.mbt` consume the plan for visual order, mirroring,
  and level-aware caret boundary mapping. Focused tests are in
  `moui_sun/text/bidi_test.mbt`,
  `moui_sun_renderer/renderer_text_fallback_test.mbt`, `tests/text_v2`, and
  `tests/text_conformance/cases.mbt` plus `tests/text_v3/cases.mbt`.
- **Color glyphs and fallback**: `moui_sun/text/color.mbt` lazily parses COLR
  v0 + CPAL v0/v1 into RGBA palette colors, layer ids, palette indices, alphas,
  the foreground index, coverage masks, and typed errors.
  `moui_sun/renderer/renderer_text.mbt` composites layer masks with palette
  alpha, clips to the `TextRun` frame, and falls back to the monochrome coverage
  mask for malformed or absent tables.
  `moui_sun_renderer/renderer_text_diagnostic_producers.mbt` reports
  `colr-cpal-color-mask` only when color readiness is true, and `coverage-mask`
  otherwise. Focused tests are in
  `moui_sun_renderer/renderer_text_fallback_test.mbt` and `tests/text_v2`.
- **COLR v1 bounded paints**: `moui_sun/text/color.mbt` parses COLR v1
  BaseGlyphList and LayerList records, PaintSolid, PaintLinearGradient,
  PaintRadialGradient, PaintSweepGradient, PaintColrLayers, PaintGlyph, and
  PaintTransform, with foreground palette index `0xFFFF`, CPAL alpha, extend
  modes, accumulated transforms/clips, and typed invalid-offset, cycle, depth,
  palette, glyph, and unsupported-format errors. `moui_sun/text/rasterizer.mbt`
  rasterizes transformed simple-glyph clips, and `moui_sun/renderer/renderer_text.mbt`
  consumes resolved paint leaves as solids or transformed graphics gradient
  shaders with run opacity, blend, filter, frame clipping, and monochrome
  fallback when parsing fails or traversal is unsupported. Focused cases are in
  `tests/text_v3/color_cases.mbt`.

The suite evidence is registered in `tests/parity/matrix.json` for the desktop
`Text`, `TextShaping`, and `EmojiText` cells and as the
`sun-text-conformance`, `sun-text-v2`, and `sun-text-v3` automation suites, and
in `docs/competitive-matrix.json` as `sun-text-conformance`, `sun-text-v2`,
and `sun-text-v3`. `TextShaping` and `EmojiText` remain `partial`: the suites
prove cluster, caret, fallback, wrapping, bounded UBA levels/mirroring, and
BD16 canonical-equivalent bracket pairing, Unicode 16 BN removal, corrected
LRM/RLM/ALM classes, COLR v0/CPAL, and bounded COLR v1 paint behavior in the
CPU text stack, while
the separate scripted contract and desktop system-font bridge proofs cover the
portable shaped-run protocol and host-local HarfBuzz/CoreText/DirectWrite
fixtures without promoting full shaping or color-emoji parity. The iOS route
adds a CPU/CoreText
host adapter and simulator capability report, and maps iOS `TextShaping` and
`EmojiText` as bounded `partial` cells under boundary
`ios-simulator-cpu-coretext-not-physical-device-L3`: the simulator observes
bounded Latin CoreText measurement, CPU paragraph/caret layout, and bounded
COLR v0/CPAL two-layer color-glyph pixels, but not complex-script shaping,
full color-emoji clusters, COLR v1 paints, or glyph-ink coverage. Android has
a partial CPU/JNI host route with an installable proof APK and host-simulated
GLES checks, but no Android runtime proof; HarmonyOS has host-side checks with
its OHOS build and runtime unobserved. Android and HarmonyOS capability cells
remain `unknown`; desktop text suites are not borrowed as mobile proof.
`checks/capabilities.json` is unchanged because there is no genuine provider
status change.

## Desktop shaping bridges and proofs

`moui_sun/text/shaping` owns the shared portable shaping contract: bounded
`ShapingRequest` and `ShapedRun` packets, typed `ShapingError` kinds and limits
(4096 UTF-16 units, glyphs, and font bytes; 64 OpenType feature entries),
availability probes, cluster/caret geometry, SHA-256 helpers, and a
`shape_fallback` outcome explicitly tagged `simplified` with a `SKIP:` reason.
The fallback is never relabeled as HarfBuzz, CoreText, or DirectWrite. Renderer
text drawing consumes shaped advances and cluster-based caret geometry through
the shared contract.

The simplified fallback is grapheme-cluster atomic: each cluster emits one
advancing base glyph and later scalars in the cluster (combining marks,
variation selectors, ZWJ continuations) share the base cluster offset with
zero advance and the mark flag, so a Devanagari matra or an Arabic vowel
mark stays with its base for caret snapping, selection, and span geometry
rather than taking independent advance. This is a cluster/caret fix only:
the fallback still emits synthetic glyph ids and fixed advances, performs
no contextual joining, ligature substitution, or kerning, and is not a
replacement for the HarfBuzz, CoreText, or DirectWrite bridges.

Three checked-in desktop bridges implement that protocol over system text
libraries only:

- Linux HarfBuzz: `moui_sun/text/shaping/linux/native/harfbuzz_shaping.c`
  loads the system HarfBuzz library through `hb_blob`, `hb_face`, `hb_font`,
  and `hb_buffer`, runs `hb_shape`, and returns glyph ids, advances, offsets,
  clusters, flags, and font metrics. The MoonBit wrapper exposes
  `probe_harfbuzz` and `shape_harfbuzz`.
- macOS CoreText: `moui_sun/text/shaping/macos/native/coretext_shaping.mm`
  builds a configured `CTFont` and `CTLine`, walks `CTRun` glyphs, advances,
  positions, and string indices, snaps string indices into UTF-16 clusters,
  and validates glyph/cluster bounds. The MoonBit wrapper exposes
  `probe_coretext` and `shape_coretext`.
- Windows DirectWrite: `moui_sun/text/shaping/windows/native/dwrite_shaping.cpp`
  creates the factory with `DWriteCreateFactory`, registers a bounded
  `IDWriteFontFileLoader`, uses `CreateFontFileReference`/`CreateFontFace`,
  `CreateTextAnalyzer`/`AnalyzeScript`, `GetGlyphIndices`, `GetGlyphs`, and
  `GetGlyphPlacements` to produce advances, offsets, glyph ids, and source
  cluster mappings. The MoonBit wrapper exposes `probe_directwrite` and
  `shape_directwrite`.

`moui_sun/build.mbtx` wires the matching-host builds through the existing
prebuild hook and preserves the macOS NSAccessibility archive and link route:
macOS compiles both the accessibility archive and the CoreText archive;
Linux compiles HarfBuzz with `pkg-config harfbuzz` and links `harfbuzz`/`m`;
Windows compiles DirectWrite with MSVC against the Windows SDK and links
`DWrite.lib`, `OleAut32.lib`, `User32.lib`, `Version.lib`, `Kernel32.lib`, and
`Ole32.lib`. On a non-matching host or when the SDK, headers, or library is
absent, the prebuild hook and proof scripts build checked-in portable
unavailable shims instead, so probes return a typed unavailable reason rather
than faking a native backend. No MoUI vendor/source copy, Skia, or third-party
graphics/windowing/input wrapper is introduced by these bridges.

The proof drivers write `artifacts/text-shaping/<platform>/report.json` and
`summary.md` plus `pass1`/`pass2` intermediates, and validate them through
`scripts/text-shaping/report_schema.mjs`. Report `status` distinguishes:

- `passed`: runtime was observed, `runtimeObserved=true`,
  `compileOnly=false`, and the repeated report is byte-identical;
- `skipped`: prerequisites are absent, `runtimeObserved=false`,
  `compileOnly=false`, and the reason begins with `SKIP:`;
- `compile-only`: compile/link was observed with a real toolchain version but
  runtime was not, and the reason begins with `compile-only:`;
- `incomplete`: compile/link, probe, font, repeat, or assembly failed without
  a runtime pass claim, and the reason begins with `incomplete:`.

Backend name/version, platform version, toolchain version, system libraries,
font path/byte count/SHA-256, and report checksum are recorded only when
actually observed. The scripted contract report uses `backend=scripted-fixture`,
`runtimeObserved=false`, and `compileOnly=false`;
`scripts/text-shaping/validate-scripted-report.mjs` rejects a scripted report
that claims runtime observation. Scripted evidence is never labeled as a
native backend.

Commands from the repository root:

```sh
moon test moui_sun/text/shaping \
  moui_sun/text/shaping/linux \
  moui_sun/text/shaping/macos \
  moui_sun/text/shaping/windows \
  tests/text_shaping --target native
moon run tests/text_shaping --target native -- --out artifacts/text-shaping-scripted
moon run tests/text_shaping --target native -- --out artifacts/text-shaping-scripted-repeat
cmp artifacts/text-shaping-scripted/report.json artifacts/text-shaping-scripted-repeat/report.json
cmp artifacts/text-shaping-scripted/summary.md artifacts/text-shaping-scripted-repeat/summary.md
node scripts/text-shaping/validate-scripted-report.mjs \
  artifacts/text-shaping-scripted/report.json
bash scripts/text-shaping/build-linux.sh
node scripts/text-shaping/validate-report.mjs \
  artifacts/text-shaping/linux/report.json --platform linux --backend harfbuzz
bash scripts/text-shaping/build-macos.sh
node scripts/text-shaping/validate-report.mjs \
  artifacts/text-shaping/macos/report.json --platform macos --backend coretext
pwsh -File scripts/text-shaping/build-windows.ps1
node scripts/text-shaping/validate-report.mjs \
  artifacts/text-shaping/windows/report.json --platform windows --backend directwrite
node --test scripts/text-shaping/validate-report.test.mjs
```

### Observed desktop proof run

Historical pre-final PR #38 head
`706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` observed all
three desktop shaping proofs pass the schema validator and upload dedicated
artifacts. Every report
had `runtimeObserved=true`, `compileOnly=false`, `repeatByteIdentical=true`,
and zero skipped cases, under boundary
`host-local-system-font-runtime-observation; not cross-platform identical glyph
ids and not physical-desktop L3`:

- Linux (`HarfBuzz`) job `156671902800`, artifact
  `moui-sun-linux-text-shaping-evidence` (id `17422957915`): HarfBuzz `8.3.0`
  on `Linux 7.0.0-1020-azure` with `cc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0`
  and system libraries `harfbuzz`, `m`; 7 cases, 13 glyphs, 11 advances, 0
  skipped. Fonts observed: `/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf`
  (`759720` bytes, SHA-256
  `ae7b7855e115a5966d8b1b3f80f254ccc117ec86f9965e202ee2940453837280`) and
  `/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf` (`229336`
  bytes, SHA-256
  `79a470365ccb210fa3c7d8d8ff2e005ef9d983cfd067f735a0caf7e15070ca9f`).
  Report checksum `1063fa411b757055439089104db0d6eb30db2e0046dc59df515df702f8a8802b`,
  report JSON SHA-256
  `90d2819fa9cf569e6a5d99ea999ac21b094bd6e463d0053d1fc592d10e7a5213`
  (`9834` bytes), and byte-identical `pass1`/`pass2` reports. The forced
  fallback probe returned availability `0`, backend code `2`, and an explicit
  unlinked-bridge `SKIP:` reason.
- macOS (`CoreText`) job `156671848115`, artifact
  `moui-sun-macos-text-shaping-evidence` (id `17422658824`): CoreText system
  framework on macOS `26.7.3` (Build `25G342`, Darwin `25.6.0`) with Apple
  clang `21.0.0` and system libraries `CoreText`, `CoreFoundation`,
  `Foundation`, `AppKit`, `objc`, `c++`, `c++abi`; 7 cases, 13 glyphs, 12
  advances, 0 skipped. Fonts observed: `/System/Library/Fonts/Helvetica.ttc`
  (`2369592` bytes, SHA-256
  `25eceb458d4baf628ee0b6a135a9f8ac5ec7b2826646720834bd2bf00dfc825a`),
  `/System/Library/Fonts/GeezaPro.ttc` (`979396` bytes, SHA-256
  `5b4309f8d596abee520c0826885a39483a16fb244489d2c313322575df4b04a2`), and
  `/System/Library/Fonts/Supplemental/ITFDevanagari.ttc` (`818456` bytes,
  SHA-256
  `6f2c8f345e48803bc1497398b63e8a069d50b1699c951fb061da943ba8210f54`).
  Report checksum `7f184861903a016291028d22b1f0f33cc799de7c7d9d604dfdbd3dc04205f6f9`,
  report JSON SHA-256
  `50f87f6bf3676fd73580f189d2d5fa97680594a4f7107a4d25a52ff90dbd38c7`
  (`10083` bytes), and byte-identical repeats. The forced fallback probe
  returned availability `0`, backend code `3`.
- Windows (`DirectWrite`) job `156671946802`, artifact
  `moui-sun-windows-text-shaping-evidence` (id `17423484825`): DirectWrite DLL
  `6.2.20348.6016` on `Microsoft Windows NT 10.0.20348.0` with MSVC
  `19.44.35230.0` and system libraries `DWrite`, `OleAut32`, `User32`,
  `Version`, `Kernel32`, `Ole32`; 7 cases, 15 glyphs, 13 advances, 0 skipped.
  Fonts observed: `C:\Windows\Fonts\calibri.ttf` (`1644256` bytes, SHA-256
  `618e82f1703bcdbfbfe1e9c85b92178afe51ccaab95a990807da1118f5ed860d`),
  `C:\Windows\Fonts\segoeui.ttf` (`955804` bytes, SHA-256
  `ba32a222b23d727267cf1aba4e5296fe84ce99b9d910915103fc085d7931bc88`), and
  `C:\Windows\Fonts\Nirmala.ttf` (`1518820` bytes, SHA-256
  `290ab4239acf6145d080713cb79cf13be95f320d1ae47afea1f5dee4ad20ecc5`).
  Report checksum `717556c58bb115422a893b9792a936d895d62c7990778b7eb6334a737a0fa1aa`,
  report JSON SHA-256
  `34743494de9aa2a850e2ebb13296a17ca5b89f37e78a59b9f22475023a823b05`
  (`10573` bytes), and byte-identical repeats. The forced fallback probe
  returned availability `0`, backend code `4`.

The scripted proof was executed twice on all three desktop jobs and produced
the same report bytes on every host: `runtimeObserved=false`,
`backend=scripted-fixture`, 16/16 cases, 21 glyphs, 18 advances, 5 collapse
cases, 4 mark-offset cases, 6 typed-error cases, and 1 fallback case. Its report
checksum is
`c123a6254e779b9df280c23c8befa537faf3e94bf3cdc4f810ef6a88eb15f5d7`,
report JSON SHA-256 is
`8726efdcd25555f449582a26d441d91fa5fb26b55b7557ff28d4a030071b8d0b`,
and summary SHA-256 is
`b964f81084b3226afc6726b2db946c6e63019424fe118233c38d1f8719cebc62`; both
report and summary repeats were byte-identical. The
`scripted-contract-fixtures` boundary explicitly denies platform runtime,
cross-platform glyph identity, physical-desktop L3, color-emoji observation,
and capability promotion.

PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671`; the final PR
branch head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run
`50951682866` attempt 2 with the iOS rerun, and merged-main CI run
`50953386546` attempt 2 at `dc3d8e3` passed all six jobs with the same observed
shaping reports and artifacts. Historical pre-final run `50768363811` is not
evidence for the merged or final tree.

### Current local bounded-slice evidence

Two local runs on 2026-12-30 over base
`b72d9530c5f14fa38b06c5d3ab01b0715c8dfb01` with implementation commit
`06bd0d6` and test commit `f6767e9` produced byte-identical report and summary
pairs for every runner: `tests/text_conformance` 33/33 (`bidi` 7),
`tests/text_v2` 19/19, `tests/text_v3` 27/27 (`bidi` 19, `color` 8), and the
scripted shaping runner 17/17 (`runtimeObserved=false`,
`backend=scripted-fixture`). The `moui_sun/text` package passed 178/178,
`tests/text_v3` unit tests passed 2/2, and the shaping contract/wrapper package
run passed 41/41.

Current SHA-256 values are:

- `text_conformance` report
  `78e86319aa7f589b3d267c636d3cdb4e50a3bcfcfea7d48acc041f5dd63f1e51`, summary
  `369eab5017ad20a9c16a0aff8749278c27b15457c8bb297f27fe048be7f8e47d`
- `text_v2` report
  `3abbe892852dbb6e6ff0ed1117000c05b861f3d604aaa32ad1774be408f0ea0e`, summary
  `f5a5e605101aa729952b14246a01601d85eafb8749a0b95a8cffe707c8cb4c75`
- `text_v3` report
  `7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6`, summary
  `a7b771bbdc0cea008e667160ce6e73c73b7f153700092ae272f6e5038ab44c37`
- `text_shaping` scripted report
  `77122e0b475c6be4ef0df32a382834ce7f75773318c0a2db7a7b8b6540a36fe5`, summary
  `5447db6df74fc15da5c58512c67659852758feffc3eaf0c7199a5b7553e25b95`;
  internal report checksum
  `8e52f4944e9a4c39a90e04c426864091392b6a3a87c17302dcaa8ec95aa90967`

Baseline runs at `b72d9530` had 30 conformance cases, 19 text-v2 cases, 24
text-v3 cases (the old checked-in test count assertion was 23), and 17 scripted
shaping cases. Comparing case IDs and serialized case payloads confirmed every
pre-existing case stayed unchanged; the three new cases were appended, and the
text-v2 and scripted shaping reports remained byte-identical. These are local
CPU text evidence only; CI evidence for the submitted head is tracked
separately.

## Remaining known gaps

- The bounded slice implements the canonical Unicode 16 BD16 angle-bracket
  equivalences, DerivedBidiClass BN ranges, and corrected LRM/RLM/ALM classes,
  but full non-BN UCD/UBA property tables, complete class assignment,
  multi-paragraph base direction, and full UBA resolution remain open.
- Full shaping and paragraph layout, COLR v1 variation/compositing/clip-list
  behavior, cross-platform glyph-id identity, real-font ink parity, and
  physical-desktop L3 remain open; no full UBA/HarfBuzz/ICU, full
  shaping/color-emoji, physical GPU, timing, or competitor parity claim is
  made.
- Grapheme segmentation is a documented UAX #29 subset, not a generated full
  property table. It covers the scripts exercised here and falls back to one
  cluster per scalar for unknown scripts.
- Bidi remains a bounded UAX #9 subset, not full UAX #9: class assignment uses
  deterministic script ranges rather than the full non-BN UCD property tables,
  base direction covers the first paragraph only, and full UBA resolution is
  not claimed. The implemented slice covers all Unicode 16 BN ranges, corrected
  LRM/RLM/ALM classes, and BD16 canonical-equivalent bracket pairing; the
  canonical BidiBrackets/BidiMirroring tables and
  X1-X8/W1-W7/N0-N2/I1-I2/L1-L2/L4 subset are tested.
- COLR v1 support is bounded to static BaseGlyphList/LayerList paint graphs
  with PaintSolid, PaintLinearGradient, PaintRadialGradient,
  PaintSweepGradient, PaintColrLayers, PaintGlyph, and PaintTransform.
  Variable paints/variation store, PaintComposite, PaintClipList,
  PaintColrGlyph, composite-glyph clips, and full color-emoji shaping/fallback
  remain gaps. Linear gradient `p2` is retained as metadata but ignored by
  rendering; COLR v1 radial gradients now render through a two-circle
  `PaintShader` family that interpolates inner/outer circle centers and radii,
  including coincident-circle reduction to the single-circle ramp, instead of
  collapsing to the outer circle; sweep/transformed gradient sampling follows
  the existing graphics shader approximations; stop offsets are
  clamped/normalized, and unsupported or
  malformed paints fall back to monochrome.
- The simplified fallback remains the CPU fallback with simplified metrics
  and synthetic glyph ids. It is grapheme-cluster atomic (one advancing
  base glyph per cluster, zero-advance marks sharing the base cluster
  offset) but performs no contextual joining, ligature substitution, or
  kerning. The desktop bridges observe host-local
  HarfBuzz/CoreText/DirectWrite fixtures only; full ICU/HarfBuzz-grade
  paragraph shaping parity, variation/compositing, color-emoji shaping,
  real-font glyph-ink proof, cross-platform glyph-id identity, and
  physical-desktop L3 remain unproved.
- V2 fixtures have empty outlines and geometric color masks; v3 fixtures add
  rectangular outlines and generated paint tables. Together they prove
  metrics, clusters, fallback, line geometry, mask compositing, transform
  clipping, gradient probes, and fallback behavior, not real-font shading
  quality, variation, or host fallback.
- Linux CI runs the three host-font-independent text suites twice and requires
  byte-identical reports; all three desktop CI jobs run the shaping contract
  and host-wrapper tests, the twice-run scripted proof, and their matching
  system bridge proof or an explicit `SKIP:`/`compile-only` status. The text
  v1/v2/v3 suite repeat steps remain Linux-only.

## Unicode 16.0.0 UAX #29 grapheme conformance

This section supersedes the earlier "Grapheme segmentation is a documented
UAX #29 subset" wording for the grapheme engine. `moui_sun/text/grapheme.mbt`
implements the Unicode 16.0.0 UAX #29 extended grapheme cluster boundary rules
using generated property tables instead of the legacy static combining-mark
table. The verified scope is grapheme boundary conformance against the official
Unicode 16.0.0 `GraphemeBreakTest.txt` file only. Text remains `partial`; this
does not claim full shaping, paragraph layout, ICU/HarfBuzz-grade segmentation
or shaping, full line-breaking parity, COLR/bidi completeness, physical-desktop
L3, hardware GPU, timing, competitor parity, or superiority.

### Official sources and generator provenance

The deterministic generator is `node scripts/text-grapheme/generate.mjs`. It
fetches the exact official files, checks each SHA-256 before parsing, verifies
the Unicode version header, header date, and line count, and writes the checked-in
MoonBit tables plus the normalized conformance fixture. Raw Unicode data files
are not committed. The normalized fixture carries codepoint sequences and
expected boundary positions only, with no Unicode comment or license header.
Re-running the generator twice produced byte-identical generated files.

| Source | URL | Header date | Lines | SHA-256 |
| --- | --- | --- | ---: | --- |
| `GraphemeBreakTest.txt` | `https://www.unicode.org/Public/16.0.0/ucd/auxiliary/GraphemeBreakTest.txt` | 2024-05-02 | 1121 | `ee2b9354d270ac061b29f09662cafea06341d77e704b8cc6bd72aaeeda363cb5` |
| `GraphemeBreakProperty.txt` | `https://www.unicode.org/Public/16.0.0/ucd/auxiliary/GraphemeBreakProperty.txt` | 2024-05-31 | 1503 | `c29360bd6f7132811d701d29069541e827eb44bfc4c8fbde8c370d6982689dc1` |
| `DerivedCoreProperties.txt` | `https://www.unicode.org/Public/16.0.0/ucd/DerivedCoreProperties.txt` | 2024-05-31 | 13362 | `39d35161f2954497f69e08bdb9e701493f476a3d30222de20028feda36c1dabd` |
| `emoji-data.txt` | `https://www.unicode.org/Public/16.0.0/ucd/emoji/emoji-data.txt` | 2024-05-01 | 1340 | `f1365a5173eee18e1f98b240cdc492e84a25f1ce7e0c9d1094eb29c41a22696a` |

The generated files and hashes are:

- `moui_sun/text/grapheme_tables.mbt`: 62,828 bytes, SHA-256
  `3b1b0997c21def7b2287b497e2344bfc5d6c375886e20ad54aec3e2d065be007`.
- `tests/text_grapheme/cases_generated.mbt`: 113,552 bytes, SHA-256
  `052917e7778c37d0ec11420249d2d91bbbf9edc61a9bb65861d6ff0b2f6167e5`.
- `tests/text_grapheme/provenance_generated.mbt`: 1,355 bytes, SHA-256
  `5f81e4899b4533c43f9207bdd3f8b5b1658783822072a18fb213d39ac822bb04`.
- `scripts/text-grapheme/provenance.json`: SHA-256
  `e8bc5824e8ac782b908e16b28a15d0989aa6bd59da2b18c62ac24f88e9ad520e`.

The generator reports 1,376 merged GCB ranges covering CR, LF, Control, Extend,
ZWJ, Regional_Indicator, Prepend, SpacingMark, L, V, T, LV, LVT, and Other by
default; 403 merged InCB ranges from 26 Consonant, 6 Linker, and 407 Extend
ranges in `DerivedCoreProperties.txt`; and 78 merged Extended_Pictographic
ranges from the 518 matching property lines in `emoji-data.txt`.

### Implemented rules and targeted tests

The boundary engine tracks previous GCB class, InCB chain state, emoji
Extended_Pictographic/Extend/ZWJ context, and regional-indicator run parity per
scalar boundary, preserving UTF-16 indices and public API signatures. Rule
precedence follows UAX #29: GB1/GB2 sot/eot implicitly, GB3 CR × LF, GB4/GB5
controls break, GB6-GB8 Hangul, GB9 Extend/ZWJ, GB9a SpacingMark, GB9b
Prepend ×, GB9c Indic conjunct context, GB11 Extended_Pictographic Extend*
ZWJ × Extended_Pictographic, GB12/GB13 regional-indicator parity, and GB999.

`moui_sun/text/grapheme_test.mbt` extends the existing tests with targeted
GB9a SpacingMark, GB9b Prepend plus control precedence, GB9c Consonant
[Extend|Linker]* Linker [Extend|Linker]* × Consonant (including missing-linker
and orphan-linker negatives), GB11 Extended_Pictographic context and
ZWJ-not-Extended_Pictographic negatives, GB12/GB13 parity, CR/LF and control
precedence before Extend, and boundary/snap helper checks. Existing combining
mark, emoji ZWJ, flag/skin/variation/keycap, Hangul, and caret-boundary tests
still pass. `is_combining_mark_codepoint` keeps its legacy broad combining-mark
table contract for existing callers and is not the generated GCB=Extend
predicate; grapheme segmentation uses the generated Unicode 16 tables.

### Official 1093-case executable and repeat evidence

`tests/text_grapheme` is a native executable and test package. Its `main.mbt`
walks every generated official case through the UTF-16 boundary API, prints
canonical deterministic lines with report kind
`moui-sun-text-grapheme-conformance-report`, schema version 1, source identity
`unicode-16.0.0-uax29`, case count 1093, passed 1093, failed 0, Unicode source
provenance, and an FNV-1a64 checksum over the canonical
case id/sequence/expected/observed records; any mismatch prints exact failure
details and exits nonzero. `tests/text_grapheme` unit tests pass 4/4.

Local runs on the task branch through `node scripts/text-grapheme/run.mjs`
(which executes `moon run tests/text_grapheme --target native`) observed:

- Official case count 1093; passed 1093; failed 0; checksum algorithm `fnv1a64`;
  checksum hex `163423ceabdfb015`.
- Two completed runs with exit code 0 and byte-identical canonical stdout
  (72,988 bytes, SHA-256
  `c2bd46212086bb79bcc37ff58b36741e57b74f8ca1781a651d5b0dfa28aeb58e`);
  `repeat.byteIdentical=true`, attempted/completed runs 2/2.
- `artifacts/text-grapheme-conformance/report.json` SHA-256
  `7f60f3aad5e063eef71297f23a50fa8a8e493501bfb47e64314b911adaf4b2a9`;
  the fail-closed Node contract, validator, and focused tests accept the canonical
  facts and reject wrong counts, mismatched checksums, malformed or claim lines,
  missing provenance, nonzero exits, and non-identical repeats.

The Linux desktop CI job runs `moon test tests/text_grapheme --target native`,
runs the Node validator/runner twice, and uploads
`artifacts/text-grapheme-conformance/`. The macOS and Windows desktop jobs also
run `moon test tests/text_grapheme --target native`. Existing text suite repeat
steps are untouched.

### Existing suite comparison on fresh base `acc9bb4`

Local reports were compared against a fresh worktree at
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`:

- `tests/text_conformance`: fresh base 33/33 report SHA-256
  `78e86319aa7f589b3d267c636d3cdb4e50a3bcfcfea7d48acc041f5dd63f1e51`;
  task branch 33/33 with the same report SHA-256. The bidi BN fixture
  expectations were updated to the corrected grapheme clusters; serialized
  report payload stayed byte-identical.
- `tests/text_v2`: fresh base and task branch 19/19 report SHA-256
  `3abbe892852dbb6e6ff0ed1117000c05b861f3d604aaa32ad1774be408f0ea0e`.
- `tests/text_v3`: fresh base 27/27 report SHA-256
  `7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6`;
  task branch 26/27 report SHA-256
  `11e3b28afc3bed9a198fda8714641454a1b9a9778842c3358a1abc2148fdaf92`.
  The failure is the stale bidi BN cluster expectation in
  `tests/text_v3/cases.mbt` owned by open PR #169: corrected GB4/GB5 control
  boundaries split BN control sequences that the old subset joined, so
  `bidi.bd16.bn_classes` reports `extend_sequence_ok=false`,
  `extend_base_ok=false`, `w1=false`, and `n0_nsm=false`. That file was not
  edited by this slice; PR #169 needs to truth-sync the fixture expectations.
- `tests/text_shaping`: fresh base and task branch report SHA-256
  `77122e0b475c6be4ef0df32a382834ce7f75773318c0a2db7a7b8b6540a36fe5`
  for the scripted proof unchanged.
- `tests/golden`: fresh base and task branch 4/4. `moui_sun_renderer`: fresh
  base and task branch 228/228 (Metal/GLES skips remain explicit).
- `moon test moui_sun/text --target native`: fresh base 178/178; task branch
  184/185. The one failure is the stale bidi expectation in
  `moui_sun/text/bidi_test.mbt:653` for `A RLO ZWJ ZWSP B PDF`: it expects 4
  clusters while corrected UAX #29 controls produce 6 singleton clusters.
  That file is owned by PR #169 and was not edited; the bidi engine still
  consumes `segment_graphemes` and the other bidi tests pass.

No claim is made that the stale owned bidi fixtures are fixed. Full shaping,
paragraph layout, ICU/HarfBuzz parity, full line breaking, COLR/bidi
completeness, physical-desktop L3, hardware GPU, timing, competitor parity,
superiority, ADR 0084 gate pass, promotion, or release readiness is not claimed
here; text remains `partial`.

### Reconciliation appended 2027-01-02

The stale BN-control paragraphs above are retained as the historical
#181-only observation. PR #181 now updates only those base expectations in
`moui_sun/text/bidi_test.mbt` and `tests/text_v3/cases.mbt`, asserting the exact
Unicode 16 cluster spans, boundaries, levels, directions, removal state, and
visual results while retaining every aggregate boolean. The #181-only tree now
passes `moui_sun/text` 185/185 and `tests/text_v3` 27/27 with report SHA-256
`7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6`, so the
text-v3 report matches fresh base. PR #169's additive fixture regions remain
byte-intact; the full #181+#169 combined tree passes `moui_sun/text` 187/187
and `tests/text_v3` 30/30 (27 base cases plus #169's 3 added cases) with report
SHA-256 `0882024643f205d578acff3cf813ab74772d7bd2648b519872a17b3ea52189f8`.
Official Unicode 16 grapheme conformance remains 1093/1093, checksum
`163423ceabdfb015`, byte-identical on repeat, with the generated tables and
grapheme rules unchanged. The verified scope remains official grapheme
boundary conformance only; every shaping, paragraph, ICU/HarfBuzz, line-break,
COLR/bidi completeness, physical-desktop L3, hardware GPU, timing, competitor
parity, superiority, ADR 0084 gate, promotion, and release non-claim above
remains in force and `TextShaping` remains `partial`.
