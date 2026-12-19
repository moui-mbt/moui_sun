// Internal Sun GLES backend: system EGL/GLES, offscreen RGBA8 readback, and the
// shared 76-byte visual wire geometry consumed by the Metal/Vulkan/D3D12 paths.
//
// Linux resolves libEGL.so.1 and libGLESv2.so.2 at runtime through dlopen so a
// host without a driver returns a typed probe status instead of failing to
// link. Android builds use the NDK's system EGL/GLES headers and link against
// the platform libEGL/libGLESv2 libraries. No headers, wrappers, ANGLE bundle,
// or third-party graphics libraries are vendored here.

#include "moonbit.h"

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(__ANDROID__)
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#else
#include <dlfcn.h>
#endif

#ifndef SUN_GLES_EXPORT
#define SUN_GLES_EXPORT MOONBIT_FFI_EXPORT
#endif

#define SUN_GLES_INFO_BYTES 768
#define SUN_GLES_VERTEX_BYTES 76
#define SUN_GLES_ITEM_BYTES 36
#define SUN_GLES_SHAPE_BYTES 144

#define SUN_GLES_OK 1
#define SUN_GLES_LOADER_MISSING 2
#define SUN_GLES_NO_DISPLAY 3
#define SUN_GLES_NO_DEVICE 4
#define SUN_GLES_UNSUPPORTED 5
#define SUN_GLES_INIT_FAILED 6

#define SUN_EGL_ALPHA_SIZE 0x3021
#define SUN_EGL_BLUE_SIZE 0x3022
#define SUN_EGL_GREEN_SIZE 0x3023
#define SUN_EGL_RED_SIZE 0x3024
#define SUN_EGL_SURFACE_TYPE 0x3033
#define SUN_EGL_RENDERABLE_TYPE 0x3040
#define SUN_EGL_HEIGHT 0x3056
#define SUN_EGL_WIDTH 0x3057
#define SUN_EGL_CONTEXT_CLIENT_VERSION 0x3098
#define SUN_EGL_NONE 0x3038
#define SUN_EGL_PBUFFER_BIT 0x0001
#define SUN_EGL_OPENGL_ES2_BIT 0x0004
#define SUN_EGL_OPENGL_ES_API 0x30A0
#define SUN_EGL_PLATFORM_SURFACELESS_MESA 0x31DF
#define SUN_EGL_NO_ERROR 0x3000

#define SUN_GL_COLOR_BUFFER_BIT 0x00004000
#define SUN_GL_RGBA 0x1908
#define SUN_GL_UNSIGNED_BYTE 0x1401
#define SUN_GL_FLOAT 0x1406
#define SUN_GL_NO_ERROR 0
#define SUN_GL_TRIANGLES 0x0004
#define SUN_GL_ARRAY_BUFFER 0x8892
#define SUN_GL_STATIC_DRAW 0x88E4
#define SUN_GL_BLEND 0x0BE2
#define SUN_GL_DITHER 0x0BD0
#define SUN_GL_SCISSOR_TEST 0x0C11
#define SUN_GL_ONE 1
#define SUN_GL_ONE_MINUS_SRC_ALPHA 0x0303
#define SUN_GL_VERTEX_SHADER 0x8B31
#define SUN_GL_FRAGMENT_SHADER 0x8B30
#define SUN_GL_COMPILE_STATUS 0x8B81
#define SUN_GL_LINK_STATUS 0x8B82
#define SUN_GL_VENDOR 0x1F00
#define SUN_GL_RENDERER 0x1F01
#define SUN_GL_VERSION 0x1F02
#define SUN_GL_TEXTURE_2D 0x0DE1
#define SUN_GL_TEXTURE0 0x84C0
#define SUN_GL_TEXTURE_MAG_FILTER 0x2800
#define SUN_GL_TEXTURE_MIN_FILTER 0x2801
#define SUN_GL_TEXTURE_WRAP_S 0x2802
#define SUN_GL_TEXTURE_WRAP_T 0x2803
#define SUN_GL_NEAREST 0x2600
#define SUN_GL_CLAMP_TO_EDGE 0x812F

#if defined(__ANDROID__)
typedef EGLDisplay SunEglDisplay;
typedef EGLConfig SunEglConfig;
typedef EGLSurface SunEglSurface;
typedef EGLContext SunEglContext;
typedef EGLint SunEglInt;
typedef EGLBoolean SunEglBoolean;
typedef EGLenum SunEglEnum;
typedef GLint SunGlInt;
typedef GLuint SunGlUint;
typedef GLenum SunGlEnum;
typedef GLsizei SunGlSizei;
typedef GLboolean SunGlBoolean;
typedef GLfloat SunGlFloat;
typedef GLbyte SunGlByte;
typedef GLubyte SunGlUByte;
typedef GLchar SunGlChar;
typedef GLsizeiptr SunGlSizeiptr;
typedef GLintptr SunGlIntptr;
typedef void (*SunEglProc)(void);
#else
typedef void *SunEglDisplay;
typedef void *SunEglConfig;
typedef void *SunEglSurface;
typedef void *SunEglContext;
typedef int32_t SunEglInt;
typedef uint32_t SunEglBoolean;
typedef uint32_t SunEglEnum;
typedef int32_t SunGlInt;
typedef uint32_t SunGlUint;
typedef uint32_t SunGlEnum;
typedef int32_t SunGlSizei;
typedef uint8_t SunGlBoolean;
typedef float SunGlFloat;
typedef int8_t SunGlByte;
typedef uint8_t SunGlUByte;
typedef char SunGlChar;
typedef intptr_t SunGlSizeiptr;
typedef intptr_t SunGlIntptr;
typedef void *SunEglProc;
#endif

typedef SunEglDisplay (*SunPfnEglGetDisplay)(void *);
typedef SunEglBoolean (*SunPfnEglInitialize)(SunEglDisplay, SunEglInt *,
                                             SunEglInt *);
typedef SunEglBoolean (*SunPfnEglBindAPI)(SunEglEnum);
typedef SunEglBoolean (*SunPfnEglChooseConfig)(SunEglDisplay,
                                               const SunEglInt *,
                                               SunEglConfig *, SunEglInt,
                                               SunEglInt *);
typedef SunEglBoolean (*SunPfnEglGetConfigAttrib)(SunEglDisplay,
                                                  SunEglConfig, SunEglInt,
                                                  SunEglInt *);
typedef SunEglBoolean (*SunPfnEglGetConfigs)(SunEglDisplay, SunEglConfig *,
                                             SunEglInt, SunEglInt *);
typedef SunEglContext (*SunPfnEglCreateContext)(
  SunEglDisplay, SunEglConfig, SunEglContext, const SunEglInt *);
typedef SunEglBoolean (*SunPfnEglDestroyContext)(SunEglDisplay,
                                                 SunEglContext);
typedef SunEglSurface (*SunPfnEglCreatePbufferSurface)(
  SunEglDisplay, SunEglConfig, const SunEglInt *);
typedef SunEglBoolean (*SunPfnEglDestroySurface)(SunEglDisplay,
                                                 SunEglSurface);
typedef SunEglBoolean (*SunPfnEglMakeCurrent)(SunEglDisplay, SunEglSurface,
                                              SunEglSurface, SunEglContext);
typedef SunEglInt (*SunPfnEglGetError)(void);
typedef const char *(*SunPfnEglQueryString)(SunEglDisplay, SunEglInt);
typedef SunEglBoolean (*SunPfnEglTerminate)(SunEglDisplay);
typedef SunEglProc (*SunPfnEglGetProcAddress)(const char *);
typedef SunEglDisplay (*SunPfnEglGetPlatformDisplayExt)(
  SunEglEnum, void *, const SunEglInt *);

typedef void (*SunPfnGlViewport)(SunGlInt, SunGlInt, SunGlSizei, SunGlSizei);
typedef void (*SunPfnGlScissor)(SunGlInt, SunGlInt, SunGlSizei, SunGlSizei);
typedef void (*SunPfnGlClearColor)(SunGlFloat, SunGlFloat, SunGlFloat,
                                   SunGlFloat);
