use std::collections::BTreeSet;
use std::time::Instant;

use gpui::{
    Background, BorderStyle, Bounds, ContentMask, Corners, DevicePixels, Edges, Hsla, PaddedBool32,
    PaintedPath, PathBuilder, Quad, Rgba, Scene, Shadow, Size, linear_color_stop, linear_gradient,
    point, px, size,
};

fn rgba_from(r: f32, g: f32, b: f32, a: f32) -> Hsla {
    Hsla::from(Rgba { r, g, b, a })
}

fn bounds(x: f32, y: f32, w: f32, h: f32) -> Bounds<gpui::ScaledPixels> {
    Bounds {
        origin: point(x.into(), y.into()),
        size: size(w.into(), h.into()),
    }
}

fn mask_for(b: &Bounds<gpui::ScaledPixels>) -> ContentMask<gpui::ScaledPixels> {
    ContentMask { bounds: *b }
}

fn quad(
    order: u32,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    radius: f32,
    background: Background,
    border_width: f32,
    border_color: Hsla,
) -> Quad {
    let b = bounds(x, y, w, h);
    Quad {
        order,
        border_style: BorderStyle::Solid,
        bounds: b,
        content_mask: mask_for(&b),
        background,
        border_color,
        corner_radii: Corners::all(radius.into()),
        border_widths: if border_width > 0.0 {
            Edges::all(border_width.into())
        } else {
            Edges::default()
        },
    }
}

fn solid(r: f32, g: f32, b: f32, a: f32) -> Background {
    rgba_from(r, g, b, a).into()
}

fn grad(angle: f32, from: Hsla, to: Hsla) -> Background {
    linear_gradient(
        angle,
        linear_color_stop(from, 0.0),
        linear_color_stop(to, 1.0),
    )
}

fn bg_clear(r: f32, g: f32, b: f32) -> Quad {
    quad(
        0,
        0.0,
        0.0,
        512.0,
        512.0,
        0.0,
        solid(r, g, b, 1.0),
        0.0,
        rgba_from(0.0, 0.0, 0.0, 0.0),
    )
}

