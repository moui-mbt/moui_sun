# Sun text conformance

`tests/text_conformance`, `tests/text_v2`, `tests/text_v3`, `tests/text_v4`, and `tests/text_v5` are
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

`tests/text_v4` covers bounded COLR v1 `PaintColrGlyph` format 11 reuse and
`PaintComposite` format 32 Porter-Duff modes 0..12 including `COMPOSITE_PLUS`,
ordered backdrop/source evaluation, inherited clips and transforms, nested
layer z-order, malformed/cycle/depth/invalid-offset failures, unsupported
modes 13..27 fail-closed monochrome fallback, and repeat-identical pixels and
reports. It does not cover variation paints/store, ClipList/ClipBox,
composite-glyph clips, modes 13..27 color blending, GPU color text, or
real-font ink parity.
`tests/text_v5` covers bounded COLR v1 `ClipList` format 1 and static
`ClipBox` format 1 clipping in font design units: inclusive glyph ranges,
matched clip boxes applied to the whole COLR v1 paint subtree, intersection
with `PaintGlyph` outline clips, `PaintTransform` movement, and outer frame
clips, exact integer and partial-pixel boundaries, unchanged glyphs outside
all ranges, and typed fail-closed errors for malformed ClipList/ClipBox
tables. ClipBox format 2 variable bounds fail closed as
`UnsupportedColorClipBoxVariation`; variation store/variable paints,
`PaintComposite`, `PaintColrGlyph` reuse, composite-glyph clips, linear `p2`,
exact two-circle radial interpolation, GPU color text, real-font color-glyph
ink, full color-emoji shaping, or full COLR v1 parity are not covered.

## Commands

From the repository root:

```sh
moon run tests/text_conformance --target native -- --out artifacts/text-conformance
moon run tests/text_v2 --target native -- --out artifacts/text-v2
moon run tests/text_v3 --target native -- --out artifacts/text-v3
moon run tests/text_v4 --target native -- --out artifacts/text-v4
moon run tests/text_v5 --target native -- --out artifacts/text-v5
```

Each runner writes two artifacts:

- `artifacts/text-conformance/report.json` — the machine-readable report
- `artifacts/text-conformance/summary.md` — the readable Markdown summary
- `artifacts/text-v2/report.json` — the machine-readable report
- `artifacts/text-v2/summary.md` — the readable Markdown summary
- `artifacts/text-v3/report.json` — the machine-readable report
- `artifacts/text-v3/summary.md` — the readable Markdown summary
- `artifacts/text-v4/report.json` — the machine-readable report
- `artifacts/text-v4/summary.md` — the readable Markdown summary
- `artifacts/text-v5/report.json` — the machine-readable report
- `artifacts/text-v5/summary.md` — the readable Markdown summary

`artifacts/` is gitignored, matching the existing golden, visual-matrix, and
parity pattern. CI uploads the text report directories as behavior evidence;
the Linux job also uploads `artifacts/text-v4` and `artifacts/text-v4-repeat`
separately as `moui-sun-text-v4-evidence`, and uploads `artifacts/text-v5` and
`artifacts/text-v5-repeat` as `moui-sun-text-v5-evidence` after running the
suite twice. Generated reports are not checked in. Each runner exits with
status 1 when any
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

`tests/text_v4` emits the same per-case shape with its own identity:

```json
{
  "schemaVersion": 1,
  "kind": "moui-sun-text-v4",
  "suite": "tests/text_v4",
  "totals": { "cases": 26, "passed": 26, "failed": 0 },
  "cases": [
    {
      "id": "color.v4.colr_glyph.reuse",
      "category": "color",
      "input": "PaintColrGlyph shared component glyph 6 referenced by outer glyphs 1 and 2",
      "expectedInvariant": "shared reuse resolves the BaseGlyphPaintRecord and preserves active clips and transforms",
      "observed": "resolved glyph ids, grouped paint nodes, inherited clips/transforms, and exact pixels",
      "status": "pass"
    }
  ]
}
```

