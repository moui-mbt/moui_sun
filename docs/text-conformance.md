# Sun text conformance

`tests/text_conformance`, `tests/text_v2`, and `tests/text_v3` are
deterministic, native-only executable suites for the text contracts that the
Sun CPU text stack exposes. They are executable evidence, not golden-image
fixtures, and they never depend on fonts installed on the host.

`tests/text_conformance` covers grapheme clusters, caret and selection
geometry, font fallback spans, bidi run ordering, and line breaking.

`tests/text_v2` covers the shared `BidiPlan`, grapheme-cluster mapping, paired
ASCII bracket mirroring, renderer visual-order and caret consumption, lazy
COLR v0 + CPAL v0/v1 color-glyph masks, alpha compositing, frame clipping,
malformed/absent monochrome fallback, color diagnostics, and pixel
determinism.

`tests/text_v3` covers a bounded UAX #9 embedding/override/isolate subset with
per-character levels and resolved directions, level-aware visual reordering,
canonical paired-bracket and glyph mirroring, renderer caret consumption of
isolate levels, and bounded COLR v1 paint consumption for solids,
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
Fresh main CI run `50534867927` (Linux job `155929363786`, commit `f3d0b75`)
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
  "totals": { "cases": 30, "passed": 30, "failed": 0 },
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
  "totals": { "cases": 23, "passed": 23, "failed": 0 },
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
variation. There are no checked-in binary font fixtures and no third-party
shaping engine, ICU, HarfBuzz, Skia, or MoUI source snapshot in these suites.
MoUI remains the registry dependency `wzzc-dev/moui@0.11.2`.

## Coverage

The `tests/text_conformance` suite currently runs 30 cases across these
categories:

- `cjk`: Han, hiragana, katakana, and Hangul runs mixed with Latin; fallback
  span order and missing-glyph counts; caret indices.
- `emoji`: ZWJ family sequences, skin-tone modifiers, regional-indicator flags,
  variation selectors (including the keycap sequence), cluster boundaries,
  caret movement, and selection rectangles.
- `bidi`: Latin + Hebrew and Latin + Arabic runs; first-strong base direction;
  RTL base run reversal; neutral and digit resolution; caret at run boundaries.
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

The `tests/text_v3` suite runs 23 cases across two categories:

- `bidi` (16 cases): `uba.nested.embeddings`, `uba.override.lro`,
  `uba.override.rlo`, `uba.isolate.rli`, `uba.isolate.nested`,
  `uba.fsi.ltr`, `uba.fsi.rtl`, `uba.lri.rtl_content`,
  `uba.reorder.level_sample`, `bidi.canonical.table`, `bidi.brackets.ornate`,
  `bidi.brackets.nested_canonical`, `bidi.brackets.opposite_direction`,
  `bidi.brackets.isolate`, `bidi.mirror.non_bracket_symbol`, and
  `bidi.mirror.fd3e_exception`. The cases assert nested explicit levels,
  overrides, isolate scanning, implicit I1 levels, level-based reordering,
  the sorted 130-entry Unicode 16.0 BidiBrackets table mapped through the
  sorted 438-entry BidiMirroring table, nested/opposite/isolate N0 pairs,
  non-bracket mirroring (`U+2208` to `U+220B`), and the canonical exclusion of
  `U+FD3E`/`U+FD3F` from bracket pairing.
- `color` (7 cases): `color.v1.transform_solid`,
  `color.v1.linear_gradient`, `color.v1.radial_gradient`,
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
  BidiBrackets table (130 entries) and BidiMirroring table (438 entries), while
  the legacy ASCII bracket case in `tests/text_v2` remains passing.
  `BidiPlan` exposes per-source level, resolved-direction, mirroring, and
  logical/visual mapping queries, and `moui_sun_renderer/renderer_text_layout.mbt`
  plus `renderer_text_draw.mbt` consume the plan for visual order, mirroring,
  and level-aware caret boundary mapping. Focused tests are in
  `moui_sun/text/bidi_test.mbt`,
  `moui_sun_renderer/renderer_text_fallback_test.mbt`, `tests/text_v2`, and
  `tests/text_v3/cases.mbt`.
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
COLR v0/CPAL plus bounded COLR v1 paint behavior in the CPU text stack, but
not the full shaping or color-emoji contract. The iOS route adds a CPU/CoreText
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

## Remaining known gaps

- Grapheme segmentation is a documented UAX #29 subset, not a generated full
  property table. It covers the scripts exercised here and falls back to one
  cluster per scalar for unknown scripts.
- Bidi remains a bounded UAX #9 subset, not full UAX #9: class assignment uses
  deterministic script ranges rather than the full UCD property tables, BN
  handling is limited, base direction covers the first paragraph only, and
  BD16 canonical-equivalent bracket resolution is not applied. The canonical
  BidiBrackets/BidiMirroring tables and X1-X8/W1-W7/N0-N2/I1-I2/L1-L2/L4 subset
  are tested, but full UBA resolution is not claimed.
- COLR v1 support is bounded to static BaseGlyphList/LayerList paint graphs
  with PaintSolid, PaintLinearGradient, PaintRadialGradient,
  PaintSweepGradient, PaintColrLayers, PaintGlyph, and PaintTransform.
  Variable paints/variation store, PaintComposite, PaintClipList,
  PaintColrGlyph, composite-glyph clips, and full color-emoji shaping/fallback
  remain gaps. Linear gradient `p2` is retained as metadata but ignored by
  rendering; radial rendering chooses the outer circle when `radius1 > 0` and
  the inner circle otherwise instead of interpolating two-circle geometry;
  sweep/transformed gradient sampling follows the existing graphics shader
  approximations; stop offsets are clamped/normalized, and unsupported or
  malformed paints fall back to monochrome.
- Shaping remains the deliberately simplified `ShapingBuffer::shape`; there is
  no HarfBuzz/ICU/native paragraph shaper and no color-emoji or glyph-ink proof.
- V2 fixtures have empty outlines and geometric color masks; v3 fixtures add
  rectangular outlines and generated paint tables. Together they prove
  metrics, clusters, fallback, line geometry, mask compositing, transform
  clipping, gradient probes, and fallback behavior, not real-font shading
  quality, variation, or host fallback.
- macOS and Windows CI do not yet run these suites as mandatory steps; Linux CI
  does, and all three suites are native-only and host-font independent.
