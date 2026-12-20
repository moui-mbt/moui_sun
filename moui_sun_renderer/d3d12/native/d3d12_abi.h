// Minimal, dependency-free Direct3D 12 / DXGI ABI declarations for the
// internal Sun backend.
//
// The real backend loads the system `d3d12.dll`, `dxgi.dll`, and
// `d3dcompiler_47.dll` at runtime and links only system import libraries
// (`d3d12.lib`, `dxgi.lib`, `user32.lib`, `kernel32.lib`). It does not require
// DirectXMath, DX12 helpers, `d3dcompiler_47.lib`, or a third-party wrapper,
// just as `vulkan_abi.h` mirrors the Khronos ABI for the Vulkan route. Every
// Direct3D/DXGI entry point and COM method below is resolved dynamically;
// native-window creation uses the system user32/kernel32 ABI. These
// declarations mirror the Windows x64 ABI (layout checked against the DirectX
// headers).

#ifndef MOUI_SUN_D3D12_ABI_H
#define MOUI_SUN_D3D12_ABI_H

#include <stddef.h>
#include <stdint.h>

#if defined(_WIN32)
#define SUN_D3D12_STDCALL __stdcall
#else
#define SUN_D3D12_STDCALL
#endif

typedef int32_t SunD3D12Result;
typedef uint32_t SunD3D12Uint;
typedef uint64_t SunD3D12Uint64;
typedef size_t SunD3D12Size;
typedef void *SunD3D12Handle;
typedef uint32_t SunD3D12Dword;
typedef int32_t SunD3D12Bool;
typedef uint32_t SunD3D12Format;

typedef struct SunD3D12Guid {
  uint32_t data1;
  uint16_t data2;
  uint16_t data3;
  uint8_t data4[8];
} SunD3D12Guid;

typedef struct SunD3D12Luid {
  SunD3D12Dword low_part;
  int32_t high_part;
} SunD3D12Luid;

// The four kernel32.dll entry points used by the loader. Declaring them here
// keeps this translation unit free of the Windows SDK while still resolving
// through the default kernel32 import library.
typedef SunD3D12Handle(SUN_D3D12_STDCALL *SunPfnLoadLibraryA)(const char *);
typedef void *(SUN_D3D12_STDCALL *SunPfnGetProcAddress)(SunD3D12Handle,
                                                        const char *);
typedef int32_t(SUN_D3D12_STDCALL *SunPfnFreeLibrary)(SunD3D12Handle);
typedef void(SUN_D3D12_STDCALL *SunPfnSleep)(SunD3D12Dword);

// kernel32 / user32 entry points used by the native-window route. They are
// declared directly so this translation unit never needs the Windows SDK;
// the default linker resolves them from the system import libraries named in
// `build.mbtx`.
extern SunD3D12Handle SUN_D3D12_STDCALL GetModuleHandleW(const uint16_t *);
extern SunD3D12Dword SUN_D3D12_STDCALL GetLastError(void);
extern SunD3D12Handle SUN_D3D12_STDCALL CreateWindowExW(
  SunD3D12Dword ex_style,
  const uint16_t *class_name,
  const uint16_t *window_name,
  SunD3D12Dword style,
  int32_t x,
  int32_t y,
  int32_t width,
  int32_t height,
  SunD3D12Handle parent,
  SunD3D12Handle menu,
  SunD3D12Handle instance,
  const void *param);
extern int32_t SUN_D3D12_STDCALL DestroyWindow(SunD3D12Handle window);
extern int32_t SUN_D3D12_STDCALL SetWindowPos(
  SunD3D12Handle window,
  SunD3D12Handle insert_after,
  int32_t x,
  int32_t y,
  int32_t width,
  int32_t height,
  SunD3D12Dword flags);

// D3D12 / DXGI feature levels and enums used by the offscreen visual pass.
#define SUN_D3D12_FEATURE_LEVEL_11_0 0xb000u

#define SUN_D3D12_HEAP_TYPE_DEFAULT 1u
#define SUN_D3D12_HEAP_TYPE_UPLOAD 2u
#define SUN_D3D12_HEAP_TYPE_READBACK 3u

#define SUN_D3D12_RESOURCE_DIMENSION_BUFFER 1u
#define SUN_D3D12_RESOURCE_DIMENSION_TEXTURE2D 3u

