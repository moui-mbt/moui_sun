//! Standalone CPUI headless probe for the MoUI/Sun competitive benchmark.
//!
//! This binary is deliberately *not* part of the Sun MoonBit workspace. It
//! depends only on the pinned `cpui-render` crate, by path, from an external
//! cache laid out by `tools/cpui-probe/setup.sh`. It renders fixed 512x512
//! scenes through `cpui_render::Renderer::offscreen_with` and reports
//! per-scene SHA-256 checksums of the snapshot pixels and, in `--bench`
//! mode, wall-clock statistics.
//!
//! Scenes are classified in `docs/equivalence.md`:
//! - `rect`, `rounded`, `gradient`, `clip`, `image` are represented at the
//!   geometry level through the public `Frame` API (gradient, clip and
//!   image carry documented rasterization differences from Sun's protocol;
//!   they are *not* pixel-equivalent).
//! - `text` is a CPUI-only scene: CPUI shapes with HarfBuzz (`harfrust`)
//!   against embedded Inter, Sun shapes differently. Same strings, size and
//!   colour only.
//! - `shadow`, `transform`, `layer` are not represented: CPUI's public
//!   `Frame` API has no live blur filter, no general affine transform
//!   (only integer physical-pixel `shifted` / uniform `transformed`), and
//!   no multiply/screen blend modes or offscreen layer compositing.
//!
//! The background for every scene is the Sun `Clear` colour, passed to
//! `Renderer::offscreen_with` because `cpui::Offscreen` hardcodes white.

use std::env;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Instant;

use cpui_render::{
    Color, ColorStop, Font, FontKind, FontSet, FontSpec, FontWeight, FontWeights,
    Frame, GradientShape, Rect, Renderer, StrokeStyle,
};

const WIDTH: f32 = 512.0;
const HEIGHT: f32 = 512.0;
const SCALE: f32 = 1.0;

const CLEAR_RECT: [f32; 3] = [0.97, 0.98, 1.0];
const CLEAR_ROUNDED: [f32; 3] = [0.95, 0.96, 0.98];
const CLEAR_GRADIENT: [f32; 3] = [0.98, 0.98, 0.98];
const CLEAR_CLIP: [f32; 3] = [0.96, 0.97, 0.99];
const CLEAR_IMAGE: [f32; 3] = [0.94, 0.95, 0.97];
const CLEAR_TEXT: [f32; 3] = [1.0, 1.0, 1.0];

const BLUE_TRANSLUCENT: [f32; 4] = [0.18, 0.42, 0.86, 0.72];
const ORANGE: [f32; 4] = [0.92, 0.52, 0.16, 1.0];
const RED_TRANSLUCENT: [f32; 4] = [0.86, 0.27, 0.24, 0.85];
const GREEN_TRANSLUCENT: [f32; 4] = [0.15, 0.65, 0.34, 0.9];
const STROKE_DARK: [f32; 4] = [0.12, 0.18, 0.32, 0.8];
const BLUE_SOLID: [f32; 4] = [0.2, 0.48, 0.8, 0.75];
const TEXT_INK: [f32; 4] = [0.08, 0.1, 0.16, 1.0];

fn rgba(c: [f32; 4]) -> Color {
    Color { r: c[0], g: c[1], b: c[2], a: c[3] }
}

fn rgb(c: [f32; 3]) -> Color {
    Color { r: c[0], g: c[1], b: c[2], a: 1.0 }
}

fn rect(x: f32, y: f32, w: f32, h: f32) -> Rect {
    Rect::new(x, y, w, h)
}

