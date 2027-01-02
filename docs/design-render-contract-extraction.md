# Design: provider-neutral render-contract package extraction

Status: design only. No implementation, no code changes. Written against
MoUI `origin/main` `b72d9530` and the MoUI main-repo checkout pinned at
release `0.11.3` (`884e892d`), plus this repository's current `main`
state (`moui_sun` / `moui_sun_renderer` at `0.12.0`).

Goal: let GPU backends live in `moui_sun` (this repository) without
depending on the `moui` framework module, by moving the renderer
contract surface out of `moui` into a provider-neutral package that
both MoUI and `moui_sun` depend on.

## 0. Verified starting point (measured, 2026-12-30)

The task brief quoted "61 files" for the contract surface
(`moui/render` 35, `common` 22, `native_text` 3, `diagnostics` 1).
Re-measuring the pinned `0.11.3` checkout gives a different count, so
this document uses the measured numbers:

| Package | `.mbt` total | non-test `.mbt` |
|---|---:|---:|
| `moui/render` (top level only) | 14 | 10 |
| `moui/render/common` | 31 | 22 |
| `moui/render/native_text` | 4 | 3 |
| `moui/core/diagnostics` | 1 | 1 |
| **Total** | **50** | **36** |

(Plus one `pkg.generated.mbti` per package and one `moon.pkg` each.
The brief's `common` 22 and `native_text` 3 match the non-test counts;
`render` 35 matches neither the total (14) nor the non-test count (10)
at this pin — likely counted at a different commit or with a different
convention. Do not cite 61 in release notes; re-count at implementation
time.)

Dependency facts verified in `moon.pkg` files at `884e892d`:

- `moui/render` imports only `wzzc-dev/moui/core` and
  `wzzc-dev/moui/core/diagnostics` (tests additionally import
  `render/common`). Its public surface is the provider contract:
  `RendererProvider`, `RendererSession`, `RendererFeature` /
  `RendererFeatureCapability`, `RendererTarget`, `PresentTarget`,
  `RendererEvent`, `RendererControlMessage`, image-resource records,
  `RendererCommandPlan` / fallback model, `RendererBackendKind`,
  `RendererSelection`, `WgpuSurfaceSourceKind`, etc.
- `moui/render/common` imports `wzzc-dev/moui/core`,
  `wzzc-dev/moui/render`, `Milky2018/moon_zeno`, `Milky2018/svg`,
  `moonbitlang/core/encoding/utf8`, `moonbitlang/core/env`. It holds
  shared provider helpers: capabilities fallbacks/report, image
  lifecycle, image placement, SVG import, path-fill tessellation,
  `TextParagraphCache`, `GpuRenderWorker`, provider selection/shell,
  env flags. This is helper code, not contract.
- `moui/render/native_text` imports `moui/core` and `render/common`.
  It defines the native text-engine seam: `NativeTextEngine`,
  `NativePlatformTextProvider`, `NativeTextLayout`, `NativeRasterGlyph`,
  `NativeTextCache`, layout validation. It has **no** engine
  implementations — those live in `moui_text_providers/*`
  (coretext, fontconfig, directwrite, cosmic_text, text_protocol).
- `moui/core/diagnostics` imports nothing. One file:
  `DiagnosticSeverity`, `DiagnosticDomain`, `DiagnosticEvent` types.
- `DrawCommand` is defined in `moui/core/paint.mbt` (28 variants:
  `Clear`, `FillRect`, `StrokeRect`, `FillRoundedRect`,
  `StrokeRoundedRect`, `FillRoundedRectBrush`, `StrokeRoundedRectBrush`,
  `DrawShadow`, `DrawText`, `DrawImage`, clip/transform/opacity/layer/
  filter push-pop pairs, `DrawPath`, `DrawShaderEffect`). The rest of
  the value types it references live in `moui/core`: `Color`, `Rect`
  (`geometry.mbt`), `FontSpec`, `TextRun`, `ImageRun`, `Transform2D`,
  `PathSpec`, `RoundedRect`, `Brush`, `ShadowSpec`, `LayerSpec`,
  `RetainedLayerSpec`, `ShaderEffectSpec`, `FilterEffect`. `moui/core`
  itself has 95 `.mbt` files and is a framework module, not a value-type
  module.
- Current consumers of `moui/render` / `render/common` /
  `render/native_text` (from `moon.pkg` greps, excluding build caches):
  `moui_skia_renderer`, `moui_web_renderer` (+ `canvas2d`),
  `moui_renderer_testkit`, `moui/apphost`, `moui/backend` (test/wbtest
  only), `moui_richtext`, `moui/views/text`,
  `moui/backend/common/image/native`, `moui_text_providers/*` (5),
  `moui_tests/{renderer_contract,tooling,throwaway_renderer,
  text_conformance/native}`, `examples/showcase`.
- `moui_sun` does **not** import `moui/render` at all. Its packages
  import only `moui/core` (accessibility and `input/ime` subpackages)
  and `moui_sun/*`. `moui_sun_renderer` imports `moui/render`,
  `render/common`, `render/native_text`, and `moui/core` from its
  top-level package plus `backend`, `gles`, `vulkan`, `d3d12`,
  `metal`, `gpu_presentation`, `gpu_proof_contract`. The GPU backends
  (`gles`, `vulkan`, `d3d12`, `metal`) are the packages that must be
  able to move into `moui_sun` without `moui`.

## 0.5 Prior art: who owns the render contract?

Mature frameworks do not let the **framework's** draw-command type be
the GPU backend's contract. The contract belongs to a render layer
(or the rendering library itself); the framework is a downstream
consumer that translates its own commands into the render layer's
types. GPU backends depend only on that layer, never on the framework.

- **Skia.** The contract is Skia's own `SkCanvas` / `SkPicture` /
  `SkPaint` / `SkPath`. All GPU backends (Vulkan, Metal, D3D, GL,
  Dawn) live inside the Skia library and depend only on Skia core
  types. Flutter's `DisplayList` and Blink's paint logic are
  translated into `SkCanvas` calls by framework-side adapters; Skia
  never sees framework types.
- **wgpu.** `wgpu-types` / `wgpu-hal` (trait contract) is the neutral
  layer; the Vulkan / Metal / DX12 / GL backends depend only on the
  `hal` contract. `wgpu-core` is the consumer that translates.
- **Qt.** `QRhi` is the render-layer contract; `QRhiVulkan`,
  `QRhiMetal`, … implement it. The Qt Quick scene graph translates
  into `QRhi` calls; backends do not depend on Quick.

Verified against primary sources (2026-12-30), the four named
comparators all use this same shape — a neutral render-layer
command/primitive contract owned below the framework, with backends
consuming only that contract. None uses Shape B (a private
provider IR with a framework-side translation layer):

| Framework | Contract owner | Backends depend on | Framework translation | Separate published crate? |
|---|---|---|---|---|
| **Flutter** | `engine/src/flutter/display_list/display_list.h` — `DisplayList` / `DlOpReceiver` ("persistent sequence of rendering operations", dispatch to an `DlOpReceiver`) | Impeller dispatches `DisplayList` directly to Metal/Vulkan `RenderPass`es; the legacy Skia path goes through `DlSkCanvasDispatcher` → `SkCanvas` | Dart widget framework builds `DisplayList` via `DisplayListBuilder` | No — engine-internal C++ module |
| **GPUI** (Zed) | `crates/gpui/src/scene.rs` — `Scene` + `Primitive` (`Shadow`, `Quad`, `Path`, sprites, `Surface`, `NativeView`), inside the `gpui` crate | Platform windows implement `PlatformWindow::draw(&self, scene: &Scene)` (`platform.rs:1433`); macOS Metal / Windows DirectX / Linux renderers consume only `Scene` | Elements push primitives into the `Scene` during paint | No — `Scene` and the widget API share the `gpui` crate; the boundary is the render layer, not a crate split |
| **MyGo** | `internal/scene/scene.go` — package comment: "the display list the ui package paints a frame into and the renderers draw", `Op`/`Kind` ops (`OpFill`, `OpShadow`, `OpGlyphs`, …) | `internal/gpu/gpu.go` converts `scene` ops to instanced quads; `internal/gpu/{d3d11,metal,vulkan,gl}` and the CPU `internal/raster` consume only `scene` | `ui` package paints frames into `scene.Scene` | No — `internal/` package in the same Go module, unexportable by design |
| **Rune** | `crates/rune-paint` — 128-byte device-pixel `Instance` ABI + `LayerSpec` (no GPU/windowing deps); `crates/rune-gpu` — GPU adapter selection / backend dispatch | `rune-gpu` `Cargo.toml` depends only on `rune-core`, `rune-staging`, `rune-wgsl`, `rune-vk-ffi`, … — never on the `rune` crate; GPU backends (wgpu + native Apple Metal) consume `Instance`s | `crates/rune` owns the element tree / runtime / render pipeline and emits `Vec<Instance>` | **Yes** — `rune-paint` and `rune-gpu` are separate workspace crates, the closest precedent for Shape A |

The contrast with MoUI today is the point: MoUI keeps
`DrawCommand` and its value types in the framework module
(`moui/core`), so GPU backends depend *upward* on the framework —
the reverse of every precedent above. The precedents also do not
require an independently published contract artifact: three of four
keep the contract internal to one crate/module. MoUI's separate
`moui_render_contract` module is a cross-repository adaptation
(`moui_sun` lives in a different repo and cannot see MoUI's
`internal/` packages), not something the precedents mandate.

