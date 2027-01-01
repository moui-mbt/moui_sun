# MoUI-Sun

**语言：** [English](README.md)

MoUI-Sun 是 Sun 渲染器实现的外部实验仓库。本仓库拥有 `moui_sun` CPU
光栅核心与不依赖 MoUI 的 GPU 引擎包、公开的 `moui_sun_renderer` provider
与适配器包、示例、测试、基准、一致性工具以及 Sun 发布目录。

## 与 MoUI 的关系

主仓库 [MoUI](https://github.com/wzzc-dev/MoUI) 拥有框架本体，并只保留公开的
`RendererFamily::Sun` / `RendererBackendKind::SunRasterNative` 兼容接口以及 CLI
模块映射。MoUI-Sun 只在 `moui_sun_renderer` 中通过 Mooncakes 的已发布依赖消费
MoUI；`moui_sun` 模块本身不引入 MoUI。本仓库不附带、不复制，也不使用 submodule
引入 MoUI 源码。

`moui_sun` 拥有 `moui_sun/gpu/{metal,vulkan,gles,d3d12}` 下的无 MoUI 依赖 GPU
引擎包：它们只导出原生 ABI，接收句柄与 wire `Bytes`。`moui_sun_renderer` 拥有
依赖 MoUI 的 GPU 适配器包，执行一次 DrawCommand 到 wire 的 lowering，并将结果
原样交给引擎。macOS accessibility 与 IME 适配器也位于 `moui_sun_renderer`。

## 安装、使用与干净克隆流程

下游 MoonBit 项目可以直接安装并检查已发布的渲染器：

```sh
moon add wzzc-dev/moui_sun_renderer@0.12.0
moon update
moon check --target native
```

使用 `moui_sun_renderer::raster()`，其稳定 provider id 为 `sun-raster`。该
consumer 流程不需要 MoUI-Sun 本地检出目录，也不需要本地 MoUI 覆盖。

本仓库的干净克隆同样不需要同级的 MoUI 检出目录。默认 workspace 从 registry
解析 MoUI，且只包含 `moui_sun`、`moui_sun_renderer`、`tests` 和 `tools`：

```sh
git clone https://github.com/moui-mbt/moui_sun.git
cd moui_sun
moon update
moon check --target native
```

如需有边界的发布构建验证，运行：

```sh
scripts/check-release.sh --quick
```

`examples/showcase`、`examples/chrome_demo` 和
`benchmarks/performance_budget` 仍保留为实验仓库入口，但都不是根 workspace
成员。它们直接依赖的 MoUI 固定在 `0.11.3`，默认 CI 不会运行它们。

## 公开接口与内部后端

`moui_sun_renderer` 只暴露一个公开渲染器 provider：`raster()`，其稳定 provider
id 为 `sun-raster`。不存在第二个公开 `metal()` provider 或独立的
`moui_metal_renderer` 模块。后端协商完全位于内部：

- `sun_cpu` 包装 `moui_sun` CPU 光栅实现，是所有平台的回退路径。
- `sun_metal` 是内部 macOS 优先的直接 Metal 后端，从 MoUI 原有的
  `moui_metal_renderer/` 包导入，从不作为第二个 provider 发布。
- `sun_vulkan` 是内部 Linux/Windows 离屏视觉后端。它覆盖已记录的
  clear、rect、rounded-rect 和 linear-gradient 子集，以及共享的填充、solid/
  two-stop brush、stroke、矩形裁剪、仿射变换、嵌套透明度和仅用于证明的 RGBA8
  纹理/合成路径。独立的 Linux X11 `VkSurfaceKHR`/`VkSwapchainKHR` 证明验证虚拟
  呈现；Windows 隐藏 Win32 路线仅编译/探测，尚无 Vulkan 运行时设备证明。
- `sun_gles` 是内部 Linux/Android 离屏视觉后端。它使用系统 EGL/GLES API、
  离屏 RGBA8 PBuffer 和 `glReadPixels`；Linux EGL X11 路线验证虚拟窗口呈现。
  macOS 与 Windows 只链接带类型的失败 shim，绝不会选中该后端。Android
  证据仅是主机模拟或编译/链接，不是运行时 EGL 呈现。
- `sun_d3d12` 是内部 Windows 优先的离屏视觉后端。它在运行时解析 D3D12/DXGI/
  compiler DLL，渲染已记录的 clear、rect、rounded-rect、two-stop linear/
  radial gradient 以及共享的已接受 fixture，并通过 GPU buffer 读回 R8G8B8A8
  像素。只有显式观察到时才记录 WARP。独立的隐藏 HWND WARP DXGI swapchain
  路线验证虚拟呈现；不可用主机输出明确的 `SKIP:` 诊断。

后端选择只在 bind 时发生一次：

- macOS：Metal，然后 Vulkan，然后 CPU。
- Windows：D3D12，然后 Vulkan，然后 GLES，然后 CPU。
- Linux：Vulkan，然后 GLES，然后 CPU。
- Android：GLES，然后 CPU。

如果 GPU bind 失败，Sun 只绑定一次 CPU 并返回该 CPU 会话。已绑定的 GPU 会话在
遇到 gate 拒绝命令、提交失败或注入的上下文丢失时，只激活一次预先绑定的 CPU
companion。GLES 和 D3D12 在回退时要求完整重绘，并暴露恢复计数。不存在逐帧后端
切换，也不存在重复的逐帧重试；销毁操作是幂等的。

公开的离屏 GPU 帧通过 `HostSurface.cpu_present` / `PresentTarget` 完成；这条
主机 CPU-present 路径本身不是 swapchain 或 native-window 声明。native-window/
swapchain 证明位于内部 `moui_sun_renderer/gpu_presentation` contract 中，仅属于
虚拟/无头行为证据。可复用的主机 seam 是 `moui_sun/host`；参见
[host adapter](docs/host-adapter.md) 和
[host target matrix](docs/host-targets.md)。

## 平台与能力状态

以下状态刻意保持保守。支持的 host route 不会自动提升所有渲染器能力，显式
`SKIP:` 永远不算通过。

| 范围 | 状态 | 已证明范围 | 仍未证明或未知 |
|---|---|---|---|
| 桌面 host route（macOS、Windows、Linux） | Supported | 三个桌面 CI job 上的原生 CPU host route、后端选择策略、核心测试、golden 场景和确定性 host seam。 | 未证明 physical-desktop L3、硬件 GPU 能力、D3D12 硬件适配器证明或 Metal 物理设备声明。 |
| iOS route | Supported | 模拟器上的 CPU/UIKit `CALayer`/CoreText route；14 个模拟器能力 cell 为 supported（`AsyncImage` 仅覆盖有边界的确定性内存生命周期检查），`Clip`、`TextShaping`、`EmojiText` 为有边界的 partial。 | 物理 iPhone/iPad 或 App Store 运行时、physical-device L3、iOS Metal/物理 GPU、无障碍认证以及真实主机 async I/O 调度、retry/cancel 或线程交付仍未证明。 |
| Android route | Partial | host 测试、JNI/JVM route、两个 NDK CPU ABI、host-simulated GLES、GLES 编译/链接以及 proof APK 构建/校验。 | 运行时 `ANativeWindow`/PixelCopy/`android.text`、emulator 启动、Android 运行时 GLES 呈现、physical-device L3 以及全部 17 个能力 cell 仍未知；CI 中 `/dev/kvm` 不可用。 |
| HarmonyOS route | Partial | 仅源码的 host 测试、portable shim、RGBA/text/shared smoke 检查以及带类型的 ArkGraphics2D bridge 源码。 | OHOS 构建/链接、设备/emulator 运行时、`runtimeObserved=true` 以及全部 HarmonyOS 能力 cell 仍未知，因为 CI 中 `OHOS_NDK_HOME` 不可用。 |
| Web/WASM route | Partial | Node fake-canvas 路径以及无头 Linux Chrome DOM Canvas2D `putImageData`/`getImageData` 证明。 | WebGPU 未实现；物理/真实设备浏览器呈现、移动 WASM host 和 parity cell 仍未知。 |
| GPU 后端（`sun_metal`、`sun_vulkan`、`sun_gles`、`sun_d3d12`） | Partial | 有边界的离屏子集、共享 fixture、一次性 CPU 回退以及虚拟 X11/隐藏 HWND 呈现证明。 | 物理 GPU 硬件、physical-desktop L3、真实显示器 present/resize 时序、完整跨驱动一致性和广泛命令覆盖仍未证明。 |
| 文本整形与 emoji | Partial | host-local HarfBuzz/CoreText/DirectWrite fixture 报告、脚本化整形 contract、有边界的 UAX #9/bidi/COLR/CPAL 覆盖以及显式 SKIP/compile-only 路径。 | 完整段落整形、完整 UBA/COLR v1、跨平台 glyph-id 一致性、完整 color-emoji parity、variation paint/compositing 以及 physical-desktop L3 仍未证明。 |
| 无障碍 | Partial | portable semantic core、确定性 pure-C host engine、macOS NSAccessibility、Windows UIA 和 Linux AT-SPI2 的构建/seam 证明。 | inspector 或屏幕阅读器交互、无障碍认证、physical-desktop L3 以及 iOS/Android/HarmonyOS bridge 仍未观察到。 |
| 输入 / IME | Partial | portable composition core、pure-C host engine、确定性桌面 seam、桌面 bridge 构建/链接以及 macOS fixture smoke marker。 | 外部输入法会话、真实 Windows/Linux composition、candidate-window UI 渲染、physical-desktop L3 和移动 IME bridge 仍未观察到。 |
| 图像加载 | Partial | CPU 图像 codec、retry 和 async lifecycle 测试。 | GPU 图像一致性和真实主机 async I/O 仍未证明。 |
| 非声明 | Unknown / no claim | 无。 | 不声明 physical desktop L3、硬件 GPU、物理 Android/iOS/HarmonyOS 设备、WebGPU、竞品优越性或配对性能。 |

## 发布与依赖策略

- 公开模块已发布为 `0.12.0`：`wzzc-dev/moui_sun@0.12.0` 和
  `wzzc-dev/moui_sun_renderer@0.12.0`。带注解的 tag `0.12.0` 指向 commit
  `dc3d8e3a5200e1ab96607599363667cf4af9c671`；GitHub release
  `MoUI-Sun 0.12.0` 位于
  `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.0`，发布时间为
  `2026-12-22T02:53:08Z`。2026-12-22 的 registry 验证使用 `moon search`
  解析到这两个模块，且干净 consumer 在没有本地路径覆盖的情况下通过
  `moon check --target native`。
- 当前权威构建/运行时依赖是已发布的 Mooncakes release
  `wzzc-dev/moui@0.11.3`，并在本仓库所有消费 MoUI 的 `moon.mod` 中固定。上方
  记录的 `0.12.0` 发布状态当时以 `0.11.2` 核验；本次框架 pin 升级不改变
  MoUI-Sun 自身的 `0.12.0` 模块版本。`moon.work` 恰好包含 `./moui_sun`、
  `./moui_sun_renderer`、`./tests` 和 `./tools`；它不包含 MoUI、同级检出目录、
  本地路径覆盖或 commit pin。
- 当前没有附带 MoUI 源码，也没有 submodule。如果未来无法避免源码 pin，应使用
  Git submodule，而不是提交复制的源码。
- Sun 的生产依赖闭包不含 Skia。可选且非默认的 benchmark 工具固定为
  `wzzc-dev/moui_skia@0.11.3` 和 `wzzc-dev/moui_skia_renderer@0.11.3`；它不在
  根 workspace、运行时闭包或默认 CI 中。`tools/validate-release-closure.mjs`
  强制保护这条边界。
- `0.12.0` 的 owner approval 记录于 2026-12-20。发布、带注解 tag 创建和 GitHub
  release 发布另行按 owner 批准的 `wzzc-dev/moui_sun` ->
  `wzzc-dev/moui_sun_renderer` 顺序完成；仓库检查从不 publish、tag、release 或
  merge。

参见 [release index](docs/releases/README.md)、
[0.12.0 checklist](docs/releases/0.12.0-checklist.md)、
[API stability policy](docs/api-stability.md) 和
[CHANGELOG.md](CHANGELOG.md)。

## 本地验证与证据索引

从仓库根目录运行：

```sh
moon update
moon fmt --check
moon check --target native
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
node --test tools/validate-release-readiness.test.mjs
node tools/validate-release-readiness.mjs
node --test tests/parity/matrix.test.mjs
node tools/validate-competitive-matrix.mjs
node --test scripts/check-sibling-mo-ui.test.mjs
scripts/check-release.sh --quick
scripts/check-release.sh --full
scripts/check-release.sh --package-dry-run
```

`scripts/check-release.sh --quick` 是有边界的本地 pull-request gate。
`--full` 增加 text conformance、WASM、CPU benchmark、parity/competitive 和可选的
Vulkan 证据。当工具链无法提供无副作用的打包检查时，`--package-dry-run` 输出显式
`SKIP:`。不可用的 loader、设备、SDK、显示器或 emulator 前提同样输出显式
`SKIP:`，绝不会被记为通过。

### 已验证的合并历史

| 变更 | Merge commit | 最终分支 head | PR CI run | Merged-main CI |
|---|---|---|---|---|
| PR #34 — iOS 模拟器能力证据 | `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` | `9a1df22e1ed1faa12677483b875ac92adae90c87` | `50604487556`（attempt 1） | `50606046050`（attempt 1） |
| PR #36 — portable IME composition contract 与桌面桥接 | `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` | `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` | `50629631975`（attempt 1，success） | `50790605648`（attempt 1；macOS job `156739603226` cancelled，其余 5 个 job passed） |
| PR #37 — GPU 呈现路线 | `af2812dbe7091ba88bd418297c32b64d556a9c62` | `915d74415722ac4daa990a36b8f1c1a3c9488df0` | `50794680033`（attempt 1） | `50950272739`（attempt 1） |
| PR #38 — 文本整形证据与发布 | `dc3d8e3a5200e1ab96607599363667cf4af9c671` | `fc58d11fc6843e375f74b5feadb236fa3c50ce56` | `50951682866`（attempt 2） | `50953386546`（attempt 2） |
| PR #39 — 发布后文档同步 | `6667f367389f2b4efe9db0d4ec4875646ea864aa` | `27d85438557f47f2abf34eb18c59b1a36876b435` | `50966212095`（attempt 3） | `50973162793`（attempt 2） |

详细证据中保留的更早 run 都明确标注它们观察到的 pre-final 或 pre-rebase
head/tree。特别是 PR #34 run `50600083489`、PR #36 run `50618941578`、PR #37
run `50657952269` 和 PR #38 run `50768363811` 仅是历史观察，绝不能作为后续最终
tree 的证据。

详细证据位于：

- [Parity matrix and evidence](docs/parity.md)
- [Compatibility boundaries](docs/compatibility.md)
- [Competitive matrix](docs/competitive-matrix.md)
- [Host target matrix](docs/host-targets.md)
- [Host adapter seam](docs/host-adapter.md)
- [Text conformance](docs/text-conformance.md)
- [IME](docs/ime.md)
- [Accessibility](docs/accessibility.md)
- [Android route](docs/android-route.md)
- [HarmonyOS route](docs/harmonyos-route.md)
- [iOS route](docs/ios-route.md)
- [WASM route](docs/wasm-route.md)
- [Release index](docs/releases/README.md)
- [0.12.0 checklist](docs/releases/0.12.0-checklist.md)
- [API stability policy](docs/api-stability.md)
- [CHANGELOG.md](CHANGELOG.md)
- [Sun lab tooling](tools/README.md)

## 同级 MoUI 历史基线诊断（仅本地）

`scripts/check-sibling-mo-ui.mjs` 是一个**本地历史同级基线诊断工具**。权威的 Sun
构建/运行时依赖仍是已发布的 Mooncakes release `wzzc-dev/moui@0.11.3`；默认
干净克隆和 CI 流程既不要求也不使用同级检出目录。在任何基于同级仓库的阻塞式
比较之前，运行 `node scripts/check-sibling-mo-ui.mjs --require-pinned`。

该 guard 检查历史固定的同级 commit
`47f71a7416b986ee7f5413a82f92ee6c88c28a1b`，验证检出目录根部的 `moon.work`
包含 `./moui` 且 `moui/moon.mod` 的身份为 `wzzc-dev/moui`，并执行只读 Git
检查。默认同级路径为 `repoRoot/../MoUI`；`--sibling <path>` 可为诊断或测试选择
显式检出目录。未使用 `--require-pinned` 时，缺失、不完整、身份错误或非 Git 的
同级目录失败，而 HEAD drift 仅作为带严格模式说明的 warning；使用
`--require-pinned` 时，drift 会 fail closed。脚本输出观察到的 HEAD、修复建议，
以及固定 commit 对象是否存在于同级 Git 对象库中，并且绝不 fetch、checkout 或
修改同级仓库。`scripts/check-sibling-mo-ui.test.mjs` 使用合成临时 Git fixture
覆盖这些情况。该 guard 有意不接入默认 CI 或 `scripts/check-release.sh`。

## 证据边界与非声明

本仓库不声明：

- physical-desktop L3 行为、真实显示器 present/resize 时序或物理 GPU 硬件；
- 物理 Android、iOS 或 HarmonyOS 设备行为、App Store 运行时行为，或把
  emulator 当作设备的声明；
- 完整整形、跨平台 glyph-id 一致性、完整段落整形或完整 color-emoji parity；
- 无障碍认证、inspector 观察、屏幕阅读器交互或移动无障碍 bridge；
- WebGPU 支持、移动 WASM host 支持或物理/真实设备浏览器行为；
- 竞品优越性、配对性能或硬件 GPU 性能。

无头 Xvfb、托管 CI runner、模拟器、emulator 和浏览器证明报告都只是行为证据。
离屏 GPU 证据保留其 `offscreen-...-not-physical-desktop-L3` 边界；呈现证明保留
其虚拟/无头边界；iOS 保留
`ios-simulator-cpu-coretext-not-physical-device-L3`；WASM 浏览保留
`real-browser-canvas2d-dom-not-webgpu`；emulator route 证据保留
`emulator-route-level-not-physical-device-L3`。缺失前提必须产生显式 `SKIP:`，
绝不伪造通过。缺少匹配证据的能力 cell 保持 `unknown`，证据范围有限的成熟度
维度保持 `partial`。
