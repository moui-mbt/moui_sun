# Sun text conformance

`tests/text_conformance`, `tests/text_v2`, and `tests/text_v3` are
deterministic, native-only executable suites for the text contracts that the
Sun CPU text stack exposes. They are executable evidence, not golden-image
fixtures, and they never depend on fonts installed on the host.

`tests/text_bidi_conformance` is the official Unicode 16.0.0 UAX #9 fixture
executable for `BidiTest.txt` and `BidiCharacterTest.txt`. It is bounded to
single-paragraph, single-line fixture cases through level reordering L2; it
does not claim full UAX #9 or full text parity.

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
bracket pairing and canonical-equivalence regression fixtures, the BD16
63-element stack limit with fail-closed empty pairing on overflow, Unicode 16
BN removal and LRM/RLM/ALM classes, renderer caret
consumption of isolate levels, and bounded COLR v1 paint consumption for solids,
linear/radial/sweep gradients, layer lists, glyph clips, transforms,
foreground paint, alpha, and malformed fallback.

## Commands

From the repository root:

```sh
moon run tests/text_conformance --target native -- --out artifacts/text-conformance
moon run tests/text_v2 --target native -- --out artifacts/text-v2
moon run tests/text_v3 --target native -- --out artifacts/text-v3

node scripts/text-bidi/generate.mjs
moon test tests/text_bidi_conformance --target native
moon run tests/text_bidi_conformance --target native
node scripts/text-bidi/run-conformance.mjs --out-dir artifacts/text-bidi-conformance
node scripts/text-bidi/run-conformance.mjs --out-dir artifacts/text-bidi-conformance-repeat
node scripts/text-bidi/validate-artifact.mjs artifacts/text-bidi-conformance artifacts/text-bidi-conformance-repeat
```

Each runner writes two artifacts:

- `artifacts/text-conformance/report.json` — the machine-readable report
- `artifacts/text-conformance/summary.md` — the readable Markdown summary
- `artifacts/text-v2/report.json` — the machine-readable report
- `artifacts/text-v2/summary.md` — the readable Markdown summary
- `artifacts/text-v3/report.json` — the machine-readable report
- `artifacts/text-v3/summary.md` — the readable Markdown summary
- `artifacts/text-bidi-conformance/report.json` — the official fixture report
- `artifacts/text-bidi-conformance/manifest.json` — evidence file SHA-256 and byte manifest
- `artifacts/text-bidi-conformance/run-1.stdout.txt` and `run-2.stdout.txt` — two native outputs
- `artifacts/text-bidi-conformance/runner.log` — runner status and repeat facts
- `artifacts/text-bidi-conformance/summary.txt` — the readable official fixture summary

`artifacts/` is gitignored, matching the existing golden, visual-matrix, and
parity pattern. CI uploads all three text report directories as behavior
evidence and uploads the official bidi conformance directory and repeat output
as a separate evidence artifact; generated reports are not checked in. Each
runner exits with status 1 when any
case fails, so a conformance regression fails CI rather than only changing a
report value.

The JSON reports have no timestamp, absolute path, host name, or duration
field. The Linux CI job runs each suite twice into its normal directory and a
`-repeat` directory, and byte-compares both `report.json` and `summary.md`.
It also runs the native official bidi executable twice, byte-compares both
stdout files, runs `scripts/text-bidi/run-conformance.mjs` twice, compares the
report, runner log, and stdout files, and validates both artifact directories
with `scripts/text-bidi/validate-artifact.mjs`. The runner independently
validates the derived fixtures and pinned provenance before executing the
native package.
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
  "totals": { "cases": 30, "passed": 30, "failed": 0 },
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

The `tests/text_v3` suite runs 30 cases across two categories:

