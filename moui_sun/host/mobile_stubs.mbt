///|
/// Mobile host names that have an adapter stub but no shipping presentation
/// route yet.
#derive(Eq, Debug)
pub(all) enum MobileHostTarget {
  Ios
  Android
  HarmonyOs
}

///|
pub fn MobileHostTarget::id(self : MobileHostTarget) -> String {
  match self {
    Ios => "ios"
    Android => "android"
    HarmonyOs => "harmonyos"
  }
}

///|
/// A compile-time adapter stub. Constructors never return a usable surface
/// until a real mobile build and present route exist.
#derive(Eq, Debug)
pub struct StubHostSurface {
  target : MobileHostTarget
  metrics : HostSurfaceMetrics
}

///|
fn unsupported_mobile_host(
  target : MobileHostTarget,
  metrics : HostSurfaceMetrics,
) -> Result[StubHostSurface, HostError] {
  let stub : StubHostSurface = { target, metrics, }
  ignore(stub)
  Err(UnsupportedHost(target.id()))
}

///|
pub fn ios_host_surface(
  metrics : HostSurfaceMetrics,
) -> Result[StubHostSurface, HostError] {
  unsupported_mobile_host(Ios, metrics)
}

///|
pub fn android_host_surface(
  metrics : HostSurfaceMetrics,
) -> Result[StubHostSurface, HostError] {
  unsupported_mobile_host(Android, metrics)
}

///|
pub fn harmonyos_host_surface(
  metrics : HostSurfaceMetrics,
) -> Result[StubHostSurface, HostError] {
  unsupported_mobile_host(HarmonyOs, metrics)
}

///|
pub impl HostSurface for StubHostSurface with fn host_metrics(self) {
  self.metrics
}

///|
pub impl HostSurface for StubHostSurface with fn host_pixel_size(self) {
  self.metrics.pixel_size()
}

///|
pub impl HostSurface for StubHostSurface with fn host_resize(self, metrics) {
  ignore(metrics)
  Err(UnsupportedHost(self.target.id()))
}

///|
pub impl HostSurface for StubHostSurface with fn host_present_rgba(self, _frame) {
  Err(UnsupportedHost(self.target.id()))
}