typedef void (*SunPfnGlClear)(SunGlEnum);
typedef void (*SunPfnGlEnable)(SunGlEnum);
typedef void (*SunPfnGlDisable)(SunGlEnum);
typedef void (*SunPfnGlBlendFunc)(SunGlEnum, SunGlEnum);
typedef SunGlUint (*SunPfnGlCreateShader)(SunGlEnum);
typedef void (*SunPfnGlShaderSource)(SunGlUint, SunGlSizei,
                                     const SunGlChar *const *, const SunGlInt *);
typedef void (*SunPfnGlCompileShader)(SunGlUint);
typedef void (*SunPfnGlGetShaderiv)(SunGlUint, SunGlEnum, SunGlInt *);
typedef void (*SunPfnGlGetShaderInfoLog)(SunGlUint, SunGlSizei, SunGlSizei *,
                                         SunGlChar *);
typedef void (*SunPfnGlDeleteShader)(SunGlUint);
typedef SunGlUint (*SunPfnGlCreateProgram)(void);
typedef void (*SunPfnGlAttachShader)(SunGlUint, SunGlUint);
typedef void (*SunPfnGlBindAttribLocation)(SunGlUint, SunGlUint,
                                           const SunGlChar *);
typedef void (*SunPfnGlLinkProgram)(SunGlUint);
typedef void (*SunPfnGlGetProgramiv)(SunGlUint, SunGlEnum, SunGlInt *);
typedef void (*SunPfnGlGetProgramInfoLog)(SunGlUint, SunGlSizei, SunGlSizei *,
                                          SunGlChar *);
typedef void (*SunPfnGlDeleteProgram)(SunGlUint);
typedef void (*SunPfnGlUseProgram)(SunGlUint);
typedef SunGlInt (*SunPfnGlGetUniformLocation)(SunGlUint, const SunGlChar *);
typedef void (*SunPfnGlUniform4f)(SunGlInt, SunGlFloat, SunGlFloat,
                                  SunGlFloat, SunGlFloat);
typedef void (*SunPfnGlUniform1i)(SunGlInt, SunGlInt);
typedef void (*SunPfnGlGenBuffers)(SunGlSizei, SunGlUint *);
typedef void (*SunPfnGlBindBuffer)(SunGlEnum, SunGlUint);
typedef void (*SunPfnGlBufferData)(SunGlEnum, SunGlSizeiptr, const void *,
                                   SunGlEnum);
typedef void (*SunPfnGlDeleteBuffers)(SunGlSizei, const SunGlUint *);
typedef void (*SunPfnGlEnableVertexAttribArray)(SunGlUint);
typedef void (*SunPfnGlDisableVertexAttribArray)(SunGlUint);
typedef void (*SunPfnGlVertexAttribPointer)(SunGlUint, SunGlInt, SunGlEnum,
                                            SunGlBoolean, SunGlSizei,
                                            const void *);
typedef void (*SunPfnGlDrawArrays)(SunGlEnum, SunGlInt, SunGlSizei);
typedef void (*SunPfnGlFinish)(void);
typedef void (*SunPfnGlReadPixels)(SunGlInt, SunGlInt, SunGlSizei, SunGlSizei,
                                   SunGlEnum, SunGlEnum, void *);
typedef SunGlEnum (*SunPfnGlGetError)(void);
typedef const SunGlUByte *(*SunPfnGlGetString)(SunGlEnum);
typedef void (*SunPfnGlGenTextures)(SunGlSizei, SunGlUint *);
typedef void (*SunPfnGlBindTexture)(SunGlEnum, SunGlUint);
typedef void (*SunPfnGlTexImage2D)(SunGlEnum, SunGlInt, SunGlInt, SunGlSizei,
                                   SunGlSizei, SunGlInt, SunGlEnum, SunGlEnum,
                                   const void *);
typedef void (*SunPfnGlTexParameteri)(SunGlEnum, SunGlEnum, SunGlInt);
typedef void (*SunPfnGlActiveTexture)(SunGlEnum);
typedef void (*SunPfnGlDeleteTextures)(SunGlSizei, const SunGlUint *);

typedef struct {
  SunPfnEglGetDisplay get_display;
  SunPfnEglInitialize initialize;
  SunPfnEglBindAPI bind_api;
  SunPfnEglChooseConfig choose_config;
  SunPfnEglGetConfigAttrib get_config_attrib;
  SunPfnEglGetConfigs get_configs;
  SunPfnEglCreateContext create_context;
  SunPfnEglDestroyContext destroy_context;
  SunPfnEglCreatePbufferSurface create_pbuffer;
  SunPfnEglDestroySurface destroy_surface;
  SunPfnEglMakeCurrent make_current;
  SunPfnEglGetError get_error;
  SunPfnEglQueryString query_string;
  SunPfnEglTerminate terminate;
  SunPfnEglGetProcAddress get_proc_address;
  SunPfnEglGetPlatformDisplayExt get_platform_display;
  SunPfnGlViewport viewport;
  SunPfnGlScissor scissor;
  SunPfnGlClearColor clear_color;
  SunPfnGlClear clear;
  SunPfnGlEnable enable;
  SunPfnGlDisable disable;
  SunPfnGlBlendFunc blend_func;
  SunPfnGlCreateShader create_shader;
  SunPfnGlShaderSource shader_source;
  SunPfnGlCompileShader compile_shader;
  SunPfnGlGetShaderiv get_shaderiv;
  SunPfnGlGetShaderInfoLog get_shader_info_log;
  SunPfnGlDeleteShader delete_shader;
  SunPfnGlCreateProgram create_program;
  SunPfnGlAttachShader attach_shader;
  SunPfnGlBindAttribLocation bind_attrib_location;
  SunPfnGlLinkProgram link_program;
  SunPfnGlGetProgramiv get_programiv;
  SunPfnGlGetProgramInfoLog get_program_info_log;
  SunPfnGlDeleteProgram delete_program;
  SunPfnGlUseProgram use_program;
  SunPfnGlGetUniformLocation get_uniform_location;
  SunPfnGlUniform4f uniform4f;
  SunPfnGlUniform1i uniform1i;
  SunPfnGlGenBuffers gen_buffers;
  SunPfnGlBindBuffer bind_buffer;
  SunPfnGlBufferData buffer_data;
  SunPfnGlDeleteBuffers delete_buffers;
  SunPfnGlEnableVertexAttribArray enable_vertex_attrib_array;
  SunPfnGlDisableVertexAttribArray disable_vertex_attrib_array;
  SunPfnGlVertexAttribPointer vertex_attrib_pointer;
  SunPfnGlDrawArrays draw_arrays;
  SunPfnGlFinish finish;
  SunPfnGlReadPixels read_pixels;
  SunPfnGlGetError get_gl_error;
  SunPfnGlGetString get_string;
  SunPfnGlGenTextures gen_textures;
  SunPfnGlBindTexture bind_texture;
  SunPfnGlTexImage2D tex_image_2d;
  SunPfnGlTexParameteri tex_parameter_i;
  SunPfnGlActiveTexture active_texture;
  SunPfnGlDeleteTextures delete_textures;
} SunGlesApi;

typedef struct {
  void *egl_library;
  void *gles_library;
  SunGlesApi api;
  SunEglDisplay display;
  SunEglConfig config;
  SunEglSurface initial_surface;
  SunEglContext context;
  SunGlUint program;
  SunGlInt uniform_pass;
  SunGlInt uniform_box;
  SunGlInt uniform_edge;
  SunGlUint program_image;
  SunGlInt image_uniform_pass;
  SunGlInt image_uniform_sampler;
  SunGlUint program_composite;
  SunGlInt composite_uniform_pass;
  SunGlInt composite_uniform_sampler;
  SunGlInt composite_uniform_layer;
  char info[SUN_GLES_INFO_BYTES];
  uint32_t info_len;
} SunGlesContext;