#define SUN_D3D12_TEXTURE_LAYOUT_UNKNOWN 0u
#define SUN_D3D12_TEXTURE_LAYOUT_ROW_MAJOR 1u

#define SUN_D3D12_RESOURCE_FLAG_NONE 0u
#define SUN_D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET 1u

#define SUN_D3D12_RESOURCE_STATE_VERTEX_AND_CONSTANT_BUFFER 0x1u
#define SUN_D3D12_RESOURCE_STATE_RENDER_TARGET 0x4u
#define SUN_D3D12_RESOURCE_STATE_NON_PIXEL_SHADER_RESOURCE 0x40u
#define SUN_D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE 0x80u
#define SUN_D3D12_RESOURCE_STATE_COPY_DEST 0x400u
#define SUN_D3D12_RESOURCE_STATE_COPY_SOURCE 0x800u
#define SUN_D3D12_RESOURCE_STATE_GENERIC_READ 0xac3u
#define SUN_D3D12_RESOURCE_STATE_COMMON 0u
#define SUN_D3D12_RESOURCE_STATE_PRESENT 0u

#define SUN_D3D12_COMMAND_LIST_TYPE_DIRECT 0u

#define SUN_D3D12_FILL_MODE_SOLID 3u
#define SUN_D3D12_CULL_MODE_NONE 1u

#define SUN_D3D12_BLEND_ONE 2u
#define SUN_D3D12_BLEND_INV_SRC_ALPHA 6u
#define SUN_D3D12_BLEND_OP_ADD 1u
#define SUN_D3D12_COLOR_WRITE_ENABLE_ALL 0xfu

#define SUN_D3D12_DEPTH_WRITE_MASK_ZERO 0u
#define SUN_D3D12_COMPARISON_FUNC_NEVER 1u
#define SUN_D3D12_COMPARISON_FUNC_ALWAYS 8u
#define SUN_D3D12_STENCIL_OP_KEEP 1u

#define SUN_D3D12_FILTER_MIN_MAG_MIP_POINT 0u
#define SUN_D3D12_TEXTURE_ADDRESS_MODE_CLAMP 3u
#define SUN_D3D12_STATIC_BORDER_COLOR_TRANSPARENT_BLACK 0u

#define SUN_D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE 3u
#define SUN_D3D12_PRIMITIVE_TOPOLOGY_TRIANGLELIST 4u

#define SUN_D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA 0u

#define SUN_D3D12_DESCRIPTOR_HEAP_TYPE_RTV 2u
#define SUN_D3D12_DESCRIPTOR_HEAP_TYPE_CBV_SRV_UAV 0u
#define SUN_D3D12_DESCRIPTOR_HEAP_FLAG_SHADER_VISIBLE 0x1u

#define SUN_D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE 0u
#define SUN_D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS 1u
#define SUN_D3D12_ROOT_PARAMETER_TYPE_SRV 3u
#define SUN_D3D12_SHADER_VISIBILITY_ALL 0u
#define SUN_D3D12_SHADER_VISIBILITY_PIXEL 5u
#define SUN_D3D12_ROOT_SIGNATURE_FLAG_ALLOW_INPUT_ASSEMBLER_INPUT_LAYOUT 0x1u
#define SUN_D3D12_ROOT_SIGNATURE_VERSION_1 1u
#define SUN_D3D12_DESCRIPTOR_RANGE_TYPE_SRV 0u
#define SUN_D3D12_SRV_DIMENSION_TEXTURE2D 4u
#define SUN_D3D12_SHADER_4_COMPONENT_MAPPING_DEFAULT 0x1688u

#define SUN_D3D12_RESOURCE_BARRIER_TYPE_TRANSITION 0u
#define SUN_D3D12_RESOURCE_BARRIER_FLAG_NONE 0u
#define SUN_D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES 0xffffffffu

#define SUN_D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX 0u
#define SUN_D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT 1u

#define SUN_DXGI_FORMAT_UNKNOWN 0u
#define SUN_DXGI_FORMAT_R32G32B32A32_FLOAT 2u
#define SUN_DXGI_FORMAT_R32G32_FLOAT 16u
#define SUN_DXGI_FORMAT_R8G8B8A8_UNORM 28u
#define SUN_DXGI_FORMAT_R32_FLOAT 41u
#define SUN_DXGI_FORMAT_B8G8R8A8_UNORM 87u