- `bidi` (22 cases): `uba.nested.embeddings`, `uba.override.lro`,
  `uba.override.rlo`, `uba.isolate.rli`, `uba.isolate.nested`,
  `uba.fsi.ltr`, `uba.fsi.rtl`, `uba.lri.rtl_content`,
  `uba.reorder.level_sample`, `bidi.canonical.table`, `bidi.brackets.ornate`,
  `bidi.brackets.nested_canonical`, `bidi.brackets.opposite_direction`,
  `bidi.brackets.isolate`, `bidi.mirror.non_bracket_symbol`, and
  `bidi.mirror.fd3e_exception`, `bidi.bd16.canonical.cross`,
  `bidi.bd16.bn_classes`, and `bidi.lrm_rlm_alm.classes`. The cases assert
  nested explicit levels, overrides, isolate scanning, implicit I1 levels,
  level-based reordering, the sorted 128-entry Unicode 16.0 BidiBrackets table
  mapped through the sorted 428-entry BidiMirroring table,
  nested/opposite/isolate N0 pairs, cross-pair canonical-equivalent brackets
  with preserved top-of-stack order, non-bracket mirroring (`U+2208` to
  `U+220B`), the canonical exclusion of `U+FD3E`/`U+FD3F` from bracket
  pairing, all 32 merged Unicode 16 DerivedBidiClass BN ranges (4016
  codepoints), the generated 1,239-range DerivedBidiClass table covering all
  1,114,112 codepoints,
  LRM/RLM/ALM behavior under the applicable W/N/I rules, and the three new
  fixtures: `bidi.brackets.canonical_equiv_open_2329_close_3009`,
  `bidi.brackets.canonical_equiv_open_3008_close_232a`, and
  `bidi.brackets.bd16_stack_limit_63`. The two canonical cross-pair fixtures
  are explicit regression coverage for the equivalence mapping and comparison
  already present at base `acc9bb4`; each resolves brackets through N0 in an RTL
  paragraph with preceding/inside L strong types and a following R strong. The
  stack fixture proves that 63 stacked openings pair and resolve, while a 64th
  opening aborts BD16, clears pairs collected earlier in that isolating run
  sequence, lets neutral rules resolve the brackets, and differs from
  unlimited-stack behavior.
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
  deterministic `BidiPlan` with canonical explicit-level, weak/numeric,
  bracket/neutral, implicit, line-reset, and level-reordering behavior,
  covering explicit embedding, override, and isolate controls, isolating run
  sequences (BD13), weak/numeric rules W1-W7, bracket and neutral rules N0-N2,
  implicit levels I1-I2, line resets L1, level reordering L2, and glyph
  mirroring L4. X9 removes only RLE/LRE/RLO/LRO/PDF/BN controls and retains
  LRI/RLI/FSI/PDI with numeric levels; W1 uses sequence-start `sos` and ON
  after isolate initiators or PDI; N0/N1 treat EN and AN as R for bracket
  pairing scope and neutral influence; L1 resets canonical trailing
  whitespace/separators and isolate controls while skipping X9-removed
  controls; grapheme-cluster aggregation retains numeric levels for removed
  controls next to non-removed scalars while public visual/caret consumption
  skips X9-removed controls and other invisible directional formatting
  controls, including isolate initiators and PDI. The implementation follows
  official Unicode 16
  fixture behavior for L1 despite the bounded task anchor mentioning isolate
  exclusion; the official fixtures exercise isolate L1 reset.
  `moui_sun/text/bidi_tables.mbt` is generated by
  `scripts/text-bidi/generate.mjs` from pinned official Unicode 16.0.0 files
  and carries the canonical BidiBrackets table (128 rows), BidiMirroring table
  (428 rows), 32 merged BN ranges covering 4,016 codepoints, and a contiguous
  DerivedBidiClass range table covering 1,114,112 codepoints. N0 compares
  canonical-normalized bracket codepoints, implementing only the two
  single-code-point Unicode 16 canonical equivalences verified from
  `UnicodeData.txt` (`U+2329` -> `U+3008`, `U+232A` -> `U+3009`); both direct
  pairs remain in BidiBrackets/BidiMirroring. This normalization and
  normalized close comparison already exist at base `acc9bb4` (merged
  historically at `f62c58e`); the new tests make the cross-pair behavior
  explicit regression coverage rather than claim it as a new fix. The BD16
  stack now holds at most 63 openings: the 64th opening clears all pairs
  collected for the isolating run sequence and stops BD16 processing, so N0
  cannot use those pairs. Nested direct pairs preserve top-of-stack pairing
  order, malformed/unpaired sequences stay unresolved, and L4 continues to use
  the existing canonical mirror table. The corrected classes map `U+200E` to L,
  `U+200F` to R, and `U+061C` to AL rather than BN. The legacy ASCII bracket
  case in `tests/text_v2` remains passing.
  The official `tests/text_bidi_conformance` executable passes every
  expanded `BidiTest.txt` case (770,241/770,241), every
  `BidiCharacterTest.txt` case (91,707/91,707), and every per-codepoint class
  check (1,114,112/1,114,112, zero mismatches). A narrow documented helper,
  `bidi_conformance_scalar_resolution(text, base_direction?)`, allows the
  executable to force the fixture paragraph base direction and read scalar
  levels/removed flags without changing public display/caret semantics.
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

