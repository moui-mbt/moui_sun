# Sun text conformance

`tests/text_conformance` and `tests/text_v2` are deterministic, native-only
executable suites for the text contracts that the Sun CPU text stack exposes.
They are executable evidence, not golden-image fixtures, and they never depend
on fonts installed on the host.

`tests/text_conformance` covers grapheme clusters, caret and selection
geometry, font fallback spans, bidi run ordering, and line breaking.

`tests/text_v2` covers the shared `BidiPlan`, grapheme-cluster mapping, paired
ASCII bracket mirroring, renderer visual-order and caret consumption, lazy
COLR v0 + CPAL v0/v1 color-glyph masks, alpha compositing, frame clipping,
malformed/absent monochrome fallback, color diagnostics, and pixel
determinism.

## Commands

From the repository root:

```sh
moon run tests/text_conformance --target native -- --out artifacts/text-conformance
moon run tests/text_v2 --target native -- --out artifacts/text-v2
```

Each runner writes two artifacts:

- `artifacts/text-conformance/report.json` — the machine-readable report
- `artifacts/text-conformance/summary.md` — the readable Markdown summary
- `artifacts/text-v2/report.json` — the machine-readable report
- `artifacts/text-v2/summary.md` — the readable Markdown summary

`artifacts/` is gitignored, matching the existing golden, visual-matrix, and
parity pattern. CI uploads both report directories as behavior evidence;
generated reports are not checked in. Each runner exits with status 1 when any
case fails, so a conformance regression fails CI rather than only changing a
report value.

The JSON reports have no timestamp, absolute path, host name, or duration
field. The Linux CI job runs each suite twice into its normal directory and a
`-repeat` directory, and byte-compares both `report.json` and `summary.md`.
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

## Fixture policy

Every pass/fail decision uses generated in-memory TrueType faces from
`tests/text_conformance/fixtures.mbt` and `tests/text_v2/fixtures.mbt`. A
fixture is built from an explicit code-point list plus fixed metrics:

- 10 units per em, ascent 10, and a 5-unit advance for every glyph
- required `head`, `hhea`, `hmtx`, `maxp`, `loca`, empty `glyf`, and format 12
  `cmap` tables
- one glyph per requested scalar, sorted and deduplicated by the builder

The faces model coverage and metrics, not real ink: their outlines are empty.
That is sufficient for segmentation, fallback selection, caret math, selection
rectangles, and line wrapping. `tests/text_v2/fixtures.mbt` adds generated
COLR v0 and CPAL v1 tables, a foreground layer (`palette_index = 0xFFFF`), a
malformed COLR version 1 table, and two-layer fixtures whose coverage masks
paint deterministic left/right regions. Those fixtures prove mask geometry,
palette alpha blending, frame clipping, and fallback behavior without host
fonts, but not real color-glyph ink. There are no checked-in binary font
fixtures and no third-party shaping engine, ICU, HarfBuzz, Skia, or MoUI source
snapshot in these suites. MoUI remains the registry dependency
`wzzc-dev/moui@0.11.2`.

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
- **Bidi ordering**: `moui_sun/text/bidi.mbt` exposes a shared deterministic
  `BidiPlan` with first-strong base direction, neutral/digit resolution,
  grapheme-cluster runs, logical and visual cluster mappings, and paired ASCII
  bracket mirroring. `moui_sun_renderer/renderer_text_layout.mbt` and
  `renderer_text_draw.mbt` consume the same plan for visual text and caret
  boundary mapping. Focused tests are in `moui_sun/text/bidi_test.mbt`,
  `moui_sun_renderer/renderer_text_fallback_test.mbt`, and `tests/text_v2`.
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

The suite evidence is registered in `tests/parity/matrix.json` for the desktop
`Text`, `TextShaping`, and `EmojiText` cells and as the
`sun-text-conformance` and `sun-text-v2` automation suites, and in
`docs/competitive-matrix.json` as `sun-text-conformance` and `sun-text-v2`.
`TextShaping` and `EmojiText` remain `partial`: the suites prove cluster,
caret, fallback, wrapping, shared bidi-plan, bracket-mirroring, and COLR
v0/CPAL mask/compositing behavior in the CPU text stack, but not the full
shaping or color-emoji contract. The iOS route adds a CPU/CoreText host adapter
and simulator proof, but these suites have not mapped those results to iOS
capability cells. Android has no route, and HarmonyOS has only a source-only
CPU/ArkUI route with no observed OHOS runtime, so every mobile capability cell
remains `unknown`. `checks/capabilities.json` is unchanged because there is no
genuine provider status change.

## Remaining known gaps

- Grapheme segmentation is a documented UAX #29 subset, not a generated full
  property table. It covers the scripts exercised here and falls back to one
  cluster per scalar for unknown scripts.
- Bidi is a simplified run planner, not the full Unicode bidi algorithm: no
  embedding levels or full bracket-pair resolution are computed, and mirroring
  is limited to paired ASCII brackets rather than the full Unicode mirroring
  tables. The renderer now consumes `BidiPlan`, but full UBA resolution remains
  a documented gap.
- Color support is limited to COLR v0 + CPAL v0/v1. COLR v1 (gradients,
  variation, and transforms), full color-emoji shaping/fallback, and real-font
  color-glyph ink proof remain gaps; malformed or absent tables keep the
  monochrome coverage fallback.
- Shaping remains the deliberately simplified `ShapingBuffer::shape`; there is
  no HarfBuzz/ICU/native paragraph shaper and no color-emoji or glyph-ink proof.
- Fixtures have empty outlines and geometric color masks, so they prove
  metrics, clusters, fallback, line geometry, mask compositing, and clipping,
  not rasterization quality or real font fallback on a host.
- macOS and Windows CI do not yet run these suites as mandatory steps; Linux CI
  does, and both suites are native-only and host-font independent.