The MoUI codebase already follows this shape for Skia, measured in
the pinned checkout: `moui_skia` (bindings) imports only
`wzzc-dev/windowing` / `wzzc-dev/window`, never `wzzc-dev/moui`, and
`moui_skia_renderer/renderer_draw_ops.mbt:14` is the translation
layer — one `match command` over `@core.DrawCommand` emitting
`@skia_native.Canvas` calls (`canvas.clear(skia_color(color))`,
`canvas.draw_rect(skia_rect(rect), ...)`) via small conversion
helpers (`skia_color`, `skia_rect`, `skia_matrix`, `skia_path`).
`moui_skia` never sees `DrawCommand`; `moui_skia_renderer` is the
adapter that pays the translation cost, once, for all Skia backends.

Sun's GPU backends do **not** yet have that split. Measured in this
worktree, they interpret `@core.DrawCommand` directly:
`moui_sun_renderer/gles/gles.mbt:184` (`gles_commands_supported`
matches on `Array[@core.DrawCommand]`), `gles/text.mbt:16`,
`gles/image.mbt:48`, `vulkan/presentation.mbt:651`,
`vulkan/image.mbt:48`, `d3d12/presentation.mbt:354,368`. There is no
Sun-owned intermediate IR: `moui_sun_renderer/backend/` defines only
selection/facts types (`SunBackendKind`, `SunBackendSelection`,
`SunHostOs`, `SunBackendFacts`, `SunGpuFallback`). Structurally each
GPU package *is* a `render_command`-style match, but with no binding
layer beneath it — the GPU code itself is the interpreter, so the
`moui/core` dependency is baked into every backend.

Two shapes fit the prior art; this is the decision §6 asks about:

- **Shape A — neutral contract module (this document's Option A).**
  `DrawCommand` and the value types move into
  `moui_render_contract`, owned by the render layer, not the
  framework. `moui` becomes a consumer (`moui/core` re-exports via
  aliases); GPU backends re-point from `moui/core` to the contract
  module and keep their existing `match command` shape. This mirrors
  wgpu-hal / QRhi: the contract is a separate published artifact with
  its own versioning. Cost: the MoUI-first coordinated release in §3.
- **Shape B — Sun-owned neutral IR + renderer-side adapter.**
  `moui_sun` gains its own command IR (e.g. `SunCommand`) and the
  GPU backends are rewritten to match on it; `moui_sun_renderer`
  keeps a `DrawCommand` → `SunCommand` translation layer (the Skia
  `renderer_draw_ops.mbt` pattern, one layer per backend or one
  shared translator). GPU source moves into `moui_sun` with no
  `moui` dependency and no MoUI-repo change. Cost: a new IR plus
  translation and re-validation of every GPU backend's command
  coverage (the `*_commands_supported` gates and `gpu_proof_contract`
  fixtures), and a second command vocabulary to keep in sync with
  `DrawCommand` forever. Sun-side features (e.g. `FilterEffect`,
  `ShaderEffectSpec`) must be represented in the IR from day one or
  the backends silently lose them.

Rule of thumb from the prior art: Shape A when the contract is
already shared by several providers and the framework is the only
thing producing it (true here — `moui` produces `DrawCommand` for
Skia, web, and Sun); Shape B when one provider wants a private
rendering model and is willing to pay for a translation boundary
(Sun's GPU backends are the only ones with this need). Do not copy
`DrawCommand` into `moui_sun` as a private duplicate — that is a
third, worse shape: two command vocabularies with no translation
guarantee.

## 0.6 Multi-renderer coexistence and third-party use

This section designs for three goals at once: MoUI runs several
renderers (Sun, Skia, web) in one app; `moui_skia` / `moui_sun` are
usable by third parties who do not use the MoUI framework; and
third parties can write their own renderer provider. The good news:
the plugin seam already exists — do not design a second one.

### What already exists (verified at `884e892d`)

- `RendererProvider` (`moui/render/provider_contract.mbt`): a
  `struct` with `id`, `descriptor`, `capabilities`, and
  `bind : (HostSurface) -> RendererBindResult` (`Bound` /
  `Rejected`). Registration is explicit, in preference order, by the
  composition root.
- `RendererProviderRegistry` / `resolve_renderer`
  (`moui/render/common/provider_selection.mbt`): bind in order,
  return the first `Bound`; rejected providers must be
  side-effect-free.
- `resolve_renderer_with_plan`
  (`moui/render/common/capability_plan.mbt`): same walk, plus a
  `RendererCapabilityPlan` recording provider ids, the selected id,
  every rejection reason, and the feature report. `apphost`
  surfaces a typed `AppHostRendererBindingFailed` with the rejection
  summary instead of a silent `None`.
- `AppBuilder::render` / `render_all`
  (`moui/apphost/app_builder.mbt`): the app-level composition API,
  with duplicate-id validation and a startup
  `RendererCapabilityPolicy` check (`required_features`,
  `allow_partial`, `fail_on_missing`). The policy validates the
  *registered set*; it does not reorder or gate the bind walk.
- Factories already return provider arrays:
  `moui_skia_renderer::{raster, gpu, from_env}` (`skia-raster`,
  `skia-hybrid`), `moui_web_renderer::from_env` (WebGPU + Canvas2D
  fallback), and `moui_sun_renderer::raster` (one aggregate
  `sun-raster` provider).

### Three layers

1. **Engine libraries (usable without MoUI).** `moui_skia` (pure
   bindings, no `moui` dependency) and `moui_sun` (its
   `graphics`/`text`/`host`/`softbuffer`/`renderer` packages have no
   `moui` dependency). Third parties consume these directly for
   raster/text/host work. `moui_sun` only becomes honest here after
   Option E moves its `accessibility/*` and `input/ime/*` adapters
   out; until then its `moon.mod` still pins `moui@0.11.3`.
2. **Provider adapters (MoUI or any contract host).** One module
   per renderer — `moui_skia_renderer`, `moui_sun_renderer`,
   `moui_web_renderer` — each exporting factory functions that
   return `RendererProvider` values. After Shape A they depend only
   on `moui_render_contract` (+ their engine), never on `moui/core`
   or `moui/render`. Each is published and versioned independently.
   A third-party provider is the same shape: depend on the contract
   module, implement `bind` / `capabilities`, pass
   `moui_renderer_testkit` fixtures, publish with a namespaced id.
3. **Composition root (MoUI framework).** `moui` / `moui/apphost` /
   `moui/backend` depend only on the contract module. They never
   import or embed Skia/Sun. The host registers an ordered
   `Array[RendererProvider]` via `AppBuilder::render_all`; each
   platform entrypoint binds per `HostSurface` through
   `apphost::resolve_renderer_session`. The framework ships **no
   default provider list** — examples and apps state their order
   explicitly, so third parties can replace it wholesale.

### Uniformity at the boundary, not in the lowering

Skia uses a translation layer (Shape B shape: `match DrawCommand`
→ `Skia Canvas` calls); Sun executes `DrawCommand` directly
(Shape A). That is not an inconsistency — it is the standard
answer for a plugin seam. What is uniform is everything the
composition root and the framework see:

- one registration mechanism (`RendererProvider`, ordered list,
  first `Bound` wins);
- one session contract (`RendererSession`: resize / render_frame /
  text_system / drain_events / dispose);
- one input stream (`DrawCommand` in a `RenderFrameSubmission`);
- one descriptor and capability-report format.

What differs is adapter-internal lowering, and it differs for a
structural reason: Skia is an external engine with its own native
canvas API, so translating into it is the only sane option;
Sun's GPU backends are first-party MoonBit code with no external
engine to translate to, so direct execution is the only sane
option. Forcing one lowering style on both — inventing a
`SunCommand` IR for Sun, or reimplementing Skia's GPU backends
against `DrawCommand` — would be the awkward design.

Precedent: Flutter's Impeller consumes `DisplayList` directly
while the legacy Skia path translates it to `SkPicture`, behind
the same rasterizer interface; Slint's software / femtovg / skia
renderers are internally unrelated (software rasterizer, OpenGL
vector, Skia) and all implement one `Renderer` trait.

The real asymmetries to manage are maintenance costs, not
structure: (1) a new `DrawCommand` variant forces Sun's exhaustive
matches to handle it, while the Skia adapter can record an
unsupported-command diagnostic and degrade — the contract
stability policy in §4 must own this; (2) text systems differ
per adapter (Skia shaping vs Sun shaping) — a capability
difference, surfaced through `RendererBackendFeatureCapability`,
not a structural inconsistency.

### Selection policy

- **Auto (default).** Registration order is preference order; the
  first `Bound` wins; rejections are recorded in the capability
  plan for diagnostics. This is the current behavior.
- **Explicit by id.** New policy API (do not reuse
  `RendererSelection` — it is only a `Default` / `Backend` /
  `Family` match helper with `matches_backend`, not a selection
  mechanism): select exactly one provider by stable id; if it
  rejects, fail with a typed binding error naming the id and the
  rejection reason — no silent fall-through to the ordered chain.
- **Capability gating.** New, explicit: filter the ordered list to
  providers whose declared `RendererBackendFeatureCapability`
  satisfies the app's required features at the required status
  *before* binding. `RendererCapabilityPolicy` as it exists only
  validates the registered set at startup; gating the walk is a
  distinct, testable step. Until it lands, required-feature
  enforcement is startup-only and a lower-capability provider may
  still bind first if it is earlier in the list.
- **Per-surface / per-window.** Binding is already per
  `HostSurface`, so different windows can legitimately land on
  different providers through the same ordered list. What does not
  exist yet: `WindowOpenRequest` carries only
  `title` / `scene` / `metrics` / `primary` — no provider
  preference. Adding `provider_id : String?` (or a
  `RendererSelection`-style field) to `WindowOpenRequest` and
  threading it into the entrypoint bind call is a separate,
  independently shippable increment; do not claim it today.

### Provider granularity fix (required before coexistence)

`moui_sun_renderer::raster()` is documented as negotiating Metal,
then D3D12, then Vulkan, then GLES, then CPU — but it exposes a
single id `sun-raster` with descriptor `SunRasterNative` and
description "CPU raster renderer". Capability planning and
diagnostics therefore cannot say what actually bound. Fix one of
two ways: (a) split into stable per-backend providers
(`sun-metal`, `sun-d3d12`, `sun-vulkan`, `sun-gles`,
`sun-raster`) with accurate descriptors/capabilities, keeping
`raster()` as a convenience that returns the ordered array;
(b) keep one provider but make its descriptor/capabilities dynamic
and report the actually-selected backend in the session. Option
(a) is preferred: it matches Skia's `skia-raster` / `skia-hybrid`
split and lets the ordered-list machinery express fallback
instead of hiding it inside one `bind`. The same rule applies to
future third-party providers: one id, one descriptor, one honest
capability report.

### Third-party publishing contract

- `wzzc-dev/moui_render_contract` is the only contract artifact;
  `DrawCommand` and value types live there and nowhere else.
- Engine modules (`moui_skia`, `moui_sun`) and adapter modules
  (`*_renderer`) are published separately with independent
  versions; an adapter pins a minimum contract version, not a
  framework version.
- Two documented consumer entry points: (1) engine-only use —
  depend on `moui_skia` or `moui_sun` alone; (2) provider use —
  depend on the contract module plus the adapter, register the
  provider with any composition root that accepts
  `RendererProvider`s (MoUI's `AppBuilder` is one example, not the
  only one).
- `moui_renderer_testkit` is the conformance gate for new
  providers; a provider that does not pass its fixtures is not
  mergeable into the MoUI repo and should not be advertised as
  contract-compatible.

### Is this three-layer shape common?

Yes — it is the dominant shape among mature UI frameworks, though
the middle layer's openness varies. Verified against primary
sources (2026-12-30):

| Framework | Core / contract layer | Renderer / adapter layer | Composition / selection | Third parties can implement? |
|---|---|---|---|---|
| **Slint** | `i-slint-core` (scene items, `Renderer` trait in `internal/core/renderer.rs`) | `i-slint-renderer-{software, femtovg, skia}` (separate crates, same workspace) | `i-slint-backend-{winit, qt, linuxkms}` + `backend-selector` picks by cargo feature and `SLINT_BACKEND` env var | **No** — the `Renderer` trait is sealed (`RendererSealed`, "you are not expected to implement this trait yourself") |
| **Iced** | `iced_core` (`Renderer` trait in `core/src/renderer.rs`: `fill_quad`, `start_layer`, …) | `iced_wgpu`, `iced_vello_cpu` (separate crates) | `iced_renderer` re-exports a `Renderer` type alias chosen by cargo feature (`wgpu` / `vello-cpu`); fallback renderer when both are on | Yes, in principle — `Renderer` is a public, unsealed trait; in practice the surface is large |
| **Tauri / Wry** | Tauri core (app, IPC, plugins) | `wry` — separate, standalone crate (WebView2 / WKWebView / WebKitGTK) | App chooses `wry` as a dependency; no runtime selection | n/a — `wry` is a library, not a plugin seam |
| **Flutter / GPUI / MyGo / Rune** | See §0.5: engine-internal contract (DisplayList / `Scene` / `scene` / `Instance`) | Backends inside the engine or workspace crates | Feature / platform dispatch, not a runtime registry | No — contracts are internal |

Two observations matter for MoUI:

- **The split itself is uncontroversial.** Every framework above
  keeps the render contract below the app framework and the
  backends in separate crates/modules. MoUI's current state
  (`DrawCommand` in `moui/core`, GPU backends importing it) is the
  outlier, not the norm.
- **Openness is the differentiator.** Slint deliberately seals the
  renderer trait; Iced leaves it open but large; MoUI's
  `RendererProvider` (id/descriptor/capabilities/bind) is an
  intentionally *open* seam — smaller than Iced's primitive-level
  trait and unsealed, so third-party providers are first-class.
  That is a legitimate design choice, but it obligates MoUI to
  maintain the conformance gate (`moui_renderer_testkit`) and id
  namespacing, which Slint avoids by sealing.

Selection mechanisms also differ: Slint and Iced choose at
**compile time** (cargo feature / env var), which costs nothing at
runtime and keeps unused backends out of the binary. MoUI's
ordered-list runtime binding costs a probe per candidate per
surface at bind time only (see "Performance" below) and buys
runtime fallback (GPU probe fails → CPU) that compile-time
selection cannot express. That trade is worth keeping; do not
"fix" it into a feature-flag-only model.

### Trade-offs and performance

The three layers are an organization and publication split, not a
runtime layering. MoonBit packages are statically compiled and
linked; splitting engine / adapter / composition-root modules does
not insert a call layer into the frame path. Verified against the
current code: the frame path is `RendererSession.render_frame_fn`
(a closure stored on the session, invoked directly by
`moui/backend/common/window_host_workflows.mbt`) — provider
registration, `resolve_renderer_with_plan`, and capability-plan
aggregation all happen at bind time (startup / window creation),
once per `HostSurface`. A provider lookup or capability check must
never be added to the render loop; per-window selection, when it
lands, resolves once at window creation and caches the session.

- **Shape A has no structural per-frame cost.** GPU backends keep
  their `match command` over `DrawCommand`; the only change is the
  import source (`moui/core` → contract module). Bind-time cost is
  unchanged: probe work (e.g. Sun's Vulkan/GLES/D3D12 probes inside
  `bind`) is paid once per surface, not per frame.
- **Shape B is the only shape with a real per-frame cost** — a
  `DrawCommand` → `SunCommand` translation pass, IR allocation/copy,
  and re-validation of every backend's command coverage. No
  precedent framework pays it; do not select Shape B on a
  performance assumption.
- **What actually decides frame performance is the backend itself**
  (Skia/Sun draw, text, compositing), not the module boundaries.
  Any performance claim for this design should be measured as
  bind-time (probe + capability plan) versus frame-time baselines
  before and after, not asserted from structure alone.

### Sequencing

Option E (decouple `moui_sun`) first — it is this repo's work and
unblocks "engine usable without MoUI". Then Shape A (contract
module, MoUI-first) — it unblocks independent adapter publishing
and third-party providers. Provider granularity and explicit
selection are adapter/apphost increments on top of either, and
can ship before or after the contract extraction as long as the
Sun descriptor mismatch is fixed in the same PR that adds a second
renderer to any shared example.

## 1. Package layout options

### Option A (recommended): one new module, subpackages inside

New MoonBit module `wzzc-dev/moui_render_contract` in the **MoUI
repository** (added to `moon.work`), containing:

```
moui_render_contract/
  moon.mod                  # name = "wzzc-dev/moui_render_contract"
  value_types/              # NEW: DrawCommand + full core value/carrier closure
                            # (paint, geometry slice, gradient, frame/damage,
                            #  platform placement, semantics, text layout,
                            #  surface metrics, task scope)
  unicode/                  # NEW: moui/core/unicode grapheme tables + wrappers
  contract/                 # old moui/render (10 non-test files)
  common/                   # old moui/render/common (22 non-test files)
  native_text/              # old moui/render/native_text (3 non-test files)
  diagnostics/              # old moui/core/diagnostics (1 file)
```

Import paths become `wzzc-dev/moui_render_contract/contract`,
`.../common`, `.../native_text`, `.../diagnostics`, `.../unicode`,
and `.../value_types`.

Why one module: MoUI already ships as many independent `moon.mod`
modules from one repo (`moui`, `moui_skia_renderer`,
`moui_web_renderer`, `moui_renderer_testkit`, …). A single contract
module keeps one version, one publish step, and no cross-module version
interlock inside the extraction itself. The `common` and `native_text`
packages are not independent versioning units — `native_text` depends
on `common`, `common` depends on `contract` — so splitting them into
separate modules buys nothing and multiplies release coordination.

### Option F (defer extraction): engines independent, adapters pin `moui`

Skip the contract module entirely. `moui_sun` becomes moui-free via
Option E; `moui_sun_renderer` keeps pinning `wzzc-dev/moui@0.11.3`
and imports `moui/core`, `moui/core/diagnostics`, `moui/render`,
`moui/render/common`, and `moui/render/native_text` — note this is
not "only `moui/core`": the provider seam (`RendererProvider`,
`RendererSession`) lives in `moui/render`, and `DrawCommand` /
value types live in `moui/core`, so the adapter depends on the
whole `wzzc-dev/moui` module.

This is sufficient for the three-layer goals *as stated*:
multi-renderer coexistence already works on `moui@0.11.3` (ordered
`RendererProvider` registration via `AppBuilder::render_all`), and
the engine layer is independently usable. It is a legitimate
Phase 1 — cheaper than Option A, no MoUI-repo change — with four
structural costs the owner must accept explicitly:

1. **Adapter/framework version lockstep.** `moui_sun_renderer`
   pins `wzzc-dev/moui@X`; every framework bump that touches
   `moui/core` or `moui/render` forces a synchronized adapter
   release. The "adapters publish independently" goal from §0.6
   is lost. (Whether Mooncakes allows an app to resolve two
   versions of one module must be verified before relying on a
   skew workaround; do not assume.)
2. **Third-party provider consumers pull the whole `moui`
   module** (including its prebuild), not a small contract
   artifact. Engine-only use (`moui_sun`, `moui_skia`) stays
   clean; provider use against a non-MoUI host does not.
3. **GPU backend source stays in `moui_sun_renderer`, not in `moui_sun`.**
   The four GPU packages already live in `moui_sun_renderer`,
   alongside the CPU connector (`renderer_commands.mbt`); the
   `moui_sun` engine has no GPU package. Moving GPU source into
   `moui_sun` requires Shape A with the full closure + helper-package
   split, or Shape B (Sun-owned GPU IR + translation kept in
   `moui_sun_renderer`, 20–30+ d). The `DrawCommand` match arms cannot
   be peeled off alone (§1). Option F alone does not do it.
4. **No contract-only release cadence.** Breaking changes to
   `DrawCommand` / `RendererProvider` ride the framework's
   semver; there is no "bump the contract without touching the
   framework" path.

Convert from F to Shape A when any trigger fires: a third-party
host wants provider use without depending on `moui`; an adapter
needs to release on a cadence decoupled from the framework; or
GPU backend source must move into `moui_sun`. Performance is
unaffected either way (bind-time only, §0.6).

### Option B: four independent modules

`moui_render_contract`, `moui_render_common`, `moui_render_native_text`,
`moui_diagnostics` as separate `moon.mod`s, with a version matrix
(`native_text` pins `common` >= X, `common` pins `contract` >= Y).
More Mooncakes publish events per release, more consumer pin churn,
and no stability benefit while all four are still developed in lockstep
in one repo. Reconsider only if `common` or `native_text` later needs
to evolve on an independent cadence.

### Option C: keep `common`/`native_text` in `moui`, extract only `contract`

Rejected: `contract` and `common` currently form a cycle-ish pair
(`common` imports `contract`; `render` tests import `common`), and
GPU backends import `common` and `native_text` directly
(`gles`, `vulkan`, `d3d12`, `metal`). Extracting only `contract` does
not unblock moving the GPU backends into `moui_sun`.

### Option E (skia-style split, this repo only): move the MoUI-facing
adapters out of `moui_sun`, no contract extraction

Verified against the `moui_skia` precedent: `moui_skia` is a pure
binding module (`moon.mod` imports only `wzzc-dev/windowing` and
`wzzc-dev/window`, never `wzzc-dev/moui`), but `moui_skia_renderer`
still imports `moui/core`, `moui/core/diagnostics`, `moui/render`,
`moui/render/common`. The skia pattern isolates the **engine layer**,
not the provider layer. The same split is already almost true for
Sun, measured in this worktree:

- `moui_sun/graphics`, `moui_sun/text`, `moui_sun/host`,
  `moui_sun/renderer`, `moui_sun/softbuffer` import **no**
  `wzzc-dev/moui/*` at all and do not import `accessibility` or
  `input/ime` (grep over their `moon.pkg` files: empty).
- The only `moui/core` consumers inside `moui_sun` are 11 packages:
  `accessibility` (+ `host_engine`, `ios`, `linux`, `macos`,
  `windows`) and `input/ime` (+ `host_engine`, `linux`, `macos`,
  `windows`). They use only four `moui/core` types: `Rect`, `Point`,
  `TextRange`, `TextParagraphLayoutResult` (plus `Rect::new` /
  `Point::new` constructors in tests). All are `native`-only, the
  same `supported_targets` as `moui_sun_renderer`'s packages.

So Option E is: move `accessibility/*` and `input/ime/*` out of
`moui_sun` into `moui_sun_renderer` (or a new adapter module, e.g.
`wzzc-dev/moui_sun_render`), keep the `wzzc-dev/moui@0.11.3` pin in
that module only, and drop `wzzc-dev/moui` from `moui_sun`'s
`moon.mod`. Result: `moui_sun` is moui-free **today, without any
MoUI-repo change** — the same guarantee `moui_skia` gives. The
adapter packages must keep importing real `moui/core` types; do not
copy `Rect`/`TextRange` into `moui_sun` as private duplicates, or
IME/a11y data can no longer round-trip with the MoUI apphost.

What Option E does **not** do: it leaves every GPU backend in
`moui_sun_renderer` importing `moui/core` / `moui/render`. Measured
usage is deep, not glue: `vulkan` alone has 58 `DrawCommand`,
47 `Color`, 22 `FilterEffect` references; `metal` has 39
`DrawCommand`, 33 `HostImageSource`, 21 `RendererFeature`; `gles`,
`d3d12` are similar. These are the command-execution cores, not a
thin translation layer that can be peeled off cheaply. Moving GPU
backend *source* into `moui_sun` still requires either Option A
(provider-neutral contract) or a Sun-owned neutral IR with the
`DrawCommand` → Sun-IR translation living in `moui_sun_renderer`.

Scope statement for Option E: it guarantees "`moui_sun` (engine) does
not depend on MoUI". It does not guarantee "`moui_sun_renderer` does
not depend on MoUI" or "GPU backends live in `moui_sun`". If the
owner's goal is only the first, Option E is the cheapest correct
move (1–2 days: package moves + import re-points + `moon.mod` pin
removal + a CI grep asserting no `wzzc-dev/moui` in `moui_sun`). If
the goal includes GPU backends inside `moui_sun`, Option E is a
preliminary step, not a replacement for Option A. Option E and
Option A compose: do E first (no MoUI coordination), then A moves
the renderer module's `moui` imports to `moui_render_contract`.

### What goes where (Option A)

| Source | Destination | Notes |
|---|---|---|
| `moui/render/*` (non-test) | `moui_render_contract/contract` | Provider contract only. Tests move with it. |
| `moui/render/common/*` | `moui_render_contract/common` | Helper code. Needs `Milky2018/moon_zeno`, `Milky2018/svg` declared in the new module's `moon.mod`. |
| `moui/render/native_text/*` | `moui_render_contract/native_text` | Engine **seam** only. Engine implementations stay in `moui_text_providers/*` (see §4). |
| `moui/core/diagnostics/*` | `moui_render_contract/diagnostics` | Zero-dependency leaf; move as-is. |
| `moui/core/paint.mbt` (804 lines; 27 public types incl. `DrawCommand`, `Brush`, `PathSpec`, `LayerSpec`, `RetainedLayerSpec`, `FilterEffect`, `ShaderEffectSpec`, `Transform2D`) | `moui_render_contract/value_types` | Whole file. Pure data + constructors; `clamp_double` moves with it. |
| `moui/core/geometry.mbt` (410 lines; `Point`, `Size`, `Rect`, `Insets`, `Constraints`, `Axis` + clamp helpers) | `moui_render_contract/value_types` | Move whole file: `Rect`/`Size` methods take `Insets`/`Constraints`, so splitting types from methods would break aliases. All six are pure values. |
| `moui/core/gradient.mbt` (`GradientStop`, `GradientAxis`, `StopsGradientSpec`) | `moui_render_contract/value_types` | Gradient axes (`LinearAxis`, `RadialAxis`, `ConicAxis`) are direct contract references. |
| `moui/core/damage.mbt` (`DamageRegion`, `DrawFrame`) | `moui_render_contract/value_types` | `DrawFrame` is the payload carried by `RenderFrameSubmission`; pulls placement, semantics, `Rect`, `Color`. |
| `moui/core/web_view.mbt` (`PlatformViewPlacement`, `PlatformViewProperty`, `PlatformViewEvent`) | `moui_render_contract/value_types` | Whole file; `PlatformViewEvent` is unused by contract but moving the 94-line file avoids splitting it. |
| `moui/core/semantics.mbt` (22 public types incl. `SemanticsFramePayload`, `SemanticsNode` tree, actions) | `moui_render_contract/value_types` | Carrier + committed tree. Pure data but sizeable; `SemanticsAction.SetSelection` / numeric selection pull `TextRange`. |
| `moui/core/text_layout.mbt` (8 public types incl. `TextSystem`, `TextLayoutInput/Result`, paragraph results) | `moui_render_contract/value_types` | `TextSystem::fallback()` and paragraph helper methods need grapheme types. |
| `moui/core/surface_metrics.mbt` (`SurfaceMetrics`) | `moui_render_contract/value_types` | Already documented as the neutral contract shared by window backends and renderers. |
| `moui/core/task_scope.mbt` (`TaskScope`, `CancelToken`) | `moui_render_contract/value_types` | Needed by `common/gpu_render_worker.mbt`; pure data. |
| `moui/core/unicode/grapheme_cluster.mbt`, `grapheme_data.mbt` (593 + 1,402 lines incl. tables) + `moui/core/text_grapheme_aliases.mbt` wrappers | `moui_render_contract/unicode` | Imports only `moonbitlang/core/encoding/utf8`; used by text layout helpers and contract grapheme APIs. |
| `ImageFit` (`view_style.mbt:108`), `LayoutDirection` (`theme.mbt:177`), `TextRange` (`event.mbt:98`) | `moui_render_contract/value_types` | Extract the single definitions; rest of those files stays framework; aliases in `moui/core`. |

### Do the `moui/core` value types move, or stay? The full closure must move

**Measured coupling is wider than the paint list.** At `884e892d`,
the three contract packages (`moui/render`,
`moui/render/common`, `moui/render/native_text`) reference **28
distinct `@core.*` types in non-test code**: `Point`, `Rect`, `Size`,
`Color`, `DrawCommand`, `Brush`, `PathSpec`, `PathVerb`,
`RoundedRect`, `ShadowSpec`, `ShaderEffectSpec`, `FontSpec`,
`FontFamily`, `TextRun`, `ImageFit`, `LinearAxis`, `RadialAxis`,
`ConicAxis`, `SurfaceMetrics`, `TextSystem`, `TextLayoutInput`,
`TextLayoutResult`, `TextParagraphLayoutResult`,
`TextGraphemeBoundaries`, `DamageRegion`, `DrawFrame`, `TaskScope`,
`CancelToken`. Tests add more: `FilterEffect`, `LayerSpec`,
`RetainedLayerSpec`, `Transform2D`, and constructor references such
as `@core.PushFilter`, `PopClip`, `PopPathClip`, `PushLayer`,
`PushPathClip`, `PushTransform`.

Those 28 are not leaves: their fields and methods pull a closure
through roughly ten `moui/core` files plus the grapheme tables:

| Core source | Non-test lines | Public types | Pulled by |
|---|---|---|---|
| `paint.mbt` | 804 | 27 | `DrawCommand` and every paint variant/type; `clamp_double` moves too |
| `geometry.mbt` | 410 | 6 | fields/methods of paint/text/semantics; `Rect`/`Size` methods take `Insets`/`Constraints`, so the whole file moves |
| `gradient.mbt` | 288 | 3 | gradient axes/specs in `Brush` |
| `damage.mbt` | 324 | 2 | `RenderFrameSubmission.frame : DrawFrame`; `DamageRegion` |
| `web_view.mbt` | 94 | 3 | `DrawFrame.platform_views`; whole file moves to avoid splitting |
| `semantics.mbt` | 560 | 22 | `DrawFrame.semantics : SemanticsFramePayload` → `SemanticsNode` tree; actions pull `TextRange` |
| `text_layout.mbt` | 760 | 8 | `TextSystem`, `TextLayoutInput/Result`, paragraph results |
| `surface_metrics.mbt` | 70 | 1 | `HostSurface`, `RendererDescriptor`, backend resize |
| `task_scope.mbt` | 74 | 2 | `common/gpu_render_worker.mbt` cancellation |
| `unicode/grapheme_cluster.mbt` + `grapheme_data.mbt`; `text_grapheme_aliases.mbt` wrappers | 593 + 1,402 (+61) | 2 public + tables | `TextGraphemeBoundaries`, `normalize_grapheme_range`, caret/selection helpers |
| extracted slices: `ImageFit` (`view_style.mbt:108`), `LayoutDirection` (`theme.mbt:177`), `TextRange` (`event.mbt:98`) | small | 3 | `TextRun`/`TextLayoutInput` fields, semantics payload |

Total: roughly **5,440 non-test lines** in the moved files (plus the
three extracted slices), **~79 public types** (paint 27, geometry 6,
semantics 22, text layout 8, plus the smaller groups), plus private
helpers and grapheme tables. These are grep/definition counts; Phase 0
must confirm the exact closure and check no moved file still calls
framework services.

**Consequence:** leaving any one of these in `moui/core` — for
example `SurfaceMetrics`, `TextSystem`, `DamageRegion`, `TaskScope`,
`TextGraphemeBoundaries`, or `PlatformViewPlacement` — keeps
`wzzc-dev/moui/core` in the contract's imports, and therefore the
whole `wzzc-dev/moui` module in every provider's module graph. The
Option A list as written before this revision (14 paint types) was
incomplete and would not have decoupled providers.

**Rework 1 — move the full closure (recommended).** Move the files
listed in "What goes where" into `value_types` and `unicode`; extract
`ImageFit`, `LayoutDirection`, `TextRange`; re-point `contract`,
`common`, `native_text` and GPU packages to the new packages. Cost:
the contract module now owns much of `moui/core`'s data model —
including the accessibility carrier (`SemanticsFramePayload`) and
text-layout seam — and `moui/core` depends on the contract module
(through aliases). Blast radius is larger than paint-only, but the
dependency direction becomes clean: framework → contract, never
contract → framework.

**Rework 2 — reshape the seam instead of moving the closure.** Only
if the owner refuses to put semantics/text/unicode into the contract:
replace framework-owned types in contract signatures with neutral
seams (e.g. a neutral `RenderFrame` carrying commands/placements/
damage/clear, with `moui/core` adapting `DrawFrame`; a neutral text
seam replacing `@core.TextSystem`; a cancellation interface replacing
`TaskScope`/`CancelToken`; semantics either carried opaquely or
handled by a separate non-pixel renderer path). This breaks
`RendererSession`/provider signatures and `render/common`, requires
the framework to adapt every frame (potential per-frame copy/allocation
if `DrawFrame` → neutral frame conversion is not aliased), and does not
reduce total effort. Do not choose it unless the owner explicitly
wants semantics/text out of the contract artifact.

**Compatibility shim:** `moui/core` re-exports the moved types with
`pub type` aliases so existing `wzzc-dev/moui/core` consumers
(`moui_sun_renderer/accessibility`, `moui_sun_renderer/input/ime`, MoUI internals) keep
compiling without import changes. **Open verification item:** MoonBit
`pub type` alias re-export semantics for enum/struct constructors and
pattern matching across packages — not just `DrawCommand::Clear(...)`
but also the variant constructors used by `common` tests
(`@core.PushFilter`, `@core.PopClip`, `@core.PushLayer`, ...) and
struct constructors (`Rect::new`, `Point::new`) — must be proven with
a small spike before Phase 1 (§5). If aliases cannot preserve
constructor syntax, the clean fallback is a breaking import-path
change: re-point all consumers to the contract module (MoUI 0.12 is
already breaking). Do **not** keep definitions in `moui/core` with a
wrapper package importing core — that reintroduces the coupling and
blocks the GPU-backend move.

**Option D (contingency):** split `moui/core` itself into a
`moui_core_values` module + a thinner `moui/core`. Same closure move,
larger module coordination (95 top-level `.mbt` files, framework-wide);
only consider if `pub type` aliases cannot work and the contract module
must stay as a separate artifact.

`moui/core` after extraction keeps framework services: view protocol
and `ViewStyle`, animation, theme, state, runtime damage accumulation,
events/host plumbing, and anything that imports non-value-type core
internals. Layout value types (`Insets`, `Constraints`, `Axis`) are
moved with geometry and re-exported via aliases.

### GPU backends and the `moui_sun_renderer` connector

Measured layout in this worktree (`0.12.0`):

- GPU packages `gles`, `vulkan`, `d3d12`, `metal` are already in
  `moui_sun_renderer`, not in `moui_sun`. `moui_sun` has no GPU
  package: `graphics`, `text`, `host`, `renderer`, `softbuffer` are
  moui-free, and the only `moui/core` consumers inside `moui_sun` are
  the 11 `accessibility/*` and `input/ime/*` packages (Option E).
- `moui_sun_renderer` imports five MouI packages (`core`,
  `core/diagnostics`, `render`, `render/common`, `render/native_text`)
  — the whole `wzzc-dev/moui@0.11.3` module. Eight packages in the
  module import the MoUI framework: the top-level package,
  `backend`, `gpu_presentation`, `gpu_proof_contract`, and the four
  GPU packages. `moui_sun_renderer/web` imports only `moui_sun/*`
  engine packages (wasm-gc Sun CPU surface), no MouI.
- The CPU connector precedent exists: top-level
  `renderer_commands.mbt` matches `@core.DrawCommand` and calls the
  `@sun_graphics.Canvas` API of `moui_sun`; the binding layer uses
  `@sun_renderer`, `@sun_text`, `@sun_text_native`. That is a thin
  adapter between the framework command stream and the engine API.
- GPU packages do **not** call `@sun_graphics.Canvas`. Their
  `match command` arms are GPU-specific lowering:
  - `metal_geometry.mbt` (943 lines) `build_metal_range` turns the
    `@core.DrawCommand` stream into `MetalFrameGeometry` vertex/
    item/shape/layer buffers consumed by native `metal_renderer.mm`;
    helpers in `metal_geometry_scopes.mbt` (553 lines),
    `metal_geometry_wire.mbt` (773 lines), `visual_wire.mbt` (301),
    `text_wire.mbt` (150).
  - `gles.mbt` (425 lines) + `presentation.mbt` (911);
    `vulkan.mbt` (479) + `presentation.mbt` (1251) + `timing.mbt`
    (571); `d3d12.mbt` (434) + `presentation.mbt` (894).
  - Capability gates operate on full commands/frames:
    `gles_commands_supported(Array[@core.DrawCommand])`,
    `gles_frame_supported(@core.DrawFrame)`,
    `gles_brush_supported(@core.Brush)`; the other backends have
    analogous gates.
  - Text uses `@native_text.NativeTextCache`/glyph atlases; images use
    `@render.HostImageSource` and image caches; retained layers, pass
    pools, recovery, and capability rows use contract types.
  - `gpu_presentation` is not a general render IR: `GpuPresentationCommand`
    has four variants (`Clear`, `FillRect`, `FillRoundedRect`,
    `FillLinearGradient`) for native-window presentation only.
  - All four GPU packages import `moui/core`, `moui/render`,
    `moui/render/common`, `moui/render/native_text`,
    `moui_sun_renderer/backend`, `gpu_presentation`,
    `gpu_proof_contract` (gles/vulkan/d3d12 also `metal`), and carry
    native stubs (`native/sun_*.c`, `metal_renderer.mm`, ...).
  - `backend` is the MouI-facing seam `SunBackend` over
    `@core.DrawFrame`, `@core.SurfaceMetrics`,
    `@render.RenderFrameResult`; `gpu_proof_contract` imports
    `@core`, `@sun_graphics.Pixmap`, and `mizchi/image`.

**Can the `DrawCommand` match move to `moui_sun_renderer`?** It is
already physically there, and `moui_sun_renderer` is already the
MouI↔engine connector for the CPU path. But it cannot be peeled out
as a standalone translation while leaving GPU packages untouched:
the match arms *are* the GPU execution/wire-lowering core. There are
two distinct ways to relocate GPU source into a MouI-free `moui_sun`:
Shape A re-points the GPU packages' existing `match DrawCommand`
lowering at the neutral contract module (match stays in the GPU
packages); Shape B keeps only a `DrawCommand`→Sun-IR **translation**
in `moui_sun_renderer` and rewrites the GPU packages in `moui_sun` to
match Sun-owned IR. If the owner's description is "the match lives in
`moui_sun_renderer`, and `moui_sun_renderer` connects `moui_sun` and
`moui`", that is Shape B:

1. Add a MouI-free Sun GPU seam in `moui_sun`: Sun-owned command/frame
   IR (clear/fill/stroke/clip/transform/opacity/path/shadow/layer/
   filter/text/image ...), text/image resource seams, capability and
   native-surface presentation interfaces. (Alternative: expose GPU
   backends behind `@sun_graphics.Canvas` and translate to Canvas calls
   in the adapter; still a large implementation because current GPU
   packages do wire lowering + native presentation, not Canvas.)
2. Keep the `DrawCommand`→Sun-IR translation in
   `moui_sun_renderer`: convert `@core.DrawCommand`/`@core.DrawFrame`,
   resolve text (`@core.TextSystem`/`@native_text`) and images
   (`HostImageSource`), keep provider binding/capability policy/proof
   fixtures. This is the connector the owner describes.
3. Move GPU packages and native stubs/build wiring into `moui_sun` (or
   a MouI-free GPU module); rewrite command walkers and capabilities to
   match Sun IR; remove `@core`/`@render` imports.
4. Split/move helper packages to avoid a module cycle: GPU packages
   import `moui_sun_renderer/{backend,gpu_presentation,
   gpu_proof_contract}`. If GPU packages live in `moui_sun` while the
   helpers stay in `moui_sun_renderer` (which depends on `moui_sun`),
   the graph becomes cyclic. Neutral parts (`SunBackend` trait,
   presentation handles, engine-facing proof fixtures) must move into
   `moui_sun`/contract, or MouI-facing parts stay in the adapter and
   GPU packages stop importing them.

This is not a cheap relocation. It rewrites four backends, introduces
a second command vocabulary that must track `DrawCommand` forever,
re-validates capability gates/proof fixtures, moves wire lowering and
native stubs, and needs new text/image seams. Rough estimate:
**20–30+ person-days** (excluding ongoing dual-IR maintenance).
Shape A (full contract closure) is cheaper (§5) and keeps the existing
`match DrawCommand` shape; its remaining relocation work is moving
packages + helper packages + native build wiring, not rewriting the
lowering code.

| Path | GPU source location | `moui_sun` moui-free | Provider dependency | Approx. effort / notes |
|---|---|---|---|---|
| Option F + E | `moui_sun_renderer` (today) | yes (after E) | pins whole `wzzc-dev/moui` | cheap; no GPU in `moui_sun`, no provider-neutral contract |
| Shape A + full closure | can move GPU packages into `moui_sun` (helpers split) | yes | contract module only, no `wzzc-dev/moui` | ~15–25 d; needs MoUI repo/contract; keeps `DrawCommand` match |
| Shape B | GPU packages in `moui_sun` match Sun IR | yes | adapter in `moui_sun_renderer` still pins `moui` (or contract) | ~20–30+ d; no MoUI repo change; dual IR forever |
| Wire-boundary split | engine/native GPU layer in `moui_sun`; lowering/provider in `moui_sun_renderer` | yes (after E) | adapter pins `moui`/contract; engine moui-free | partial relocation; one lowering pass preserved; native sources/build wiring move, core-dependent lowering stays adapter |

### Wire-boundary split (partial GPU relocation, no contract extraction)

This is a third option, distinct from Shape A and Shape B, and the only
one that can move GPU *engine* code into `moui_sun` without either a
MoUI-repo contract extraction or a Sun IR rewrite. The split point is
the wire-buffer boundary that already exists inside the GPU packages:
`gles_draw_with_context` (`gles.mbt:298`) gates `DrawCommand`, calls
`@metal.sun_visual_wire_geometry` (line 309), then
`gles_draw_geometry_with_context` (line 238) dispatches vertex/item/
shape/layer `Bytes` to raw FFI; Metal builds `MetalFrameGeometry`
(`metal_geometry.mbt:943`) and native `metal_renderer.mm` consumes the
buffers. The native renderer already executes *wire bytes*, not
commands.

- **Engine side (`moui_sun`, MoUI-free):** native `.c/.mm/.m/.h`,
  shaders, raw device/context/pipeline/upload/present/probe FFI and
  MoonBit wrappers whose signatures use handles, `Bytes`, `Int32`,
  `Double` or engine-owned wire types; wire-format codec/buffer API;
  native stubs and `build.mbtx`/`link_configs`; pure presentation
  contract types (if split from `gpu_presentation` controller). The
  engine accepts already-built wire/atlas/texture bytes and presents;
  it never sees `DrawCommand`, `@core`, `@render`, `@native_text`, or a
  Sun command IR.
- **Adapter side (`moui_sun_renderer`, MoUI-dependent):**
  `match DrawCommand`/`DrawFrame` and capability gates; geometry/wire
  walkers (`metal_geometry.mbt` 943, `metal_geometry_scopes.mbt` 553,
  `metal_geometry_wire.mbt` 773, `visual_wire.mbt` 301,
  `text_wire.mbt` 150; and `gles`/`vulkan`/`d3d12` equivalents);
  text/image resolution via `@native_text`/`@render.HostImageSource`;
  provider/session/`SunBackend` glue; presentation
  controller/fallback; proof fixtures; tests/wbtest.
- **Cycle rule:** engine packages cannot import
  `moui_sun_renderer/{backend,gpu_presentation,gpu_proof_contract,metal}`
  (the renderer module depends on `moui_sun`). The pure presentation
  contract or wire definitions may move into `moui_sun`; the
  core-dependent lowering helpers stay adapter-side.
- **Prerequisite:** `moui_sun/moon.mod` currently pins
  `wzzc-dev/moui@0.11.3`; Option E must drop it before engine GPU
  packages live there, or the module dependency still pulls the
  framework.
- **Performance:** this preserves the current one-pass lowering.
  Adapter builds wire once; engine receives wire `Bytes` and handles
  and does the unchanged native upload/draw/present. No command
  translation, no IR allocation, no Canvas, no per-command cross-module
  calls, no extra copy if `Bytes` are passed by reference. The hot
  geometry walker and native renderer remain untouched; verify frame
  baselines. It is a partial relocation: native sources (~20k lines
  across the four backends) and pure engine wrappers move, but the
  core-dependent geometry/lowering stays in the adapter. Moving the
  lowering itself needs Shape A (contract; no translation) or Shape B
  (Sun IR; translation cost).

## 2. Dependency graph before / after

### Before (0.11.3)

```
moui/core ──> moui/core/diagnostics (leaf, inside moui module)
moui/render ──> moui/core, moui/core/diagnostics
moui/render/common ──> moui/core, moui/render, moon_zeno, svg
moui/render/native_text ──> moui/core, moui/render/common
moui/apphost ──> moui/render, moui/render/common, moui/core, ...
moui/backend ──> moui/render (test/wbtest only)
moui_skia_renderer ──> moui/{core,render,render/common,core/diagnostics}
moui_web_renderer (+canvas2d) ──> moui/{core,render,render/common}
moui_renderer_testkit ──> moui/{core,render}
moui_text_providers/* ──> moui/render/native_text
moui_richtext, moui/views/text, moui_tests/* ──> moui/{core,render,...}

moui_sun ──> moui@0.11.3 (only moui/core, via accessibility + input/ime)
moui_sun_renderer ──> moui@0.11.3 (core, render, render/common,
                                    render/native_text)
                     ──> moui_sun@0.12.0
```

### After (target state)

```
moui_render_contract (new module, MoUI repo)
  diagnostics      ──> (nothing)
  unicode          ──> moonbitlang/core/encoding/utf8 (grapheme tables)
  value_types      ──> unicode
  contract         ──> value_types, diagnostics
  common           ──> value_types, contract, moon_zeno, svg
  native_text      ──> value_types, common

moui (framework)
  core             ──> moui_render_contract/{value_types, unicode}
                       (pub type aliases for moved closure)
  apphost          ──> moui_render_contract/{contract, common, diagnostics}
  backend          ──> moui_render_contract/contract (test/wbtest)
  richtext, views/text, text_providers, tests ──> contract module

moui_skia_renderer ──> moui_render_contract/{contract, common, diagnostics}
                       (no moui dependency)
moui_web_renderer  ──> moui_render_contract/{contract, common}
                       (no moui dependency)
moui_renderer_testkit ──> moui_render_contract/{contract}
                          (no moui dependency)

moui_sun (engine)
  graphics/text/host/renderer/softbuffer ──> (no moui; already true)
  if GPU source is relocated here:
    gles/vulkan/d3d12/metal + backend/gpu_presentation/gpu_proof_contract
        ──> moui_render_contract/{value_types, contract, common, native_text}
        (no wzzc-dev/moui; must avoid importing moui_sun_renderer)
moui_sun_renderer (adapter; after Option E also hosts a11y/IME adapters)
  top-level + a11y/IME + unrelocated GPU packages
        ──> moui_render_contract/{contract, common, native_text,
                                   diagnostics, value_types, unicode}
        ──> moui_sun
        (no wzzc-dev/moui)
```

Every re-point is a `moon.pkg` import string change plus a `moon.mod`
dependency change. Source moves: the four contract packages, the full
closure files (`paint`, `geometry`, `gradient`, `damage`, `web_view`,
`semantics`, `text_layout`, `surface_metrics`, `task_scope`, `unicode`
tables, and the three extracted types), and — only if the owner
relocates GPU source into `moui_sun` — the four GPU packages plus the
helper packages and native stubs/build wiring. `moui_sun`'s remaining
`moui/core` imports (accessibility, IME) are **not** render-contract
coupling and move to the adapter under Option E — see §4.

## 3. Release ordering and versioning

This is a MoUI-first, coordinated two-repository release. Order
matters: the contract module must exist on Mooncakes before any
consumer can pin it.

1. **MoUI repo, one PR (or two stacked PRs):** add
   `moui_render_contract` module to `moon.work`, move the four
   packages, move the full value closure (paint/geometry/gradient/
   damage/web_view/semantics/text_layout/surface_metrics/task_scope
   + unicode tables) and the three extracted types, add `pub type`
   aliases in `moui/core`, re-point all in-repo consumers. Release
   `wzzc-dev/moui_render_contract` at **0.11.3** (same release train
   as the MoUI version that first uses it) and `wzzc-dev/moui` at
   **0.12.0** (breaking: `moui/render` path gone; aliases preserve
   `moui/core` names). Renderer modules
   (`moui_skia_renderer`, `moui_web_renderer`, `moui_renderer_testkit`)
   bump to **0.12.0** in the same MoUI release and pin
   `moui_render_contract@0.11.3` (or `0.12.0` if the contract module
   starts its own numbering — decide in §6; recommendation: start the
   contract module at **0.1.0** to signal "new, pre-1.0 contract
   surface", independent of the framework's 0.11.x line).
2. **Verify on Mooncakes:** `moon add` the published contract module
   from a clean checkout of `moui_sun` (no workspace) and confirm
   `moui_sun_renderer` builds against it. Only then touch `moui_sun`.
3. **`moui_sun` repo:** re-point `moui_sun_renderer` packages (and
   move `accessibility/*` + `input/ime/*` adapters into the adapter
   module per Option E), bump `wzzc-dev/moui_sun` and
   `wzzc-dev/moui_sun_renderer` to **0.13.0** (breaking:
   `wzzc-dev/moui` pin removed), publish, tag, release.

Minimum versions: consumers must pin `moui_render_contract@>=0.1.0`
(or the chosen initial version) and, until the alias spike is
resolved, `moui@>=0.12.0` for the `moui/core` alias surface. Pin
migration steps per consumer:

- Replace import strings: `wzzc-dev/moui/render` →
  `wzzc-dev/moui_render_contract/contract`; `wzzc-dev/moui/render/common`
  → `.../common`; `wzzc-dev/moui/render/native_text` → `.../native_text`;
  `wzzc-dev/moui/core/diagnostics` → `.../diagnostics`;
  `wzzc-dev/moui/core` (value-type-only packages) →
  `wzzc-dev/moui_render_contract/value_types`.
- Update `moon.mod`: add `wzzc-dev/moui_render_contract@<ver>`, remove
  `wzzc-dev/moui@...` if no `moui/*` import remains.
- Rebuild `pkg.generated.mbti` via `moon generate` / the repo's
  existing generation script; commit generated files as usual.
- Run the package's tests; contract behavior is unchanged (pure move),
  so any failure is a missed import or alias issue.

Existing `0.11.3` consumers: **breaking change, no compatibility
package.** `wzzc-dev/moui@0.11.3` stays published and installable;
consumers who do not migrate keep working. The migration is a
one-release bump for MoUI consumers and a one-release bump for
`moui_sun` consumers. Do not publish a `moui/render` shim module —
the `moui/core` aliases cover the only surface `moui_sun` uses today,
and a shim would re-create the coupling this extraction removes.
Document the migration in the MoUI 0.12.0 release notes with the
import-string mapping table above.

## 4. Risk list

- **Contract stability policy (highest risk).** `DrawCommand` is a
  28-variant closed enum; adding a variant is a breaking change for
  every exhaustive-match provider (`moui_sun_renderer`, `gles`,
  `vulkan`, `d3d12`, `metal`, Skia, web). Policy needed before
  extraction: (a) contract module follows semver strictly — minor =
  additive only via new optional capability fields / new packages,
  never new enum variants in `DrawCommand` or `RendererFeature`
  without a major bump; (b) breaking changes require a deprecation
  window (old variant kept, marked deprecated, removed in next
  major) except security fixes; (c) `moui_renderer_testkit` fixtures
  are the conformance gate — a contract change that does not extend
  the testkit is not merged. This matches the pre-1.0 stance in this
  repo's `docs/api-stability.md` but must be written into the new
  module's own policy, since it is now a separate published artifact.
- **Breaking-change handling across two repos.** A contract major
  bump forces synchronized releases in MoUI and `moui_sun`. Mitigate
  by keeping the contract surface additive-first (capability-gated
  features instead of new command variants) and by versioning the
  contract module independently (§3) so a contract release does not
  require a framework release.
- **`native_text` engine ownership.** The seam (`NativeTextEngine`,
  `NativeTextLayout`, `NativeRasterGlyph`) moves to the contract
  module, but engine implementations stay in `moui_text_providers/*`
  in the MoUI repo (CoreText, DirectWrite, fontconfig, cosmic_text).
  `moui_sun_renderer`'s GPU backends import `native_text` for the
  seam only; they must not acquire a dependency on
  `moui_text_providers`. Decision needed: does `moui_sun` grow its
  own text-engine implementations against the seam, or does it keep
  consuming MoUI's providers? Either is viable; importing
  `moui_text_providers` from `moui_sun` would keep `moui` in the
  graph transitively and defeat the goal.
- **`moui/core` alias spike covers the whole closure, including constructors.**
  If `pub type` aliases do not preserve enum/struct constructor syntax
  and pattern matching across packages — `DrawCommand::Clear(...)`,
  `@core.PushFilter`, `Rect::new`, `Point::new` — the clean fallback
  is a breaking import re-point to the contract module (MoUI 0.12 is
  already breaking), or Option D (split `moui/core`). Do not fall back
  to definitions in `moui/core` plus a wrapper package importing core;
  that reintroduces the coupling. Spike first, and verify no moved
  file still calls framework services.
- **The contract absorbs much of `moui/core`'s data model.** The full
  closure is ~5,440 non-test lines and ~79 public types, including
  `SemanticsFramePayload`, `TextSystem`, text-layout paragraph types,
  and the grapheme tables. Risks: contract API churn now affects both
  framework and providers; semantics ownership moves to the contract
  artifact; `moui/core` depends on the contract via aliases. Mitigate
  with the Phase 0 closure spike, stable package boundaries, and
  running the full MoUI test suite against aliases in Phase 1–2.
- **`moui_sun` still needs `moui/core` outside rendering until Option E.**
  `moui_sun_renderer/accessibility/*` and `moui_sun_renderer/input/ime/*` import
  `moui/core` for IME composition and accessibility types. Those are
  not render-contract types; decoupling them is a separate workstream
  (IME/a11y contract extraction). After Option E they live in
  `moui_sun_renderer` or a new adapter module, and after Shape A their
  `Rect`/`Point`/`TextRange`/`TextParagraphLayoutResult` imports point
  at `moui_render_contract/value_types` (same types after the move).
  Until Option E, `moui_sun` itself still depends on
  `moui`. State honestly in release notes: "GPU backends no longer
  depend on MoUI" ≠ "`moui_sun` has no MoUI dependency."
- **Hidden coupling via `render/common`.** `common` imports
  `moon_zeno` and `svg`; moving it drags those third-party deps into
  the contract module's `moon.mod`. Check whether any `common` file
  actually needs a `contract` type (vs. only `core` value types) —
  if the `common` → `contract` edge is vestigial, drop it and the
  common package becomes independently reusable.
- **Generated `.mbti` churn.** Every moved package regenerates
  `pkg.generated.mbti`; stale generated files cause confusing
  compile errors. Require `moon generate` (or the repo's generation
  script) in the extraction PR and CI.
- **Shape B (Sun-owned GPU IR) adds a second command vocabulary.**
  Every new `DrawCommand` variant needs an adapter translation plus a
  backend IR variant; capability gates, proof fixtures, text/image
  seams, and four backends must be rewritten. Rough 20–30+ person-days.
  Choose only if GPU source must live in `moui_sun` and the MoUI repo
  cannot be changed; otherwise full-closure Shape A is cheaper and
  keeps the existing `match DrawCommand` lowering.
- **What would still block GPU source relocation into `moui_sun` after
  extraction:** (1) `native_text` engine ownership (above); (2) GPU
  packages import helper packages that live in `moui_sun_renderer`:
  `moui_sun_renderer/backend` (the `SunBackend` trait uses
  `@render.RenderFrameResult`, `@core.SurfaceMetrics`,
  `@core.DrawFrame`), `gpu_presentation` (imports `moui/render` and
  `backend`), and `gpu_proof_contract` (imports `@core` and
  `@sun_graphics.Pixmap`, plus `mizchi/image`). Because
  `moui_sun_renderer` depends on `moui_sun`, moving GPU packages into
  `moui_sun` while they still import those helpers creates a module
  cycle. Re-point helper imports to the contract, move neutral parts
  into `moui_sun`, and move or split GPU imports of MouI-facing proof
  fixtures into engine-facing + adapter-facing parts; (3) native stubs
  and build wiring:
  `gles`/`vulkan`/`d3d12`/`metal` carry `native/` stubs, package-level
  native-stub options, and `moon.mod` `--moonbit-unstable-prebuild`
  `build.mbtx` wiring that must move with them; (4) any `moui/render`
  or `moui/core` import hiding in test/wbtest scopes — grep all
  `moon.pkg` scopes, not just main imports; (5) the module-level
  `wzzc-dev/moui@0.11.3` pin in both `moon.mod`s — remove from
  `moui_sun` and `moui_sun_renderer` only after every package import is
  gone, and add the contract module pin where needed; (6)
  `moui_sun_renderer/web` is already moui-free but imports only
  `moui_sun` engine packages — leave it with the engine-facing side.

## 5. Effort estimate and phased plan

Estimate (person-days, one experienced engineer, excluding review
and CI flakiness):

| Phase | Work | Estimate |
|---|---|---|
| 0. Alias + closure spike | Prove `pub type` re-export preserves enum/struct constructors and pattern matching; confirm the full closure file list and that moved files call no framework services; check `common` → `contract` edge; check Mooncakes multi-package publishing for the new module. | 1–2 d |
| 1. Contract module skeleton + full closure | New module + `moon.work` entry; move `diagnostics`, `value_types` closure (paint, geometry, gradient, damage, web_view, semantics, text_layout, surface_metrics, task_scope) and `unicode` tables + wrappers; extract `ImageFit`/`LayoutDirection`/`TextRange`; add aliases in `moui/core`; CI green in MoUI repo. | 5–9 d |
| 2. Move `contract` + `common` + `native_text` | Move packages, re-point all in-repo consumers (skia/web/testkit/apphost/richtext/views/text_providers/tests/showcase). | 3–5 d |
| 3. MoUI 0.12.0 release | Publish contract module (`0.1.0`) + `moui` + renderer modules; Mooncakes verification from clean checkout. | 1–2 d |
| 4. `moui_sun` migration | Re-point `moui_sun_renderer` (top-level, `backend`, `gpu_presentation`, `gpu_proof_contract`, four GPU packages) + move accessibility/IME adapters under Option E; bump to 0.13.0; publish. If GPU source is relocated into `moui_sun`, also split/move helpers, native stubs, `build.mbtx` wiring (+2–4 d). | 2–5 d |
| 5. GPU independence proof | Build each GPU backend package with `wzzc-dev/moui` removed from the module graph; CI grep asserts no framework `wzzc-dev/moui` import in GPU packages and in `moui_sun_renderer` (contract imports allowed). | 1–2 d |

Total: roughly **15–25 person-days**. That is up from the earlier
10–15 estimate, which covered only the paint-type list; the full
closure plus semantics/text/unicode and extracted types is larger.
The Shape B alternative (Sun GPU IR + translation layer) is roughly
**20–30+ person-days** by itself, before ongoing dual-IR maintenance.
Every phase is independently shippable: Phase 1 publishes a contract
module that nothing depends on yet; Phase 2 keeps `moui@0.12.0`
working via aliases; Phase 4 only changes `moui_sun` pins. No
big-bang. Phase 1–3 are MoUI-repo work; Phase 4–5 are this repo's
work, gated on Phase 3 publishing. GPU source relocation is a
separate optional step: without it, providers are contract-only but
GPU packages remain in `moui_sun_renderer`; with it, add the helper
split/native wiring work above.

## 6. Decision needed from owner

0. **Skia-style split first?** Recommendation: yes — do Option E
   immediately (move `accessibility/*` and `input/ime/*` out of
   `moui_sun` into `moui_sun_renderer` or a new `moui_sun_render`
   adapter module; drop the `wzzc-dev/moui` pin from `moui_sun`).
   This needs no MoUI-repo coordination and delivers the
   "`moui_sun` does not depend on MoUI" guarantee on its own. It
   does not unblock GPU backends moving into `moui_sun` — that
   still needs Shape A (full-closure contract) or Shape B (Sun-owned
   neutral GPU IR; §1).
   Confirm the adapter home: `moui_sun_renderer` (simplest) vs. a
   new `moui_sun_render` module (cleaner boundary, one more
   publish step).
0b. **Defer the contract module (Option F)?** Recommendation:
   acceptable as Phase 1 if the goal is only "engine independent
   + multi-renderer coexistence" — Option E plus fixing Sun's
   provider granularity, keeping `moui_sun_renderer` pinned to
   `moui@0.11.3`. Accept the four costs in §1 (version lockstep,
   whole-module pull-in for third-party provider users, GPU packages
   stay in `moui_sun_renderer` rather than moving into `moui_sun`,
   no contract-only releases) and record the conversion triggers
   there. Do not present `moui_sun_renderer` as "depending only on
   `moui/core`": it imports five `moui/*` packages, including
   `moui/render` where the provider seam lives.
1. **Package name and layout.** Recommendation: single module
   `wzzc-dev/moui_render_contract` (Option A) in the MoUI repository,
   subpackages `value_types` / `unicode` / `contract` / `common` /
   `native_text` / `diagnostics`. Alternatives considered: four
   independent modules (Option B, rejected for version-interlock
   cost) and contract-only extraction (Option C, rejected — does not
   unblock GPU backends). Confirm name (alternatives: `moui_contract`,
   `moui_render`) and the initial version (recommendation: `0.1.0`,
   independent of the framework's `0.11.x` line).
2. **Value-type home and closure scope.** Recommendation: move the
   full closure into `value_types` — not only `DrawCommand` and the
   paint/geometry types, but also `DrawFrame`/`DamageRegion`,
   `PlatformViewPlacement`, the semantics carrier and tree, text-layout
   types/`TextSystem`, `SurfaceMetrics`, `TaskScope`/`CancelToken`, the
   grapheme tables (`unicode`), and the extracted `ImageFit`/
   `LayoutDirection`/`TextRange` — with `pub type` aliases in
   `moui/core`, contingent on the Phase 0 alias spike covering
   constructors. If the spike fails, decide between breaking import
   re-points or Option D (split `moui/core`); do not keep definitions
   in core with a wrapper package. If the owner refuses to move
   semantics/text/unicode into the contract, choose the seam-reshape
   rework (§1) or accept Option F for providers.
3. **`native_text` engine ownership.** Recommendation: seam in the
   contract module; implementations stay in `moui_text_providers`
   for now; `moui_sun` does not import `moui_text_providers` —
   Sun-side engines are future work against the seam.
5. **Multi-renderer coexistence (§0.6).** Recommendation: keep the
   existing `RendererProvider` seam as the only plugin mechanism;
   add explicit-by-id selection and capability gating as policy
   layers on top of `resolve_renderer_with_plan` (not a new
   registry), and fix Sun's provider granularity (per-backend ids
   with accurate descriptors) before any example registers both
   Skia and Sun. Per-window provider preference via
   `WindowOpenRequest` is a follow-up increment, not part of the
   first coexistence release.
4. **GPU-backend contract shape (§0.5).** Recommendation: Shape A
   (neutral `moui_render_contract` module with full closure; GPU
   backends keep their existing `match DrawCommand` lowering and
   re-point imports). All four verified precedents — Flutter, GPUI,
   MyGo, Rune — are Shape A variants (render-layer contract below the
   framework; backends depend only on it); none uses Shape B. Shape B
   (Sun-owned `SunCommand` IR + translation layer in
   `moui_sun_renderer`) is feasible if GPU source must live in
   `moui_sun` without any MoUI-repo change, but it is not a relocation
   of match arms: the match arms are the GPU wire-lowering core, and
   helper packages (`backend`, `gpu_presentation`, `gpu_proof_contract`)
   must be split/moved to avoid a module cycle. Cost: a second command
   vocabulary plus translation, backend rewrites, capability/proof
   re-validation; rough 20–30+ person-days. Do not duplicate
   `DrawCommand` as a private `moui_sun` type. A third, partial
   option is the wire-boundary split (§1): native/device/wire-format
   GPU engine code moves into `moui_sun` (after Option E drops its
   `wzzc-dev/moui` pin) while `match DrawCommand`/geometry lowering and
   provider glue stay in `moui_sun_renderer`; it preserves the one-pass
   lowering and frame performance but does not move the lowering code
   into `moui_sun` without Shape A or Shape B.
6. **Provider-neutral scope vs. adapter bridge.** State which goal
   owns the requirement: (a) third-party providers must be able to use
   the contract without `wzzc-dev/moui` → Shape A full closure; (b)
   only `moui_sun` engine must be MoUI-free while `moui_sun_renderer`
   is a first-party MouI↔engine connector that may pin `moui` → Option
   E + Option F is sufficient (and GPU packages currently already live
   in that adapter module); (c) GPU packages must physically reside in
   `moui_sun` → Shape A relocation with helper split, or Shape B if
   MoUI-repo change is impossible. Treating the adapter's MouI
   dependency as an architectural defect only makes sense under (a);
   under (b)/(c) it is intentional for the connector, but must be
   stated explicitly rather than claimed provider-neutral.
