///|
/// Deterministic result of applying one semantic action.
#derive(Eq, Debug)
pub(all) enum AccessibilityActionOutcome {
  Pressed(String)
  Focused(String)
  Toggled(String, Bool)
  ValueSet(String, String)
  Incremented(String)
  Decremented(String)
  Scrolled(String)
  MenuShown(String)
  Dismissed(String)
}
