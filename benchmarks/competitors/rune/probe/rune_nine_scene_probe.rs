//! Bounded Rune nine-scene headless CPU measurement adapter.
//!
//! Paints Sun's `tests/cpu_bench/scenes.mbt` workloads through Rune's public
//! `rune-cpu-boot` CPU painter (`CpuPainter`/`Scene`/`Target` over
//! `rune-paint` instances) at 512x512, scale 1.0, release profile.
//!
//! Scenes with a genuinely equivalent public-API representation are measured:
//! rect, rounded, gradient, clip, layer, and the four-shadow part of shadow.
//! Text, transform, and the blur-filter strip of shadow have no public
//! equivalent and are reported unsupported (see the crate-level README in
//! benchmarks/competitors/rune/ for the source evidence).
//!
//! Output is premultiplied BGRA8. The `check` mode converts it to straight
//! sRGB RGBA8 PNGs with the same decode path the headless capture uses
//! (`decode_readback_to_srgb_rgba8` + unpremultiply), reusing Rune's own
//! PNG encoder. The `bench` mode times `CpuPainter::paint` only.

use std::env;
use std::fs;
use std::path::PathBuf;
use std::time::Instant;

use rune_core::Color;
use rune_core::render_used::mark_image;
use rune_cpu_boot::{CpuPainter, Scene, Target, paint};
use rune_image::encode_png_rgba8;
use rune_image::pixels::{ImageAtlas, Pixels};
use rune_paint::{
    Blend, BlendMode, ClipCurve, Instance, KIND_IMAGE, KIND_RADIAL, KIND_RECT, KIND_SHADOW,
    LayerSpec, NO_CLIP, SpatialNode,
};
use rune_text::Atlas;

const W: u32 = 512;
const H: u32 = 512;
fn premul(r: f32, g: f32, b: f32, a: f32) -> [f32; 4] {
    Color { r, g, b, a }.premul_srgb(1.0)
}

fn rect_inst(x: f32, y: f32, w: f32, h: f32, fill: [f32; 4], clip: [f32; 4]) -> Instance {
    Instance {
        rect: [x, y, w, h],
        radii: [0.0; 4],
        fill,
        border: [0.0; 4],
        params: [0.0, KIND_RECT, 0.0, 1.0],
        uv: [0.0; 4],
        clip,
        fade: [0; 4],
    }
}

fn rounded_inst(
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    radius: f32,
    fill: [f32; 4],
    border: [f32; 4],
    border_width: f32,
    clip: [f32; 4],
) -> Instance {
    Instance {
        rect: [x, y, w, h],
        radii: [radius; 4],
        fill,
        border,
        params: [border_width, KIND_RECT, 0.0, 1.0],
        uv: [0.0; 4],
        clip,
        fade: [0; 4],
    }
}

/// Angled-linear gradient over a rounded rect: one `KIND_RADIAL` stop segment.
/// `uv.xy` is the gradient vector per device pixel (t = 0.5 + dot(q, uv));
/// stops at t0=0 (fill) and t1=1 (border). uv.z == 0 selects the linear form.
fn radial_linear_inst(
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    radius: f32,
    start: [f32; 4],
    end: [f32; 4],
    sx: f32,
    sy: f32,
    ex: f32,
    ey: f32,
) -> Instance {
    let cx = x + w * 0.5;
    let cy = y + h * 0.5;
    let gx = ex - sx;
    let gy = ey - sy;
    let len2 = gx * gx + gy * gy;
    // t(p) = 0.5 + dot(p - centre, uv). With uv = g / |g|^2, dot(g, uv) = 1,
    // so t(start) = 0 and t(end) = 1 exactly (start/end are rect corners
    // symmetric about the centre). Stops stay in [0, 1], below the
    // RADIAL_OPEN_THRESHOLD (1.5), so the segment is closed.
    let uvx = if len2 > 0.0 { gx / len2 } else { 0.0 };
    let uvy = if len2 > 0.0 { gy / len2 } else { 0.0 };
    let t_start = 0.5 + uvx * (sx - cx) + uvy * (sy - cy);
    let t_end = 0.5 + uvx * (ex - cx) + uvy * (ey - cy);
    Instance {
        rect: [x, y, w, h],
        radii: [radius; 4],
        fill: start,
        border: end,
        params: [t_start, KIND_RADIAL, 0.0, t_end],
        uv: [uvx, uvy, 0.0, 0.0],
        clip: NO_CLIP,
        fade: [0; 4],
    }
}