`tests/text_v5` emits the same per-case shape with its own identity:

```json
{
  "schemaVersion": 1,
  "kind": "moui-sun-text-v5",
  "suite": "tests/text_v5",
  "totals": { "cases": 18, "passed": 18, "failed": 0 },
  "cases": [
    {
      "id": "color.v5.cliplist.format1_inside",
      "category": "color",
      "input": "COLR v1 ClipList format 1 record [1..1] ClipBox format 1 xMin=2 yMin=0 xMax=7 yMax=10 with unbounded PaintSolid",
      "expectedInvariant": "matched glyph paint is bounded by the design-unit clip box, inside pixels match an unclipped PaintGlyph reference, and outside pixels are the white backdrop",
      "observed": "model=format=2 clipBox=xMin=2,yMin=0,xMax=7,yMax=10 insideLeft=255,0,0,255 insideRight=255,0,0,255 outsideLeft=255,255,255,255 outsideRight=255,255,255,255 unsupported=0/0",
      "status": "pass"
    }
  ]
}
```

## Fixture policy

Every pass/fail decision that needs a font uses generated in-memory TrueType
faces from `tests/text_conformance/fixtures.mbt`, `tests/text_v2/fixtures.mbt`,
`tests/text_v3/fixtures.mbt`, `tests/text_v4/fixtures.mbt`, and
`tests/text_v5/fixtures.mbt`. `tests/text_v3/cases.mbt` bidi probes call the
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
paint graphs, with CPAL v1 palettes. `tests/text_v4/fixtures.mbt` adds
left/right/two-region rectangular outlines plus `BaseGlyphPaintRecord`
format 11 references, format 32 composites, nested layers, clips, transforms,
cycles, invalid offsets, depth overflow, and modes 13/27; deterministic
overlap and non-overlap probes use exact RGBa assertions. Those fixtures prove level/mirroring
invariants, mask geometry, gradient probes, transform clipping, alpha blending,
and fallback behavior without host fonts, but not real color-glyph ink or
variation. `tests/text_v5/fixtures.mbt` adds
generated COLR v1 tables carrying ClipList format 1 (uint8 format, uint32
numClips, then 7-byte ClipRecords sorted by startGlyphID: uint16 startGlyphID,
uint16 endGlyphID, Offset24 clipBoxOffset counted from the ClipList table
start), static ClipBox format 1 (9 bytes: uint8 format plus four FWORDs
xMin/yMin/xMax/yMax), ClipBox format 2 (13 bytes with varIndexBase),
unknown-format/truncated ClipBox fixtures, malformed ranges/offsets, and
PaintGlyph/PaintTransform graphs. Those fixtures prove bounded clip geometry
without host fonts, but not real color-glyph ink, variation, compositing, or
shaping. These generated fixture suites contain no checked-in binary font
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