static const char *const sun_gles_vertex_source =
  "attribute vec2 a_position;\n"
  "attribute vec2 a_local;\n"
  "attribute vec2 a_uv;\n"
  "attribute vec2 a_start;\n"
  "attribute vec2 a_end;\n"
  "attribute vec4 a_color0;\n"
  "attribute vec4 a_color1;\n"
  "attribute float a_kind;\n"
  "uniform vec4 u_pass;\n"
  "varying vec2 v_local;\n"
  "varying vec2 v_uv;\n"
  "varying vec2 v_start;\n"
  "varying vec2 v_end;\n"
  "varying vec4 v_color0;\n"
  "varying vec4 v_color1;\n"
  "varying float v_kind;\n"
  "void main() {\n"
  "  gl_Position = vec4(a_position.x * u_pass.x + u_pass.z,\n"
  "                     a_position.y * u_pass.y + u_pass.w, 0.0, 1.0);\n"
  "  v_local = a_local;\n"
  "  v_uv = a_uv;\n"
  "  v_start = a_start;\n"
  "  v_end = a_end;\n"
  "  v_color0 = a_color0;\n"
  "  v_color1 = a_color1;\n"
  "  v_kind = a_kind;\n"
  "}\n";

static const char *const sun_gles_fragment_source =
  "#ifdef GL_FRAGMENT_PRECISION_HIGH\n"
  "precision highp float;\n"
  "#else\n"
  "precision mediump float;\n"
  "#endif\n"
  "uniform vec4 u_box;\n"
  "uniform vec4 u_edge;\n"
  "varying vec2 v_local;\n"
  "varying vec2 v_uv;\n"
  "varying vec2 v_start;\n"
  "varying vec2 v_end;\n"
  "varying vec4 v_color0;\n"
  "varying vec4 v_color1;\n"
  "varying float v_kind;\n"
  "float rounded_box_sdf(vec2 p, vec2 half_size, float radius) {\n"
  "  float r = min(radius, min(half_size.x, half_size.y));\n"
  "  vec2 q = abs(p) - (half_size - vec2(r));\n"
  "  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;\n"
  "}\n"
  "vec4 brush_color(vec2 local, vec2 start, vec2 end, vec4 color0,\n"
  "                 vec4 color1, float kind) {\n"
  "  if (kind > 0.5) {\n"
  "    float t = clamp(distance(local, start) / max(end.x, 0.0001),\n"
  "                    0.0, 1.0);\n"
  "    return mix(color0, color1, t);\n"
  "  }\n"
  "  vec2 axis = end - start;\n"
  "  float denom = max(dot(axis, axis), 0.0001);\n"
  "  float t = clamp(dot(local - start, axis) / denom, 0.0, 1.0);\n"
  "  return mix(color0, color1, t);\n"
  "}\n"
  "vec4 effect_color(vec2 local, vec2 size, float kind, float amount,\n"
  "                  vec4 color0, vec4 color1) {\n"
  "  if (kind > 0.5 && kind < 1.5) {\n"
  "    float cell = max(min(size.x, size.y) / max(amount, 1.0), 0.0001);\n"
  "    vec2 index = floor(local / cell);\n"
  "    float parity = mod(index.x + index.y, 2.0);\n"
  "    if (parity < 0.5) return color0;\n"
  "    return color1;\n"
  "  }\n"
  "  if (kind > 1.5 && kind < 2.5) return color0;\n"
  "  if (kind > 2.5 && kind < 3.5) {\n"
  "    return mix(color0, color1,\n"
  "               clamp(local.x / max(size.x, 0.0001), 0.0, 1.0));\n"
  "  }\n"
  "  float radius = max(max(size.x, size.y) * 0.5 * max(amount, 0.8),\n"
  "                     0.0001);\n"
  "  float t = clamp(length(local - size * 0.5) / radius, 0.0, 1.0);\n"
  "  return mix(color0, vec4(0.0, 0.0, 0.0, color0.a), t);\n"
  "}\n"
  "float gaussian_tail(float x) {\n"
  "  float z = abs(x) * 0.70710678;\n"
  "  float t = 1.0 / (1.0 + 0.3275911 * z);\n"
  "  float poly = t * (0.254829592 + t * (-0.284496736 +\n"
  "               t * (1.267028301 + t * (-1.536260649 + t * 1.0673548))));\n"
  "  float erf_abs = 1.0 - poly * exp(-z * z);\n"
  "  if (x >= 0.0) return 0.5 * (1.0 - erf_abs);\n"
  "  return 0.5 * (1.0 + erf_abs);\n"
  "}\n"
  "vec4 visual_color(vec4 color0, vec4 color1, float kind) {\n"
  "  if (u_edge.z > 0.5) {\n"
  "    return effect_color(v_local, u_box.xy, u_edge.z, u_edge.w,\n"
  "                        color0, color1);\n"
  "  }\n"
  "  return brush_color(v_local, v_start, v_end, color0, color1, kind);\n"
  "}\n"
  "void main() {\n"
  "  float mode = u_box.w;\n"
  "  if (mode > 2.5) {\n"
  "    vec4 color = brush_color(v_local, v_start, v_end, v_color0,\n"
  "                             v_color1, v_kind);\n"
  "    gl_FragColor = vec4(color.rgb * color.a, color.a);\n"
  "    return;\n"
  "  }\n"
  "  vec2 half_size = u_box.xy * 0.5;\n"
  "  float dist = rounded_box_sdf(v_local - half_size, half_size, u_box.z);\n"
  "  float alpha = 1.0 - smoothstep(-0.5, 0.5, dist);\n"
  "  if (mode > 1.5) {\n"
  "    float sigma = max(u_edge.y, 0.001);\n"
  "    float grow = u_edge.x;\n"
  "    vec2 inner_half = max(half_size - vec2(grow), vec2(0.0));\n"
  "    float inner_radius = max(u_box.z - grow, 0.0);\n"
  "    float shape_dist = rounded_box_sdf(v_local - half_size, inner_half,\n"
  "                                       inner_radius);\n"
  "    float shadow_alpha = gaussian_tail(shape_dist / sigma) * v_color0.a;\n"
  "    gl_FragColor = vec4(v_color0.rgb * shadow_alpha, shadow_alpha);\n"
  "    return;\n"
  "  }\n"
  "  if (mode > 0.5) {\n"
  "    float stroke_width = u_edge.x;\n"
  "    float inner_radius = max(u_box.z - stroke_width, 0.0);\n"
  "    vec2 inner_half = max(half_size - vec2(stroke_width), vec2(0.0));\n"
  "    float inner_dist = rounded_box_sdf(v_local - half_size, inner_half,\n"
  "                                       inner_radius);\n"
  "    alpha = max(alpha - (1.0 - smoothstep(-0.5, 0.5, inner_dist)), 0.0);\n"
  "  }\n"
  "  vec4 color = visual_color(v_color0, v_color1, v_kind);\n"
  "  float a = color.a * alpha;\n"
  "  gl_FragColor = vec4(color.rgb * a, a);\n"
  "}\n";

static const char *const sun_gles_image_fragment_source =
  "#ifdef GL_FRAGMENT_PRECISION_HIGH\n"
  "precision highp float;\n"
  "#else\n"
  "precision mediump float;\n"
  "#endif\n"
  "uniform sampler2D u_image;\n"
  "varying vec2 v_uv;\n"
  "varying vec4 v_color0;\n"
  "void main() {\n"
  "  gl_FragColor = texture2D(u_image, v_uv) * v_color0.a;\n"
  "}\n";