#define SUN_DXGI_USAGE_RENDER_TARGET_OUTPUT 0x20u
#define SUN_DXGI_SCALING_STRETCH 0u
#define SUN_DXGI_SWAP_EFFECT_FLIP_DISCARD 4u
#define SUN_DXGI_ALPHA_MODE_IGNORE 3u
#define SUN_DXGI_SWAP_CHAIN_FLAG_NONE 0u

#define SUN_WIN32_SWP_NOMOVE 0x0002u
#define SUN_WIN32_SWP_NOZORDER 0x0004u
#define SUN_WIN32_SWP_NOACTIVATE 0x0010u
#define SUN_WIN32_WS_POPUP 0x80000000u

#define SUN_DXGI_ADAPTER_FLAG_NONE 0u
#define SUN_DXGI_ADAPTER_FLAG_SOFTWARE 2u

typedef struct SunDxgiSampleDesc {
  SunD3D12Uint count;
  SunD3D12Uint quality;
} SunDxgiSampleDesc;

typedef struct SunDxgiAdapterDesc1 {
  uint16_t description[128];
  SunD3D12Uint vendor_id;
  SunD3D12Uint device_id;
  SunD3D12Uint sub_sys_id;
  SunD3D12Uint revision;
  SunD3D12Size dedicated_video_memory;
  SunD3D12Size dedicated_system_memory;
  SunD3D12Size shared_system_memory;
  SunD3D12Luid adapter_luid;
  SunD3D12Uint flags;
} SunDxgiAdapterDesc1;

typedef struct SunDxgiSwapChainDesc1 {
  SunD3D12Uint width;
  SunD3D12Uint height;
  SunD3D12Format format;
  SunD3D12Bool stereo;
  SunDxgiSampleDesc sample_desc;
  SunD3D12Uint buffer_usage;
  SunD3D12Uint buffer_count;
  SunD3D12Uint scaling;
  SunD3D12Uint swap_effect;
  SunD3D12Uint alpha_mode;
  SunD3D12Uint flags;
} SunDxgiSwapChainDesc1;

typedef struct SunD3D12HeapProperties {
  SunD3D12Uint type;
  SunD3D12Uint cpu_page_property;
  SunD3D12Uint memory_pool_preference;
  SunD3D12Uint creation_node_mask;
  SunD3D12Uint visible_node_mask;
} SunD3D12HeapProperties;

typedef struct SunD3D12ResourceDesc {
  SunD3D12Uint dimension;
  SunD3D12Uint64 alignment;
  SunD3D12Uint64 width;
  SunD3D12Uint height;
  uint16_t depth_or_array_size;
  uint16_t mip_levels;
  SunD3D12Format format;
  SunDxgiSampleDesc sample_desc;
  SunD3D12Uint layout;
  SunD3D12Uint flags;
} SunD3D12ResourceDesc;

typedef struct SunD3D12Range {
  SunD3D12Size begin;
  SunD3D12Size end;
} SunD3D12Range;

typedef struct SunD3D12Viewport {
  float top_left_x;
  float top_left_y;
  float width;
  float height;
  float min_depth;
  float max_depth;
} SunD3D12Viewport;

typedef struct SunD3D12Rect {
  int32_t left;
  int32_t top;
  int32_t right;
  int32_t bottom;
} SunD3D12Rect;

extern int32_t SUN_D3D12_STDCALL GetClientRect(
  SunD3D12Handle window,
  SunD3D12Rect *rect);

typedef struct SunD3D12CpuDescriptorHandle {
  SunD3D12Size ptr;
} SunD3D12CpuDescriptorHandle;

typedef struct SunD3D12GpuDescriptorHandle {
  SunD3D12Uint64 ptr;
} SunD3D12GpuDescriptorHandle;

typedef struct SunD3D12VertexBufferView {
  SunD3D12Uint64 buffer_location;
  SunD3D12Uint size_in_bytes;
  SunD3D12Uint stride_in_bytes;
} SunD3D12VertexBufferView;

typedef struct SunD3D12CommandQueueDesc {
  SunD3D12Uint type;
  int32_t priority;
  SunD3D12Uint flags;
  SunD3D12Uint node_mask;
} SunD3D12CommandQueueDesc;

