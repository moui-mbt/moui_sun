///|
#derive(Eq, Debug)
pub(all) enum HostTargetKind {
  Desktop
  Mobile
}

///|
pub fn HostTargetKind::label(self : HostTargetKind) -> String {
  match self {
    Desktop => "desktop"
    Mobile => "mobile"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum HostTargetStatus {
  Supported
  Partial
  Stub
  Planned
}

///|
pub fn HostTargetStatus::label(self : HostTargetStatus) -> String {
  match self {
    Supported => "supported"
    Partial => "partial"
    Stub => "stub"
    Planned => "planned"
  }
}

///|
/// Explicit platform claim. `route_artifact` names the checked-in build or
/// present route that backs a `supported` or `partial` status; a mobile target
/// without one must stay `stub` or `planned`.
#derive(Eq, Debug)
pub(all) struct HostTargetDescriptor {
  id : String
  kind : HostTargetKind
  status : HostTargetStatus
  route_artifact : String?
}

///|
pub fn host_target_descriptors() -> Array[HostTargetDescriptor] {
  [
    {
      id: "macos",
      kind: Desktop,
      status: Supported,
      route_artifact: Some("moui_sun/softbuffer/native_renderer.c"),
    },
    {
      id: "ios",
      kind: Mobile,
      status: Supported,
      route_artifact: Some("scripts/ios/build.sh"),
    },
    {
      id: "android",
      kind: Mobile,
      status: Partial,
      route_artifact: Some("scripts/android/build.sh"),
    },
    {
      id: "harmonyos",
      kind: Mobile,
      status: Partial,
      route_artifact: Some("scripts/harmonyos/build.sh"),
    },
    {
      id: "windows",
      kind: Desktop,
      status: Supported,
      route_artifact: Some("moui_sun/softbuffer/native_renderer.c"),
    },
    {
      id: "linux",
      kind: Desktop,
      status: Supported,
      route_artifact: Some("moui_sun_renderer/binding_factory.mbt"),
    },
  ]
}

///|
pub fn host_target_descriptor(id : String) -> HostTargetDescriptor? {
  for descriptor in host_target_descriptors() {
    if descriptor.id == id {
      return Some(descriptor)
    }
  }
  None
}

///|
/// Validate descriptor invariants that do not require filesystem access.
pub fn validate_host_target_descriptors(
  descriptors : Array[HostTargetDescriptor],
) -> Array[String] {
  let errors : Array[String] = []
  let expected : Array[String] = [
    "macos", "ios", "android", "harmonyos", "windows", "linux",
  ]
  let seen : Map[String, Unit] = Map([])
  for descriptor in descriptors {
    if seen.contains(descriptor.id) {
      errors.push("duplicate host target: " + descriptor.id)
    }
    seen.set(descriptor.id, ())
    match descriptor.status {
      Supported | Partial =>
        match descriptor.route_artifact {
          Some(path) =>
            if path.is_empty() {
              errors.push(
                descriptor.status.label() +
                " host target " +
                descriptor.id +
                " has an empty route artifact",
              )
            }
          None =>
            errors.push(
              descriptor.status.label() +
              " host target " +
              descriptor.id +
              " has no route artifact",
            )
        }
      Stub | Planned => {
        match descriptor.route_artifact {
          Some(_) =>
            errors.push(
              descriptor.status.label() +
              " host target " +
              descriptor.id +
              " must not name a route artifact",
            )
          None => ()
        }
        if descriptor.kind == Desktop {
          errors.push(
            "desktop host target " +
            descriptor.id +
            " should be supported or explicitly blocked",
          )
        }
      }
    }
  }
  for id in expected {
    if !seen.contains(id) {
      errors.push("missing host target: " + id)
    }
  }
  errors
}