fn build_scene(id: &str) -> anyhow::Result<Scene> {
    let mut scene = Scene::default();
    match id {
        "rect" => {
            scene.insert_primitive(bg_clear(0.97, 0.98, 1.0));
            for row in 0..8 {
                for col in 0..8 {
                    let x = 8.0 + col as f32 * 64.0;
                    let y = 8.0 + row as f32 * 64.0;
                    let bg = if (row + col) % 3 == 0 {
                        solid(0.18, 0.42, 0.86, 0.72)
                    } else {
                        solid(0.92, 0.52, 0.16, 1.0)
                    };
                    scene.insert_primitive(quad(
                        ((row * 8 + col) as u32) + 1,
                        x,
                        y,
                        56.0,
                        56.0,
                        0.0,
                        bg,
                        0.0,
                        rgba_from(0.0, 0.0, 0.0, 0.0),
                    ));
                }
            }
        }
        "rounded" => {
            scene.insert_primitive(bg_clear(0.95, 0.96, 0.98));
            for row in 0..6 {
                for col in 0..6 {
                    let x = 10.0 + col as f32 * 82.0;
                    let y = 10.0 + row as f32 * 82.0;
                    let radius = 10.0 + ((row + col) % 4) as f32 * 4.0;
                    let bg = if (row + col) % 2 == 0 {
                        solid(0.86, 0.27, 0.24, 0.85)
                    } else {
                        solid(0.15, 0.65, 0.34, 0.9)
                    };
                    scene.insert_primitive(quad(
                        ((row * 6 + col) as u32) + 1,
                        x,
                        y,
                        74.0,
                        74.0,
                        radius,
                        bg,
                        0.0,
                        rgba_from(0.0, 0.0, 0.0, 0.0),
                    ));
                    if (row + col) % 4 == 0 {
                        scene.insert_primitive(quad(
                            ((row * 6 + col) as u32) + 100,
                            x,
                            y,
                            74.0,
                            74.0,
                            radius,
                            solid(0.0, 0.0, 0.0, 0.0),
                            2.0,
                            rgba_from(0.12, 0.18, 0.32, 0.8),
                        ));
                    }
                }
            }
        }
        "gradient" => {
            scene.insert_primitive(bg_clear(0.98, 0.98, 0.98));
            for row in 0..2 {
                for col in 0..2 {
                    let x = 8.0 + col as f32 * 250.0;
                    let y = 8.0 + row as f32 * 250.0;
                    let bg = grad(
                        135.0,
                        rgba_from(0.98, 0.74, 0.18, 1.0),
                        rgba_from(0.61, 0.15, 0.67, 1.0),
                    );
                    scene.insert_primitive(quad(
                        ((row * 2 + col) as u32) + 1,
                        x,
                        y,
                        244.0,
                        244.0,
                        42.0,
                        bg,
                        0.0,
                        rgba_from(0.0, 0.0, 0.0, 0.0),
                    ));
                }
            }
            for index in 0..8 {
                let y = 18.0 + index as f32 * 60.0;
                let bg = grad(
                    90.0,
                    rgba_from(0.16, 0.5, 0.73, 1.0),
                    rgba_from(0.9, 0.35, 0.2, 1.0),
                );
                scene.insert_primitive(quad(
                    (index as u32) + 10,
                    18.0,
                    y,
                    476.0,
                    18.0,
                    9.0,
                    bg,
                    0.0,
                    rgba_from(0.0, 0.0, 0.0, 0.0),
                ));
            }
        }
        "shadow" => {
            scene.insert_primitive(bg_clear(0.95, 0.95, 0.96));
            for index in 0..4 {
                let x = 22.0 + (index % 2) as f32 * 238.0;
                let y = 22.0 + (index / 2) as f32 * 238.0;
                let shape_bounds = bounds(x, y + 8.0, 210.0, 210.0);
                let blur: gpui::ScaledPixels = 14.0.into();
                let dilated = shape_bounds.dilate(42.0.into());
                scene.insert_primitive(Shadow {
                    order: (index as u32) + 1,
                    blur_radius: blur,
                    bounds: dilated,
                    corner_radii: Corners::default(),
                    content_mask: mask_for(&dilated),
                    color: rgba_from(0.0, 0.0, 0.0, 0.35),
                    shape_bounds,
                    shape_corner_radii: Corners::all(22.0.into()),
                    inset: PaddedBool32::from(false),
                    pad: 0,
                });
                scene.insert_primitive(quad(
                    (index as u32) + 10,
                    x,
                    y,
                    210.0,
                    210.0,
                    22.0,
                    solid(1.0, 1.0, 1.0, 1.0),
                    0.0,
                    rgba_from(0.0, 0.0, 0.0, 0.0),
                ));
            }
            // Blur-filter bars are approximated by translucent quads; GPUI has no
            // PushFilter primitive, so this sub-workload is recorded as partial.
            for index in 0..3 {
                let x = 80.0 + index as f32 * 130.0;
                scene.insert_primitive(quad(
                    (index as u32) + 20,
                    x,
                    280.0,
                    110.0,
                    36.0,
                    18.0,
                    solid(0.18, 0.42, 0.86, 0.65),
                    0.0,
                    rgba_from(0.0, 0.0, 0.0, 0.0),
                ));
            }
        }
        "clip" => {
            scene.insert_primitive(bg_clear(0.96, 0.97, 0.99));
            for band in 0..4 {
                let x = 8.0 + band as f32 * 124.0;
                let clip_bounds = bounds(x, 8.0, 116.0, 496.0);
                for index in 0..18 {
                    let y = 12.0 + index as f32 * 28.0;
                    let b = bounds(x - 24.0, y, 164.0, 22.0);
                    scene.insert_primitive(Quad {
                        order: (band * 18 + index) as u32 + 1,
                        border_style: BorderStyle::Solid,
                        bounds: b,
                        content_mask: mask_for(&clip_bounds),
                        background: solid(0.2, 0.48, 0.8, 0.75),
                        border_color: rgba_from(0.0, 0.0, 0.0, 0.0),
                        corner_radii: Corners::all(11.0.into()),
                        border_widths: Edges::default(),
                    });
                }
            }
        }
        "layer" => {
            scene.insert_primitive(bg_clear(0.93, 0.94, 0.96));
            for index in 0..3 {
                let x = 40.0 + index as f32 * 120.0;
                let y = 60.0 + index as f32 * 70.0;
                let bg = grad(
                    131.5,
                    rgba_from(0.2, 0.65, 0.85, 1.0),
                    rgba_from(0.85, 0.25, 0.35, 1.0),
                );
                // GPUI Scene has no opacity/blend layer primitive; the layer
                // sub-workload is expressed as translucent quads only.
                scene.insert_primitive(quad(
                    (index as u32) + 1,
                    x,
                    y,
                    260.0,
                    230.0,
                    32.0,
                    bg.opacity(0.7),
                    0.0,
                    rgba_from(0.0, 0.0, 0.0, 0.0),
                ));
                scene.insert_primitive(quad(
                    (index as u32) + 10,
                    x + 30.0,
                    y + 40.0,
                    180.0,
                    90.0,
                    20.0,
                    solid(1.0, 1.0, 1.0, 0.55),
                    0.0,
                    rgba_from(0.0, 0.0, 0.0, 0.0),
                ));
            }
        }
        "transform" => {
            // No GPUI primitive carries an affine transform on a Quad; sprites
            // do, but they need atlas tiles. Emit the identity grid only and
            // let the validator mark the scene unsupported for pairing.
            scene.insert_primitive(bg_clear(0.97, 0.97, 0.98));
            for row in 0..3 {
                for col in 0..3 {
                    let x = 10.0 + col as f32 * 166.0;
                    let y = 10.0 + row as f32 * 166.0;
                    scene.insert_primitive(quad(
                        ((row * 3 + col) as u32) + 1,
                        x,
                        y,
                        150.0,
                        150.0,
                        26.0,
                        solid(0.24, 0.58, 0.36, 0.8),
                        0.0,
                        rgba_from(0.0, 0.0, 0.0, 0.0),
                    ));
                }
            }
        }
        "path" => {
            scene.insert_primitive(bg_clear(0.96, 0.97, 0.99));
            for index in 0..4 {
                let x = 32.0 + index as f32 * 124.0;
                let mut builder = PathBuilder::fill();
                builder.move_to(point(px(x), px(120.0)));
                builder.line_to(point(px(x + 56.0), px(120.0)));
                builder.line_to(point(px(x + 28.0), px(320.0)));
                builder.close();
                let path = builder.build()?;
                let mask = ContentMask {
                    bounds: Bounds {
                        origin: point(px(x), px(100.0)),
                        size: size(px(80.0), px(240.0)),
                    },
                };
                scene.insert_primitive(PaintedPath::new(
                    path,
                    1.0,
                    mask,
                    solid(0.2, 0.48, 0.8, 0.9),
                ));
            }
        }
        other => anyhow::bail!("unknown scene {other}"),
    }
    scene.finish();
    Ok(scene)
}