fn shadow_inst(
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    radius: f32,
    offset_y: f32,
    sigma: f32,
    color: [f32; 4],
) -> Instance {
    Instance {
        rect: [x, y + offset_y, w, h],
        radii: [radius; 4],
        fill: color,
        border: [0.0; 4],
        params: [0.0, KIND_SHADOW, sigma, 1.0],
        uv: [0.0; 4],
        clip: NO_CLIP,
        fade: [0; 4],
    }
}

struct BuiltScene {
    id: &'static str,
    instances: Vec<Instance>,
    clear: [f32; 4],
    spatial_nodes: Vec<SpatialNode>,
}

fn scene_rect() -> BuiltScene {
    let mut instances = Vec::new();
    for row in 0..8u32 {
        for col in 0..8u32 {
            let x = 8.0 + col as f32 * 64.0;
            let y = 8.0 + row as f32 * 64.0;
            let fill = if (row + col) % 3 == 0 {
                premul(0.18, 0.42, 0.86, 0.72)
            } else {
                premul(0.92, 0.52, 0.16, 1.0)
            };
            instances.push(rect_inst(x, y, 56.0, 56.0, fill, NO_CLIP));
        }
    }
    BuiltScene {
        id: "rect",
        instances,
        clear: premul(0.97, 0.98, 1.0, 1.0),
        spatial_nodes: vec![SpatialNode::IDENTITY],
    }
}

fn scene_rounded() -> BuiltScene {
    let mut instances = Vec::new();
    for row in 0..6u32 {
        for col in 0..6u32 {
            let x = 10.0 + col as f32 * 82.0;
            let y = 10.0 + row as f32 * 82.0;
            let radius = 10.0 + ((row + col) % 4) as f32 * 4.0;
            if (row + col) % 2 == 0 {
                instances.push(rounded_inst(
                    x,
                    y,
                    74.0,
                    74.0,
                    radius,
                    premul(0.86, 0.27, 0.24, 0.85),
                    [0.0; 4],
                    0.0,
                    NO_CLIP,
                ));
            } else {
                instances.push(rounded_inst(
                    x,
                    y,
                    74.0,
                    74.0,
                    radius,
                    premul(0.15, 0.65, 0.34, 0.9),
                    [0.0; 4],
                    0.0,
                    NO_CLIP,
                ));
            }
            if (row + col) % 4 == 0 {
                instances.push(rounded_inst(
                    x,
                    y,
                    74.0,
                    74.0,
                    radius,
                    [0.0; 4],
                    premul(0.12, 0.18, 0.32, 0.8),
                    2.0,
                    NO_CLIP,
                ));
            }
        }
    }
    BuiltScene {
        id: "rounded",
        instances,
        clear: premul(0.95, 0.96, 0.98, 1.0),
        spatial_nodes: vec![SpatialNode::IDENTITY],
    }
}

fn scene_gradient() -> BuiltScene {
    let mut instances = Vec::new();
    for row in 0..2u32 {
        for col in 0..2u32 {
            let x = 8.0 + col as f32 * 250.0;
            let y = 8.0 + row as f32 * 250.0;
            instances.push(radial_linear_inst(
                x,
                y,
                244.0,
                244.0,
                42.0,
                premul(0.98, 0.74, 0.18, 1.0),
                premul(0.61, 0.15, 0.67, 1.0),
                x,
                y,
                x + 244.0,
                y + 244.0,
            ));
        }
    }
    for index in 0..8u32 {
        let y = 18.0 + index as f32 * 60.0;
        instances.push(radial_linear_inst(
            18.0,
            y,
            476.0,
            18.0,
            9.0,
            premul(0.16, 0.5, 0.73, 1.0),
            premul(0.9, 0.35, 0.2, 1.0),
            18.0,
            y,
            494.0,
            y,
        ));
    }
    BuiltScene {
        id: "gradient",
        instances,
        clear: premul(0.98, 0.98, 0.98, 1.0),
        spatial_nodes: vec![SpatialNode::IDENTITY],
    }
}