static const char *const sun_gles_composite_fragment_source =
  "#ifdef GL_FRAGMENT_PRECISION_HIGH\n"
  "precision highp float;\n"
  "#else\n"
  "precision mediump float;\n"
  "#endif\n"
  "uniform sampler2D u_image;\n"
  "uniform vec4 u_layer;\n"
  "varying vec2 v_uv;\n"
  "void main() {\n"
  "  vec4 sample_color = texture2D(u_image, v_uv);\n"
  "  float alpha = sample_color.a;\n"
  "  vec3 straight = alpha > 0.0001 ? sample_color.rgb / alpha : vec3(0.0);\n"
  "  float factor = clamp(u_layer.x, 0.0, 1.0);\n"
  "  gl_FragColor = vec4(straight.rgb * alpha * factor, alpha * factor);\n"
  "}\n";

static void sun_gles_copy_info(SunGlesContext *context, const char *text) {
  if (context == NULL) {
    return;
  }
  if (text == NULL) {
    text = "";
  }
  size_t length = strlen(text);
  if (length >= sizeof(context->info)) {
    length = sizeof(context->info) - 1;
  }
  memcpy(context->info, text, length);
  context->info[length] = '\0';
  context->info_len = (uint32_t) length;
}

static int32_t sun_gles_read_i32_signed(const uint8_t *bytes, size_t offset) {
  int32_t value = 0;
  memcpy(&value, bytes + offset, sizeof(value));
  return value;
}

static float sun_gles_read_f32(const uint8_t *bytes, size_t offset) {
  float value = 0.0f;
  memcpy(&value, bytes + offset, sizeof(value));
  return value;
}

static void sun_gles_destroy_context(SunGlesContext *context);

#if defined(__ANDROID__)
static int sun_gles_load_api(SunGlesContext *context) {
  SunGlesApi *api = &context->api;
  api->get_display = eglGetDisplay;
  api->initialize = eglInitialize;
  api->bind_api = eglBindAPI;
  api->choose_config = eglChooseConfig;
  api->get_config_attrib = eglGetConfigAttrib;
  api->get_configs = eglGetConfigs;
  api->create_context = eglCreateContext;
  api->destroy_context = eglDestroyContext;
  api->create_pbuffer = eglCreatePbufferSurface;
  api->destroy_surface = eglDestroySurface;
  api->make_current = eglMakeCurrent;
  api->get_error = eglGetError;
  api->query_string = eglQueryString;
  api->terminate = eglTerminate;
  api->get_proc_address = eglGetProcAddress;
  api->get_platform_display = NULL;
  api->viewport = glViewport;
  api->scissor = glScissor;
  api->clear_color = glClearColor;
  api->clear = glClear;
  api->enable = glEnable;
  api->disable = glDisable;
  api->blend_func = glBlendFunc;
  api->create_shader = glCreateShader;
  api->shader_source = glShaderSource;
  api->compile_shader = glCompileShader;
  api->get_shaderiv = glGetShaderiv;
  api->get_shader_info_log = glGetShaderInfoLog;
  api->delete_shader = glDeleteShader;
  api->create_program = glCreateProgram;
  api->attach_shader = glAttachShader;
  api->bind_attrib_location = glBindAttribLocation;
  api->link_program = glLinkProgram;
  api->get_programiv = glGetProgramiv;
  api->get_program_info_log = glGetProgramInfoLog;
  api->delete_program = glDeleteProgram;
  api->use_program = glUseProgram;
  api->get_uniform_location = glGetUniformLocation;
  api->uniform4f = glUniform4f;
  api->uniform1i = glUniform1i;
  api->gen_buffers = glGenBuffers;
  api->bind_buffer = glBindBuffer;
  api->buffer_data = glBufferData;
  api->delete_buffers = glDeleteBuffers;
  api->enable_vertex_attrib_array = glEnableVertexAttribArray;
  api->disable_vertex_attrib_array = glDisableVertexAttribArray;
  api->vertex_attrib_pointer = glVertexAttribPointer;
  api->draw_arrays = glDrawArrays;
  api->finish = glFinish;
  api->read_pixels = glReadPixels;
  api->get_gl_error = glGetError;
  api->get_string = glGetString;
  api->gen_textures = glGenTextures;
  api->bind_texture = glBindTexture;
  api->tex_image_2d = glTexImage2D;
  api->tex_parameter_i = glTexParameteri;
  api->active_texture = glActiveTexture;
  api->delete_textures = glDeleteTextures;
  return 1;
}
#else
#define SUN_GLES_LOAD(field, name)                                             \
  do {                                                                         \
    void *symbol = dlsym(context->egl_library, name);                           \
    if (symbol == NULL) {                                                       \
      goto missing;                                                             \
    }                                                                           \
    memcpy(&context->api.field, &symbol, sizeof(symbol));                       \
  } while (0)

#define SUN_GLES_LOAD_GL(field, name)                                          \
  do {                                                                         \
    void *symbol = dlsym(context->gles_library, name);                          \
    if (symbol == NULL) {                                                       \
      goto missing;                                                             \
    }                                                                           \
    if (sizeof(context->api.field) != sizeof(symbol)) {                         \
      goto missing;                                                             \
    }                                                                           \
    memcpy(&context->api.field, &symbol, sizeof(symbol));                       \
  } while (0)