fn device_size() -> Size<DevicePixels> {
    Size {
        width: DevicePixels(512),
        height: DevicePixels(512),
    }
}

fn hex_digest(bytes: &[u8]) -> String {
    hex_encode(&sha256(bytes))
}

fn sha256(data: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];
    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut msg = data.to_vec();
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh) =
            (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]);
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    let mut out = [0u8; 32];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn main() -> anyhow::Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info"))
        .format_timestamp(None)
        .init();

    let mut args = std::env::args().skip(1);
    let warmup: usize = args.next().and_then(|v| v.parse().ok()).unwrap_or(1);
    let samples: usize = args.next().and_then(|v| v.parse().ok()).unwrap_or(7);
    let scenes_arg: Option<String> = args.next();
    let scene_names: Vec<String> = match scenes_arg.as_deref() {
        Some("all") | None => vec![
            "rect".into(),
            "rounded".into(),
            "gradient".into(),
            "shadow".into(),
            "clip".into(),
            "layer".into(),
            "transform".into(),
            "path".into(),
        ],
        Some(list) => list
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect(),
    };

    println!("GPUI_SCENE_TIMING_START warmup={warmup} samples={samples} size=512x512 scale=1");
    println!(
        "GPUI_DEVICE_ID={}",
        std::env::var("GPUI_DEVICE_ID").unwrap_or_else(|_| "<unset>".to_string())
    );

    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
        backends: wgpu::Backends::VULKAN | wgpu::Backends::GL,
        flags: wgpu::InstanceFlags::default(),
        backend_options: wgpu::BackendOptions::default(),
        memory_budget_thresholds: wgpu::MemoryBudgetThresholds::default(),
        display: None,
    });
    let adapters = gpui::block_on(instance.enumerate_adapters(wgpu::Backends::all()));
    println!("WGPU_ADAPTER_COUNT={}", adapters.len());
    for adapter in adapters {
        let info = adapter.get_info();
        println!(
            "WGPU_ADAPTER name={:?} vendor={} device={} device_type={:?} driver={:?} driver_info={:?} backend={:?} timestamp_query={} pipeline_statistics_query={}",
            info.name,
            info.vendor,
            info.device,
            info.device_type,
            info.driver,
            info.driver_info,
            info.backend,
            adapter.features().contains(wgpu::Features::TIMESTAMP_QUERY),
            adapter
                .features()
                .contains(wgpu::Features::PIPELINE_STATISTICS_QUERY),
        );
    }

    let mut renderer = gpui_platform::current_headless_renderer()?
        .ok_or_else(|| anyhow::anyhow!("this platform has no headless renderer"))?;

    let mut scene_results: Vec<String> = Vec::new();

    for name in &scene_names {
        let scene = build_scene(name)?;

        // Correctness capture #1 and #2: byte-identical, non-blank.
        let cap1_start = Instant::now();
        let img1 = renderer.render_scene_to_image(&scene, device_size())?;
        let cap1_ms = cap1_start.elapsed().as_secs_f64() * 1000.0;
        let bytes1 = img1.as_bytes().to_vec();
        let cap2_start = Instant::now();
        let img2 = renderer.render_scene_to_image(&scene, device_size())?;
        let cap2_ms = cap2_start.elapsed().as_secs_f64() * 1000.0;
        let bytes2 = img2.as_bytes().to_vec();
        let identical = bytes1 == bytes2;
        let distinct: usize = img1.pixels().iter().copied().collect::<BTreeSet<_>>().len();
        let non_blank = distinct > 1;
        let non_bg = img1
            .pixels()
            .iter()
            .filter(|&&p| p != [247, 249, 255, 255] && p != [0, 0, 0, 255])
            .count();
        let sha1 = hex_digest(&bytes1);
        let sha2 = hex_digest(&bytes2);
        println!(
            "SCENE_CAPTURE scene={name} size={}x{} identical={identical} distinct={distinct} non_blank={non_blank} non_bg_pixels={non_bg} sha256={sha1} sha256_repeat={sha2} capture_ms_first={cap1_ms:.3} capture_ms_repeat={cap2_ms:.3}",
            img1.size().width.0,
            img1.size().height.0
        );
        if !identical || !non_blank {
            println!("SCENE_CAPTURE_FAIL scene={name} identical={identical} non_blank={non_blank}");
            anyhow::bail!("capture correctness gate failed for scene {name}");
        }

        // Warmup frames (untimed, discarded), then samples of render_scene.
        for _ in 0..warmup {
            renderer.render_scene(&scene, device_size())?;
        }
        let _ = renderer.take_gpu_stats()?;

        let mut frame_ms: Vec<f64> = Vec::new();
        let mut cpu_ms: Vec<f64> = Vec::new();
        let mut vertex_inv: Vec<u64> = Vec::new();
        let mut fragment_inv: Vec<u64> = Vec::new();
        for _ in 0..samples {
            let t0 = Instant::now();
            renderer.render_scene(&scene, device_size())?;
            let cpu = t0.elapsed().as_secs_f64() * 1000.0;
            let stats = renderer.take_gpu_stats()?;
            let ft = stats
                .frame_times
                .first()
                .map(|d| d.as_secs_f64() * 1000.0)
                .unwrap_or(f64::NAN);
            cpu_ms.push(cpu);
            frame_ms.push(ft);
            vertex_inv.push(
                stats
                    .vertex_shader_invocations
                    .first()
                    .copied()
                    .unwrap_or(0),
            );
            fragment_inv.push(
                stats
                    .fragment_shader_invocations
                    .first()
                    .copied()
                    .unwrap_or(0),
            );
        }
        let fmt = |v: &Vec<f64>| -> String {
            v.iter()
                .map(|x| format!("{x:.3}"))
                .collect::<Vec<_>>()
                .join(",")
        };
        let fmt_u = |v: &Vec<u64>| -> String {
            v.iter()
                .map(|x| x.to_string())
                .collect::<Vec<_>>()
                .join(",")
        };
        let mut sorted = frame_ms.clone();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let median = if sorted.is_empty() {
            f64::NAN
        } else {
            sorted[sorted.len() / 2]
        };
        let p95_idx = ((sorted.len() as f64 * 0.95).ceil() as usize)
            .saturating_sub(1)
            .min(sorted.len().saturating_sub(1));
        let p95 = if sorted.is_empty() {
            f64::NAN
        } else {
            sorted[p95_idx]
        };
        println!(
            "SCENE_TIMING scene={name} frame_ms=[{}] frame_ms_median={median:.3} frame_ms_p95={p95:.3} cpu_submit_ms=[{}] vertex=[{}] fragment=[{}] capture_ms_first={cap1_ms:.3} capture_ms_repeat={cap2_ms:.3}",
            fmt(&frame_ms),
            fmt(&cpu_ms),
            fmt_u(&vertex_inv),
            fmt_u(&fragment_inv)
        );
        scene_results.push(format!("{name}:{median:.3}"));
    }

    println!("GPUI_SCENE_TIMING_DONE scenes={}", scene_results.join(","));
    Ok(())
}