/// Four rounded drop shadows only. The Sun scene's final PushFilter(Blur(8))
/// strip has no public CPU equivalent (needs_gpu: BackdropBlur inside a layer
/// / isolated blur layer) and is recorded as unsupported, not substituted.
fn scene_shadow() -> BuiltScene {
    let mut instances = Vec::new();
    for index in 0..4u32 {
        let x = 22.0 + (index % 2) as f32 * 238.0;
        let y = 22.0 + (index / 2) as f32 * 238.0;
        instances.push(shadow_inst(
            x,
            y,
            210.0,
            210.0,
            22.0,
            8.0,
            14.0 / 2.0,
            premul(0.0, 0.0, 0.0, 0.35),
        ));
        instances.push(rounded_inst(
            x,
            y,
            210.0,
            210.0,
            22.0,
            premul(1.0, 1.0, 1.0, 1.0),
            [0.0; 4],
            0.0,
            NO_CLIP,
        ));
    }
    BuiltScene {
        id: "shadow",
        instances,
        clear: premul(0.95, 0.95, 0.96, 1.0),
        spatial_nodes: vec![SpatialNode::IDENTITY],
    }
}

fn scene_clip() -> BuiltScene {
    let mut instances = Vec::new();
    for band in 0..4u32 {
        let x = 8.0 + band as f32 * 124.0;
        let clip = [x, 8.0, x + 116.0, 8.0 + 496.0];
        for index in 0..18u32 {
            let y = 12.0 + index as f32 * 28.0;
            instances.push(rounded_inst(
                x - 24.0,
                y,
                164.0,
                22.0,
                11.0,
                premul(0.2, 0.48, 0.8, 0.75),
                [0.0; 4],
                0.0,
                clip,
            ));
        }
    }
    BuiltScene {
        id: "clip",
        instances,
        clear: premul(0.96, 0.97, 0.99, 1.0),
        spatial_nodes: vec![SpatialNode::IDENTITY],
    }
}

fn scene_layer() -> BuiltScene {
    let mut instances = Vec::new();
    let modes = [BlendMode::Normal, BlendMode::Multiply, BlendMode::Screen];
    for index in 0..3u32 {
        let x = 40.0 + index as f32 * 120.0;
        let y = 60.0 + index as f32 * 70.0;
        let begin = Instance::begin_layer(
            [0.0, 0.0, 512.0, 512.0],
            NO_CLIP,
            LayerSpec {
                opacity: 0.7,
                blend: Blend::SourceOver,
                blur: 0.0,
                clip_radius: 0.0,
                clip_curve: ClipCurve::Circular,
            },
        )
        .with_blend_mode(modes[index as usize])
        .with_isolated(true);
        instances.push(begin);
        instances.push(radial_linear_inst(
            x,
            y,
            260.0,
            230.0,
            32.0,
            premul(0.2, 0.65, 0.85, 1.0),
            premul(0.85, 0.25, 0.35, 1.0),
            x,
            y,
            x + 260.0,
            290.0 + index as f32 * 70.0,
        ));
        instances.push(rounded_inst(
            x + 30.0,
            y + 40.0,
            180.0,
            90.0,
            20.0,
            premul(1.0, 1.0, 1.0, 0.55),
            [0.0; 4],
            0.0,
            NO_CLIP,
        ));
        instances.push(Instance::end_layer());
    }
    BuiltScene {
        id: "layer",
        instances,
        clear: premul(0.93, 0.94, 0.96, 1.0),
        spatial_nodes: vec![SpatialNode::IDENTITY],
    }
}

/// 64x64 checkerboard source, 8px cells: (32,96,210) on (x/8 + y/8) even,
/// (236,244,255) otherwise. Straight-alpha sRGB RGBA8, matching Sun's
/// `cpu_bench_image_source` pixel values.
fn checker_source() -> Pixels {
    let mut rgba = Vec::with_capacity(64 * 64 * 4);
    for y in 0..64u32 {
        for x in 0..64u32 {
            if (x / 8 + y / 8) % 2 == 0 {
                rgba.extend_from_slice(&[32, 96, 210, 255]);
            } else {
                rgba.extend_from_slice(&[236, 244, 255, 255]);
            }
        }
    }
    Pixels::from_rgba(64, 64, rgba)
}

