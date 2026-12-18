#version 450

layout(location = 0) in vec2 position;
layout(location = 1) in vec2 local;
layout(location = 2) in vec2 uv;
layout(location = 3) in vec2 start;
layout(location = 4) in vec2 end;
layout(location = 5) in vec4 color0;
layout(location = 6) in vec4 color1;
layout(location = 7) in float kind;

layout(push_constant) uniform Params {
  vec4 pass;
  vec4 box;
  vec4 edge;
  vec4 layer0;
  vec4 layer1;
} params;

layout(location = 0) out vec2 v_local;
layout(location = 1) out vec2 v_uv;
layout(location = 2) out vec2 v_start;
layout(location = 3) out vec2 v_end;
layout(location = 4) out vec4 v_color0;
layout(location = 5) out vec4 v_color1;
layout(location = 6) out float v_kind;

void main() {
  gl_Position = vec4(
    position.x * params.pass.x + params.pass.z,
    position.y * params.pass.y + params.pass.w,
    0.0,
    1.0
  );
  v_local = local;
  v_uv = uv;
  v_start = start;
  v_end = end;
  v_color0 = color0;
  v_color1 = color1;
  v_kind = kind;
}