static int sun_gles_load_api(SunGlesContext *context) {
  context->egl_library = dlopen("libEGL.so.1", RTLD_NOW | RTLD_LOCAL);
  if (context->egl_library == NULL) {
    context->egl_library = dlopen("libEGL.so", RTLD_NOW | RTLD_LOCAL);
  }
  if (context->egl_library == NULL) {
    sun_gles_copy_info(context, "system EGL loader libEGL.so.1 is not available");
    return 0;
  }
  context->gles_library = dlopen("libGLESv2.so.2", RTLD_NOW | RTLD_LOCAL);
  if (context->gles_library == NULL) {
    context->gles_library = dlopen("libGLESv2.so", RTLD_NOW | RTLD_LOCAL);
  }
  if (context->gles_library == NULL) {
    context->gles_library = dlopen("libGLESv3.so", RTLD_NOW | RTLD_LOCAL);
  }
  if (context->gles_library == NULL) {
    sun_gles_copy_info(
      context, "system GLES loader libGLESv2.so.2/libGLESv3.so is not available");
    return 0;
  }
  SUN_GLES_LOAD(get_display, "eglGetDisplay");
  SUN_GLES_LOAD(initialize, "eglInitialize");
  SUN_GLES_LOAD(bind_api, "eglBindAPI");
  SUN_GLES_LOAD(choose_config, "eglChooseConfig");
  SUN_GLES_LOAD(get_config_attrib, "eglGetConfigAttrib");
  SUN_GLES_LOAD(get_configs, "eglGetConfigs");
  SUN_GLES_LOAD(create_context, "eglCreateContext");
  SUN_GLES_LOAD(destroy_context, "eglDestroyContext");
  SUN_GLES_LOAD(create_pbuffer, "eglCreatePbufferSurface");
  SUN_GLES_LOAD(destroy_surface, "eglDestroySurface");
  SUN_GLES_LOAD(make_current, "eglMakeCurrent");
  SUN_GLES_LOAD(get_error, "eglGetError");
  SUN_GLES_LOAD(query_string, "eglQueryString");
  SUN_GLES_LOAD(terminate, "eglTerminate");
  SUN_GLES_LOAD(get_proc_address, "eglGetProcAddress");
  SUN_GLES_LOAD_GL(viewport, "glViewport");
  SUN_GLES_LOAD_GL(scissor, "glScissor");
  SUN_GLES_LOAD_GL(clear_color, "glClearColor");
  SUN_GLES_LOAD_GL(clear, "glClear");
  SUN_GLES_LOAD_GL(enable, "glEnable");
  SUN_GLES_LOAD_GL(disable, "glDisable");
  SUN_GLES_LOAD_GL(blend_func, "glBlendFunc");
  SUN_GLES_LOAD_GL(create_shader, "glCreateShader");
  SUN_GLES_LOAD_GL(shader_source, "glShaderSource");
  SUN_GLES_LOAD_GL(compile_shader, "glCompileShader");
  SUN_GLES_LOAD_GL(get_shaderiv, "glGetShaderiv");
  SUN_GLES_LOAD_GL(get_shader_info_log, "glGetShaderInfoLog");
  SUN_GLES_LOAD_GL(delete_shader, "glDeleteShader");
  SUN_GLES_LOAD_GL(create_program, "glCreateProgram");
  SUN_GLES_LOAD_GL(attach_shader, "glAttachShader");
  SUN_GLES_LOAD_GL(bind_attrib_location, "glBindAttribLocation");
  SUN_GLES_LOAD_GL(link_program, "glLinkProgram");
  SUN_GLES_LOAD_GL(get_programiv, "glGetProgramiv");
  SUN_GLES_LOAD_GL(get_program_info_log, "glGetProgramInfoLog");
  SUN_GLES_LOAD_GL(delete_program, "glDeleteProgram");
  SUN_GLES_LOAD_GL(use_program, "glUseProgram");
  SUN_GLES_LOAD_GL(get_uniform_location, "glGetUniformLocation");
  SUN_GLES_LOAD_GL(uniform4f, "glUniform4f");
  SUN_GLES_LOAD_GL(uniform1i, "glUniform1i");
  SUN_GLES_LOAD_GL(gen_buffers, "glGenBuffers");
  SUN_GLES_LOAD_GL(bind_buffer, "glBindBuffer");
  SUN_GLES_LOAD_GL(buffer_data, "glBufferData");
  SUN_GLES_LOAD_GL(delete_buffers, "glDeleteBuffers");
  SUN_GLES_LOAD_GL(enable_vertex_attrib_array, "glEnableVertexAttribArray");
  SUN_GLES_LOAD_GL(disable_vertex_attrib_array, "glDisableVertexAttribArray");
  SUN_GLES_LOAD_GL(vertex_attrib_pointer, "glVertexAttribPointer");
  SUN_GLES_LOAD_GL(draw_arrays, "glDrawArrays");
  SUN_GLES_LOAD_GL(finish, "glFinish");
  SUN_GLES_LOAD_GL(read_pixels, "glReadPixels");
  SUN_GLES_LOAD_GL(get_gl_error, "glGetError");
  SUN_GLES_LOAD_GL(get_string, "glGetString");
  SUN_GLES_LOAD_GL(gen_textures, "glGenTextures");
  SUN_GLES_LOAD_GL(bind_texture, "glBindTexture");
  SUN_GLES_LOAD_GL(tex_image_2d, "glTexImage2D");
  SUN_GLES_LOAD_GL(tex_parameter_i, "glTexParameteri");
  SUN_GLES_LOAD_GL(active_texture, "glActiveTexture");
  SUN_GLES_LOAD_GL(delete_textures, "glDeleteTextures");
  // EGL 1.5 exposes eglGetPlatformDisplay directly; older loaders expose the
  // EXT entry point through eglGetProcAddress. Mesa's surfaceless platform is
  // reachable through either, and is what lets a headless Linux host use
  // llvmpipe without an X11 or Wayland display server.
  void *platform_symbol = dlsym(context->egl_library, "eglGetPlatformDisplay");
  if (platform_symbol != NULL &&
      sizeof(platform_symbol) == sizeof(context->api.get_platform_display)) {
    memcpy(&context->api.get_platform_display, &platform_symbol,
           sizeof(platform_symbol));
  }
  if (context->api.get_platform_display == NULL) {
    SunEglProc platform_proc =
      context->api.get_proc_address("eglGetPlatformDisplayEXT");
    if (platform_proc != NULL &&
        sizeof(SunEglProc) == sizeof(context->api.get_platform_display)) {
      memcpy(&context->api.get_platform_display, &platform_proc,
             sizeof(SunEglProc));
    }
  }
  return 1;

missing:
  sun_gles_copy_info(context, "required system EGL/GLES symbols are unavailable");
  return 0;
}

#undef SUN_GLES_LOAD
#undef SUN_GLES_LOAD_GL
#endif

static SunEglDisplay sun_gles_open_display(SunGlesContext *context,
                                           SunEglInt *major,
                                           SunEglInt *minor) {
  SunEglDisplay display =
    context->api.get_display(NULL);
  if (display != NULL && context->api.initialize(display, major, minor)) {
    return display;
  }
  if (display != NULL) {
    context->api.terminate(display);
  }
  display = NULL;
  if (context->api.get_platform_display != NULL) {
    display = context->api.get_platform_display(
      SUN_EGL_PLATFORM_SURFACELESS_MESA, NULL, NULL);
    if (display != NULL && context->api.initialize(display, major, minor)) {
      return display;
    }
    if (display != NULL) {
      context->api.terminate(display);
    }
  }
  return NULL;
}

static int sun_gles_select_config(SunGlesContext *context) {
  const SunEglInt attributes[] = {
    SUN_EGL_RED_SIZE,
    8,
    SUN_EGL_GREEN_SIZE,
    8,
    SUN_EGL_BLUE_SIZE,
    8,
    SUN_EGL_ALPHA_SIZE,
    8,
    SUN_EGL_RENDERABLE_TYPE,
    SUN_EGL_OPENGL_ES2_BIT,
    SUN_EGL_SURFACE_TYPE,
    SUN_EGL_PBUFFER_BIT,
    SUN_EGL_NONE,
  };
  SunEglConfig config = NULL;
  SunEglInt count = 0;
  if (!context->api.choose_config(context->display, attributes, &config, 1,
                                  &count) ||
      count <= 0) {
    SunEglInt total = 0;
    context->api.get_configs(context->display, NULL, 0, &total);
    if (total <= 0) {
      sun_gles_copy_info(context, "no EGL device/config is available");
      return SUN_GLES_NO_DEVICE;
    }
    sun_gles_copy_info(
      context,
      "no RGBA8 offscreen GLES2 EGL config is available");
    return SUN_GLES_UNSUPPORTED;
  }
  SunEglInt red = 0;
  SunEglInt green = 0;
  SunEglInt blue = 0;
  SunEglInt alpha = 0;
  if (!context->api.get_config_attrib(context->display, config,
                                      SUN_EGL_RED_SIZE, &red) ||
      !context->api.get_config_attrib(context->display, config,
                                      SUN_EGL_GREEN_SIZE, &green) ||
      !context->api.get_config_attrib(context->display, config,
                                      SUN_EGL_BLUE_SIZE, &blue) ||
      !context->api.get_config_attrib(context->display, config,
                                      SUN_EGL_ALPHA_SIZE, &alpha) ||
      red != 8 || green != 8 || blue != 8 || alpha != 8) {
    sun_gles_copy_info(
      context, "selected EGL config is not an RGBA8 offscreen target");
    return SUN_GLES_UNSUPPORTED;
  }
  context->config = config;
  return SUN_GLES_OK;
}

static SunEglSurface sun_gles_create_pbuffer(
  SunGlesContext *context,
  SunGlInt width,
  SunGlInt height) {
  const SunEglInt attributes[] = {
    SUN_EGL_WIDTH,
    width,
    SUN_EGL_HEIGHT,
    height,
    SUN_EGL_NONE,
  };
  return context->api.create_pbuffer(context->display, context->config,
                                     attributes);
}

static void sun_gles_shader_log(SunGlesContext *context, SunGlUint shader) {
  char log[512];
  SunGlSizei length = 0;
  memset(log, 0, sizeof(log));
  context->api.get_shader_info_log(shader, (SunGlSizei) (sizeof(log) - 1),
                                   &length, log);
  sun_gles_copy_info(context, log[0] == '\0' ? "GLES shader compile failed"
                                             : log);
}

