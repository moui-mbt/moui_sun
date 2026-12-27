# Paired Sun vs MyGo CPU raster evidence

Interleaved AB/BA measurement on one host at one head:

1. MyGo paired round 1 (`mygo-r1.*`)
2. Sun round 1 (`sun-r1.*`)
3. Sun round 2 (`sun-r2.*`)
4. MyGo paired round 2 (`mygo-r2.*`)

Workload contract: prebuilt display list / draw-command batch only, 512x512,
scale 1.0, warmup 1, 7 samples, 1 iteration. MyGo builds each scene once
with `ui.NewTester` and times only `Tester.Image()` rasterization; Sun times
`SunRasterRenderer.render` over a prebuilt batch. Mount, layout,
paint-command construction, and presentation are excluded on both sides.

`comparison.json` / `comparison.md` pool the raw samples (14 per side per
scene) and recompute medians, p95s, and Sun/MyGo ratios. Validate everything
with:

```sh
cd benchmarks/competitors/mygo
node validate-report.mjs --paired evidence/paired/mygo-r1.json evidence/paired/mygo-r1.md
node validate-report.mjs --paired evidence/paired/mygo-r2.json evidence/paired/mygo-r2.md
node ../../tests/cpu_bench/validate_report.mjs evidence/paired/sun-r1.json evidence/paired/sun-r1.md
node ../../tests/cpu_bench/validate_report.mjs evidence/paired/sun-r2.json evidence/paired/sun-r2.md
node validate-paired-comparison.mjs evidence/paired/comparison.json evidence/paired
node --test validate-paired-comparison.test.mjs
```

`layer` is explicitly unavailable for MyGo and is not timed, pooled, or
ratioed. These ratios are CPU rasterization of matched prebuilt scenes on
one host only; they are not full-pipeline, GPU, mobile, or parity claims.