fn scene_image(placed: &rune_image::pixels::Placed) -> BuiltScene {
    let mut instances = Vec::new();
    for row in 0..2u32 {
        for col in 0..4u32 {
            let x = 8.0 + col as f32 * 124.0;
            let y = 40.0 + row as f32 * 206.0;
            // Cover crop: frame aspect 120:180 = 2:3; source 64x64.
            // Visible fraction = 2/3 of source width, centred. Sun rounds
            // the crop to integer texels (crop_width = round(64 * 2/3) =
            // 43, left = round((64 - 43) / 2) = 11, window [11, 54)) and
            // the probe uses that same integer window. Rune's `uv` is
            // the source window origin/size in atlas texels, and
            // `shade::image` samples the whole `uv.zw` window across the
            // instance rect (bilinear, clamp-to-edge).
            let crop_left = 11u32;
            let crop_width = 43u32;
            instances.push(Instance {
                rect: [x, y, 120.0, 180.0],
                radii: [0.0; 4],
                fill: [0.0, 0.0, 0.0, 0.95],
                border: [0.0; 4],
                params: [placed.page as f32, KIND_IMAGE, 0.0, 1.0],
                uv: [
                    (placed.rect[0] + crop_left) as f32,
                    placed.rect[1] as f32,
                    crop_width as f32,
                    64.0,
                ],
                clip: NO_CLIP,
                fade: [0; 4],
            });
        }
    }
    BuiltScene {
        id: "image",
        instances,
        clear: premul(0.94, 0.95, 0.97, 1.0),
        spatial_nodes: vec![SpatialNode::IDENTITY],
    }
}

struct ImageSetup {
    atlas: ImageAtlas,
    placed: rune_image::pixels::Placed,
}

fn image_setup() -> ImageSetup {
    mark_image();
    let mut atlas = ImageAtlas::default();
    let source = checker_source();
    let placed = atlas
        .place(&source, [64.0, 64.0])
        .expect("checkerboard must place in the image atlas");
    ImageSetup { atlas, placed }
}

fn paint_fresh(
    built: &BuiltScene,
    images: &ImageAtlas,
    painter: &mut CpuPainter,
    threads: usize,
) -> Result<Vec<u8>, rune_cpu_boot::NeedsGpu> {
    let text_atlas = Atlas::new();
    let scene = Scene::new(&built.instances, &text_atlas, images, (W, H), built.clear)
        .srgb_blend(true)
        .spatial_nodes(&built.spatial_nodes);
    let mut buf = vec![0u8; (W * H * 4) as usize];
    let report = painter.paint(&scene, &mut Target::new(&mut buf, W, H))?;
    let _ = report;
    let _ = threads;
    Ok(buf)
}

/// One-shot `paint` (not the retained `CpuPainter`) for cross-checking that
/// the retained painter and the stateless entry point agree byte-for-byte.
fn paint_stateless(
    built: &BuiltScene,
    images: &ImageAtlas,
    threads: usize,
) -> Result<Vec<u8>, rune_cpu_boot::NeedsGpu> {
    let text_atlas = Atlas::new();
    let scene = Scene::new(&built.instances, &text_atlas, images, (W, H), built.clear)
        .srgb_blend(true)
        .spatial_nodes(&built.spatial_nodes);
    let mut buf = vec![0u8; (W * H * 4) as usize];
    paint(&scene, &mut Target::new(&mut buf, W, H), threads)?;
    Ok(buf)
}

/// Decode premultiplied BGRA8 to straight sRGB RGBA8, mirroring the headless
/// capture path (decode_readback_to_srgb_rgba8 on Bgra8Unorm, then
/// premul_to_straight). BGRA bytes are stored as-is in the target; the byte
/// order swap below restores RGBA before unpremultiplying.
fn bgra_premul_to_straight_rgba8(bgra: &[u8]) -> Vec<u8> {
    let mut rgba = Vec::with_capacity(bgra.len());
    for px in bgra.chunks_exact(4) {
        let (b, g, r, a) = (px[0] as u32, px[1] as u32, px[2] as u32, px[3] as u32);
        if a == 0 {
            rgba.extend_from_slice(&[0, 0, 0, 0]);
        } else if a == 255 {
            rgba.extend_from_slice(&[r as u8, g as u8, b as u8, 255]);
        } else {
            let un = |c: u32| -> u8 { ((c * 255 + a / 2) / a).min(255) as u8 };
            rgba.extend_from_slice(&[un(r), un(g), un(b), a as u8]);
        }
    }
    rgba
}