The `tests/text_v4` suite runs 26 cases in the `color` category:
`color.v4.colr_glyph.reuse`, `color.v4.layers.src_out`,
`color.v4.layers.src_in`, `color.v4.composite.clip_transform`,
`color.v4.colr_glyph.composite_component`,
`color.v4.porter_duff.mode00` through `color.v4.porter_duff.mode12`,
`color.v4.malformed.missing_record`,
`color.v4.malformed.colr_glyph_cycle`,
`color.v4.malformed.composite_cycle`,
`color.v4.malformed.invalid_offset`,
`color.v4.malformed.depth_overflow`,
`color.v4.unsupported.mode13`,
`color.v4.unsupported.mode27`, and `color.v4.repeatability`. The mode cases
assert deterministic overlap and non-overlap probes with transparent and
partial-alpha inputs, computed by an independent test reference; Plus clamps
the premultiplied sum, and modes 13 and 27 fail closed to monochrome.
The `tests/text_v5` suite runs 18 cases in the `color` category:
`color.v5.cliplist.format1_inside`, `color.v5.cliplist.outside_range`,
`color.v5.cliplist.multiple_ranges`, `color.v5.cliplist.paintglyph_intersection`,
`color.v5.cliplist.transform_intersection`,
`color.v5.cliplist.partial_pixel_boundary`,
`color.v5.cliplist.ancestor_frame_intersection`,
`color.v5.malformed.cliplist_format`, `color.v5.malformed.record_count`,
`color.v5.malformed.clipbox_offset`, `color.v5.malformed.unsorted_ranges`,
`color.v5.malformed.overlapping_ranges`, `color.v5.malformed.reversed_range`,
`color.v5.malformed.var_clipbox_format2`,
`color.v5.malformed.truncated_clipbox`,
`color.v5.malformed.unknown_clipbox_format`,
`color.v5.malformed.invalid_clipbox_bounds`, and
`color.v5.malformed.cliplist_without_base`. The cases assert the parsed clip
box model, inclusive endGlyphID range matching, exact box-clipped pixels
against an unclipped reference, untouched glyphs outside all ranges, distinct
records, intersection with PaintGlyph outlines and transformed paint content,
integer and fractional boundary coverage, outer frame clipping, typed
malformed/unsupported errors, and no partial painted output.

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
- **COLR v1 bounded reuse and Porter-Duff composites**:
  `moui_sun/text/color.mbt` parses `PaintColrGlyph` format 11 (format byte plus
  uint16 glyph ID) by resolving the referenced glyph through the same font's
  `BaseGlyphPaintRecord` map, preserving the active transform and clip stack
  and rejecting missing records, direct or indirect cycles, and depth
  overflow. It parses `PaintComposite` format 32 (format, `Offset24
  sourcePaintOffset`, mode, `Offset24 backdropPaintOffset`), evaluates
  backdrop before source under inherited context, and composes modes 0..12
  with scalar arithmetic after sRGB-to-linear-light conversion and back to
  sRGB output, with premultiplied Porter-Duff contributions, channel clamping,
  deterministic rounding, and NaN guards. Modes 13..27 return typed
  `UnsupportedColorCompositeMode`; unrecognized numeric modes follow the
  OpenType Clear rule. `moui_sun/renderer/renderer_text.mbt` validates before
  canvas mutation and executes an ordered composite-aware pixmap plan, then
  falls back to the unchanged monochrome coverage path on failure. Focused
  cases are in `tests/text_v4`.

The suite evidence is registered in `tests/parity/matrix.json` for the desktop
`Text`, `TextShaping`, and `EmojiText` cells and as the
`sun-text-conformance`, `sun-text-v2`, `sun-text-v3`, `sun-text-v4`, and
`sun-text-v5` automation suites, and
in `docs/competitive-matrix.json` as `sun-text-conformance`, `sun-text-v2`,
`sun-text-v3`, `sun-text-v4`, and `sun-text-v5`. `TextShaping` and `EmojiText`
remain `partial`: the suites prove cluster, caret, fallback, wrapping, bounded
UBA levels/mirroring, BD16 canonical-equivalent bracket pairing, Unicode 16 BN
removal, corrected LRM/RLM/ALM classes, COLR v0/CPAL, bounded COLR v1 paint
behavior, bounded COLR v1 reuse/composite behavior, and bounded static
ClipList/ClipBox format 1 clipping in the
- **COLR v1 static ClipList/ClipBox clipping**: `moui_sun/text/color.mbt`
  reads the COLR v1 `clipListOffset` at header byte 22 (base + 22) and only
  accepts a non-zero offset when BaseGlyphList is present. ClipList format 1
  is parsed as a 1-byte format, big-endian uint32 `numClips`, and 7-byte
  ClipRecords (uint16 `startGlyphID`, uint16 inclusive `endGlyphID`, and an
  Offset24 `clipBoxOffset` counted from the ClipList table start). Records
  must be sorted by `startGlyphID` and non-overlapping; reversed ranges,
  unsorted or overlapping records, out-of-table counts/offsets, wrong
  ClipList format, and ClipList without BaseGlyphList return typed
  `InvalidColorClipListFormat`, `InvalidColorClipListRecordCount`,
  `InvalidColorClipListWithoutBaseGlyphList`, `InvalidColorClipRange`,
  `UnsortedColorClipRecords`, `OverlappingColorClipRecords`,
  `InvalidColorClipBoxOffset`, or `ColorTableTooShort` errors. Static ClipBox
  format 1 is 9 bytes (`uint8 format` plus FWORDs `xMin`, `yMin`, `xMax`,
  `yMax`); format 2 is 13 bytes including `uint32 varIndexBase` and fails
  closed as `UnsupportedColorClipBoxVariation` without reading a variation
  store, while other formats or invalid bounds fail closed as
  `InvalidColorClipBoxFormat`/`InvalidColorClipBoxBounds`. A glyph whose ID
  falls in a record's inclusive range stores the ClipBox on the `ColorGlyph`
  model; glyphs outside all ranges carry no ClipBox and keep the existing
  behavior. `moui_sun/text/rasterizer.mbt` rasterizes the clip rectangle in
  device space, and `moui_sun/text/color.mbt` intersects the transformed
  design-unit box with every `PaintGlyph` outline clip and accumulated paint
  transform instead of replacing them; the renderer then applies the mask
  beneath run/frame outer clipping and keeps monochrome fallback on parse
  failure. Focused cases are in `tests/text_v5`.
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

