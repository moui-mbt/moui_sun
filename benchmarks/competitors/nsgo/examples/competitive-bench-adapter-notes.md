# Feeding NSGo results into `tools/competitive-bench` (not enabled by default)

The harness report uses the competitor-adapter JSON shape but is
deliberately not directly pairable:

1. `shadow-cards-only` is not one of the nine schema scene ids, and the
   full `shadow` scene is unsupported (no public blur-filter equivalent).
2. `workloadClass` is `headless-cairo-drawing`; Sun's `tests/cpu_bench`
   times its own CPU raster stack. Pairing would pool different renderers
   and different work.
3. The harness reports debug builds; the paired protocol defaults to
   release. Build with `-ldflags` / a release profile before any pairing
   attempt and record the change.

Do not rename `shadow-cards-only` to `shadow` to force a pairing. A valid
paired NSGo comparison needs a display-backed GTK4/GSK frame path (or a
separately justified Cairo-only protocol agreed for both sides) plus a
release build on the same host. Until then, keep NSGo performance
`unknown` in the competitive matrix and use this harness only as bounded
headless-Cairo evidence.