typedef struct SunD3D12DescriptorHeapDesc {
  SunD3D12Uint type;
  SunD3D12Uint num_descriptors;
  SunD3D12Uint flags;
  SunD3D12Uint node_mask;
} SunD3D12DescriptorHeapDesc;

typedef struct SunD3D12InputElementDesc {
  const char *semantic_name;
  SunD3D12Uint semantic_index;
  SunD3D12Format format;
  SunD3D12Uint input_slot;
  SunD3D12Uint aligned_byte_offset;
  SunD3D12Uint input_slot_class;
  SunD3D12Uint instance_data_step_rate;
} SunD3D12InputElementDesc;

typedef struct SunD3D12InputLayoutDesc {
  const SunD3D12InputElementDesc *input_element_descs;
  SunD3D12Uint num_elements;
} SunD3D12InputLayoutDesc;

typedef struct SunD3D12ShaderBytecode {
  const void *shader_bytecode;
  SunD3D12Size bytecode_length;
} SunD3D12ShaderBytecode;

typedef struct SunD3D12StreamOutputDesc {
  const void *so_declaration;
  SunD3D12Uint num_entries;
  const SunD3D12Uint *buffer_strides;
  SunD3D12Uint num_strides;
  SunD3D12Uint rasterized_stream;
} SunD3D12StreamOutputDesc;

typedef struct SunD3D12RenderTargetBlendDesc {
  SunD3D12Bool blend_enable;
  SunD3D12Bool logic_op_enable;
  SunD3D12Uint src_blend;
  SunD3D12Uint dest_blend;
  SunD3D12Uint blend_op;
  SunD3D12Uint src_blend_alpha;
  SunD3D12Uint dest_blend_alpha;
  SunD3D12Uint blend_op_alpha;
  SunD3D12Uint logic_op;
  uint8_t render_target_write_mask;
} SunD3D12RenderTargetBlendDesc;

typedef struct SunD3D12BlendDesc {
  SunD3D12Bool alpha_to_coverage_enable;
  SunD3D12Bool independent_blend_enable;
  SunD3D12RenderTargetBlendDesc render_target[8];
} SunD3D12BlendDesc;

typedef struct SunD3D12RasterizerDesc {
  SunD3D12Uint fill_mode;
  SunD3D12Uint cull_mode;
  SunD3D12Bool front_counter_clockwise;
  int32_t depth_bias;
  float depth_bias_clamp;
  float slope_scaled_depth_bias;
  SunD3D12Bool depth_clip_enable;
  SunD3D12Bool multisample_enable;
  SunD3D12Bool antialiased_line_enable;
  SunD3D12Uint forced_sample_count;
  SunD3D12Uint conservative_raster;
} SunD3D12RasterizerDesc;

typedef struct SunD3D12DepthStencilOpDesc {
  SunD3D12Uint stencil_fail_op;
  SunD3D12Uint stencil_depth_fail_op;
  SunD3D12Uint stencil_pass_op;
  SunD3D12Uint stencil_func;
} SunD3D12DepthStencilOpDesc;

typedef struct SunD3D12DepthStencilDesc {
  SunD3D12Bool depth_enable;
  SunD3D12Uint depth_write_mask;
  SunD3D12Uint depth_func;
  SunD3D12Bool stencil_enable;
  uint8_t stencil_read_mask;
  uint8_t stencil_write_mask;
  SunD3D12DepthStencilOpDesc front_face;
  SunD3D12DepthStencilOpDesc back_face;
} SunD3D12DepthStencilDesc;

typedef struct SunD3D12CachedPipelineState {
  const void *cached_blob;
  SunD3D12Size cached_blob_size_in_bytes;
} SunD3D12CachedPipelineState;

typedef struct SunD3D12GraphicsPipelineStateDesc {
  void *root_signature;
  SunD3D12ShaderBytecode vs;
  SunD3D12ShaderBytecode ps;
  SunD3D12ShaderBytecode ds;
  SunD3D12ShaderBytecode hs;
  SunD3D12ShaderBytecode gs;
  SunD3D12StreamOutputDesc stream_output;
  SunD3D12BlendDesc blend_state;
  SunD3D12Uint sample_mask;
  SunD3D12RasterizerDesc rasterizer_state;
  SunD3D12DepthStencilDesc depth_stencil_state;
  SunD3D12InputLayoutDesc input_layout;
  SunD3D12Uint ib_strip_cut_value;
  SunD3D12Uint primitive_topology_type;
  SunD3D12Uint num_render_targets;
  SunD3D12Format rtv_formats[8];
  SunD3D12Format dsv_format;
  SunDxgiSampleDesc sample_desc;
  SunD3D12Uint node_mask;
  SunD3D12CachedPipelineState cached_pso;
  SunD3D12Uint flags;
} SunD3D12GraphicsPipelineStateDesc;