### Current bounded COLR v4 slice evidence

The fresh base for this slice is
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`. The implementation/test commit is
`f24351c`, the CI wiring commit is `5913e2f`, and PR #159 carries the docs and
scorecard evidence commit. On 2027-01-01 local native runs observed
`moui_sun/text` 178/178, `moui_sun/graphics` 713/713,
`moui_sun/renderer` 150/150, `tests/text_v4` unit 2/2, golden 4/4, and
`tests/text_v4` executable 26/26 with repeat-identical report and summary.
The v4 report SHA-256 is
`01f491635eba719be55a2427981a2a0bbd3ac9e68b67ba4a738dd250cf2272fd`
and summary SHA-256 is
`e6898af734672f904ee4c35744b642007bcb26351c43a93e331492aede739594`.

The unchanged existing suites re-observed the prior counts and hashes:
`tests/text_conformance` 33/33 report
`78e86319aa7f589b3d267c636d3cdb4e50a3bcfcfea7d48acc041f5dd63f1e51`,
`tests/text_v2` 19/19 report
`3abbe892852dbb6e6ff0ed1117000c05b861f3d604aaa32ad1774be408f0ea0e`, and
`tests/text_v3` 27/27 report
`7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6`.
All nine CPU smoke checksums matched their baselines and `git diff --check`
was clean.

Exact-head Linux Sun lab CI run `53052471398` (attempt 1) completed with
conclusion `success` on head `5913e2fa` at `2026-12-31T23:02:13Z` through
`23:20:33Z`. Linux job `164277911476` passed in 4m18s, including both
`tests/text_v4` runs and their report/summary byte compare; artifact
`moui-sun-text-v4-evidence` (`18366620279`) was uploaded with digest
`sha256:3ff8fe6a1efb767d272af085b4337b53a8dfa0279aa5b887ad219e8f3567f422`.
This bounded CPU evidence does not promote `TextShaping` or `EmojiText`, and it
is not a full COLR v1, full emoji, GPU color text, real-font ink, timing, or
competitor-parity claim.
Fresh local bounded-slice evidence on 2027-01-01 over base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` with implementation commit
`9e48e65b009de5c1b7c60f165297dd6add161a4b` observed `tests/text_v5` 18/18
with byte-identical report and summary repeats (report SHA-256
`a98407eb257ac5cac00d43a33e57b984d457dd5322e30c1ebf753ef1760154f6`,
summary SHA-256
`87b4a5d9780e50a0fa378ef57c2b811618dd67d0454115c33b75fd4f495908cd`).
`tests/text_conformance` 33/33, `tests/text_v2` 19/19, and `tests/text_v3`
27/27 stayed byte-identical to their pre-existing reports and summaries.
`moui_sun/text` plus `tests/text_v5` passed 180/180, `moui_sun/renderer`
150/150, and `tests/golden` 4/4. The nine CPU scene checksum values remained
unchanged: rect `1441775045`, rounded `4159197229`, gradient `1248592228`,
shadow `1010380470`, text `3370805912`, image `2153114261`, clip `753448133`,
transform `1044765007`, and layer `1582491690`. Local `moon fmt --check`,
`moon check --target native`, release closure/readiness, scorecard,
competitive-matrix and parity validators, and `git diff --check` passed.
These are local CPU text evidence only; fresh exact-head CI facts are recorded
in PR #164, not inferred here.

