struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vertex_main(
  @location(0) clip_position: vec2f,
  @location(1) uv: vec2f,
) -> VertexOutput {
  return VertexOutput(vec4f(clip_position, 0.0, 1.0), uv);
}

@group(0) @binding(0)
var image_texture: texture_2d<f32>;

@group(0) @binding(1)
var image_sampler: sampler;

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
  return textureSampleLevel(image_texture, image_sampler, input.uv, 0.0);
}
