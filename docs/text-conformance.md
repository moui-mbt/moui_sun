# Sun text conformance

`tests/text_conformance` is a deterministic, native-only executable suite for
the text contracts that the Sun CPU text stack exposes: grapheme clusters,
caret and selection geometry, font fallback spans, bidi run ordering, and line
breaking. It is executable evidence, not a golden-image fixture, and it never
depends on fonts installed on the host.

## Command

From the repository root:

```sh
moon run tests/text_conformance --target native -- --out artifacts/text-conformance
```

The runner writes two artifacts:

- `artifacts/text-conformance/report.json` — the machine-readable report
- `artifacts/text-conformance/summary.md` — the readable Markdown summary

`artifacts/` is gitignored, matching the existing golden, visual-matrix, and
parity pattern. CI uploads the report as behavior evidence; generated reports
are not checked in. The runner exits with status 1 when any case fails, so a
conformance regression fails CI rather than only changing a report value.

The JSON report has no timestamp, absolute path, host name, or duration field.
The Linux CI job runs the suite twice into two directories and byte-compares
both `report.json` and `summary.md`. Wall-clock limits are enforced only as a
CI step timeout; no case asserts on elapsed time.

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

## Fixture policy

Every pass/fail decision uses generated in-memory TrueType faces from
`tests/text_conformance/fixtures.mbt`. A fixture is built from an explicit
code-point list plus fixed metrics:

- 10 units per em, ascent 10, and a 5-unit advance for every glyph
- required `head`, `hhea`, `hmtx`, `maxp`, `loca`, empty `glyf`, and format 12
  `cmap` tables
- one glyph per requested scalar, sorted and deduplicated by the builder

The faces model coverage and metrics, not ink: their outlines are empty. That
is sufficient for segmentation, fallback selection, caret math, selection
rectangles, and line wrapping, and it keeps results independent of installed
host fonts. There are no checked-in binary font fixtures and no third-party
shaping engine, ICU, HarfBuzz, Skia, or MoUI source snapshot in this suite.
MoUI remains the registry dependency `wzzc-dev/moui@0.11.2`.

## Coverage

The suite currently runs 30 cases across these categories:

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
- **Bidi ordering**: `moui_sun/text/bidi.mbt` exposes a deterministic run plan
  with first-strong base direction, neutral/digit resolution, and visual run
  order. Focused tests are in `moui_sun/text/bidi_test.mbt`.

The new suite evidence is registered in `tests/parity/matrix.json` for the
desktop `Text`, `TextShaping`, and `EmojiText` cells and as the
`sun-text-conformance` automation suite. `TextShaping` and `EmojiText` remain
`partial`: this suite proves cluster, caret, bidi-run, fallback, and wrapping
behavior in the CPU text package, but not the full renderer shaping/color-emoji
contract. The iOS route adds a CPU/CoreText host adapter and simulator proof,
but this suite has not mapped those results to iOS capability cells. Android
has no route, and HarmonyOS has only a source-only CPU/ArkUI route with no
observed OHOS runtime, so every mobile capability cell remains `unknown`.
`checks/capabilities.json` is unchanged because there is no genuine provider
status change.

## Remaining known gaps

- Grapheme segmentation is a documented UAX #29 subset, not a generated full
  property table. It covers the scripts exercised here and falls back to one
  cluster per scalar for unknown scripts.
- Bidi is a simplified run planner: no full Unicode bidi algorithm, no mirroring
  or bracket-pair resolution, and the renderer still uses its own visual-order
  helper rather than consuming `BidiPlan`.
- Shaping remains the deliberately simplified `ShapingBuffer::shape`; there is
  no HarfBuzz/ICU/native paragraph shaper and no color-emoji or glyph-ink proof.
- Fixtures have empty outlines, so they prove metrics, clusters, fallback, and
  line geometry, not rasterization quality or real font fallback on a host.
- macOS and Windows CI do not yet run this suite as a mandatory step; Linux CI
  does, and the suite is native-only and host-font independent.