typedef struct SunD3D12RootConstants {
  SunD3D12Uint shader_register;
  SunD3D12Uint register_space;
  SunD3D12Uint num_32bit_values;
} SunD3D12RootConstants;

typedef struct SunD3D12RootDescriptor {
  SunD3D12Uint shader_register;
  SunD3D12Uint register_space;
} SunD3D12RootDescriptor;

typedef struct SunD3D12RootDescriptorTable {
  SunD3D12Uint num_descriptor_ranges;
  const void *descriptor_ranges;
} SunD3D12RootDescriptorTable;

typedef struct SunD3D12DescriptorRange {
  SunD3D12Uint range_type;
  SunD3D12Uint num_descriptors;
  SunD3D12Uint base_shader_register;
  SunD3D12Uint register_space;
  SunD3D12Uint offset_in_descriptors_from_table_start;
} SunD3D12DescriptorRange;

typedef struct SunD3D12RootParameter {
  SunD3D12Uint parameter_type;
  union {
    SunD3D12RootDescriptorTable descriptor_table;
    SunD3D12RootConstants constants;
    SunD3D12RootDescriptor descriptor;
  } u;
  SunD3D12Uint shader_visibility;
} SunD3D12RootParameter;

typedef struct SunD3D12StaticSamplerDesc {
  SunD3D12Uint filter;
  SunD3D12Uint address_u;
  SunD3D12Uint address_v;
  SunD3D12Uint address_w;
  float mip_lod_bias;
  SunD3D12Uint max_anisotropy;
  SunD3D12Uint comparison_func;
  SunD3D12Uint border_color;
  float min_lod;
  float max_lod;
  SunD3D12Uint shader_register;
  SunD3D12Uint register_space;
  SunD3D12Uint shader_visibility;
} SunD3D12StaticSamplerDesc;

typedef struct SunD3D12RootSignatureDesc {
  SunD3D12Uint num_parameters;
  const SunD3D12RootParameter *parameters;
  SunD3D12Uint num_static_samplers;
  const SunD3D12StaticSamplerDesc *static_samplers;
  SunD3D12Uint flags;
} SunD3D12RootSignatureDesc;

typedef struct SunD3D12Tex2DShaderResourceView {
  SunD3D12Uint most_detailed_mip;
  SunD3D12Uint mip_levels;
  SunD3D12Uint plane_slice;
  float resource_min_lod_clamp;
} SunD3D12Tex2DShaderResourceView;

typedef struct SunD3D12BufferShaderResourceView {
  SunD3D12Uint64 first_element;
  SunD3D12Uint num_elements;
  SunD3D12Uint structure_byte_stride;
  SunD3D12Uint flags;
} SunD3D12BufferShaderResourceView;

typedef struct SunD3D12ShaderResourceViewDesc {
  SunD3D12Format format;
  SunD3D12Uint view_dimension;
  SunD3D12Uint shader_4_component_mapping;
  union {
    SunD3D12BufferShaderResourceView buffer;
    SunD3D12Tex2DShaderResourceView texture_2d;
  } u;
} SunD3D12ShaderResourceViewDesc;

typedef struct SunD3D12TransitionBarrier {
  void *resource;
  SunD3D12Uint subresource;
  SunD3D12Uint state_before;
  SunD3D12Uint state_after;
} SunD3D12TransitionBarrier;

typedef struct SunD3D12ResourceBarrier {
  SunD3D12Uint type;
  SunD3D12Uint flags;
  union {
    SunD3D12TransitionBarrier transition;
    struct {
      void *resource_before;
      void *resource_after;
    } aliasing;
    struct {
      void *resource;
    } uav;
  } u;
} SunD3D12ResourceBarrier;

typedef struct SunD3D12SubresourceFootprint {
  SunD3D12Format format;
  SunD3D12Uint width;
  SunD3D12Uint height;
  SunD3D12Uint depth;
  SunD3D12Uint row_pitch;
} SunD3D12SubresourceFootprint;