### Historical local b72d9530 bounded-slice evidence (2026-12-30)

Two local runs on 2026-12-30 over base
`b72d9530c5f14fa38b06c5d3ab01b0715c8dfb01` with implementation commit
`06bd0d6` and test commit `f6767e9` produced byte-identical report and summary
pairs for every runner: `tests/text_conformance` 33/33 (`bidi` 7),
`tests/text_v2` 19/19, `tests/text_v3` 27/27 (`bidi` 19, `color` 8), and the
scripted shaping runner 17/17 (`runtimeObserved=false`,
`backend=scripted-fixture`). The `moui_sun/text` package passed 178/178,
`tests/text_v3` unit tests passed 2/2, and the shaping contract/wrapper package
run passed 41/41.

Those observations recorded SHA-256 values:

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

### Prior local bounded-slice evidence (2027-01-01, acc9bb4)

Two local runs on 2027-01-01 over base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` with this branch's slice produced
byte-identical report and summary pairs: `tests/text_conformance` 33/33
(`bidi` 7), `tests/text_v2` 19/19, and `tests/text_v3` 30/30 (`bidi` 22,
`color` 8). The conformance and text-v2 report hashes remain unchanged from the
historical observations above. The two canonical cross-pair cases pass on
pre-change base and are explicit regression coverage for normalization and
cross-pair matching already present there; the stack-limit case is newly
discriminating and fails on pre-change base because 64 openings previously
kept pairing instead of returning an empty pair list for the isolating run
sequence.

Current SHA-256 values and lengths are:

- `text_conformance` report
  `78e86319aa7f589b3d267c636d3cdb4e50a3bcfcfea7d48acc041f5dd63f1e51`
  (`8821` bytes), summary
  `369eab5017ad20a9c16a0aff8749278c27b15457c8bb297f27fe048be7f8e47d`
  (`6947` bytes)
- `text_v2` report
  `3abbe892852dbb6e6ff0ed1117000c05b861f3d604aaa32ad1774be408f0ea0e`
  (`5903` bytes), summary
  `f5a5e605101aa729952b14246a01601d85eafb8749a0b95a8cffe707c8cb4c75`
  (`4910` bytes)
- `text_v3` report
  `0882024643f205d578acff3cf813ab74772d7bd2648b519872a17b3ea52189f8`
  (`14008` bytes), summary
  `3418e2d70185423336e6b6ecb353261c8b904ef22104cdb098a87df314a52b0b`
  (`12337` bytes)

The new text-v3 cases observed:

- `bidi.brackets.canonical_equiv_open_2329_close_3009`:
  `levels=[1,2,2,2,2,1]`, `directions=[1,0,0,0,0,1]`, all six mirroring
  flags false, and visual `בA〈B〉א`. The preceding and inside L strong types
  resolve both brackets to L through N0.
- `bidi.brackets.canonical_equiv_open_3008_close_232a`: the same levels,
  directions, and mirror flags, with visual `בA〈B〉א`; its plan equals the
  exact `U+3008`/`U+3009` pair.
- `bidi.brackets.bd16_stack_limit_63`: with 63 openings the accepted sequence
  has 130 entries, endpoints level 1/RTL, and all interior entries level
  2/LTR/unmirrored, followed by the deterministic reverse order. With 64
  openings, the prefix closing bracket becomes level 1/RTL/mirrored, the 64th
  opening stays level 2/LTR/unmirrored, and the 64 closing brackets become
  level 1/RTL/mirrored; `unlimitedDiffers=true`. The fixture also checks that
  an earlier valid canonical pair is cleared by the overflow.

These are bounded CPU deterministic UAX #9 slice observations on the first
paragraph only, not full UBA, full UCD property tables, BN completeness,
multi-paragraph base direction, full shaping parity, physical-desktop L3, or
capability promotion.

### Current official Unicode 16 fixture conformance evidence (2027-01-02)

The generated data pipeline is deterministic: running
`node scripts/text-bidi/generate.mjs` twice produced byte-identical tables,
derived fixtures, and provenance JSON from the pinned official Unicode
16.0.0 sources. `BidiTest.txt`, `BidiCharacterTest.txt`, `DerivedBidiClass.txt`,
`BidiBrackets.txt`, `BidiMirroring.txt`, and `UnicodeData.txt` are downloaded to
a temporary directory and verified by header, SHA-256, line count, and date;
the raw official files are not committed. The compact derived fixture is
streamed line by line at runtime via `moonbitlang/x/fs` and holds only the needed
parser/report state.

Local counts and hashes on 2027-01-02 over base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`:

- `BidiTest.txt` expanded cases: `770241/770241` passed, zero failures.
- `BidiCharacterTest.txt` cases: `91707/91707` passed, zero failures.
- DerivedBidiClass coverage: `1114112/1114112` codepoints matched, zero
  mismatches, 1,239 contiguous ranges; `U+06F1` is official EN.
- Tables: 128 brackets, 428 mirrors, 32 merged BN ranges, 4,016 BN codepoints.
- FNV-1a64 result checksum: `62a9f7d6d67bd39e`; first failures `none`.
- Native stdout SHA-256 (both runs):
  `66b9086c8602841149ee497a786cd1c5b6c77db8d58b13addb2ba3c03857ac3e`
  (1,422 bytes).
- Runner artifact report SHA-256:
  `e188fd5110ef3bbbeeb8180cca9ccbe476cb7e58bd3f45c49df089dee68f377d`
  (3,018 bytes), summary SHA-256:
  `0bd7544b292f58c4d53c544a81342e195d3803d2f7991d1727296e91e9c9cb75`
  (462 bytes), runner log SHA-256:
  `059ba6f25772b9341b351d39fccc4af27634a11e8c4450f7ee8a3dd79dfdd1bb`
  (301 bytes), manifest SHA-256:
  `3b9dda1b49fc88c547ce4edaa5000ea24a11ee15307edbed8068044d7242d9ac`
  (810 bytes).
- Pinned provenance JSON SHA-256:
  `5d61f70f8b45144d398f41df0be2ab4b9c975a3422f733540da15c65d29ca190`.
- Generated `moui_sun/text/bidi_tables.mbt` SHA-256:
  `00d717bb8d20b5a473daf427b019ea64c8b19f985c22e306b2a03c086be9cdbf`.
- Derived fixtures: `bt_cases.txt` SHA-256
  `f876901d08ed395f8aff5bbe97dee734d1416b15d1b78ad13f7d6f003abb89af`
  (7,938,060 bytes), `bc_cases.txt` SHA-256
  `3520cd5b5bcaf7e0e81e1872e364b28d7691437bf71f2617279efc4e00387827`
  (6,824,587 bytes), and `class_ranges.txt` SHA-256
  `d765dee37a52c5e066696b2e8c1e61f5ea44e9cbcdfb1eb351126b41d7eba22d`
  (16,885 bytes).
