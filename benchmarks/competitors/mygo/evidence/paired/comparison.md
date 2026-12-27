# Paired Sun vs MyGo CPU raster comparison

- Sun head / MyGo harness head: `6a6aba724347f59582633084af437cbb4c86766b` / `6a6aba724347f59582633084af437cbb4c86766b`
- Host: Ubuntu 24.04.3 LTS, x86_64, kernel `6.8.0-147-generic`, `Intel(R) Xeon(R) Gold 5218 CPU @ 2.30GHz`, `Asia/Shanghai`
- MyGo: `v1.0.0-beta.14` at `de401c21db371f73ddabc8e84c596c78105f31ac`, Go `go1.27.5`, `MYGO_GPU=0`
- Protocol: 512x512, scale 1.0, warmup 1, 7 samples, 1 iteration, AB/BA interleaved (MyGo r1, Sun r1, Sun r2, MyGo r2).
- Workload class: prebuilt display list / draw-command batch only. Mount, layout, paint-command construction, and presentation are excluded on both sides. Full-pipeline `ui.Render` timings are not compared here.

## Per-scene pooled raw samples (14 per scene)

| scene | Sun median ms | Sun p95 ms | MyGo median ms | MyGo p95 ms | median ratio (Sun/MyGo) | p95 ratio (Sun/MyGo) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| rect | 5.234217 | 5.741378 | 1.884288 | 2.888814 | 2.78x | 1.99x |
| rounded | 28.971884 | 51.173863 | 2.435221 | 4.027867 | 11.90x | 12.70x |
| gradient | 52.112565 | 60.796524 | 8.943834 | 11.849649 | 5.83x | 5.13x |
| shadow | 56.447847 | 104.358470 | 10.123451 | 16.463017 | 5.58x | 6.34x |
| text | 8.243868 | 8.824301 | 2.401332 | 3.226762 | 3.43x | 2.73x |
| image | 18.057787 | 18.701131 | 10.186830 | 16.563289 | 1.77x | 1.13x |
| clip | 33.884099 | 59.257436 | 2.115827 | 2.923846 | 16.01x | 20.27x |
| transform | 34.481912 | 42.692411 | 8.616109 | 12.850847 | 4.00x | 3.32x |

## Round medians (ms)

| scene | Sun r1 | Sun r2 | MyGo r1 | MyGo r2 |
| --- | ---: | ---: | ---: | ---: |
| rect | 5.214822 | 5.566537 | 1.752209 | 2.027119 |
| rounded | 27.739730 | 30.830458 | 2.529637 | 2.229138 |
| gradient | 52.969520 | 50.262377 | 9.008048 | 7.722199 |
| shadow | 70.758429 | 55.733305 | 10.063893 | 11.686847 |
| text | 8.171026 | 8.349921 | 1.906480 | 2.528746 |
| image | 18.362736 | 18.049757 | 10.263725 | 10.024590 |
| clip | 33.246229 | 42.080305 | 2.163176 | 2.013715 |
| transform | 37.945235 | 33.689552 | 8.564820 | 9.706435 |

## Correctness gates

- Sun: checksums stable across rounds = `True`; unsupported commands all zero = `True`.
- MyGo: gate status `passed`; checksums stable across rounds = `True`; every scene gate passed and every timed raster checked = `True` / `True`.
- `layer` is explicitly unavailable for MyGo (no public full-surface layer/compositing API); it is not timed, pooled, or ratioed.

## Reading this honestly

- MyGo rasterization is faster than Sun on every overlapping scene on this host, from 1.77x (image) to 16.01x (clip) by pooled median; p95 ratios range from 1.13x (image) to 20.27x (clip).
- The closest scene is `image`: p95 is nearly tied (1.13x), so image scaling is not a decisive advantage here.
- These ratios cover CPU rasterization of matched prebuilt scenes only. They exclude mount, layout, paint construction, and presentation on both sides and do not generalize to full UI workloads, GPU, or mobile.
- Geometry, clears, fills, gradients, clips, transforms, text, image destination rects, and the Cover source window are matched; the rasterizers themselves differ, so frame checksums are gated per implementation, not compared across implementations.

