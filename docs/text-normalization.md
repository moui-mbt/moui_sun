# Unicode 16 UAX #15 normalization conformance

`moui_sun/text` now exposes pure MoonBit Unicode normalization over `String`:
`normalize_nfc`, `normalize_nfd`, `normalize_nfkc`, and `normalize_nfkd`. The
engine implements recursive canonical and compatibility decomposition,
algorithmic Hangul decomposition/composition for `U+AC00..U+D7A3`, stable
Canonical Combining Class (CCC) ordering, CCC=0 starter blocking, composition
exclusions, and NFK compatibility mapping before canonical ordering and
composition. It is a bounded conformance slice, not a full shaping, paragraph
layout, or cross-platform text parity claim.

Normalization operates on Unicode scalar values. Valid UTF-16 surrogate pairs
decode to one scalar before normalization; unpaired surrogate units are
preserved verbatim and act as CCC=0 barriers, so the engine does not compose,
reorder, or replace across them. Focused unit tests cover both preservation and
supplementary-plane scalar handling.

## Official Unicode 16.0.0 provenance

The generated tables and fixture come from the official Unicode 16.0.0 UAX #15
revision `tr15-53` data and specification:

- `https://www.unicode.org/reports/tr15/tr15-53.html`
- `https://www.unicode.org/Public/16.0.0/ucd/UnicodeData.txt`
  — SHA-256 `ff58e5823bd095166564a006e47d111130813dcf8bf234ef79fa51a870edb48f`,
  40116 lines, `null` date header
- `https://www.unicode.org/Public/16.0.0/ucd/DerivedNormalizationProps.txt`
  — SHA-256 `4d4c03892dea9146d674b686e495df2d55a28d071ac474041d73518f887abddc`,
  16305 lines, date `2024-04-30`
- `https://www.unicode.org/Public/16.0.0/ucd/NormalizationTest.txt`
  — SHA-256 `d811971453e7075e1ad56fb1b301eece5aa80757b81f6156e74a1bfb3ae5ceb1`,
  20026 lines, date `2024-04-30`

`scripts/text-normalization/unicode-provenance.json` records the exact source
URLs, line counts, SHA-256s, Unicode version, generator, and derived table and
fixture hashes. `node scripts/text-normalization/generate.mjs` downloads and
verifies the official files, preserves each compatibility decomposition tag
(`noBreak`, `compat`, `super`, `fraction`, `sub`, `font`, `circle`, `wide`,
`vertical`, `square`, `isolated`, `final`, `initial`, `medial`, `small`,
`narrow`), and emits deterministic tables and fixture files.

Derived table facts: 934 CCC entries; 2081 canonical decompositions (1035
singletons, 1046 two-codepoint pairs); 3832 compatibility decompositions across
all 16 tags; 961 primary composition pairs; 85 excluded canonical pairs; 59
pairs whose second character has CCC=0 and zero pairs whose first character has
nonzero CCC; 74 official full-composition-exclusion ranges merged to 73 ranges
covering 1120 codepoints; fixture maximum column length 18 codepoints.

Observed generator outputs, reproduced byte-identically across two runs:

- `moui_sun/text/normalization_tables.mbt` — SHA-256
  `4650914d8e9c53ea7a178b12f8a86c5aed79dac30f0e26970eafe1331d26ed1b`
- `tests/text_normalization/normalization_cases.txt` — SHA-256
  `dc82cb5c1f915e266726d9051393fa31d6307165d8c8e69326bbab81ef39286b`
- `tests/text_normalization/normalization_cases.mbt` — SHA-256
  `9ac4fc87f742e201437a54b9601ba180eba705378344fa5ae1de53a3f5a0afa6`
- `scripts/text-normalization/unicode-provenance.json` — SHA-256
  `ba774f5d2204b99373b3aa63dadd6ce6878c12797528abfde7d7353af23fcdd0`

## Official conformance harness

`tests/text_normalization/` is a new executable MoonBit test package. It checks
in the normalized official fixture and generated MoonBit case data, then applies
the official UAX #15 invariant set to every line and all five columns:

- `NFC(c1)=NFC(c2)=NFC(c3)=c2`, `NFC(c4)=NFC(c5)=c4`
- `NFD(c1)=NFD(c2)=NFD(c3)=c3`, `NFD(c4)=NFD(c5)=c5`
- `NFKC(c1..c5)=c4`
- `NFKD(c1..c5)=c5`

