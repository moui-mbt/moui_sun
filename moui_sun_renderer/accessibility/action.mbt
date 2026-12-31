///|
/// Semantic actions a host may surface to the application.
#derive(Eq, Debug)
pub(all) enum AccessibilityAction {
  Press
  Focus
  Toggle
  SetValue
  Increment
  Decrement
  Scroll
  ShowMenu
  Dismiss
}

///|
pub fn AccessibilityAction::label(self : AccessibilityAction) -> String {
  match self {
    Press => "press"
    Focus => "focus"
    Toggle => "toggle"
    SetValue => "set_value"
    Increment => "increment"
    Decrement => "decrement"
    Scroll => "scroll"
    ShowMenu => "show_menu"
    Dismiss => "dismiss"
  }
}