static int sun_gles_link_program(
  SunGlesContext *context,
  const char *fragment_source,
  SunGlUint *out_program,
  const char *failure_label) {
  *out_program = 0;
  SunGlUint vertex = context->api.create_shader(SUN_GL_VERTEX_SHADER);
  SunGlUint fragment = context->api.create_shader(SUN_GL_FRAGMENT_SHADER);
  if (vertex == 0 || fragment == 0) {
    sun_gles_copy_info(context, failure_label);
    if (vertex != 0) context->api.delete_shader(vertex);
    if (fragment != 0) context->api.delete_shader(fragment);
    return 0;
  }
  const SunGlChar *vertex_source = sun_gles_vertex_source;
  const SunGlChar *fragment_text = fragment_source;
  context->api.shader_source(vertex, 1, &vertex_source, NULL);
  context->api.shader_source(fragment, 1, &fragment_text, NULL);
  context->api.compile_shader(vertex);
  context->api.compile_shader(fragment);
  SunGlInt compiled = 0;
  context->api.get_shaderiv(vertex, SUN_GL_COMPILE_STATUS, &compiled);
  if (compiled == 0) {
    sun_gles_shader_log(context, vertex);
    context->api.delete_shader(vertex);
    context->api.delete_shader(fragment);
    return 0;
  }
  compiled = 0;
  context->api.get_shaderiv(fragment, SUN_GL_COMPILE_STATUS, &compiled);
  if (compiled == 0) {
    sun_gles_shader_log(context, fragment);
    context->api.delete_shader(vertex);
    context->api.delete_shader(fragment);
    return 0;
  }
  SunGlUint program = context->api.create_program();
  if (program == 0) {
    sun_gles_copy_info(context, failure_label);
    context->api.delete_shader(vertex);
    context->api.delete_shader(fragment);
    return 0;
  }
  context->api.attach_shader(program, vertex);
  context->api.attach_shader(program, fragment);
  context->api.bind_attrib_location(program, 0, "a_position");
  context->api.bind_attrib_location(program, 1, "a_local");
  context->api.bind_attrib_location(program, 2, "a_uv");
  context->api.bind_attrib_location(program, 3, "a_start");
  context->api.bind_attrib_location(program, 4, "a_end");
  context->api.bind_attrib_location(program, 5, "a_color0");
  context->api.bind_attrib_location(program, 6, "a_color1");
  context->api.bind_attrib_location(program, 7, "a_kind");
  context->api.link_program(program);
  SunGlInt linked = 0;
  context->api.get_programiv(program, SUN_GL_LINK_STATUS, &linked);
  if (linked == 0) {
    char log[512];
    SunGlSizei length = 0;
    memset(log, 0, sizeof(log));
    context->api.get_program_info_log(program,
                                      (SunGlSizei) (sizeof(log) - 1),
                                      &length, log);
    sun_gles_copy_info(context, log[0] == '\0' ? failure_label
                                               : log);
    context->api.delete_program(program);
    context->api.delete_shader(vertex);
    context->api.delete_shader(fragment);
    return 0;
  }
  context->api.delete_shader(vertex);
  context->api.delete_shader(fragment);
  *out_program = program;
  return 1;
}

static int sun_gles_build_program(SunGlesContext *context) {
  SunGlUint program = 0;
  if (!sun_gles_link_program(context, sun_gles_fragment_source, &program,
                             "GLES visual program link failed")) {
    return 0;
  }
  context->uniform_pass =
    context->api.get_uniform_location(program, "u_pass");
  context->uniform_box = context->api.get_uniform_location(program, "u_box");
  context->uniform_edge =
    context->api.get_uniform_location(program, "u_edge");
  if (context->uniform_pass < 0 || context->uniform_box < 0 ||
      context->uniform_edge < 0) {
    sun_gles_copy_info(context, "GLES program is missing required visual uniforms");
    context->api.delete_program(program);
    context->program = 0;
    return 0;
  }
  context->program = program;
  return 1;
}

static int sun_gles_build_texture_programs(SunGlesContext *context) {
  SunGlUint image_program = 0;
  if (!sun_gles_link_program(context, sun_gles_image_fragment_source,
                             &image_program,
                             "GLES image program link failed")) {
    return 0;
  }
  context->program_image = image_program;
  context->image_uniform_pass =
    context->api.get_uniform_location(image_program, "u_pass");
  context->image_uniform_sampler =
    context->api.get_uniform_location(image_program, "u_image");
  if (context->image_uniform_pass < 0 ||
      context->image_uniform_sampler < 0) {
    sun_gles_copy_info(context,
                       "GLES image program is missing required uniforms");
    context->api.delete_program(image_program);
    context->program_image = 0;
    return 0;
  }
  SunGlUint composite_program = 0;
  if (!sun_gles_link_program(context, sun_gles_composite_fragment_source,
                             &composite_program,
                             "GLES composite program link failed")) {
    context->api.delete_program(image_program);
    context->program_image = 0;
    return 0;
  }
  context->program_composite = composite_program;
  context->composite_uniform_pass =
    context->api.get_uniform_location(composite_program, "u_pass");
  context->composite_uniform_sampler =
    context->api.get_uniform_location(composite_program, "u_image");
  context->composite_uniform_layer =
    context->api.get_uniform_location(composite_program, "u_layer");
  if (context->composite_uniform_pass < 0 ||
      context->composite_uniform_sampler < 0 ||
      context->composite_uniform_layer < 0) {
    sun_gles_copy_info(context,
                       "GLES composite program is missing required uniforms");
    context->api.delete_program(composite_program);
    context->api.delete_program(image_program);
    context->program_composite = 0;
    context->program_image = 0;
    return 0;
  }
  return 1;
}

static int sun_gles_create_context(SunGlesContext **out, int *status) {
  if (out == NULL || status == NULL) {
    return 0;
  }
  *out = NULL;
  SunGlesContext *context =
    (SunGlesContext *) calloc(1, sizeof(SunGlesContext));
  if (context == NULL) {
    *status = SUN_GLES_INIT_FAILED;
    return 0;
  }
  if (!sun_gles_load_api(context)) {
    *status = SUN_GLES_LOADER_MISSING;
    *out = context;
    return 0;
  }
  SunEglInt major = 0;
  SunEglInt minor = 0;
  context->display = sun_gles_open_display(context, &major, &minor);
  if (context->display == NULL) {
    sun_gles_copy_info(
      context,
      "no EGL display is available (neither default nor Mesa surfaceless)");
    *status = SUN_GLES_NO_DISPLAY;
    *out = context;
    return 0;
  }
  if (!context->api.bind_api(SUN_EGL_OPENGL_ES_API)) {
    sun_gles_copy_info(context, "EGL OpenGL ES API binding failed");
    *status = SUN_GLES_UNSUPPORTED;
    *out = context;
    return 0;
  }
  int config_status = sun_gles_select_config(context);
  if (config_status != SUN_GLES_OK) {
    *status = config_status;
    *out = context;
    return 0;
  }
  context->initial_surface = sun_gles_create_pbuffer(context, 1, 1);
  if (context->initial_surface == NULL) {
    sun_gles_copy_info(context, "EGL pbuffer creation failed");
    *status = SUN_GLES_INIT_FAILED;
    *out = context;
    return 0;
  }
  const SunEglInt context_attributes[] = {
    SUN_EGL_CONTEXT_CLIENT_VERSION,
    2,
    SUN_EGL_NONE,
  };
  context->context = context->api.create_context(
    context->display, context->config, NULL, context_attributes);
  if (context->context == NULL) {
    sun_gles_copy_info(context, "EGL GLES2 context creation failed");
    *status = SUN_GLES_INIT_FAILED;
    *out = context;
    return 0;
  }
  if (!context->api.make_current(context->display, context->initial_surface,
                                 context->initial_surface, context->context)) {
    sun_gles_copy_info(context, "EGL GLES2 context could not become current");
    *status = SUN_GLES_INIT_FAILED;
    *out = context;
    return 0;
  }
  const SunGlUByte *vendor = context->api.get_string(SUN_GL_VENDOR);
  const SunGlUByte *renderer = context->api.get_string(SUN_GL_RENDERER);
  const SunGlUByte *version = context->api.get_string(SUN_GL_VERSION);
  if (vendor == NULL || renderer == NULL || version == NULL ||
      renderer[0] == '\0' || version[0] == '\0') {
    sun_gles_copy_info(context, "GLES vendor/renderer/version strings are unavailable");
    *status = SUN_GLES_INIT_FAILED;
    *out = context;
    return 0;
  }
  char report[SUN_GLES_INFO_BYTES];
  snprintf(report, sizeof(report), "%s\n%s\n%s\nGLES2\n",
           (const char *) vendor, (const char *) renderer,
           (const char *) version);
  sun_gles_copy_info(context, report);
  if (!sun_gles_build_program(context)) {
    *status = SUN_GLES_INIT_FAILED;
    *out = context;
    return 0;
  }
  if (!sun_gles_build_texture_programs(context)) {
    *status = SUN_GLES_INIT_FAILED;
    *out = context;
    return 0;
  }
  *status = SUN_GLES_OK;
  *out = context;
  return 1;
}