typedef struct SunD3D12PlacedSubresourceFootprint {
  SunD3D12Uint64 offset;
  SunD3D12SubresourceFootprint footprint;
} SunD3D12PlacedSubresourceFootprint;

typedef struct SunD3D12TextureCopyLocation {
  void *resource;
  SunD3D12Uint type;
  union {
    SunD3D12PlacedSubresourceFootprint placed_footprint;
    SunD3D12Uint subresource_index;
  } u;
} SunD3D12TextureCopyLocation;

// Entry points resolved from d3d12.dll / dxgi.dll / d3dcompiler_47.dll.
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateDevice)(
  void *adapter,
  SunD3D12Uint minimum_feature_level,
  const SunD3D12Guid *riid,
  void **device);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12SerializeRootSignature)(
  const SunD3D12RootSignatureDesc *desc,
  SunD3D12Uint version,
  void **blob,
  void **error_blob);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnCreateDXGIFactory1)(
  const SunD3D12Guid *riid,
  void **factory);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3DCompile)(
  const void *src_data,
  SunD3D12Size src_data_size,
  const char *source_name,
  const void *defines,
  void *include,
  const char *entrypoint,
  const char *target,
  SunD3D12Uint flags1,
  SunD3D12Uint flags2,
  void **code,
  void **error_messages);

typedef uint32_t(SUN_D3D12_STDCALL *SunPfnRelease)(void *);
typedef void *(SUN_D3D12_STDCALL *SunPfnBlobGetBufferPointer)(void *);
typedef SunD3D12Size(SUN_D3D12_STDCALL *SunPfnBlobGetBufferSize)(void *);

typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnDxgiEnumAdapters1)(
  void *factory,
  SunD3D12Uint adapter,
  void **dxgi_adapter);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnDxgiAdapterGetDesc1)(
  void *adapter,
  SunDxgiAdapterDesc1 *desc);

typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateCommandQueue)(
  void *device,
  const SunD3D12CommandQueueDesc *desc,
  const SunD3D12Guid *riid,
  void **queue);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateCommandAllocator)(
  void *device,
  SunD3D12Uint type,
  const SunD3D12Guid *riid,
  void **allocator);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateGraphicsPipelineState)(
  void *device,
  const SunD3D12GraphicsPipelineStateDesc *desc,
  const SunD3D12Guid *riid,
  void **pipeline);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateCommandList)(
  void *device,
  SunD3D12Uint node_mask,
  SunD3D12Uint type,
  void *allocator,
  void *initial_state,
  const SunD3D12Guid *riid,
  void **command_list);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateDescriptorHeap)(
  void *device,
  const SunD3D12DescriptorHeapDesc *desc,
  const SunD3D12Guid *riid,
  void **heap);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12GetCpuDescriptorHandle)(
  void *heap,
  SunD3D12CpuDescriptorHandle *handle);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateRootSignature)(
  void *device,
  SunD3D12Uint node_mask,
  const void *blob,
  SunD3D12Size blob_length,
  const SunD3D12Guid *riid,
  void **root_signature);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12CreateRenderTargetView)(
  void *device,
  void *resource,
  const void *desc,
  SunD3D12CpuDescriptorHandle dest);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateCommittedResource)(
  void *device,
  const SunD3D12HeapProperties *heap_properties,
  SunD3D12Uint heap_flags,
  const SunD3D12ResourceDesc *desc,
  SunD3D12Uint initial_state,
  const void *optimized_clear_value,
  const SunD3D12Guid *riid,
  void **resource);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CreateFence)(
  void *device,
  SunD3D12Uint64 initial_value,
  SunD3D12Uint flags,
  const SunD3D12Guid *riid,
  void **fence);
typedef SunD3D12Luid(SUN_D3D12_STDCALL *SunPfnD3D12GetAdapterLuid)(void *device);
typedef SunD3D12Uint(SUN_D3D12_STDCALL *SunPfnD3D12GetDescriptorHandleIncrementSize)(
  void *device,
  SunD3D12Uint heap_type);

typedef void(SUN_D3D12_STDCALL *SunPfnD3D12ExecuteCommandLists)(
  void *queue,
  SunD3D12Uint count,
  void *const *command_lists);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12QueueSignal)(
  void *queue,
  void *fence,
  SunD3D12Uint64 value);

typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CommandAllocatorReset)(
  void *allocator);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CommandListClose)(
  void *command_list);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12CommandListReset)(
  void *command_list,
  void *allocator,
  void *initial_state);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12DrawInstanced)(
  void *command_list,
  SunD3D12Uint vertex_count,
  SunD3D12Uint instance_count,
  SunD3D12Uint start_vertex,
  SunD3D12Uint start_instance);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12CopyTextureRegion)(
  void *command_list,
  const SunD3D12TextureCopyLocation *dst,
  SunD3D12Uint dst_x,
  SunD3D12Uint dst_y,
  SunD3D12Uint dst_z,
  const SunD3D12TextureCopyLocation *src,
  const void *src_box);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12SetPrimitiveTopology)(
  void *command_list,
  SunD3D12Uint topology);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12RSSetViewports)(
  void *command_list,
  SunD3D12Uint count,
  const SunD3D12Viewport *viewports);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12RSSetScissorRects)(
  void *command_list,
  SunD3D12Uint count,
  const SunD3D12Rect *rects);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12SetPipelineState)(
  void *command_list,
  void *pipeline);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12ResourceBarrier)(
  void *command_list,
  SunD3D12Uint count,
  const SunD3D12ResourceBarrier *barriers);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12SetGraphicsRootSignature)(
  void *command_list,
  void *root_signature);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12SetGraphicsRoot32BitConstants)(
  void *command_list,
  SunD3D12Uint root_parameter_index,
  SunD3D12Uint num_values,
  const void *src,
  SunD3D12Uint dest_offset);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12SetGraphicsRootShaderResourceView)(
  void *command_list,
  SunD3D12Uint root_parameter_index,
  SunD3D12Uint64 buffer_location);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12IASetVertexBuffers)(
  void *command_list,
  SunD3D12Uint start_slot,
  SunD3D12Uint count,
  const SunD3D12VertexBufferView *views);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12OMSetRenderTargets)(
  void *command_list,
  SunD3D12Uint num_render_targets,
  const SunD3D12CpuDescriptorHandle *rtv,
  SunD3D12Bool single_handle,
  const SunD3D12CpuDescriptorHandle *dsv);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12ClearRenderTargetView)(
  void *command_list,
  SunD3D12CpuDescriptorHandle rtv,
  const float color[4],
  SunD3D12Uint num_rects,
  const SunD3D12Rect *rects);

typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnD3D12Map)(
  void *resource,
  SunD3D12Uint subresource,
  const SunD3D12Range *read_range,
  void **data);
typedef void(SUN_D3D12_STDCALL *SunPfnD3D12Unmap)(
  void *resource,
  SunD3D12Uint subresource,
  const SunD3D12Range *written_range);
typedef SunD3D12Uint64(SUN_D3D12_STDCALL *SunPfnD3D12GetGpuVirtualAddress)(
  void *resource);

typedef SunD3D12Uint64(SUN_D3D12_STDCALL *SunPfnD3D12FenceGetCompletedValue)(
  void *fence);

typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnDxgiQueryInterface)(
  void *object,
  const SunD3D12Guid *riid,
  void **out_object);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnDxgiEnumWarpAdapter)(
  void *factory,
  const SunD3D12Guid *riid,
  void **out_adapter);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnDxgiCreateSwapChainForHwnd)(
  void *factory,
  void *device_queue,
  void *window,
  const SunDxgiSwapChainDesc1 *desc,
  const void *fullscreen_desc,
  void *restrict_to_output,
  void **out_swapchain);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnDxgiSwapChainGetBuffer)(
  void *swapchain,
  SunD3D12Uint buffer_index,
  const SunD3D12Guid *riid,
  void **out_surface);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnDxgiSwapChainPresent)(
  void *swapchain,
  SunD3D12Uint sync_interval,
  SunD3D12Uint flags);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunPfnDxgiSwapChainResizeBuffers)(
  void *swapchain,
  SunD3D12Uint buffer_count,
  SunD3D12Uint width,
  SunD3D12Uint height,
  SunD3D12Format format,
  SunD3D12Uint flags);
typedef SunD3D12Uint(SUN_D3D12_STDCALL *SunPfnDxgiSwapChainGetCurrentBackBufferIndex)(
  void *swapchain);

#endif  // MOUI_SUN_D3D12_ABI_H