fn sha256_hex(data: &[u8]) -> String {
    // FNV-1a 64 is not a SHA; use a small SHA-256 implementation-free check:
    // the probe reports a byte-count + FNV fingerprint here and the runner
    // computes the authoritative SHA-256 with `sha256sum` on the PNG files.
    // This helper is intentionally named plainly in JSON output.
    let mut h1: u64 = 0xcbf29ce484222325;
    let mut h2: u64 = 0x84222325cbf29ce4;
    for &b in data {
        h1 ^= b as u64;
        h1 = h1.wrapping_mul(0x100000001b3);
        h2 = h2.wrapping_add(b as u64);
        h2 = h2.rotate_left(5) ^ 0x9e3779b97f4a7c15;
    }
    format!("fnv64:{h1:016x}:{h2:016x}")
}

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Check,
    Bench,
    /// Paired-benchmark single sample: correctness gate for one scene,
    /// then one warmup and one timed cold/full-frame repaint. The
    /// shell orchestrator interleaves this with the Sun side, so every
    /// paired sample is measured in the same workload class
    /// (`CpuPainter::forget()` + `paint()`) as Sun's fresh-renderer
    /// `SunRasterRenderer::render`.
    PairedOne,
}

fn parse_mode() -> Mode {
    match env::args().nth(1).as_deref() {
        Some("check") => Mode::Check,
        Some("bench") => Mode::Bench,
        Some("paired-one") => Mode::PairedOne,
        _ => {
            eprintln!("usage: rune_nine_scene_probe <check|bench|paired-one> [scene] [out_dir] [--threads N]");
            std::process::exit(2);
        }
    }
}

fn threads_arg() -> usize {
    let mut args = env::args().skip(1);
    while let Some(a) = args.next() {
        if a == "--threads" {
            if let Some(v) = args.next() {
                return v.parse().unwrap_or_else(|_| {
                    eprintln!("invalid --threads value {v}");
                    std::process::exit(2);
                });
            }
        }
    }
    1
}

fn scene_arg() -> Option<String> {
    let args: Vec<String> = env::args().skip(2).collect();
    for a in &args {
        if !a.starts_with("--") {
            return Some(a.clone());
        }
    }
    None
}

fn out_dir_arg() -> PathBuf {
    let args: Vec<String> = env::args().skip(2).collect();
    for a in &args {
        if !a.starts_with("--") {
            return PathBuf::from(a);
        }
    }
    PathBuf::from("probe-out")
}