Local native execution reports:

- total cases `19965`; passed `19965`; failed `0`
- Part 1 `45/45`, Part 2 `17085/17085`, Part 3 (canonical ordering)
  `1868/1868`, Part 4 `194/194`, Part 5 `735/735`, Part 6 `38/38`
- deterministic canonical-order cases `1868/1868`
- FNV-1a64 checksum over case IDs plus result bytes:
  `eac82221a052bdb6`
- first failures: `none`

`node scripts/text-normalization/run-conformance.mjs` independently validates
the fixture, provenance, and canonical output; requires the MoonBit executable
to exit 0 with complete passing facts; writes a schema-valid report, manifest,
two stdout captures, and invocation log; and fails closed rather than
fabricating pass counts or skipping a missing toolchain/malformed report.
Focused Node tests pass `15/15`; `node --check` passes for all generator, runner,
validator, and test scripts.

Local runner repeats are byte-identical across two invocations: report SHA-256
`c563b519efe8a65a54fdd5c645a49c8c3517a653aef7a1da9484c8de7bfea0bf`, run stdout
SHA-256 `8a16a1ef6b570553124a6fffbd011beb78c6d0ae2ae2d48b74d61bdbf1640d73`,
runner log SHA-256 `a20b2ea3fa145d5755dae70fc58b49a49edfe71dafbffbb685728af9bac1603a`,
and manifest SHA-256 `0e51e2c269086f00a7f3b0096b235415695f76674d5a835b35cd7a0096db04ff`.
The manifest pins exact sizes and SHA-256s for `report.json` (5494 bytes),
both `run-1.stdout.txt`/`run-2.stdout.txt` (835 bytes each), and `runner.log`
(262 bytes).

## Validation and boundaries

Local Linux evidence at base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`:
`moon test moui_sun/text --target native` reports 189/189 tests (11 focused
normalization tests); `moon run tests/text_normalization --target native`
reports 19965/19965 cases; `moon test tests/text_normalization --target native`
reports no test entry because it is an executable-only package. `moon check`
passes for native, wasm-gc, and js with 0 errors; the observed pre-existing
warnings (native 194 warnings, wasm-gc/js 60 warning lines) are recorded rather
than treated as new failures. `moon fmt --check`, `git diff --check`, and
`scripts/check-release.sh --quick` are validated separately.

Existing text suites remain unchanged in behavior: `text_conformance` 33/33
(report SHA-256 `78e86319aa7f589b3d267c636d3cdb4e50a3bcfcfea7d48acc041f5dd63f1e51`),
`text_v2` 19/19 (`3abbe892852dbb6e6ff0ed1117000c05b861f3d604aaa32ad1774be408f0ea0e`),
`text_v3` 27/27 (`7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6`),
shaping wrapper tests 41/41, scripted shaping 17/17
(`77122e0b475c6be4ef0df32a382834ce7f75773318c0a2db7a7b8b6540a36fe5`), golden
4/4, and renderer 228/228.

The Linux CI job adds one bounded step that runs the executable twice
byte-identically, runs the Node runner twice and validates both artifact
directories, and uploads `moui-sun-linux-text-normalization-evidence` containing
the reports, stdout captures, runner logs, and manifest sizes/SHA-256s.
Android/iOS/macOS/Windows/HarmonyOS jobs remain unchanged; normalization
conformance was not run on those hosts, represented by skip boundary
`unicode-16-uax15-normalization-conformance-not-run-on-host`.

Evidence is limited to official-fixture NFC/NFD/NFKC/NFKD conformance under
boundary
`unicode-16-uax15-normalization-conformance-official-fixture-only-not-full-text-shaping-not-physical-desktop-L3`.
It does not claim full UAX #9/UAX #29/UAX #14 coverage beyond existing slices,
HarfBuzz/ICU/CoreText/DirectWrite shaping parity, paragraph layout parity,
Emoji/COLR parity, cross-platform glyph identity, keyboard/IME input,
accessibility, physical-desktop L3 or physical devices, hardware GPU, quiet
host behavior, measured `presentMs`/timing, ADR 0084 gate pass, competitor
parity/superiority/ranking, promotion, or release approval. `text` remains
`partial`.