/// The angle (degrees, clockwise from pointing up) of the CPUI linear
/// gradient whose direction matches the Sun endpoint pair. CPUI lays a
/// gradient over the fill's own box, so the endpoints are re-derived from
/// the Sun endpoints relative to the box.
fn gradient_angle(x0: f32, y0: f32, x1: f32, y1: f32, box_x: f32, box_y: f32) -> f32 {
    let dx = x1 - x0;
    let dy = y1 - y0;
    let _ = (box_x, box_y);
    // CPUI direction vector is (sin, -cos) for angle in degrees.
    let angle = dx.atan2(-dy).to_degrees();
    angle.rem_euclid(360.0)
}

/// Two-stop gradient over the fill's own box, matching Sun's endpoint
/// colours. CPUI interpolates in linear light and dithers; Sun
/// interpolates in sRGB bytes. Geometry only — pixels differ.
fn gradient_fill(
    frame: &mut Frame<'_>,
    r: Rect,
    radius: f32,
    x0: f32,
    y0: f32,
    x1: f32,
    y1: f32,
    start: [f32; 4],
    end: [f32; 4],
) {
    let stops = [
        ColorStop::new(rgba(start), 0.0),
        ColorStop::new(rgba(end), 1.0),
    ];
    let angle = gradient_angle(x0, y0, x1, y1, r.x, r.y);
    frame.fill_gradient(r, radius, GradientShape::Linear(angle), &stops, frame.bounds());
}

fn draw_rect(frame: &mut Frame<'_>) {
    for row in 0..8u32 {
        for column in 0..8u32 {
            let x = 8.0 + column as f32 * 64.0;
            let y = 8.0 + row as f32 * 64.0;
            let color = if (row + column) % 3 == 0 {
                rgba(BLUE_TRANSLUCENT)
            } else {
                rgba(ORANGE)
            };
            frame.rect(rect(x, y, 56.0, 56.0), color);
        }
    }
}

fn draw_rounded(frame: &mut Frame<'_>) {
    for row in 0..6u32 {
        for column in 0..6u32 {
            let x = 10.0 + column as f32 * 82.0;
            let y = 10.0 + row as f32 * 82.0;
            let radius = 10.0 + ((row + column) % 4) as f32 * 4.0;
            if (row + column) % 2 == 0 {
                frame.rounded(rect(x, y, 74.0, 74.0), radius, rgba(RED_TRANSLUCENT));
            } else {
                frame.rounded(rect(x, y, 74.0, 74.0), radius, rgba(GREEN_TRANSLUCENT));
            }
            if (row + column) % 4 == 0 {
                frame.stroke_rounded(
                    rect(x, y, 74.0, 74.0),
                    radius,
                    StrokeStyle::new(2.0),
                    rgba(STROKE_DARK),
                    frame.bounds(),
                );
            }
        }
    }
}

fn draw_gradient(frame: &mut Frame<'_>) {
    for row in 0..2u32 {
        for column in 0..2u32 {
            let x = 8.0 + column as f32 * 250.0;
            let y = 8.0 + row as f32 * 250.0;
            gradient_fill(
                frame,
                rect(x, y, 244.0, 244.0),
                42.0,
                x,
                y,
                x + 244.0,
                y + 244.0,
                [0.98, 0.74, 0.18, 1.0],
                [0.61, 0.15, 0.67, 1.0],
            );
        }
    }
    for index in 0..8u32 {
        let y = 18.0 + index as f32 * 60.0;
        gradient_fill(
            frame,
            rect(18.0, y, 476.0, 18.0),
            9.0,
            18.0,
            y,
            494.0,
            y,
            [0.16, 0.5, 0.73, 1.0],
            [0.9, 0.35, 0.2, 1.0],
        );
    }
}

fn draw_clip(frame: &mut Frame<'_>) {
    for band in 0..4u32 {
        let x = 8.0 + band as f32 * 124.0;
        let clip = rect(x, 8.0, 116.0, 496.0);
        frame.within(clip, |frame| {
            for index in 0..18u32 {
                let y = 12.0 + index as f32 * 28.0;
                frame.rounded(rect(x - 24.0, y, 164.0, 22.0), 11.0, rgba(BLUE_SOLID));
            }
        });
    }
}

