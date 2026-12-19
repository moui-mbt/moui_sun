///|
/// Host-facing announcement produced by an explicit call or a live-region
/// policy lookup.
#derive(Eq, Debug)
pub(all) struct AccessibilityAnnouncement {
  node_id : String?
  message : String
  priority : AnnouncementPriority
}

///|
pub fn AccessibilityAnnouncement::new(
  message~ : String,
  priority~ : AnnouncementPriority = Polite,
  node_id? : String,
) -> AccessibilityAnnouncement {
  { node_id, message, priority, }
}
