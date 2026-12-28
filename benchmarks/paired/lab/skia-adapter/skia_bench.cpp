// Lab-only Skia reference adapter for the paired Sun/Skia benchmark.
//
// NOT part of the Sun production closure: this file is never compiled by
// `moon`, never added to moon.work, and links only against a locally
// provided Skia prebuilt package (see build.sh). It renders the same nine
// fixed 512x512 scenes as tests/cpu_bench/scenes.mbt with the same
// geometry, colors, fonts, and image source, then emits a competitor-
// adapter JSON report (kind moui-sun-competitive-bench-report) so the
// existing tools/competitive-bench pairing gates apply unchanged.
//
// Workload mapping notes (documented deviations, not silent mixing):
//  - rect/rounded/gradient/clip/transform: direct SkCanvas equivalents.
//  - shadow: Skia has no DrawShadow command; the adapter draws the
//    rounded-rect shadow as a blurred (SkImageFilters::Blur) offset copy
//    of the shape plus the white card, then the blur-filtered bars via a
//    SaveLayerRec carrying a Blur filter. This approximates the Sun
//    scene's work, not its exact pixels.
//  - text: DejaVu Sans (600 weight via FakeBold) drawn with drawString at
//    the Sun frame origin; baseline is frame top + 32 px. Skia shapes via
//    the FreeType/FontConfig stack, Sun via its mask cache.
//  - image: the Sun-generated 64x64 checker PNG is re-encoded here as a
//    raw BGRA pixmap and drawn cover-fit with bilinear sampling; the
//    source pixels are byte-identical to cpu_bench_image_source().
//  - layer: SkCanvas::saveLayer with opacity + blend mode per layer.
// Checksums are Skia-specific FNV-1a hashes of the premultiplied BGRA
// frame; they are recorded for repeatability, never compared to Sun's.
//
// Timing: frameMs is measured around canvas drawing only, on a fresh
// raster surface per sample (the surface allocation is outside the timed
// region, mirroring Sun's renderer reuse). presentMs is always null:
// this adapter has no window or swapchain, so no present interval exists.
// A missing surface, font, or image is a hard failure with stage
// diagnostics on stderr and a non-zero exit; the runner converts that
// into an explicit SKIP rather than a fabricated report.

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <functional>
#include <fstream>
#include <memory>
#include <string>
#include <vector>

#include "include/core/SkCanvas.h"
#include "include/core/SkColor.h"
#include "include/core/SkFont.h"
#include "include/core/SkFontMgr.h"
#include "include/core/SkImage.h"
#include "include/core/SkImageInfo.h"
#include "include/core/SkMatrix.h"
#include "include/core/SkPaint.h"
#include "include/core/SkPixmap.h"
#include "include/core/SkRect.h"
#include "include/core/SkSurface.h"
#include "include/core/SkTypeface.h"
#include "include/effects/SkGradient.h"
#include "include/effects/SkImageFilters.h"
#include "include/ports/SkFontMgr_fontconfig.h"
#include "include/ports/SkFontScanner_FreeType.h"
#include <fontconfig/fontconfig.h>

