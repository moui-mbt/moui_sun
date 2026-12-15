# Sun damage probe

Manual release probe for `SunRasterRenderer::render_frame` damage handling.

```sh
moon run tests/sun_damage_probe --release --target native
```

Environment: Linux x86-64, MoonBit native release, 800x600 logical surface at
2x (`1600x1200` device pixels), 24 `FillRect` tiles, 10 measured frames per
batch and 3 repeats per damage kind.

## Baseline at `580cd26` (damage ignored)

| damage | avg | p95 |
| --- | ---: | ---: |
| full | 383.26 ms | 404.26 ms |
| rects | 392.41 ms | 407.50 ms |
| empty | 380.86 ms | 408.51 ms |

`present_count=108` (every full, rects, and empty frame presented).

## After the `fill_rect` fast path only

| damage | avg | p95 |
| --- | ---: | ---: |
| full | 3.940 ms | 4.090 ms |
| rects | 3.875 ms | 4.059 ms |
| empty | 3.861 ms | 4.091 ms |

`present_count=108` because damage was still ignored.

## After damage consumption and partial present

| damage | avg | p95 |
| --- | ---: | ---: |
| full | 4.001 ms | 4.575 ms |
| rects | 0.147 ms | 0.154 ms |
| empty | 0.000108 ms | 0.000232 ms |

`present_count=72`: 36 full-frame presents plus 36 damaged-rect presents; empty
frames neither render nor present. A second run measured full `4.029 ms`,
rects `0.160 ms`, empty `0.000147 ms`, also with `present_count=72`.
