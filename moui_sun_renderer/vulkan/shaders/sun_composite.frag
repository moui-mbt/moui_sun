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

layout(set = 0, binding = 0) uniform sampler2D source_texture;

layout(location = 0) out vec4 out_color;

float rounded_box_sdf(vec2 p, vec2 half_size, float radius) {
  float r = min(radius, min(half_size.x, half_size.y));
  vec2 q = abs(p) - (half_size - vec2(r));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  float kind = params.layer0.w;
  float amount = params.layer1.x;
  vec4 sample_color = texture(source_texture, v_uv);
  if (kind > 5.5 && kind < 7.5) {
    bool blur_x = kind < 6.5;
    float sigma = max(amount, 1.0);
    float stride = max(sigma / 6.0, 1.0);
    int support = int(min(ceil(2.0 * sigma / stride), 12.0));
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int index = -support; index <= support; index++) {
      float offset = float(index) * stride;
      float weight = exp(-offset * offset / (2.0 * sigma * sigma));
      vec2 delta = blur_x ? vec2(offset * params.layer1.y, 0.0)
                          : vec2(0.0, offset * params.layer1.z);
      sum += texture(source_texture, v_uv + delta) * weight;
      total += weight;
    }
    sample_color = sum / total;
  }
  float alpha = sample_color.a;
  vec4 straight = vec4(alpha > 0.0001 ? sample_color.rgb / alpha : vec3(0.0), alpha);
  vec4 filtered = straight;
  if (kind > 1.5 && kind < 2.5) {
    float l = dot(straight.rgb, vec3(0.2126, 0.7152, 0.0722));
    filtered.rgb = clamp(mix(vec3(l), straight.rgb, amount), vec3(0.0), vec3(1.0));
  } else if (kind > 2.5 && kind < 3.5) {
    filtered.rgb = clamp(straight.rgb + (amount - 1.0), vec3(0.0), vec3(1.0));
  } else if (kind > 3.5 && kind < 4.5) {
    filtered.rgb = clamp((straight.rgb - 0.5) * amount + 0.5, vec3(0.0), vec3(1.0));
  }
  float mask_alpha = 1.0;
  if (params.layer0.y > 0.5) {
    vec2 half_size = params.box.xy * 0.5;
    float dist = rounded_box_sdf(v_local - half_size, half_size, params.layer0.z);
    mask_alpha = 1.0 - smoothstep(-0.5, 0.5, dist);
  }
  float factor = clamp(params.layer0.x * mask_alpha, 0.0, 1.0);
  out_color = vec4(filtered.rgb * filtered.a * factor, filtered.a * factor);
}
