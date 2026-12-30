// Internal Sun Direct3D 12 backend. This translation unit is compiled only on
// Windows by `build.mbtx`; every other host uses the portable typed-failure
// shim. It loads the system D3D12, DXGI, and HLSL compiler DLLs at runtime and
// carries no import library, DirectXMath, DX12 helper, or third-party wrapper
// dependency.
//
// The command stream is the shared 76-byte Metal visual wire format. This file
// mirrors the small ABI surface it touches in `d3d12_abi.h`, just as the Vulkan
// route mirrors its loader ABI. The proof pass is deliberately bounded: the
// visual subset plus a single DrawText run lowered through the shared text
// wire into one 1024x1024 RGBA8 coverage atlas page (pipeline 1). Layers,
// filters, shadows, paths and platform-view overlays are rejected before
// submission so the hybrid route can fall back to CPU once.

#if defined(_WIN32)

#include "moonbit.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <stdarg.h>

#include "d3d12_abi.h"

#ifndef SUN_D3D12_EXPORT
#define SUN_D3D12_EXPORT MOONBIT_FFI_EXPORT
#endif

#define SUN_D3D12_VERTEX_BYTES 76
#define SUN_D3D12_ITEM_BYTES 36
#define SUN_D3D12_SHAPE_BYTES 144
#define SUN_D3D12_PUSH_FLOATS 20
#define SUN_D3D12_PUSH_BYTES 80
#define SUN_D3D12_INFO_BYTES 768

#define SUN_D3D12_OK 1
#define SUN_D3D12_LOADER_MISSING 2
#define SUN_D3D12_NO_ADAPTER 3
#define SUN_D3D12_UNSUPPORTED 4
#define SUN_D3D12_INIT_FAILED 5

#define SUN_D3D12_PRES_OK 1
#define SUN_D3D12_PRES_LOADER_MISSING 30
#define SUN_D3D12_PRES_SURFACE_UNAVAILABLE 31
#define SUN_D3D12_PRES_SWAPCHAIN_UNSUPPORTED 32
#define SUN_D3D12_PRES_PRESENT_FAILED 33
#define SUN_D3D12_PRES_ACQUIRE_TIMEOUT 34
#define SUN_D3D12_PRES_RESIZE_NEEDED 35
#define SUN_D3D12_PRES_INIT_FAILED 36
#define SUN_D3D12_PRES_READBACK_FAILED 37
#define SUN_D3D12_PRES_INVALID_TARGET 38

#define SUN_D3D12_S_OK 0
#define SUN_DXGI_ERROR_UNSUPPORTED 0x887a0004u
#define SUN_DXGI_ERROR_NOT_CURRENTLY_AVAILABLE 0x887a0022u

#define SUN_D3D12_INDEX_QUERY_INTERFACE 0
#define SUN_D3D12_INDEX_ADD_REF 1
#define SUN_D3D12_INDEX_RELEASE 2
#define SUN_D3D12_INDEX_BLOB_GET_BUFFER_POINTER 3
#define SUN_D3D12_INDEX_BLOB_GET_BUFFER_SIZE 4

#define SUN_D3D12_INDEX_ALLOCATOR_RESET 8
#define SUN_D3D12_INDEX_COMMAND_LIST_CLOSE 9
#define SUN_D3D12_INDEX_COMMAND_LIST_RESET 10
#define SUN_D3D12_INDEX_EXECUTE_COMMAND_LISTS 10
#define SUN_D3D12_INDEX_QUEUE_SIGNAL 14
#define SUN_D3D12_INDEX_FENCE_GET_COMPLETED 8
#define SUN_D3D12_INDEX_HEAP_GET_CPU_HANDLE 9
#define SUN_D3D12_INDEX_RESOURCE_MAP 8
#define SUN_D3D12_INDEX_RESOURCE_UNMAP 9
#define SUN_D3D12_INDEX_RESOURCE_GET_GPU_VA 11

#define SUN_D3D12_INDEX_DEVICE_CREATE_QUEUE 8
#define SUN_D3D12_INDEX_DEVICE_CREATE_ALLOCATOR 9
#define SUN_D3D12_INDEX_DEVICE_CREATE_PIPELINE 10
#define SUN_D3D12_INDEX_DEVICE_CREATE_COMMAND_LIST 12
#define SUN_D3D12_INDEX_DEVICE_CREATE_DESCRIPTOR_HEAP 14
#define SUN_D3D12_INDEX_DEVICE_CREATE_ROOT_SIGNATURE 16
#define SUN_D3D12_INDEX_DEVICE_CREATE_SRV 18
#define SUN_D3D12_INDEX_DEVICE_CREATE_RTV 20
#define SUN_D3D12_INDEX_DEVICE_GET_DESCRIPTOR_INCREMENT 15
#define SUN_D3D12_INDEX_DEVICE_CREATE_RESOURCE 27
#define SUN_D3D12_INDEX_DEVICE_CREATE_FENCE 36
#define SUN_D3D12_INDEX_DEVICE_GET_REMOVED_REASON 37

#define SUN_D3D12_INDEX_DRAW_INSTANCED 12
#define SUN_D3D12_INDEX_COPY_TEXTURE_REGION 16
#define SUN_D3D12_INDEX_SET_PRIMITIVE_TOPOLOGY 20
#define SUN_D3D12_INDEX_SET_VIEWPORTS 21
#define SUN_D3D12_INDEX_SET_SCISSORS 22
#define SUN_D3D12_INDEX_SET_PIPELINE 25
#define SUN_D3D12_INDEX_RESOURCE_BARRIER 26
#define SUN_D3D12_INDEX_SET_DESCRIPTOR_HEAPS 28
#define SUN_D3D12_INDEX_SET_ROOT_SIGNATURE 30
#define SUN_D3D12_INDEX_SET_ROOT_TABLE 32
#define SUN_D3D12_INDEX_SET_ROOT_CONSTANTS 36
#define SUN_D3D12_INDEX_SET_VERTEX_BUFFERS 44
#define SUN_D3D12_INDEX_SET_RENDER_TARGETS 46
#define SUN_D3D12_INDEX_CLEAR_RTV 48

#define SUN_D3D12_INDEX_FACTORY_ENUM_ADAPTERS1 12
#define SUN_D3D12_INDEX_FACTORY4_ENUM_WARP_ADAPTER 27
#define SUN_D3D12_INDEX_FACTORY2_CREATE_SWAPCHAIN_FOR_HWND 15
#define SUN_D3D12_INDEX_ADAPTER_GET_DESC1 10
#define SUN_D3D12_INDEX_HEAP_GET_GPU_HANDLE 10

#define SUN_D3D12_INDEX_SWAPCHAIN_PRESENT 8
#define SUN_D3D12_INDEX_SWAPCHAIN_GET_BUFFER 9
#define SUN_D3D12_INDEX_SWAPCHAIN_RESIZE_BUFFERS 13
#define SUN_D3D12_INDEX_SWAPCHAIN_GET_CURRENT_BACK_BUFFER 36

#define SUN_D3D12_DCOMPILE_STRICTNESS 0x00000800u
#define SUN_D3D12_DCOMPILE_OPTIMIZATION_LEVEL3 0x00008000u

static const SunD3D12Guid SUN_D3D12_IID_DEVICE = {
  0x189819f1u, 0x1db6u, 0x4b57u,
  { 0xbe, 0x54, 0x18, 0x21, 0x33, 0x9b, 0x85, 0xf7 },
};
static const SunD3D12Guid SUN_D3D12_IID_QUEUE = {
  0x0ec870a6u, 0x5d7eu, 0x4c22u,
  { 0x8c, 0xfc, 0x5b, 0xaa, 0xe0, 0x76, 0x16, 0xed },
};
static const SunD3D12Guid SUN_D3D12_IID_ALLOCATOR = {
  0x6102dee4u, 0xaf59u, 0x4b09u,
  { 0xb9, 0x99, 0xb4, 0x4d, 0x73, 0xf0, 0x9b, 0x24 },
};
static const SunD3D12Guid SUN_D3D12_IID_COMMAND_LIST = {
  0x5b160d0fu, 0xac1bu, 0x4185u,
  { 0x8b, 0xa8, 0xb3, 0xae, 0x42, 0xa5, 0xa4, 0x55 },
};
static const SunD3D12Guid SUN_D3D12_IID_ROOT_SIGNATURE = {
  0xc54a6b66u, 0x72dfu, 0x4ee8u,
  { 0x8b, 0xe5, 0xa9, 0x46, 0xa1, 0x42, 0x92, 0x14 },
};
static const SunD3D12Guid SUN_D3D12_IID_PIPELINE = {
  0x765a30f3u, 0xf624u, 0x4c6fu,
  { 0xa8, 0x28, 0xac, 0xe9, 0x48, 0x62, 0x24, 0x45 },
};
static const SunD3D12Guid SUN_D3D12_IID_FENCE = {
  0x0a753dcfu, 0xc4d8u, 0x4b91u,
  { 0xad, 0xf6, 0xbe, 0x5a, 0x60, 0xd9, 0x5a, 0x76 },
};
static const SunD3D12Guid SUN_D3D12_IID_DESCRIPTOR_HEAP = {
  0x8efb471du, 0x616cu, 0x4f49u,
  { 0x90, 0xf7, 0x12, 0x7b, 0xb7, 0x63, 0xfa, 0x51 },
};
static const SunD3D12Guid SUN_D3D12_IID_RESOURCE = {
  0x696442beu, 0xa72eu, 0x4059u,
  { 0xbc, 0x79, 0x5b, 0x5c, 0x98, 0x04, 0x0f, 0xad },
};
static const SunD3D12Guid SUN_D3D12_IID_FACTORY1 = {
  0x770aae78u, 0xf26fu, 0x4dbau,
  { 0xa8, 0x29, 0x25, 0x3c, 0x83, 0xd1, 0xb3, 0x87 },
};
static const SunD3D12Guid SUN_D3D12_IID_FACTORY2 = {
  0x50c83a1cu, 0xe072u, 0x4c48u,
  { 0x87, 0xb0, 0x36, 0x30, 0xfa, 0x36, 0xa6, 0xd0 },
};
static const SunD3D12Guid SUN_D3D12_IID_FACTORY4 = {
  0x1bc6ea02u, 0xef36u, 0x464fu,
  { 0xbf, 0x0c, 0x21, 0xca, 0x39, 0xe5, 0x16, 0x8a },
};
static const SunD3D12Guid SUN_D3D12_IID_ADAPTER1 = {
  0x29038f61u, 0x3839u, 0x4626u,
  { 0x91, 0xfd, 0x08, 0x68, 0x79, 0x01, 0x1a, 0x05 },
};
static const SunD3D12Guid SUN_D3D12_IID_SWAPCHAIN3 = {
  0x94d99bdbu, 0xf1f8u, 0x4ab0u,
  { 0xb2, 0x36, 0x7d, 0xa0, 0x17, 0x0e, 0xda, 0xb1 },
};

typedef SunD3D12Handle(SUN_D3D12_STDCALL *SunD3D12LoadLibraryA)(const char *);
typedef void *(SUN_D3D12_STDCALL *SunD3D12GetProcAddress)(SunD3D12Handle,
                                                           const char *);
typedef int32_t(SUN_D3D12_STDCALL *SunD3D12FreeLibrary)(SunD3D12Handle);
typedef void(SUN_D3D12_STDCALL *SunD3D12Sleep)(SunD3D12Dword);

typedef uint32_t(SUN_D3D12_STDCALL *SunD3D12ReleaseFn)(void *);
typedef void *(SUN_D3D12_STDCALL *SunD3D12BlobGetBufferPointer)(void *);
typedef SunD3D12Size(SUN_D3D12_STDCALL *SunD3D12BlobGetBufferSize)(void *);
typedef SunD3D12Uint64(SUN_D3D12_STDCALL *SunD3D12GpuVaFn)(void *);

// kernel32 entry points. Declaring these directly keeps this translation unit
// independent of the Windows SDK headers; the default linker resolves them
// from the always-present kernel32 import library.
extern SunD3D12Handle SUN_D3D12_STDCALL LoadLibraryA(const char *);
extern void *SUN_D3D12_STDCALL GetProcAddress(SunD3D12Handle, const char *);
extern int32_t SUN_D3D12_STDCALL FreeLibrary(SunD3D12Handle);
extern void SUN_D3D12_STDCALL Sleep(SunD3D12Dword);

typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12AllocatorResetFn)(void *);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CommandListCloseFn)(void *);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CommandListResetFn)(
  void *, void *, void *);
typedef void(SUN_D3D12_STDCALL *SunD3D12ExecuteFn)(void *,
                                                  SunD3D12Uint,
                                                  void *const *);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12SignalFn)(void *,
                                                            void *,
                                                            SunD3D12Uint64);
typedef SunD3D12Uint64(SUN_D3D12_STDCALL *SunD3D12FenceValueFn)(void *);
// MSVC C++ class methods returning aggregates always use a hidden return
// pointer on x64. A C consumer therefore passes the destination handle as the
// second argument rather than reading a struct back in RAX.
typedef void(SUN_D3D12_STDCALL *SunD3D12HeapCpuHandleFn)(
  void *,
  SunD3D12CpuDescriptorHandle *);
typedef void(SUN_D3D12_STDCALL *SunD3D12HeapGpuHandleFn)(
  void *,
  SunD3D12GpuDescriptorHandle *);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12MapFn)(
  void *, SunD3D12Uint, const SunD3D12Range *, void **);
typedef void(SUN_D3D12_STDCALL *SunD3D12UnmapFn)(
  void *, SunD3D12Uint, const SunD3D12Range *);

typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CreateQueueFn)(
  void *, const SunD3D12CommandQueueDesc *, const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CreateAllocatorFn)(
  void *, SunD3D12Uint, const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CreatePipelineFn)(
  void *, const SunD3D12GraphicsPipelineStateDesc *,
  const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CreateCommandListFn)(
  void *, SunD3D12Uint, SunD3D12Uint, void *, void *,
  const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CreateHeapFn)(
  void *, const SunD3D12DescriptorHeapDesc *, const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CreateRootSigFn)(
  void *, SunD3D12Uint, const void *, SunD3D12Size,
  const SunD3D12Guid *, void **);
typedef void(SUN_D3D12_STDCALL *SunD3D12CreateRtvFn)(
  void *, void *, const void *, SunD3D12CpuDescriptorHandle);
typedef void(SUN_D3D12_STDCALL *SunD3D12CreateSrvFn)(
  void *, void *, const SunD3D12ShaderResourceViewDesc *,
  SunD3D12CpuDescriptorHandle);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CreateResourceFn)(
  void *, const SunD3D12HeapProperties *, SunD3D12Uint,
  const SunD3D12ResourceDesc *, SunD3D12Uint, const void *,
  const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12CreateFenceFn)(
  void *, SunD3D12Uint64, SunD3D12Uint, const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12GetDeviceRemovedReasonFn)(
  void *);

typedef void(SUN_D3D12_STDCALL *SunD3D12DrawFn)(
  void *, SunD3D12Uint, SunD3D12Uint, SunD3D12Uint, SunD3D12Uint);
typedef void(SUN_D3D12_STDCALL *SunD3D12CopyFn)(
  void *, const SunD3D12TextureCopyLocation *, SunD3D12Uint,
  SunD3D12Uint, SunD3D12Uint, const SunD3D12TextureCopyLocation *,
  const void *);
typedef void(SUN_D3D12_STDCALL *SunD3D12TopologyFn)(void *, SunD3D12Uint);
typedef void(SUN_D3D12_STDCALL *SunD3D12ViewportFn)(
  void *, SunD3D12Uint, const SunD3D12Viewport *);
typedef void(SUN_D3D12_STDCALL *SunD3D12ScissorFn)(
  void *, SunD3D12Uint, const SunD3D12Rect *);
typedef void(SUN_D3D12_STDCALL *SunD3D12SetPipelineFn)(void *, void *);
typedef void(SUN_D3D12_STDCALL *SunD3D12BarrierFn)(
  void *, SunD3D12Uint, const SunD3D12ResourceBarrier *);
typedef void(SUN_D3D12_STDCALL *SunD3D12SetRootSigFn)(void *, void *);
typedef void(SUN_D3D12_STDCALL *SunD3D12SetConstantsFn)(
  void *, SunD3D12Uint, SunD3D12Uint, const void *, SunD3D12Uint);
typedef void(SUN_D3D12_STDCALL *SunD3D12SetDescriptorHeapsFn)(
  void *, SunD3D12Uint, void *const *);
typedef void(SUN_D3D12_STDCALL *SunD3D12SetRootTableFn)(
  void *, SunD3D12Uint, SunD3D12GpuDescriptorHandle);
typedef void(SUN_D3D12_STDCALL *SunD3D12SetVertexBuffersFn)(
  void *, SunD3D12Uint, SunD3D12Uint,
  const SunD3D12VertexBufferView *);
typedef void(SUN_D3D12_STDCALL *SunD3D12SetTargetsFn)(
  void *, SunD3D12Uint, const SunD3D12CpuDescriptorHandle *,
  SunD3D12Bool, const SunD3D12CpuDescriptorHandle *);
typedef void(SUN_D3D12_STDCALL *SunD3D12ClearRtvFn)(
  void *, SunD3D12CpuDescriptorHandle, const float[4],
  SunD3D12Uint, const SunD3D12Rect *);

typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12EnumAdaptersFn)(
  void *, SunD3D12Uint, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12QueryInterfaceFn)(
  void *, const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12EnumWarpAdapterFn)(
  void *, const SunD3D12Guid *, void **);
typedef SunD3D12Result(SUN_D3D12_STDCALL *SunD3D12AdapterDescFn)(
  void *, SunDxgiAdapterDesc1 *);

typedef struct {
  SunD3D12Handle d3d12_library;
  SunD3D12Handle dxgi_library;
  SunD3D12Handle compiler_library;

  SunPfnD3D12CreateDevice create_device;
  SunPfnD3D12SerializeRootSignature serialize_root_signature;
  SunPfnCreateDXGIFactory1 create_dxgi_factory;
  SunPfnD3DCompile compile;

  void *device;
  void *queue;
  void *allocator;
  void *command_list;
  void *fence;
  void *root_signature;
  void *pipeline;
  void *text_pipeline;
  void *image_pipeline;
  void *composite_pipeline;
  void *rtv_heap;
  SunD3D12CpuDescriptorHandle rtv;
  void *srv_heap;
  SunD3D12CpuDescriptorHandle srv_cpu;
  SunD3D12GpuDescriptorHandle srv_gpu;
  SunD3D12Uint srv_increment;

  SunD3D12Uint64 fence_value;
  int adapter_is_warp;
  int presentation_mode;
  void *presentation_hwnd;
  int32_t presentation_width;
  int32_t presentation_height;
  int presentation_acquired;
  int presentation_rendered;
  int32_t presentation_frames;
  int32_t presentation_resizes;
  void *swapchain;
  void *swapchain3;
  void *presentation_rtv_heap;
  SunD3D12CpuDescriptorHandle presentation_rtv_base;
  SunD3D12Uint presentation_rtv_increment;
  void *presentation_readback;
  SunD3D12Uint presentation_buffer_index;
  SunDxgiAdapterDesc1 presentation_adapter;
  char presentation_device_name[160];
  char info[SUN_D3D12_INFO_BYTES];
  int32_t info_length;
  char failure[SUN_D3D12_INFO_BYTES];
} SunD3D12Context;

#define SUN_D3D12_VTABLE(object) (*(void ***) (object))
#define SUN_D3D12_METHOD(object, index, type) \
  ((type) (SUN_D3D12_VTABLE(object)[index]))

static void sun_d3d12_sleep_millis(SunD3D12Dword millis) {
  Sleep(millis);
}

static void *sun_d3d12_resolve(SunD3D12Handle library, const char *name) {
  return GetProcAddress(library, name);
}

static void *sun_d3d12_load(const char *name) {
  return LoadLibraryA(name);
}

static void sun_d3d12_release(void *object) {
  if (object == NULL) {
    return;
  }
  SunD3D12ReleaseFn release =
    SUN_D3D12_METHOD(object, SUN_D3D12_INDEX_RELEASE, SunD3D12ReleaseFn);
  release(object);
}

static void sun_d3d12_copy_info(SunD3D12Context *context,
                                const char *kind,
                                const char *device_name,
                                SunD3D12Uint vendor,
                                SunD3D12Uint device,
                                const char *feature_level) {
  int written = snprintf(context->info, sizeof(context->info),
                         "%s\n%s\nvendor=0x%04x device=0x%04x\n%s",
                         kind, device_name, vendor, device, feature_level);
  if (written < 0) {
    context->info[0] = '\0';
    context->info_length = 0;
    return;
  }
  if ((size_t) written >= sizeof(context->info)) {
    written = (int) sizeof(context->info) - 1;
  }
  context->info[written] = '\0';
  context->info_length = written;
}

static void sun_d3d12_set_failure(SunD3D12Context *context,
                                  const char *fmt,
                                  ...) {
  if (context == NULL || context->failure[0] != '\0') {
    return;
  }
  va_list args;
  va_start(args, fmt);
  int written = vsnprintf(context->failure, sizeof(context->failure), fmt, args);
  va_end(args);
  if (written < 0) {
    context->failure[0] = '\0';
  }
}

static void sun_d3d12_append_failure(SunD3D12Context *context,
                                     const char *fmt,
                                     ...) {
  if (context == NULL) {
    return;
  }
  size_t offset = strlen(context->failure);
  if (offset + 1u >= sizeof(context->failure)) {
    return;
  }
  va_list args;
  va_start(args, fmt);
  (void) vsnprintf(context->failure + offset, sizeof(context->failure) - offset,
                   fmt, args);
  va_end(args);
}

static SunD3D12Result sun_d3d12_device_removed_reason(
  SunD3D12Context *context) {
  if (context == NULL || context->device == NULL) {
    return (SunD3D12Result) 0x8000ffffu;
  }
  SunD3D12GetDeviceRemovedReasonFn get_reason =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_GET_REMOVED_REASON,
                     SunD3D12GetDeviceRemovedReasonFn);
  return get_reason(context->device);
}

static void sun_d3d12_append_device_removed_reason(
  SunD3D12Context *context) {
  if (context == NULL || context->failure[0] == '\0') {
    return;
  }
  SunD3D12Result removed = sun_d3d12_device_removed_reason(context);
  sun_d3d12_append_failure(context, " GetDeviceRemovedReason hr=0x%08x",
                           (unsigned) removed);
}

static void sun_d3d12_copy_error_blob(SunD3D12Context *context,
                                      void *error_blob,
                                      size_t limit) {
  if (context == NULL || error_blob == NULL || limit == 0) {
    return;
  }
  SunD3D12BlobGetBufferPointer get_pointer =
    SUN_D3D12_METHOD(error_blob, SUN_D3D12_INDEX_BLOB_GET_BUFFER_POINTER,
                     SunD3D12BlobGetBufferPointer);
  SunD3D12BlobGetBufferSize get_size =
    SUN_D3D12_METHOD(error_blob, SUN_D3D12_INDEX_BLOB_GET_BUFFER_SIZE,
                     SunD3D12BlobGetBufferSize);
  const char *message = (const char *) get_pointer(error_blob);
  SunD3D12Size message_length = get_size(error_blob);
  if (message == NULL || message_length == 0) {
    return;
  }
  size_t offset = strlen(context->failure);
  if (offset + 1u >= sizeof(context->failure)) {
    return;
  }
  size_t capacity = sizeof(context->failure) - offset - 1u;
  if (limit < capacity) {
    capacity = limit;
  }
  size_t copied = 0;
  while (copied < message_length && copied < capacity) {
    char value = message[copied];
    if (value == '\r' || value == '\n') {
      value = ' ';
    } else if (value < 0x20) {
      value = ' ';
    }
    context->failure[offset + copied] = value;
    copied++;
  }
  context->failure[offset + copied] = '\0';
}