/// The 64x64 checkerboard Sun generates procedurally in `cpu_bench_image_source`,
/// as straight RGBA bytes (Sun writes pixels as `Color::new(r,g,b)`).
fn checkerboard_rgba() -> Vec<u8> {
    let mut out = Vec::with_capacity(64 * 64 * 4);
    for y in 0..64u32 {
        for x in 0..64u32 {
            let checker = (x / 8 + y / 8) % 2 == 0;
            let (r, g, b) = if checker { (32u8, 96, 210) } else { (236u8, 244, 255) };
            out.extend_from_slice(&[r, g, b, 255]);
        }
    }
    out
}

fn draw_image(frame: &mut Frame<'_>) {
    let rgba = checkerboard_rgba();
    for row in 0..2u32 {
        for column in 0..4u32 {
            let x = 8.0 + column as f32 * 124.0;
            let y = 40.0 + row as f32 * 206.0;
            frame.with_opacity(0.95, |frame| {
                frame.pixels_scaled(rect(x, y, 120.0, 180.0), 64, 64, &rgba, frame.bounds());
            });
        }
    }
}

const TEXT_LINES: [&str; 8] = [
    "Sun CPU raster",
    "deterministic geometry",
    "512 x 512 benchmark",
    "rounded coverage",
    "gradient sampling",
    "layer compositing",
    "clip and transform",
    "golden pixels stay fixed",
];

fn draw_text(frame: &mut Frame<'_>) {
    let clip = frame.bounds();
    for (index, line) in TEXT_LINES.iter().enumerate() {
        let y = 8.0 + index as f32 * 61.0;
        // Sun uses weight 600 at 32px inside a 50px-high frame; CPUI draws
        // from a baseline, so use the frame top plus the ascent.
        let font = Font::new(FontKind::Custom(0), 32.0).weight(FontWeight(600));
        let metrics = frame.metrics(font);
        frame.text(font, (16.0, y + metrics.ascent), line, rgba(TEXT_INK), clip);
    }
}

