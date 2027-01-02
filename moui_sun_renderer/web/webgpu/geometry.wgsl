struct GeometryVertex {
  @builtin(position) position: vec4<f32>,
  @location(0) color_a: vec4<f32>,
  @location(1) color_b: vec4<f32>,
  @location(2) gradient: vec4<f32>,
  @location(3) params: vec2<f32>,
}

@vertex
fn vertex_main(
  @location(0) clip: vec2<f32>,
  @location(1) color_a: vec4<f32>,
  @location(2) color_b: vec4<f32>,
  @location(3) gradient: vec4<f32>,
  @location(4) params: vec2<f32>,
) -> GeometryVertex {
  var output: GeometryVertex;
  output.position = vec4<f32>(clip, 0.0, 1.0);
  output.color_a = color_a;
  output.color_b = color_b;
  output.gradient = gradient;
  output.params = params;
  return output;
}

@fragment
fn fragment_main(input: GeometryVertex) -> @location(0) vec4<f32> {
  if (input.params.y < 0.5) {
    return input.color_a;
  }
  let pixel = vec2<f32>(input.position.x, input.position.y);
  let offset = pixel - input.gradient.xy;
  let length_sq = input.params.x;
  let t = clamp(
    (offset.x * input.gradient.z + offset.y * input.gradient.w) / length_sq,
    0.0,
    1.0,
  );
  return mix(input.color_a, input.color_b, t);
}