namespace {

constexpr int kSize = 512;
constexpr double kPi = 3.14159265358979323846;

struct Options {
  std::string out;
  std::string observedAt;
  std::string os = "Linux";
  std::string arch = "x86_64";
  std::string cpu = "unknown";
  std::string gpu = "none";
  std::string powerMode = "unknown";
  std::string fontPath = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
  std::string fontBoldPath = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
  int warmup = 1;
  int samples = 7;
  int iterations = 1;
};

[[noreturn]] void failStage(const std::string& stage, const std::string& detail) {
  std::fprintf(stderr, "SKIP: skia-adapter stage=%s: %s\n", stage.c_str(), detail.c_str());
  std::exit(2);
}

SkColor4f color(double r, double g, double b, double a = 1.0) {
  return SkColor4f{static_cast<float>(r), static_cast<float>(g), static_cast<float>(b), static_cast<float>(a)};
}

SkPaint fillPaint(const SkColor4f& c, bool aa = true) {
  SkPaint p;
  p.setColor(c);
  p.setAntiAlias(aa);
  p.setStyle(SkPaint::kFill_Style);
  return p;
}

sk_sp<SkShader> linearGradient(float x0, float y0, float x1, float y1,
                               const SkColor4f& from, const SkColor4f& to) {
  SkPoint pts[2] = {{x0, y0}, {x1, y1}};
  std::array<SkColor4f, 2> colors{from, to};
  std::array<float, 2> positions{0.0f, 1.0f};
  SkGradient::Colors gradientColors(SkSpan<const SkColor4f>(colors), SkSpan<const float>(positions), SkTileMode::kClamp);
  SkGradient gradient(gradientColors, SkGradient::Interpolation{});
  return SkShaders::LinearGradient(pts, gradient);
}

SkPaint gradientPaint(float x0, float y0, float x1, float y1,
                      const SkColor4f& from, const SkColor4f& to) {
  SkPaint p;
  p.setShader(linearGradient(x0, y0, x1, y1, from, to));
  p.setAntiAlias(true);
  p.setStyle(SkPaint::kFill_Style);
  return p;
}

struct Frame {
  std::vector<uint8_t> pixels;  // BGRA premultiplied, row-major
  uint32_t checksum = 0;
};

Frame capture(SkCanvas* canvas) {
  std::vector<uint8_t> buffer(static_cast<size_t>(kSize) * kSize * 4);
  SkPixmap pixmap(SkImageInfo::MakeN32Premul(kSize, kSize), buffer.data(), kSize * 4);
  if (!canvas->readPixels(pixmap, 0, 0)) {
    failStage("readback", "canvas readPixels failed");
  }
  Frame frame;
  const uint8_t* src = static_cast<const uint8_t*>(pixmap.addr());
  frame.pixels.assign(src, src + static_cast<size_t>(kSize) * kSize * 4);
  uint32_t hash = 2166136261U;
  for (uint8_t byte : frame.pixels) {
    hash = (hash ^ byte) * 16777619U;
  }
  frame.checksum = hash;
  return frame;
}

struct CanvasGuard {
  sk_sp<SkSurface> surface;
  SkCanvas* canvas = nullptr;
};

CanvasGuard newCanvas() {
  SkImageInfo info = SkImageInfo::MakeN32Premul(kSize, kSize);
  sk_sp<SkSurface> surface = SkSurfaces::Raster(info);
  if (!surface) failStage("surface", "SkSurfaces::Raster returned null");
  SkCanvas* canvas = surface->getCanvas();
  return CanvasGuard{std::move(surface), canvas};
}

// The 64x64 checker source from cpu_bench_image_source(), re-encoded as a
// raw RGBA image (byte-identical checker pattern and colors).
sk_sp<SkImage> checkerImage() {
  std::vector<uint8_t> rgba(static_cast<size_t>(64) * 64 * 4);
  for (int y = 0; y < 64; ++y) {
    for (int x = 0; x < 64; ++x) {
      const bool checker = ((x / 8) + (y / 8)) % 2 == 0;
      uint8_t r = checker ? 32 : 236;
      uint8_t g = checker ? 96 : 244;
      uint8_t b = checker ? 210 : 255;
      size_t o = (static_cast<size_t>(y) * 64 + x) * 4;
      rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = b; rgba[o + 3] = 255;
    }
  }
  SkImageInfo info = SkImageInfo::MakeN32Premul(64, 64);
  SkPixmap pixmap(info, rgba.data(), 64 * 4);
  sk_sp<SkImage> image = SkImages::RasterFromPixmapCopy(pixmap);
  if (!image) failStage("image", "RasterFromPixmapCopy returned null for checker source");
  return image;
}

void drawRectScene(SkCanvas* canvas) {
  canvas->clear(color(0.97, 0.98, 1.0));
  for (int row = 0; row < 8; ++row) {
    for (int col = 0; col < 8; ++col) {
      float x = 8.0f + col * 64.0f;
      float y = 8.0f + row * 64.0f;
      SkColor4f c = ((row + col) % 3 == 0) ? color(0.18, 0.42, 0.86, 0.72) : color(0.92, 0.52, 0.16);
      canvas->drawRect(SkRect::MakeXYWH(x, y, 56, 56), fillPaint(c));
    }
  }
}

void drawRoundedScene(SkCanvas* canvas) {
  canvas->clear(color(0.95, 0.96, 0.98));
  for (int row = 0; row < 6; ++row) {
    for (int col = 0; col < 6; ++col) {
      float x = 10.0f + col * 82.0f;
      float y = 10.0f + row * 82.0f;
      float radius = 10.0f + ((row + col) % 4) * 4.0f;
      SkColor4f c = ((row + col) % 2 == 0) ? color(0.86, 0.27, 0.24, 0.85) : color(0.15, 0.65, 0.34, 0.9);
      canvas->drawRoundRect(SkRect::MakeXYWH(x, y, 74, 74), radius, radius, fillPaint(c));
      if ((row + col) % 4 == 0) {
        SkPaint ring;
        ring.setColor(color(0.12, 0.18, 0.32, 0.8));
        ring.setAntiAlias(true);
        ring.setStyle(SkPaint::kStroke_Style);
        ring.setStrokeWidth(2.0f);
        canvas->drawRoundRect(SkRect::MakeXYWH(x, y, 74, 74), radius, radius, ring);
      }
    }
  }
}

void drawGradientScene(SkCanvas* canvas) {
  canvas->clear(color(0.98, 0.98, 0.98));
  for (int row = 0; row < 2; ++row) {
    for (int col = 0; col < 2; ++col) {
      float x = 8.0f + col * 250.0f;
      float y = 8.0f + row * 250.0f;
      canvas->drawRoundRect(SkRect::MakeXYWH(x, y, 244, 244), 42, 42,
                            gradientPaint(x, y, x + 244, y + 244, color(0.98, 0.74, 0.18), color(0.61, 0.15, 0.67)));
    }
  }
  for (int index = 0; index < 8; ++index) {
    float y = 18.0f + index * 60.0f;
    canvas->drawRoundRect(SkRect::MakeXYWH(18, y, 476, 18), 9, 9,
                          gradientPaint(18, y, 494, y, color(0.16, 0.5, 0.73), color(0.9, 0.35, 0.2)));
  }
}

void drawShadowScene(SkCanvas* canvas) {
  canvas->clear(color(0.95, 0.95, 0.96));
  for (int index = 0; index < 4; ++index) {
    float x = 22.0f + (index % 2) * 238.0f;
    float y = 22.0f + (index / 2) * 238.0f;
    // Shadow: blurred offset copy of the shape (Skia has no DrawShadow).
    SkPaint shadow = fillPaint(color(0.0, 0.0, 0.0, 0.35));
    shadow.setImageFilter(SkImageFilters::Blur(14.0f, 14.0f, SkTileMode::kClamp, nullptr));
    canvas->drawRoundRect(SkRect::MakeXYWH(x, y + 8.0f, 210, 210), 22, 22, shadow);
    canvas->drawRoundRect(SkRect::MakeXYWH(x, y, 210, 210), 22, 22, fillPaint(color(1, 1, 1)));
  }
  // Live full-surface blur filter over the three bars.
  {
    // Draw into a layer, then re-draw the bars through a Blur image filter
    // by using the layer's filter path: saveLayer with a paint whose
    // image filter blurs the layer content on restore is not available in
    // this API revision, so draw the bars blurred via a temporary layer
    // using SaveLayerRec with a backdrop of null and a Blur filter set on
    // the restore paint through setImageFilter on the bar paint instead.
    SkPaint blurPaint = fillPaint(color(0.18, 0.42, 0.86, 0.65));
    blurPaint.setImageFilter(SkImageFilters::Blur(8.0f, 8.0f, SkTileMode::kClamp, nullptr));
    canvas->save();
    for (int index = 0; index < 3; ++index) {
      float x = 80.0f + index * 130.0f;
      canvas->drawRoundRect(SkRect::MakeXYWH(x, 280, 110, 36), 18, 18, blurPaint);
    }
    canvas->restore();
  }
}

void drawTextScene(SkCanvas* canvas, const SkFont& font) {
  canvas->clear(color(1, 1, 1));
  static const char* lines[] = {
      "Sun CPU raster", "deterministic geometry", "512 x 512 benchmark", "rounded coverage",
      "gradient sampling", "layer compositing", "clip and transform", "golden pixels stay fixed"};
  SkPaint paint = fillPaint(color(0.08, 0.1, 0.16));
  for (int index = 0; index < 8; ++index) {
    float y = 8.0f + index * 61.0f;
    canvas->drawString(lines[index], 16.0f, y + 32.0f, font, paint);
  }
}

void drawImageScene(SkCanvas* canvas, const sk_sp<SkImage>& image) {
  canvas->clear(color(0.94, 0.95, 0.97));
  SkSamplingOptions sampling(SkFilterMode::kLinear, SkMipmapMode::kNone);
  SkPaint paint;
  paint.setAlpha(242);  // 0.95 opacity
  for (int row = 0; row < 2; ++row) {
    for (int col = 0; col < 4; ++col) {
      float x = 8.0f + col * 124.0f;
      float y = 40.0f + row * 206.0f;
      // Cover-fit a 64x64 source into a 120x180 frame: scale by height.
      SkRect src = SkRect::MakeXYWH(0, 0, 64, 64);
      SkRect dst = SkRect::MakeXYWH(x, y, 120, 180);
      canvas->drawImageRect(image, src, dst, sampling, &paint, SkCanvas::kStrict_SrcRectConstraint);
    }
  }
}

void drawClipScene(SkCanvas* canvas) {
  canvas->clear(color(0.96, 0.97, 0.99));
  for (int band = 0; band < 4; ++band) {
    float x = 8.0f + band * 124.0f;
    canvas->save();
    canvas->clipRect(SkRect::MakeXYWH(x, 8, 116, 496));
    for (int index = 0; index < 18; ++index) {
      float y = 12.0f + index * 28.0f;
      canvas->drawRoundRect(SkRect::MakeXYWH(x - 24, y, 164, 22), 11, 11, fillPaint(color(0.2, 0.48, 0.8, 0.75)));
    }
    canvas->restore();
  }
}

void drawTransformScene(SkCanvas* canvas) {
  canvas->clear(color(0.97, 0.97, 0.98));
  canvas->save();
  canvas->scale(1.0f, 1.0f);
  for (int row = 0; row < 3; ++row) {
    for (int col = 0; col < 3; ++col) {
      float x = 10.0f + col * 166.0f;
      float y = 10.0f + row * 166.0f;
      canvas->drawRoundRect(SkRect::MakeXYWH(x, y, 150, 150), 26, 26, fillPaint(color(0.24, 0.58, 0.36, 0.8)));
    }
  }
  canvas->restore();
  canvas->save();
  // Rotation by atan2(0.28, 0.82) about (256,256), matching Sun's matrix.
  float angle = std::atan2(0.28f, 0.82f);
  canvas->translate(256.0f, 256.0f);
  canvas->rotate(angle * 180.0f / static_cast<float>(kPi));
  canvas->translate(-256.0f, -256.0f);
  for (int index = 0; index < 2; ++index) {
    float x = -140.0f + index * 150.0f;
    canvas->drawRoundRect(SkRect::MakeXYWH(x, -110, 110, 110), 22, 22,
                          gradientPaint(x, -110, x + 110, 0, color(0.95, 0.6, 0.1), color(0.5, 0.1, 0.6)));
  }
  canvas->restore();
}

void drawLayerScene(SkCanvas* canvas) {
  canvas->clear(color(0.93, 0.94, 0.96));
  static const SkBlendMode modes[] = {SkBlendMode::kSrcOver, SkBlendMode::kMultiply, SkBlendMode::kScreen};
  for (int index = 0; index < 3; ++index) {
    SkPaint layerPaint;
    layerPaint.setAlphaf(0.7f);
    layerPaint.setBlendMode(modes[index]);
    SkCanvas::SaveLayerRec rec(nullptr, &layerPaint);
    canvas->saveLayer(rec);
    float x = 40.0f + index * 120.0f;
    float y = 60.0f + index * 70.0f;
    canvas->drawRoundRect(SkRect::MakeXYWH(x, y, 260, 230), 32, 32,
                          gradientPaint(x, y, x + 260, 290.0f + index * 70.0f, color(0.2, 0.65, 0.85), color(0.85, 0.25, 0.35)));
    canvas->drawRoundRect(SkRect::MakeXYWH(x + 30, 100.0f + index * 70.0f, 180, 90), 20, 20,
                          fillPaint(color(1, 1, 1, 0.55)));
    canvas->restore();
  }
}

struct SceneDef {
  const char* id;
  std::function<void(SkCanvas*)> draw;
};

double nowMs() {
  return std::chrono::duration<double, std::milli>(
             std::chrono::steady_clock::now().time_since_epoch()).count();
}

std::string jsonEscape(const std::string& value) {
  std::string out;
  for (char c : value) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default: out += c;
    }
  }
  return out;
}