- Focused suite repeat-identical local reports: `tests/text_conformance`
  33/33 report SHA-256
  `dabfba32875ecdee533005d372293fcaaa996a1e4cfcd8df255d8feaf05d3914`
  (8,861 bytes), summary
  `f042e08cdc3eb02d7deb0c165a9f6eef78ff824060318a080a5ee14cb2bf119a`
  (6,987 bytes); `tests/text_v2` 19/19 report SHA-256
  `1a94ab35a0a86aabc46d9cdf4f11f4279b6c90452630efc1bc56088b6cf65887`
  (5,903 bytes), summary
  `3e7c3a97f053929892296b0393af161c9fe9f371338bde80a3314cb141c57fda`
  (4,910 bytes); `tests/text_v3` 30/30 (22 bidi, 8 color) report SHA-256
  `be75ef112ebb55bf344941209410ee927d9d844891ab4fcaa57ee1a849e759e6`
  (14,258 bytes), summary
  `4b28de2e5ad1b78b2505f07f65411c383252fef303ac193b3b2f4affb48ea54a`
  (12,587 bytes).

The fail-closed Node runner and validator pass for both artifact directories;
negative tests cover truncated/malformed fixtures, wrong version/hash, wrong
counts, injected failure lines, checksum mismatch, non-repeat output, and
missing/corrupt artifacts. This is official fixture conformance for
single-paragraph, single-line levels/reordering/base/class through L2 only.
It is not a full UBA, multi-paragraph P1-P3, overflow-edge, L3/L4 glyph
rendering, shaping/paragraph-layout, COLR/emoji, host-glyph-identity,
ICU/HarfBuzz parity, physical-desktop L3, timing, or competitor-parity claim.

### CI evidence for implementation commit `be09840` (2027-01-01)

GitHub Actions PR CI run `53094246514` (attempt 1, event `pull_request`,
head `be098404c31f84399d6af0249d6f920fa3fa7c21`) completed with conclusion
`success` from `05:25:14Z` to `05:45:23Z` (`20m09s`). All six jobs completed
success:

- Linux Sun lab, job `164412545071`: `4m36s` (`05:25:17Z`–`05:29:53Z`).
- HarmonyOS source-only host checks, job `164412544888`: `1m43s`
  (`05:25:17Z`–`05:27:00Z`).
- macOS Sun lab, job `164412545110`: `2m14s` (`05:25:17Z`–`05:27:31Z`).
- iOS simulator Sun proof, job `164412545161`: `2m07s`
  (`05:25:17Z`–`05:27:24Z`).
- Windows Sun lab, job `164412545092`: `4m45s` (`05:25:16Z`–`05:30:01Z`).
- Android NDK, JVM, and managed-emulator Sun proof, job `164412545135`:
  `20m06s` (`05:25:16Z`–`05:45:22Z`).

The Linux job ran the text-v3 suite twice into `artifacts/text-v3` and
`artifacts/text-v3-repeat`, observed `30 cases, 30 passed, 0 failed` in both
directories, and completed both `cmp` checks for byte-identical `report.json`
and `summary.md`. The uploaded Linux behavior artifact
`moui-sun-linux-behavior-evidence` (`18383154420`, `58546` bytes, digest
`sha256:e8b6ce8293a4dc23c00043c8f535c0ff311552e40bb51d40d41d6dfb4c67f41d`)
contains the same text-v3 report hash
`0882024643f205d578acff3cf813ab74772d7bd2648b519872a17b3ea52189f8`
(`14008` bytes) and summary hash
`3418e2d70185423336e6b6ecb353261c8b904ef22104cdb098a87df314a52b0b`
(`12337` bytes) observed locally, plus unchanged text-conformance `33/33`
(bidi 7) and text-v2 `19/19` report hashes matching the local observations
above.

