///|
/// GPU-backed Metal tests still compile on Linux and Windows because the package
/// ships portable C stubs there. MoonBit's `#skip` is compile-time, so it cannot
/// distinguish those hosts from a macOS host with an available device; tests that
/// need real pixels call this helper and return when the runtime probe finds none.
fn metal_test_skip_without_device() -> Bool {
  if metal_device_available() {
    false
  } else {
    println("MoUI metal test skipped: no Metal device")
    true
  }
}