static void sun_d3d12_wide_name(const uint16_t *wide,
                                size_t wide_capacity,
                                char *out,
                                size_t out_capacity) {
  size_t index = 0;
  if (out_capacity == 0) {
    return;
  }
  while (index + 1 < out_capacity && index < wide_capacity && wide[index] != 0) {
    uint16_t unit = wide[index];
    if (unit >= 0x20 && unit <= 0x7e) {
      out[index] = (char) unit;
    } else {
      out[index] = '?';
    }
    index++;
  }
  out[index] = '\0';
}

static void sun_d3d12_destroy_context(SunD3D12Context *context) {
  if (context == NULL) {
    return;
  }
  sun_d3d12_release(context->presentation_readback);
  sun_d3d12_release(context->swapchain3);
  sun_d3d12_release(context->swapchain);
  sun_d3d12_release(context->presentation_rtv_heap);
  sun_d3d12_release(context->pipeline);
  sun_d3d12_release(context->text_pipeline);
  sun_d3d12_release(context->image_pipeline);
  sun_d3d12_release(context->composite_pipeline);
  sun_d3d12_release(context->root_signature);
  sun_d3d12_release(context->rtv_heap);
  sun_d3d12_release(context->srv_heap);
  sun_d3d12_release(context->fence);
  sun_d3d12_release(context->command_list);
  sun_d3d12_release(context->allocator);
  sun_d3d12_release(context->queue);
  sun_d3d12_release(context->device);
  if (context->compiler_library != NULL) {
    FreeLibrary(context->compiler_library);
  }
  if (context->dxgi_library != NULL) {
    FreeLibrary(context->dxgi_library);
  }
  if (context->d3d12_library != NULL) {
    FreeLibrary(context->d3d12_library);
  }
  free(context);
}

static int sun_d3d12_load_libraries(SunD3D12Context *context) {
  context->d3d12_library = sun_d3d12_load("d3d12.dll");
  if (context->d3d12_library == NULL) {
    sun_d3d12_set_failure(context, "d3d12.dll could not be loaded");
    return SUN_D3D12_LOADER_MISSING;
  }
  context->dxgi_library = sun_d3d12_load("dxgi.dll");
  if (context->dxgi_library == NULL) {
    sun_d3d12_set_failure(context, "dxgi.dll could not be loaded");
    return SUN_D3D12_LOADER_MISSING;
  }
  context->compiler_library = sun_d3d12_load("d3dcompiler_47.dll");
  if (context->compiler_library == NULL) {
    sun_d3d12_set_failure(context, "d3dcompiler_47.dll could not be loaded");
    return SUN_D3D12_LOADER_MISSING;
  }
  context->create_device =
    (SunPfnD3D12CreateDevice) sun_d3d12_resolve(context->d3d12_library,
                                                "D3D12CreateDevice");
  context->serialize_root_signature =
    (SunPfnD3D12SerializeRootSignature) sun_d3d12_resolve(
      context->d3d12_library, "D3D12SerializeRootSignature");
  context->create_dxgi_factory =
    (SunPfnCreateDXGIFactory1) sun_d3d12_resolve(context->dxgi_library,
                                                 "CreateDXGIFactory1");
  context->compile =
    (SunPfnD3DCompile) sun_d3d12_resolve(context->compiler_library,
                                         "D3DCompile");
  if (context->create_device == NULL ||
      context->serialize_root_signature == NULL ||
      context->create_dxgi_factory == NULL ||
      context->compile == NULL) {
    sun_d3d12_set_failure(
      context,
      "required DLL export missing: D3D12CreateDevice=%d "
      "D3D12SerializeRootSignature=%d CreateDXGIFactory1=%d D3DCompile=%d",
      context->create_device != NULL,
      context->serialize_root_signature != NULL,
      context->create_dxgi_factory != NULL,
      context->compile != NULL);
    return SUN_D3D12_LOADER_MISSING;
  }
  return SUN_D3D12_OK;
}

static int sun_d3d12_try_adapter(SunD3D12Context *context,
                                 void *adapter,
                                 SunDxgiAdapterDesc1 *desc,
                                 int *is_warp,
                                 void **out_device,
                                 SunD3D12Result *out_create_result) {
  if (adapter != NULL && desc != NULL) {
    SunD3D12AdapterDescFn get_desc =
      SUN_D3D12_METHOD(adapter, SUN_D3D12_INDEX_ADAPTER_GET_DESC1,
                       SunD3D12AdapterDescFn);
    memset(desc, 0, sizeof(*desc));
    get_desc(adapter, desc);
    // A software-flagged DXGI adapter is WARP; the Basic Render Driver's
    // documented vendor/device IDs let us keep that identity even if a driver
    // omits the software flag. Hardware adapters never take these IDs.
    *is_warp =
      (desc->flags & SUN_DXGI_ADAPTER_FLAG_SOFTWARE) != 0 ||
      (desc->vendor_id == 0x1414u && desc->device_id == 0x008cu);
  } else {
    *is_warp = 0;
  }
  void *device = NULL;
  SunD3D12Result result = context->create_device(
    adapter, SUN_D3D12_FEATURE_LEVEL_11_0, &SUN_D3D12_IID_DEVICE, &device);
  if (out_create_result != NULL) {
    *out_create_result = result;
  }
  if (result != SUN_D3D12_S_OK || device == NULL) {
    sun_d3d12_release(device);
    return 0;
  }
  *out_device = device;
  return 1;
}

static int sun_d3d12_select_device(SunD3D12Context *context) {
  void *factory = NULL;
  SunD3D12Result factory_result = context->create_dxgi_factory(
    &SUN_D3D12_IID_FACTORY1, &factory);
  if (factory_result != SUN_D3D12_S_OK || factory == NULL) {
    sun_d3d12_set_failure(context,
                          "CreateDXGIFactory1(IDXGIFactory1) hr=0x%08x",
                          (unsigned) factory_result);
    sun_d3d12_release(factory);
    return SUN_D3D12_INIT_FAILED;
  }
  SunD3D12EnumAdaptersFn enum_adapters =
    SUN_D3D12_METHOD(factory, SUN_D3D12_INDEX_FACTORY_ENUM_ADAPTERS1,
                     SunD3D12EnumAdaptersFn);

  SunDxgiAdapterDesc1 chosen_desc;
  memset(&chosen_desc, 0, sizeof(chosen_desc));
  int chosen_warp = 0;
  void *chosen_device = NULL;
  SunD3D12Uint enum_count = 0;
  SunD3D12Result enum_stop_hr = SUN_D3D12_S_OK;
  char adapter_failures[320];
  adapter_failures[0] = '\0';
  size_t adapter_failures_length = 0;
  for (SunD3D12Uint index = 0; index < 64; index++) {
    void *adapter = NULL;
    SunD3D12Result enum_result = enum_adapters(factory, index, &adapter);
    if (enum_result != SUN_D3D12_S_OK || adapter == NULL) {
      enum_stop_hr = enum_result;
      sun_d3d12_release(adapter);
      break;
    }
    enum_count++;
    SunDxgiAdapterDesc1 desc;
    int is_warp = 0;
    void *device = NULL;
    SunD3D12Result create_result = SUN_D3D12_S_OK;
    if (sun_d3d12_try_adapter(context, adapter, &desc, &is_warp, &device,
                              &create_result)) {
      int prefer_this = chosen_device == NULL ||
        (chosen_warp && !is_warp);
      if (prefer_this) {
        sun_d3d12_release(chosen_device);
        chosen_device = device;
        chosen_desc = desc;
        chosen_warp = is_warp;
      } else {
        sun_d3d12_release(device);
      }
    } else if (adapter_failures_length < sizeof(adapter_failures) - 1u) {
      int written = snprintf(
        adapter_failures + adapter_failures_length,
        sizeof(adapter_failures) - adapter_failures_length,
        "; adapter[%u] D3D12CreateDevice(11.0) hr=0x%08x",
        (unsigned) index,
        (unsigned) create_result);
      if (written > 0) {
        size_t remaining =
          sizeof(adapter_failures) - 1u - adapter_failures_length;
        adapter_failures_length += (size_t) written < remaining
          ? (size_t) written
          : remaining;
      }
    }
    sun_d3d12_release(adapter);
    if (chosen_device != NULL && !chosen_warp) {
      break;
    }
  }
  int warp_adapter_found = 0;
  char warp_diagnostic[192];
  warp_diagnostic[0] = '\0';
  if (chosen_device == NULL || chosen_warp) {
    SunD3D12QueryInterfaceFn query_factory =
      SUN_D3D12_METHOD(factory, SUN_D3D12_INDEX_QUERY_INTERFACE,
                       SunD3D12QueryInterfaceFn);
    void *factory4 = NULL;
    SunD3D12Result factory4_result =
      query_factory(factory, &SUN_D3D12_IID_FACTORY4, &factory4);
    if (factory4_result == SUN_D3D12_S_OK && factory4 != NULL) {
      SunD3D12EnumWarpAdapterFn enum_warp =
        SUN_D3D12_METHOD(factory4, SUN_D3D12_INDEX_FACTORY4_ENUM_WARP_ADAPTER,
                         SunD3D12EnumWarpAdapterFn);
      void *warp_adapter = NULL;
      SunD3D12Result warp_result =
        enum_warp(factory4, &SUN_D3D12_IID_ADAPTER1, &warp_adapter);
      if (warp_result == SUN_D3D12_S_OK && warp_adapter != NULL) {
        warp_adapter_found = 1;
        SunDxgiAdapterDesc1 warp_desc;
        int warp_flag = 0;
        void *warp_device = NULL;
        SunD3D12Result warp_create_result = SUN_D3D12_S_OK;
        if (sun_d3d12_try_adapter(context, warp_adapter, &warp_desc,
                                  &warp_flag, &warp_device,
                                  &warp_create_result)) {
          sun_d3d12_release(chosen_device);
          chosen_device = warp_device;
          chosen_desc = warp_desc;
          chosen_warp = 1;
        } else {
          (void) snprintf(
            warp_diagnostic, sizeof(warp_diagnostic),
            "EnumWarpAdapter ok; WARP D3D12CreateDevice(11.0) hr=0x%08x",
            (unsigned) warp_create_result);
        }
      } else {
        (void) snprintf(warp_diagnostic, sizeof(warp_diagnostic),
                        "EnumWarpAdapter hr=0x%08x returned adapter=%d",
                        (unsigned) warp_result, warp_adapter != NULL);
      }
      sun_d3d12_release(warp_adapter);
    } else {
      (void) snprintf(warp_diagnostic, sizeof(warp_diagnostic),
                      "QueryInterface(IDXGIFactory4) hr=0x%08x factory4=%d",
                      (unsigned) factory4_result, factory4 != NULL);
    }
    sun_d3d12_release(factory4);
  }
  sun_d3d12_release(factory);

  if (chosen_device == NULL) {
    if (enum_count == 0 && !warp_adapter_found) {
      sun_d3d12_set_failure(
        context,
        "EnumAdapters1 listed 0 adapters (next hr=0x%08x); WARP: %s",
        (unsigned) enum_stop_hr, warp_diagnostic);
      return SUN_D3D12_NO_ADAPTER;
    }
    sun_d3d12_set_failure(
      context,
      "EnumAdapters1 listed %u adapter(s)%s; WARP: %s",
      (unsigned) enum_count, adapter_failures, warp_diagnostic);
    return SUN_D3D12_UNSUPPORTED;
  }

  context->device = chosen_device;
  context->adapter_is_warp = chosen_warp;
  context->failure[0] = '\0';
  char device_name[160];
  sun_d3d12_wide_name(chosen_desc.description, 128, device_name,
                      sizeof(device_name));
  if (device_name[0] == '\0') {
    (void) snprintf(device_name, sizeof(device_name), "%s",
                    chosen_warp ? "WARP" : "D3D12 adapter");
  }
  sun_d3d12_copy_info(context,
                      chosen_warp ? "warp" : "hardware",
                      device_name,
                      chosen_desc.vendor_id,
                      chosen_desc.device_id,
                      "11.0");
  return SUN_D3D12_OK;
}

static const char *const SUN_D3D12_HLSL_SOURCE =
  "cbuffer SunParams : register(b0) {\n"
  "  float4 viewport;\n"
  "  float4 box;\n"
  "  float4 edge;\n"
  "  float4 layer0;\n"
  "  float4 layer1;\n"
  "};\n"
  "Texture2D sourceTexture : register(t0);\n"
  "SamplerState imageSampler : register(s0);\n"
  "struct VSIn {\n"
  "  float2 position : POSITION;\n"
  "  float2 local : TEXCOORD0;\n"
  "  float2 uv : TEXCOORD1;\n"
  "  float2 start : TEXCOORD2;\n"
  "  float2 end : TEXCOORD3;\n"
  "  float4 color0 : COLOR0;\n"
  "  float4 color1 : COLOR1;\n"
  "  float kind : TEXCOORD4;\n"
  "};\n"
  "struct VSOut {\n"
  "  float4 position : SV_Position;\n"
  "  float2 local : TEXCOORD0;\n"
  "  float2 uv : TEXCOORD1;\n"
  "  float2 start : TEXCOORD2;\n"
  "  float2 end : TEXCOORD3;\n"
  "  float4 color0 : COLOR0;\n"
  "  float4 color1 : COLOR1;\n"
  "  float kind : TEXCOORD4;\n"
  "};\n"
  "VSOut VSMain(VSIn input) {\n"
  "  VSOut output;\n"
  "  output.position = float4(input.position.x * viewport.x + viewport.z,\n"
  "                           input.position.y * viewport.y + viewport.w,\n"
  "                           0.0, 1.0);\n"
  "  output.local = input.local;\n"
  "  output.uv = input.uv;\n"
  "  output.start = input.start;\n"
  "  output.end = input.end;\n"
  "  output.color0 = input.color0;\n"
  "  output.color1 = input.color1;\n"
  "  output.kind = input.kind;\n"
  "  return output;\n"
  "}\n"
  "float RoundedBoxSdf(float2 p, float2 half_size, float radius) {\n"
  "  float r = min(radius, min(half_size.x, half_size.y));\n"
  "  float2 q = abs(p) - (half_size - float2(r, r));\n"
  "  return length(max(q, float2(0.0, 0.0))) + min(max(q.x, q.y), 0.0) - r;\n"
  "}\n"
  "float4 BrushColor(float2 local, float2 start, float2 end,\n"
  "                  float4 color0, float4 color1, float kind) {\n"
  "  if (kind > 0.5) {\n"
  "    float t = saturate(distance(local, start) / max(end.x, 0.0001));\n"
  "    return lerp(color0, color1, t);\n"
  "  }\n"
  "  float2 axis = end - start;\n"
  "  float denom = max(dot(axis, axis), 0.0001);\n"
  "  float t = saturate(dot(local - start, axis) / denom);\n"
  "  return lerp(color0, color1, t);\n"
  "}\n"
  "float4 EffectColor(float2 local, float2 size, float kind, float amount,\n"
  "                   float4 color0, float4 color1) {\n"
  "  if (kind > 0.5 && kind < 1.5) {\n"
  "    float cell = max(min(size.x, size.y) / max(amount, 1.0), 0.0001);\n"
  "    float2 index = floor(local / cell);\n"
  "    int alt = ((int) index.x + (int) index.y) % 2;\n"
  "    return alt == 0 ? color0 : color1;\n"
  "  }\n"
  "  if (kind > 1.5 && kind < 2.5) {\n"
  "    return color0;\n"
  "  }\n"
  "  if (kind > 2.5 && kind < 3.5) {\n"
  "    return lerp(color0, color1, saturate(local.x / max(size.x, 0.0001)));\n"
  "  }\n"
  "  float radius = max(max(size.x, size.y) * 0.5 * max(amount, 0.8), 0.0001);\n"
  "  float t = saturate(length(local - size * 0.5) / radius);\n"
  "  return lerp(color0, float4(0.0, 0.0, 0.0, color0.a), t);\n"
  "}\n"
  "float GaussianTail(float x) {\n"
  "  float z = abs(x) * 0.70710678;\n"
  "  float t = 1.0 / (1.0 + 0.3275911 * z);\n"
  "  float poly = t * (0.254829592 + t * (-0.284496736 + t * (1.267028301 +\n"
  "               t * (-1.536260649 + t * 1.0673548))));\n"
  "  float erf_abs = 1.0 - poly * exp(-z * z);\n"
  "  return x >= 0.0 ? 0.5 * (1.0 - erf_abs) : 0.5 * (1.0 + erf_abs);\n"
  "}\n"
  "float4 VisualColor(VSOut input) {\n"
  "  if (edge.z > 0.5) {\n"
  "    return EffectColor(input.local, box.xy, edge.z, edge.w,\n"
  "                       input.color0, input.color1);\n"
  "  }\n"
  "  return BrushColor(input.local, input.start, input.end,\n"
  "                    input.color0, input.color1, input.kind);\n"
  "}\n"
  "float4 PSMain(VSOut input) : SV_Target {\n"
  "  float mode = box.w;\n"
  "  if (mode > 2.5) {\n"
  "    float4 color = BrushColor(input.local, input.start, input.end,\n"
  "                              input.color0, input.color1, input.kind);\n"
  "    return float4(color.rgb * color.a, color.a);\n"
  "  }\n"
  "  float2 half_size = box.xy * 0.5;\n"
  "  float dist = RoundedBoxSdf(input.local - half_size, half_size, box.z);\n"
  "  float alpha = 1.0 - smoothstep(-0.5, 0.5, dist);\n"
  "  if (mode > 1.5) {\n"
  "    float sigma = max(edge.y, 0.001);\n"
  "    float grow = edge.x;\n"
  "    float2 inner_half = max(half_size - float2(grow, grow),\n"
  "                            float2(0.0, 0.0));\n"
  "    float inner_radius = max(box.z - grow, 0.0);\n"
  "    float shape_dist = RoundedBoxSdf(input.local - half_size, inner_half,\n"
  "                                     inner_radius);\n"
  "    float shadow_alpha = GaussianTail(shape_dist / sigma) * input.color0.a;\n"
  "    return float4(input.color0.rgb * shadow_alpha, shadow_alpha);\n"
  "  }\n"
  "  if (mode > 0.5) {\n"
  "    float stroke_width = edge.x;\n"
  "    float inner_radius = max(box.z - stroke_width, 0.0);\n"
  "    float2 inner_half = max(half_size - float2(stroke_width, stroke_width),\n"
  "                            float2(0.0, 0.0));\n"
  "    float inner_dist = RoundedBoxSdf(input.local - half_size, inner_half,\n"
  "                                     inner_radius);\n"
  "    alpha = max(alpha - (1.0 - smoothstep(-0.5, 0.5, inner_dist)), 0.0);\n"
  "  }\n"
  "  float4 color = VisualColor(input);\n"
  "  float a = color.a * alpha;\n"
  "  return float4(color.rgb * a, a);\n"
  "}\n"
  "float4 PSMainImage(VSOut input) : SV_Target {\n"
  "  return sourceTexture.Sample(imageSampler, input.uv) * input.color0.a;\n"
  "}\n"
  "float4 PSMainText(VSOut input) : SV_Target {\n"
  "  float4 tinted = input.color0 * sourceTexture.Sample(imageSampler, input.uv);\n"
  "  return float4(tinted.rgb * tinted.a, tinted.a);\n"
  "}\n"
  "float4 PSMainComposite(VSOut input) : SV_Target {\n"
  "  float4 sampleColor = sourceTexture.Sample(imageSampler, input.uv);\n"
  "  float alpha = sampleColor.a;\n"
  "  float3 straight = float3(0.0, 0.0, 0.0);\n"
  "  if (alpha > 0.0001) {\n"
  "    straight = sampleColor.rgb / alpha;\n"
  "  }\n"
  "  float maskAlpha = 1.0;\n"
  "  if (layer0.y > 0.5) {\n"
  "    float2 halfSize = box.xy * 0.5;\n"
  "    float dist = RoundedBoxSdf(input.local - halfSize, halfSize, layer0.z);\n"
  "    maskAlpha = 1.0 - smoothstep(-0.5, 0.5, dist);\n"
  "  }\n"
  "  float factor = saturate(layer0.x * maskAlpha);\n"
  "  return float4(straight * alpha * factor, alpha * factor);\n"
  "}\n";

static int sun_d3d12_compile_shader(SunD3D12Context *context,
                                    const char *entry,
                                    const char *target,
                                    void **blob) {
  void *error_blob = NULL;
  SunD3D12Result result = context->compile(
    SUN_D3D12_HLSL_SOURCE, strlen(SUN_D3D12_HLSL_SOURCE),
    "sun_d3d12_visual.hlsl", NULL, NULL, entry, target,
    SUN_D3D12_DCOMPILE_STRICTNESS |
      SUN_D3D12_DCOMPILE_OPTIMIZATION_LEVEL3,
    0, blob, &error_blob);
  if (result != SUN_D3D12_S_OK || *blob == NULL) {
    sun_d3d12_set_failure(context,
                          "D3DCompile %s (%s) hr=0x%08x blob=%d",
                          entry, target, (unsigned) result, *blob != NULL);
    sun_d3d12_append_failure(context, " error=");
    sun_d3d12_copy_error_blob(context, error_blob, 240);
    sun_d3d12_release(error_blob);
    sun_d3d12_release(*blob);
    *blob = NULL;
    return 0;
  }
  sun_d3d12_release(error_blob);
  return 1;
}

