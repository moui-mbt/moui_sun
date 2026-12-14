///|
/// macOS acceptance smoke for the internal Metal backend. The package builds
/// everywhere through the portable stub; the runner only treats it as evidence
/// on macOS, where a real device must paint glyph coverage.
fn main {
  @metal.metal_text_smoke(text_engine=@metal.coretext_text_engine())
}
