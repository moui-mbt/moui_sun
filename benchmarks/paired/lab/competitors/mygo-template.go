// TEMPLATE ONLY — not compilable on the observation host (no Go toolchain)
// and not a measurement. It sketches how the nine fixed 512x512 scenes
// from tests/cpu_bench/scenes.mbt would be issued through MyGo's Canvas
// API, so a future toolchain-equipped host can verify the mapping against
// the pinned release (v1.0.0-beta.14, de401c21db371f73ddabc8e84c596c78105f31ac)
// before producing a moui-sun-competitive-bench-report. Do not run this
// file as evidence; do not copy scene IDs without the geometry, colors,
// fonts, and image source below.
package main

// import "github.com/egoist/mygo/canvas" // verify package path at pinned release

// Scene geometry mirrors tests/cpu_bench/scenes.mbt exactly:
//   rect:      clear (0.97, 0.98, 1.0); 8x8 grid of 56x56 rects at (8+64c, 8+64r),
//              translucent blue (0.18, 0.42, 0.86, 0.72) when (r+c)%3==0 else orange.
//   rounded:   clear (0.95, 0.96, 0.98); 6x6 grid of 74x74 rounded rects at (10+82c, 10+82r),
//              radius 10+4*((r+c)%4), alternating red/green fills, stroke ring when (r+c)%4==0.
//   gradient:  clear (0.98, 0.98, 0.98); 2x2 diagonal rounded gradients (244x244, r=42)
//              plus 8 horizontal bars (476x18, r=9) at y=18+60i.
//   shadow:    clear (0.95, 0.95, 0.96); 4 rounded cards (210x210, r=22) with
//              black 0.35 shadow offset (0,8) blur 14; then a blur-8 filtered
//              band of three 110x36 bars at y=280.
//   text:      clear white; eight 32px weight-600 runs at (16, 8+61i), frames 480x50.
//   image:     clear (0.94, 0.95, 0.97); 64x64 checker (32,96,210)/(236,244,255)
//              PNG drawn cover-fit into 120x180 frames at (8+124c, 40+206r), opacity 0.95.
//   clip:      clear (0.96, 0.97, 0.99); 4 clip bands 116x496 at x=8+124b over
//              18 oversized rounded rows (164x22, r=11) at y=12+28i.
//   transform: clear (0.97, 0.97, 0.98); identity-scaled 3x3 grid of 150x150
//              rounded rects, then rotation (0.82, 0.28, -0.28, 0.82, 256, 256)
//              over two 110x110 gradient cards.
//   layer:     clear (0.93, 0.94, 0.96); 3 layers (opacity 0.7, SrcOver/Multiply/
//              Screen) each with a 260x230 gradient card and a 180x90 white inner card.
//
// Timing contract: warmup 1, samples 7 (minimum 5), iterations 1, release
// build, same host metadata as the Sun run; emit statistics with
// medianMs/p95Ms (nearest rank) and raw samplesMs, a framework checksum,
// unsupportedCommands 0, and a passed correctness gate with a named
// reference procedure. See tools/competitive-bench/README.md.
func main() {}