static int sun_d3d12_create_root_signature(SunD3D12Context *context) {
  SunD3D12RootConstants constants;
  constants.shader_register = 0;
  constants.register_space = 0;
  constants.num_32bit_values = SUN_D3D12_PUSH_FLOATS;
  SunD3D12DescriptorRange range;
  memset(&range, 0, sizeof(range));
  range.range_type = SUN_D3D12_DESCRIPTOR_RANGE_TYPE_SRV;
  range.num_descriptors = 1;
  range.base_shader_register = 0;
  range.register_space = 0;
  range.offset_in_descriptors_from_table_start = 0;
  SunD3D12RootParameter parameters[2];
  memset(parameters, 0, sizeof(parameters));
  parameters[0].parameter_type =
    SUN_D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS;
  parameters[0].u.constants = constants;
  parameters[0].shader_visibility = SUN_D3D12_SHADER_VISIBILITY_ALL;
  parameters[1].parameter_type =
    SUN_D3D12_ROOT_PARAMETER_TYPE_DESCRIPTOR_TABLE;
  parameters[1].u.descriptor_table.num_descriptor_ranges = 1;
  parameters[1].u.descriptor_table.descriptor_ranges = &range;
  parameters[1].shader_visibility = SUN_D3D12_SHADER_VISIBILITY_PIXEL;
  SunD3D12StaticSamplerDesc sampler;
  memset(&sampler, 0, sizeof(sampler));
  sampler.filter = SUN_D3D12_FILTER_MIN_MAG_MIP_POINT;
  sampler.address_u = SUN_D3D12_TEXTURE_ADDRESS_MODE_CLAMP;
  sampler.address_v = SUN_D3D12_TEXTURE_ADDRESS_MODE_CLAMP;
  sampler.address_w = SUN_D3D12_TEXTURE_ADDRESS_MODE_CLAMP;
  sampler.mip_lod_bias = 0.0f;
  sampler.max_anisotropy = 1;
  sampler.comparison_func = SUN_D3D12_COMPARISON_FUNC_NEVER;
  sampler.border_color = SUN_D3D12_STATIC_BORDER_COLOR_TRANSPARENT_BLACK;
  sampler.min_lod = 0.0f;
  sampler.max_lod = 0.0f;
  sampler.shader_register = 0;
  sampler.register_space = 0;
  sampler.shader_visibility = SUN_D3D12_SHADER_VISIBILITY_PIXEL;
  SunD3D12RootSignatureDesc desc;
  memset(&desc, 0, sizeof(desc));
  desc.num_parameters = 2;
  desc.parameters = parameters;
  desc.num_static_samplers = 1;
  desc.static_samplers = &sampler;
  desc.flags = SUN_D3D12_ROOT_SIGNATURE_FLAG_ALLOW_INPUT_ASSEMBLER_INPUT_LAYOUT;

  void *blob = NULL;
  void *error_blob = NULL;
  SunD3D12Result serialize_result = context->serialize_root_signature(
    &desc, SUN_D3D12_ROOT_SIGNATURE_VERSION_1, &blob, &error_blob);
  if (serialize_result != SUN_D3D12_S_OK || blob == NULL) {
    sun_d3d12_set_failure(
      context, "D3D12SerializeRootSignature hr=0x%08x blob=%d",
      (unsigned) serialize_result, blob != NULL);
    sun_d3d12_append_failure(context, " error=");
    sun_d3d12_copy_error_blob(context, error_blob, 240);
    sun_d3d12_release(error_blob);
    sun_d3d12_release(blob);
    return 0;
  }
  SunD3D12BlobGetBufferPointer get_pointer =
    SUN_D3D12_METHOD(blob, SUN_D3D12_INDEX_BLOB_GET_BUFFER_POINTER,
                     SunD3D12BlobGetBufferPointer);
  SunD3D12BlobGetBufferSize get_size =
    SUN_D3D12_METHOD(blob, SUN_D3D12_INDEX_BLOB_GET_BUFFER_SIZE,
                     SunD3D12BlobGetBufferSize);
  const void *bytecode = get_pointer(blob);
  SunD3D12Size bytecode_length = get_size(blob);
  SunD3D12CreateRootSigFn create_root_signature =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_ROOT_SIGNATURE,
                     SunD3D12CreateRootSigFn);
  SunD3D12Result create_result = create_root_signature(
    context->device, 0, bytecode, bytecode_length,
    &SUN_D3D12_IID_ROOT_SIGNATURE, &context->root_signature);
  if (create_result != SUN_D3D12_S_OK || context->root_signature == NULL) {
    sun_d3d12_set_failure(
      context, "ID3D12Device::CreateRootSignature hr=0x%08x signature=%d",
      (unsigned) create_result, context->root_signature != NULL);
  }
  sun_d3d12_release(error_blob);
  sun_d3d12_release(blob);
  return create_result == SUN_D3D12_S_OK &&
    context->root_signature != NULL;
}

static int sun_d3d12_create_pipeline(SunD3D12Context *context,
                                     const char *pixel_entry,
                                     SunD3D12Format rtv_format,
                                     void **out_pipeline) {
  *out_pipeline = NULL;
  void *vertex_blob = NULL;
  void *pixel_blob = NULL;
  if (!sun_d3d12_compile_shader(context, "VSMain", "vs_5_0", &vertex_blob) ||
      !sun_d3d12_compile_shader(context, pixel_entry, "ps_5_0",
                                &pixel_blob)) {
    sun_d3d12_release(vertex_blob);
    sun_d3d12_release(pixel_blob);
    return 0;
  }
  SunD3D12BlobGetBufferPointer vertex_pointer =
    SUN_D3D12_METHOD(vertex_blob, SUN_D3D12_INDEX_BLOB_GET_BUFFER_POINTER,
                     SunD3D12BlobGetBufferPointer);
  SunD3D12BlobGetBufferSize vertex_size =
    SUN_D3D12_METHOD(vertex_blob, SUN_D3D12_INDEX_BLOB_GET_BUFFER_SIZE,
                     SunD3D12BlobGetBufferSize);
  SunD3D12BlobGetBufferPointer pixel_pointer =
    SUN_D3D12_METHOD(pixel_blob, SUN_D3D12_INDEX_BLOB_GET_BUFFER_POINTER,
                     SunD3D12BlobGetBufferPointer);
  SunD3D12BlobGetBufferSize pixel_size =
    SUN_D3D12_METHOD(pixel_blob, SUN_D3D12_INDEX_BLOB_GET_BUFFER_SIZE,
                     SunD3D12BlobGetBufferSize);

  static const char *semantic_position = "POSITION";
  static const char *semantic_texcoord = "TEXCOORD";
  static const char *semantic_color = "COLOR";
  SunD3D12InputElementDesc elements[8];
  memset(elements, 0, sizeof(elements));
  elements[0].semantic_name = semantic_position;
  elements[0].semantic_index = 0;
  elements[0].format = SUN_DXGI_FORMAT_R32G32_FLOAT;
  elements[0].aligned_byte_offset = 0;
  elements[1].semantic_name = semantic_texcoord;
  elements[1].semantic_index = 0;
  elements[1].format = SUN_DXGI_FORMAT_R32G32_FLOAT;
  elements[1].aligned_byte_offset = 8;
  elements[2].semantic_name = semantic_texcoord;
  elements[2].semantic_index = 1;
  elements[2].format = SUN_DXGI_FORMAT_R32G32_FLOAT;
  elements[2].aligned_byte_offset = 16;
  elements[3].semantic_name = semantic_texcoord;
  elements[3].semantic_index = 2;
  elements[3].format = SUN_DXGI_FORMAT_R32G32_FLOAT;
  elements[3].aligned_byte_offset = 24;
  elements[4].semantic_name = semantic_texcoord;
  elements[4].semantic_index = 3;
  elements[4].format = SUN_DXGI_FORMAT_R32G32_FLOAT;
  elements[4].aligned_byte_offset = 32;
  elements[5].semantic_name = semantic_color;
  elements[5].semantic_index = 0;
  elements[5].format = SUN_DXGI_FORMAT_R32G32B32A32_FLOAT;
  elements[5].aligned_byte_offset = 40;
  elements[6].semantic_name = semantic_color;
  elements[6].semantic_index = 1;
  elements[6].format = SUN_DXGI_FORMAT_R32G32B32A32_FLOAT;
  elements[6].aligned_byte_offset = 56;
  elements[7].semantic_name = semantic_texcoord;
  elements[7].semantic_index = 4;
  elements[7].format = SUN_DXGI_FORMAT_R32_FLOAT;
  elements[7].aligned_byte_offset = 72;
  for (int i = 0; i < 8; i++) {
    elements[i].input_slot = 0;
    elements[i].input_slot_class =
      SUN_D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA;
    elements[i].instance_data_step_rate = 0;
  }

  SunD3D12GraphicsPipelineStateDesc desc;
  memset(&desc, 0, sizeof(desc));
  desc.root_signature = context->root_signature;
  desc.vs.shader_bytecode = vertex_pointer(vertex_blob);
  desc.vs.bytecode_length = vertex_size(vertex_blob);
  desc.ps.shader_bytecode = pixel_pointer(pixel_blob);
  desc.ps.bytecode_length = pixel_size(pixel_blob);
  desc.blend_state.alpha_to_coverage_enable = 0;
  desc.blend_state.independent_blend_enable = 0;
  desc.blend_state.render_target[0].blend_enable = 1;
  desc.blend_state.render_target[0].logic_op_enable = 0;
  desc.blend_state.render_target[0].src_blend = SUN_D3D12_BLEND_ONE;
  desc.blend_state.render_target[0].dest_blend =
    SUN_D3D12_BLEND_INV_SRC_ALPHA;
  desc.blend_state.render_target[0].blend_op = SUN_D3D12_BLEND_OP_ADD;
  desc.blend_state.render_target[0].src_blend_alpha =
    SUN_D3D12_BLEND_ONE;
  desc.blend_state.render_target[0].dest_blend_alpha =
    SUN_D3D12_BLEND_INV_SRC_ALPHA;
  desc.blend_state.render_target[0].blend_op_alpha =
    SUN_D3D12_BLEND_OP_ADD;
  desc.blend_state.render_target[0].logic_op = 0;
  desc.blend_state.render_target[0].render_target_write_mask =
    SUN_D3D12_COLOR_WRITE_ENABLE_ALL;
  desc.sample_mask = 0xffffffffu;
  desc.rasterizer_state.fill_mode = SUN_D3D12_FILL_MODE_SOLID;
  desc.rasterizer_state.cull_mode = SUN_D3D12_CULL_MODE_NONE;
  desc.rasterizer_state.front_counter_clockwise = 0;
  desc.rasterizer_state.depth_bias = 0;
  desc.rasterizer_state.depth_bias_clamp = 0.0f;
  desc.rasterizer_state.slope_scaled_depth_bias = 0.0f;
  desc.rasterizer_state.depth_clip_enable = 1;
  desc.rasterizer_state.multisample_enable = 0;
  desc.rasterizer_state.antialiased_line_enable = 0;
  desc.rasterizer_state.forced_sample_count = 0;
  desc.rasterizer_state.conservative_raster = 0;
  desc.depth_stencil_state.depth_enable = 0;
  desc.depth_stencil_state.depth_write_mask =
    SUN_D3D12_DEPTH_WRITE_MASK_ZERO;
  desc.depth_stencil_state.depth_func = SUN_D3D12_COMPARISON_FUNC_ALWAYS;
  desc.depth_stencil_state.stencil_enable = 0;
  desc.depth_stencil_state.stencil_read_mask = 0;
  desc.depth_stencil_state.stencil_write_mask = 0;
  desc.depth_stencil_state.front_face.stencil_fail_op =
    SUN_D3D12_STENCIL_OP_KEEP;
  desc.depth_stencil_state.front_face.stencil_depth_fail_op =
    SUN_D3D12_STENCIL_OP_KEEP;
  desc.depth_stencil_state.front_face.stencil_pass_op =
    SUN_D3D12_STENCIL_OP_KEEP;
  desc.depth_stencil_state.front_face.stencil_func =
    SUN_D3D12_COMPARISON_FUNC_ALWAYS;
  desc.depth_stencil_state.back_face = desc.depth_stencil_state.front_face;
  desc.input_layout.input_element_descs = elements;
  desc.input_layout.num_elements = 8;
  desc.ib_strip_cut_value = 0;
  desc.primitive_topology_type =
    SUN_D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE;
  desc.num_render_targets = 1;
  desc.rtv_formats[0] = rtv_format;
  desc.dsv_format = SUN_DXGI_FORMAT_UNKNOWN;
  desc.sample_desc.count = 1;
  desc.sample_desc.quality = 0;
  desc.node_mask = 0;
  memset(&desc.cached_pso, 0, sizeof(desc.cached_pso));
  desc.flags = 0;

  SunD3D12CreatePipelineFn create_pipeline =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_PIPELINE,
                     SunD3D12CreatePipelineFn);
  SunD3D12Result result = create_pipeline(
    context->device, &desc, &SUN_D3D12_IID_PIPELINE, out_pipeline);
  if (result != SUN_D3D12_S_OK || *out_pipeline == NULL) {
    sun_d3d12_set_failure(
      context, "CreateGraphicsPipelineState(%s) hr=0x%08x pipeline=%d",
      pixel_entry, (unsigned) result, *out_pipeline != NULL);
  }
  sun_d3d12_release(vertex_blob);
  sun_d3d12_release(pixel_blob);
  return result == SUN_D3D12_S_OK && *out_pipeline != NULL;
}

static int sun_d3d12_create_context_objects(SunD3D12Context *context) {
  SunD3D12CommandQueueDesc queue_desc;
  memset(&queue_desc, 0, sizeof(queue_desc));
  queue_desc.type = SUN_D3D12_COMMAND_LIST_TYPE_DIRECT;
  SunD3D12CreateQueueFn create_queue =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_QUEUE,
                     SunD3D12CreateQueueFn);
  SunD3D12Result result = create_queue(
    context->device, &queue_desc, &SUN_D3D12_IID_QUEUE, &context->queue);
  if (result != SUN_D3D12_S_OK || context->queue == NULL) {
    sun_d3d12_set_failure(context, "CreateCommandQueue hr=0x%08x",
                          (unsigned) result);
    return SUN_D3D12_INIT_FAILED;
  }

  SunD3D12CreateAllocatorFn create_allocator =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_ALLOCATOR,
                     SunD3D12CreateAllocatorFn);
  result = create_allocator(context->device,
                            SUN_D3D12_COMMAND_LIST_TYPE_DIRECT,
                            &SUN_D3D12_IID_ALLOCATOR, &context->allocator);
  if (result != SUN_D3D12_S_OK || context->allocator == NULL) {
    sun_d3d12_set_failure(context, "CreateCommandAllocator hr=0x%08x",
                          (unsigned) result);
    return SUN_D3D12_INIT_FAILED;
  }

  SunD3D12CreateCommandListFn create_command_list =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_COMMAND_LIST,
                     SunD3D12CreateCommandListFn);
  result = create_command_list(context->device, 0,
                               SUN_D3D12_COMMAND_LIST_TYPE_DIRECT,
                               context->allocator, NULL,
                               &SUN_D3D12_IID_COMMAND_LIST,
                               &context->command_list);
  if (result != SUN_D3D12_S_OK || context->command_list == NULL) {
    sun_d3d12_set_failure(context, "CreateCommandList hr=0x%08x",
                          (unsigned) result);
    return SUN_D3D12_INIT_FAILED;
  }
  // Command lists are created in the recording state even when no initial
  // pipeline state is supplied. Close this empty list now so the first Reset
  // in the proof pass is valid.
  SunD3D12CommandListCloseFn close_empty =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COMMAND_LIST_CLOSE,
                     SunD3D12CommandListCloseFn);
  result = close_empty(context->command_list);
  if (result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(context, "Close initial command list hr=0x%08x",
                          (unsigned) result);
    return SUN_D3D12_INIT_FAILED;
  }

  if (!sun_d3d12_create_root_signature(context)) {
    return SUN_D3D12_UNSUPPORTED;
  }
  if (!sun_d3d12_create_pipeline(context, "PSMain",
                                 SUN_DXGI_FORMAT_R8G8B8A8_UNORM,
                                 &context->pipeline)) {
    return SUN_D3D12_UNSUPPORTED;
  }
  if (!sun_d3d12_create_pipeline(context, "PSMainText",
                                 SUN_DXGI_FORMAT_R8G8B8A8_UNORM,
                                 &context->text_pipeline)) {
    return SUN_D3D12_UNSUPPORTED;
  }
  if (!sun_d3d12_create_pipeline(context, "PSMainImage",
                                 SUN_DXGI_FORMAT_R8G8B8A8_UNORM,
                                 &context->image_pipeline)) {
    return SUN_D3D12_UNSUPPORTED;
  }
  if (!sun_d3d12_create_pipeline(context, "PSMainComposite",
                                 SUN_DXGI_FORMAT_R8G8B8A8_UNORM,
                                 &context->composite_pipeline)) {
    return SUN_D3D12_UNSUPPORTED;
  }

  SunD3D12DescriptorHeapDesc heap_desc;
  memset(&heap_desc, 0, sizeof(heap_desc));
  heap_desc.type = SUN_D3D12_DESCRIPTOR_HEAP_TYPE_RTV;
  heap_desc.num_descriptors = 1;
  heap_desc.flags = 0;
  heap_desc.node_mask = 0;
  SunD3D12CreateHeapFn create_heap =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_DESCRIPTOR_HEAP,
                     SunD3D12CreateHeapFn);
  result = create_heap(context->device, &heap_desc,
                       &SUN_D3D12_IID_DESCRIPTOR_HEAP, &context->rtv_heap);
  if (result != SUN_D3D12_S_OK || context->rtv_heap == NULL) {
    sun_d3d12_set_failure(context, "CreateDescriptorHeap hr=0x%08x",
                          (unsigned) result);
    return SUN_D3D12_INIT_FAILED;
  }
  SunD3D12HeapCpuHandleFn heap_handle =
    SUN_D3D12_METHOD(context->rtv_heap,
                     SUN_D3D12_INDEX_HEAP_GET_CPU_HANDLE,
                     SunD3D12HeapCpuHandleFn);
  memset(&context->rtv, 0, sizeof(context->rtv));
  heap_handle(context->rtv_heap, &context->rtv);
  if (context->rtv.ptr == 0) {
    sun_d3d12_set_failure(
      context,
      "GetCPUDescriptorHandleForHeapStart returned rtv=0x0 "
      "heap_type=RTV descriptors=1 stage=context-init");
    return SUN_D3D12_INIT_FAILED;
  }

  SunD3D12DescriptorHeapDesc srv_heap_desc;
  memset(&srv_heap_desc, 0, sizeof(srv_heap_desc));
  srv_heap_desc.type = SUN_D3D12_DESCRIPTOR_HEAP_TYPE_CBV_SRV_UAV;
  srv_heap_desc.num_descriptors = 2;
  srv_heap_desc.flags = SUN_D3D12_DESCRIPTOR_HEAP_FLAG_SHADER_VISIBLE;
  srv_heap_desc.node_mask = 0;
  result = create_heap(context->device, &srv_heap_desc,
                       &SUN_D3D12_IID_DESCRIPTOR_HEAP, &context->srv_heap);
  if (result != SUN_D3D12_S_OK || context->srv_heap == NULL) {
    sun_d3d12_set_failure(
      context,
      "CreateDescriptorHeap srvs hr=0x%08x heap=%d "
      "heap_type=CBV_SRV_UAV descriptors=2 flags=SHADER_VISIBLE",
      (unsigned) result, context->srv_heap != NULL);
    return SUN_D3D12_INIT_FAILED;
  }
  SunD3D12HeapCpuHandleFn srv_heap_cpu =
    SUN_D3D12_METHOD(context->srv_heap,
                     SUN_D3D12_INDEX_HEAP_GET_CPU_HANDLE,
                     SunD3D12HeapCpuHandleFn);
  SunD3D12HeapGpuHandleFn srv_heap_gpu =
    SUN_D3D12_METHOD(context->srv_heap,
                     SUN_D3D12_INDEX_HEAP_GET_GPU_HANDLE,
                     SunD3D12HeapGpuHandleFn);
  memset(&context->srv_cpu, 0, sizeof(context->srv_cpu));
  memset(&context->srv_gpu, 0, sizeof(context->srv_gpu));
  srv_heap_cpu(context->srv_heap, &context->srv_cpu);
  srv_heap_gpu(context->srv_heap, &context->srv_gpu);
  if (context->srv_cpu.ptr == 0 || context->srv_gpu.ptr == 0) {
    sun_d3d12_set_failure(
      context,
      "DescriptorHeap SRV handles cpu=0x%llx gpu=0x%llx "
      "heap_type=CBV_SRV_UAV descriptors=2 flags=SHADER_VISIBLE",
      (unsigned long long) context->srv_cpu.ptr,
      (unsigned long long) context->srv_gpu.ptr);
    return SUN_D3D12_INIT_FAILED;
  }
  SunPfnD3D12GetDescriptorHandleIncrementSize get_srv_increment =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_GET_DESCRIPTOR_INCREMENT,
                     SunPfnD3D12GetDescriptorHandleIncrementSize);
  context->srv_increment =
    get_srv_increment(context->device,
                      SUN_D3D12_DESCRIPTOR_HEAP_TYPE_CBV_SRV_UAV);
  if (context->srv_increment == 0) {
    sun_d3d12_set_failure(
      context, "GetDescriptorHandleIncrementSize(CBV_SRV_UAV) returned 0");
    return SUN_D3D12_INIT_FAILED;
  }

  SunD3D12CreateFenceFn create_fence =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_FENCE,
                     SunD3D12CreateFenceFn);
  result = create_fence(context->device, 0, 0, &SUN_D3D12_IID_FENCE,
                        &context->fence);
  if (result != SUN_D3D12_S_OK || context->fence == NULL) {
    sun_d3d12_set_failure(context, "CreateFence hr=0x%08x",
                          (unsigned) result);
    return SUN_D3D12_INIT_FAILED;
  }
  context->fence_value = 0;
  return SUN_D3D12_OK;
}

static SunD3D12Context *sun_d3d12_create_context(int *status) {
  if (status != NULL) {
    *status = SUN_D3D12_INIT_FAILED;
  }
  SunD3D12Context *context =
    (SunD3D12Context *) calloc(1, sizeof(SunD3D12Context));
  if (context == NULL) {
    return NULL;
  }
  int load_status = sun_d3d12_load_libraries(context);
  if (load_status != SUN_D3D12_OK) {
    if (status != NULL) {
      *status = load_status;
    }
    return context;
  }
  int adapter_status = sun_d3d12_select_device(context);
  if (adapter_status != SUN_D3D12_OK) {
    if (status != NULL) {
      *status = adapter_status;
    }
    return context;
  }
  int objects_status = sun_d3d12_create_context_objects(context);
  if (objects_status != SUN_D3D12_OK) {
    if (status != NULL) {
      *status = objects_status;
    }
    return context;
  }
  if (status != NULL) {
    *status = SUN_D3D12_OK;
  }
  return context;
}

static int32_t sun_d3d12_read_i32(const uint8_t *bytes, size_t offset) {
  int32_t value = 0;
  memcpy(&value, bytes + offset, sizeof(value));
  return value;
}

static float sun_d3d12_read_f32(const uint8_t *bytes, size_t offset) {
  float value = 0.0f;
  memcpy(&value, bytes + offset, sizeof(value));
  return value;
}

static int sun_d3d12_wait_for_fence(SunD3D12Context *context,
                                    SunD3D12Uint64 target,
                                    SunD3D12Uint64 *out_completed) {
  SunD3D12FenceValueFn completed =
    SUN_D3D12_METHOD(context->fence,
                     SUN_D3D12_INDEX_FENCE_GET_COMPLETED,
                     SunD3D12FenceValueFn);
  if (out_completed != NULL) {
    *out_completed = 0;
  }
  for (int poll = 0; poll < 60000; poll++) {
    SunD3D12Uint64 value = completed(context->fence);
    if (out_completed != NULL) {
      *out_completed = value;
    }
    if (value >= target) {
      return 1;
    }
    sun_d3d12_sleep_millis(1);
  }
  return 0;
}

static void sun_d3d12_destroy_target(SunD3D12Context *context,
                                     void *target,
                                     void *vertex_buffer,
                                     void *readback,
                                     void *texture_resource,
                                     void *texture_upload) {
  (void) context;
  sun_d3d12_release(texture_upload);
  sun_d3d12_release(texture_resource);
  sun_d3d12_release(readback);
  sun_d3d12_release(vertex_buffer);
  sun_d3d12_release(target);
}

static void sun_d3d12_destroy_target_two(SunD3D12Context *context,
                                         void *target,
                                         void *vertex_buffer,
                                         void *readback,
                                         void *texture0_resource,
                                         void *texture0_upload,
                                         void *texture1_resource,
                                         void *texture1_upload) {
  sun_d3d12_release(texture1_upload);
  sun_d3d12_release(texture1_resource);
  sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                           texture0_resource, texture0_upload);
}

