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

layout(set = 0, binding = 0) uniform sampler2D coverage;

layout(location = 0) out vec4 out_color;

void main() {
  vec4 tinted = v_color0 * texture(coverage, v_uv);
  out_color = vec4(tinted.rgb * tinted.a, tinted.a);
}