static void sun_gles_destroy_context(SunGlesContext *context) {
  if (context == NULL) {
    return;
  }
  if (context->display != NULL) {
    if (context->program != 0 && context->context != NULL &&
        context->api.delete_program != NULL) {
      context->api.delete_program(context->program);
    }
    if (context->program_image != 0 && context->context != NULL &&
        context->api.delete_program != NULL) {
      context->api.delete_program(context->program_image);
    }
    if (context->program_composite != 0 && context->context != NULL &&
        context->api.delete_program != NULL) {
      context->api.delete_program(context->program_composite);
    }
    if (context->context != NULL && context->api.make_current != NULL) {
      context->api.make_current(context->display, NULL, NULL, NULL);
      context->api.destroy_context(context->display, context->context);
    }
    if (context->initial_surface != NULL &&
        context->api.destroy_surface != NULL) {
      context->api.destroy_surface(context->display,
                                   context->initial_surface);
    }
    if (context->api.terminate != NULL) {
      context->api.terminate(context->display);
    }
  }
#if !defined(__ANDROID__)
  if (context->gles_library != NULL) {
    dlclose(context->gles_library);
  }
  if (context->egl_library != NULL) {
    dlclose(context->egl_library);
  }
#endif
  free(context);
}

SUN_GLES_EXPORT
int32_t moui_gles_probe(moonbit_bytes_t out, int32_t out_bytes) {
  SunGlesContext *context = NULL;
  int status = SUN_GLES_INIT_FAILED;
  (void) sun_gles_create_context(&context, &status);
  const char *text = "";
  uint32_t length = 0;
  if (context != NULL) {
    text = context->info;
    length = context->info_len;
  }
  if (out != NULL && out_bytes > 0) {
    int32_t copy_length = (int32_t) length;
    if (copy_length > out_bytes) {
      copy_length = out_bytes;
    }
    memcpy(out, text, (size_t) copy_length);
  }
  sun_gles_destroy_context(context);
  return status;
}

SUN_GLES_EXPORT
uint64_t moui_gles_context_create(void) {
  SunGlesContext *context = NULL;
  int status = SUN_GLES_INIT_FAILED;
  if (!sun_gles_create_context(&context, &status)) {
    sun_gles_destroy_context(context);
    return 0;
  }
  return (uint64_t) (uintptr_t) context;
}

SUN_GLES_EXPORT
int32_t moui_gles_context_info(uint64_t handle, moonbit_bytes_t out,
                               int32_t out_bytes) {
  SunGlesContext *context = (SunGlesContext *) (uintptr_t) handle;
  if (context == NULL || out == NULL || out_bytes <= 0) {
    return 0;
  }
  int32_t length = (int32_t) context->info_len;
  if (length > out_bytes) {
    length = out_bytes;
  }
  memcpy(out, context->info, (size_t) length);
  return length;
}

