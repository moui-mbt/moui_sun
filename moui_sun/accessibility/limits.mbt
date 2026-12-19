///|
/// Hard bounds applied by `AccessibilityTree::build`.
#derive(Eq, Debug)
pub(all) struct AccessibilityLimits {
  max_nodes : Int32
  max_depth : Int32
  max_children : Int32
  max_label_length : Int32
  max_value_length : Int32
  max_description_length : Int32
}

///|
pub fn AccessibilityLimits::new(
  max_nodes~ : Int32 = 512,
  max_depth~ : Int32 = 16,
  max_children~ : Int32 = 64,
  max_label_length~ : Int32 = 128,
  max_value_length~ : Int32 = 256,
  max_description_length~ : Int32 = 512,
) -> AccessibilityLimits {
  {
    max_nodes,
    max_depth,
    max_children,
    max_label_length,
    max_value_length,
    max_description_length,
  }
}

///|
pub fn AccessibilityLimits::default() -> AccessibilityLimits {
  AccessibilityLimits::new()
}
