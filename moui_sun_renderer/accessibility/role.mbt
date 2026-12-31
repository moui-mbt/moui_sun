///|
/// Bounded semantic roles shared by desktop and mobile host routes.
#derive(Eq, Debug)
pub(all) enum AccessibilityRole {
  Button
  Checkbox
  Radio
  Toggle
  TextField
  StaticText
  Slider
  List
  ListItem
  Dialog
  Image
  Link
  Progress
  Group
  ScrollArea
  Custom
}

///|
pub fn AccessibilityRole::label(self : AccessibilityRole) -> String {
  match self {
    Button => "button"
    Checkbox => "checkbox"
    Radio => "radio"
    Toggle => "toggle"
    TextField => "text_field"
    StaticText => "static_text"
    Slider => "slider"
    List => "list"
    ListItem => "list_item"
    Dialog => "dialog"
    Image => "image"
    Link => "link"
    Progress => "progress"
    Group => "group"
    ScrollArea => "scroll_area"
    Custom => "custom"
  }
}

///|
/// Default action set for a role. Custom widgets start empty so their
/// application owns the exact contract.
pub fn AccessibilityRole::default_actions(
  self : AccessibilityRole,
) -> Array[AccessibilityAction] {
  match self {
    Button => [AccessibilityAction::Press, AccessibilityAction::Focus]
    Checkbox =>
      [
        AccessibilityAction::Press,
        AccessibilityAction::Focus,
        AccessibilityAction::Toggle,
      ]
    Radio =>
      [
        AccessibilityAction::Press,
        AccessibilityAction::Focus,
        AccessibilityAction::Toggle,
      ]
    Toggle =>
      [
        AccessibilityAction::Press,
        AccessibilityAction::Focus,
        AccessibilityAction::Toggle,
      ]
    TextField => [AccessibilityAction::Focus, AccessibilityAction::SetValue]
    StaticText => []
    Slider =>
      [
        AccessibilityAction::Focus,
        AccessibilityAction::SetValue,
        AccessibilityAction::Increment,
        AccessibilityAction::Decrement,
      ]
    List => [AccessibilityAction::Scroll]
    ListItem => [AccessibilityAction::Press, AccessibilityAction::Focus]
    Dialog => [AccessibilityAction::Focus, AccessibilityAction::Dismiss]
    Image => []
    Link => [AccessibilityAction::Press, AccessibilityAction::Focus]
    Progress => []
    Group => []
    ScrollArea => [AccessibilityAction::Scroll]
    Custom => []
  }
}