## Remaining known gaps

- The bounded slice implements the canonical Unicode 16 BD16 angle-bracket
  equivalences, DerivedBidiClass BN ranges, and corrected LRM/RLM/ALM classes,
  but full non-BN UCD/UBA property tables, complete class assignment,
  multi-paragraph base direction, and full UBA resolution remain open.
- Full shaping and paragraph layout, COLR v1 variation store and full
  compositing parity, variable ClipBox format 2 bounds, cross-platform glyph-id
  identity, real-font ink parity, and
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
  PaintSweepGradient, PaintColrLayers, PaintGlyph, PaintTransform,
  PaintColrGlyph format 11 reuse, PaintComposite format 32 modes 0..12
  including Plus, plus
  bounded static ClipList format 1 and static ClipBox format 1 clipping
  applied to the whole color-glyph paint subtree in font design units.
  ClipBox format 2 variable bounds fail closed as
  `UnsupportedColorClipBoxVariation`; variable paints/variation store,
  composite-glyph clips, composite color blend modes 13..27, linear gradient
  `p2` rendering, exact two-circle radial interpolation, GPU color text,
  real-font color-glyph ink, and full color-emoji shaping/fallback
  remain gaps. Linear gradient `p2` is retained as metadata but ignored by
  rendering; COLR v1 radial gradients render through a bounded two-circle
  `PaintShader` approximation that interpolates inner/outer circle centers
  and radii with coincident-circle reduction to the single-circle ramp,
  instead of collapsing to the outer circle; exact two-circle radial
  interpolation is not claimed. Sweep/transformed gradient
  sampling follows the existing graphics shader approximations; stop offsets
  are clamped/normalized, and unsupported or malformed paints fall back to
  monochrome.
- The simplified fallback remains the CPU fallback with simplified metrics
  and synthetic glyph ids. It is grapheme-cluster atomic (one advancing
  base glyph per cluster, zero-advance marks sharing the base cluster
  offset) but performs no contextual joining, ligature substitution, or
  kerning. The desktop bridges observe host-local
  HarfBuzz/CoreText/DirectWrite fixtures only; full ICU/HarfBuzz-grade
  paragraph shaping parity, full variation/compositing parity, color-emoji shaping,
  real-font glyph-ink proof, cross-platform glyph-id identity, and
  physical-desktop L3 remain unproved.
- V2 fixtures have empty outlines and geometric color masks; v3, v4, and v5
  fixtures add rectangular outlines and generated paint tables. Together they prove
  metrics, clusters, fallback, line geometry, mask compositing, transform
  clipping, gradient probes, bounded static clip-box intersections, and
  fallback behavior, not real-font ink/shading quality, variation store,
  full compositing parity, or host fallback.
- Linux CI runs the five host-font-independent text suites twice and requires
  byte-identical reports; all three desktop CI jobs run the shaping contract
  and host-wrapper tests, the twice-run scripted proof, and their matching
  system bridge proof or an explicit `SKIP:`/`compile-only` status. Linux also
  uploads the text-v4 and text-v5 evidence artifacts. The `text_conformance`/
  `text_v2`/`text_v3`/`text_v4`/`text_v5` suite repeat steps remain Linux-only.
