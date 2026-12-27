# NSGo headless Cairo drawing report

Workload class: `headless-cairo-drawing`. NSGo `v0.7.1-nightly.20261227` at `06aaa171e966189e5dfdf5729cbfae9d06911d65`, built with Go `nsgotest.Render only (prebuilt Drawing; layer Source() recorded once) -> internal/platform/linux.RenderDrawing (Cairo image surface, Pango text)` on `linux/amd64`.

Method: 512x512 at scale 1, 1 warmup, 7 samples, 1 iteration per sample. Timings include Drawing construction plus `nsgotest.Render`.

| scene | checksum | repeat | median ms | p95 ms | nonzero | opaque | distinct | png bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| rect | `fnv1a32:34aa00c5` | `fnv1a32:34aa00c5` | 2.034 | 2.215 | 262144 | 262144 | 3 | 5130 |
| rounded | `fnv1a32:6c8e6913` | `fnv1a32:6c8e6913` | 3.142 | 4.011 | 262144 | 262144 | 225 | 23237 |
| gradient | `fnv1a32:b6ed2117` | `fnv1a32:b6ed2117` | 6.255 | 6.954 | 262144 | 262144 | 1168 | 37201 |
| shadow-cards-only | `fnv1a32:9740df4d` | `fnv1a32:9740df4d` | 12.609 | 13.780 | 262144 | 262144 | 135 | 11768 |
| text | `fnv1a32:de143d75` | `fnv1a32:de143d75` | 3.944 | 4.741 | 262144 | 262144 | 4320 | 56132 |
| image | `fnv1a32:84d06e3d` | `fnv1a32:84d06e3d` | 2.513 | 2.885 | 262144 | 262144 | 26 | 7601 |
| clip | `fnv1a32:42042f85` | `fnv1a32:42042f85` | 2.039 | 2.480 | 262144 | 262144 | 2 | 5295 |
| transform | `fnv1a32:e258891e` | `fnv1a32:e258891e` | 2.696 | 3.297 | 262144 | 262144 | 852 | 17050 |
| layer | `fnv1a32:4cc1d215` | `fnv1a32:4cc1d215` | 14.420 | 22.703 | 262144 | 262144 | 1734 | 46000 |

Unsupported:

- `shadow`: Sun live full-surface blur filter has no public NSGo Drawing equivalent (cards-only port recorded as shadow-cards-only; full shadow scene unsupported)
- `native-gtk4-frame`: no displayless GTK4/GSK native frame path; Scope.Capture returns CodeUnavailable (native display scenes unsupported without a display-backed run)
- `gtk4-app-capture`: app.CaptureSurface is a test hook returning arbitrary bytes, not a renderer (rejected as evidence)

This is headless Cairo drawing evidence only, not a GTK4/GSK native frame or app measurement. No superiority claim is made.