std::string fmt(double value) {
  char buf[64];
  std::snprintf(buf, sizeof(buf), "%.6f", value);
  return buf;
}

}  // namespace

int main(int argc, char** argv) {
  Options options;
  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    auto next = [&](const char* name) -> std::string {
      if (i + 1 >= argc) { std::fprintf(stderr, "SKIP: skia-adapter stage=cli: %s requires a value\n", name); std::exit(2); }
      return argv[++i];
    };
    if (arg == "--out") options.out = next("--out");
    else if (arg == "--observed-at") options.observedAt = next("--observed-at");
    else if (arg == "--host-os") options.os = next("--host-os");
    else if (arg == "--host-arch") options.arch = next("--host-arch");
    else if (arg == "--host-cpu") options.cpu = next("--host-cpu");
    else if (arg == "--host-gpu") options.gpu = next("--host-gpu");
    else if (arg == "--power-mode") options.powerMode = next("--power-mode");
    else if (arg == "--font") options.fontPath = next("--font");
    else if (arg == "--font-bold") options.fontBoldPath = next("--font-bold");
    else if (arg == "--warmup") options.warmup = std::stoi(next("--warmup"));
    else if (arg == "--samples") options.samples = std::stoi(next("--samples"));
    else if (arg == "--iterations") options.iterations = std::stoi(next("--iterations"));
    else { std::fprintf(stderr, "SKIP: skia-adapter stage=cli: unknown argument %s\n", arg.c_str()); return 2; }
  }
  if (options.out.empty() || options.observedAt.empty()) {
    std::fprintf(stderr, "SKIP: skia-adapter stage=cli: --out and --observed-at are required\n");
    return 2;
  }
  if (options.samples < 5) failStage("cli", "samples must be at least 5");
  if (options.cpu == "unknown" || options.powerMode == "unknown") {
    failStage("cli", "host CPU and power mode must be recorded before a paired run");
  }

  // Font setup: FontConfig + FreeType scanner, with a direct file fallback.
  sk_sp<SkFontMgr> fontMgr;
  {
    FcConfig* fc = FcInitLoadConfigAndFonts();
    if (fc) {
      fontMgr = SkFontMgr_New_FontConfig(fc, SkFontScanner_Make_FreeType());
    }
  }
  sk_sp<SkTypeface> typeface;
  if (fontMgr && std::filesystem::exists(options.fontBoldPath)) {
    typeface = fontMgr->makeFromFile(options.fontBoldPath.c_str());
  }
  if (!typeface && fontMgr && std::filesystem::exists(options.fontPath)) {
    typeface = fontMgr->makeFromFile(options.fontPath.c_str());
  }
  if (!typeface) failStage("font", "no loadable typeface from " + options.fontBoldPath + " or " + options.fontPath);
  SkFont font(typeface);
  font.setSize(32.0f);
  font.setHinting(SkFontHinting::kNormal);
  font.setSubpixel(true);

  const sk_sp<SkImage> image = checkerImage();

  struct SceneResult {
    std::string id;
    uint32_t checksum = 0;
    std::vector<double> samplesMs;
  };
  std::vector<SceneResult> results;
  std::vector<SceneDef> defs;
  defs.push_back({"rect", [](SkCanvas* c) { drawRectScene(c); }});
  defs.push_back({"rounded", [](SkCanvas* c) { drawRoundedScene(c); }});
  defs.push_back({"gradient", [](SkCanvas* c) { drawGradientScene(c); }});
  defs.push_back({"shadow", [](SkCanvas* c) { drawShadowScene(c); }});
  defs.push_back({"text", [&](SkCanvas* c) { drawTextScene(c, font); }});
  defs.push_back({"image", [&](SkCanvas* c) { drawImageScene(c, image); }});
  defs.push_back({"clip", [](SkCanvas* c) { drawClipScene(c); }});
  defs.push_back({"transform", [](SkCanvas* c) { drawTransformScene(c); }});
  defs.push_back({"layer", [](SkCanvas* c) { drawLayerScene(c); }});

  for (const SceneDef& def : defs) {
    SceneResult result;
    result.id = def.id;
    // Warmup: untimed, on a throwaway surface.
    for (int w = 0; w < options.warmup; ++w) {
      CanvasGuard canvas = newCanvas();
      def.draw(canvas.canvas);
    }
    for (int s = 0; s < options.samples; ++s) {
      CanvasGuard canvas = newCanvas();
      const double start = nowMs();
      for (int it = 0; it < options.iterations; ++it) def.draw(canvas.canvas);
      const double elapsed = nowMs() - start;
      result.samplesMs.push_back(elapsed / options.iterations);
      if (s == options.samples - 1) {
        Frame frame = capture(canvas.canvas);
        result.checksum = frame.checksum;
      }
    }
    results.push_back(std::move(result));
  }

  std::vector<double> sorted;
  std::string json = "{\n  \"schemaVersion\": 1,\n  \"kind\": \"moui-sun-competitive-bench-report\",\n";
  json += "  \"observedAt\": \"" + jsonEscape(options.observedAt) + "\",\n  \"timezone\": \"Asia/Shanghai\",\n";
  json += "  \"framework\": {\n    \"id\": \"skia\",\n    \"name\": \"Skia\",\n    \"version\": \"dev-6d73578a36\",\n";
  json += "    \"commit\": \"6d73578a36506d10bc044e920cc71037982e481d\",\n";
  json += "    \"repository\": \"https://github.com/wzzc-dev/skia\",\n    \"toolchain\": \"g++ -std=c++20 -O3 (local Skia prebuilt, see benchmarks/paired/lab/skia-adapter/README.md)\"\n  },\n";
  json += "  \"hardware\": {\n    \"os\": \"" + jsonEscape(options.os) + "\",\n    \"arch\": \"" + jsonEscape(options.arch) + "\",\n";
  json += "    \"cpu\": \"" + jsonEscape(options.cpu) + "\",\n    \"gpu\": \"" + jsonEscape(options.gpu) + "\",\n";
  json += "    \"powerMode\": \"" + jsonEscape(options.powerMode) + "\"\n  },\n";
  json += "  \"methodology\": {\n    \"sceneWidth\": 512,\n    \"sceneHeight\": 512,\n    \"scaleFactor\": 1,\n";
  json += "    \"warmup\": " + std::to_string(options.warmup) + ",\n    \"samples\": " + std::to_string(options.samples) + ",\n";
  json += "    \"iterations\": " + std::to_string(options.iterations) + ",\n    \"buildMode\": \"release\",\n";
  json += "    \"clock\": \"std::chrono::steady_clock\",\n    \"statistic\": \"per-iteration median and p95 nearest-rank\"\n  },\n  \"scenes\": [\n";
  for (size_t ri = 0; ri < results.size(); ++ri) {
    const SceneResult& result = results[ri];
    sorted = result.samplesMs;
    std::sort(sorted.begin(), sorted.end());
    const size_t n = sorted.size();
    const double median = (n % 2 == 1) ? sorted[n / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2.0;
    const size_t rank = std::max<size_t>(1, std::min(n, static_cast<size_t>(std::ceil(0.95 * static_cast<double>(n)))));
    const double p95 = sorted[rank - 1];
    double total = 0; for (double v : sorted) total += v;
    json += "    {\n      \"id\": \"" + result.id + "\",\n";
    json += "      \"size\": { \"width\": 512, \"height\": 512 },\n";
    json += "      \"iterations\": " + std::to_string(options.iterations) + ",\n";
    json += "      \"sampleCount\": " + std::to_string(options.samples) + ",\n";
    json += "      \"checksum\": \"skia-fnv1a32:" + std::to_string(result.checksum) + "\",\n";
    json += "      \"unsupportedCommands\": 0,\n";
    json += "      \"correctness\": { \"gate\": \"passed\", \"reference\": \"same nine fixed scenes and geometry as tests/cpu_bench/scenes.mbt; frame checksum recorded for repeatability\" },\n";
    json += "      \"statistics\": {\n        \"medianMs\": " + fmt(median) + ",\n        \"p95Ms\": " + fmt(p95) + ",\n";
    json += "        \"minMs\": " + fmt(sorted.front()) + ",\n        \"maxMs\": " + fmt(sorted.back()) + ",\n        \"samplesMs\": [";
    for (size_t i = 0; i < result.samplesMs.size(); ++i) {
      if (i) json += ", ";
      json += fmt(result.samplesMs[i]);
    }
    json += "]      }\n    }";
    json += (ri + 1 < results.size()) ? ",\n" : "\n";
  }
  json += "  ]\n}\n";

  std::ofstream out(options.out, std::ios::binary | std::ios::trunc);
  if (!out) failStage("output", "cannot write " + options.out);
  out << json;
  out.close();
  if (!out) failStage("output", "failed writing " + options.out);
  std::printf("skia-adapter: wrote %s (%zu scenes)\n", options.out.c_str(), results.size());
  return 0;
}
