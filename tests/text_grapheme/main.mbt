///|
/// Deterministic Unicode 16.0.0 UAX #29 grapheme conformance runner.
///
/// The executable emits only canonical `key=value` lines. The Node runner
/// validates this schema, the official case count, provenance, checksum, and
/// byte-identical repeats, then writes the behavior artifact.
fn main {
  let results : Array[GraphemeCaseResult] = []
  let mut passed = 0
  let mut checksum : UInt64 = 14695981039346656037UL
  for record in grapheme_break_cases {
    let result = grapheme_evaluate_case(record)
    checksum = grapheme_fnv1a64_text(
      grapheme_canonical_case_payload(result),
      checksum,
    )
    results.push(result)
    if result.passed {
      passed = passed + 1
    }
  }

  let failed = results.length() - passed
  if results.length() != grapheme_official_case_count {
    println("reportKind=moui-sun-text-grapheme-conformance-report")
    println("schemaVersion=1")
    println("sourceIdentity=unicode-16.0.0-uax29")
    println("caseCount=\{results.length()}")
    println("passed=0")
    println("failed=1")
    println("checksumAlgorithm=fnv1a64")
    println("checksumHex=0000000000000000")
    @sys.exit(1)
  }
  println("reportKind=moui-sun-text-grapheme-conformance-report")
  println("schemaVersion=1")
  println("sourceIdentity=unicode-16.0.0-uax29")
  println("caseCount=\{results.length()}")
  println("passed=\{passed}")
  println("failed=\{failed}")
  println("checksumAlgorithm=fnv1a64")
  println("checksumHex=\{grapheme_hex_u64(checksum)}")
  for source in grapheme_unicode_sources {
    println(grapheme_source_line(source))
  }
  for result in results {
    println(grapheme_case_line(result))
  }
  if failed > 0 {
    @sys.exit(1)
  }
}