Android completed its NDK build for `arm64-v8a` and `x86_64`, host JVM/JNI
proof (with `textStatus=2`, explicitly skipped because Android text requires
an Android runtime rather than a host JVM pass), installable x86_64 proof APK
build, and host-simulated GLES smoke with pass statuses. The managed-emulator
`device-proof.json` was an explicit honest SKIP, not a pass: `status=skipped`,
`bootStatus=timeout`, `bootDurationSeconds=901`, `accelerationMode=tcg-software`,
with reason `SKIP: the managed Android emulator did not reach
sys.boot_completed=1 within 900s`. The job succeeds because the workflow
accepts an explicit SKIP; this is not Android runtime text proof, device L3,
or physical-device evidence.

The run exposed 23 artifacts. Their IDs, sizes, and digests were:

| Artifact | ID | Bytes | Digest |
| --- | ---: | ---: | --- |
| `moui-sun-windows-behavior-evidence` | `18384290468` | `16830` | `sha256:2f58ab3cff6be63f93da09fb3d9dd597f32f2740f8222be5caa3dd25f40d8e75` |
| `moui-sun-wasm-browser-evidence` | `18384205061` | `3979` | `sha256:f661fd5f36085a7a19ef93c95999af287f4fefb4d8985e93ac50d19b168d17b4` |
| `moui-sun-linux-accessibility-evidence` | `18383901628` | `96553` | `sha256:0921d577192104e79d58fcd64c408d4947bf44a5a0fdb6ee264582e3d8276bef` |
| `moui-sun-macos-text-shaping-evidence` | `18383800789` | `98862` | `sha256:01037c8cd1b64945a0938ebc728e4bd2d6869b2488a1bf3de8b19c89ef18d366` |
| `moui-sun-wasm-webgpu-presentation-evidence` | `18383781598` | `37624` | `sha256:e17e4d6287eb264826ce8a2e844230c7373d6a12d71b77d1aee411795de228b6` |
| `moui-sun-windows-uia-roundtrip-evidence` | `18383761963` | `19824` | `sha256:c227f68757a2890e9b46de35e890e2d0a72347de5c8c3fe3d30d5b164c051a17` |
| `moui-sun-wasm-webgpu-probe-evidence` | `18383711172` | `3967` | `sha256:a434d448c9b40676f68bb19d2e66a9d5b73059c838f959f50cf034da30cd61e5` |
| `moui-sun-macos-accessibility-evidence` | `18383591246` | `187936` | `sha256:80bdca34a62a743b90495f7338e7d8cb0fa45f2f1561a53d095ec2e2ecb38355` |
| `moui-sun-macos-ime-evidence` | `18383586326` | `280731` | `sha256:96d25e3682a085dd9ca3a9975325bf44990c3e00f83931fef1519103594b6ec6` |
| `moui-sun-windows-accessibility-evidence` | `18383561958` | `813328` | `sha256:e2d227ff4e5cc606c98738513d28d33950106bbe26a16fd48fb41f0544d0f9ee` |
| `moui-sun-linux-atspi-roundtrip-evidence` | `18383453517` | `14587` | `sha256:715f255bb22f7d4aef6a4c9e00ad7d9adbbf19939ea3e8c147c35ee6d3ef04ac` |
| `moui-sun-windows-imm32-composition-evidence` | `18383329150` | `403270` | `sha256:551a8cab942aefb46fafb4bc673676cea0e0b13ecc54a410199ad87c4c3a1c7f` |
| `moui-sun-android-device-proof` | `18383314486` | `285917` | `sha256:1b5d8a8a9d96b84cf9553eb76f89841350edca5cdab476638be1ea861c4119ed` |
| `moui-sun-linux-c-shim-ime-evidence` | `18383263007` | `116088` | `sha256:c9ca4b502ef08c654d5db2cc21361cda0f57477015687c60d0ccd8e582630a59` |
| `moui-sun-linux-text-shaping-evidence` | `18383203174` | `103483` | `sha256:e9bb64008bb404ee23d920163da57505e04091ac68b86ffa47ce37402369383f` |
| `moui-sun-android-proof` | `18383174771` | `1845119` | `sha256:a9ee81ca0734d2b315a257b8a7252f60e75b15df8198bcb8a939837f3d4086bc` |
| `moui-sun-windows-text-shaping-evidence` | `18383154448` | `327874` | `sha256:cab316df7c39a8c00e7a34be112ccd0ef1b27891292320246053aea3916dba06` |
| `moui-sun-linux-behavior-evidence` | `18383154420` | `58546` | `sha256:e8b6ce8293a4dc23c00043c8f535c0ff311552e40bb51d40d41d6dfb4c67f41d` |
| `moui-sun-linux-ime-evidence` | `18383104576` | `91801` | `sha256:8d4700959dec650293ab62321a9cea17d05b06fd53ff2b1d2c594737a9b47b41` |
| `moui-sun-windows-ime-evidence` | `18382819091` | `668613` | `sha256:e70603c6ec3a8b9b55de99f28c04b6cd54902a6c502749ff7eb7cdba92eb4286` |
| `moui-sun-harmonyos-host-evidence` | `18382334801` | `2706` | `sha256:8d08caa0adcb41e953eb4c226fbb200926b85ceb0b4d95555262b7bdb445475a` |
| `moui-sun-ios-proof` | `18382209863` | `2993381` | `sha256:cc5d5a121129d3e9ed316653c21601ca6fc878837663bc09970a4da53d646ac9` |
| `moui-sun-macos-behavior-evidence` | `18382194930` | `2358` | `sha256:ef59cf0a8cd974ea5b6b8f7312cabb9fd92cc583729c1e6ccf266469f45dd2cd` |