static int sun_d3d12_create_texture_target(SunD3D12Context *context,
                                           SunD3D12Uint width,
                                           SunD3D12Uint height,
                                           void **out_target) {
  SunD3D12HeapProperties heap;
  memset(&heap, 0, sizeof(heap));
  heap.type = SUN_D3D12_HEAP_TYPE_DEFAULT;
  SunD3D12ResourceDesc desc;
  memset(&desc, 0, sizeof(desc));
  desc.dimension = SUN_D3D12_RESOURCE_DIMENSION_TEXTURE2D;
  desc.width = width;
  desc.height = height;
  desc.depth_or_array_size = 1;
  desc.mip_levels = 1;
  desc.format = SUN_DXGI_FORMAT_R8G8B8A8_UNORM;
  desc.sample_desc.count = 1;
  desc.sample_desc.quality = 0;
  desc.layout = SUN_D3D12_TEXTURE_LAYOUT_UNKNOWN;
  desc.flags = SUN_D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET;
  SunD3D12CreateResourceFn create_resource =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_RESOURCE,
                     SunD3D12CreateResourceFn);
  SunD3D12Result result = create_resource(
    context->device, &heap, 0, &desc, SUN_D3D12_RESOURCE_STATE_RENDER_TARGET,
    NULL, &SUN_D3D12_IID_RESOURCE, out_target);
  if (result != SUN_D3D12_S_OK || *out_target == NULL) {
    sun_d3d12_set_failure(
      context,
      "CreateCommittedResource target hr=0x%08x resource=%d "
      "width=%u height=%u format=R8G8B8A8_UNORM initial=RENDER_TARGET",
      (unsigned) result, *out_target != NULL, (unsigned) width,
      (unsigned) height);
    return 0;
  }
  SunD3D12CreateRtvFn create_rtv =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_RTV,
                     SunD3D12CreateRtvFn);
  create_rtv(context->device, *out_target, NULL, context->rtv);
  // CreateRenderTargetView returns void, so D3D12 exposes no HRESULT here.
  // The CPU descriptor handle is the only observable failure edge.
  if (context->rtv.ptr == 0) {
    sun_d3d12_set_failure(
      context,
      "CreateRenderTargetView stage returned void (no HRESULT) rtv=0x0 "
      "heap_cpu=0x0 resource=%d",
      *out_target != NULL);
    return 0;
  }
  return 1;
}

static int sun_d3d12_create_upload_buffer(SunD3D12Context *context,
                                          SunD3D12Size size,
                                          const void *source,
                                          void **out_resource) {
  SunD3D12HeapProperties heap;
  memset(&heap, 0, sizeof(heap));
  heap.type = SUN_D3D12_HEAP_TYPE_UPLOAD;
  SunD3D12ResourceDesc desc;
  memset(&desc, 0, sizeof(desc));
  desc.dimension = SUN_D3D12_RESOURCE_DIMENSION_BUFFER;
  desc.width = size;
  desc.height = 1;
  desc.depth_or_array_size = 1;
  desc.mip_levels = 1;
  desc.format = SUN_DXGI_FORMAT_UNKNOWN;
  desc.sample_desc.count = 1;
  desc.sample_desc.quality = 0;
  desc.layout = SUN_D3D12_TEXTURE_LAYOUT_ROW_MAJOR;
  desc.flags = SUN_D3D12_RESOURCE_FLAG_NONE;
  SunD3D12CreateResourceFn create_resource =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_RESOURCE,
                     SunD3D12CreateResourceFn);
  SunD3D12Result result = create_resource(
    context->device, &heap, 0, &desc,
    SUN_D3D12_RESOURCE_STATE_GENERIC_READ, NULL,
    &SUN_D3D12_IID_RESOURCE, out_resource);
  if (result != SUN_D3D12_S_OK || *out_resource == NULL) {
    sun_d3d12_set_failure(
      context,
      "CreateCommittedResource upload hr=0x%08x resource=%d size=%llu "
      "initial=GENERIC_READ",
      (unsigned) result, *out_resource != NULL,
      (unsigned long long) size);
    return 0;
  }
  SunD3D12MapFn map_fn =
    SUN_D3D12_METHOD(*out_resource, SUN_D3D12_INDEX_RESOURCE_MAP,
                     SunD3D12MapFn);
  SunD3D12UnmapFn unmap_fn =
    SUN_D3D12_METHOD(*out_resource, SUN_D3D12_INDEX_RESOURCE_UNMAP,
                     SunD3D12UnmapFn);
  void *mapped = NULL;
  SunD3D12Result map_result = map_fn(*out_resource, 0, NULL, &mapped);
  if (map_result != SUN_D3D12_S_OK || mapped == NULL) {
    sun_d3d12_set_failure(
      context,
      "ID3D12Resource::Map upload hr=0x%08x mapped=%d size=%llu "
      "initial=GENERIC_READ",
      (unsigned) map_result, mapped != NULL,
      (unsigned long long) size);
    sun_d3d12_release(*out_resource);
    *out_resource = NULL;
    return 0;
  }
  memcpy(mapped, source, size);
  unmap_fn(*out_resource, 0, NULL);
  return 1;
}

static int sun_d3d12_create_texture_resource(SunD3D12Context *context,
                                             SunD3D12Uint width,
                                             SunD3D12Uint height,
                                             void **out_resource) {
  SunD3D12HeapProperties heap;
  memset(&heap, 0, sizeof(heap));
  heap.type = SUN_D3D12_HEAP_TYPE_DEFAULT;
  SunD3D12ResourceDesc desc;
  memset(&desc, 0, sizeof(desc));
  desc.dimension = SUN_D3D12_RESOURCE_DIMENSION_TEXTURE2D;
  desc.width = width;
  desc.height = height;
  desc.depth_or_array_size = 1;
  desc.mip_levels = 1;
  desc.format = SUN_DXGI_FORMAT_R8G8B8A8_UNORM;
  desc.sample_desc.count = 1;
  desc.sample_desc.quality = 0;
  desc.layout = SUN_D3D12_TEXTURE_LAYOUT_UNKNOWN;
  desc.flags = SUN_D3D12_RESOURCE_FLAG_NONE;
  SunD3D12CreateResourceFn create_resource =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_RESOURCE,
                     SunD3D12CreateResourceFn);
  SunD3D12Result result = create_resource(
    context->device, &heap, 0, &desc, SUN_D3D12_RESOURCE_STATE_COPY_DEST,
    NULL, &SUN_D3D12_IID_RESOURCE, out_resource);
  if (result != SUN_D3D12_S_OK || *out_resource == NULL) {
    sun_d3d12_set_failure(
      context,
      "CreateCommittedResource texture hr=0x%08x resource=%d "
      "width=%u height=%u format=R8G8B8A8_UNORM initial=COPY_DEST",
      (unsigned) result, *out_resource != NULL, (unsigned) width,
      (unsigned) height);
    return 0;
  }
  return 1;
}

static int sun_d3d12_create_texture_srv(SunD3D12Context *context,
                                        void *texture_resource,
                                        int32_t slot) {
  if (texture_resource == NULL || context->srv_heap == NULL ||
      context->srv_cpu.ptr == 0 || context->srv_gpu.ptr == 0 ||
      context->srv_increment == 0 || slot < 0 || slot > 1) {
    sun_d3d12_set_failure(
      context,
      "SRV binding unavailable resource=%d heap=%d cpu=0x%llx "
      "gpu=0x%llx slot=%d",
      texture_resource != NULL, context->srv_heap != NULL,
      (unsigned long long) context->srv_cpu.ptr,
      (unsigned long long) context->srv_gpu.ptr, (int) slot);
    return 0;
  }
  SunD3D12ShaderResourceViewDesc desc;
  memset(&desc, 0, sizeof(desc));
  desc.format = SUN_DXGI_FORMAT_R8G8B8A8_UNORM;
  desc.view_dimension = SUN_D3D12_SRV_DIMENSION_TEXTURE2D;
  desc.shader_4_component_mapping =
    SUN_D3D12_SHADER_4_COMPONENT_MAPPING_DEFAULT;
  desc.u.texture_2d.most_detailed_mip = 0;
  desc.u.texture_2d.mip_levels = 1;
  desc.u.texture_2d.plane_slice = 0;
  desc.u.texture_2d.resource_min_lod_clamp = 0.0f;
  SunD3D12CreateSrvFn create_srv =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_SRV,
                     SunD3D12CreateSrvFn);
  SunD3D12CpuDescriptorHandle destination = context->srv_cpu;
  destination.ptr +=
    (SunD3D12Size) slot * (SunD3D12Size) context->srv_increment;
  create_srv(context->device, texture_resource, &desc, destination);
  return 1;
}

static int sun_d3d12_create_texture_upload_buffer(
  SunD3D12Context *context,
  SunD3D12Size size,
  SunD3D12Size source_row_bytes,
  SunD3D12Uint dest_row_pitch,
  SunD3D12Uint rows,
  const void *source,
  void **out_resource) {
  SunD3D12HeapProperties heap;
  memset(&heap, 0, sizeof(heap));
  heap.type = SUN_D3D12_HEAP_TYPE_UPLOAD;
  SunD3D12ResourceDesc desc;
  memset(&desc, 0, sizeof(desc));
  desc.dimension = SUN_D3D12_RESOURCE_DIMENSION_BUFFER;
  desc.width = size;
  desc.height = 1;
  desc.depth_or_array_size = 1;
  desc.mip_levels = 1;
  desc.format = SUN_DXGI_FORMAT_UNKNOWN;
  desc.sample_desc.count = 1;
  desc.sample_desc.quality = 0;
  desc.layout = SUN_D3D12_TEXTURE_LAYOUT_ROW_MAJOR;
  desc.flags = SUN_D3D12_RESOURCE_FLAG_NONE;
  SunD3D12CreateResourceFn create_resource =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_RESOURCE,
                     SunD3D12CreateResourceFn);
  SunD3D12Result result = create_resource(
    context->device, &heap, 0, &desc,
    SUN_D3D12_RESOURCE_STATE_GENERIC_READ, NULL,
    &SUN_D3D12_IID_RESOURCE, out_resource);
  if (result != SUN_D3D12_S_OK || *out_resource == NULL) {
    sun_d3d12_set_failure(
      context,
      "CreateCommittedResource texture upload hr=0x%08x resource=%d "
      "size=%llu row_pitch=%u rows=%u initial=GENERIC_READ",
      (unsigned) result, *out_resource != NULL,
      (unsigned long long) size, (unsigned) dest_row_pitch,
      (unsigned) rows);
    return 0;
  }
  SunD3D12MapFn map_fn =
    SUN_D3D12_METHOD(*out_resource, SUN_D3D12_INDEX_RESOURCE_MAP,
                     SunD3D12MapFn);
  SunD3D12UnmapFn unmap_fn =
    SUN_D3D12_METHOD(*out_resource, SUN_D3D12_INDEX_RESOURCE_UNMAP,
                     SunD3D12UnmapFn);
  void *mapped = NULL;
  SunD3D12Result map_result = map_fn(*out_resource, 0, NULL, &mapped);
  if (map_result != SUN_D3D12_S_OK || mapped == NULL) {
    sun_d3d12_set_failure(
      context,
      "ID3D12Resource::Map texture upload hr=0x%08x mapped=%d "
      "size=%llu row_pitch=%u rows=%u initial=GENERIC_READ",
      (unsigned) map_result, mapped != NULL,
      (unsigned long long) size, (unsigned) dest_row_pitch,
      (unsigned) rows);
    sun_d3d12_release(*out_resource);
    *out_resource = NULL;
    return 0;
  }
  memset(mapped, 0, size);
  const uint8_t *source_bytes = (const uint8_t *) source;
  uint8_t *mapped_bytes = (uint8_t *) mapped;
  for (SunD3D12Uint row = 0; row < rows; row++) {
    memcpy(mapped_bytes + (size_t) row * (size_t) dest_row_pitch,
           source_bytes + (size_t) row * (size_t) source_row_bytes,
           (size_t) source_row_bytes);
  }
  unmap_fn(*out_resource, 0, NULL);
  return 1;
}

static int sun_d3d12_create_readback_buffer(SunD3D12Context *context,
                                            SunD3D12Size size,
                                            void **out_resource) {
  SunD3D12HeapProperties heap;
  memset(&heap, 0, sizeof(heap));
  heap.type = SUN_D3D12_HEAP_TYPE_READBACK;
  SunD3D12ResourceDesc desc;
  memset(&desc, 0, sizeof(desc));
  desc.dimension = SUN_D3D12_RESOURCE_DIMENSION_BUFFER;
  desc.width = size;
  desc.height = 1;
  desc.depth_or_array_size = 1;
  desc.mip_levels = 1;
  desc.format = SUN_DXGI_FORMAT_UNKNOWN;
  desc.sample_desc.count = 1;
  desc.sample_desc.quality = 0;
  desc.layout = SUN_D3D12_TEXTURE_LAYOUT_ROW_MAJOR;
  desc.flags = SUN_D3D12_RESOURCE_FLAG_NONE;
  SunD3D12CreateResourceFn create_resource =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_RESOURCE,
                     SunD3D12CreateResourceFn);
  SunD3D12Result result = create_resource(
    context->device, &heap, 0, &desc, SUN_D3D12_RESOURCE_STATE_COPY_DEST,
    NULL, &SUN_D3D12_IID_RESOURCE, out_resource);
  if (result != SUN_D3D12_S_OK || *out_resource == NULL) {
    sun_d3d12_set_failure(
      context,
      "CreateCommittedResource readback hr=0x%08x resource=%d size=%llu "
      "initial=COPY_DEST",
      (unsigned) result, *out_resource != NULL,
      (unsigned long long) size);
  }
  return result == SUN_D3D12_S_OK && *out_resource != NULL;
}

static int sun_d3d12_validate_two_image_payload(
  const uint8_t *vertices, int32_t vertex_bytes, const uint8_t *items,
  int32_t item_bytes, const uint8_t *shapes, int32_t shape_bytes,
  const uint8_t *layers, int32_t layer_bytes, const uint8_t *texture0,
  int32_t texture0_bytes, int32_t texture0_width, int32_t texture0_height,
  const uint8_t *texture1, int32_t texture1_bytes, int32_t texture1_width,
  int32_t texture1_height) {
  if (layer_bytes != 0) {
    return 0;
  }
  if (vertices == NULL || items == NULL || shapes == NULL ||
      vertex_bytes <= 0 || item_bytes <= 0 || shape_bytes <= 0 ||
      vertex_bytes % SUN_D3D12_VERTEX_BYTES != 0 ||
      item_bytes % SUN_D3D12_ITEM_BYTES != 0 ||
      shape_bytes % SUN_D3D12_SHAPE_BYTES != 0) {
    return 0;
  }
  int32_t vertex_count = vertex_bytes / SUN_D3D12_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_D3D12_ITEM_BYTES;
  if (item_count < 2 ||
      (uint64_t) shape_bytes !=
        (uint64_t) item_count * (uint64_t) SUN_D3D12_SHAPE_BYTES) {
    return 0;
  }
  if (texture0 == NULL || texture1 == NULL || texture0_width <= 0 ||
      texture0_height <= 0 || texture1_width <= 0 ||
      texture1_height <= 0 || texture0_bytes <= 0 || texture1_bytes <= 0) {
    return 0;
  }
  uint64_t expected0 = (uint64_t) texture0_width *
                       (uint64_t) texture0_height * 4u;
  uint64_t expected1 = (uint64_t) texture1_width *
                       (uint64_t) texture1_height * 4u;
  if ((uint64_t) texture0_bytes != expected0 ||
      (uint64_t) texture1_bytes != expected1) {
    return 0;
  }
  int32_t image_count = 0;
  uint32_t slot_seen = 0;
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_D3D12_ITEM_BYTES;
    int32_t pipeline = sun_d3d12_read_i32(item, 24);
    int32_t texture_key = sun_d3d12_read_i32(item, 28);
    int32_t owner = sun_d3d12_read_i32(item, 32);
    int32_t first = sun_d3d12_read_i32(item, 0);
    int32_t count = sun_d3d12_read_i32(item, 4);
    if (owner != -1 || first < 0 || count <= 0 ||
        (uint64_t) first + (uint64_t) count > (uint64_t) vertex_count) {
      return 0;
    }
    if (pipeline == 0) {
      if (texture_key != 0) {
        return 0;
      }
      continue;
    }
    if (pipeline != 2) {
      return 0;
    }
    if (image_count >= 2 || texture_key < 0 || texture_key > 1) {
      return 0;
    }
    if ((image_count == 0 && texture_key != 0) ||
        (image_count == 1 && texture_key != 1)) {
      return 0;
    }
    uint32_t slot_bit = 1u << (uint32_t) texture_key;
    if ((slot_seen & slot_bit) != 0) {
      return 0;
    }
    slot_seen |= slot_bit;
    image_count++;
  }
  if (image_count != 2 || slot_seen != 3u) {
    return 0;
  }
  return 1;
}