struct Scene {
    id: &'static str,
    background: [f32; 3],
    draw: fn(&mut Frame<'_>),
}

const SCENES: &[Scene] = &[
    Scene { id: "rect", background: CLEAR_RECT, draw: draw_rect },
    Scene { id: "rounded", background: CLEAR_ROUNDED, draw: draw_rounded },
    Scene { id: "gradient", background: CLEAR_GRADIENT, draw: draw_gradient },
    Scene { id: "clip", background: CLEAR_CLIP, draw: draw_clip },
    Scene { id: "image", background: CLEAR_IMAGE, draw: draw_image },
    Scene { id: "text", background: CLEAR_TEXT, draw: draw_text },
];

/// SHA-256 over `width * height * 4` RGBA bytes (the snapshot's u32
/// pixels, AARRGGBB, reordered to R,G,B,A). Implemented locally so the
/// probe needs no extra crates beyond the pinned `cpui-render` path dep.
fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let mut msg = data.to_vec();
    let bit_len = (data.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for (i, word) in chunk.chunks_exact(4).enumerate() {
            w[i] = u32::from_be_bytes([word[0], word[1], word[2], word[3]]);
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
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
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
    h.iter().map(|v| format!("{v:08x}")).collect()
}

fn snapshot_rgba(snapshot: &cpui_render::Snapshot) -> Vec<u8> {
    let mut out = Vec::with_capacity(snapshot.pixels.len() * 4);
    for pixel in &snapshot.pixels {
        out.extend_from_slice(&[
            ((pixel >> 16) & 0xff) as u8,
            ((pixel >> 8) & 0xff) as u8,
            (pixel & 0xff) as u8,
            ((pixel >> 24) & 0xff) as u8,
        ]);
    }
    out
}

fn font_set() -> FontSet {
    let mut fonts = FontSet::default();
    fonts.ui = vec![
        FontSpec::Path("tools/cpui-probe/fonts/Inter-Regular.ttf".into()),
        FontSpec::Path("tools/cpui-probe/fonts/Inter-SemiBold.ttf".into()),
    ];
    fonts.mono = vec![FontSpec::Path(
        "tools/cpui-probe/fonts/GeistMono-Regular.ttf".into(),
    )];
    fonts.weights = FontWeights::uniform(FontWeight::NORMAL);
    fonts
}

fn make_renderer(scene: &Scene) -> Renderer {
    Renderer::offscreen_with(WIDTH, HEIGHT, SCALE, rgb(scene.background), &font_set())
        .expect("cpui-render offscreen_with failed")
}

/// Paired-protocol renderer: identical construction, pinned to one thread
/// via `Renderer::with_threads(1)` so no helper threads can enter a timed
/// frame (the default `0` would spawn helpers for areas >= 1<<21 pixels).
fn make_paired_renderer(scene: &Scene) -> Renderer {
    Renderer::offscreen_with(WIDTH, HEIGHT, SCALE, rgb(scene.background), &font_set())
        .expect("cpui-render offscreen_with failed")
        .with_threads(1)
}

/// Matched scenes only: `rect`, `rounded` and `clip` execute the same
/// solid-fill command semantics as Sun's protocol. The other scenes are
/// deliberately excluded (see `equivalence.json`): gradient interpolation
/// differs, image scaling/Cover differs, text font/shaper differs.
fn paired_scene(scene: &Scene) -> bool {
    matches!(scene.id, "rect" | "rounded" | "clip")
}

/// Byte value of the Sun `Clear` colour for a matched scene, converted with
/// the same round-half-up rule CPUI uses (`Color::argb`) and Sun uses
/// (`sun_channel`): `(v * 255 + 0.5) as u8`.
fn clear_channel(v: f32) -> u8 {
    (v.clamp(0.0, 1.0) * 255.0 + 0.5) as u8
}

fn clear_rgba(background: [f32; 3]) -> [u8; 4] {
    [
        clear_channel(background[0]),
        clear_channel(background[1]),
        clear_channel(background[2]),
        255,
    ]
}

fn count_distinct_colors(rgba: &[u8]) -> usize {
    let mut seen = std::collections::HashSet::new();
    for px in rgba.chunks_exact(4) {
        seen.insert(u32::from_le_bytes([px[0], px[1], px[2], px[3]]));
    }
    seen.len()
}

fn count_nonclear_pixels(rgba: &[u8], clear: [u8; 4]) -> usize {
    rgba.chunks_exact(4)
        .filter(|px| px != &clear)
        .count()
}

/// Correctness gate for one matched scene, outside any timed region:
/// 512x512, byte-identical repeat render, non-blank, distinct colours.
/// Returns (checksum, distinct colours, non-clear pixels).
fn paired_correctness(scene: &Scene) -> Result<(String, usize, usize), String> {
    let mut first = make_paired_renderer(scene);
    draw_frame(scene, &mut first);
    let first_snapshot = first
        .snapshot()
        .ok_or_else(|| format!("{}: snapshot missing after first draw", scene.id))?;
    let first_rgba = snapshot_rgba(&first_snapshot);
    if first_snapshot.width != 512 || first_snapshot.height != 512 {
        return Err(format!(
            "{}: snapshot is {}x{}, expected 512x512",
            scene.id, first_snapshot.width, first_snapshot.height
        ));
    }
    let first_checksum = sha256_hex(&first_rgba);
    let distinct = count_distinct_colors(&first_rgba);
    let nonclear = count_nonclear_pixels(&first_rgba, clear_rgba(scene.background));
    let mut repeat = make_paired_renderer(scene);
    draw_frame(scene, &mut repeat);
    let repeat_snapshot = repeat
        .snapshot()
        .ok_or_else(|| format!("{}: snapshot missing after repeat draw", scene.id))?;
    let repeat_checksum = sha256_hex(&snapshot_rgba(&repeat_snapshot));
    if repeat_checksum != first_checksum {
        return Err(format!(
            "{}: not deterministic: {first_checksum} != {repeat_checksum}",
            scene.id
        ));
    }
    if nonclear == 0 {
        return Err(format!("{}: blank frame", scene.id));
    }
    if distinct < 2 {
        return Err(format!("{}: only {distinct} distinct colours", scene.id));
    }
    Ok((first_checksum, distinct, nonclear))
}

/// One full frame: invalidate (so no partial-redraw cache path is taken)
/// and draw. No checksum or PNG work happens here, so bench timing
/// measures only the renderer's draw path.
fn draw_frame(scene: &Scene, renderer: &mut Renderer) {
    renderer.invalidate();
    renderer.draw(|frame| (scene.draw)(frame));
}

/// SHA-256 over the snapshot RGBA pixels and the PNG encoding of the
/// most recently drawn frame. Called outside any timed region.
fn snapshot_evidence(renderer: &Renderer) -> (String, Vec<u8>) {
    let snapshot = renderer.snapshot().expect("offscreen snapshot missing");
    let rgba = snapshot_rgba(snapshot);
    let checksum = sha256_hex(&rgba);
    let png = cpui_render::png::encode(snapshot.width, snapshot.height, &rgba);
    (checksum, png)
}

fn median(sorted: &[f64]) -> f64 {
    let count = sorted.len();
    if count % 2 == 1 {
        sorted[count / 2]
    } else {
        (sorted[count / 2 - 1] + sorted[count / 2]) / 2.0
    }
}

fn percentile_nearest_rank(sorted: &[f64], percentile: f64) -> f64 {
    let rank = (percentile * sorted.len() as f64).ceil() as usize;
    let index = if rank < 1 {
        0
    } else if rank > sorted.len() {
        sorted.len() - 1
    } else {
        rank - 1
    };
    sorted[index]
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn format_ms(v: f64) -> String {
    format!("{v:.6}")
}

struct Options {
    mode: Mode,
    warmup: usize,
    samples: usize,
    iterations: usize,
    out: Option<PathBuf>,
    png_dir: Option<PathBuf>,
}

enum Mode {
    Render,
    Bench,
    Paired,
    Correctness,
}

fn parse_options() -> Result<Options, String> {
    let mut mode = Mode::Render;
    let mut warmup = 1usize;
    let mut samples = 7usize;
    let mut iterations = 1usize;
    let mut out = None;
    let mut png_dir = None;
    let mut args = env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--bench" => mode = Mode::Bench,
            "--paired" => mode = Mode::Paired,
            "--correctness-only" => mode = Mode::Correctness,
            "--warmup" => {
                warmup = args
                    .next()
                    .ok_or("--warmup requires a value")?
                    .parse()
                    .map_err(|_| "--warmup requires a positive integer")?;
            }
            "--samples" => {
                samples = args
                    .next()
                    .ok_or("--samples requires a value")?
                    .parse()
                    .map_err(|_| "--samples requires a positive integer")?;
            }
            "--iterations" => {
                iterations = args
                    .next()
                    .ok_or("--iterations requires a value")?
                    .parse()
                    .map_err(|_| "--iterations requires a positive integer")?;
            }
            "--out" => out = Some(PathBuf::from(
                args.next().ok_or("--out requires a path")?,
            )),
            "--png-dir" => png_dir = Some(PathBuf::from(
                args.next().ok_or("--png-dir requires a path")?,
            )),
            other => return Err(format!("unknown argument: {other}")),
        }
    }
    if warmup == 0 {
        return Err("--warmup must be >= 1".to_string());
    }
    if samples < 5 {
        return Err("--samples must be >= 5".to_string());
    }
    if matches!(mode, Mode::Paired | Mode::Correctness) {
        if warmup != 1 {
            return Err("--paired/--correctness-only require --warmup 1".to_string());
        }
        if samples < 7 {
            return Err("--paired/--correctness-only require --samples >= 7".to_string());
        }
        if iterations != 1 {
            return Err("--paired/--correctness-only require --iterations 1".to_string());
        }
    }
    if iterations == 0 {
        return Err("--iterations must be >= 1".to_string());
    }
    Ok(Options { mode, warmup, samples, iterations, out, png_dir })
}

fn main() -> ExitCode {
    let opts = match parse_options() {
        Ok(opts) => opts,
        Err(message) => {
            eprintln!("cpui-probe: {message}");
            return ExitCode::from(2);
        }
    };
    if let Err(message) = run(&opts) {
        eprintln!("cpui-probe: {message}");
        return ExitCode::from(1);
    }
    ExitCode::SUCCESS
}

fn run(opts: &Options) -> Result<(), String> {
    let mut json_scenes: Vec<String> = Vec::new();
    let mut summary_lines: Vec<String> = Vec::new();
    for scene in SCENES {
        if matches!(opts.mode, Mode::Paired | Mode::Correctness) && !paired_scene(scene) {
            continue;
        }
        let mut renderer = if matches!(opts.mode, Mode::Paired | Mode::Correctness) {
            make_paired_renderer(scene)
        } else {
            make_renderer(scene)
        };
        match &opts.mode {
            Mode::Render => {
                draw_frame(scene, &mut renderer);
                let (checksum, png) = snapshot_evidence(&renderer);
                if let Some(dir) = &opts.png_dir {
                    fs::create_dir_all(dir).map_err(|e| format!("create {}: {e}", dir.display()))?;
                    let path = dir.join(format!("{}.png", scene.id));
                    fs::write(&path, &png).map_err(|e| format!("write {}: {e}", path.display()))?;
                }
                json_scenes.push(format!(
                    "    {{\"id\": \"{}\", \"checksum\": \"{}\", \"pngSha256\": \"{}\", \"width\": {}, \"height\": {}, \"scale\": {}, \"background\": \"rgb({},{},{})\", \"unsupportedCommands\": 0}}",
                    scene.id,
                    checksum,
                    sha256_hex(&png),
                    WIDTH as u32,
                    HEIGHT as u32,
                    SCALE,
                    scene.background[0],
                    scene.background[1],
                    scene.background[2],
                ));
                summary_lines.push(format!(
                    "{} {} png {}",
                    scene.id,
                    checksum,
                    sha256_hex(&png)
                ));
            }
            Mode::Paired | Mode::Correctness => {
                // Correctness gate runs before any timing: a fresh
                // renderer per repeat, byte-identical checksums, non-blank
                // and distinct-colour invariants. Fails closed.
                let (checksum, distinct, nonclear) = paired_correctness(scene)?;
                if matches!(opts.mode, Mode::Correctness) {
                    json_scenes.push(format!(
                        "    {{\"id\": \"{}\", \"checksum\": \"{}\", \"repeatChecksum\": \"{}\", \"distinctColors\": {}, \"nonclearPixels\": {}, \"width\": {}, \"height\": {}, \"scale\": {}, \"background\": \"rgb({},{},{})\", \"unsupportedCommands\": 0}}",
                        scene.id,
                        checksum,
                        checksum,
                        distinct,
                        nonclear,
                        WIDTH as u32,
                        HEIGHT as u32,
                        SCALE,
                        scene.background[0],
                        scene.background[1],
                        scene.background[2],
                    ));
                    summary_lines.push(format!(
                        "{} checksum={} distinct={} nonclear={}",
                        scene.id, checksum, distinct, nonclear
                    ));
                    continue;
                }
                // Paired bench: one warmup on a retained renderer, then
                // 7 timed frames (iterations 1). The checksum above is
                // recorded against the same retained-renderer protocol.
                for _ in 0..opts.warmup {
                    draw_frame(scene, &mut renderer);
                }
                let mut samples_ms = Vec::with_capacity(opts.samples);
                for _ in 0..opts.samples {
                    let start = Instant::now();
                    for _ in 0..opts.iterations {
                        draw_frame(scene, &mut renderer);
                    }
                    samples_ms.push(start.elapsed().as_secs_f64() * 1000.0 / opts.iterations as f64);
                }
                // Checksum of the last drawn frame, outside the timed region.
                let (last_checksum, _) = snapshot_evidence(&renderer);
                if last_checksum != checksum {
                    return Err(format!(
                        "{}: bench checksum {last_checksum} != correctness checksum {checksum}",
                        scene.id
                    ));
                }
                let mut sorted = samples_ms.clone();
                sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
                let med = median(&sorted);
                let p95 = percentile_nearest_rank(&sorted, 0.95);
                let min = sorted[0];
                let max = sorted[sorted.len() - 1];
                let mean = samples_ms.iter().sum::<f64>() / samples_ms.len() as f64;
                let samples_json = samples_ms
                    .iter()
                    .map(|v| format_ms(*v))
                    .collect::<Vec<_>>()
                    .join(", ");
                json_scenes.push(format!(
                    "    {{\"id\": \"{}\", \"checksum\": \"{}\", \"distinctColors\": {}, \"nonclearPixels\": {}, \"iterations\": {}, \"sampleCount\": {}, \"unsupportedCommands\": 0, \"statistics\": {{\"medianMs\": {}, \"p95Ms\": {}, \"minMs\": {}, \"maxMs\": {}, \"meanMs\": {}, \"samplesMs\": [{}]}}}}",
                    scene.id,
                    last_checksum,
                    distinct,
                    nonclear,
                    opts.iterations,
                    opts.samples,
                    format_ms(med),
                    format_ms(p95),
                    format_ms(min),
                    format_ms(max),
                    format_ms(mean),
                    samples_json,
                ));
                summary_lines.push(format!(
                    "{} median={:.6}ms p95={:.6}ms min={:.6}ms max={:.6}ms checksum={}",
                    scene.id, med, p95, min, max, last_checksum
                ));
            }
            Mode::Bench => {
                for _ in 0..opts.warmup {
                    draw_frame(scene, &mut renderer);
                }
                let mut samples_ms = Vec::with_capacity(opts.samples);
                for _ in 0..opts.samples {
                    let start = Instant::now();
                    for _ in 0..opts.iterations {
                        draw_frame(scene, &mut renderer);
                    }
                    samples_ms.push(start.elapsed().as_secs_f64() * 1000.0 / opts.iterations as f64);
                }
                // Checksum of the last drawn frame, outside the timed region.
                let (last_checksum, _) = snapshot_evidence(&renderer);
                let mut sorted = samples_ms.clone();
                sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
                let med = median(&sorted);
                let p95 = percentile_nearest_rank(&sorted, 0.95);
                let min = sorted[0];
                let max = sorted[sorted.len() - 1];
                let mean = samples_ms.iter().sum::<f64>() / samples_ms.len() as f64;
                let samples_json = samples_ms
                    .iter()
                    .map(|v| format_ms(*v))
                    .collect::<Vec<_>>()
                    .join(", ");
                json_scenes.push(format!(
                    "    {{\"id\": \"{}\", \"checksum\": \"{}\", \"iterations\": {}, \"sampleCount\": {}, \"unsupportedCommands\": 0, \"statistics\": {{\"medianMs\": {}, \"p95Ms\": {}, \"minMs\": {}, \"maxMs\": {}, \"meanMs\": {}, \"samplesMs\": [{}]}}}}",
                    scene.id,
                    last_checksum,
                    opts.iterations,
                    opts.samples,
                    format_ms(med),
                    format_ms(p95),
                    format_ms(min),
                    format_ms(max),
                    format_ms(mean),
                    samples_json,
                ));
                summary_lines.push(format!(
                    "{} median={:.6}ms p95={:.6}ms min={:.6}ms max={:.6}ms checksum={}",
                    scene.id, med, p95, min, max, last_checksum
                ));
            }
        }
    }
    for line in &summary_lines {
        println!("{line}");
    }
    if let Some(out) = &opts.out {
        if let Some(parent) = out.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("create {}: {e}", parent.display()))?;
            }
        }
        let kind = match &opts.mode {
            Mode::Render => "cpui-probe-render",
            Mode::Bench => "cpui-probe-bench",
            Mode::Paired => "cpui-paired-bench",
            Mode::Correctness => "cpui-paired-correctness",
        };
        let methodology = match &opts.mode {
            Mode::Render => String::new(),
            Mode::Bench => format!(
                ",\n  \"methodology\": {{\"sceneWidth\": {}, \"sceneHeight\": {}, \"scaleFactor\": {}, \"warmup\": {}, \"samples\": {}, \"iterations\": {}, \"buildMode\": \"release\", \"clock\": \"std::time::Instant (monotonic)\", \"statistic\": \"median and nearest-rank p95 over per-iteration samples\"}}",
                WIDTH as u32, HEIGHT as u32, SCALE, opts.warmup, opts.samples, opts.iterations
            ),
            Mode::Paired => format!(
                ",\n  \"methodology\": {{\"sceneWidth\": {}, \"sceneHeight\": {}, \"scaleFactor\": {}, \"warmup\": {}, \"samples\": {}, \"iterations\": {}, \"buildMode\": \"release\", \"threads\": 1, \"clock\": \"std::time::Instant (monotonic)\", \"statistic\": \"median and nearest-rank p95 over per-iteration samples\", \"matchedScenes\": [\"rect\", \"rounded\", \"clip\"], \"renderer\": \"cpui_render::Renderer::offscreen_with + invalidate() before every draw, Renderer::with_threads(1) (retained renderer)\"}}",
                WIDTH as u32, HEIGHT as u32, SCALE, opts.warmup, opts.samples, opts.iterations
            ),
            Mode::Correctness => format!(
                ",\n  \"methodology\": {{\"sceneWidth\": {}, \"sceneHeight\": {}, \"scaleFactor\": {}, \"warmup\": {}, \"renderer\": \"cpui_render::Renderer::offscreen_with + invalidate() before every draw, Renderer::with_threads(1)\"}}",
                WIDTH as u32, HEIGHT as u32, SCALE, opts.warmup
            ),
        };
        let json = format!(
            "{{\n  \"schemaVersion\": 1,\n  \"kind\": \"{kind}\",\n  \"framework\": {{\"id\": \"cpui\", \"name\": \"CPUI\", \"version\": \"0.4.3\", \"commit\": \"1ae45c625a4f63c00e7c4814a406711393dda7bc\", \"repository\": \"https://github.com/DEEIX-AI/cpui\", \"renderer\": \"cpui_render::Renderer::offscreen_with (CPU, no GPU/display)\", \"fonts\": \"tools/cpui-probe/fonts/Inter-Regular.ttf, Inter-SemiBold.ttf (ui), GeistMono-Regular.ttf (mono)\", \"textAntialias\": \"Grayscale (offscreen default)\"}}{methodology},\n  \"scenes\": [\n{}\n  ]\n}}\n",
            json_scenes.join(",\n")
        );
        let _ = json_escape; // JSON values above are constants / hex, no escaping needed.
        let mut file = fs::File::create(out).map_err(|e| format!("write {}: {e}", out.display()))?;
        file.write_all(json.as_bytes())
            .map_err(|e| format!("write {}: {e}", out.display()))?;
    }
    Ok(())
}