SUN_GLES_EXPORT
int32_t moui_gles_draw_proof(
  uint64_t handle, int32_t width, int32_t height, double red, double green,
  double blue, double alpha, moonbit_bytes_t vertices, int32_t vertex_bytes,
  moonbit_bytes_t items, int32_t item_bytes, moonbit_bytes_t shapes,
  int32_t shape_bytes, moonbit_bytes_t layers, int32_t layer_bytes,
  moonbit_bytes_t texture, int32_t texture_bytes, int32_t texture_width,
  int32_t texture_height, moonbit_bytes_t output, int32_t output_bytes) {
  (void) layers;
  (void) layer_bytes;
  SunGlesContext *context = (SunGlesContext *) (uintptr_t) handle;
  if (context == NULL || width <= 0 || height <= 0 || output == NULL ||
      output_bytes <= 0) {
    return 0;
  }
  uint64_t required_output =
    (uint64_t) width * (uint64_t) height * 4u;
  if (required_output > (uint64_t) output_bytes) {
    return 0;
  }
  if (vertex_bytes < 0 || item_bytes < 0 || shape_bytes < 0 ||
      vertex_bytes % SUN_GLES_VERTEX_BYTES != 0 ||
      item_bytes % SUN_GLES_ITEM_BYTES != 0 ||
      (vertices == NULL && vertex_bytes != 0) ||
      (items == NULL && item_bytes != 0) || shapes == NULL ||
      (texture == NULL && texture_bytes != 0)) {
    return 0;
  }
  int32_t vertex_count = vertex_bytes / SUN_GLES_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_GLES_ITEM_BYTES;
  if ((uint64_t) shape_bytes <
      (uint64_t) item_count * (uint64_t) SUN_GLES_SHAPE_BYTES) {
    return 0;
  }
  int needs_texture = 0;
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + (size_t) index * SUN_GLES_ITEM_BYTES;
    int32_t pipeline = sun_gles_read_i32_signed(item, 24);
    int32_t owner = sun_gles_read_i32_signed(item, 32);
    if ((pipeline != 0 && pipeline != 2 && pipeline != 3) ||
        (owner != -1 && owner != 0)) {
      return 0;
    }
    if (pipeline != 0) {
      needs_texture = 1;
    }
    int32_t first = sun_gles_read_i32_signed(item, 0);
    int32_t count = sun_gles_read_i32_signed(item, 4);
    if (first < 0 || count <= 0 || first + count > vertex_count) {
      return 0;
    }
  }
  if (needs_texture) {
    if (texture_width <= 0 || texture_height <= 0 || texture_bytes < 0 ||
        texture == NULL) {
      return 0;
    }
    uint64_t required_texture =
      (uint64_t) texture_width * (uint64_t) texture_height * 4u;
    if (required_texture > (uint64_t) texture_bytes) {
      return 0;
    }
  }
  SunEglSurface surface = sun_gles_create_pbuffer(context, width, height);
  if (surface == NULL) {
    return 0;
  }
  if (!context->api.make_current(context->display, surface, surface,
                                 context->context)) {
    context->api.destroy_surface(context->display, surface);
    return 0;
  }
  context->api.viewport(0, 0, width, height);
  context->api.disable(SUN_GL_DITHER);
  context->api.disable(SUN_GL_SCISSOR_TEST);
  context->api.enable(SUN_GL_BLEND);
  context->api.blend_func(SUN_GL_ONE, SUN_GL_ONE_MINUS_SRC_ALPHA);
  context->api.clear_color((SunGlFloat) red, (SunGlFloat) green,
                           (SunGlFloat) blue, (SunGlFloat) alpha);
  context->api.clear(SUN_GL_COLOR_BUFFER_BIT);
  SunGlUint texture_id = 0;
  if (needs_texture) {
    context->api.gen_textures(1, &texture_id);
    if (texture_id == 0) {
      context->api.make_current(context->display, NULL, NULL, NULL);
      context->api.destroy_surface(context->display, surface);
      return 0;
    }
    context->api.active_texture(SUN_GL_TEXTURE0);
    context->api.bind_texture(SUN_GL_TEXTURE_2D, texture_id);
    context->api.tex_image_2d(
      SUN_GL_TEXTURE_2D, 0, SUN_GL_RGBA, texture_width, texture_height, 0,
      SUN_GL_RGBA, SUN_GL_UNSIGNED_BYTE, (const void *) texture);
    context->api.tex_parameter_i(SUN_GL_TEXTURE_2D,
                                 SUN_GL_TEXTURE_MIN_FILTER, SUN_GL_NEAREST);
    context->api.tex_parameter_i(SUN_GL_TEXTURE_2D,
                                 SUN_GL_TEXTURE_MAG_FILTER, SUN_GL_NEAREST);
    context->api.tex_parameter_i(SUN_GL_TEXTURE_2D,
                                 SUN_GL_TEXTURE_WRAP_S, SUN_GL_CLAMP_TO_EDGE);
    context->api.tex_parameter_i(SUN_GL_TEXTURE_2D,
                                 SUN_GL_TEXTURE_WRAP_T, SUN_GL_CLAMP_TO_EDGE);
  }
  if (item_count > 0 && vertex_bytes > 0) {
    SunGlUint vertex_buffer = 0;
    context->api.gen_buffers(1, &vertex_buffer);
    context->api.bind_buffer(SUN_GL_ARRAY_BUFFER, vertex_buffer);
    context->api.buffer_data(SUN_GL_ARRAY_BUFFER,
                             (SunGlSizeiptr) vertex_bytes, vertices,
                             SUN_GL_STATIC_DRAW);
    const SunGlUint stride = SUN_GLES_VERTEX_BYTES;
    context->api.enable_vertex_attrib_array(0);
    context->api.vertex_attrib_pointer(0, 2, SUN_GL_FLOAT, 0, stride,
                                       (const void *) (uintptr_t) 0);
    context->api.enable_vertex_attrib_array(1);
    context->api.vertex_attrib_pointer(1, 2, SUN_GL_FLOAT, 0, stride,
                                       (const void *) (uintptr_t) 8);
    context->api.enable_vertex_attrib_array(2);
    context->api.vertex_attrib_pointer(2, 2, SUN_GL_FLOAT, 0, stride,
                                       (const void *) (uintptr_t) 16);
    context->api.enable_vertex_attrib_array(3);
    context->api.vertex_attrib_pointer(3, 2, SUN_GL_FLOAT, 0, stride,
                                       (const void *) (uintptr_t) 24);
    context->api.enable_vertex_attrib_array(4);
    context->api.vertex_attrib_pointer(4, 2, SUN_GL_FLOAT, 0, stride,
                                       (const void *) (uintptr_t) 32);
    context->api.enable_vertex_attrib_array(5);
    context->api.vertex_attrib_pointer(5, 4, SUN_GL_FLOAT, 0, stride,
                                       (const void *) (uintptr_t) 40);
    context->api.enable_vertex_attrib_array(6);
    context->api.vertex_attrib_pointer(6, 4, SUN_GL_FLOAT, 0, stride,
                                       (const void *) (uintptr_t) 56);
    context->api.enable_vertex_attrib_array(7);
    context->api.vertex_attrib_pointer(7, 1, SUN_GL_FLOAT, 0, stride,
                                       (const void *) (uintptr_t) 72);
    SunGlUint active_program = 0;
    for (int32_t index = 0; index < item_count; index++) {
      const uint8_t *item = items + (size_t) index * SUN_GLES_ITEM_BYTES;
      int32_t pipeline = sun_gles_read_i32_signed(item, 24);
      int32_t x = sun_gles_read_i32_signed(item, 8);
      int32_t y = sun_gles_read_i32_signed(item, 12);
      int32_t item_width = sun_gles_read_i32_signed(item, 16);
      int32_t item_height = sun_gles_read_i32_signed(item, 20);
      if (x < 0) {
        item_width += x;
        x = 0;
      }
      if (y < 0) {
        item_height += y;
        y = 0;
      }
      if (x + item_width > width) {
        item_width = width - x;
      }
      if (y + item_height > height) {
        item_height = height - y;
      }
      if (item_width <= 0 || item_height <= 0 || x < 0 || y < 0) {
        continue;
      }
      const uint8_t *shape =
        shapes + (size_t) index * SUN_GLES_SHAPE_BYTES;
      float box_width = sun_gles_read_f32(shape, 0);
      float box_height = sun_gles_read_f32(shape, 4);
      float box_radius = sun_gles_read_f32(shape, 8);
      float box_mode = sun_gles_read_f32(shape, 12);
      float stroke_width = sun_gles_read_f32(shape, 16);
      float blur_radius = sun_gles_read_f32(shape, 20);
      float effect_kind = sun_gles_read_f32(shape, 24);
      float effect_amount = sun_gles_read_f32(shape, 28);
      if (pipeline == 2) {
        if (active_program != context->program_image) {
          context->api.use_program(context->program_image);
          active_program = context->program_image;
        }
        context->api.uniform4f(context->image_uniform_pass, 1.0f, -1.0f,
                               0.0f, 0.0f);
        context->api.uniform1i(context->image_uniform_sampler, 0);
      } else if (pipeline == 3) {
        if (active_program != context->program_composite) {
          context->api.use_program(context->program_composite);
          active_program = context->program_composite;
        }
        context->api.uniform4f(context->composite_uniform_pass, 1.0f, -1.0f,
                               0.0f, 0.0f);
        context->api.uniform1i(context->composite_uniform_sampler, 0);
        context->api.uniform4f(
          context->composite_uniform_layer,
          sun_gles_read_f32(shape, 32),
          sun_gles_read_f32(shape, 36),
          sun_gles_read_f32(shape, 40),
          sun_gles_read_f32(shape, 44));
      } else {
        if (active_program != context->program) {
          context->api.use_program(context->program);
          active_program = context->program;
        }
        context->api.uniform4f(context->uniform_pass, 1.0f, -1.0f, 0.0f,
                               0.0f);
        context->api.uniform4f(context->uniform_box, box_width, box_height,
                               box_radius, box_mode);
        context->api.uniform4f(context->uniform_edge, stroke_width,
                               blur_radius, effect_kind, effect_amount);
      }
      context->api.scissor(x, y, item_width, item_height);
      context->api.enable(SUN_GL_SCISSOR_TEST);
      int32_t first = sun_gles_read_i32_signed(item, 0);
      int32_t count = sun_gles_read_i32_signed(item, 4);
      context->api.draw_arrays(SUN_GL_TRIANGLES, first, count);
    }
    context->api.disable(SUN_GL_SCISSOR_TEST);
    context->api.disable_vertex_attrib_array(0);
    context->api.disable_vertex_attrib_array(1);
    context->api.disable_vertex_attrib_array(2);
    context->api.disable_vertex_attrib_array(3);
    context->api.disable_vertex_attrib_array(4);
    context->api.disable_vertex_attrib_array(5);
    context->api.disable_vertex_attrib_array(6);
    context->api.disable_vertex_attrib_array(7);
    context->api.delete_buffers(1, &vertex_buffer);
  }
  context->api.finish();
  SunGlEnum gl_error = context->api.get_gl_error();
  if (gl_error != SUN_GL_NO_ERROR) {
    if (texture_id != 0) {
      context->api.delete_textures(1, &texture_id);
    }
    context->api.make_current(context->display, NULL, NULL, NULL);
    context->api.destroy_surface(context->display, surface);
    return 0;
  }
  context->api.read_pixels(0, 0, width, height, SUN_GL_RGBA,
                           SUN_GL_UNSIGNED_BYTE, output);
  gl_error = context->api.get_gl_error();
  if (texture_id != 0) {
    context->api.delete_textures(1, &texture_id);
  }
  context->api.make_current(context->display, NULL, NULL, NULL);
  context->api.destroy_surface(context->display, surface);
  if (gl_error != SUN_GL_NO_ERROR) {
    return 0;
  }
  return 1;
}

SUN_GLES_EXPORT
void moui_gles_context_release(uint64_t handle) {
  sun_gles_destroy_context((SunGlesContext *) (uintptr_t) handle);
}