Recording these facts in this document requires a docs-only follow-up commit,
which changes the head and therefore requires its own fresh exact-head CI run;
that follow-up run's facts are recorded only in remote PR #169 to avoid a
docs-commit cycle. These CI observations remain bounded behavior evidence for
the CPU deterministic fixtures and the honest Android SKIP above; they are not
a full UBA, shaping/ICU/HarfBuzz parity, physical GPU, device/desktop L3,
timing, gate-pass, competitor parity, quiet-host, promotion, or release claim.

## Remaining known gaps

- The bounded slice retains the canonical Unicode 16 BD16 angle-bracket
  equivalences, implements the 63-element BD16 stack with fail-closed empty
  pairing on overflow, and now passes official Unicode 16 `BidiTest.txt` and
  `BidiCharacterTest.txt` single-paragraph fixture cases plus the generated
  class table. Multi-paragraph P1-P3 base direction, X5a-X5c/X6a-X6b overflow
  edge semantics not exercised by the official fixtures, and any claim beyond
  fixture levels/reordering/base/class through L2 remain open.
- Full shaping and paragraph layout, COLR v1 variation/compositing/clip-list
  behavior, cross-platform glyph-id identity, real-font ink parity, and
  physical-desktop L3 remain open; no full UBA/HarfBuzz/ICU, full
  shaping/color-emoji, physical GPU, timing, or competitor parity claim is
  made.
- Grapheme segmentation is a documented UAX #29 subset, not a generated full
  property table. It covers the scripts exercised here and falls back to one
  cluster per scalar for unknown scripts.
- Bidi class assignment is no longer script-range-only: the generated
  DerivedBidiClass table covers all 1,114,112 codepoints, the exact Unicode 16
  BidiBrackets/BidiMirroring/BN tables are pinned, and official BT/BC fixture
  levels/reorder/base/class pass through L2. Remaining limits are P1-P3
  multi-paragraph base direction, unexercised X5a-X5c/X6a-X6b overflow edges,
  L3/L4 glyph rendering and mirroring display, and full UBA/shaping parity.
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