static int sun_d3d12_draw_proof(SunD3D12Context *context,
                                int32_t width,
                                int32_t height,
                                float red,
                                float green,
                                float blue,
                                float alpha,
                                const uint8_t *vertices,
                                int32_t vertex_bytes,
                                const uint8_t *items,
                                int32_t item_bytes,
                                const uint8_t *shapes,
                                int32_t shape_bytes,
                                const uint8_t *layers,
                                int32_t layer_bytes,
                                const uint8_t *texture,
                                int32_t texture_bytes,
                                int32_t texture_width,
                                int32_t texture_height,
                                uint8_t *output,
                                int32_t output_bytes) {
  (void) layers;
  (void) layer_bytes;
  if (context == NULL || width <= 0 || height <= 0 || output == NULL ||
      output_bytes <= 0) {
    return 0;
  }
  if ((uint64_t) width * (uint64_t) height * 4u >
      (uint64_t) output_bytes) {
    return 0;
  }
  if (vertex_bytes < 0 || item_bytes < 0 || shape_bytes < 0 ||
      vertex_bytes % SUN_D3D12_VERTEX_BYTES != 0 ||
      item_bytes % SUN_D3D12_ITEM_BYTES != 0 ||
      shape_bytes % SUN_D3D12_SHAPE_BYTES != 0 ||
      (vertices == NULL && vertex_bytes != 0) ||
      (items == NULL && item_bytes != 0) ||
      (shapes == NULL && shape_bytes != 0) ||
      (texture == NULL && texture_bytes != 0)) {
    return 0;
  }
  int32_t vertex_count = vertex_bytes / SUN_D3D12_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_D3D12_ITEM_BYTES;
  if ((uint64_t) shape_bytes <
      (uint64_t) item_count * (uint64_t) SUN_D3D12_SHAPE_BYTES) {
    return 0;
  }
  int needs_texture = 0;
  int has_text_item = 0;
  int has_image_item = 0;
  int has_composite_item = 0;
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_D3D12_ITEM_BYTES;
    int32_t pipeline = sun_d3d12_read_i32(item, 24);
    int32_t owner = sun_d3d12_read_i32(item, 32);
    int32_t first = sun_d3d12_read_i32(item, 0);
    int32_t count = sun_d3d12_read_i32(item, 4);
    // Visual items use pipeline 0; the single-atlas glyph path uses pipeline
    // 1 and proof-only texture items use pipelines 2 (image) and 3
    // (composite). A text item must be the only texture item in the pass:
    // this draw uploads exactly one texture, so mixing a glyph atlas with an
    // image texture would sample the wrong buffer. Any other pipeline or
    // owner scope is outside this offscreen pass and must be rejected.
    if ((pipeline != 0 && pipeline != 1 && pipeline != 2 && pipeline != 3) ||
        (owner != -1 && owner != 0) ||
        first < 0 || count <= 0 || first + count > vertex_count) {
      return 0;
    }
    if (pipeline == 1) {
      has_text_item = 1;
    } else if (pipeline == 2) {
      has_image_item = 1;
    } else if (pipeline == 3) {
      has_composite_item = 1;
    }
    if (pipeline != 0) {
      needs_texture = 1;
    }
  }
  if (has_text_item && (has_image_item || has_composite_item)) {
    return 0;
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

  SunD3D12Uint target_width = (SunD3D12Uint) width;
  SunD3D12Uint target_height = (SunD3D12Uint) height;
  SunD3D12Uint row_pitch = ((SunD3D12Uint) width * 4u + 255u) & ~255u;
  SunD3D12Uint64 readback_size =
    (SunD3D12Uint64) row_pitch * (SunD3D12Uint64) target_height;
  void *target = NULL;
  void *vertex_buffer = NULL;
  void *readback = NULL;
  void *texture_resource = NULL;
  void *texture_upload = NULL;
  SunD3D12Uint texture_row_pitch = 0;
  if (!sun_d3d12_create_texture_target(context, target_width, target_height,
                                       &target)) {
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }
  if (vertex_bytes > 0 &&
      !sun_d3d12_create_upload_buffer(context, (SunD3D12Size) vertex_bytes,
                                      vertices, &vertex_buffer)) {
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }
  if (!sun_d3d12_create_readback_buffer(context, (SunD3D12Size) readback_size,
                                        &readback)) {
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }
  if (needs_texture) {
    texture_row_pitch =
      ((SunD3D12Uint) texture_width * 4u + 255u) & ~255u;
    SunD3D12Uint64 texture_upload_size =
      (SunD3D12Uint64) texture_row_pitch * (SunD3D12Uint64) texture_height;
    if (!sun_d3d12_create_texture_upload_buffer(
          context, (SunD3D12Size) texture_upload_size,
          (SunD3D12Size) texture_width * 4u, texture_row_pitch,
          (SunD3D12Uint) texture_height, texture, &texture_upload) ||
        !sun_d3d12_create_texture_resource(
          context, (SunD3D12Uint) texture_width,
          (SunD3D12Uint) texture_height, &texture_resource)) {
      sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                               texture_resource, texture_upload);
      return 0;
    }
    if (!sun_d3d12_create_texture_srv(context, texture_resource, 0)) {
      sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                               texture_resource, texture_upload);
      return 0;
    }
  }
  SunD3D12AllocatorResetFn reset_allocator =
    SUN_D3D12_METHOD(context->allocator, SUN_D3D12_INDEX_ALLOCATOR_RESET,
                     SunD3D12AllocatorResetFn);
  SunD3D12CommandListResetFn reset_list =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COMMAND_LIST_RESET,
                     SunD3D12CommandListResetFn);
  SunD3D12Result allocator_result = reset_allocator(context->allocator);
  if (allocator_result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context, "ID3D12CommandAllocator::Reset hr=0x%08x target=%ux%u",
      (unsigned) allocator_result, (unsigned) target_width,
      (unsigned) target_height);
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }
  SunD3D12Result list_result =
    reset_list(context->command_list, context->allocator, context->pipeline);
  if (list_result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12GraphicsCommandList::Reset hr=0x%08x pipeline=%d "
      "target=%ux%u",
      (unsigned) list_result, context->pipeline != NULL,
      (unsigned) target_width, (unsigned) target_height);
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }

  SunD3D12BarrierFn barrier =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_RESOURCE_BARRIER,
                     SunD3D12BarrierFn);
  SunD3D12CopyFn copy_texture =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COPY_TEXTURE_REGION,
                     SunD3D12CopyFn);
  if (texture_resource != NULL) {
    SunD3D12TextureCopyLocation texture_destination;
    memset(&texture_destination, 0, sizeof(texture_destination));
    texture_destination.resource = texture_resource;
    texture_destination.type =
      SUN_D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX;
    texture_destination.u.subresource_index = 0;
    SunD3D12TextureCopyLocation texture_source;
    memset(&texture_source, 0, sizeof(texture_source));
    texture_source.resource = texture_upload;
    texture_source.type = SUN_D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT;
    texture_source.u.placed_footprint.offset = 0;
    texture_source.u.placed_footprint.footprint.format =
      SUN_DXGI_FORMAT_R8G8B8A8_UNORM;
    texture_source.u.placed_footprint.footprint.width =
      (SunD3D12Uint) texture_width;
    texture_source.u.placed_footprint.footprint.height =
      (SunD3D12Uint) texture_height;
    texture_source.u.placed_footprint.footprint.depth = 1;
    texture_source.u.placed_footprint.footprint.row_pitch =
      texture_row_pitch;
    copy_texture(context->command_list, &texture_destination, 0, 0, 0,
                 &texture_source, NULL);
    SunD3D12ResourceBarrier texture_transition;
    memset(&texture_transition, 0, sizeof(texture_transition));
    texture_transition.type = SUN_D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
    texture_transition.flags = SUN_D3D12_RESOURCE_BARRIER_FLAG_NONE;
    texture_transition.u.transition.resource = texture_resource;
    texture_transition.u.transition.subresource =
      SUN_D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
    texture_transition.u.transition.state_before =
      SUN_D3D12_RESOURCE_STATE_COPY_DEST;
    texture_transition.u.transition.state_after =
      SUN_D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE;
    barrier(context->command_list, 1, &texture_transition);
  }

  SunD3D12SetTargetsFn set_targets =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_SET_RENDER_TARGETS,
                     SunD3D12SetTargetsFn);
  set_targets(context->command_list, 1, &context->rtv, 0, NULL);
  SunD3D12ClearRtvFn clear_rtv =
    SUN_D3D12_METHOD(context->command_list, SUN_D3D12_INDEX_CLEAR_RTV,
                     SunD3D12ClearRtvFn);
  const float clear_color[4] = { red, green, blue, alpha };
  clear_rtv(context->command_list, context->rtv, clear_color, 0, NULL);

  int32_t last_scissor_left = 0;
  int32_t last_scissor_top = 0;
  int32_t last_scissor_right = width;
  int32_t last_scissor_bottom = height;
  if (item_count > 0 && vertex_bytes > 0) {
    SunD3D12SetPipelineFn set_pipeline =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_PIPELINE,
                       SunD3D12SetPipelineFn);
    SunD3D12SetRootSigFn set_root_signature =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_ROOT_SIGNATURE,
                       SunD3D12SetRootSigFn);
    SunD3D12TopologyFn set_topology =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_PRIMITIVE_TOPOLOGY,
                       SunD3D12TopologyFn);
    SunD3D12ViewportFn set_viewport =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_VIEWPORTS,
                       SunD3D12ViewportFn);
    SunD3D12ScissorFn set_scissor =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_SCISSORS,
                       SunD3D12ScissorFn);
    SunD3D12SetVertexBuffersFn set_vertex_buffers =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_VERTEX_BUFFERS,
                       SunD3D12SetVertexBuffersFn);
    SunD3D12SetConstantsFn set_constants =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_ROOT_CONSTANTS,
                       SunD3D12SetConstantsFn);
    SunD3D12SetDescriptorHeapsFn set_descriptor_heaps =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_DESCRIPTOR_HEAPS,
                       SunD3D12SetDescriptorHeapsFn);
    SunD3D12SetRootTableFn set_root_table =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_ROOT_TABLE,
                       SunD3D12SetRootTableFn);
    SunD3D12DrawFn draw =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_DRAW_INSTANCED,
                       SunD3D12DrawFn);
    SunD3D12GpuVaFn get_gpu_va =
      SUN_D3D12_METHOD(vertex_buffer, SUN_D3D12_INDEX_RESOURCE_GET_GPU_VA,
                       SunD3D12GpuVaFn);

    set_root_signature(context->command_list, context->root_signature);
    if (texture_resource != NULL) {
      void *descriptor_heaps[1] = { context->srv_heap };
      set_descriptor_heaps(context->command_list, 1, descriptor_heaps);
      set_root_table(context->command_list, 1, context->srv_gpu);
    }
    set_topology(context->command_list,
                 SUN_D3D12_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
    SunD3D12Viewport viewport;
    memset(&viewport, 0, sizeof(viewport));
    viewport.width = (float) target_width;
    viewport.height = (float) target_height;
    viewport.min_depth = 0.0f;
    viewport.max_depth = 1.0f;
    set_viewport(context->command_list, 1, &viewport);
    SunD3D12VertexBufferView vertex_view;
    memset(&vertex_view, 0, sizeof(vertex_view));
    vertex_view.buffer_location = get_gpu_va(vertex_buffer);
    vertex_view.size_in_bytes = (SunD3D12Uint) vertex_bytes;
    vertex_view.stride_in_bytes = SUN_D3D12_VERTEX_BYTES;
    set_vertex_buffers(context->command_list, 0, 1, &vertex_view);

    void *active_pipeline = NULL;
    for (int32_t index = 0; index < item_count; index++) {
      const uint8_t *item = items + index * SUN_D3D12_ITEM_BYTES;
      int32_t pipeline = sun_d3d12_read_i32(item, 24);
      int32_t x = sun_d3d12_read_i32(item, 8);
      int32_t y = sun_d3d12_read_i32(item, 12);
      int32_t item_width = sun_d3d12_read_i32(item, 16);
      int32_t item_height = sun_d3d12_read_i32(item, 20);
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
      if (item_width <= 0 || item_height <= 0) {
        continue;
      }
      SunD3D12Rect scissor;
      scissor.left = x;
      scissor.top = y;
      scissor.right = x + item_width;
      scissor.bottom = y + item_height;
      last_scissor_left = scissor.left;
      last_scissor_top = scissor.top;
      last_scissor_right = scissor.right;
      last_scissor_bottom = scissor.bottom;
      void *item_pipeline = context->pipeline;
      if (pipeline == 1) {
        item_pipeline = context->text_pipeline;
      } else if (pipeline == 2) {
        item_pipeline = context->image_pipeline;
      } else if (pipeline == 3) {
        item_pipeline = context->composite_pipeline;
      }
      if (active_pipeline != item_pipeline) {
        set_pipeline(context->command_list, item_pipeline);
        active_pipeline = item_pipeline;
      }
      set_scissor(context->command_list, 1, &scissor);
      float constants[SUN_D3D12_PUSH_FLOATS];
      memset(constants, 0, sizeof(constants));
      // The shared wire positions are y-up NDC. D3D12's viewport maps +y to
      // the top of the target, so the proof pass keeps the Metal orientation.
      constants[0] = 1.0f;
      constants[1] = 1.0f;
      constants[2] = 0.0f;
      constants[3] = 0.0f;
      const uint8_t *shape = shapes + index * SUN_D3D12_SHAPE_BYTES;
      for (int i = 0; i < 16; i++) {
        constants[4 + i] = sun_d3d12_read_f32(shape, (size_t) i * 4u);
      }
      set_constants(context->command_list, 0, SUN_D3D12_PUSH_FLOATS,
                    constants, 0);
      draw(context->command_list, (SunD3D12Uint) sun_d3d12_read_i32(item, 4),
           1, (SunD3D12Uint) sun_d3d12_read_i32(item, 0), 0);
    }
  }

  SunD3D12ResourceBarrier transition;
  memset(&transition, 0, sizeof(transition));
  transition.type = SUN_D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
  transition.flags = SUN_D3D12_RESOURCE_BARRIER_FLAG_NONE;
  transition.u.transition.resource = target;
  transition.u.transition.subresource =
    SUN_D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
  transition.u.transition.state_before = SUN_D3D12_RESOURCE_STATE_RENDER_TARGET;
  transition.u.transition.state_after = SUN_D3D12_RESOURCE_STATE_COPY_SOURCE;
  barrier(context->command_list, 1, &transition);

  SunD3D12TextureCopyLocation source;
  memset(&source, 0, sizeof(source));
  source.resource = target;
  source.type = SUN_D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX;
  source.u.subresource_index = 0;
  SunD3D12TextureCopyLocation destination;
  memset(&destination, 0, sizeof(destination));
  destination.resource = readback;
  destination.type = SUN_D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT;
  destination.u.placed_footprint.offset = 0;
  destination.u.placed_footprint.footprint.format =
    SUN_DXGI_FORMAT_R8G8B8A8_UNORM;
  destination.u.placed_footprint.footprint.width = target_width;
  destination.u.placed_footprint.footprint.height = target_height;
  destination.u.placed_footprint.footprint.depth = 1;
  destination.u.placed_footprint.footprint.row_pitch = row_pitch;
  copy_texture(context->command_list, &destination, 0, 0, 0, &source, NULL);

  SunD3D12CommandListCloseFn close_list =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COMMAND_LIST_CLOSE,
                     SunD3D12CommandListCloseFn);
  SunD3D12Result close_result = close_list(context->command_list);
  if (close_result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12GraphicsCommandList::Close hr=0x%08x target_state="
      "RENDER_TARGET->COPY_SOURCE rows=%ux%u",
      (unsigned) close_result, (unsigned) target_width,
      (unsigned) target_height);
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }
  SunD3D12ExecuteFn execute =
    SUN_D3D12_METHOD(context->queue, SUN_D3D12_INDEX_EXECUTE_COMMAND_LISTS,
                     SunD3D12ExecuteFn);
  void *lists[1] = { context->command_list };
  execute(context->queue, 1, lists);
  context->fence_value = context->fence_value + 1;
  SunD3D12SignalFn signal =
    SUN_D3D12_METHOD(context->queue, SUN_D3D12_INDEX_QUEUE_SIGNAL,
                     SunD3D12SignalFn);
  SunD3D12Result signal_result =
    signal(context->queue, context->fence, context->fence_value);
  if (signal_result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12CommandQueue::Signal hr=0x%08x fence_value=%llu",
      (unsigned) signal_result,
      (unsigned long long) context->fence_value);
    sun_d3d12_append_device_removed_reason(context);
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }
  SunD3D12Uint64 completed = 0;
  if (!sun_d3d12_wait_for_fence(context, context->fence_value, &completed)) {
    sun_d3d12_set_failure(
      context,
      "Fence wait timeout after 60000 polls target=%llu completed=%llu "
      "row_pitch=%u output_row=%zu output_size=%u viewport=%ux%u "
      "scissor=last(%d,%d,%d,%d) rtv=0x%llx",
      (unsigned long long) context->fence_value,
      (unsigned long long) completed, (unsigned) row_pitch,
      (size_t) width * 4u, (unsigned) (target_width * target_height * 4u),
      (unsigned) target_width, (unsigned) target_height,
      last_scissor_left, last_scissor_top, last_scissor_right,
      last_scissor_bottom,
      (unsigned long long) context->rtv.ptr);
    sun_d3d12_append_device_removed_reason(context);
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }
  SunD3D12Result removed = sun_d3d12_device_removed_reason(context);
  if (removed != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "GetDeviceRemovedReason after submission hr=0x%08x stage=fence-wait "
      "target=%llu completed=%llu row_pitch=%u rtv=0x%llx",
      (unsigned) removed, (unsigned long long) context->fence_value,
      (unsigned long long) completed, (unsigned) row_pitch,
      (unsigned long long) context->rtv.ptr);
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }

  SunD3D12MapFn map_fn =
    SUN_D3D12_METHOD(readback, SUN_D3D12_INDEX_RESOURCE_MAP, SunD3D12MapFn);
  SunD3D12UnmapFn unmap_fn =
    SUN_D3D12_METHOD(readback, SUN_D3D12_INDEX_RESOURCE_UNMAP,
                     SunD3D12UnmapFn);
  void *mapped = NULL;
  SunD3D12Result map_result = map_fn(readback, 0, NULL, &mapped);
  if (map_result != SUN_D3D12_S_OK || mapped == NULL) {
    sun_d3d12_set_failure(
      context,
      "ID3D12Resource::Map readback hr=0x%08x mapped=%d size=%llu "
      "row_pitch=%u output_row=%zu viewport=%ux%u "
      "scissor=last(%d,%d,%d,%d) rtv=0x%llx",
      (unsigned) map_result, mapped != NULL,
      (unsigned long long) readback_size, (unsigned) row_pitch,
      (size_t) width * 4u, (unsigned) target_width,
      (unsigned) target_height, last_scissor_left, last_scissor_top,
      last_scissor_right, last_scissor_bottom,
      (unsigned long long) context->rtv.ptr);
    sun_d3d12_append_device_removed_reason(context);
    sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                             texture_resource, texture_upload);
    return 0;
  }
  size_t output_row_bytes = (size_t) width * 4u;
  for (SunD3D12Uint y = 0; y < target_height; y++) {
    memcpy(output + (size_t) y * output_row_bytes,
           (const uint8_t *) mapped + (size_t) y * row_pitch,
           output_row_bytes);
  }
  unmap_fn(readback, 0, NULL);
  sun_d3d12_destroy_target(context, target, vertex_buffer, readback,
                           texture_resource, texture_upload);
  return 1;
}

static int sun_d3d12_draw_proof_two(
  SunD3D12Context *context, int32_t width, int32_t height, float red,
  float green, float blue, float alpha, const uint8_t *vertices,
  int32_t vertex_bytes, const uint8_t *items, int32_t item_bytes,
  const uint8_t *shapes, int32_t shape_bytes, const uint8_t *layers,
  int32_t layer_bytes, const uint8_t *texture0, int32_t texture0_bytes,
  int32_t texture0_width, int32_t texture0_height, const uint8_t *texture1,
  int32_t texture1_bytes, int32_t texture1_width, int32_t texture1_height,
  uint8_t *output, int32_t output_bytes) {
  (void) layers;
  if (context == NULL || width <= 0 || height <= 0 || output == NULL ||
      output_bytes <= 0) {
    return 0;
  }
  uint64_t required_output = (uint64_t) width * (uint64_t) height * 4u;
  if (required_output > (uint64_t) output_bytes) {
    return 0;
  }
  if (!sun_d3d12_validate_two_image_payload(
        vertices, vertex_bytes, items, item_bytes, shapes, shape_bytes,
        layers, layer_bytes, texture0, texture0_bytes, texture0_width,
        texture0_height, texture1, texture1_bytes, texture1_width,
        texture1_height)) {
    return 0;
  }
  int32_t item_count = item_bytes / SUN_D3D12_ITEM_BYTES;
  SunD3D12Uint target_width = (SunD3D12Uint) width;
  SunD3D12Uint target_height = (SunD3D12Uint) height;
  SunD3D12Uint row_pitch =
    ((SunD3D12Uint) width * 4u + 255u) & ~255u;
  SunD3D12Uint64 readback_size =
    (SunD3D12Uint64) row_pitch * (SunD3D12Uint64) target_height;
  void *target = NULL;
  void *vertex_buffer = NULL;
  void *readback = NULL;
  void *texture_resources[2] = { NULL, NULL };
  void *texture_uploads[2] = { NULL, NULL };
  const uint8_t *texture_sources[2] = { texture0, texture1 };
  int32_t texture_widths[2] = { texture0_width, texture1_width };
  int32_t texture_heights[2] = { texture0_height, texture1_height };
  SunD3D12Uint texture_row_pitches[2] = { 0, 0 };
  if (!sun_d3d12_create_texture_target(context, target_width, target_height,
                                       &target)) {
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }
  if (vertex_bytes > 0 &&
      !sun_d3d12_create_upload_buffer(context, (SunD3D12Size) vertex_bytes,
                                      vertices, &vertex_buffer)) {
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }
  if (!sun_d3d12_create_readback_buffer(context, (SunD3D12Size) readback_size,
                                        &readback)) {
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }
  for (int32_t slot = 0; slot < 2; slot++) {
    int32_t texture_width = texture_widths[slot];
    int32_t texture_height = texture_heights[slot];
    SunD3D12Uint texture_row_pitch =
      ((SunD3D12Uint) texture_width * 4u + 255u) & ~255u;
    texture_row_pitches[slot] = texture_row_pitch;
    SunD3D12Uint64 texture_upload_size =
      (SunD3D12Uint64) texture_row_pitch * (SunD3D12Uint64) texture_height;
    if (!sun_d3d12_create_texture_upload_buffer(
          context, (SunD3D12Size) texture_upload_size,
          (SunD3D12Size) texture_width * 4u, texture_row_pitch,
          (SunD3D12Uint) texture_height, texture_sources[slot],
          &texture_uploads[slot]) ||
        !sun_d3d12_create_texture_resource(
          context, (SunD3D12Uint) texture_width,
          (SunD3D12Uint) texture_height, &texture_resources[slot]) ||
        !sun_d3d12_create_texture_srv(context, texture_resources[slot], slot)) {
      sun_d3d12_destroy_target_two(
        context, target, vertex_buffer, readback, texture_resources[0],
        texture_uploads[0], texture_resources[1], texture_uploads[1]);
      return 0;
    }
  }
  SunD3D12AllocatorResetFn reset_allocator =
    SUN_D3D12_METHOD(context->allocator, SUN_D3D12_INDEX_ALLOCATOR_RESET,
                     SunD3D12AllocatorResetFn);
  SunD3D12CommandListResetFn reset_list =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COMMAND_LIST_RESET,
                     SunD3D12CommandListResetFn);
  SunD3D12Result allocator_result = reset_allocator(context->allocator);
  if (allocator_result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context, "ID3D12CommandAllocator::Reset hr=0x%08x target=%ux%u",
      (unsigned) allocator_result, (unsigned) target_width,
      (unsigned) target_height);
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }
  SunD3D12Result list_result =
    reset_list(context->command_list, context->allocator, context->pipeline);
  if (list_result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12GraphicsCommandList::Reset hr=0x%08x pipeline=%d "
      "target=%ux%u",
      (unsigned) list_result, context->pipeline != NULL,
      (unsigned) target_width, (unsigned) target_height);
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }

  SunD3D12BarrierFn barrier =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_RESOURCE_BARRIER,
                     SunD3D12BarrierFn);
  SunD3D12CopyFn copy_texture =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COPY_TEXTURE_REGION,
                     SunD3D12CopyFn);
  for (int32_t slot = 0; slot < 2; slot++) {
    SunD3D12TextureCopyLocation texture_destination;
    memset(&texture_destination, 0, sizeof(texture_destination));
    texture_destination.resource = texture_resources[slot];
    texture_destination.type =
      SUN_D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX;
    texture_destination.u.subresource_index = 0;
    SunD3D12TextureCopyLocation texture_source;
    memset(&texture_source, 0, sizeof(texture_source));
    texture_source.resource = texture_uploads[slot];
    texture_source.type = SUN_D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT;
    texture_source.u.placed_footprint.offset = 0;
    texture_source.u.placed_footprint.footprint.format =
      SUN_DXGI_FORMAT_R8G8B8A8_UNORM;
    texture_source.u.placed_footprint.footprint.width =
      (SunD3D12Uint) texture_widths[slot];
    texture_source.u.placed_footprint.footprint.height =
      (SunD3D12Uint) texture_heights[slot];
    texture_source.u.placed_footprint.footprint.depth = 1;
    texture_source.u.placed_footprint.footprint.row_pitch =
      texture_row_pitches[slot];
    copy_texture(context->command_list, &texture_destination, 0, 0, 0,
                 &texture_source, NULL);
    SunD3D12ResourceBarrier texture_transition;
    memset(&texture_transition, 0, sizeof(texture_transition));
    texture_transition.type = SUN_D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
    texture_transition.flags = SUN_D3D12_RESOURCE_BARRIER_FLAG_NONE;
    texture_transition.u.transition.resource = texture_resources[slot];
    texture_transition.u.transition.subresource =
      SUN_D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
    texture_transition.u.transition.state_before =
      SUN_D3D12_RESOURCE_STATE_COPY_DEST;
    texture_transition.u.transition.state_after =
      SUN_D3D12_RESOURCE_STATE_PIXEL_SHADER_RESOURCE;
    barrier(context->command_list, 1, &texture_transition);
  }

  SunD3D12SetTargetsFn set_targets =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_SET_RENDER_TARGETS,
                     SunD3D12SetTargetsFn);
  set_targets(context->command_list, 1, &context->rtv, 0, NULL);
  SunD3D12ClearRtvFn clear_rtv =
    SUN_D3D12_METHOD(context->command_list, SUN_D3D12_INDEX_CLEAR_RTV,
                     SunD3D12ClearRtvFn);
  const float clear_color[4] = { red, green, blue, alpha };
  clear_rtv(context->command_list, context->rtv, clear_color, 0, NULL);

  int32_t last_scissor_left = 0;
  int32_t last_scissor_top = 0;
  int32_t last_scissor_right = width;
  int32_t last_scissor_bottom = height;
  if (item_count > 0 && vertex_bytes > 0) {
    SunD3D12SetPipelineFn set_pipeline =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_PIPELINE,
                       SunD3D12SetPipelineFn);
    SunD3D12SetRootSigFn set_root_signature =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_ROOT_SIGNATURE,
                       SunD3D12SetRootSigFn);
    SunD3D12TopologyFn set_topology =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_PRIMITIVE_TOPOLOGY,
                       SunD3D12TopologyFn);
    SunD3D12ViewportFn set_viewport =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_VIEWPORTS,
                       SunD3D12ViewportFn);
    SunD3D12ScissorFn set_scissor =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_SCISSORS,
                       SunD3D12ScissorFn);
    SunD3D12SetVertexBuffersFn set_vertex_buffers =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_VERTEX_BUFFERS,
                       SunD3D12SetVertexBuffersFn);
    SunD3D12SetConstantsFn set_constants =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_ROOT_CONSTANTS,
                       SunD3D12SetConstantsFn);
    SunD3D12SetDescriptorHeapsFn set_descriptor_heaps =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_DESCRIPTOR_HEAPS,
                       SunD3D12SetDescriptorHeapsFn);
    SunD3D12SetRootTableFn set_root_table =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_ROOT_TABLE,
                       SunD3D12SetRootTableFn);
    SunD3D12DrawFn draw =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_DRAW_INSTANCED,
                       SunD3D12DrawFn);
    SunD3D12GpuVaFn get_gpu_va =
      SUN_D3D12_METHOD(vertex_buffer, SUN_D3D12_INDEX_RESOURCE_GET_GPU_VA,
                       SunD3D12GpuVaFn);

    set_root_signature(context->command_list, context->root_signature);
    void *descriptor_heaps[1] = { context->srv_heap };
    set_descriptor_heaps(context->command_list, 1, descriptor_heaps);
    set_root_table(context->command_list, 1, context->srv_gpu);
    set_topology(context->command_list,
                 SUN_D3D12_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
    SunD3D12Viewport viewport;
    memset(&viewport, 0, sizeof(viewport));
    viewport.width = (float) target_width;
    viewport.height = (float) target_height;
    viewport.min_depth = 0.0f;
    viewport.max_depth = 1.0f;
    set_viewport(context->command_list, 1, &viewport);
    SunD3D12VertexBufferView vertex_view;
    memset(&vertex_view, 0, sizeof(vertex_view));
    vertex_view.buffer_location = get_gpu_va(vertex_buffer);
    vertex_view.size_in_bytes = (SunD3D12Uint) vertex_bytes;
    vertex_view.stride_in_bytes = SUN_D3D12_VERTEX_BYTES;
    set_vertex_buffers(context->command_list, 0, 1, &vertex_view);

    void *active_pipeline = NULL;
    for (int32_t index = 0; index < item_count; index++) {
      const uint8_t *item = items + index * SUN_D3D12_ITEM_BYTES;
      int32_t pipeline = sun_d3d12_read_i32(item, 24);
      int32_t x = sun_d3d12_read_i32(item, 8);
      int32_t y = sun_d3d12_read_i32(item, 12);
      int32_t item_width = sun_d3d12_read_i32(item, 16);
      int32_t item_height = sun_d3d12_read_i32(item, 20);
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
      if (item_width <= 0 || item_height <= 0) {
        continue;
      }
      SunD3D12Rect scissor;
      scissor.left = x;
      scissor.top = y;
      scissor.right = x + item_width;
      scissor.bottom = y + item_height;
      last_scissor_left = scissor.left;
      last_scissor_top = scissor.top;
      last_scissor_right = scissor.right;
      last_scissor_bottom = scissor.bottom;
      void *item_pipeline = context->pipeline;
      if (pipeline == 2) {
        int32_t texture_key = sun_d3d12_read_i32(item, 28);
        SunD3D12GpuDescriptorHandle texture_handle = context->srv_gpu;
        texture_handle.ptr +=
          (SunD3D12Uint64) texture_key *
          (SunD3D12Uint64) context->srv_increment;
        set_root_table(context->command_list, 1, texture_handle);
        item_pipeline = context->image_pipeline;
      }
      if (active_pipeline != item_pipeline) {
        set_pipeline(context->command_list, item_pipeline);
        active_pipeline = item_pipeline;
      }
      set_scissor(context->command_list, 1, &scissor);
      float constants[SUN_D3D12_PUSH_FLOATS];
      memset(constants, 0, sizeof(constants));
      constants[0] = 1.0f;
      constants[1] = 1.0f;
      constants[2] = 0.0f;
      constants[3] = 0.0f;
      const uint8_t *shape = shapes + index * SUN_D3D12_SHAPE_BYTES;
      for (int i = 0; i < 16; i++) {
        constants[4 + i] = sun_d3d12_read_f32(shape, (size_t) i * 4u);
      }
      set_constants(context->command_list, 0, SUN_D3D12_PUSH_FLOATS,
                    constants, 0);
      draw(context->command_list, (SunD3D12Uint) sun_d3d12_read_i32(item, 4),
           1, (SunD3D12Uint) sun_d3d12_read_i32(item, 0), 0);
    }
  }

  SunD3D12ResourceBarrier transition;
  memset(&transition, 0, sizeof(transition));
  transition.type = SUN_D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
  transition.flags = SUN_D3D12_RESOURCE_BARRIER_FLAG_NONE;
  transition.u.transition.resource = target;
  transition.u.transition.subresource =
    SUN_D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
  transition.u.transition.state_before = SUN_D3D12_RESOURCE_STATE_RENDER_TARGET;
  transition.u.transition.state_after = SUN_D3D12_RESOURCE_STATE_COPY_SOURCE;
  barrier(context->command_list, 1, &transition);

  SunD3D12TextureCopyLocation source;
  memset(&source, 0, sizeof(source));
  source.resource = target;
  source.type = SUN_D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX;
  source.u.subresource_index = 0;
  SunD3D12TextureCopyLocation destination;
  memset(&destination, 0, sizeof(destination));
  destination.resource = readback;
  destination.type = SUN_D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT;
  destination.u.placed_footprint.offset = 0;
  destination.u.placed_footprint.footprint.format =
    SUN_DXGI_FORMAT_R8G8B8A8_UNORM;
  destination.u.placed_footprint.footprint.width = target_width;
  destination.u.placed_footprint.footprint.height = target_height;
  destination.u.placed_footprint.footprint.depth = 1;
  destination.u.placed_footprint.footprint.row_pitch = row_pitch;
  copy_texture(context->command_list, &destination, 0, 0, 0, &source, NULL);

  SunD3D12CommandListCloseFn close_list =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COMMAND_LIST_CLOSE,
                     SunD3D12CommandListCloseFn);
  SunD3D12Result close_result = close_list(context->command_list);
  if (close_result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12GraphicsCommandList::Close hr=0x%08x target_state="
      "RENDER_TARGET->COPY_SOURCE rows=%ux%u",
      (unsigned) close_result, (unsigned) target_width,
      (unsigned) target_height);
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }
  SunD3D12ExecuteFn execute =
    SUN_D3D12_METHOD(context->queue, SUN_D3D12_INDEX_EXECUTE_COMMAND_LISTS,
                     SunD3D12ExecuteFn);
  void *lists[1] = { context->command_list };
  execute(context->queue, 1, lists);
  context->fence_value = context->fence_value + 1;
  SunD3D12SignalFn signal =
    SUN_D3D12_METHOD(context->queue, SUN_D3D12_INDEX_QUEUE_SIGNAL,
                     SunD3D12SignalFn);
  SunD3D12Result signal_result =
    signal(context->queue, context->fence, context->fence_value);
  if (signal_result != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12CommandQueue::Signal hr=0x%08x fence_value=%llu",
      (unsigned) signal_result,
      (unsigned long long) context->fence_value);
    sun_d3d12_append_device_removed_reason(context);
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }
  SunD3D12Uint64 completed = 0;
  if (!sun_d3d12_wait_for_fence(context, context->fence_value, &completed)) {
    sun_d3d12_set_failure(
      context,
      "Fence wait timeout after 60000 polls target=%llu completed=%llu "
      "row_pitch=%u output_row=%zu output_size=%u viewport=%ux%u "
      "scissor=last(%d,%d,%d,%d) rtv=0x%llx",
      (unsigned long long) context->fence_value,
      (unsigned long long) completed, (unsigned) row_pitch,
      (size_t) width * 4u, (unsigned) (target_width * target_height * 4u),
      (unsigned) target_width, (unsigned) target_height,
      last_scissor_left, last_scissor_top, last_scissor_right,
      last_scissor_bottom,
      (unsigned long long) context->rtv.ptr);
    sun_d3d12_append_device_removed_reason(context);
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }
  SunD3D12Result removed = sun_d3d12_device_removed_reason(context);
  if (removed != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "GetDeviceRemovedReason after submission hr=0x%08x stage=fence-wait "
      "target=%llu completed=%llu row_pitch=%u rtv=0x%llx",
      (unsigned) removed, (unsigned long long) context->fence_value,
      (unsigned long long) completed, (unsigned) row_pitch,
      (unsigned long long) context->rtv.ptr);
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }

  SunD3D12MapFn map_fn =
    SUN_D3D12_METHOD(readback, SUN_D3D12_INDEX_RESOURCE_MAP, SunD3D12MapFn);
  SunD3D12UnmapFn unmap_fn =
    SUN_D3D12_METHOD(readback, SUN_D3D12_INDEX_RESOURCE_UNMAP,
                     SunD3D12UnmapFn);
  void *mapped = NULL;
  SunD3D12Result map_result = map_fn(readback, 0, NULL, &mapped);
  if (map_result != SUN_D3D12_S_OK || mapped == NULL) {
    sun_d3d12_set_failure(
      context,
      "ID3D12Resource::Map readback hr=0x%08x mapped=%d size=%llu "
      "row_pitch=%u output_row=%zu viewport=%ux%u "
      "scissor=last(%d,%d,%d,%d) rtv=0x%llx",
      (unsigned) map_result, mapped != NULL,
      (unsigned long long) readback_size, (unsigned) row_pitch,
      (size_t) width * 4u, (unsigned) target_width,
      (unsigned) target_height, last_scissor_left, last_scissor_top,
      last_scissor_right, last_scissor_bottom,
      (unsigned long long) context->rtv.ptr);
    sun_d3d12_append_device_removed_reason(context);
    sun_d3d12_destroy_target_two(
      context, target, vertex_buffer, readback, texture_resources[0],
      texture_uploads[0], texture_resources[1], texture_uploads[1]);
    return 0;
  }
  size_t output_row_bytes = (size_t) width * 4u;
  for (SunD3D12Uint y = 0; y < target_height; y++) {
    memcpy(output + (size_t) y * output_row_bytes,
           (const uint8_t *) mapped + (size_t) y * row_pitch,
           output_row_bytes);
  }
  unmap_fn(readback, 0, NULL);
  sun_d3d12_destroy_target_two(
    context, target, vertex_buffer, readback, texture_resources[0],
    texture_uploads[0], texture_resources[1], texture_uploads[1]);
  return 1;
}

