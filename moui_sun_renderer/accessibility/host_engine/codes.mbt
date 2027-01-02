///|
pub fn macos_platform_code() -> Int32 {
  1
}

///|
pub fn windows_platform_code() -> Int32 {
  2
}

///|
pub fn linux_platform_code() -> Int32 {
  3
}

///|
pub fn ios_platform_code() -> Int32 {
  4
}

///|
pub fn android_platform_code() -> Int32 {
  5
}

///|
pub fn harmonyos_platform_code() -> Int32 {
  6
}

///|
pub fn role_code(role : @a11y.AccessibilityRole) -> Int32 {
  match role {
    @a11y.Button => 0
    @a11y.Checkbox => 1
    @a11y.Radio => 2
    @a11y.Toggle => 3
    @a11y.TextField => 4
    @a11y.StaticText => 5
    @a11y.Slider => 6
    @a11y.List => 7
    @a11y.ListItem => 8
    @a11y.Dialog => 9
    @a11y.Image => 10
    @a11y.Link => 11
    @a11y.Progress => 12
    @a11y.Group => 13
    @a11y.ScrollArea => 14
    @a11y.Custom => 15
  }
}

///|
pub fn action_code(action : @a11y.AccessibilityAction) -> Int32 {
  match action {
    @a11y.Press => 0
    @a11y.Focus => 1
    @a11y.Toggle => 2
    @a11y.SetValue => 3
    @a11y.Increment => 4
    @a11y.Decrement => 5
    @a11y.Scroll => 6
    @a11y.ShowMenu => 7
    @a11y.Dismiss => 8
  }
}

///|
pub fn priority_code(priority : @a11y.AnnouncementPriority) -> Int32 {
  match priority {
    @a11y.AnnouncementPriority::Polite => 0
    @a11y.AnnouncementPriority::Assertive => 1
  }
}

///|
pub fn live_region_code(region : @a11y.LiveRegion) -> Int32 {
  match region {
    @a11y.LiveRegion::Off => 0
    @a11y.LiveRegion::Polite => 1
    @a11y.LiveRegion::Assertive => 2
  }
}

///|
pub fn state_flags(state : @a11y.AccessibilityState) -> Int32 {
  let mut flags = 0
  if state.enabled {
    flags = flags | 0x1
  }
  if state.visible {
    flags = flags | 0x2
  }
  if state.focused {
    flags = flags | 0x4
  }
  if state.selected {
    flags = flags | 0x8
  }
  if state.busy {
    flags = flags | 0x10
  }
  flags
}

///|
pub fn checked_code(checked : Bool?) -> Int32 {
  match checked {
    None => 0
    Some(false) => 1
    Some(true) => 2
  }
}

///|
pub fn expanded_code(expanded : Bool?) -> Int32 {
  match expanded {
    None => 0
    Some(false) => 1
    Some(true) => 2
  }
}

///|
pub fn action_mask(actions : Array[@a11y.AccessibilityAction]) -> Int32 {
  let mut mask = 0
  for action in actions {
    mask = mask | (1 << action_code(action))
  }
  mask
}