fn main() {
    let mode = parse_mode();
    let threads = threads_arg();
    let out_dir = out_dir_arg();
    let _ = fs::create_dir_all(&out_dir);

    let setup = image_setup();

    // (scene, needs_gpu_expectation) — all six must paint on the CPU.
    let scenes: Vec<BuiltScene> = vec![
        scene_rect(),
        scene_rounded(),
        scene_gradient(),
        scene_shadow(),
        scene_clip(),
        scene_layer(),
        scene_image(&setup.placed),
    ];

    match mode {
        Mode::Check => {
            let mut ok = true;
            for built in &scenes {
                // Two independent cold painters (each with its own fresh
                // buffer) plus the stateless `paint` entry point. The
                // retained `CpuPainter` contract requires the target to
                // hold its previous frame, so a second paint into a fresh
                // zeroed buffer through the same painter is not a valid
                // determinism check; independent cold painters are.
                let mut painter_a = CpuPainter::new(threads);
                let run1 = paint_fresh(built, &setup.atlas, &mut painter_a, threads);
                let mut painter_b = CpuPainter::new(threads);
                let run2 = paint_fresh(built, &setup.atlas, &mut painter_b, threads);
                let stateless = paint_stateless(built, &setup.atlas, threads);
                let (r1, r2, rs) = match (run1, run2, stateless) {
                    (Ok(a), Ok(b), Ok(c)) => (a, b, c),
                    (Err(e), _, _) | (_, Err(e), _) | (_, _, Err(e)) => {
                        eprintln!(
                            "FAIL {}: NeedsGpu::{:?} (paint refused)",
                            built.id,
                            e.name()
                        );
                        ok = false;
                        continue;
                    }
                };
                let identical = r1 == r2 && r1 == rs;
                // Geometry / nonblank / coverage gates on the raw BGRA buffer.
                let nonblank = r1.iter().any(|&b| b != 0);
                let distinct: usize = {
                    let mut seen = std::collections::HashSet::new();
                    for px in r1.chunks_exact(4) {
                        seen.insert([px[0], px[1], px[2], px[3]]);
                    }
                    seen.len()
                };
                let alpha255 = r1.chunks_exact(4).filter(|px| px[3] == 255).count();
                // PNG: straight sRGB RGBA8 via the capture decode path.
                let rgba = bgra_premul_to_straight_rgba8(&r1);
                let png = encode_png_rgba8(W, H, &rgba).unwrap_or_else(|e| {
                    eprintln!("FAIL {}: PNG encode: {e}", built.id);
                    std::process::exit(1);
                });
                let png_path = out_dir.join(format!("{}.png", built.id));
                fs::write(&png_path, &png).unwrap_or_else(|e| {
                    eprintln!("FAIL {}: write {}: {e}", built.id, png_path.display());
                    std::process::exit(1);
                });
                let status =
                    if identical && nonblank && distinct >= 2 && alpha255 == (W * H) as usize {
                        "ok"
                    } else {
                        ok = false;
                        "FAIL"
                    };
                println!(
                    "{{\"scene\":{:?},\"status\":{:?},\"identical_two_runs\":{identical},\"identical_stateless\":{},\"pixels\":{},\"nonblank\":{nonblank},\"distinct_colors\":{distinct},\"alpha255_pixels\":{alpha255},\"png\":\"{}\",\"png_bytes\":{},\"fingerprint\":{:?},\"threads\":{threads},\"instances\":{}}}",
                    built.id,
                    status,
                    r1 == rs,
                    W * H,
                    png_path.display().to_string(),
                    png.len(),
                    sha256_hex(&r1),
                    built.instances.len(),
                );
            }
            if !ok {
                std::process::exit(1);
            }
        }
        Mode::Bench => {
            for built in &scenes {
                // One warmup paint, then seven timed paints. Each sample
                // calls `forget()` first so the timed quantity is a cold
                // full-frame repaint (binning + raster, every tile),
                // not the unchanged-frame damage fast path. The retained
                // steady-frame path is not timed here; it is recorded as
                // an explicit boundary in the evidence.
                let mut painter = CpuPainter::new(threads);
                let mut buf = vec![0u8; (W * H * 4) as usize];
                let text_atlas = Atlas::new();
                let scene = Scene::new(
                    &built.instances,
                    &text_atlas,
                    &setup.atlas,
                    (W, H),
                    built.clear,
                )
                .srgb_blend(true)
                .spatial_nodes(&built.spatial_nodes);
                // Warmup (untimed), then seven timed full repaints.
                // `forget()` invalidates the retained damage hashes so
                // every sample repaints every tile instead of taking the
                // unchanged-frame fast path; the timed quantity is one
                // cold full-frame CPU paint through `CpuPainter::paint`.
                let _ = painter
                    .paint(&scene, &mut Target::new(&mut buf, W, H))
                    .map_err(|e| {
                        eprintln!("FAIL {} warmup: NeedsGpu::{:?}", built.id, e.name());
                        std::process::exit(1);
                    });
                let mut samples_ns: Vec<u64> = Vec::new();
                for _ in 0..7 {
                    painter.forget();
                    let start = Instant::now();
                    painter
                        .paint(&scene, &mut Target::new(&mut buf, W, H))
                        .map_err(|e| {
                            eprintln!("FAIL {} sample: NeedsGpu::{:?}", built.id, e.name());
                            std::process::exit(1);
                        })
                        .unwrap();
                    samples_ns.push(start.elapsed().as_nanos() as u64);
                }
                let mut sorted = samples_ns.clone();
                sorted.sort_unstable();
                let median = sorted[3];
                let p95 = sorted[6]; // max of 7 samples; labelled p95_of_7
                let min = sorted[0];
                let max = sorted[6];
                let sum: u128 = samples_ns.iter().map(|&v| v as u128).sum();
                let mean = (sum / 7) as u64;
                let checksum = sha256_hex(&buf);
                println!(
                    "{{\"scene\":{:?},\"measured_quantity\":\"CpuPainter::paint cold full-frame repaint after forget() (threads={threads})\",\"warmup\":1,\"samples\":7,\"iterations\":1,\"samples_ns\":{:?},\"median_ns\":{median},\"p95_of_7_ns\":{p95},\"min_ns\":{min},\"max_ns\":{max},\"mean_ns\":{mean},\"checksum\":{:?},\"instances\":{},\"threads\":{threads}}}",
                    built.id,
                    samples_ns,
                    checksum,
                    built.instances.len(),
                );
            }
        }
        Mode::PairedOne => {
            // One paired sample for one scene: correctness gate first
            // (two independent cold painters plus the stateless entry
            // point, 512x512, nonblank, >=2 distinct colors, every alpha
            // byte 255), then one warmup and exactly one timed sample.
            // The orchestrator repeats this per round and interleaves
            // the Sun side, so the timed quantity here is exactly the
            // cold/full-frame repaint class the Sun side measures.
            let Some(want) = scene_arg() else {
                eprintln!("paired-one requires a scene name");
                std::process::exit(2);
            };
            let Some(built) = scenes.iter().find(|s| s.id == want) else {
                eprintln!("paired-one: unknown scene {want}");
                std::process::exit(2);
            };
            let mut painter_a = CpuPainter::new(threads);
            let run1 = paint_fresh(built, &setup.atlas, &mut painter_a, threads);
            let mut painter_b = CpuPainter::new(threads);
            let run2 = paint_fresh(built, &setup.atlas, &mut painter_b, threads);
            let stateless = paint_stateless(built, &setup.atlas, threads);
            let (r1, r2, rs) = match (run1, run2, stateless) {
                (Ok(a), Ok(b), Ok(s)) => (a, b, s),
                _ => {
                    eprintln!("FAIL {} paired-one gate: NeedsGpu", built.id);
                    std::process::exit(1);
                }
            };
            let identical = r1 == r2 && r1 == rs;
            let nonblank = r1.iter().any(|&b| b != 0);
            let distinct: usize = {
                let mut seen = std::collections::HashSet::new();
                for px in r1.chunks_exact(4) {
                    seen.insert([px[0], px[1], px[2], px[3]]);
                }
                seen.len()
            };
            let alpha255 = r1.chunks_exact(4).filter(|px| px[3] == 255).count();
            if !identical || !nonblank || distinct < 2 || alpha255 != (W * H) as usize {
                eprintln!(
                    "FAIL {} paired-one gate: identical={identical} nonblank={nonblank} distinct={distinct} alpha255={alpha255}",
                    built.id
                );
                std::process::exit(1);
            }
            let mut painter = CpuPainter::new(threads);
            let mut buf = vec![0u8; (W * H * 4) as usize];
            let text_atlas = Atlas::new();
            let scene = Scene::new(
                &built.instances,
                &text_atlas,
                &setup.atlas,
                (W, H),
                built.clear,
            )
            .srgb_blend(true)
            .spatial_nodes(&built.spatial_nodes);
            let _ = painter
                .paint(&scene, &mut Target::new(&mut buf, W, H))
                .map_err(|e| {
                    eprintln!("FAIL {} paired-one warmup: NeedsGpu::{:?}", built.id, e.name());
                    std::process::exit(1);
                });
            painter.forget();
            let start = Instant::now();
            painter
                .paint(&scene, &mut Target::new(&mut buf, W, H))
                .map_err(|e| {
                    eprintln!("FAIL {} paired-one sample: NeedsGpu::{:?}", built.id, e.name());
                    std::process::exit(1);
                })
                .unwrap();
            let elapsed_ns = start.elapsed().as_nanos() as u64;
            if elapsed_ns == 0 {
                eprintln!("FAIL {} paired-one: zero timing sample", built.id);
                std::process::exit(1);
            }
            println!(
                "{{\"scene\":{:?},\"measured_quantity\":\"CpuPainter::paint cold full-frame repaint after forget() (threads={threads})\",\"round_sample\":1,\"warmup\":1,\"iterations\":1,\"sample_ns\":{elapsed_ns},\"checksum\":{:?},\"instances\":{},\"threads\":{threads},\"gate\":{{\"identical_two_runs\":{identical},\"nonblank\":{nonblank},\"distinct_colors\":{distinct},\"alpha255_pixels\":{alpha255},\"pixels\":{}}}}}",
                built.id,
                sha256_hex(&buf),
                built.instances.len(),
                W * H,
            );
        }
    }
}