typedef struct SunD3D12HiddenWindow {
  SunD3D12Handle hwnd;
  int32_t width;
  int32_t height;
} SunD3D12HiddenWindow;

static void sun_d3d12_write_pres_result(moonbit_bytes_t out_status,
                                        moonbit_bytes_t out_diag,
                                        int32_t out_diag_bytes,
                                        int32_t code,
                                        int32_t width,
                                        int32_t height,
                                        const char *message) {
  if (out_status != NULL) {
    int32_t header[3] = { code, width, height };
    for (int32_t index = 0; index < 3; index++) {
      memcpy(out_status + index * 4, &header[index], sizeof(header[index]));
    }
  }
  if (out_diag != NULL && out_diag_bytes > 0) {
    size_t length = strlen(message);
    if (length >= (size_t) out_diag_bytes) {
      length = (size_t) out_diag_bytes - 1u;
    }
    memcpy(out_diag, message, length);
    out_diag[length] = 0;
  }
}

static int sun_d3d12_query_client_extent(SunD3D12Handle hwnd,
                                         int32_t *out_width,
                                         int32_t *out_height) {
  if (out_width != NULL) {
    *out_width = 0;
  }
  if (out_height != NULL) {
    *out_height = 0;
  }
  if (hwnd == NULL) {
    return 0;
  }
  SunD3D12Rect rect;
  memset(&rect, 0, sizeof(rect));
  if (!GetClientRect(hwnd, &rect)) {
    return 0;
  }
  int32_t actual_width = rect.right - rect.left;
  int32_t actual_height = rect.bottom - rect.top;
  if (out_width != NULL) {
    *out_width = actual_width;
  }
  if (out_height != NULL) {
    *out_height = actual_height;
  }
  return actual_width > 0 && actual_height > 0;
}

static int sun_d3d12_wait_client_extent(SunD3D12Handle hwnd,
                                        int32_t width,
                                        int32_t height,
                                        int32_t *out_live_width,
                                        int32_t *out_live_height) {
  if (out_live_width != NULL) {
    *out_live_width = 0;
  }
  if (out_live_height != NULL) {
    *out_live_height = 0;
  }
  for (int attempt = 0; attempt < 100; attempt++) {
    int32_t live_width = 0;
    int32_t live_height = 0;
    if (sun_d3d12_query_client_extent(hwnd, &live_width, &live_height)) {
      if (out_live_width != NULL) {
        *out_live_width = live_width;
      }
      if (out_live_height != NULL) {
        *out_live_height = live_height;
      }
      if (live_width == width && live_height == height) {
        return 1;
      }
    }
    sun_d3d12_sleep_millis(10);
  }
  return 0;
}

static void sun_d3d12_refresh_presentation_info(SunD3D12Context *context) {
  if (context == NULL) {
    return;
  }
  const char *adapter_name = context->presentation_device_name;
  if (adapter_name[0] == '\0') {
    adapter_name = "Microsoft Basic Render Driver";
  }
  int written = snprintf(
    context->info, sizeof(context->info),
    "%s\nDXGI adapter vendor=0x%04x device=0x%04x; feature level 11_0\n"
    "Direct3D 12 feature level 11_0\nwarp\ndxgi-bgra8-unorm\n"
    "hidden-win32-hwnd\nwarp\n%d\n%d\n%d\n%d",
    adapter_name, (unsigned) context->presentation_adapter.vendor_id,
    (unsigned) context->presentation_adapter.device_id,
    context->presentation_width, context->presentation_height,
    context->presentation_frames, context->presentation_resizes);
  if (written < 0) {
    context->info[0] = '\0';
    context->info_length = 0;
    return;
  }
  if ((size_t) written >= sizeof(context->info)) {
    written = (int) sizeof(context->info) - 1;
  }
  context->info[written] = '\0';
  context->info_length = written;
}

static int sun_d3d12_validate_presentation_payload(
  int32_t width,
  int32_t height,
  const uint8_t *vertices,
  int32_t vertex_bytes,
  const uint8_t *items,
  int32_t item_bytes,
  const uint8_t *shapes,
  int32_t shape_bytes,
  int32_t *out_vertex_count,
  int32_t *out_item_count) {
  if (width <= 0 || height <= 0) {
    return 0;
  }
  if (vertex_bytes < 0 || item_bytes < 0 || shape_bytes < 0 ||
      vertex_bytes % SUN_D3D12_VERTEX_BYTES != 0 ||
      item_bytes % SUN_D3D12_ITEM_BYTES != 0 ||
      shape_bytes % SUN_D3D12_SHAPE_BYTES != 0 ||
      (vertices == NULL && vertex_bytes != 0) ||
      (items == NULL && item_bytes != 0) ||
      (shapes == NULL && shape_bytes != 0)) {
    return 0;
  }
  int32_t vertex_count = vertex_bytes / SUN_D3D12_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_D3D12_ITEM_BYTES;
  if ((uint64_t) shape_bytes <
      (uint64_t) item_count * (uint64_t) SUN_D3D12_SHAPE_BYTES) {
    return 0;
  }
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + (size_t) index * SUN_D3D12_ITEM_BYTES;
    int32_t pipeline = sun_d3d12_read_i32(item, 24);
    int32_t owner = sun_d3d12_read_i32(item, 32);
    int32_t first = sun_d3d12_read_i32(item, 0);
    int32_t count = sun_d3d12_read_i32(item, 4);
    if (pipeline != 0 || (owner != -1 && owner != 0) || first < 0 ||
        count <= 0 || first + count > vertex_count) {
      return 0;
    }
  }
  if (out_vertex_count != NULL) {
    *out_vertex_count = vertex_count;
  }
  if (out_item_count != NULL) {
    *out_item_count = item_count;
  }
  return 1;
}

static int sun_d3d12_select_warp_device(SunD3D12Context *context,
                                        void **out_factory2) {
  *out_factory2 = NULL;
  void *factory1 = NULL;
  void *factory2 = NULL;
  void *factory4 = NULL;
  void *adapter = NULL;
  SunD3D12Result hr = context->create_dxgi_factory(
    &SUN_D3D12_IID_FACTORY1, &factory1);
  if (hr != SUN_D3D12_S_OK || factory1 == NULL) {
    sun_d3d12_set_failure(context,
                          "CreateDXGIFactory1(IDXGIFactory1) hr=0x%08x",
                          (unsigned) hr);
    sun_d3d12_release(factory1);
    return SUN_D3D12_PRES_INIT_FAILED;
  }
  SunD3D12QueryInterfaceFn query_interface =
    SUN_D3D12_METHOD(factory1, SUN_D3D12_INDEX_QUERY_INTERFACE,
                     SunD3D12QueryInterfaceFn);
  hr = query_interface(factory1, &SUN_D3D12_IID_FACTORY2, &factory2);
  if (hr != SUN_D3D12_S_OK || factory2 == NULL) {
    sun_d3d12_set_failure(
      context, "QueryInterface(IDXGIFactory2) hr=0x%08x factory2=%d",
      (unsigned) hr, factory2 != NULL);
    sun_d3d12_release(factory2);
    sun_d3d12_release(factory1);
    return SUN_D3D12_PRES_SWAPCHAIN_UNSUPPORTED;
  }
  hr = query_interface(factory1, &SUN_D3D12_IID_FACTORY4, &factory4);
  if (hr != SUN_D3D12_S_OK || factory4 == NULL) {
    sun_d3d12_set_failure(
      context, "QueryInterface(IDXGIFactory4) hr=0x%08x factory4=%d",
      (unsigned) hr, factory4 != NULL);
    sun_d3d12_release(factory4);
    sun_d3d12_release(factory2);
    sun_d3d12_release(factory1);
    return SUN_D3D12_PRES_SWAPCHAIN_UNSUPPORTED;
  }
  sun_d3d12_release(factory1);
  SunD3D12EnumWarpAdapterFn enum_warp =
    SUN_D3D12_METHOD(factory4, SUN_D3D12_INDEX_FACTORY4_ENUM_WARP_ADAPTER,
                     SunD3D12EnumWarpAdapterFn);
  hr = enum_warp(factory4, &SUN_D3D12_IID_ADAPTER1, &adapter);
  sun_d3d12_release(factory4);
  if (hr != SUN_D3D12_S_OK || adapter == NULL) {
    sun_d3d12_set_failure(
      context, "IDXGIFactory4::EnumWarpAdapter hr=0x%08x adapter=%d",
      (unsigned) hr, adapter != NULL);
    sun_d3d12_release(adapter);
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_SWAPCHAIN_UNSUPPORTED;
  }
  SunDxgiAdapterDesc1 desc;
  memset(&desc, 0, sizeof(desc));
  int is_warp = 0;
  void *device = NULL;
  SunD3D12Result create_result = SUN_D3D12_S_OK;
  int created = sun_d3d12_try_adapter(context, adapter, &desc, &is_warp,
                                      &device, &create_result);
  sun_d3d12_release(adapter);
  if (!created || device == NULL) {
    sun_d3d12_set_failure(
      context,
      "D3D12CreateDevice(WARP adapter, feature level 11.0) hr=0x%08x",
      (unsigned) create_result);
    sun_d3d12_release(device);
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_SWAPCHAIN_UNSUPPORTED;
  }
  context->device = device;
  context->adapter_is_warp = 1;
  context->presentation_adapter = desc;
  sun_d3d12_wide_name(desc.description, 128,
                      context->presentation_device_name,
                      sizeof(context->presentation_device_name));
  if (context->presentation_device_name[0] == '\0') {
    (void) snprintf(context->presentation_device_name,
                    sizeof(context->presentation_device_name),
                    "Microsoft Basic Render Driver");
  }
  context->failure[0] = '\0';
  *out_factory2 = factory2;
  return SUN_D3D12_PRES_OK;
}

static int sun_d3d12_attach_swapchain_rtvs(SunD3D12Context *context) {
  if (context == NULL || context->device == NULL ||
      context->swapchain == NULL ||
      context->presentation_rtv_heap == NULL ||
      context->presentation_rtv_base.ptr == 0 ||
      context->presentation_rtv_increment == 0) {
    return 0;
  }
  SunD3D12CreateRtvFn create_rtv =
    SUN_D3D12_METHOD(context->device, SUN_D3D12_INDEX_DEVICE_CREATE_RTV,
                     SunD3D12CreateRtvFn);
  SunPfnDxgiSwapChainGetBuffer get_buffer =
    SUN_D3D12_METHOD(context->swapchain, SUN_D3D12_INDEX_SWAPCHAIN_GET_BUFFER,
                     SunPfnDxgiSwapChainGetBuffer);
  for (SunD3D12Uint index = 0; index < 2u; index++) {
    void *surface = NULL;
    SunD3D12Result hr = get_buffer(
      context->swapchain, index, &SUN_D3D12_IID_RESOURCE, &surface);
    if (hr != SUN_D3D12_S_OK || surface == NULL) {
      sun_d3d12_set_failure(
        context, "IDXGISwapChain::GetBuffer(%u) hr=0x%08x surface=%d",
        (unsigned) index, (unsigned) hr, surface != NULL);
      sun_d3d12_release(surface);
      return 0;
    }
    SunD3D12CpuDescriptorHandle rtv = context->presentation_rtv_base;
    rtv.ptr += (SunD3D12Size) index *
      (SunD3D12Size) context->presentation_rtv_increment;
    create_rtv(context->device, surface, NULL, rtv);
    sun_d3d12_release(surface);
  }
  return 1;
}

