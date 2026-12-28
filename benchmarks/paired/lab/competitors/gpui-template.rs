//! TEMPLATE ONLY — not compilable on the observation host (no Rust
//! toolchain) and not a measurement. It sketches how the nine fixed
//! 512x512 scenes from tests/cpu_bench/scenes.mbt would be issued through
//! GPUI's paint API at the pinned crates.io release 0.3.0
//! (531fd5df2f7fb9c6f8406f885c5254dfa5755ba9).
//!
//! Workload-class warning: GPUI renders through GPU-backed presentation,
//! while the Sun/Skia gate in this directory is a CPU raster comparison.
//! Any GPUI number must be labelled as a different workload class and
//! never pooled with, or substituted for, the CPU frameMs gate.
//!
//! Scene geometry mirrors tests/cpu_bench/scenes.mbt exactly (same grid
//! origins, sizes, radii, colors, text runs, checker image, clip bands,
//! rotation matrix, and layer blend modes as documented in
//! mygo-template.go). Timing contract: warmup 1, samples 7 (minimum 5),
//! iterations 1, release build, same host metadata as the Sun run; emit
//! statistics with medianMs/p95Ms (nearest rank) and raw samplesMs, a
//! framework checksum, unsupportedCommands 0, and a passed correctness
//! gate with a named reference procedure. See
//! tools/competitive-bench/README.md.
fn main() {}
