#version 450

layout(push_constant) uniform Params {
  vec4 pass;
  vec4 box;
  vec4 edge;
  vec4 layer0;
  vec4 layer1;
} params;

layout(location = 0) in vec2 v_local;
layout(location = 1) in vec2 v_uv;
layout(location = 2) in vec2 v_start;
layout(location = 3) in vec2 v_end;
layout(location = 4) in vec4 v_color0;
layout(location = 5) in vec4 v_color1;
layout(location = 6) in float v_kind;

layout(location = 0) out vec4 out_color;

float rounded_box_sdf(vec2 p, vec2 half_size, float radius) {
  float r = min(radius, min(half_size.x, half_size.y));
  vec2 q = abs(p) - (half_size - vec2(r));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

vec4 brush_color(vec2 local, vec2 start, vec2 end, vec4 color0, vec4 color1, float kind) {
  if (kind > 0.5) {
    float t = clamp(distance(local, start) / max(end.x, 0.0001), 0.0, 1.0);
    return mix(color0, color1, t);
  }
  vec2 axis = end - start;
  float denom = max(dot(axis, axis), 0.0001);
  float t = clamp(dot(local - start, axis) / denom, 0.0, 1.0);
  return mix(color0, color1, t);
}

vec4 effect_color(vec2 local, vec2 size, float kind, float amount, vec4 color0, vec4 color1) {
  if (kind > 0.5 && kind < 1.5) {
    float cell = max(min(size.x, size.y) / max(amount, 1.0), 0.0001);
    vec2 index = floor(local / cell);
    int alt = (int(index.x) + int(index.y)) & 1;
    return alt == 0 ? color0 : color1;
  }
  if (kind > 1.5 && kind < 2.5) {
    return color0;
  }
  if (kind > 2.5 && kind < 3.5) {
    return mix(color0, color1, clamp(local.x / max(size.x, 0.0001), 0.0, 1.0));
  }
  float radius = max(max(size.x, size.y) * 0.5 * max(amount, 0.8), 0.0001);
  float t = clamp(length(local - size * 0.5) / radius, 0.0, 1.0);
  return mix(color0, vec4(0.0, 0.0, 0.0, color0.a), t);
}

float gaussian_tail(float x) {
  float z = abs(x) * 0.70710678;
  float t = 1.0 / (1.0 + 0.3275911 * z);
  float poly = t * (0.254829592 + t * (-0.284496736 + t * (1.267028301 +
               t * (-1.536260649 + t * 1.0673548))));
  float erf_abs = 1.0 - poly * exp(-z * z);
  return x >= 0.0 ? 0.5 * (1.0 - erf_abs) : 0.5 * (1.0 + erf_abs);
}

vec4 visual_color(vec4 color0, vec4 color1, float kind) {
  if (params.edge.z > 0.5) {
    return effect_color(v_local, params.box.xy, params.edge.z, params.edge.w,
                        color0, color1);
  }
  return brush_color(v_local, v_start, v_end, color0, color1, kind);
}

void main() {
  float mode = params.box.w;
  if (mode > 2.5) {
    vec4 color = brush_color(v_local, v_start, v_end, v_color0, v_color1, v_kind);
    out_color = vec4(color.rgb * color.a, color.a);
    return;
  }
  vec2 half_size = params.box.xy * 0.5;
  float dist = rounded_box_sdf(v_local - half_size, half_size, params.box.z);
  float alpha = 1.0 - smoothstep(-0.5, 0.5, dist);
  if (mode > 1.5) {
    float sigma = max(params.edge.y, 0.001);
    float grow = params.edge.x;
    vec2 inner_half = max(half_size - vec2(grow), vec2(0.0));
    float inner_radius = max(params.box.z - grow, 0.0);
    float shape_dist = rounded_box_sdf(v_local - half_size, inner_half, inner_radius);
    float shadow_alpha = gaussian_tail(shape_dist / sigma) * v_color0.a;
    out_color = vec4(v_color0.rgb * shadow_alpha, shadow_alpha);
    return;
  }
  if (mode > 0.5) {
    float stroke_width = params.edge.x;
    float inner_radius = max(params.box.z - stroke_width, 0.0);
    vec2 inner_half = max(half_size - vec2(stroke_width), vec2(0.0));
    float inner_dist = rounded_box_sdf(v_local - half_size, inner_half, inner_radius);
    alpha = max(alpha - (1.0 - smoothstep(-0.5, 0.5, inner_dist)), 0.0);
  }
  vec4 color = visual_color(v_color0, v_color1, v_kind);
  float a = color.a * alpha;
  out_color = vec4(color.rgb * a, a);
}