static int sun_d3d12_create_presentation_objects(
  SunD3D12Context *context,
  void *factory2,
  SunD3D12Handle hwnd,
  int32_t width,
  int32_t height) {
  SunD3D12CommandQueueDesc queue_desc;
  memset(&queue_desc, 0, sizeof(queue_desc));
  queue_desc.type = SUN_D3D12_COMMAND_LIST_TYPE_DIRECT;
  SunD3D12CreateQueueFn create_queue =
    SUN_D3D12_METHOD(context->device, SUN_D3D12_INDEX_DEVICE_CREATE_QUEUE,
                     SunD3D12CreateQueueFn);
  SunD3D12Result hr = create_queue(
    context->device, &queue_desc, &SUN_D3D12_IID_QUEUE, &context->queue);
  if (hr != SUN_D3D12_S_OK || context->queue == NULL) {
    sun_d3d12_set_failure(context, "CreateCommandQueue hr=0x%08x",
                          (unsigned) hr);
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }

  SunD3D12CreateAllocatorFn create_allocator =
    SUN_D3D12_METHOD(context->device, SUN_D3D12_INDEX_DEVICE_CREATE_ALLOCATOR,
                     SunD3D12CreateAllocatorFn);
  hr = create_allocator(context->device, SUN_D3D12_COMMAND_LIST_TYPE_DIRECT,
                        &SUN_D3D12_IID_ALLOCATOR, &context->allocator);
  if (hr != SUN_D3D12_S_OK || context->allocator == NULL) {
    sun_d3d12_set_failure(context, "CreateCommandAllocator hr=0x%08x",
                          (unsigned) hr);
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }

  SunD3D12CreateCommandListFn create_command_list =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_CREATE_COMMAND_LIST,
                     SunD3D12CreateCommandListFn);
  hr = create_command_list(context->device, 0,
                           SUN_D3D12_COMMAND_LIST_TYPE_DIRECT,
                           context->allocator, NULL,
                           &SUN_D3D12_IID_COMMAND_LIST,
                           &context->command_list);
  if (hr != SUN_D3D12_S_OK || context->command_list == NULL) {
    sun_d3d12_set_failure(context, "CreateCommandList hr=0x%08x",
                          (unsigned) hr);
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }
  SunD3D12CommandListCloseFn close_empty =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COMMAND_LIST_CLOSE,
                     SunD3D12CommandListCloseFn);
  hr = close_empty(context->command_list);
  if (hr != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(context, "Close initial command list hr=0x%08x",
                          (unsigned) hr);
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }

  SunD3D12CreateFenceFn create_fence =
    SUN_D3D12_METHOD(context->device, SUN_D3D12_INDEX_DEVICE_CREATE_FENCE,
                     SunD3D12CreateFenceFn);
  hr = create_fence(context->device, 0, 0, &SUN_D3D12_IID_FENCE,
                    &context->fence);
  if (hr != SUN_D3D12_S_OK || context->fence == NULL) {
    sun_d3d12_set_failure(context, "CreateFence hr=0x%08x", (unsigned) hr);
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }
  context->fence_value = 0;

  if (!sun_d3d12_create_root_signature(context)) {
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }
  if (!sun_d3d12_create_pipeline(context, "PSMain",
                                 SUN_DXGI_FORMAT_B8G8R8A8_UNORM,
                                 &context->pipeline)) {
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_SWAPCHAIN_UNSUPPORTED;
  }

  SunD3D12DescriptorHeapDesc heap_desc;
  memset(&heap_desc, 0, sizeof(heap_desc));
  heap_desc.type = SUN_D3D12_DESCRIPTOR_HEAP_TYPE_RTV;
  heap_desc.num_descriptors = 2;
  heap_desc.flags = 0;
  heap_desc.node_mask = 0;
  SunD3D12CreateHeapFn create_heap =
    SUN_D3D12_METHOD(context->device, SUN_D3D12_INDEX_DEVICE_CREATE_DESCRIPTOR_HEAP,
                     SunD3D12CreateHeapFn);
  hr = create_heap(context->device, &heap_desc,
                   &SUN_D3D12_IID_DESCRIPTOR_HEAP,
                   &context->presentation_rtv_heap);
  if (hr != SUN_D3D12_S_OK || context->presentation_rtv_heap == NULL) {
    sun_d3d12_set_failure(context, "CreateDescriptorHeap swapchain RTVs hr=0x%08x",
                          (unsigned) hr);
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }
  SunD3D12HeapCpuHandleFn heap_handle =
    SUN_D3D12_METHOD(context->presentation_rtv_heap,
                     SUN_D3D12_INDEX_HEAP_GET_CPU_HANDLE,
                     SunD3D12HeapCpuHandleFn);
  memset(&context->presentation_rtv_base, 0,
         sizeof(context->presentation_rtv_base));
  heap_handle(context->presentation_rtv_heap,
              &context->presentation_rtv_base);
  if (context->presentation_rtv_base.ptr == 0) {
    sun_d3d12_set_failure(
      context, "GetCPUDescriptorHandleForHeapStart returned rtv=0x0 for swapchain heap");
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }
  SunPfnD3D12GetDescriptorHandleIncrementSize get_increment =
    SUN_D3D12_METHOD(context->device,
                     SUN_D3D12_INDEX_DEVICE_GET_DESCRIPTOR_INCREMENT,
                     SunPfnD3D12GetDescriptorHandleIncrementSize);
  context->presentation_rtv_increment =
    get_increment(context->device, SUN_D3D12_DESCRIPTOR_HEAP_TYPE_RTV);
  if (context->presentation_rtv_increment == 0) {
    sun_d3d12_set_failure(
      context, "GetDescriptorHandleIncrementSize(RTV) returned 0");
    sun_d3d12_release(factory2);
    return SUN_D3D12_PRES_INIT_FAILED;
  }

  SunDxgiSwapChainDesc1 swap_desc;
  memset(&swap_desc, 0, sizeof(swap_desc));
  swap_desc.width = (SunD3D12Uint) width;
  swap_desc.height = (SunD3D12Uint) height;
  swap_desc.format = SUN_DXGI_FORMAT_B8G8R8A8_UNORM;
  swap_desc.stereo = 0;
  swap_desc.sample_desc.count = 1;
  swap_desc.sample_desc.quality = 0;
  swap_desc.buffer_usage = SUN_DXGI_USAGE_RENDER_TARGET_OUTPUT;
  swap_desc.buffer_count = 2;
  swap_desc.scaling = SUN_DXGI_SCALING_STRETCH;
  swap_desc.swap_effect = SUN_DXGI_SWAP_EFFECT_FLIP_DISCARD;
  swap_desc.alpha_mode = SUN_DXGI_ALPHA_MODE_IGNORE;
  swap_desc.flags = SUN_DXGI_SWAP_CHAIN_FLAG_NONE;
  SunPfnDxgiCreateSwapChainForHwnd create_swapchain =
    SUN_D3D12_METHOD(factory2,
                     SUN_D3D12_INDEX_FACTORY2_CREATE_SWAPCHAIN_FOR_HWND,
                     SunPfnDxgiCreateSwapChainForHwnd);
  void *swapchain = NULL;
  hr = create_swapchain(factory2, context->queue, hwnd, &swap_desc,
                        NULL, NULL, &swapchain);
  sun_d3d12_release(factory2);
  if (hr != SUN_D3D12_S_OK || swapchain == NULL) {
    unsigned code = (unsigned) hr;
    int unsupported =
      code == SUN_DXGI_ERROR_UNSUPPORTED ||
      code == SUN_DXGI_ERROR_NOT_CURRENTLY_AVAILABLE ||
      code == 0x80070057u ||
      code == 0x887a0001u;
    sun_d3d12_set_failure(
      context,
      "IDXGIFactory2::CreateSwapChainForHwnd(WARP hidden HWND, %dx%d, "
      "flip-discard BGRA8) hr=0x%08x swapchain=%d",
      width, height, code, swapchain != NULL);
    sun_d3d12_release(swapchain);
    return unsupported
      ? SUN_D3D12_PRES_SWAPCHAIN_UNSUPPORTED
      : SUN_D3D12_PRES_INIT_FAILED;
  }
  context->swapchain = swapchain;
  context->swapchain3 = NULL;
  context->presentation_buffer_index = 0;
  SunD3D12QueryInterfaceFn query_swapchain =
    SUN_D3D12_METHOD(swapchain, SUN_D3D12_INDEX_QUERY_INTERFACE,
                     SunD3D12QueryInterfaceFn);
  void *swapchain3 = NULL;
  hr = query_swapchain(swapchain, &SUN_D3D12_IID_SWAPCHAIN3, &swapchain3);
  if (hr == SUN_D3D12_S_OK && swapchain3 != NULL) {
    context->swapchain3 = swapchain3;
  } else {
    sun_d3d12_release(swapchain3);
  }
  if (!sun_d3d12_attach_swapchain_rtvs(context)) {
    return SUN_D3D12_PRES_INIT_FAILED;
  }
  SunD3D12Uint row_pitch =
    ((SunD3D12Uint) width * 4u + 255u) & ~255u;
  SunD3D12Uint64 readback_size =
    (SunD3D12Uint64) row_pitch * (SunD3D12Uint64) height;
  if (!sun_d3d12_create_readback_buffer(
        context, (SunD3D12Size) readback_size,
        &context->presentation_readback)) {
    return SUN_D3D12_PRES_INIT_FAILED;
  }
  return SUN_D3D12_PRES_OK;
}

static SunD3D12Context *sun_d3d12_create_presentation_context(
  uint64_t hwnd_handle,
  int32_t width,
  int32_t height,
  int32_t *out_status) {
  if (out_status != NULL) {
    *out_status = SUN_D3D12_PRES_INIT_FAILED;
  }
  SunD3D12Context *context =
    (SunD3D12Context *) calloc(1, sizeof(SunD3D12Context));
  if (context == NULL) {
    return NULL;
  }
  int load_status = sun_d3d12_load_libraries(context);
  if (load_status != SUN_D3D12_OK) {
    if (out_status != NULL) {
      *out_status = SUN_D3D12_PRES_LOADER_MISSING;
    }
    return context;
  }
  void *factory2 = NULL;
  int select_status = sun_d3d12_select_warp_device(context, &factory2);
  if (select_status != SUN_D3D12_PRES_OK) {
    if (out_status != NULL) {
      *out_status = select_status;
    }
    return context;
  }
  int object_status = sun_d3d12_create_presentation_objects(
    context, factory2, (SunD3D12Handle) (uintptr_t) hwnd_handle,
    width, height);
  if (object_status == SUN_D3D12_PRES_OK) {
    context->presentation_mode = 1;
    context->presentation_hwnd = (SunD3D12Handle) (uintptr_t) hwnd_handle;
    context->presentation_width = width;
    context->presentation_height = height;
    context->presentation_frames = 0;
    context->presentation_resizes = 0;
    context->presentation_acquired = 0;
    context->presentation_rendered = 0;
    sun_d3d12_refresh_presentation_info(context);
  }
  if (out_status != NULL) {
    *out_status = object_status;
  }
  return context;
}

static SunD3D12Uint sun_d3d12_current_buffer_index(
  SunD3D12Context *context) {
  if (context == NULL) {
    return 0;
  }
  if (context->swapchain3 != NULL) {
    SunPfnDxgiSwapChainGetCurrentBackBufferIndex get_index =
      SUN_D3D12_METHOD(context->swapchain3,
                       SUN_D3D12_INDEX_SWAPCHAIN_GET_CURRENT_BACK_BUFFER,
                       SunPfnDxgiSwapChainGetCurrentBackBufferIndex);
    SunD3D12Uint index = get_index(context->swapchain3);
    if (index < 2u) {
      context->presentation_buffer_index = index;
      return index;
    }
  }
  if (context->presentation_buffer_index < 2u) {
    return context->presentation_buffer_index;
  }
  context->presentation_buffer_index = 0;
  return 0;
}

static int sun_d3d12_render_presentation_frame(
  SunD3D12Context *context,
  int32_t width,
  int32_t height,
  float red,
  float green,
  float blue,
  float alpha,
  const uint8_t *vertices,
  int32_t vertex_bytes,
  const uint8_t *items,
  const uint8_t *shapes,
  int32_t item_count,
  int32_t *out_code) {
  int32_t code = SUN_D3D12_PRES_INIT_FAILED;
  if (out_code != NULL) {
    *out_code = code;
  }
  SunD3D12Uint target_width = (SunD3D12Uint) width;
  SunD3D12Uint target_height = (SunD3D12Uint) height;
  SunD3D12Uint row_pitch =
    ((target_width * 4u) + 255u) & ~255u;
  SunD3D12Uint buffer_index = sun_d3d12_current_buffer_index(context);
  void *surface = NULL;
  void *vertex_buffer = NULL;
  SunPfnDxgiSwapChainGetBuffer get_buffer =
    SUN_D3D12_METHOD(context->swapchain, SUN_D3D12_INDEX_SWAPCHAIN_GET_BUFFER,
                     SunPfnDxgiSwapChainGetBuffer);
  SunD3D12Result hr = get_buffer(
    context->swapchain, buffer_index, &SUN_D3D12_IID_RESOURCE, &surface);
  if (hr != SUN_D3D12_S_OK || surface == NULL) {
    sun_d3d12_set_failure(
      context,
      "IDXGISwapChain::GetBuffer(%u) hr=0x%08x surface=%d for presentation render",
      (unsigned) buffer_index, (unsigned) hr, surface != NULL);
    code = SUN_D3D12_PRES_READBACK_FAILED;
    goto done;
  }
  if (vertex_bytes > 0 &&
      !sun_d3d12_create_upload_buffer(context, (SunD3D12Size) vertex_bytes,
                                      vertices, &vertex_buffer)) {
    goto done;
  }

  SunD3D12AllocatorResetFn reset_allocator =
    SUN_D3D12_METHOD(context->allocator, SUN_D3D12_INDEX_ALLOCATOR_RESET,
                     SunD3D12AllocatorResetFn);
  SunD3D12CommandListResetFn reset_list =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COMMAND_LIST_RESET,
                     SunD3D12CommandListResetFn);
  hr = reset_allocator(context->allocator);
  if (hr != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context, "ID3D12CommandAllocator::Reset presentation hr=0x%08x",
      (unsigned) hr);
    goto done;
  }
  hr = reset_list(context->command_list, context->allocator,
                  context->pipeline);
  if (hr != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12GraphicsCommandList::Reset presentation hr=0x%08x pipeline=%d",
      (unsigned) hr, context->pipeline != NULL);
    goto done;
  }

  SunD3D12BarrierFn barrier =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_RESOURCE_BARRIER,
                     SunD3D12BarrierFn);
  SunD3D12ResourceBarrier to_render_target;
  memset(&to_render_target, 0, sizeof(to_render_target));
  to_render_target.type = SUN_D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
  to_render_target.flags = SUN_D3D12_RESOURCE_BARRIER_FLAG_NONE;
  to_render_target.u.transition.resource = surface;
  to_render_target.u.transition.subresource =
    SUN_D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
  to_render_target.u.transition.state_before =
    SUN_D3D12_RESOURCE_STATE_PRESENT;
  to_render_target.u.transition.state_after =
    SUN_D3D12_RESOURCE_STATE_RENDER_TARGET;
  barrier(context->command_list, 1, &to_render_target);

  SunD3D12CpuDescriptorHandle rtv = context->presentation_rtv_base;
  rtv.ptr += (SunD3D12Size) buffer_index *
    (SunD3D12Size) context->presentation_rtv_increment;
  SunD3D12SetTargetsFn set_targets =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_SET_RENDER_TARGETS,
                     SunD3D12SetTargetsFn);
  set_targets(context->command_list, 1, &rtv, 0, NULL);
  SunD3D12ClearRtvFn clear_rtv =
    SUN_D3D12_METHOD(context->command_list, SUN_D3D12_INDEX_CLEAR_RTV,
                     SunD3D12ClearRtvFn);
  const float clear_color[4] = { red, green, blue, alpha };
  clear_rtv(context->command_list, rtv, clear_color, 0, NULL);

  if (item_count > 0 && vertex_bytes > 0) {
    SunD3D12SetRootSigFn set_root_signature =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_ROOT_SIGNATURE,
                       SunD3D12SetRootSigFn);
    SunD3D12TopologyFn set_topology =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_PRIMITIVE_TOPOLOGY,
                       SunD3D12TopologyFn);
    SunD3D12ViewportFn set_viewport =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_VIEWPORTS,
                       SunD3D12ViewportFn);
    SunD3D12ScissorFn set_scissor =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_SCISSORS,
                       SunD3D12ScissorFn);
    SunD3D12SetVertexBuffersFn set_vertex_buffers =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_VERTEX_BUFFERS,
                       SunD3D12SetVertexBuffersFn);
    SunD3D12SetConstantsFn set_constants =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_SET_ROOT_CONSTANTS,
                       SunD3D12SetConstantsFn);
    SunD3D12DrawFn draw =
      SUN_D3D12_METHOD(context->command_list,
                       SUN_D3D12_INDEX_DRAW_INSTANCED,
                       SunD3D12DrawFn);
    SunD3D12GpuVaFn get_gpu_va =
      SUN_D3D12_METHOD(vertex_buffer, SUN_D3D12_INDEX_RESOURCE_GET_GPU_VA,
                       SunD3D12GpuVaFn);

    set_root_signature(context->command_list, context->root_signature);
    set_topology(context->command_list,
                 SUN_D3D12_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
    SunD3D12Viewport viewport;
    memset(&viewport, 0, sizeof(viewport));
    viewport.width = (float) target_width;
    viewport.height = (float) target_height;
    viewport.min_depth = 0.0f;
    viewport.max_depth = 1.0f;
    set_viewport(context->command_list, 1, &viewport);
    SunD3D12VertexBufferView vertex_view;
    memset(&vertex_view, 0, sizeof(vertex_view));
    vertex_view.buffer_location = get_gpu_va(vertex_buffer);
    vertex_view.size_in_bytes = (SunD3D12Uint) vertex_bytes;
    vertex_view.stride_in_bytes = SUN_D3D12_VERTEX_BYTES;
    set_vertex_buffers(context->command_list, 0, 1, &vertex_view);

    for (int32_t index = 0; index < item_count; index++) {
      const uint8_t *item = items + (size_t) index * SUN_D3D12_ITEM_BYTES;
      int32_t x = sun_d3d12_read_i32(item, 8);
      int32_t y = sun_d3d12_read_i32(item, 12);
      int32_t item_width = sun_d3d12_read_i32(item, 16);
      int32_t item_height = sun_d3d12_read_i32(item, 20);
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
      if (item_width <= 0 || item_height <= 0) {
        continue;
      }
      SunD3D12Rect scissor;
      scissor.left = x;
      scissor.top = y;
      scissor.right = x + item_width;
      scissor.bottom = y + item_height;
      set_scissor(context->command_list, 1, &scissor);
      float constants[SUN_D3D12_PUSH_FLOATS];
      memset(constants, 0, sizeof(constants));
      constants[0] = 1.0f;
      constants[1] = 1.0f;
      constants[2] = 0.0f;
      constants[3] = 0.0f;
      const uint8_t *shape = shapes + (size_t) index * SUN_D3D12_SHAPE_BYTES;
      for (int i = 0; i < 16; i++) {
        constants[4 + i] =
          sun_d3d12_read_f32(shape, (size_t) i * 4u);
      }
      set_constants(context->command_list, 0, SUN_D3D12_PUSH_FLOATS,
                    constants, 0);
      draw(context->command_list,
           (SunD3D12Uint) sun_d3d12_read_i32(item, 4), 1,
           (SunD3D12Uint) sun_d3d12_read_i32(item, 0), 0);
    }
  }

  SunD3D12ResourceBarrier to_copy_source;
  memset(&to_copy_source, 0, sizeof(to_copy_source));
  to_copy_source.type = SUN_D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
  to_copy_source.flags = SUN_D3D12_RESOURCE_BARRIER_FLAG_NONE;
  to_copy_source.u.transition.resource = surface;
  to_copy_source.u.transition.subresource =
    SUN_D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
  to_copy_source.u.transition.state_before =
    SUN_D3D12_RESOURCE_STATE_RENDER_TARGET;
  to_copy_source.u.transition.state_after =
    SUN_D3D12_RESOURCE_STATE_COPY_SOURCE;
  barrier(context->command_list, 1, &to_copy_source);

  SunD3D12CopyFn copy_texture =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COPY_TEXTURE_REGION,
                     SunD3D12CopyFn);
  SunD3D12TextureCopyLocation destination;
  memset(&destination, 0, sizeof(destination));
  destination.resource = context->presentation_readback;
  destination.type = SUN_D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT;
  destination.u.placed_footprint.offset = 0;
  destination.u.placed_footprint.footprint.format =
    SUN_DXGI_FORMAT_B8G8R8A8_UNORM;
  destination.u.placed_footprint.footprint.width = target_width;
  destination.u.placed_footprint.footprint.height = target_height;
  destination.u.placed_footprint.footprint.depth = 1;
  destination.u.placed_footprint.footprint.row_pitch = row_pitch;
  SunD3D12TextureCopyLocation source;
  memset(&source, 0, sizeof(source));
  source.resource = surface;
  source.type = SUN_D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX;
  source.u.subresource_index = 0;
  copy_texture(context->command_list, &destination, 0, 0, 0, &source, NULL);

  SunD3D12ResourceBarrier to_present;
  memset(&to_present, 0, sizeof(to_present));
  to_present.type = SUN_D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
  to_present.flags = SUN_D3D12_RESOURCE_BARRIER_FLAG_NONE;
  to_present.u.transition.resource = surface;
  to_present.u.transition.subresource =
    SUN_D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
  to_present.u.transition.state_before =
    SUN_D3D12_RESOURCE_STATE_COPY_SOURCE;
  to_present.u.transition.state_after = SUN_D3D12_RESOURCE_STATE_PRESENT;
  barrier(context->command_list, 1, &to_present);

  SunD3D12CommandListCloseFn close_list =
    SUN_D3D12_METHOD(context->command_list,
                     SUN_D3D12_INDEX_COMMAND_LIST_CLOSE,
                     SunD3D12CommandListCloseFn);
  hr = close_list(context->command_list);
  if (hr != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12GraphicsCommandList::Close presentation hr=0x%08x extent=%dx%d",
      (unsigned) hr, width, height);
    goto done;
  }
  SunD3D12ExecuteFn execute =
    SUN_D3D12_METHOD(context->queue, SUN_D3D12_INDEX_EXECUTE_COMMAND_LISTS,
                     SunD3D12ExecuteFn);
  void *lists[1] = { context->command_list };
  execute(context->queue, 1, lists);
  context->fence_value = context->fence_value + 1;
  SunD3D12SignalFn signal =
    SUN_D3D12_METHOD(context->queue, SUN_D3D12_INDEX_QUEUE_SIGNAL,
                     SunD3D12SignalFn);
  hr = signal(context->queue, context->fence, context->fence_value);
  if (hr != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "ID3D12CommandQueue::Signal presentation hr=0x%08x fence_value=%llu",
      (unsigned) hr, (unsigned long long) context->fence_value);
    sun_d3d12_append_device_removed_reason(context);
    goto done;
  }
  SunD3D12Uint64 completed = 0;
  if (!sun_d3d12_wait_for_fence(context, context->fence_value,
                                &completed)) {
    sun_d3d12_set_failure(
      context,
      "Fence wait timeout after 60000 polls presentation target=%llu "
      "completed=%llu extent=%dx%d",
      (unsigned long long) context->fence_value,
      (unsigned long long) completed, width, height);
    sun_d3d12_append_device_removed_reason(context);
    code = SUN_D3D12_PRES_ACQUIRE_TIMEOUT;
    goto done;
  }
  SunD3D12Result removed = sun_d3d12_device_removed_reason(context);
  if (removed != SUN_D3D12_S_OK) {
    sun_d3d12_set_failure(
      context,
      "GetDeviceRemovedReason after presentation submission hr=0x%08x "
      "target=%llu completed=%llu extent=%dx%d",
      (unsigned) removed, (unsigned long long) context->fence_value,
      (unsigned long long) completed, width, height);
    goto done;
  }
  context->presentation_rendered = 1;
  code = SUN_D3D12_PRES_OK;
  if (out_code != NULL) {
    *out_code = code;
  }
  sun_d3d12_release(surface);
  sun_d3d12_release(vertex_buffer);
  return 1;

done:
  sun_d3d12_release(surface);
  sun_d3d12_release(vertex_buffer);
  if (out_code != NULL) {
    *out_code = code;
  }
  return 0;
}

static int32_t sun_d3d12_readback_presentation_frame(
  SunD3D12Context *context,
  uint8_t *output,
  int32_t output_bytes,
  int32_t *out_code) {
  int32_t code = SUN_D3D12_PRES_READBACK_FAILED;
  if (out_code != NULL) {
    *out_code = code;
  }
  int32_t width = context->presentation_width;
  int32_t height = context->presentation_height;
  uint64_t required_bytes = (uint64_t) width * (uint64_t) height * 4u;
  if (width <= 0 || height <= 0 || context->presentation_readback == NULL ||
      output == NULL || required_bytes > (uint64_t) output_bytes) {
    sun_d3d12_set_failure(
      context,
      "D3D12 presentation readback buffer is unavailable or too small "
      "extent=%dx%d required=%llu output=%d",
      width, height, (unsigned long long) required_bytes, output_bytes);
    return 0;
  }
  SunD3D12MapFn map_fn =
    SUN_D3D12_METHOD(context->presentation_readback,
                     SUN_D3D12_INDEX_RESOURCE_MAP, SunD3D12MapFn);
  SunD3D12UnmapFn unmap_fn =
    SUN_D3D12_METHOD(context->presentation_readback,
                     SUN_D3D12_INDEX_RESOURCE_UNMAP, SunD3D12UnmapFn);
  void *mapped = NULL;
  SunD3D12Result hr = map_fn(context->presentation_readback, 0, NULL,
                             &mapped);
  if (hr != SUN_D3D12_S_OK || mapped == NULL) {
    sun_d3d12_set_failure(
      context,
      "ID3D12Resource::Map presentation readback hr=0x%08x mapped=%d "
      "extent=%dx%d",
      (unsigned) hr, mapped != NULL, width, height);
    sun_d3d12_append_device_removed_reason(context);
    return 0;
  }
  SunD3D12Uint row_pitch =
    (((SunD3D12Uint) width * 4u) + 255u) & ~255u;
  size_t output_row_bytes = (size_t) width * 4u;
  for (int32_t y = 0; y < height; y++) {
    const uint8_t *source_row =
      (const uint8_t *) mapped + (size_t) y * (size_t) row_pitch;
    uint8_t *destination_row = output + (size_t) y * output_row_bytes;
    for (int32_t x = 0; x < width; x++) {
      size_t offset = (size_t) x * 4u;
      destination_row[offset] = source_row[offset + 2u];
      destination_row[offset + 1u] = source_row[offset + 1u];
      destination_row[offset + 2u] = source_row[offset];
      destination_row[offset + 3u] = source_row[offset + 3u];
    }
  }
  unmap_fn(context->presentation_readback, 0, NULL);
  if (out_code != NULL) {
    *out_code = SUN_D3D12_PRES_OK;
  }
  return (int32_t) required_bytes;
}

