use std::collections::BTreeSet;

use gpui::{
    BorderStyle, Bounds, ContentMask, Corners, DevicePixels, Edges, PlatformHeadlessRenderer,
    Point, Quad, Scene, Size,
};

fn main() -> anyhow::Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info"))
        .format_timestamp(None)
        .init();

    println!("GPUI_ADAPTER_PROBE_START");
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
    println!("WGPU_INSTANCE_BACKENDS=VULKAN|GL");
    println!("WGPU_ADAPTER_COUNT={}", adapters.len());
    for adapter in adapters {
        let info = adapter.get_info();
        let features = adapter.features();
        println!(
            "WGPU_ADAPTER name={:?} vendor={} device={} device_type={:?} driver={:?} driver_info={:?} backend={:?} timestamp_query={} pipeline_statistics_query={}",
            info.name,
            info.vendor,
            info.device,
            info.device_type,
            info.driver,
            info.driver_info,
            info.backend,
            features.contains(wgpu::Features::TIMESTAMP_QUERY),
            features.contains(wgpu::Features::PIPELINE_STATISTICS_QUERY),
        );
    }

    let renderer = gpui_platform::current_headless_renderer()?
        .ok_or_else(|| anyhow::anyhow!("this platform has no headless renderer"))?;
    let mut renderer = renderer;
    let bounds = Bounds {
        origin: Point {
            x: 8.0.into(),
            y: 8.0.into(),
        },
        size: Size {
            width: 32.0.into(),
            height: 32.0.into(),
        },
    };
    let mut scene = Scene::default();
    scene.insert_primitive(Quad {
        order: 0,
        border_style: BorderStyle::Solid,
        bounds,
        content_mask: ContentMask { bounds },
        background: gpui::red().into(),
        border_color: gpui::red(),
        corner_radii: Corners::default(),
        border_widths: Edges::default(),
    });
    scene.finish();

    let image = renderer.render_scene_to_image(
        &scene,
        Size {
            width: DevicePixels(64),
            height: DevicePixels(64),
        },
    )?;
    let pixels = image.pixels();
    let background = [0, 0, 0, 255];
    let non_background = pixels.iter().filter(|&&pixel| pixel != background).count();
    let distinct = pixels.iter().copied().collect::<BTreeSet<_>>().len();
    let min = pixels
        .iter()
        .flat_map(|pixel| pixel.iter().copied())
        .min()
        .unwrap_or(0);
    let max = pixels
        .iter()
        .flat_map(|pixel| pixel.iter().copied())
        .max()
        .unwrap_or(0);
    println!(
        "GPUI_RENDER size={}x{} bgra_bytes={} non_background_pixels={} distinct_bgra_colors={} channel_min={} channel_max={} center_bgra={:?}",
        image.size().width.0,
        image.size().height.0,
        image.as_bytes().len(),
        non_background,
        distinct,
        min,
        max,
        pixels[32 * 64 + 32],
    );

    renderer.render_scene(
        &scene,
        Size {
            width: DevicePixels(64),
            height: DevicePixels(64),
        },
    )?;
    match renderer.take_gpu_stats() {
        Ok(stats) => println!(
            "GPUI_GPU_STATS frame_times={} vertex_shader_invocations={:?} fragment_shader_invocations={:?}",
            stats.frame_times.len(),
            stats.vertex_shader_invocations,
            stats.fragment_shader_invocations
        ),
        Err(error) => println!("GPUI_GPU_STATS unsupported={error}"),
    }

    println!("GPUI_ADAPTER_PROBE_DONE");
    Ok(())
}