SUN_D3D12_EXPORT
uint64_t moui_d3d12_hidden_window_create(
  int32_t width, int32_t height, moonbit_bytes_t out_status,
  moonbit_bytes_t out_diag, int32_t out_diag_bytes) {
  if (width <= 0 || height <= 0) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_INVALID_TARGET,
      0, 0, "D3D12 hidden Win32 HWND size must be positive");
    return 0;
  }
  SunD3D12Handle instance = GetModuleHandleW(NULL);
  if (instance == NULL) {
    char message[128];
    snprintf(message, sizeof(message),
             "GetModuleHandleW(NULL) failed err=%u",
             (unsigned) GetLastError());
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SURFACE_UNAVAILABLE,
      0, 0, message);
    return 0;
  }
  SunD3D12Handle hwnd = CreateWindowExW(
    0u, (const uint16_t *) L"STATIC",
    (const uint16_t *) L"MoUI Sun D3D12 presentation",
    SUN_WIN32_WS_POPUP, 0, 0, width, height, NULL, NULL, instance, NULL);
  if (hwnd == NULL) {
    char message[160];
    snprintf(message, sizeof(message),
             "CreateWindowExW(STATIC hidden HWND %dx%d) failed err=%u",
             width, height, (unsigned) GetLastError());
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SURFACE_UNAVAILABLE,
      0, 0, message);
    return 0;
  }
  int32_t live_width = 0;
  int32_t live_height = 0;
  if (!sun_d3d12_wait_client_extent(hwnd, width, height, &live_width,
                                    &live_height)) {
    if (!SetWindowPos(
          hwnd, NULL, 0, 0, width, height,
          SUN_WIN32_SWP_NOMOVE | SUN_WIN32_SWP_NOZORDER |
          SUN_WIN32_SWP_NOACTIVATE)) {
      char message[160];
      snprintf(message, sizeof(message),
               "SetWindowPos(hidden HWND %dx%d) failed err=%u live=%dx%d",
               width, height, (unsigned) GetLastError(), live_width,
               live_height);
      DestroyWindow(hwnd);
      sun_d3d12_write_pres_result(
        out_status, out_diag, out_diag_bytes,
        SUN_D3D12_PRES_SURFACE_UNAVAILABLE, 0, 0, message);
      return 0;
    }
    if (!sun_d3d12_wait_client_extent(hwnd, width, height, &live_width,
                                      &live_height)) {
      char message[160];
      snprintf(message, sizeof(message),
               "hidden HWND client extent did not adopt %dx%d live=%dx%d",
               width, height, live_width, live_height);
      DestroyWindow(hwnd);
      sun_d3d12_write_pres_result(
        out_status, out_diag, out_diag_bytes,
        SUN_D3D12_PRES_SURFACE_UNAVAILABLE, 0, 0, message);
      return 0;
    }
  }
  SunD3D12HiddenWindow *state =
    (SunD3D12HiddenWindow *) calloc(1, sizeof(SunD3D12HiddenWindow));
  if (state == NULL) {
    DestroyWindow(hwnd);
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_INIT_FAILED, 0, 0,
      "D3D12 hidden HWND state allocation failed");
    return 0;
  }
  state->hwnd = hwnd;
  state->width = width;
  state->height = height;
  sun_d3d12_write_pres_result(out_status, out_diag, out_diag_bytes,
                              SUN_D3D12_PRES_OK, width, height, "");
  return (uint64_t) (uintptr_t) state;
}

SUN_D3D12_EXPORT
uint64_t moui_d3d12_hidden_window_hwnd(uint64_t handle) {
  SunD3D12HiddenWindow *state = (SunD3D12HiddenWindow *) (uintptr_t) handle;
  if (state == NULL || state->hwnd == NULL) {
    return 0;
  }
  return (uint64_t) (uintptr_t) state->hwnd;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_hidden_window_resize(
  uint64_t handle, int32_t width, int32_t height, moonbit_bytes_t out_status,
  moonbit_bytes_t out_diag, int32_t out_diag_bytes) {
  SunD3D12HiddenWindow *state = (SunD3D12HiddenWindow *) (uintptr_t) handle;
  if (state == NULL || state->hwnd == NULL || width <= 0 || height <= 0) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SURFACE_UNAVAILABLE,
      0, 0, "D3D12 hidden HWND handle or size is invalid");
    return 0;
  }
  if (!SetWindowPos(
        state->hwnd, NULL, 0, 0, width, height,
        SUN_WIN32_SWP_NOMOVE | SUN_WIN32_SWP_NOZORDER |
        SUN_WIN32_SWP_NOACTIVATE)) {
    char message[128];
    snprintf(message, sizeof(message),
             "SetWindowPos(hidden HWND resize %dx%d) failed err=%u",
             width, height, (unsigned) GetLastError());
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SURFACE_UNAVAILABLE,
      0, 0, message);
    return 0;
  }
  int32_t live_width = 0;
  int32_t live_height = 0;
  if (!sun_d3d12_wait_client_extent(state->hwnd, width, height, &live_width,
                                    &live_height)) {
    char message[128];
    snprintf(message, sizeof(message),
             "hidden HWND did not adopt resize extent %dx%d live=%dx%d",
             width, height, live_width, live_height);
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_RESIZE_NEEDED,
      live_width, live_height, message);
    return 0;
  }
  state->width = width;
  state->height = height;
  sun_d3d12_write_pres_result(out_status, out_diag, out_diag_bytes,
                              SUN_D3D12_PRES_OK, width, height, "");
  return 1;
}

SUN_D3D12_EXPORT
void moui_d3d12_hidden_window_dispose(uint64_t handle) {
  SunD3D12HiddenWindow *state = (SunD3D12HiddenWindow *) (uintptr_t) handle;
  if (state == NULL) {
    return;
  }
  if (state->hwnd != NULL) {
    DestroyWindow(state->hwnd);
  }
  free(state);
}

SUN_D3D12_EXPORT
uint64_t moui_d3d12_presentation_create(
  uint64_t window_handle, int32_t width, int32_t height,
  moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  if (window_handle == 0UL || width <= 0 || height <= 0) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SURFACE_UNAVAILABLE,
      0, 0, "D3D12 presentation requires a valid Win32 HWND and positive size");
    return 0;
  }
  int32_t status = SUN_D3D12_PRES_INIT_FAILED;
  SunD3D12Context *context = sun_d3d12_create_presentation_context(
    window_handle, width, height, &status);
  if (context == NULL) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_INIT_FAILED, 0, 0,
      "D3D12 presentation context allocation failed");
    return 0;
  }
  if (status != SUN_D3D12_PRES_OK) {
    const char *message = context->failure[0] != '\0'
                            ? context->failure
                            : "D3D12 WARP hidden-HWND presentation initialization failed";
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes,
      status == SUN_D3D12_PRES_OK ? SUN_D3D12_PRES_INIT_FAILED : status,
      0, 0, message);
    sun_d3d12_destroy_context(context);
    return 0;
  }
  sun_d3d12_write_pres_result(out_status, out_diag, out_diag_bytes,
                              SUN_D3D12_PRES_OK, context->presentation_width,
                              context->presentation_height, "");
  return (uint64_t) (uintptr_t) context;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_presentation_info(uint64_t handle, moonbit_bytes_t out,
                                     int32_t out_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  if (context == NULL || !context->presentation_mode || out == NULL ||
      out_bytes <= 0) {
    return 0;
  }
  sun_d3d12_refresh_presentation_info(context);
  int32_t length = context->info_length;
  if (length > out_bytes) {
    length = out_bytes;
  }
  if (length > 0) {
    memcpy(out, context->info, (size_t) length);
  }
  return length;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_presentation_acquire(
  uint64_t handle, moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  if (context == NULL || !context->presentation_mode ||
      context->presentation_hwnd == NULL || context->swapchain == NULL) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SURFACE_UNAVAILABLE,
      0, 0, "D3D12 presentation session or swapchain is unavailable");
    return 0;
  }
  if (context->presentation_acquired) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_ACQUIRE_TIMEOUT,
      context->presentation_width, context->presentation_height,
      "D3D12 presentation frame is already acquired");
    return 0;
  }
  int32_t live_width = 0;
  int32_t live_height = 0;
  if (!sun_d3d12_query_client_extent(context->presentation_hwnd, &live_width,
                                     &live_height)) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SURFACE_UNAVAILABLE,
      context->presentation_width, context->presentation_height,
      "hidden HWND client extent query failed");
    return 0;
  }
  if (live_width != context->presentation_width ||
      live_height != context->presentation_height) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_RESIZE_NEEDED,
      live_width, live_height,
      "hidden HWND client extent changed; swapchain resize/rebuild is required");
    return 0;
  }
  context->presentation_acquired = 1;
  context->presentation_rendered = 0;
  sun_d3d12_write_pres_result(out_status, out_diag, out_diag_bytes,
                              SUN_D3D12_PRES_OK, context->presentation_width,
                              context->presentation_height, "");
  return 1;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_presentation_render(
  uint64_t handle, int32_t width, int32_t height, double red, double green,
  double blue, double alpha, moonbit_bytes_t vertices, int32_t vertex_bytes,
  moonbit_bytes_t items, int32_t item_bytes, moonbit_bytes_t shapes,
  int32_t shape_bytes, moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  if (context == NULL || !context->presentation_mode ||
      context->presentation_hwnd == NULL || context->swapchain == NULL ||
      !context->presentation_acquired || context->presentation_rendered) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_INVALID_TARGET,
      0, 0,
      "D3D12 presentation render requires a freshly acquired hidden-HWND frame");
    return 0;
  }
  if (width <= 0 || height <= 0 ||
      width != context->presentation_width ||
      height != context->presentation_height) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_RESIZE_NEEDED,
      context->presentation_width, context->presentation_height,
      "D3D12 render extent does not match the swapchain");
    return 0;
  }
  int32_t vertex_count = 0;
  int32_t item_count = 0;
  if (!sun_d3d12_validate_presentation_payload(
        width, height, vertices, vertex_bytes, items, item_bytes, shapes,
        shape_bytes, &vertex_count, &item_count)) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SWAPCHAIN_UNSUPPORTED,
      width, height,
      "D3D12 presentation wire geometry is invalid or outside the visual subset");
    return 0;
  }
  (void) vertex_count;
  int32_t code = SUN_D3D12_PRES_INIT_FAILED;
  int ok = sun_d3d12_render_presentation_frame(
    context, width, height, (float) red, (float) green, (float) blue,
    (float) alpha, vertices, vertex_bytes, items, shapes, item_count, &code);
  if (!ok || code != SUN_D3D12_PRES_OK) {
    const char *message = context->failure[0] != '\0'
                            ? context->failure
                            : "D3D12 swapchain render failed";
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes,
      code == SUN_D3D12_PRES_OK ? SUN_D3D12_PRES_INIT_FAILED : code,
      context->presentation_width, context->presentation_height, message);
    return 0;
  }
  sun_d3d12_write_pres_result(out_status, out_diag, out_diag_bytes,
                              SUN_D3D12_PRES_OK, width, height, "");
  return 1;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_presentation_readback(
  uint64_t handle, moonbit_bytes_t output, int32_t output_bytes,
  moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  if (context == NULL || !context->presentation_mode ||
      context->swapchain == NULL || !context->presentation_acquired ||
      !context->presentation_rendered) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_INVALID_TARGET,
      0, 0,
      "D3D12 presentation readback requires a rendered acquired frame");
    return 0;
  }
  int32_t code = SUN_D3D12_PRES_READBACK_FAILED;
  int32_t bytes = sun_d3d12_readback_presentation_frame(
    context, output, output_bytes, &code);
  if (bytes <= 0 || code != SUN_D3D12_PRES_OK) {
    const char *message = context->failure[0] != '\0'
                            ? context->failure
                            : "D3D12 swapchain readback failed";
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes,
      code == SUN_D3D12_PRES_OK ? SUN_D3D12_PRES_READBACK_FAILED : code,
      context->presentation_width, context->presentation_height, message);
    return 0;
  }
  sun_d3d12_write_pres_result(out_status, out_diag, out_diag_bytes,
                              SUN_D3D12_PRES_OK,
                              context->presentation_width,
                              context->presentation_height, "");
  return bytes;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_presentation_present(
  uint64_t handle, moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  if (context == NULL || !context->presentation_mode ||
      context->swapchain == NULL || !context->presentation_acquired ||
      !context->presentation_rendered) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_INVALID_TARGET,
      0, 0,
      "D3D12 presentation present requires a rendered acquired frame");
    return 0;
  }
  SunPfnDxgiSwapChainPresent present =
    SUN_D3D12_METHOD(context->swapchain, SUN_D3D12_INDEX_SWAPCHAIN_PRESENT,
                     SunPfnDxgiSwapChainPresent);
  SunD3D12Result hr = present(context->swapchain, 0, 0);
  if (hr != SUN_D3D12_S_OK) {
    char message[160];
    snprintf(message, sizeof(message),
             "IDXGISwapChain::Present(0, 0) failed hr=0x%08x extent=%dx%d",
             (unsigned) hr, context->presentation_width,
             context->presentation_height);
    sun_d3d12_set_failure(context, "%s", message);
    sun_d3d12_append_device_removed_reason(context);
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_PRESENT_FAILED,
      context->presentation_width, context->presentation_height,
      context->failure[0] != '\0' ? context->failure : message);
    return 0;
  }
  context->presentation_frames = context->presentation_frames + 1;
  context->presentation_acquired = 0;
  context->presentation_rendered = 0;
  if (context->swapchain3 != NULL) {
    (void) sun_d3d12_current_buffer_index(context);
  } else {
    context->presentation_buffer_index =
      (context->presentation_buffer_index + 1u) & 1u;
  }
  sun_d3d12_refresh_presentation_info(context);
  sun_d3d12_write_pres_result(out_status, out_diag, out_diag_bytes,
                              SUN_D3D12_PRES_OK,
                              context->presentation_width,
                              context->presentation_height, "");
  return 1;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_presentation_resize(
  uint64_t handle, int32_t width, int32_t height,
  moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  if (context == NULL || !context->presentation_mode ||
      context->presentation_hwnd == NULL || context->swapchain == NULL ||
      width <= 0 || height <= 0) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_INVALID_TARGET,
      0, 0, "D3D12 presentation resize session is invalid");
    return 0;
  }
  if (context->presentation_acquired) {
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_RESIZE_NEEDED,
      context->presentation_width, context->presentation_height,
      "D3D12 resize cannot rebuild the swapchain while a frame is acquired");
    return 0;
  }
  if (!SetWindowPos(
        context->presentation_hwnd, NULL, 0, 0, width, height,
        SUN_WIN32_SWP_NOMOVE | SUN_WIN32_SWP_NOZORDER |
        SUN_WIN32_SWP_NOACTIVATE)) {
    char message[160];
    snprintf(message, sizeof(message),
             "SetWindowPos(hidden HWND presentation resize %dx%d) failed err=%u",
             width, height, (unsigned) GetLastError());
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_SURFACE_UNAVAILABLE,
      context->presentation_width, context->presentation_height, message);
    return 0;
  }
  int32_t live_width = 0;
  int32_t live_height = 0;
  if (!sun_d3d12_wait_client_extent(context->presentation_hwnd, width, height,
                                    &live_width, &live_height)) {
    char message[160];
    snprintf(message, sizeof(message),
             "hidden HWND did not adopt resize extent %dx%d live=%dx%d",
             width, height, live_width, live_height);
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_RESIZE_NEEDED,
      live_width, live_height, message);
    return 0;
  }
  sun_d3d12_release(context->presentation_readback);
  context->presentation_readback = NULL;
  SunPfnDxgiSwapChainResizeBuffers resize_buffers =
    SUN_D3D12_METHOD(context->swapchain,
                     SUN_D3D12_INDEX_SWAPCHAIN_RESIZE_BUFFERS,
                     SunPfnDxgiSwapChainResizeBuffers);
  SunD3D12Result hr = resize_buffers(
    context->swapchain, 2u, (SunD3D12Uint) width, (SunD3D12Uint) height,
    SUN_DXGI_FORMAT_B8G8R8A8_UNORM, SUN_DXGI_SWAP_CHAIN_FLAG_NONE);
  if (hr != SUN_D3D12_S_OK) {
    char message[160];
    snprintf(message, sizeof(message),
             "IDXGISwapChain::ResizeBuffers(%dx%d flip-discard BGRA8) "
             "failed hr=0x%08x",
             width, height, (unsigned) hr);
    sun_d3d12_set_failure(context, "%s", message);
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_RESIZE_NEEDED,
      context->presentation_width, context->presentation_height, message);
    return 0;
  }
  if (!sun_d3d12_attach_swapchain_rtvs(context)) {
    const char *message = context->failure[0] != '\0'
                            ? context->failure
                            : "swapchain RTV rebuild failed after resize";
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_RESIZE_NEEDED,
      width, height, message);
    return 0;
  }
  SunD3D12Uint row_pitch =
    (((SunD3D12Uint) width * 4u) + 255u) & ~255u;
  SunD3D12Uint64 readback_size =
    (SunD3D12Uint64) row_pitch * (SunD3D12Uint64) height;
  if (!sun_d3d12_create_readback_buffer(
        context, (SunD3D12Size) readback_size,
        &context->presentation_readback)) {
    const char *message = context->failure[0] != '\0'
                            ? context->failure
                            : "swapchain readback buffer rebuild failed after resize";
    sun_d3d12_write_pres_result(
      out_status, out_diag, out_diag_bytes, SUN_D3D12_PRES_READBACK_FAILED,
      context->presentation_width, context->presentation_height, message);
    return 0;
  }
  context->presentation_width = width;
  context->presentation_height = height;
  context->presentation_resizes = context->presentation_resizes + 1;
  context->presentation_acquired = 0;
  context->presentation_rendered = 0;
  if (context->swapchain3 != NULL) {
    (void) sun_d3d12_current_buffer_index(context);
  } else {
    context->presentation_buffer_index = 0;
  }
  sun_d3d12_refresh_presentation_info(context);
  sun_d3d12_write_pres_result(out_status, out_diag, out_diag_bytes,
                              SUN_D3D12_PRES_OK, width, height, "");
  return 1;
}

SUN_D3D12_EXPORT
void moui_d3d12_presentation_dispose(uint64_t handle) {
  sun_d3d12_destroy_context((SunD3D12Context *) (uintptr_t) handle);
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_probe(moonbit_bytes_t out, int32_t out_bytes) {
  int status = SUN_D3D12_INIT_FAILED;
  SunD3D12Context *context = sun_d3d12_create_context(&status);
  const char *text = "";
  int32_t length = 0;
  if (context != NULL && status == SUN_D3D12_OK) {
    text = context->info;
    length = context->info_length;
  } else if (context != NULL && context->failure[0] != '\0') {
    text = context->failure;
    length = (int32_t) strlen(context->failure);
  } else if (status == SUN_D3D12_LOADER_MISSING) {
    text = "D3D12 or d3dcompiler_47.dll could not be loaded";
    length = (int32_t) strlen(text);
  } else if (status == SUN_D3D12_NO_ADAPTER) {
    text = "no D3D12 hardware or WARP adapter";
    length = (int32_t) strlen(text);
  } else if (status == SUN_D3D12_UNSUPPORTED) {
    text =
      "no D3D12 device supports feature level 11.0 or the offscreen visual pipeline";
    length = (int32_t) strlen(text);
  } else {
    text = "D3D12 initialization failed";
    length = (int32_t) strlen(text);
  }
  if (out != NULL && out_bytes > 0) {
    int32_t copy_length = length;
    if (copy_length > out_bytes) {
      copy_length = out_bytes;
    }
    if (copy_length > 0) {
      memcpy(out, text, (size_t) copy_length);
    }
    if (copy_length < out_bytes) {
      out[copy_length] = 0;
    }
  }
  sun_d3d12_destroy_context(context);
  return status;
}

SUN_D3D12_EXPORT
uint64_t moui_d3d12_context_create(void) {
  int status = SUN_D3D12_INIT_FAILED;
  SunD3D12Context *context = sun_d3d12_create_context(&status);
  if (context == NULL || status != SUN_D3D12_OK) {
    sun_d3d12_destroy_context(context);
    return 0;
  }
  return (uint64_t) (uintptr_t) context;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_context_info(uint64_t handle,
                                moonbit_bytes_t out,
                                int32_t out_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  if (context == NULL || out == NULL || out_bytes <= 0) {
    return 0;
  }
  const char *text = context->info;
  int32_t length = context->info_length;
  if (context->failure[0] != '\0') {
    text = context->failure;
    length = (int32_t) strlen(context->failure);
  }
  if (length > out_bytes) {
    length = out_bytes;
  }
  if (length > 0) {
    memcpy(out, text, (size_t) length);
  }
  return length;
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_draw_proof(uint64_t handle,
                              int32_t width,
                              int32_t height,
                              double red,
                              double green,
                              double blue,
                              double alpha,
                              moonbit_bytes_t vertices,
                              int32_t vertex_bytes,
                              moonbit_bytes_t items,
                              int32_t item_bytes,
                              moonbit_bytes_t shapes,
                              int32_t shape_bytes,
                              moonbit_bytes_t layers,
                              int32_t layer_bytes,
                              moonbit_bytes_t texture,
                              int32_t texture_bytes,
                              int32_t texture_width,
                              int32_t texture_height,
                              moonbit_bytes_t output,
                              int32_t output_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  return sun_d3d12_draw_proof(context, width, height, (float) red,
                              (float) green, (float) blue, (float) alpha,
                              vertices, vertex_bytes, items, item_bytes,
                              shapes, shape_bytes, layers, layer_bytes,
                              texture, texture_bytes, texture_width,
                              texture_height, output, output_bytes);
}

SUN_D3D12_EXPORT
int32_t moui_d3d12_draw_proof_two(uint64_t handle,
                                  int32_t width,
                                  int32_t height,
                                  double red,
                                  double green,
                                  double blue,
                                  double alpha,
                                  moonbit_bytes_t vertices,
                                  int32_t vertex_bytes,
                                  moonbit_bytes_t items,
                                  int32_t item_bytes,
                                  moonbit_bytes_t shapes,
                                  int32_t shape_bytes,
                                  moonbit_bytes_t layers,
                                  int32_t layer_bytes,
                                  moonbit_bytes_t texture0,
                                  int32_t texture0_bytes,
                                  int32_t texture0_width,
                                  int32_t texture0_height,
                                  moonbit_bytes_t texture1,
                                  int32_t texture1_bytes,
                                  int32_t texture1_width,
                                  int32_t texture1_height,
                                  moonbit_bytes_t output,
                                  int32_t output_bytes) {
  SunD3D12Context *context = (SunD3D12Context *) (uintptr_t) handle;
  return sun_d3d12_draw_proof_two(
    context, width, height, (float) red, (float) green, (float) blue,
    (float) alpha, vertices, vertex_bytes, items, item_bytes, shapes,
    shape_bytes, layers, layer_bytes, texture0, texture0_bytes,
    texture0_width, texture0_height, texture1, texture1_bytes,
    texture1_width, texture1_height, output, output_bytes);
}

SUN_D3D12_EXPORT
void moui_d3d12_context_release(uint64_t handle) {
  sun_d3d12_destroy_context((SunD3D12Context *) (uintptr_t) handle);
}

#endif  // _WIN32
