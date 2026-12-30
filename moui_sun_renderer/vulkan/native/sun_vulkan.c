// Internal Sun Vulkan backend: loader-resolved, offscreen, and deliberately
// dependency-free apart from the system Vulkan loader.
//
// The MoonBit package owns command lowering; this translation unit owns the
// Vulkan lifecycle and the proof pass. The vertex stream is the same 76-byte
// record the Metal route writes, so the visual shaders are a second consumer
// of one wire format rather than a parallel renderer.

#define _POSIX_C_SOURCE 199309L

#include "moonbit.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <time.h>

#include "vulkan_abi.h"
#include "sun_spirv.h"

#if defined(_WIN32)
#include <windows.h>
#define SUN_VK_LOADER_NAME "vulkan-1.dll"
typedef HMODULE SunVkLibrary;
#define SUN_VK_WIN32_WINDOW 1
#else
#include <dlfcn.h>
#define SUN_VK_LOADER_NAME "libvulkan.so.1"
typedef void *SunVkLibrary;
#if defined(__linux__) && !defined(SUN_NATIVE_WINDOW_UNAVAILABLE)
#if defined(__has_include)
#if __has_include(<X11/Xlib.h>)
#include <X11/Xlib.h>
#define SUN_VK_XLIB_WINDOW 1
#endif
#if __has_include(<xcb/xcb.h>)
#include <xcb/xcb.h>
#define SUN_VK_XCB_WINDOW 1
#endif
#endif
#endif
#endif

#ifndef SUN_VK_EXPORT
#define SUN_VK_EXPORT MOONBIT_FFI_EXPORT
#endif

#define SUN_VK_MAX_DEVICES 32
#define SUN_VK_INFO_BYTES 768
#define SUN_VK_VERTEX_BYTES 76
#define SUN_VK_ITEM_INTS 9
#define SUN_VK_ITEM_BYTES 36
#define SUN_VK_SHAPE_FLOATS 36
#define SUN_VK_SHAPE_BYTES 144
#define SUN_VK_PUSH_BYTES 80
// One layer record: 7 int32 + 4 float32 (44 bytes), matching
// MetalFrameGeometry::layer_bytes.
#define SUN_VK_LAYER_RECORD_BYTES 44

#define SUN_VK_OK 1
#define SUN_VK_LOADER_MISSING 2
#define SUN_VK_NO_PHYSICAL_DEVICE 3
#define SUN_VK_UNSUPPORTED 4
#define SUN_VK_INIT_FAILED 5

// Presentation status codes are kept separate from the offscreen probe status
// so the existing smoke contract stays byte-for-byte compatible.
#define SUN_VK_PRES_OK 1
#define SUN_VK_PRES_LOADER_MISSING 10
#define SUN_VK_PRES_ICD_MISSING 11
#define SUN_VK_PRES_SURFACE_UNAVAILABLE 12
#define SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED 13
#define SUN_VK_PRES_PRESENT_FAILED 14
#define SUN_VK_PRES_ACQUIRE_TIMEOUT 15
#define SUN_VK_PRES_RESIZE_NEEDED 16
#define SUN_VK_PRES_INIT_FAILED 17
#define SUN_VK_PRES_READBACK_FAILED 18
#define SUN_VK_PRES_INVALID_TARGET 19

#define SUN_VK_SURFACE_DEFAULT 0
#define SUN_VK_SURFACE_XLIB 1
#define SUN_VK_SURFACE_XCB 2
#define SUN_VK_SURFACE_WIN32 3

#define SUN_VK_ACQUIRE_TIMEOUT_NS 5000000000ULL
#define SUN_VK_SWAP_IMAGE_LIMIT 16

typedef void *(*SunPfnGetInstanceProcAddr)(VkInstance, const char *);
typedef VkResult (*SunPfnCreateInstance)(const VkInstanceCreateInfo *,
                                         const void *,
                                         VkInstance *);
typedef void (*SunPfnDestroyInstance)(VkInstance, const void *);
typedef VkResult (*SunPfnEnumeratePhysicalDevices)(VkInstance,
                                                   uint32_t *,
                                                   VkPhysicalDevice *);
typedef void (*SunPfnGetPhysicalDeviceProperties)(
  VkPhysicalDevice,
  VkPhysicalDevicePropertiesPrefix *);
typedef void (*SunPfnGetPhysicalDeviceFeatures)(
  VkPhysicalDevice,
  VkPhysicalDeviceFeatures *);
typedef void (*SunPfnGetPhysicalDeviceQueueFamilyProperties)(
  VkPhysicalDevice,
  uint32_t *,
  VkQueueFamilyProperties *);
typedef void (*SunPfnGetPhysicalDeviceFormatProperties)(
  VkPhysicalDevice,
  uint32_t,
  VkFormatProperties *);
typedef void (*SunPfnGetPhysicalDeviceMemoryProperties)(
  VkPhysicalDevice,
  VkPhysicalDeviceMemoryProperties *);
typedef VkResult (*SunPfnEnumerateDeviceExtensionProperties)(
  VkPhysicalDevice,
  const char *,
  uint32_t *,
  VkExtensionProperties *);
typedef VkResult (*SunPfnCreateDevice)(VkPhysicalDevice,
                                       const VkDeviceCreateInfo *,
                                       const void *,
                                       VkDevice *);
typedef void (*SunPfnDestroyDevice)(VkDevice, const void *);
typedef void (*SunPfnGetDeviceQueue)(VkDevice,
                                     uint32_t,
                                     uint32_t,
                                     VkQueue *);
typedef VkResult (*SunPfnCreateCommandPool)(VkDevice,
                                            const VkCommandPoolCreateInfo *,
                                            const void *,
                                            VkCommandPool *);
typedef void (*SunPfnDestroyCommandPool)(VkDevice, VkCommandPool, const void *);
typedef VkResult (*SunPfnAllocateCommandBuffers)(
  VkDevice,
  const VkCommandBufferAllocateInfo *,
  VkCommandBuffer *);
typedef void (*SunPfnFreeCommandBuffers)(VkDevice,
                                         VkCommandPool,
                                         uint32_t,
                                         const VkCommandBuffer *);
typedef VkResult (*SunPfnBeginCommandBuffer)(VkCommandBuffer,
                                             const VkCommandBufferBeginInfo *);
typedef VkResult (*SunPfnEndCommandBuffer)(VkCommandBuffer);
typedef void (*SunPfnCmdBeginRenderPass)(VkCommandBuffer,
                                         const VkRenderPassBeginInfo *,
                                         uint32_t);
typedef void (*SunPfnCmdEndRenderPass)(VkCommandBuffer);
typedef void (*SunPfnCmdBindPipeline)(VkCommandBuffer, uint32_t, VkPipeline);
typedef void (*SunPfnCmdSetViewport)(VkCommandBuffer,
                                     uint32_t,
                                     uint32_t,
                                     const VkViewport *);
typedef void (*SunPfnCmdSetScissor)(VkCommandBuffer,
                                    uint32_t,
                                    uint32_t,
                                    const VkRect2D *);
typedef void (*SunPfnCmdBindVertexBuffers)(VkCommandBuffer,
                                           uint32_t,
                                           uint32_t,
                                           const VkBuffer *,
                                           const VkDeviceSize *);
typedef void (*SunPfnCmdPushConstants)(VkCommandBuffer,
                                       VkPipelineLayout,
                                       uint32_t,
                                       uint32_t,
                                       uint32_t,
                                       const void *);
typedef void (*SunPfnCmdDraw)(VkCommandBuffer,
                              uint32_t,
                              uint32_t,
                              uint32_t,
                              uint32_t);
typedef void (*SunPfnCmdWriteTimestamp)(VkCommandBuffer,
                                        uint32_t,
                                        VkQueryPool,
                                        uint32_t);
typedef void (*SunPfnCmdBeginQuery)(VkCommandBuffer,
                                    VkQueryPool,
                                    uint32_t,
                                    VkFlags);
typedef void (*SunPfnCmdEndQuery)(VkCommandBuffer,
                                  VkQueryPool,
                                  uint32_t);
typedef void (*SunPfnCmdResetQueryPool)(VkCommandBuffer,
                                        VkQueryPool,
                                        uint32_t,
                                        uint32_t);
typedef VkResult (*SunPfnCreateQueryPool)(VkDevice,
                                          const VkQueryPoolCreateInfo *,
                                          const void *,
                                          VkQueryPool *);
typedef void (*SunPfnDestroyQueryPool)(VkDevice, VkQueryPool, const void *);
typedef VkResult (*SunPfnGetQueryPoolResults)(VkDevice,
                                              VkQueryPool,
                                              uint32_t,
                                              uint32_t,
                                              VkDeviceSize,
                                              void *,
                                              uint32_t);
typedef VkResult (*SunPfnResetQueryPool)(VkDevice,
                                         VkQueryPool,
                                         uint32_t,
                                         uint32_t);
typedef void (*SunPfnCmdCopyImageToBuffer)(VkCommandBuffer,
                                           VkImage,
                                           uint32_t,
                                           VkBuffer,
                                           uint32_t,
                                           const VkBufferImageCopy *);
typedef void (*SunPfnCmdCopyBufferToImage)(VkCommandBuffer,
                                           VkBuffer,
                                           VkImage,
                                           uint32_t,
                                           uint32_t,
                                           const VkBufferImageCopy *);
typedef void (*SunPfnCmdBindDescriptorSets)(VkCommandBuffer,
                                            uint32_t,
                                            VkPipelineLayout,
                                            uint32_t,
                                            uint32_t,
                                            const VkDescriptorSet *,
                                            uint32_t,
                                            const uint32_t *);
typedef void (*SunPfnCmdPipelineBarrier)(VkCommandBuffer,
                                         uint32_t,
                                         uint32_t,
                                         uint32_t,
                                         uint32_t,
                                         const void *,
                                         uint32_t,
                                         const void *,
                                         uint32_t,
                                         const VkImageMemoryBarrier *);
typedef VkResult (*SunPfnCreateImage)(VkDevice,
                                      const VkImageCreateInfo *,
                                      const void *,
                                      VkImage *);
typedef void (*SunPfnDestroyImage)(VkDevice, VkImage, const void *);
typedef VkResult (*SunPfnCreateImageView)(VkDevice,
                                          const VkImageViewCreateInfo *,
                                          const void *,
                                          VkImageView *);
typedef void (*SunPfnDestroyImageView)(VkDevice, VkImageView, const void *);
typedef void (*SunPfnGetImageMemoryRequirements)(VkDevice,
                                                 VkImage,
                                                 VkMemoryRequirements *);
typedef VkResult (*SunPfnAllocateMemory)(VkDevice,
                                         const VkMemoryAllocateInfo *,
                                         const void *,
                                         VkDeviceMemory *);
typedef void (*SunPfnFreeMemory)(VkDevice, VkDeviceMemory, const void *);
typedef VkResult (*SunPfnBindImageMemory)(VkDevice,
                                          VkImage,
                                          VkDeviceMemory,
                                          VkDeviceSize);
typedef VkResult (*SunPfnCreateRenderPass)(VkDevice,
                                           const VkRenderPassCreateInfo *,
                                           const void *,
                                           VkRenderPass *);
typedef void (*SunPfnDestroyRenderPass)(VkDevice, VkRenderPass, const void *);
typedef VkResult (*SunPfnCreateFramebuffer)(VkDevice,
                                             const VkFramebufferCreateInfo *,
                                             const void *,
                                             VkFramebuffer *);
typedef void (*SunPfnDestroyFramebuffer)(VkDevice,
                                         VkFramebuffer,
                                         const void *);
typedef VkResult (*SunPfnCreateBuffer)(VkDevice,
                                       const VkBufferCreateInfo *,
                                       const void *,
                                       VkBuffer *);
typedef void (*SunPfnDestroyBuffer)(VkDevice, VkBuffer, const void *);
typedef void (*SunPfnGetBufferMemoryRequirements)(VkDevice,
                                                  VkBuffer,
                                                  VkMemoryRequirements *);
typedef VkResult (*SunPfnBindBufferMemory)(VkDevice,
                                           VkBuffer,
                                           VkDeviceMemory,
                                           VkDeviceSize);
typedef VkResult (*SunPfnMapMemory)(VkDevice,
                                    VkDeviceMemory,
                                    VkDeviceSize,
                                    VkDeviceSize,
                                    uint32_t,
                                    void **);
typedef void (*SunPfnUnmapMemory)(VkDevice, VkDeviceMemory);
typedef VkResult (*SunPfnCreateShaderModule)(VkDevice,
                                              const VkShaderModuleCreateInfo *,
                                              const void *,
                                              VkShaderModule *);
typedef void (*SunPfnDestroyShaderModule)(VkDevice,
                                          VkShaderModule,
                                          const void *);
typedef VkResult (*SunPfnCreatePipelineLayout)(
  VkDevice,
  const VkPipelineLayoutCreateInfo *,
  const void *,
  VkPipelineLayout *);
typedef void (*SunPfnDestroyPipelineLayout)(VkDevice,
                                            VkPipelineLayout,
                                            const void *);
typedef VkResult (*SunPfnCreateGraphicsPipelines)(
  VkDevice,
  VkPipelineCache,
  uint32_t,
  const VkGraphicsPipelineCreateInfo *,
  const void *,
  VkPipeline *);
typedef void (*SunPfnDestroyPipeline)(VkDevice, VkPipeline, const void *);
typedef VkResult (*SunPfnCreateDescriptorSetLayout)(
  VkDevice,
  const VkDescriptorSetLayoutCreateInfo *,
  const void *,
  VkDescriptorSetLayout *);
typedef void (*SunPfnDestroyDescriptorSetLayout)(VkDevice,
                                                 VkDescriptorSetLayout,
                                                 const void *);
typedef VkResult (*SunPfnCreateDescriptorPool)(
  VkDevice,
  const VkDescriptorPoolCreateInfo *,
  const void *,
  VkDescriptorPool *);
typedef void (*SunPfnDestroyDescriptorPool)(VkDevice,
                                            VkDescriptorPool,
                                            const void *);
typedef VkResult (*SunPfnAllocateDescriptorSets)(
  VkDevice,
  const VkDescriptorSetAllocateInfo *,
  VkDescriptorSet *);
typedef void (*SunPfnUpdateDescriptorSets)(VkDevice,
                                           uint32_t,
                                           const VkWriteDescriptorSet *,
                                           uint32_t,
                                           const void *);
typedef VkResult (*SunPfnCreateSampler)(VkDevice,
                                        const VkSamplerCreateInfo *,
                                        const void *,
                                        VkSampler *);
typedef void (*SunPfnDestroySampler)(VkDevice, VkSampler, const void *);
typedef VkResult (*SunPfnCreateFence)(VkDevice,
                                      const VkFenceCreateInfo *,
                                      const void *,
                                      VkFence *);
typedef void (*SunPfnDestroyFence)(VkDevice, VkFence, const void *);
typedef VkResult (*SunPfnResetFences)(VkDevice, uint32_t, const VkFence *);
typedef VkResult (*SunPfnWaitForFences)(VkDevice,
                                        uint32_t,
                                        const VkFence *,
                                        uint32_t,
                                        uint64_t);
typedef VkResult (*SunPfnQueueSubmit)(VkQueue,
                                      uint32_t,
                                      const VkSubmitInfo *,
                                      VkFence);
typedef VkResult (*SunPfnQueueWaitIdle)(VkQueue);
typedef void *(*SunPfnGetDeviceProcAddr)(VkDevice, const char *);
typedef VkResult (*SunPfnCreateXlibSurfaceKHR)(
  VkInstance,
  const VkXlibSurfaceCreateInfoKHR *,
  const void *,
  VkSurfaceKHR *);
typedef VkResult (*SunPfnCreateXcbSurfaceKHR)(
  VkInstance,
  const VkXcbSurfaceCreateInfoKHR *,
  const void *,
  VkSurfaceKHR *);
typedef VkResult (*SunPfnCreateWin32SurfaceKHR)(
  VkInstance,
  const VkWin32SurfaceCreateInfoKHR *,
  const void *,
  VkSurfaceKHR *);
typedef void (*SunPfnDestroySurfaceKHR)(VkInstance,
                                        VkSurfaceKHR,
                                        const void *);
typedef VkResult (*SunPfnGetPhysicalDeviceSurfaceSupportKHR)(VkPhysicalDevice,
                                                              uint32_t,
                                                              VkSurfaceKHR,
                                                              VkBool32 *);
typedef VkResult (*SunPfnGetPhysicalDeviceSurfaceCapabilitiesKHR)(
  VkPhysicalDevice,
  VkSurfaceKHR,
  VkSurfaceCapabilitiesKHR *);
typedef VkResult (*SunPfnGetPhysicalDeviceSurfaceFormatsKHR)(
  VkPhysicalDevice,
  VkSurfaceKHR,
  uint32_t *,
  VkSurfaceFormatKHR *);
typedef VkResult (*SunPfnGetPhysicalDeviceSurfacePresentModesKHR)(
  VkPhysicalDevice,
  VkSurfaceKHR,
  uint32_t *,
  uint32_t *);
typedef VkResult (*SunPfnCreateSwapchainKHR)(VkDevice,
                                             const VkSwapchainCreateInfoKHR *,
                                             const void *,
                                             VkSwapchainKHR *);
typedef void (*SunPfnDestroySwapchainKHR)(VkDevice,
                                          VkSwapchainKHR,
                                          const void *);
typedef VkResult (*SunPfnGetSwapchainImagesKHR)(VkDevice,
                                                VkSwapchainKHR,
                                                uint32_t *,
                                                VkImage *);
typedef VkResult (*SunPfnAcquireNextImageKHR)(VkDevice,
                                              VkSwapchainKHR,
                                              uint64_t,
                                              VkSemaphore,
                                              VkFence,
                                              uint32_t *);
typedef VkResult (*SunPfnQueuePresentKHR)(VkQueue,
                                          const VkPresentInfoKHR *);

typedef struct {
  SunPfnGetInstanceProcAddr get_instance_proc;
  SunPfnCreateInstance create_instance;
  SunPfnDestroyInstance destroy_instance;
  SunPfnEnumeratePhysicalDevices enumerate_physical_devices;
  SunPfnGetPhysicalDeviceProperties get_physical_device_properties;
  SunPfnGetPhysicalDeviceFeatures get_physical_device_features;
  SunPfnGetPhysicalDeviceQueueFamilyProperties
    get_physical_device_queue_family_properties;
  SunPfnGetPhysicalDeviceFormatProperties get_physical_device_format_properties;
  SunPfnGetPhysicalDeviceMemoryProperties get_physical_device_memory_properties;
  SunPfnEnumerateDeviceExtensionProperties
    enumerate_device_extension_properties;
  SunPfnCreateDevice create_device;
  SunPfnDestroyDevice destroy_device;
  SunPfnGetDeviceQueue get_device_queue;
  SunPfnCreateCommandPool create_command_pool;
  SunPfnDestroyCommandPool destroy_command_pool;
  SunPfnAllocateCommandBuffers allocate_command_buffers;
  SunPfnFreeCommandBuffers free_command_buffers;
  SunPfnBeginCommandBuffer begin_command_buffer;
  SunPfnEndCommandBuffer end_command_buffer;
  SunPfnCmdBeginRenderPass cmd_begin_render_pass;
  SunPfnCmdEndRenderPass cmd_end_render_pass;
  SunPfnCmdBindPipeline cmd_bind_pipeline;
  SunPfnCmdSetViewport cmd_set_viewport;
  SunPfnCmdSetScissor cmd_set_scissor;
  SunPfnCmdBindVertexBuffers cmd_bind_vertex_buffers;
  SunPfnCmdPushConstants cmd_push_constants;
  SunPfnCmdDraw cmd_draw;
  SunPfnCmdWriteTimestamp cmd_write_timestamp;
  SunPfnCmdBeginQuery cmd_begin_query;
  SunPfnCmdEndQuery cmd_end_query;
  SunPfnCmdResetQueryPool cmd_reset_query_pool;
  SunPfnCreateQueryPool create_query_pool;
  SunPfnDestroyQueryPool destroy_query_pool;
  SunPfnGetQueryPoolResults get_query_pool_results;
  SunPfnResetQueryPool reset_query_pool;
  SunPfnCmdCopyImageToBuffer cmd_copy_image_to_buffer;
  SunPfnCmdCopyBufferToImage cmd_copy_buffer_to_image;
  SunPfnCmdBindDescriptorSets cmd_bind_descriptor_sets;
  SunPfnCmdPipelineBarrier cmd_pipeline_barrier;
  SunPfnCreateImage create_image;
  SunPfnDestroyImage destroy_image;
  SunPfnCreateImageView create_image_view;
  SunPfnDestroyImageView destroy_image_view;
  SunPfnGetImageMemoryRequirements get_image_memory_requirements;
  SunPfnAllocateMemory allocate_memory;
  SunPfnFreeMemory free_memory;
  SunPfnBindImageMemory bind_image_memory;
  SunPfnCreateRenderPass create_render_pass;
  SunPfnDestroyRenderPass destroy_render_pass;
  SunPfnCreateFramebuffer create_framebuffer;
  SunPfnDestroyFramebuffer destroy_framebuffer;
  SunPfnCreateBuffer create_buffer;
  SunPfnDestroyBuffer destroy_buffer;
  SunPfnGetBufferMemoryRequirements get_buffer_memory_requirements;
  SunPfnBindBufferMemory bind_buffer_memory;
  SunPfnMapMemory map_memory;
  SunPfnUnmapMemory unmap_memory;
  SunPfnCreateShaderModule create_shader_module;
  SunPfnDestroyShaderModule destroy_shader_module;
  SunPfnCreatePipelineLayout create_pipeline_layout;
  SunPfnDestroyPipelineLayout destroy_pipeline_layout;
  SunPfnCreateGraphicsPipelines create_graphics_pipelines;
  SunPfnDestroyPipeline destroy_pipeline;
  SunPfnCreateDescriptorSetLayout create_descriptor_set_layout;
  SunPfnDestroyDescriptorSetLayout destroy_descriptor_set_layout;
  SunPfnCreateDescriptorPool create_descriptor_pool;
  SunPfnDestroyDescriptorPool destroy_descriptor_pool;
  SunPfnAllocateDescriptorSets allocate_descriptor_sets;
  SunPfnUpdateDescriptorSets update_descriptor_sets;
  SunPfnCreateSampler create_sampler;
  SunPfnDestroySampler destroy_sampler;
  SunPfnCreateFence create_fence;
  SunPfnDestroyFence destroy_fence;
  SunPfnResetFences reset_fences;
  SunPfnWaitForFences wait_for_fences;
  SunPfnQueueSubmit queue_submit;
  SunPfnQueueWaitIdle queue_wait_idle;
  SunPfnGetDeviceProcAddr get_device_proc;
  SunPfnCreateXlibSurfaceKHR create_xlib_surface;
  SunPfnCreateXcbSurfaceKHR create_xcb_surface;
  SunPfnCreateWin32SurfaceKHR create_win32_surface;
  SunPfnDestroySurfaceKHR destroy_surface;
  SunPfnGetPhysicalDeviceSurfaceSupportKHR
    get_physical_device_surface_support;
  SunPfnGetPhysicalDeviceSurfaceCapabilitiesKHR
    get_physical_device_surface_capabilities;
  SunPfnGetPhysicalDeviceSurfaceFormatsKHR
    get_physical_device_surface_formats;
  SunPfnGetPhysicalDeviceSurfacePresentModesKHR
    get_physical_device_surface_present_modes;
  SunPfnCreateSwapchainKHR create_swapchain;
  SunPfnDestroySwapchainKHR destroy_swapchain;
  SunPfnGetSwapchainImagesKHR get_swapchain_images;
  SunPfnAcquireNextImageKHR acquire_next_image;
  SunPfnQueuePresentKHR queue_present;
} SunVkApi;

typedef struct {
  VkImage image;
  VkImageView view;
  VkDeviceMemory memory;
  VkRenderPass render_pass;
  VkFramebuffer framebuffer;
  VkPipeline pipeline;
  VkPipeline image_pipeline;
  VkPipeline composite_pipeline;
  VkPipeline text_pipeline;
  int32_t width;
  int32_t height;
} SunVkTarget;

typedef struct {
  VkImage image;
  VkImageView view;
  VkDeviceMemory memory;
  VkSampler sampler;
  VkDescriptorPool pool;
  VkDescriptorSet set;
  VkBuffer staging;
  VkDeviceMemory staging_memory;
  void *staging_mapped;
} SunVkTexture;

typedef struct {
  SunVkLibrary library;
  SunVkApi api;
  VkInstance instance;
  VkPhysicalDevice physical_device;
  VkDevice device;
  VkQueue queue;
  uint32_t queue_family;
  VkCommandPool command_pool;
  VkFence fence;
  VkPipelineLayout pipeline_layout;
  VkDescriptorSetLayout descriptor_set_layout;
  VkShaderModule vertex_shader;
  VkShaderModule visual_shader;
  VkShaderModule image_shader;
  VkShaderModule composite_shader;
  VkShaderModule text_shader;
  VkPhysicalDeviceMemoryProperties memory_properties;
  float timestamp_period;
  uint32_t timestamp_valid_bits;
  uint32_t device_type_value;
  uint32_t pipeline_statistics_feature_supported;
  uint32_t pipeline_statistics_extension_advertised;
  char info[SUN_VK_INFO_BYTES];
  uint32_t info_len;
} SunVkContext;

static void sun_vk_destroy_context(SunVkContext *context);

static void sun_vk_copy_info(SunVkContext *context, const char *text) {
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
  context->info_len = (uint32_t)length;
}

static void *sun_vk_lookup(SunVkContext *context, const char *name) {
  if (context == NULL || context->api.get_instance_proc == NULL) {
    return NULL;
  }
  return context->api.get_instance_proc(context->instance, name);
}

// Device-level entry points must be resolved through vkGetDeviceProcAddr
// once the device exists; vkGetInstanceProcAddr returns dispatchable
// trampolines that fault on llvmpipe for query-pool functions.
static void *sun_vk_lookup_device(SunVkContext *context, const char *name) {
  if (context == NULL || context->device == 0 ||
      context->api.get_device_proc == NULL) {
    return NULL;
  }
  void *proc = context->api.get_device_proc(context->device, name);
  if (proc != NULL) {
    return proc;
  }
  return sun_vk_lookup(context, name);
}

#define SUN_VK_LOAD(context, field, name)                                       \
  do {                                                                         \
    void *sun_vk_proc = sun_vk_lookup(context, name);                            \
    if (sun_vk_proc == NULL) {                                                  \
      return 0;                                                                  \
    }                                                                            \
    memcpy(&(context)->api.field, &sun_vk_proc, sizeof(sun_vk_proc));            \
  } while (0)

#define SUN_VK_LOAD_OPTIONAL(context, field, name)                              \
  do {                                                                         \
    void *sun_vk_proc = sun_vk_lookup(context, name);                            \
    if (sun_vk_proc != NULL) {                                                   \
      memcpy(&(context)->api.field, &sun_vk_proc, sizeof(sun_vk_proc));          \
    }                                                                            \
  } while (0)

static int sun_vk_load_instance_procs(SunVkContext *context) {
  SUN_VK_LOAD(context, destroy_instance, "vkDestroyInstance");
  SUN_VK_LOAD(context, enumerate_physical_devices, "vkEnumeratePhysicalDevices");
  SUN_VK_LOAD(context, get_physical_device_properties,
              "vkGetPhysicalDeviceProperties");
  SUN_VK_LOAD_OPTIONAL(context, get_physical_device_features,
                       "vkGetPhysicalDeviceFeatures");
  SUN_VK_LOAD(context, get_physical_device_queue_family_properties,
              "vkGetPhysicalDeviceQueueFamilyProperties");
  SUN_VK_LOAD(context, get_physical_device_format_properties,
              "vkGetPhysicalDeviceFormatProperties");
  SUN_VK_LOAD(context, get_physical_device_memory_properties,
              "vkGetPhysicalDeviceMemoryProperties");
  SUN_VK_LOAD_OPTIONAL(context, enumerate_device_extension_properties,
                       "vkEnumerateDeviceExtensionProperties");
  SUN_VK_LOAD(context, create_device, "vkCreateDevice");
  return 1;
}

static int sun_vk_load_device_procs(SunVkContext *context) {
  SUN_VK_LOAD(context, get_device_proc, "vkGetDeviceProcAddr");
  SUN_VK_LOAD(context, destroy_device, "vkDestroyDevice");
  SUN_VK_LOAD(context, get_device_queue, "vkGetDeviceQueue");
  SUN_VK_LOAD(context, create_command_pool, "vkCreateCommandPool");
  SUN_VK_LOAD(context, destroy_command_pool, "vkDestroyCommandPool");
  SUN_VK_LOAD(context, allocate_command_buffers, "vkAllocateCommandBuffers");
  SUN_VK_LOAD(context, free_command_buffers, "vkFreeCommandBuffers");
  SUN_VK_LOAD(context, begin_command_buffer, "vkBeginCommandBuffer");
  SUN_VK_LOAD(context, end_command_buffer, "vkEndCommandBuffer");
  SUN_VK_LOAD(context, cmd_begin_render_pass, "vkCmdBeginRenderPass");
  SUN_VK_LOAD(context, cmd_end_render_pass, "vkCmdEndRenderPass");
  SUN_VK_LOAD(context, cmd_bind_pipeline, "vkCmdBindPipeline");
  SUN_VK_LOAD(context, cmd_set_viewport, "vkCmdSetViewport");
  SUN_VK_LOAD(context, cmd_set_scissor, "vkCmdSetScissor");
  SUN_VK_LOAD(context, cmd_bind_vertex_buffers, "vkCmdBindVertexBuffers");
  SUN_VK_LOAD(context, cmd_push_constants, "vkCmdPushConstants");
  SUN_VK_LOAD(context, cmd_draw, "vkCmdDraw");
  SUN_VK_LOAD(context, cmd_write_timestamp, "vkCmdWriteTimestamp");
  {
    // Query commands must be resolved through vkGetDeviceProcAddr only; the
    // instance trampolines fault on llvmpipe. These are optional so normal
    // proof/presentation contexts never require pipeline-statistics support.
    void *proc = NULL;
    if (context->api.get_device_proc != NULL) {
      proc = context->api.get_device_proc(context->device,
                                          "vkCmdBeginQuery");
    }
    if (proc != NULL) {
      memcpy(&context->api.cmd_begin_query, &proc, sizeof(proc));
    }
    proc = NULL;
    if (context->api.get_device_proc != NULL) {
      proc = context->api.get_device_proc(context->device,
                                          "vkCmdEndQuery");
    }
    if (proc != NULL) {
      memcpy(&context->api.cmd_end_query, &proc, sizeof(proc));
    }
    proc = NULL;
    if (context->api.get_device_proc != NULL) {
      proc = context->api.get_device_proc(context->device,
                                          "vkCmdResetQueryPool");
    }
    if (proc != NULL) {
      memcpy(&context->api.cmd_reset_query_pool, &proc, sizeof(proc));
    }
  }
  {
    void *proc = sun_vk_lookup_device(context, "vkCreateQueryPool");
    if (proc == NULL) {
      return 0;
    }
    memcpy(&context->api.create_query_pool, &proc, sizeof(proc));
  }
  {
    void *proc = sun_vk_lookup_device(context, "vkDestroyQueryPool");
    if (proc == NULL) {
      return 0;
    }
    memcpy(&context->api.destroy_query_pool, &proc, sizeof(proc));
  }
  {
    void *proc = sun_vk_lookup_device(context, "vkGetQueryPoolResults");
    if (proc == NULL) {
      return 0;
    }
    memcpy(&context->api.get_query_pool_results, &proc, sizeof(proc));
  }
  {
    // vkResetQueryPool is optional: every timed draw overwrites both query
    // slots with vkCmdWriteTimestamp before reading them, so a pool that
    // cannot be reset (some loaders do not dispatch it) still yields fresh
    // results. Resolve it through vkGetDeviceProcAddr only -- the instance
    // trampoline for this function faults on llvmpipe, so never fall back.
    void *proc = NULL;
    if (context->api.get_device_proc != NULL) {
      proc = context->api.get_device_proc(context->device,
                                          "vkResetQueryPool");
    }
    if (proc != NULL) {
      memcpy(&context->api.reset_query_pool, &proc, sizeof(proc));
    }
  }
  SUN_VK_LOAD(context, cmd_copy_image_to_buffer, "vkCmdCopyImageToBuffer");
  SUN_VK_LOAD(context, cmd_copy_buffer_to_image, "vkCmdCopyBufferToImage");
  SUN_VK_LOAD(context, cmd_bind_descriptor_sets, "vkCmdBindDescriptorSets");
  SUN_VK_LOAD(context, cmd_pipeline_barrier, "vkCmdPipelineBarrier");
  SUN_VK_LOAD(context, create_image, "vkCreateImage");
  SUN_VK_LOAD(context, destroy_image, "vkDestroyImage");
  SUN_VK_LOAD(context, create_image_view, "vkCreateImageView");
  SUN_VK_LOAD(context, destroy_image_view, "vkDestroyImageView");
  SUN_VK_LOAD(context, get_image_memory_requirements,
              "vkGetImageMemoryRequirements");
  SUN_VK_LOAD(context, allocate_memory, "vkAllocateMemory");
  SUN_VK_LOAD(context, free_memory, "vkFreeMemory");
  SUN_VK_LOAD(context, bind_image_memory, "vkBindImageMemory");
  SUN_VK_LOAD(context, create_render_pass, "vkCreateRenderPass");
  SUN_VK_LOAD(context, destroy_render_pass, "vkDestroyRenderPass");
  SUN_VK_LOAD(context, create_framebuffer, "vkCreateFramebuffer");
  SUN_VK_LOAD(context, destroy_framebuffer, "vkDestroyFramebuffer");
  SUN_VK_LOAD(context, create_buffer, "vkCreateBuffer");
  SUN_VK_LOAD(context, destroy_buffer, "vkDestroyBuffer");
  SUN_VK_LOAD(context, get_buffer_memory_requirements,
              "vkGetBufferMemoryRequirements");
  SUN_VK_LOAD(context, bind_buffer_memory, "vkBindBufferMemory");
  SUN_VK_LOAD(context, map_memory, "vkMapMemory");
  SUN_VK_LOAD(context, unmap_memory, "vkUnmapMemory");
  SUN_VK_LOAD(context, create_shader_module, "vkCreateShaderModule");
  SUN_VK_LOAD(context, destroy_shader_module, "vkDestroyShaderModule");
  SUN_VK_LOAD(context, create_pipeline_layout, "vkCreatePipelineLayout");
  SUN_VK_LOAD(context, destroy_pipeline_layout, "vkDestroyPipelineLayout");
  SUN_VK_LOAD(context, create_graphics_pipelines, "vkCreateGraphicsPipelines");
  SUN_VK_LOAD(context, destroy_pipeline, "vkDestroyPipeline");
  SUN_VK_LOAD(context, create_descriptor_set_layout,
              "vkCreateDescriptorSetLayout");
  SUN_VK_LOAD(context, destroy_descriptor_set_layout,
              "vkDestroyDescriptorSetLayout");
  SUN_VK_LOAD(context, create_descriptor_pool, "vkCreateDescriptorPool");
  SUN_VK_LOAD(context, destroy_descriptor_pool, "vkDestroyDescriptorPool");
  SUN_VK_LOAD(context, allocate_descriptor_sets,
              "vkAllocateDescriptorSets");
  SUN_VK_LOAD(context, update_descriptor_sets, "vkUpdateDescriptorSets");
  SUN_VK_LOAD(context, create_sampler, "vkCreateSampler");
  SUN_VK_LOAD(context, destroy_sampler, "vkDestroySampler");
  SUN_VK_LOAD(context, create_fence, "vkCreateFence");
  SUN_VK_LOAD(context, destroy_fence, "vkDestroyFence");
  SUN_VK_LOAD(context, reset_fences, "vkResetFences");
  SUN_VK_LOAD(context, wait_for_fences, "vkWaitForFences");
  SUN_VK_LOAD(context, queue_submit, "vkQueueSubmit");
  SUN_VK_LOAD(context, queue_wait_idle, "vkQueueWaitIdle");
  SUN_VK_LOAD(context, get_device_proc, "vkGetDeviceProcAddr");
  return 1;
}

// Surface and swapchain entry points are optional for the offscreen path and
// are required only for native-window presentation. Keeping these loads out of
// the base loaders leaves the existing offscreen route unchanged.
static int sun_vk_load_surface_instance_procs(SunVkContext *context) {
  SUN_VK_LOAD(context, destroy_surface, "vkDestroySurfaceKHR");
  SUN_VK_LOAD(context, get_physical_device_surface_support,
              "vkGetPhysicalDeviceSurfaceSupportKHR");
  SUN_VK_LOAD(context, get_physical_device_surface_capabilities,
              "vkGetPhysicalDeviceSurfaceCapabilitiesKHR");
  SUN_VK_LOAD(context, get_physical_device_surface_formats,
              "vkGetPhysicalDeviceSurfaceFormatsKHR");
  SUN_VK_LOAD(context, get_physical_device_surface_present_modes,
              "vkGetPhysicalDeviceSurfacePresentModesKHR");
#if defined(SUN_VK_XLIB_WINDOW)
  SUN_VK_LOAD_OPTIONAL(context, create_xlib_surface, "vkCreateXlibSurfaceKHR");
#endif
#if defined(SUN_VK_XCB_WINDOW)
  SUN_VK_LOAD_OPTIONAL(context, create_xcb_surface, "vkCreateXcbSurfaceKHR");
#elif defined(SUN_VK_WIN32_WINDOW)
  SUN_VK_LOAD_OPTIONAL(context, create_win32_surface, "vkCreateWin32SurfaceKHR");
#endif
  return 1;
}

static int sun_vk_load_swapchain_device_procs(SunVkContext *context) {
  #define SUN_VK_LOAD_DEVICE(context, field, name)                               \
    do {                                                                         \
      void *sun_vk_proc = NULL;                                                  \
      if ((context)->api.get_device_proc != NULL && (context)->device != 0) {    \
        sun_vk_proc =                                                            \
          (context)->api.get_device_proc((context)->device, (name));             \
      }                                                                          \
      if (sun_vk_proc == NULL) {                                                 \
        sun_vk_proc = sun_vk_lookup((context), (name));                          \
      }                                                                          \
      if (sun_vk_proc == NULL) {                                                 \
        return 0;                                                                \
      }                                                                          \
      memcpy(&(context)->api.field, &sun_vk_proc, sizeof(sun_vk_proc));          \
    } while (0)
  SUN_VK_LOAD_DEVICE(context, create_swapchain, "vkCreateSwapchainKHR");
  SUN_VK_LOAD_DEVICE(context, destroy_swapchain, "vkDestroySwapchainKHR");
  SUN_VK_LOAD_DEVICE(context, get_swapchain_images, "vkGetSwapchainImagesKHR");
  SUN_VK_LOAD_DEVICE(context, acquire_next_image, "vkAcquireNextImageKHR");
  SUN_VK_LOAD_DEVICE(context, queue_present, "vkQueuePresentKHR");
  #undef SUN_VK_LOAD_DEVICE
  return 1;
}

#undef SUN_VK_LOAD

static uint32_t sun_vk_device_type_value(uint32_t type) {
  switch (type) {
    case VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU:
      return 5;
    case VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU:
      return 4;
    case VK_PHYSICAL_DEVICE_TYPE_VIRTUAL_GPU:
      return 3;
    case VK_PHYSICAL_DEVICE_TYPE_CPU:
      return 2;
    default:
      return 1;
  }
}

static const char *sun_vk_device_type_name(uint32_t type) {
  switch (type) {
    case VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU:
      return "discrete";
    case VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU:
      return "integrated";
    case VK_PHYSICAL_DEVICE_TYPE_VIRTUAL_GPU:
      return "virtual";
    case VK_PHYSICAL_DEVICE_TYPE_CPU:
      return "cpu";
    default:
      return "other";
  }
}

static void sun_vk_format_api(uint32_t version, char *out, size_t out_size) {
  uint32_t major = version >> 22;
  uint32_t minor = (version >> 12) & 0x3ff;
  uint32_t patch = version & 0xfff;
  snprintf(out, out_size, "%u.%u.%u", major, minor, patch);
}

static int sun_vk_memory_type(SunVkContext *context,
                              uint32_t type_bits,
                              VkFlags required,
                              uint32_t *out_index) {
  for (uint32_t i = 0; i < context->memory_properties.memoryTypeCount; i++) {
    if ((type_bits & (1u << i)) == 0) {
      continue;
    }
    if ((context->memory_properties.memoryTypes[i].propertyFlags & required) ==
        required) {
      *out_index = i;
      return 1;
    }
  }
  return 0;
}

static int sun_vk_create_shader(SunVkContext *context,
                                const uint32_t *words,
                                size_t word_count,
                                VkShaderModule *out) {
  VkShaderModuleCreateInfo info;
  memset(&info, 0, sizeof(info));
  info.sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO;
  info.codeSize = (uint64_t) word_count * sizeof(uint32_t);
  info.pCode = words;
  return context->api.create_shader_module(context->device, &info, NULL, out) ==
         VK_SUCCESS;
}

static void sun_vk_destroy_target(SunVkContext *context, SunVkTarget *target) {
  if (target == NULL || context == NULL || context->device == 0) {
    return;
  }
  if (target->pipeline != 0 && context->api.destroy_pipeline != NULL) {
    context->api.destroy_pipeline(context->device, target->pipeline, NULL);
  }
  if (target->image_pipeline != 0 && context->api.destroy_pipeline != NULL) {
    context->api.destroy_pipeline(context->device, target->image_pipeline,
                                  NULL);
  }
  if (target->composite_pipeline != 0 &&
      context->api.destroy_pipeline != NULL) {
    context->api.destroy_pipeline(context->device, target->composite_pipeline,
                                  NULL);
  }
  if (target->text_pipeline != 0 && context->api.destroy_pipeline != NULL) {
    context->api.destroy_pipeline(context->device, target->text_pipeline, NULL);
  }
  if (target->framebuffer != 0 && context->api.destroy_framebuffer != NULL) {
    context->api.destroy_framebuffer(context->device, target->framebuffer, NULL);
  }
  if (target->render_pass != 0 && context->api.destroy_render_pass != NULL) {
    context->api.destroy_render_pass(context->device, target->render_pass, NULL);
  }
  if (target->view != 0 && context->api.destroy_image_view != NULL) {
    context->api.destroy_image_view(context->device, target->view, NULL);
  }
  if (target->image != 0 && context->api.destroy_image != NULL) {
    context->api.destroy_image(context->device, target->image, NULL);
  }
  if (target->memory != 0 && context->api.free_memory != NULL) {
    context->api.free_memory(context->device, target->memory, NULL);
  }
  memset(target, 0, sizeof(*target));
}

static void sun_vk_destroy_buffer(SunVkContext *context,
                                  VkBuffer buffer,
                                  VkDeviceMemory memory) {
  if (buffer != 0 && context != NULL && context->device != 0 &&
      context->api.destroy_buffer != NULL) {
    context->api.destroy_buffer(context->device, buffer, NULL);
  }
  if (memory != 0 && context != NULL && context->device != 0 &&
      context->api.free_memory != NULL) {
    context->api.free_memory(context->device, memory, NULL);
  }
}

static void sun_vk_unmap_and_destroy_buffer(SunVkContext *context,
                                            VkBuffer buffer,
                                            VkDeviceMemory memory) {
  if (memory != 0 && context != NULL && context->device != 0 &&
      context->api.unmap_memory != NULL) {
    context->api.unmap_memory(context->device, memory);
  }
  sun_vk_destroy_buffer(context, buffer, memory);
}

static int sun_vk_create_buffer(SunVkContext *context,
                                VkDeviceSize size,
                                VkFlags usage,
                                VkFlags required_memory,
                                VkBuffer *out_buffer,
                                VkDeviceMemory *out_memory,
                                void **out_mapped) {
  VkBufferCreateInfo create_info;
  memset(&create_info, 0, sizeof(create_info));
  create_info.sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO;
  create_info.size = size;
  create_info.usage = usage;
  create_info.sharingMode = 0;  // VK_SHARING_MODE_EXCLUSIVE
  VkBuffer buffer = 0;
  if (context->api.create_buffer(context->device, &create_info, NULL, &buffer) !=
      VK_SUCCESS) {
    return 0;
  }
  VkMemoryRequirements requirements;
  memset(&requirements, 0, sizeof(requirements));
  context->api.get_buffer_memory_requirements(context->device, buffer,
                                               &requirements);
  uint32_t memory_index = 0;
  if (!sun_vk_memory_type(context, requirements.memoryTypeBits, required_memory,
                          &memory_index)) {
    context->api.destroy_buffer(context->device, buffer, NULL);
    return 0;
  }
  VkMemoryAllocateInfo allocate_info;
  memset(&allocate_info, 0, sizeof(allocate_info));
  allocate_info.sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO;
  allocate_info.allocationSize = requirements.size;
  allocate_info.memoryTypeIndex = memory_index;
  VkDeviceMemory memory = 0;
  if (context->api.allocate_memory(context->device, &allocate_info, NULL,
                                   &memory) != VK_SUCCESS) {
    context->api.destroy_buffer(context->device, buffer, NULL);
    return 0;
  }
  if (context->api.bind_buffer_memory(context->device, buffer, memory, 0) !=
      VK_SUCCESS) {
    context->api.destroy_buffer(context->device, buffer, NULL);
    context->api.free_memory(context->device, memory, NULL);
    return 0;
  }
  if (out_mapped != NULL) {
    void *mapped = NULL;
    if (context->api.map_memory(context->device, memory, 0, size, 0, &mapped) !=
        VK_SUCCESS) {
      context->api.destroy_buffer(context->device, buffer, NULL);
      context->api.free_memory(context->device, memory, NULL);
      return 0;
    }
    *out_mapped = mapped;
  }
  *out_buffer = buffer;
  *out_memory = memory;
  return 1;
}

static void sun_vk_destroy_texture(SunVkContext *context,
                                   SunVkTexture *texture) {
  if (context == NULL || texture == NULL || context->device == 0) {
    return;
  }
  if (texture->staging_memory != 0 && texture->staging_mapped != NULL &&
      context->api.unmap_memory != NULL) {
    context->api.unmap_memory(context->device, texture->staging_memory);
  }
  if (texture->staging != 0 && context->api.destroy_buffer != NULL) {
    context->api.destroy_buffer(context->device, texture->staging, NULL);
  }
  if (texture->staging_memory != 0 && context->api.free_memory != NULL) {
    context->api.free_memory(context->device, texture->staging_memory, NULL);
  }
  if (texture->sampler != 0 && context->api.destroy_sampler != NULL) {
    context->api.destroy_sampler(context->device, texture->sampler, NULL);
  }
  if (texture->view != 0 && context->api.destroy_image_view != NULL) {
    context->api.destroy_image_view(context->device, texture->view, NULL);
  }
  if (texture->image != 0 && context->api.destroy_image != NULL) {
    context->api.destroy_image(context->device, texture->image, NULL);
  }
  if (texture->memory != 0 && context->api.free_memory != NULL) {
    context->api.free_memory(context->device, texture->memory, NULL);
  }
  if (texture->pool != 0 && context->api.destroy_descriptor_pool != NULL) {
    context->api.destroy_descriptor_pool(context->device, texture->pool, NULL);
  }
  memset(texture, 0, sizeof(*texture));
}

static int sun_vk_create_texture(SunVkContext *context,
                                 const uint8_t *texture_bytes,
                                 int32_t texture_width,
                                 int32_t texture_height,
                                 SunVkTexture *texture) {
  memset(texture, 0, sizeof(*texture));
  if (texture_width <= 0 || texture_height <= 0) {
    return 0;
  }
  VkDeviceSize texture_size = (VkDeviceSize) texture_width *
                              (VkDeviceSize) texture_height * 4u;
  if (!sun_vk_create_buffer(context, texture_size,
                            VK_BUFFER_USAGE_TRANSFER_SRC_BIT,
                            VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
                              VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
                            &texture->staging, &texture->staging_memory,
                            &texture->staging_mapped)) {
    return 0;
  }
  memcpy(texture->staging_mapped, texture_bytes, (size_t) texture_size);

  VkImageCreateInfo image_info;
  memset(&image_info, 0, sizeof(image_info));
  image_info.sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO;
  image_info.imageType = VK_IMAGE_TYPE_2D;
  image_info.format = VK_FORMAT_R8G8B8A8_UNORM;
  image_info.extent.width = (uint32_t) texture_width;
  image_info.extent.height = (uint32_t) texture_height;
  image_info.extent.depth = 1;
  image_info.mipLevels = 1;
  image_info.arrayLayers = 1;
  image_info.samples = 1;
  image_info.tiling = VK_IMAGE_TILING_OPTIMAL;
  image_info.usage = VK_IMAGE_USAGE_TRANSFER_DST_BIT |
                     VK_IMAGE_USAGE_SAMPLED_BIT;
  image_info.sharingMode = VK_SHARING_MODE_EXCLUSIVE;
  image_info.initialLayout = VK_IMAGE_LAYOUT_UNDEFINED;
  if (context->api.create_image(context->device, &image_info, NULL,
                                &texture->image) != VK_SUCCESS) {
    sun_vk_destroy_texture(context, texture);
    return 0;
  }
  VkMemoryRequirements image_requirements;
  memset(&image_requirements, 0, sizeof(image_requirements));
  context->api.get_image_memory_requirements(context->device, texture->image,
                                              &image_requirements);
  uint32_t memory_index = 0;
  if (!sun_vk_memory_type(context, image_requirements.memoryTypeBits,
                          VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT,
                          &memory_index)) {
    sun_vk_destroy_texture(context, texture);
    return 0;
  }
  VkMemoryAllocateInfo allocate_info;
  memset(&allocate_info, 0, sizeof(allocate_info));
  allocate_info.sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO;
  allocate_info.allocationSize = image_requirements.size;
  allocate_info.memoryTypeIndex = memory_index;
  if (context->api.allocate_memory(context->device, &allocate_info, NULL,
                                   &texture->memory) != VK_SUCCESS ||
      context->api.bind_image_memory(context->device, texture->image,
                                     texture->memory, 0) != VK_SUCCESS) {
    sun_vk_destroy_texture(context, texture);
    return 0;
  }
  VkImageViewCreateInfo view_info;
  memset(&view_info, 0, sizeof(view_info));
  view_info.sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO;
  view_info.image = texture->image;
  view_info.viewType = VK_IMAGE_VIEW_TYPE_2D;
  view_info.format = VK_FORMAT_R8G8B8A8_UNORM;
  view_info.components.r = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.g = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.b = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.a = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  view_info.subresourceRange.baseMipLevel = 0;
  view_info.subresourceRange.levelCount = 1;
  view_info.subresourceRange.baseArrayLayer = 0;
  view_info.subresourceRange.layerCount = 1;
  if (context->api.create_image_view(context->device, &view_info, NULL,
                                     &texture->view) != VK_SUCCESS) {
    sun_vk_destroy_texture(context, texture);
    return 0;
  }
  VkSamplerCreateInfo sampler_info;
  memset(&sampler_info, 0, sizeof(sampler_info));
  sampler_info.sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO;
  sampler_info.magFilter = VK_FILTER_NEAREST;
  sampler_info.minFilter = VK_FILTER_NEAREST;
  sampler_info.mipmapMode = VK_SAMPLER_MIPMAP_MODE_NEAREST;
  sampler_info.addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.anisotropyEnable = 0;
  sampler_info.compareEnable = 0;
  sampler_info.minLod = 0.0f;
  sampler_info.maxLod = 0.0f;
  sampler_info.borderColor = 0;
  sampler_info.unnormalizedCoordinates = 0;
  if (context->api.create_sampler(context->device, &sampler_info, NULL,
                                  &texture->sampler) != VK_SUCCESS) {
    sun_vk_destroy_texture(context, texture);
    return 0;
  }
  VkDescriptorPoolSize pool_size;
  memset(&pool_size, 0, sizeof(pool_size));
  pool_size.type = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;
  pool_size.count = 1;
  VkDescriptorPoolCreateInfo pool_info;
  memset(&pool_info, 0, sizeof(pool_info));
  pool_info.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO;
  pool_info.maxSets = 1;
  pool_info.poolSizeCount = 1;
  pool_info.pPoolSizes = &pool_size;
  if (context->api.create_descriptor_pool(context->device, &pool_info, NULL,
                                          &texture->pool) != VK_SUCCESS) {
    sun_vk_destroy_texture(context, texture);
    return 0;
  }
  VkDescriptorSetAllocateInfo set_info;
  memset(&set_info, 0, sizeof(set_info));
  set_info.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO;
  set_info.descriptorPool = texture->pool;
  set_info.descriptorSetCount = 1;
  set_info.pSetLayouts = &context->descriptor_set_layout;
  if (context->api.allocate_descriptor_sets(context->device, &set_info,
                                            &texture->set) != VK_SUCCESS) {
    sun_vk_destroy_texture(context, texture);
    return 0;
  }
  VkDescriptorImageInfo image_info_write;
  memset(&image_info_write, 0, sizeof(image_info_write));
  image_info_write.sampler = texture->sampler;
  image_info_write.imageView = texture->view;
  image_info_write.imageLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
  VkWriteDescriptorSet write;
  memset(&write, 0, sizeof(write));
  write.sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET;
  write.dstSet = texture->set;
  write.dstBinding = 0;
  write.dstArrayElement = 0;
  write.descriptorCount = 1;
  write.descriptorType = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;
  write.pImageInfo = &image_info_write;
  context->api.update_descriptor_sets(context->device, 1, &write, 0, NULL);
  return 1;
}

static int sun_vk_create_target(SunVkContext *context,
                                int32_t width,
                                int32_t height,
                                SunVkTarget *target) {
  VkImageCreateInfo image_info;
  memset(&image_info, 0, sizeof(image_info));
  image_info.sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO;
  image_info.imageType = 1;  // VK_IMAGE_TYPE_2D
  image_info.format = VK_FORMAT_R8G8B8A8_UNORM;
  image_info.extent.width = (uint32_t) width;
  image_info.extent.height = (uint32_t) height;
  image_info.extent.depth = 1;
  image_info.mipLevels = 1;
  image_info.arrayLayers = 1;
  image_info.samples = 1;
  image_info.tiling = VK_IMAGE_TILING_OPTIMAL;
  image_info.usage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT |
                     VK_IMAGE_USAGE_TRANSFER_SRC_BIT |
                     VK_IMAGE_USAGE_SAMPLED_BIT;
  image_info.sharingMode = 0;
  image_info.initialLayout = VK_IMAGE_LAYOUT_UNDEFINED;
  if (context->api.create_image(context->device, &image_info, NULL,
                                &target->image) != VK_SUCCESS) {
    return 0;
  }
  VkMemoryRequirements image_requirements;
  memset(&image_requirements, 0, sizeof(image_requirements));
  context->api.get_image_memory_requirements(context->device, target->image,
                                              &image_requirements);
  uint32_t image_memory_index = 0;
  if (!sun_vk_memory_type(context, image_requirements.memoryTypeBits,
                          VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT,
                          &image_memory_index)) {
    return 0;
  }
  VkMemoryAllocateInfo image_allocate;
  memset(&image_allocate, 0, sizeof(image_allocate));
  image_allocate.sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO;
  image_allocate.allocationSize = image_requirements.size;
  image_allocate.memoryTypeIndex = image_memory_index;
  if (context->api.allocate_memory(context->device, &image_allocate, NULL,
                                   &target->memory) != VK_SUCCESS) {
    return 0;
  }
  if (context->api.bind_image_memory(context->device, target->image,
                                     target->memory, 0) != VK_SUCCESS) {
    return 0;
  }
  VkImageViewCreateInfo view_info;
  memset(&view_info, 0, sizeof(view_info));
  view_info.sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO;
  view_info.image = target->image;
  view_info.viewType = VK_IMAGE_VIEW_TYPE_2D;
  view_info.format = VK_FORMAT_R8G8B8A8_UNORM;
  view_info.components.r = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.g = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.b = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.a = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  view_info.subresourceRange.baseMipLevel = 0;
  view_info.subresourceRange.levelCount = 1;
  view_info.subresourceRange.baseArrayLayer = 0;
  view_info.subresourceRange.layerCount = 1;
  if (context->api.create_image_view(context->device, &view_info, NULL,
                                     &target->view) != VK_SUCCESS) {
    return 0;
  }
  VkAttachmentDescription attachment;
  memset(&attachment, 0, sizeof(attachment));
  attachment.format = VK_FORMAT_R8G8B8A8_UNORM;
  attachment.samples = 1;
  attachment.loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR;
  attachment.storeOp = VK_ATTACHMENT_STORE_OP_STORE;
  attachment.stencilLoadOp = VK_ATTACHMENT_LOAD_OP_CLEAR;
  attachment.stencilStoreOp = VK_ATTACHMENT_STORE_OP_DONT_CARE;
  attachment.initialLayout = VK_IMAGE_LAYOUT_UNDEFINED;
  attachment.finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  VkAttachmentReference color_reference;
  memset(&color_reference, 0, sizeof(color_reference));
  color_reference.attachment = 0;
  color_reference.layout = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL;
  VkSubpassDescription subpass;
  memset(&subpass, 0, sizeof(subpass));
  subpass.pipelineBindPoint = VK_PIPELINE_BIND_POINT_GRAPHICS;
  subpass.colorAttachmentCount = 1;
  subpass.pColorAttachments = &color_reference;
  VkRenderPassCreateInfo pass_info;
  memset(&pass_info, 0, sizeof(pass_info));
  pass_info.sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO;
  pass_info.attachmentCount = 1;
  pass_info.pAttachments = &attachment;
  pass_info.subpassCount = 1;
  pass_info.pSubpasses = &subpass;
  if (context->api.create_render_pass(context->device, &pass_info, NULL,
                                      &target->render_pass) != VK_SUCCESS) {
    return 0;
  }
  VkFramebufferCreateInfo framebuffer_info;
  memset(&framebuffer_info, 0, sizeof(framebuffer_info));
  framebuffer_info.sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO;
  framebuffer_info.renderPass = target->render_pass;
  framebuffer_info.attachmentCount = 1;
  framebuffer_info.pAttachments = &target->view;
  framebuffer_info.width = (uint32_t) width;
  framebuffer_info.height = (uint32_t) height;
  framebuffer_info.layers = 1;
  if (context->api.create_framebuffer(context->device, &framebuffer_info, NULL,
                                      &target->framebuffer) != VK_SUCCESS) {
    return 0;
  }
  target->width = width;
  target->height = height;
  return 1;
}

static int sun_vk_create_pipeline(SunVkContext *context,
                                  VkRenderPass render_pass,
                                  int32_t width,
                                  int32_t height,
                                  VkShaderModule fragment_shader,
                                  VkPipeline *out_pipeline) {
  VkPipelineShaderStageCreateInfo stages[2];
  memset(stages, 0, sizeof(stages));
  stages[0].sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO;
  stages[0].stage = VK_SHADER_STAGE_VERTEX_BIT;
  stages[0].module = context->vertex_shader;
  stages[0].pName = "main";
  stages[1].sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO;
  stages[1].stage = VK_SHADER_STAGE_FRAGMENT_BIT;
  stages[1].module = fragment_shader;
  stages[1].pName = "main";

  VkVertexInputBindingDescription binding;
  memset(&binding, 0, sizeof(binding));
  binding.binding = 0;
  binding.stride = SUN_VK_VERTEX_BYTES;
  binding.inputRate = VK_VERTEX_INPUT_RATE_VERTEX;
  VkVertexInputAttributeDescription attributes[8];
  memset(attributes, 0, sizeof(attributes));
  attributes[0].location = 0;
  attributes[0].binding = 0;
  attributes[0].format = VK_FORMAT_R32G32_SFLOAT;
  attributes[0].offset = 0;
  attributes[1].location = 1;
  attributes[1].binding = 0;
  attributes[1].format = VK_FORMAT_R32G32_SFLOAT;
  attributes[1].offset = 8;
  attributes[2].location = 2;
  attributes[2].binding = 0;
  attributes[2].format = VK_FORMAT_R32G32_SFLOAT;
  attributes[2].offset = 16;
  attributes[3].location = 3;
  attributes[3].binding = 0;
  attributes[3].format = VK_FORMAT_R32G32_SFLOAT;
  attributes[3].offset = 24;
  attributes[4].location = 4;
  attributes[4].binding = 0;
  attributes[4].format = VK_FORMAT_R32G32_SFLOAT;
  attributes[4].offset = 32;
  attributes[5].location = 5;
  attributes[5].binding = 0;
  attributes[5].format = VK_FORMAT_R32G32B32A32_SFLOAT;
  attributes[5].offset = 40;
  attributes[6].location = 6;
  attributes[6].binding = 0;
  attributes[6].format = VK_FORMAT_R32G32B32A32_SFLOAT;
  attributes[6].offset = 56;
  attributes[7].location = 7;
  attributes[7].binding = 0;
  attributes[7].format = VK_FORMAT_R32_SFLOAT;
  attributes[7].offset = 72;
  VkPipelineVertexInputStateCreateInfo vertex_input;
  memset(&vertex_input, 0, sizeof(vertex_input));
  vertex_input.sType =
    VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO;
  vertex_input.vertexBindingDescriptionCount = 1;
  vertex_input.pVertexBindingDescriptions = &binding;
  vertex_input.vertexAttributeDescriptionCount = 8;
  vertex_input.pVertexAttributeDescriptions = attributes;

  VkPipelineInputAssemblyStateCreateInfo input_assembly;
  memset(&input_assembly, 0, sizeof(input_assembly));
  input_assembly.sType =
    VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO;
  input_assembly.topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST;

  VkViewport viewport;
  memset(&viewport, 0, sizeof(viewport));
  viewport.width = (float) width;
  viewport.height = (float) height;
  viewport.minDepth = 0.0f;
  viewport.maxDepth = 1.0f;
  VkRect2D scissor;
  memset(&scissor, 0, sizeof(scissor));
  scissor.extent.width = (uint32_t) width;
  scissor.extent.height = (uint32_t) height;
  VkPipelineViewportStateCreateInfo viewport_state;
  memset(&viewport_state, 0, sizeof(viewport_state));
  viewport_state.sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO;
  viewport_state.viewportCount = 1;
  viewport_state.pViewports = &viewport;
  viewport_state.scissorCount = 1;
  viewport_state.pScissors = &scissor;

  VkPipelineRasterizationStateCreateInfo raster;
  memset(&raster, 0, sizeof(raster));
  raster.sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO;
  raster.polygonMode = VK_POLYGON_MODE_FILL;
  raster.cullMode = VK_CULL_MODE_NONE;
  raster.frontFace = VK_FRONT_FACE_COUNTER_CLOCKWISE;
  raster.lineWidth = 1.0f;

  VkPipelineMultisampleStateCreateInfo multisample;
  memset(&multisample, 0, sizeof(multisample));
  multisample.sType =
    VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO;
  multisample.rasterizationSamples = 1;

  VkPipelineColorBlendAttachmentState blend_attachment;
  memset(&blend_attachment, 0, sizeof(blend_attachment));
  blend_attachment.blendEnable = 1;
  blend_attachment.srcColorBlendFactor = VK_BLEND_FACTOR_ONE;
  blend_attachment.dstColorBlendFactor = VK_BLEND_FACTOR_ONE_MINUS_SRC_ALPHA;
  blend_attachment.colorBlendOp = VK_BLEND_OP_ADD;
  blend_attachment.srcAlphaBlendFactor = VK_BLEND_FACTOR_ONE;
  blend_attachment.dstAlphaBlendFactor = VK_BLEND_FACTOR_ONE_MINUS_SRC_ALPHA;
  blend_attachment.alphaBlendOp = VK_BLEND_OP_ADD;
  blend_attachment.colorWriteMask = VK_COLOR_COMPONENT_RGBA_BIT;
  VkPipelineColorBlendStateCreateInfo blend;
  memset(&blend, 0, sizeof(blend));
  blend.sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO;
  blend.attachmentCount = 1;
  blend.pAttachments = &blend_attachment;

  uint32_t dynamic_states[2] = {VK_DYNAMIC_STATE_VIEWPORT,
                                VK_DYNAMIC_STATE_SCISSOR};
  VkPipelineDynamicStateCreateInfo dynamic_state;
  memset(&dynamic_state, 0, sizeof(dynamic_state));
  dynamic_state.sType = VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO;
  dynamic_state.dynamicStateCount = 2;
  dynamic_state.pDynamicStates = dynamic_states;

  VkGraphicsPipelineCreateInfo pipeline_info;
  memset(&pipeline_info, 0, sizeof(pipeline_info));
  pipeline_info.sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO;
  pipeline_info.stageCount = 2;
  pipeline_info.pStages = stages;
  pipeline_info.pVertexInputState = &vertex_input;
  pipeline_info.pInputAssemblyState = &input_assembly;
  pipeline_info.pViewportState = &viewport_state;
  pipeline_info.pRasterizationState = &raster;
  pipeline_info.pMultisampleState = &multisample;
  pipeline_info.pColorBlendState = &blend;
  pipeline_info.pDynamicState = &dynamic_state;
  pipeline_info.layout = context->pipeline_layout;
  pipeline_info.renderPass = render_pass;
  pipeline_info.subpass = 0;
  if (context->api.create_graphics_pipelines(context->device, 0, 1,
                                             &pipeline_info, NULL,
                                             out_pipeline) != VK_SUCCESS) {
    return 0;
  }
  return 1;
}

static int sun_vk_create_context_ex(
  SunVkContext **out,
  int *status,
  const char *const *instance_extensions,
  uint32_t instance_extension_count,
  const char *const *device_extensions,
  uint32_t device_extension_count,
  int enable_pipeline_statistics) {
  if (out == NULL || status == NULL) {
    return 0;
  }
  *out = NULL;
  SunVkContext *context = (SunVkContext *) calloc(1, sizeof(SunVkContext));
  if (context == NULL) {
    *status = SUN_VK_INIT_FAILED;
    return 0;
  }
#if defined(_WIN32)
  context->library = LoadLibraryA(SUN_VK_LOADER_NAME);
#else
  context->library = dlopen(SUN_VK_LOADER_NAME, RTLD_NOW | RTLD_LOCAL);
#endif
  if (context->library == NULL) {
    sun_vk_copy_info(context, "Vulkan loader not found");
    *status = SUN_VK_LOADER_MISSING;
    *out = context;
    return 0;
  }
#if defined(_WIN32)
  context->api.get_instance_proc =
    (SunPfnGetInstanceProcAddr) GetProcAddress(context->library,
                                               "vkGetInstanceProcAddr");
#else
  context->api.get_instance_proc =
    (SunPfnGetInstanceProcAddr) dlsym(context->library, "vkGetInstanceProcAddr");
#endif
  if (context->api.get_instance_proc == NULL) {
    sun_vk_copy_info(context, "Vulkan loader has no vkGetInstanceProcAddr");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  context->api.create_instance =
    (SunPfnCreateInstance) context->api.get_instance_proc((VkInstance) 0,
                                                         "vkCreateInstance");
  if (context->api.create_instance == NULL) {
    sun_vk_copy_info(context, "Vulkan loader has no vkCreateInstance");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  VkApplicationInfo app;
  memset(&app, 0, sizeof(app));
  app.sType = VK_STRUCTURE_TYPE_APPLICATION_INFO;
  app.pApplicationName = "MoUI-Sun";
  app.applicationVersion = 1;
  app.pEngineName = "Sun";
  app.engineVersion = 1;
  app.apiVersion = (1u << 22);
  VkInstanceCreateInfo instance_info;
  memset(&instance_info, 0, sizeof(instance_info));
  instance_info.sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO;
  instance_info.pApplicationInfo = &app;
  instance_info.enabledExtensionCount = instance_extension_count;
  instance_info.ppEnabledExtensionNames = instance_extensions;
  VkResult instance_result =
    context->api.create_instance(&instance_info, NULL, &context->instance);
  if (instance_result != VK_SUCCESS) {
    char message[128];
    if (instance_extension_count > 0 &&
        instance_result == VK_ERROR_EXTENSION_NOT_PRESENT) {
      snprintf(message, sizeof(message),
               "Vulkan surface instance extension unavailable (VkResult %d)",
               (int) instance_result);
      *status = SUN_VK_UNSUPPORTED;
    } else {
      snprintf(message, sizeof(message),
               "Vulkan instance creation failed (VkResult %d); no usable "
               "physical device",
               (int) instance_result);
      *status = SUN_VK_NO_PHYSICAL_DEVICE;
    }
    sun_vk_copy_info(context, message);
    *out = context;
    return 0;
  }
  if (!sun_vk_load_instance_procs(context)) {
    sun_vk_copy_info(context, "Vulkan instance entry points unavailable");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  uint32_t device_count = 0;
  if (context->api.enumerate_physical_devices(context->instance, &device_count,
                                               NULL) != VK_SUCCESS) {
    sun_vk_copy_info(context, "Vulkan physical-device enumeration failed");
    *status = SUN_VK_NO_PHYSICAL_DEVICE;
    *out = context;
    return 0;
  }
  if (device_count == 0) {
    sun_vk_copy_info(context, "No Vulkan physical device");
    *status = SUN_VK_NO_PHYSICAL_DEVICE;
    *out = context;
    return 0;
  }
  if (device_count > SUN_VK_MAX_DEVICES) {
    device_count = SUN_VK_MAX_DEVICES;
  }
  VkPhysicalDevice devices[SUN_VK_MAX_DEVICES];
  if (context->api.enumerate_physical_devices(context->instance, &device_count,
                                               devices) != VK_SUCCESS) {
    sun_vk_copy_info(context, "Vulkan physical-device enumeration failed");
    *status = SUN_VK_NO_PHYSICAL_DEVICE;
    *out = context;
    return 0;
  }
  VkPhysicalDevice selected = 0;
  VkPhysicalDevicePropertiesPrefix selected_props;
  memset(&selected_props, 0, sizeof(selected_props));
  uint32_t selected_score = 0;
  uint32_t selected_family = 0;
  uint32_t selected_timestamp_valid_bits = 0;
  for (uint32_t device_index = 0; device_index < device_count; device_index++) {
    VkPhysicalDevice device = devices[device_index];
    VkPhysicalDevicePropertiesPrefix props;
    memset(&props, 0, sizeof(props));
    context->api.get_physical_device_properties(device, &props);
    VkFormatProperties format_props;
    memset(&format_props, 0, sizeof(format_props));
    context->api.get_physical_device_format_properties(
      device, VK_FORMAT_R8G8B8A8_UNORM, &format_props);
    uint32_t required = VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT |
                        VK_FORMAT_FEATURE_TRANSFER_SRC_BIT |
                        VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT;
    if ((format_props.optimalTilingFeatures & required) != required) {
      continue;
    }
    uint32_t family_count = 0;
    context->api.get_physical_device_queue_family_properties(
      device, &family_count, NULL);
    if (family_count == 0) {
      continue;
    }
    VkQueueFamilyProperties *families =
      (VkQueueFamilyProperties *) calloc(family_count, sizeof(*families));
    if (families == NULL) {
      continue;
    }
    context->api.get_physical_device_queue_family_properties(
      device, &family_count, families);
    uint32_t family = 0;
    int found_family = 0;
    int family_has_transfer = 0;
    for (uint32_t i = 0; i < family_count; i++) {
      uint32_t flags = families[i].queueFlags;
      if ((flags & VK_QUEUE_GRAPHICS_BIT) == 0) {
        continue;
      }
      if (!found_family) {
        family = i;
        found_family = 1;
        family_has_transfer = (flags & VK_QUEUE_TRANSFER_BIT) != 0;
      } else if (!family_has_transfer &&
                 (flags & VK_QUEUE_TRANSFER_BIT) != 0) {
        family = i;
        family_has_transfer = 1;
      }
    }
    uint32_t device_timestamp_valid_bits =
      found_family ? families[family].timestampValidBits : 0;
    free(families);
    if (!found_family) {
      continue;
    }
    uint32_t score = sun_vk_device_type_value(props.deviceType);
    if (score > selected_score) {
      selected = device;
      selected_props = props;
      selected_score = score;
      selected_family = family;
      selected_timestamp_valid_bits = device_timestamp_valid_bits;
    }
  }
  if (selected == 0) {
    sun_vk_copy_info(context, "No Vulkan device with an RGBA8 offscreen target");
    *status = SUN_VK_UNSUPPORTED;
    *out = context;
    return 0;
  }
  context->physical_device = selected;
  context->queue_family = selected_family;
  context->device_type_value = selected_props.deviceType;
  {
    const uint8_t *props_bytes = (const uint8_t *) &selected_props;
    float period = 0.0f;
    memcpy(&period, props_bytes + SUN_VK_TIMESTAMP_PERIOD_OFFSET,
           sizeof(period));
    context->timestamp_period = period;
  }
  context->timestamp_valid_bits = selected_timestamp_valid_bits;
  if (enable_pipeline_statistics) {
    if (context->api.get_physical_device_features != NULL) {
      VkPhysicalDeviceFeatures available_features;
      memset(&available_features, 0, sizeof(available_features));
      context->api.get_physical_device_features(selected,
                                                &available_features);
      context->pipeline_statistics_feature_supported =
        available_features.pipelineStatisticsQuery != 0 ? 1u : 0u;
    }
    if (context->api.enumerate_device_extension_properties != NULL) {
      uint32_t extension_count = 0;
      if (context->api.enumerate_device_extension_properties(
            selected, NULL, &extension_count, NULL) == VK_SUCCESS &&
          extension_count > 0) {
        VkExtensionProperties *extensions =
          (VkExtensionProperties *) calloc(extension_count,
                                           sizeof(*extensions));
        if (extensions != NULL) {
          uint32_t written = extension_count;
          if (context->api.enumerate_device_extension_properties(
                selected, NULL, &written, extensions) == VK_SUCCESS &&
              written <= extension_count) {
            for (uint32_t extension_index = 0;
                 extension_index < written; extension_index++) {
              if (strcmp(extensions[extension_index].extensionName,
                         "VK_EXT_pipeline_statistics_query") == 0) {
                context->pipeline_statistics_extension_advertised = 1u;
                break;
              }
            }
          }
          free(extensions);
        }
      }
    }
  }
  float priority = 1.0f;
  VkDeviceQueueCreateInfo queue_info;
  memset(&queue_info, 0, sizeof(queue_info));
  queue_info.sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO;
  queue_info.queueFamilyIndex = selected_family;
  queue_info.queueCount = 1;
  queue_info.pQueuePriorities = &priority;
  VkDeviceCreateInfo device_info;
  memset(&device_info, 0, sizeof(device_info));
  device_info.sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO;
  device_info.queueCreateInfoCount = 1;
  device_info.pQueueCreateInfos = &queue_info;
  const char *stats_extension_name[1] = {
    "VK_EXT_pipeline_statistics_query",
  };
  const char *const *enabled_extensions = device_extensions;
  uint32_t enabled_extension_count = device_extension_count;
  const char **combined_extensions = NULL;
  if (enable_pipeline_statistics &&
      context->pipeline_statistics_extension_advertised != 0) {
    if (device_extensions == NULL || device_extension_count == 0) {
      enabled_extensions = stats_extension_name;
      enabled_extension_count = 1;
    } else {
      combined_extensions =
        (const char **) calloc(device_extension_count + 1,
                               sizeof(*combined_extensions));
      if (combined_extensions == NULL) {
        sun_vk_copy_info(context, "Vulkan device extension list allocation failed");
        *status = SUN_VK_INIT_FAILED;
        *out = context;
        return 0;
      }
      for (uint32_t extension_index = 0;
           extension_index < device_extension_count; extension_index++) {
        combined_extensions[extension_index] =
          device_extensions[extension_index];
      }
      combined_extensions[device_extension_count] =
        stats_extension_name[0];
      enabled_extensions = (const char *const *) combined_extensions;
      enabled_extension_count = device_extension_count + 1;
    }
  }
  device_info.enabledExtensionCount = enabled_extension_count;
  device_info.ppEnabledExtensionNames = enabled_extensions;
  VkPhysicalDeviceFeatures enabled_features;
  memset(&enabled_features, 0, sizeof(enabled_features));
  if (enable_pipeline_statistics &&
      context->pipeline_statistics_feature_supported) {
    enabled_features.pipelineStatisticsQuery = 1u;
    device_info.pEnabledFeatures = &enabled_features;
  }
  VkResult device_result =
    context->api.create_device(context->physical_device, &device_info, NULL,
                               &context->device);
  free(combined_extensions);
  if (device_result != VK_SUCCESS) {
    if (device_extension_count > 0) {
      sun_vk_copy_info(
        context,
        "Vulkan swapchain device extension unavailable (device creation failed)");
      *status = SUN_VK_UNSUPPORTED;
    } else if (enable_pipeline_statistics &&
               context->pipeline_statistics_extension_advertised != 0) {
      sun_vk_copy_info(
        context,
        "Vulkan pipeline-statistics device extension unavailable");
      *status = SUN_VK_UNSUPPORTED;
    } else {
      sun_vk_copy_info(context, "Vulkan device creation failed");
      *status = SUN_VK_INIT_FAILED;
    }
    *out = context;
    return 0;
  }
  if (!sun_vk_load_device_procs(context)) {
    sun_vk_copy_info(context, "Vulkan device entry points unavailable");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  context->api.get_device_queue(context->device, selected_family, 0,
                                &context->queue);
  context->api.get_physical_device_memory_properties(context->physical_device,
                                                     &context->memory_properties);
  VkCommandPoolCreateInfo pool_info;
  memset(&pool_info, 0, sizeof(pool_info));
  pool_info.sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO;
  pool_info.flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT;
  pool_info.queueFamilyIndex = selected_family;
  if (context->api.create_command_pool(context->device, &pool_info, NULL,
                                       &context->command_pool) != VK_SUCCESS) {
    sun_vk_copy_info(context, "Vulkan command-pool creation failed");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  VkFenceCreateInfo fence_info;
  memset(&fence_info, 0, sizeof(fence_info));
  fence_info.sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO;
  if (context->api.create_fence(context->device, &fence_info, NULL,
                                &context->fence) != VK_SUCCESS) {
    sun_vk_copy_info(context, "Vulkan fence creation failed");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  VkDescriptorSetLayoutBinding image_binding;
  memset(&image_binding, 0, sizeof(image_binding));
  image_binding.binding = 0;
  image_binding.descriptorType = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;
  image_binding.descriptorCount = 1;
  image_binding.stageFlags = VK_SHADER_STAGE_FRAGMENT_BIT;
  image_binding.pImmutableSamplers = NULL;
  VkDescriptorSetLayoutCreateInfo descriptor_layout_info;
  memset(&descriptor_layout_info, 0, sizeof(descriptor_layout_info));
  descriptor_layout_info.sType =
    VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO;
  descriptor_layout_info.bindingCount = 1;
  descriptor_layout_info.pBindings = &image_binding;
  if (context->api.create_descriptor_set_layout(
        context->device, &descriptor_layout_info, NULL,
        &context->descriptor_set_layout) != VK_SUCCESS) {
    sun_vk_copy_info(context, "Vulkan descriptor-layout creation failed");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  VkPushConstantRange push_range;
  memset(&push_range, 0, sizeof(push_range));
  push_range.stageFlags = VK_SHADER_STAGE_ALL_GRAPHICS;
  push_range.offset = 0;
  push_range.size = SUN_VK_PUSH_BYTES;
  VkPipelineLayoutCreateInfo layout_info;
  memset(&layout_info, 0, sizeof(layout_info));
  layout_info.sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO;
  layout_info.set_layout_count = 1;
  layout_info.set_layouts = &context->descriptor_set_layout;
  layout_info.pushConstantRangeCount = 1;
  layout_info.pPushConstantRanges = &push_range;
  if (context->api.create_pipeline_layout(context->device, &layout_info, NULL,
                                          &context->pipeline_layout) !=
      VK_SUCCESS) {
    sun_vk_copy_info(context, "Vulkan pipeline-layout creation failed");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  if (!sun_vk_create_shader(context, kSun_sun_spirv,
                            sizeof(kSun_sun_spirv) / sizeof(uint32_t),
                            &context->vertex_shader) ||
      !sun_vk_create_shader(context, kSun_sun_visual_spirv,
                            sizeof(kSun_sun_visual_spirv) / sizeof(uint32_t),
                            &context->visual_shader) ||
      !sun_vk_create_shader(context, kSun_sun_image_spirv,
                            sizeof(kSun_sun_image_spirv) / sizeof(uint32_t),
                            &context->image_shader) ||
      !sun_vk_create_shader(context, kSun_sun_composite_spirv,
                            sizeof(kSun_sun_composite_spirv) / sizeof(uint32_t),
                            &context->composite_shader) ||
      !sun_vk_create_shader(context, kSun_sun_text_spirv,
                            sizeof(kSun_sun_text_spirv) / sizeof(uint32_t),
                            &context->text_shader)) {
    sun_vk_copy_info(context, "Vulkan SPIR-V shader-module creation failed");
    *status = SUN_VK_INIT_FAILED;
    *out = context;
    return 0;
  }
  char api_text[32];
  sun_vk_format_api(selected_props.apiVersion, api_text, sizeof(api_text));
  char report[SUN_VK_INFO_BYTES];
  snprintf(report, sizeof(report), "%s\n%u\n%s\n%s\n",
           selected_props.deviceName, selected_props.driverVersion, api_text,
           sun_vk_device_type_name(selected_props.deviceType));
  sun_vk_copy_info(context, report);
  *status = SUN_VK_OK;
  *out = context;
  return 1;
}

static int sun_vk_create_context(SunVkContext **out, int *status) {
  return sun_vk_create_context_ex(out, status, NULL, 0, NULL, 0, 0);
}

static void sun_vk_destroy_context(SunVkContext *context) {
  if (context == NULL) {
    return;
  }
  if (context->device != 0) {
    if (context->vertex_shader != 0 &&
        context->api.destroy_shader_module != NULL) {
      context->api.destroy_shader_module(context->device,
                                          context->vertex_shader, NULL);
    }
    if (context->visual_shader != 0 &&
        context->api.destroy_shader_module != NULL) {
      context->api.destroy_shader_module(context->device,
                                          context->visual_shader, NULL);
    }
    if (context->image_shader != 0 &&
        context->api.destroy_shader_module != NULL) {
      context->api.destroy_shader_module(context->device,
                                         context->image_shader, NULL);
    }
    if (context->composite_shader != 0 &&
        context->api.destroy_shader_module != NULL) {
      context->api.destroy_shader_module(context->device,
                                         context->composite_shader, NULL);
    }
    if (context->text_shader != 0 &&
        context->api.destroy_shader_module != NULL) {
      context->api.destroy_shader_module(context->device, context->text_shader,
                                          NULL);
    }
    if (context->pipeline_layout != 0 &&
        context->api.destroy_pipeline_layout != NULL) {
      context->api.destroy_pipeline_layout(context->device,
                                           context->pipeline_layout, NULL);
    }
    if (context->descriptor_set_layout != 0 &&
        context->api.destroy_descriptor_set_layout != NULL) {
      context->api.destroy_descriptor_set_layout(
        context->device, context->descriptor_set_layout, NULL);
    }
    if (context->fence != 0 && context->api.destroy_fence != NULL) {
      context->api.destroy_fence(context->device, context->fence, NULL);
    }
    if (context->command_pool != 0 &&
        context->api.destroy_command_pool != NULL) {
      context->api.destroy_command_pool(context->device, context->command_pool,
                                        NULL);
    }
    if (context->api.destroy_device != NULL) {
      context->api.destroy_device(context->device, NULL);
    }
  }
  if (context->instance != 0 && context->api.destroy_instance != NULL) {
    context->api.destroy_instance(context->instance, NULL);
  }
  if (context->library != NULL) {
#if defined(_WIN32)
    FreeLibrary(context->library);
#else
    dlclose(context->library);
#endif
  }
  free(context);
}

static int32_t sun_vk_read_i32(const uint8_t *bytes, size_t offset) {
  int32_t value = 0;
  memcpy(&value, bytes + offset, sizeof(value));
  return value;
}

static float sun_vk_read_f32(const uint8_t *bytes, size_t offset) {
  float value = 0.0f;
  memcpy(&value, bytes + offset, sizeof(value));
  return value;
}


// ---------------------------------------------------------------------------
// Shared multi-pass proof rendering. The one-shot proof (sun_vk_draw_proof)
// and the timing session (sun_vk_timing_record_frame) both render the same
// wire payload: pass records deepest-first into per-slot offscreen targets,
// then the main pass over owner -1 items, with pipeline-3 composites sampling
// a pass slot strictly above their owner. These helpers are the single
// implementation of that pass machinery; sun_vk_draw_proof_multi_pass drives
// them one-shot with locally owned resources, the timing session drives them
// from its persistent session state.
// ---------------------------------------------------------------------------

// Validate a payload that may carry offscreen pass records. Returns the item
// count on success, -1 on rejection. Pipelines 0 (visual) and 3 (composite)
// only; a composite must sample a slot strictly above its owner (main-pass
// owner -1 may sample any slot), every pass rect must be in bounds and
// non-empty, and every owner-tagged item must lie inside its own slot's child
// range. Owner -2 (discarded scope) and any owner outside [-1, pass_count)
// are rejected, never drawn.
static int32_t sun_vk_pass_validate_payload(
  int32_t width, int32_t height, const uint8_t *vertices,
  int32_t vertex_bytes, const uint8_t *items, int32_t item_bytes,
  const uint8_t *shapes, int32_t shape_bytes, const uint8_t *layers,
  int32_t layer_bytes) {
  if (width <= 0 || height <= 0 || vertex_bytes < 0 || item_bytes < 0 ||
      shape_bytes < 0 || layer_bytes < 0 ||
      vertex_bytes % SUN_VK_VERTEX_BYTES != 0 ||
      item_bytes % SUN_VK_ITEM_BYTES != 0 ||
      layer_bytes % SUN_VK_LAYER_RECORD_BYTES != 0 ||
      (vertices == NULL && vertex_bytes != 0) ||
      (items == NULL && item_bytes != 0) || shapes == NULL ||
      (layers == NULL && layer_bytes != 0)) {
    return -1;
  }
  int32_t vertex_count = vertex_bytes / SUN_VK_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_VK_ITEM_BYTES;
  if ((uint64_t) shape_bytes <
      (uint64_t) item_count * (uint64_t) SUN_VK_SHAPE_BYTES) {
    return -1;
  }
  int32_t pass_count = layer_bytes / SUN_VK_LAYER_RECORD_BYTES;
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t pipeline = sun_vk_read_i32(item, 24);
    int32_t texture_key = sun_vk_read_i32(item, 28);
    int32_t owner = sun_vk_read_i32(item, 32);
    if (pipeline != 0 && pipeline != 3) {
      return -1;
    }
    if (pipeline == 3 && (texture_key < 0 || texture_key >= pass_count)) {
      return -1;
    }
    if (pipeline == 3 && owner >= 0 && texture_key <= owner) {
      return -1;
    }
    if (owner < -1 || owner >= pass_count) {
      return -1;
    }
    int32_t first = sun_vk_read_i32(item, 0);
    int32_t count = sun_vk_read_i32(item, 4);
    if (first < 0 || count <= 0 ||
        (int64_t) first + (int64_t) count > (int64_t) vertex_count) {
      return -1;
    }
  }
  for (int32_t slot = 0; slot < pass_count; slot++) {
    const uint8_t *record = layers + slot * SUN_VK_LAYER_RECORD_BYTES;
    int32_t device_x = sun_vk_read_i32(record, 0);
    int32_t device_y = sun_vk_read_i32(record, 4);
    int32_t device_width = sun_vk_read_i32(record, 8);
    int32_t device_height = sun_vk_read_i32(record, 12);
    int32_t child_first = sun_vk_read_i32(record, 16);
    int32_t child_count = sun_vk_read_i32(record, 20);
    if (device_width <= 0 || device_height <= 0 || device_x < 0 ||
        device_y < 0 || child_first < 0 || child_count <= 0 ||
        (int64_t) child_first + (int64_t) child_count >
          (int64_t) item_count ||
        (int64_t) device_x + (int64_t) device_width > (int64_t) width ||
        (int64_t) device_y + (int64_t) device_height > (int64_t) height) {
      return -1;
    }
  }
  for (int32_t index = 0; index < item_count; index++) {
    int32_t owner = sun_vk_read_i32(items + index * SUN_VK_ITEM_BYTES, 32);
    if (owner < 0) {
      continue;
    }
    int32_t child_first = sun_vk_read_i32(
      layers + owner * SUN_VK_LAYER_RECORD_BYTES, 16);
    int32_t child_count = sun_vk_read_i32(
      layers + owner * SUN_VK_LAYER_RECORD_BYTES, 20);
    if (index < child_first || index >= child_first + child_count) {
      return -1;
    }
  }
  return item_count;
}

// Pass target with the descriptor set sampling its image for blur/composite
// stages, plus the two pipelines bound to its render pass.
typedef struct {
  SunVkTarget target;
  VkPipeline visual_pipeline;
  VkPipeline composite_pipeline;
  VkDescriptorSet set;
  VkDescriptorPool pool;
  VkImageView sampled_view;
  VkSampler sampler;
} SunVkPassTarget;

static void sun_vk_destroy_pass_target(SunVkContext *context,
                                       SunVkPassTarget *pass);

static int sun_vk_create_pass_target(SunVkContext *context,
                                     SunVkPassTarget *pass, int32_t width,
                                     int32_t height) {
  memset(pass, 0, sizeof(*pass));
  if (!sun_vk_create_target(context, width, height, &pass->target)) {
    return 0;
  }
  VkImageViewCreateInfo view_info;
  memset(&view_info, 0, sizeof(view_info));
  view_info.sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO;
  view_info.image = pass->target.image;
  view_info.viewType = VK_IMAGE_VIEW_TYPE_2D;
  view_info.format = VK_FORMAT_R8G8B8A8_UNORM;
  view_info.components.r = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.g = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.b = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.a = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  view_info.subresourceRange.baseMipLevel = 0;
  view_info.subresourceRange.levelCount = 1;
  view_info.subresourceRange.baseArrayLayer = 0;
  view_info.subresourceRange.layerCount = 1;
  if (context->api.create_image_view(context->device, &view_info, NULL,
                                     &pass->sampled_view) != VK_SUCCESS) {
    sun_vk_destroy_target(context, &pass->target);
    return 0;
  }
  VkSamplerCreateInfo sampler_info;
  memset(&sampler_info, 0, sizeof(sampler_info));
  sampler_info.sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO;
  sampler_info.magFilter = VK_FILTER_LINEAR;
  sampler_info.minFilter = VK_FILTER_LINEAR;
  sampler_info.mipmapMode = VK_SAMPLER_MIPMAP_MODE_NEAREST;
  sampler_info.addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.anisotropyEnable = 0;
  sampler_info.compareEnable = 0;
  sampler_info.minLod = 0.0f;
  sampler_info.maxLod = 0.0f;
  sampler_info.borderColor = 0;
  sampler_info.unnormalizedCoordinates = 0;
  if (context->api.create_sampler(context->device, &sampler_info, NULL,
                                  &pass->sampler) != VK_SUCCESS) {
    context->api.destroy_image_view(context->device, pass->sampled_view,
                                    NULL);
    sun_vk_destroy_target(context, &pass->target);
    return 0;
  }
  VkDescriptorPoolSize pool_size;
  memset(&pool_size, 0, sizeof(pool_size));
  pool_size.type = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;
  pool_size.count = 1;
  VkDescriptorPoolCreateInfo pool_info;
  memset(&pool_info, 0, sizeof(pool_info));
  pool_info.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO;
  pool_info.maxSets = 1;
  pool_info.poolSizeCount = 1;
  pool_info.pPoolSizes = &pool_size;
  if (context->api.create_descriptor_pool(context->device, &pool_info, NULL,
                                          &pass->pool) != VK_SUCCESS) {
    context->api.destroy_sampler(context->device, pass->sampler, NULL);
    context->api.destroy_image_view(context->device, pass->sampled_view,
                                    NULL);
    sun_vk_destroy_target(context, &pass->target);
    return 0;
  }
  VkDescriptorSetAllocateInfo set_info;
  memset(&set_info, 0, sizeof(set_info));
  set_info.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO;
  set_info.descriptorPool = pass->pool;
  set_info.descriptorSetCount = 1;
  set_info.pSetLayouts = &context->descriptor_set_layout;
  if (context->api.allocate_descriptor_sets(context->device, &set_info,
                                           &pass->set) != VK_SUCCESS) {
    context->api.destroy_descriptor_pool(context->device, pass->pool, NULL);
    context->api.destroy_sampler(context->device, pass->sampler, NULL);
    context->api.destroy_image_view(context->device, pass->sampled_view,
                                    NULL);
    sun_vk_destroy_target(context, &pass->target);
    return 0;
  }
  VkDescriptorImageInfo image_info_write;
  memset(&image_info_write, 0, sizeof(image_info_write));
  image_info_write.sampler = pass->sampler;
  image_info_write.imageView = pass->sampled_view;
  image_info_write.imageLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
  VkWriteDescriptorSet write;
  memset(&write, 0, sizeof(write));
  write.sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET;
  write.dstSet = pass->set;
  write.dstBinding = 0;
  write.dstArrayElement = 0;
  write.descriptorCount = 1;
  write.descriptorType = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;
  write.pImageInfo = &image_info_write;
  context->api.update_descriptor_sets(context->device, 1, &write, 0, NULL);
  if (!sun_vk_create_pipeline(context, pass->target.render_pass, width,
                              height, context->visual_shader,
                              &pass->visual_pipeline) ||
      !sun_vk_create_pipeline(context, pass->target.render_pass, width,
                              height, context->composite_shader,
                              &pass->composite_pipeline)) {
    sun_vk_destroy_pass_target(context, pass);
    return 0;
  }
  return 1;
}

static void sun_vk_destroy_pass_target(SunVkContext *context,
                                       SunVkPassTarget *pass) {
  if (pass == NULL || context == NULL || context->device == 0) {
    return;
  }
  if (pass->visual_pipeline != 0 && context->api.destroy_pipeline != NULL) {
    context->api.destroy_pipeline(context->device, pass->visual_pipeline,
                                  NULL);
  }
  if (pass->composite_pipeline != 0 &&
      context->api.destroy_pipeline != NULL) {
    context->api.destroy_pipeline(context->device,
                                  pass->composite_pipeline, NULL);
  }
  if (pass->pool != 0 && context->api.destroy_descriptor_pool != NULL) {
    context->api.destroy_descriptor_pool(context->device, pass->pool, NULL);
  }
  if (pass->sampler != 0 && context->api.destroy_sampler != NULL) {
    context->api.destroy_sampler(context->device, pass->sampler, NULL);
  }
  if (pass->sampled_view != 0 && context->api.destroy_image_view != NULL) {
    context->api.destroy_image_view(context->device, pass->sampled_view,
                                    NULL);
  }
  sun_vk_destroy_target(context, &pass->target);
  memset(pass, 0, sizeof(*pass));
}

static void sun_vk_pass_image_barrier(SunVkContext *context,
                                      VkCommandBuffer command_buffer,
                                      VkImage image, VkFlags src_access,
                                      VkFlags dst_access, uint32_t src_stage,
                                      uint32_t dst_stage, uint32_t old_layout,
                                      uint32_t new_layout) {
  VkImageMemoryBarrier barrier;
  memset(&barrier, 0, sizeof(barrier));
  barrier.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  barrier.srcAccessMask = src_access;
  barrier.dstAccessMask = dst_access;
  barrier.oldLayout = old_layout;
  barrier.newLayout = new_layout;
  barrier.srcQueueFamilyIndex = ~0u;
  barrier.dstQueueFamilyIndex = ~0u;
  barrier.image = image;
  barrier.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  barrier.subresourceRange.baseMipLevel = 0;
  barrier.subresourceRange.levelCount = 1;
  barrier.subresourceRange.baseArrayLayer = 0;
  barrier.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(command_buffer, src_stage, dst_stage, 0,
                                    0, NULL, 0, NULL, 1, &barrier);
}

// Begin a pass on the given target. Only the main target clears to the
// session colour; offscreen pass targets clear to transparent black so
// composite stages alpha-blend over the main-pass content beneath them.
static void sun_vk_pass_begin_on(SunVkContext *context,
                                 VkCommandBuffer command_buffer,
                                 SunVkTarget *target, float red, float green,
                                 float blue, float alpha,
                                 VkImage main_image) {
  VkClearValue clear_value;
  memset(&clear_value, 0, sizeof(clear_value));
  if (target->image == main_image) {
    clear_value.color.float32[0] = red;
    clear_value.color.float32[1] = green;
    clear_value.color.float32[2] = blue;
    clear_value.color.float32[3] = alpha;
  }
  VkRenderPassBeginInfo pass_begin;
  memset(&pass_begin, 0, sizeof(pass_begin));
  pass_begin.sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO;
  pass_begin.renderPass = target->render_pass;
  pass_begin.framebuffer = target->framebuffer;
  pass_begin.renderArea.extent.width = (uint32_t) target->width;
  pass_begin.renderArea.extent.height = (uint32_t) target->height;
  pass_begin.clearValueCount = 1;
  pass_begin.pClearValues = &clear_value;
  context->api.cmd_begin_render_pass(command_buffer, &pass_begin,
                                     VK_COMMAND_BUFFER_LEVEL_PRIMARY);
}

static int sun_vk_pass_clamp_rect(int x, int y, int item_width,
                                  int item_height, int target_width,
                                  int target_height, int *out_x, int *out_y,
                                  int *out_width, int *out_height) {
  if (x < 0) {
    item_width += x;
    x = 0;
  }
  if (y < 0) {
    item_height += y;
    y = 0;
  }
  if (x + item_width > target_width) {
    item_width = target_width - x;
  }
  if (y + item_height > target_height) {
    item_height = target_height - y;
  }
  if (item_width <= 0 || item_height <= 0) {
    return 0;
  }
  *out_x = x;
  *out_y = y;
  *out_width = item_width;
  *out_height = item_height;
  return 1;
}

static void sun_vk_pass_push_shape(SunVkContext *context,
                                   VkCommandBuffer command_buffer,
                                   const uint8_t *shape, float scale_x,
                                   float scale_y, float offset_x,
                                   float offset_y) {
  float push_constants[20];
  memset(push_constants, 0, sizeof(push_constants));
  push_constants[0] = scale_x;
  push_constants[1] = scale_y;
  push_constants[2] = offset_x;
  push_constants[3] = offset_y;
  for (int i = 0; i < 16; i++) {
    push_constants[4 + i] = sun_vk_read_f32(shape, (size_t) i * 4);
  }
  context->api.cmd_push_constants(command_buffer, context->pipeline_layout,
                                  VK_SHADER_STAGE_ALL_GRAPHICS, 0,
                                  SUN_VK_PUSH_BYTES, push_constants);
}

// Render one item range into a pass target. Pipeline 0 uses the visual
// pipeline with the pass transform; pipeline 3 binds the composite pipeline
// and the descriptor set for texture_key. Items whose owner is not `slot`
// are skipped (validation rejects orphan payloads before any draw).
static void sun_vk_pass_record_items(
  SunVkContext *context, VkCommandBuffer command_buffer, const uint8_t *items,
  const uint8_t *shapes, VkBuffer vertex_buffer, SunVkPassTarget *passes,
  int32_t pass_count, int32_t slot, SunVkTarget *target, int32_t origin_x,
  int32_t origin_y, int32_t first_index, int32_t count, float pass_scale_x,
  float pass_scale_y, float pass_offset_x, float pass_offset_y) {
  VkViewport viewport;
  memset(&viewport, 0, sizeof(viewport));
  viewport.width = (float) target->width;
  viewport.height = (float) target->height;
  viewport.minDepth = 0.0f;
  viewport.maxDepth = 1.0f;
  context->api.cmd_set_viewport(command_buffer, 0, 1, &viewport);
  VkDeviceSize vertex_offset = 0;
  context->api.cmd_bind_vertex_buffers(command_buffer, 0, 1, &vertex_buffer,
                                       &vertex_offset);
  for (int32_t rel = 0; rel < count; rel++) {
    int32_t index = first_index + rel;
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    if (sun_vk_read_i32(item, 32) != slot) {
      continue;
    }
    int x = 0, y = 0, item_width = 0, item_height = 0;
    if (!sun_vk_pass_clamp_rect(sun_vk_read_i32(item, 8) - origin_x,
                                sun_vk_read_i32(item, 12) - origin_y,
                                sun_vk_read_i32(item, 16),
                                sun_vk_read_i32(item, 20), target->width,
                                target->height, &x, &y, &item_width,
                                &item_height)) {
      continue;
    }
    int32_t pipeline_mode = sun_vk_read_i32(item, 24);
    if (pipeline_mode == 0) {
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     passes[slot].visual_pipeline);
    } else if (pipeline_mode == 3) {
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     passes[slot].composite_pipeline);
      int32_t texture_key = sun_vk_read_i32(item, 28);
      if (texture_key >= 0 && texture_key < pass_count) {
        context->api.cmd_bind_descriptor_sets(
          command_buffer, VK_PIPELINE_BIND_POINT_GRAPHICS,
          context->pipeline_layout, 0, 1, &passes[texture_key].set, 0, NULL);
      }
    } else {
      continue;
    }
    VkRect2D scissor;
    memset(&scissor, 0, sizeof(scissor));
    scissor.offset.x = x;
    scissor.offset.y = y;
    scissor.extent.width = (uint32_t) item_width;
    scissor.extent.height = (uint32_t) item_height;
    context->api.cmd_set_scissor(command_buffer, 0, 1, &scissor);
    sun_vk_pass_push_shape(context, command_buffer,
                           shapes + index * SUN_VK_SHAPE_BYTES, pass_scale_x,
                           pass_scale_y, pass_offset_x, pass_offset_y);
    context->api.cmd_draw(command_buffer, (uint32_t) sun_vk_read_i32(item, 4),
                          1, (uint32_t) sun_vk_read_i32(item, 0), 0);
  }
}

// Render the whole multi-pass frame: pass records deepest-first, then the
// main pass over owner -1 items. Pass images are left in
// COLOR_ATTACHMENT_OPTIMAL after the final barrier so a repeat render starts
// from a layout the driver accepts.
static void sun_vk_pass_record_frame(
  SunVkContext *context, VkCommandBuffer command_buffer, SunVkTarget *main,
  VkPipeline main_visual_pipeline, VkPipeline main_composite_pipeline,
  SunVkPassTarget *passes, int32_t pass_count, const uint8_t *layers,
  float red, float green, float blue, float alpha, const uint8_t *items,
  int32_t item_count, const uint8_t *shapes, VkBuffer vertex_buffer) {
  for (int32_t slot = pass_count - 1; slot >= 0; slot--) {
    const uint8_t *record = layers + slot * SUN_VK_LAYER_RECORD_BYTES;
    int32_t origin_x = sun_vk_read_i32(record, 0);
    int32_t origin_y = sun_vk_read_i32(record, 4);
    int32_t child_first = sun_vk_read_i32(record, 16);
    int32_t child_count = sun_vk_read_i32(record, 20);
    SunVkTarget *target = &passes[slot].target;
    sun_vk_pass_begin_on(context, command_buffer, target, red, green, blue,
                         alpha, main->image);
    sun_vk_pass_record_items(
      context, command_buffer, items, shapes, vertex_buffer, passes,
      pass_count, slot, target, origin_x, origin_y, child_first, child_count,
      sun_vk_read_f32(record, 28), sun_vk_read_f32(record, 32),
      sun_vk_read_f32(record, 36), sun_vk_read_f32(record, 40));
    context->api.cmd_end_render_pass(command_buffer);
    sun_vk_pass_image_barrier(
      context, command_buffer, target->image,
      VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT, VK_ACCESS_SHADER_READ_BIT,
      VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
      VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT,
      VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
      VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL);
  }
  sun_vk_pass_begin_on(context, command_buffer, main, red, green, blue, alpha,
                       main->image);
  VkViewport viewport;
  memset(&viewport, 0, sizeof(viewport));
  viewport.width = (float) main->width;
  viewport.height = (float) main->height;
  viewport.minDepth = 0.0f;
  viewport.maxDepth = 1.0f;
  context->api.cmd_set_viewport(command_buffer, 0, 1, &viewport);
  VkDeviceSize vertex_offset = 0;
  context->api.cmd_bind_vertex_buffers(command_buffer, 0, 1, &vertex_buffer,
                                       &vertex_offset);
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    if (sun_vk_read_i32(item, 32) != -1) {
      continue;
    }
    int x = 0, y = 0, item_width = 0, item_height = 0;
    if (!sun_vk_pass_clamp_rect(sun_vk_read_i32(item, 8),
                                sun_vk_read_i32(item, 12),
                                sun_vk_read_i32(item, 16),
                                sun_vk_read_i32(item, 20), main->width,
                                main->height, &x, &y, &item_width,
                                &item_height)) {
      continue;
    }
    int32_t pipeline_mode = sun_vk_read_i32(item, 24);
    if (pipeline_mode == 0) {
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     main_visual_pipeline);
    } else if (pipeline_mode == 3) {
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     main_composite_pipeline);
      int32_t texture_key = sun_vk_read_i32(item, 28);
      if (texture_key >= 0 && texture_key < pass_count) {
        context->api.cmd_bind_descriptor_sets(
          command_buffer, VK_PIPELINE_BIND_POINT_GRAPHICS,
          context->pipeline_layout, 0, 1, &passes[texture_key].set, 0, NULL);
      }
    } else {
      continue;
    }
    VkRect2D scissor;
    memset(&scissor, 0, sizeof(scissor));
    scissor.offset.x = x;
    scissor.offset.y = y;
    scissor.extent.width = (uint32_t) item_width;
    scissor.extent.height = (uint32_t) item_height;
    context->api.cmd_set_scissor(command_buffer, 0, 1, &scissor);
    sun_vk_pass_push_shape(context, command_buffer,
                           shapes + index * SUN_VK_SHAPE_BYTES, 1.0f, -1.0f,
                           0.0f, 0.0f);
    context->api.cmd_draw(command_buffer, (uint32_t) sun_vk_read_i32(item, 4),
                          1, (uint32_t) sun_vk_read_i32(item, 0), 0);
  }
  context->api.cmd_end_render_pass(command_buffer);
  for (int32_t slot = 0; slot < pass_count; slot++) {
    sun_vk_pass_image_barrier(
      context, command_buffer, passes[slot].target.image,
      VK_ACCESS_SHADER_READ_BIT, VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT,
      VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT,
      VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
      VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL,
      VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL);
  }
}

// Multi-pass one-shot proof: same pass machinery as the timing session, driven
// from locally owned resources on the caller's context. Reached only when the
// wire payload carries pass records (layer_bytes > 0); single-pass payloads
// keep the byte-identical legacy path in sun_vk_draw_proof.
static int sun_vk_draw_proof_multi_pass(
  SunVkContext *context, int32_t width, int32_t height, float red,
  float green, float blue, float alpha, const uint8_t *vertices,
  int32_t vertex_bytes, const uint8_t *items, int32_t item_bytes,
  const uint8_t *shapes, int32_t shape_bytes, const uint8_t *layers,
  int32_t layer_bytes, uint8_t *output, int32_t output_bytes) {
  int32_t item_count = sun_vk_pass_validate_payload(
    width, height, vertices, vertex_bytes, items, item_bytes, shapes,
    shape_bytes, layers, layer_bytes);
  if (item_count < 0 || vertex_bytes <= 0) {
    return 0;
  }
  int32_t pass_count = layer_bytes / SUN_VK_LAYER_RECORD_BYTES;
  uint64_t required_output = (uint64_t) width * (uint64_t) height * 4u;
  if (required_output > (uint64_t) output_bytes) {
    return 0;
  }
  SunVkTarget target;
  memset(&target, 0, sizeof(target));
  if (!sun_vk_create_target(context, width, height, &target)) {
    return 0;
  }
  VkPipeline main_visual = 0;
  VkPipeline main_composite = 0;
  SunVkPassTarget *passes = NULL;
  VkBuffer vertex_buffer = 0;
  VkDeviceMemory vertex_memory = 0;
  void *vertex_mapped = NULL;
  VkBuffer readback_buffer = 0;
  VkDeviceMemory readback_memory = 0;
  void *readback_mapped = NULL;
  VkCommandBuffer command_buffer = 0;
  int ok = 0;
  if (!sun_vk_create_pipeline(context, target.render_pass, width, height,
                              context->visual_shader, &main_visual) ||
      !sun_vk_create_pipeline(context, target.render_pass, width, height,
                              context->composite_shader,
                              &main_composite)) {
    goto done;
  }
  passes = (SunVkPassTarget *) calloc((size_t) pass_count,
                                      sizeof(SunVkPassTarget));
  if (passes == NULL) {
    goto done;
  }
  for (int32_t slot = 0; slot < pass_count; slot++) {
    int32_t pass_width =
      sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES, 8);
    int32_t pass_height =
      sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES, 12);
    if (!sun_vk_create_pass_target(context, &passes[slot], pass_width,
                                   pass_height)) {
      goto done;
    }
  }
  if (!sun_vk_create_buffer(context, (VkDeviceSize) vertex_bytes,
                            VK_BUFFER_USAGE_VERTEX_BUFFER_BIT,
                            VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
                              VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
                            &vertex_buffer, &vertex_memory, &vertex_mapped)) {
    goto done;
  }
  memcpy(vertex_mapped, vertices, (size_t) vertex_bytes);
  if (!sun_vk_create_buffer(context, required_output,
                            VK_BUFFER_USAGE_TRANSFER_DST_BIT,
                            VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
                              VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
                            &readback_buffer, &readback_memory,
                            &readback_mapped)) {
    goto done;
  }
  {
    VkCommandBufferAllocateInfo allocate_info;
    memset(&allocate_info, 0, sizeof(allocate_info));
    allocate_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO;
    allocate_info.commandPool = context->command_pool;
    allocate_info.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
    allocate_info.commandBufferCount = 1;
    if (context->api.allocate_command_buffers(context->device, &allocate_info,
                                              &command_buffer) != VK_SUCCESS) {
      goto done;
    }
    VkCommandBufferBeginInfo begin_info;
    memset(&begin_info, 0, sizeof(begin_info));
    begin_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO;
    if (context->api.begin_command_buffer(command_buffer, &begin_info) !=
        VK_SUCCESS) {
      goto done;
    }
  }
  sun_vk_pass_record_frame(context, command_buffer, &target, main_visual,
                           main_composite, passes, pass_count, layers, red,
                           green, blue, alpha, items, item_count, shapes,
                           vertex_buffer);
  {
    VkImageMemoryBarrier barrier;
    memset(&barrier, 0, sizeof(barrier));
    barrier.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
    barrier.srcAccessMask = VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT;
    barrier.dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
    barrier.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
    barrier.newLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
    barrier.srcQueueFamilyIndex = ~0u;
    barrier.dstQueueFamilyIndex = ~0u;
    barrier.image = target.image;
    barrier.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
    barrier.subresourceRange.baseMipLevel = 0;
    barrier.subresourceRange.levelCount = 1;
    barrier.subresourceRange.baseArrayLayer = 0;
    barrier.subresourceRange.layerCount = 1;
    context->api.cmd_pipeline_barrier(
      command_buffer, VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
      VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, NULL, 0, NULL, 1, &barrier);
    VkBufferImageCopy copy;
    memset(&copy, 0, sizeof(copy));
    copy.imageSubresource.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
    copy.imageSubresource.mipLevel = 0;
    copy.imageSubresource.baseArrayLayer = 0;
    copy.imageSubresource.layerCount = 1;
    copy.imageExtent.width = (uint32_t) width;
    copy.imageExtent.height = (uint32_t) height;
    copy.imageExtent.depth = 1;
    context->api.cmd_copy_image_to_buffer(command_buffer, target.image,
                                          VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
                                          readback_buffer, 1, &copy);
  }
  if (context->api.end_command_buffer(command_buffer) != VK_SUCCESS) {
    goto done;
  }
  {
    VkSubmitInfo submit;
    memset(&submit, 0, sizeof(submit));
    submit.sType = VK_STRUCTURE_TYPE_SUBMIT_INFO;
    submit.commandBufferCount = 1;
    submit.pCommandBuffers = &command_buffer;
    if (context->api.reset_fences(context->device, 1, &context->fence) !=
          VK_SUCCESS ||
        context->api.queue_submit(context->queue, 1, &submit,
                                  context->fence) != VK_SUCCESS ||
        context->api.wait_for_fences(context->device, 1, &context->fence, 1,
                                     ~(uint64_t) 0) != VK_SUCCESS) {
      goto done;
    }
  }
  memcpy(output, readback_mapped, (size_t) required_output);
  ok = 1;
done:
  if (command_buffer != 0) {
    context->api.free_command_buffers(context->device, context->command_pool,
                                      1, &command_buffer);
  }
  sun_vk_unmap_and_destroy_buffer(context, readback_buffer, readback_memory);
  sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
  if (passes != NULL) {
    for (int32_t slot = 0; slot < pass_count; slot++) {
      sun_vk_destroy_pass_target(context, &passes[slot]);
    }
    free(passes);
  }
  if (main_visual != 0 && context->api.destroy_pipeline != NULL) {
    context->api.destroy_pipeline(context->device, main_visual, NULL);
  }
  if (main_composite != 0 && context->api.destroy_pipeline != NULL) {
    context->api.destroy_pipeline(context->device, main_composite, NULL);
  }
  sun_vk_destroy_target(context, &target);
  return ok;
}

static int sun_vk_draw_proof(SunVkContext *context,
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
  if (context == NULL || width <= 0 || height <= 0 || output == NULL ||
      output_bytes <= 0) {
    return 0;
  }
  uint64_t required_output = (uint64_t) width * (uint64_t) height * 4u;
  if (required_output > (uint64_t) output_bytes) {
    return 0;
  }
  if (layer_bytes > 0) {
    return sun_vk_draw_proof_multi_pass(
      context, width, height, red, green, blue, alpha, vertices, vertex_bytes,
      items, item_bytes, shapes, shape_bytes, layers, layer_bytes, output,
      output_bytes);
  }
  if (vertex_bytes < 0 || item_bytes < 0 || shape_bytes < 0 ||
      vertex_bytes % SUN_VK_VERTEX_BYTES != 0 ||
      item_bytes % SUN_VK_ITEM_BYTES != 0 ||
      (vertices == NULL && vertex_bytes != 0) ||
      (items == NULL && item_bytes != 0) || shapes == NULL) {
    return 0;
  }
  int32_t vertex_count = vertex_bytes / SUN_VK_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_VK_ITEM_BYTES;
  if ((uint64_t) shape_bytes <
      (uint64_t) item_count * (uint64_t) SUN_VK_SHAPE_BYTES) {
    return 0;
  }
  int32_t has_image_item = 0;
  int32_t has_composite_item = 0;
  int32_t has_text_item = 0;
  // Visual items use pipeline 0; proof-only texture upload items use pipeline
  // 1 (glyph atlas), 2 (image) and pipeline 3 (composite). A text item must
  // be the only texture item in the pass: this offscreen draw uploads exactly
  // one texture, so mixing a glyph atlas with an image texture would sample
  // the wrong buffer. Any other pipeline or owner scope is outside this
  // offscreen pass and must be rejected instead of dropped.
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t pipeline = sun_vk_read_i32(item, 24);
    int32_t owner = sun_vk_read_i32(item, 32);
    // Single-pass payloads only: the main pass tags visual items with
    // owner -1 and proof-only callers may use 0. Pass-record payloads are
    // dispatched to the multi-pass renderer above before this loop.
    if ((pipeline != 0 && pipeline != 1 && pipeline != 2 && pipeline != 3) ||
        (owner != -1 && owner != 0)) {
      return 0;
    }
    if (pipeline == 1) {
      has_text_item = 1;
    }
    if (pipeline == 2) {
      has_image_item = 1;
    }
    if (pipeline == 3) {
      has_composite_item = 1;
    }
    int32_t first = sun_vk_read_i32(item, 0);
    int32_t count = sun_vk_read_i32(item, 4);
    if (first < 0 || count <= 0 || first + count > vertex_count) {
      return 0;
    }
  }
  if (has_text_item && (has_image_item || has_composite_item)) {
    return 0;
  }
  int32_t needs_texture = has_image_item || has_composite_item;
  int32_t needs_text_texture = has_text_item;
  if (needs_texture) {
    if (texture == NULL || texture_width <= 0 || texture_height <= 0 ||
        texture_bytes < texture_width * texture_height * 4) {
      return 0;
    }
  }
  if (needs_text_texture) {
    if (texture == NULL || texture_width <= 0 || texture_height <= 0 ||
        texture_bytes < texture_width * texture_height * 4) {
      return 0;
    }
  }
  SunVkTarget target;
  memset(&target, 0, sizeof(target));
  if (!sun_vk_create_target(context, width, height, &target)) {
    sun_vk_destroy_target(context, &target);
    return 0;
  }
  if (!sun_vk_create_pipeline(context, target.render_pass, width, height,
                              context->visual_shader, &target.pipeline) ||
      (has_image_item &&
       !sun_vk_create_pipeline(context, target.render_pass, width, height,
                               context->image_shader, &target.image_pipeline)) ||
      (has_composite_item &&
       !sun_vk_create_pipeline(context, target.render_pass, width, height,
                               context->composite_shader,
                               &target.composite_pipeline)) ||
      (has_text_item &&
       !sun_vk_create_pipeline(context, target.render_pass, width, height,
                               context->text_shader,
                               &target.text_pipeline))) {
    sun_vk_destroy_target(context, &target);
    return 0;
  }
  VkBuffer vertex_buffer = 0;
  VkDeviceMemory vertex_memory = 0;
  void *vertex_mapped = NULL;
  if (vertex_bytes > 0) {
    if (!sun_vk_create_buffer(context, (VkDeviceSize) vertex_bytes,
                              VK_BUFFER_USAGE_VERTEX_BUFFER_BIT,
                              VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
                                VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
                              &vertex_buffer, &vertex_memory,
                              &vertex_mapped)) {
      sun_vk_destroy_target(context, &target);
      return 0;
    }
    memcpy(vertex_mapped, vertices, (size_t) vertex_bytes);
  }
  VkDeviceSize readback_size = (VkDeviceSize) required_output;
  VkBuffer readback_buffer = 0;
  VkDeviceMemory readback_memory = 0;
  void *readback_mapped = NULL;
  if (!sun_vk_create_buffer(context, readback_size,
                            VK_BUFFER_USAGE_TRANSFER_DST_BIT,
                            VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
                              VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
                            &readback_buffer, &readback_memory,
                            &readback_mapped)) {
    sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
    sun_vk_destroy_target(context, &target);
    return 0;
  }
  SunVkTexture texture_resources;
  memset(&texture_resources, 0, sizeof(texture_resources));
  if ((needs_texture || needs_text_texture) &&
      !sun_vk_create_texture(context, texture, texture_width, texture_height,
                             &texture_resources)) {
    sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
    sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
    sun_vk_destroy_target(context, &target);
    return 0;
  }
  VkCommandBuffer command_buffer = 0;
  VkCommandBufferAllocateInfo allocate_info;
  memset(&allocate_info, 0, sizeof(allocate_info));
  allocate_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO;
  allocate_info.commandPool = context->command_pool;
  allocate_info.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
  allocate_info.commandBufferCount = 1;
  if (context->api.allocate_command_buffers(context->device, &allocate_info,
                                            &command_buffer) != VK_SUCCESS) {
    sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
    sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
    sun_vk_destroy_texture(context, &texture_resources);
    sun_vk_destroy_target(context, &target);
    return 0;
  }
  VkCommandBufferBeginInfo begin_info;
  memset(&begin_info, 0, sizeof(begin_info));
  begin_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO;
  if (context->api.begin_command_buffer(command_buffer, &begin_info) !=
      VK_SUCCESS) {
    context->api.free_command_buffers(context->device, context->command_pool, 1,
                                      &command_buffer);
    sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
    sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
    sun_vk_destroy_texture(context, &texture_resources);
    sun_vk_destroy_target(context, &target);
    return 0;
  }
  if (needs_texture || needs_text_texture) {
    VkImageMemoryBarrier texture_to_copy;
    memset(&texture_to_copy, 0, sizeof(texture_to_copy));
    texture_to_copy.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
    texture_to_copy.srcAccessMask = 0;
    texture_to_copy.dstAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
    texture_to_copy.oldLayout = VK_IMAGE_LAYOUT_UNDEFINED;
    texture_to_copy.newLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
    texture_to_copy.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
    texture_to_copy.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
    texture_to_copy.image = texture_resources.image;
    texture_to_copy.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
    texture_to_copy.subresourceRange.baseMipLevel = 0;
    texture_to_copy.subresourceRange.levelCount = 1;
    texture_to_copy.subresourceRange.baseArrayLayer = 0;
    texture_to_copy.subresourceRange.layerCount = 1;
    context->api.cmd_pipeline_barrier(
      command_buffer, VK_PIPELINE_STAGE_TRANSFER_BIT,
      VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, NULL, 0, NULL, 1,
      &texture_to_copy);
    VkBufferImageCopy texture_copy;
    memset(&texture_copy, 0, sizeof(texture_copy));
    texture_copy.imageSubresource.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
    texture_copy.imageSubresource.mipLevel = 0;
    texture_copy.imageSubresource.baseArrayLayer = 0;
    texture_copy.imageSubresource.layerCount = 1;
    texture_copy.imageExtent.width = (uint32_t) texture_width;
    texture_copy.imageExtent.height = (uint32_t) texture_height;
    texture_copy.imageExtent.depth = 1;
    context->api.cmd_copy_buffer_to_image(
      command_buffer, texture_resources.staging, texture_resources.image,
      VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &texture_copy);
    VkImageMemoryBarrier texture_to_sample;
    memset(&texture_to_sample, 0, sizeof(texture_to_sample));
    texture_to_sample.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
    texture_to_sample.srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
    texture_to_sample.dstAccessMask = VK_ACCESS_SHADER_READ_BIT;
    texture_to_sample.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
    texture_to_sample.newLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
    texture_to_sample.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
    texture_to_sample.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
    texture_to_sample.image = texture_resources.image;
    texture_to_sample.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
    texture_to_sample.subresourceRange.baseMipLevel = 0;
    texture_to_sample.subresourceRange.levelCount = 1;
    texture_to_sample.subresourceRange.baseArrayLayer = 0;
    texture_to_sample.subresourceRange.layerCount = 1;
    context->api.cmd_pipeline_barrier(
      command_buffer, VK_PIPELINE_STAGE_TRANSFER_BIT,
      VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT, 0, 0, NULL, 0, NULL, 1,
      &texture_to_sample);
  }
  VkClearValue clear_value;
  memset(&clear_value, 0, sizeof(clear_value));
  clear_value.color.float32[0] = red;
  clear_value.color.float32[1] = green;
  clear_value.color.float32[2] = blue;
  clear_value.color.float32[3] = alpha;
  VkRenderPassBeginInfo pass_begin;
  memset(&pass_begin, 0, sizeof(pass_begin));
  pass_begin.sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO;
  pass_begin.renderPass = target.render_pass;
  pass_begin.framebuffer = target.framebuffer;
  pass_begin.renderArea.extent.width = (uint32_t) width;
  pass_begin.renderArea.extent.height = (uint32_t) height;
  pass_begin.clearValueCount = 1;
  pass_begin.pClearValues = &clear_value;
  context->api.cmd_begin_render_pass(command_buffer, &pass_begin,
                                      VK_COMMAND_BUFFER_LEVEL_PRIMARY);
  if (item_count > 0 && vertex_bytes > 0) {
    VkViewport viewport;
    memset(&viewport, 0, sizeof(viewport));
    viewport.width = (float) width;
    viewport.height = (float) height;
    viewport.minDepth = 0.0f;
    viewport.maxDepth = 1.0f;
    context->api.cmd_set_viewport(command_buffer, 0, 1, &viewport);
    VkDeviceSize vertex_offset = 0;
    context->api.cmd_bind_vertex_buffers(command_buffer, 0, 1, &vertex_buffer,
                                         &vertex_offset);
    for (int32_t index = 0; index < item_count; index++) {
      const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
      int32_t x = sun_vk_read_i32(item, 8);
      int32_t y = sun_vk_read_i32(item, 12);
      int32_t item_width = sun_vk_read_i32(item, 16);
      int32_t item_height = sun_vk_read_i32(item, 20);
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
      int32_t pipeline_mode = sun_vk_read_i32(item, 24);
      VkPipeline item_pipeline = target.pipeline;
      if (pipeline_mode == 1) {
        item_pipeline = target.text_pipeline;
      } else if (pipeline_mode == 2) {
        item_pipeline = target.image_pipeline;
      } else if (pipeline_mode == 3) {
        item_pipeline = target.composite_pipeline;
      }
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     item_pipeline);
      if (needs_texture || needs_text_texture) {
        context->api.cmd_bind_descriptor_sets(
          command_buffer, VK_PIPELINE_BIND_POINT_GRAPHICS,
          context->pipeline_layout, 0, 1, &texture_resources.set, 0, NULL);
      }
      VkRect2D scissor;
      memset(&scissor, 0, sizeof(scissor));
      scissor.offset.x = x;
      scissor.offset.y = y;
      scissor.extent.width = (uint32_t) item_width;
      scissor.extent.height = (uint32_t) item_height;
      context->api.cmd_set_scissor(command_buffer, 0, 1, &scissor);
      float push_constants[20];
      memset(push_constants, 0, sizeof(push_constants));
      // Main-pass transform. The Metal wire positions are y-up NDC; Vulkan's
      // viewport has y down, so the proof pass flips y while preserving the
      // readback orientation.
      push_constants[0] = 1.0f;
      push_constants[1] = -1.0f;
      push_constants[2] = 0.0f;
      push_constants[3] = 0.0f;
      const uint8_t *shape = shapes + index * SUN_VK_SHAPE_BYTES;
      for (int i = 0; i < 16; i++) {
        push_constants[4 + i] = sun_vk_read_f32(shape, (size_t) i * 4);
      }
      context->api.cmd_push_constants(command_buffer,
                                      context->pipeline_layout,
                                      VK_SHADER_STAGE_ALL_GRAPHICS, 0,
                                      SUN_VK_PUSH_BYTES, push_constants);
      context->api.cmd_draw(command_buffer, (uint32_t) sun_vk_read_i32(item, 4),
                            1, (uint32_t) sun_vk_read_i32(item, 0), 0);
    }
  }
  context->api.cmd_end_render_pass(command_buffer);
  VkImageMemoryBarrier barrier;
  memset(&barrier, 0, sizeof(barrier));
  barrier.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  barrier.srcAccessMask = VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT;
  barrier.dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
  barrier.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  barrier.newLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  barrier.srcQueueFamilyIndex = ~0u;
  barrier.dstQueueFamilyIndex = ~0u;
  barrier.image = target.image;
  barrier.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  barrier.subresourceRange.baseMipLevel = 0;
  barrier.subresourceRange.levelCount = 1;
  barrier.subresourceRange.baseArrayLayer = 0;
  barrier.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(command_buffer,
                                    VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
                                    VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, NULL,
                                    0, NULL, 1, &barrier);
  VkBufferImageCopy copy;
  memset(&copy, 0, sizeof(copy));
  copy.imageSubresource.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  copy.imageSubresource.mipLevel = 0;
  copy.imageSubresource.baseArrayLayer = 0;
  copy.imageSubresource.layerCount = 1;
  copy.imageExtent.width = (uint32_t) width;
  copy.imageExtent.height = (uint32_t) height;
  copy.imageExtent.depth = 1;
  context->api.cmd_copy_image_to_buffer(command_buffer, target.image,
                                        VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
                                        readback_buffer, 1, &copy);
  if (context->api.end_command_buffer(command_buffer) != VK_SUCCESS) {
    context->api.free_command_buffers(context->device, context->command_pool, 1,
                                      &command_buffer);
    sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
    sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
    sun_vk_destroy_texture(context, &texture_resources);
    sun_vk_destroy_target(context, &target);
    return 0;
  }
  VkSubmitInfo submit;
  memset(&submit, 0, sizeof(submit));
  submit.sType = VK_STRUCTURE_TYPE_SUBMIT_INFO;
  submit.commandBufferCount = 1;
  submit.pCommandBuffers = &command_buffer;
  if (context->api.reset_fences(context->device, 1, &context->fence) !=
      VK_SUCCESS ||
      context->api.queue_submit(context->queue, 1, &submit, context->fence) !=
      VK_SUCCESS ||
      context->api.wait_for_fences(context->device, 1, &context->fence, 1,
                                   ~(uint64_t) 0) != VK_SUCCESS) {
    context->api.free_command_buffers(context->device, context->command_pool, 1,
                                      &command_buffer);
    sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
    sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
    sun_vk_destroy_texture(context, &texture_resources);
    sun_vk_destroy_target(context, &target);
    return 0;
  }
  memcpy(output, readback_mapped, (size_t) readback_size);
  context->api.unmap_memory(context->device, readback_memory);
  context->api.free_command_buffers(context->device, context->command_pool, 1,
                                    &command_buffer);
  sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
  sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
  sun_vk_destroy_texture(context, &texture_resources);
  sun_vk_destroy_target(context, &target);
  return 1;
}

static int sun_vk_validate_two_image_payload(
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
      vertex_bytes % SUN_VK_VERTEX_BYTES != 0 ||
      item_bytes % SUN_VK_ITEM_BYTES != 0 ||
      shape_bytes % SUN_VK_SHAPE_BYTES != 0) {
    return 0;
  }
  int32_t vertex_count = vertex_bytes / SUN_VK_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_VK_ITEM_BYTES;
  if (item_count < 2 ||
      (uint64_t) shape_bytes !=
        (uint64_t) item_count * (uint64_t) SUN_VK_SHAPE_BYTES) {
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
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t pipeline = sun_vk_read_i32(item, 24);
    int32_t texture_key = sun_vk_read_i32(item, 28);
    int32_t owner = sun_vk_read_i32(item, 32);
    int32_t first = sun_vk_read_i32(item, 0);
    int32_t count = sun_vk_read_i32(item, 4);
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

static void sun_vk_transition_proof_texture(SunVkContext *context,
                                            VkCommandBuffer command_buffer,
                                            SunVkTexture *texture,
                                            int32_t texture_width,
                                            int32_t texture_height) {
  VkImageMemoryBarrier texture_to_copy;
  memset(&texture_to_copy, 0, sizeof(texture_to_copy));
  texture_to_copy.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  texture_to_copy.srcAccessMask = 0;
  texture_to_copy.dstAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
  texture_to_copy.oldLayout = VK_IMAGE_LAYOUT_UNDEFINED;
  texture_to_copy.newLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
  texture_to_copy.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
  texture_to_copy.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
  texture_to_copy.image = texture->image;
  texture_to_copy.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  texture_to_copy.subresourceRange.baseMipLevel = 0;
  texture_to_copy.subresourceRange.levelCount = 1;
  texture_to_copy.subresourceRange.baseArrayLayer = 0;
  texture_to_copy.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(
    command_buffer, VK_PIPELINE_STAGE_TRANSFER_BIT,
    VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, NULL, 0, NULL, 1,
    &texture_to_copy);
  VkBufferImageCopy texture_copy;
  memset(&texture_copy, 0, sizeof(texture_copy));
  texture_copy.imageSubresource.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  texture_copy.imageSubresource.mipLevel = 0;
  texture_copy.imageSubresource.baseArrayLayer = 0;
  texture_copy.imageSubresource.layerCount = 1;
  texture_copy.imageExtent.width = (uint32_t) texture_width;
  texture_copy.imageExtent.height = (uint32_t) texture_height;
  texture_copy.imageExtent.depth = 1;
  context->api.cmd_copy_buffer_to_image(
    command_buffer, texture->staging, texture->image,
    VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &texture_copy);
  VkImageMemoryBarrier texture_to_sample;
  memset(&texture_to_sample, 0, sizeof(texture_to_sample));
  texture_to_sample.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  texture_to_sample.srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
  texture_to_sample.dstAccessMask = VK_ACCESS_SHADER_READ_BIT;
  texture_to_sample.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
  texture_to_sample.newLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
  texture_to_sample.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
  texture_to_sample.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
  texture_to_sample.image = texture->image;
  texture_to_sample.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  texture_to_sample.subresourceRange.baseMipLevel = 0;
  texture_to_sample.subresourceRange.levelCount = 1;
  texture_to_sample.subresourceRange.baseArrayLayer = 0;
  texture_to_sample.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(
    command_buffer, VK_PIPELINE_STAGE_TRANSFER_BIT,
    VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT, 0, 0, NULL, 0, NULL, 1,
    &texture_to_sample);
}

static void sun_vk_cleanup_draw_proof_two(
  SunVkContext *context, SunVkTarget *target, VkBuffer vertex_buffer,
  VkDeviceMemory vertex_memory, VkBuffer readback_buffer,
  VkDeviceMemory readback_memory, SunVkTexture *textures,
  VkCommandBuffer *command_buffer) {
  if (context != NULL && command_buffer != NULL && *command_buffer != 0 &&
      context->api.free_command_buffers != NULL) {
    context->api.free_command_buffers(context->device, context->command_pool, 1,
                                      command_buffer);
    *command_buffer = 0;
  }
  sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
  sun_vk_unmap_and_destroy_buffer(context, readback_buffer, readback_memory);
  sun_vk_destroy_texture(context, &textures[0]);
  sun_vk_destroy_texture(context, &textures[1]);
  sun_vk_destroy_target(context, target);
}

static int sun_vk_draw_proof_two(
  SunVkContext *context, int32_t width, int32_t height, float red, float green,
  float blue, float alpha, const uint8_t *vertices, int32_t vertex_bytes,
  const uint8_t *items, int32_t item_bytes, const uint8_t *shapes,
  int32_t shape_bytes, const uint8_t *layers, int32_t layer_bytes,
  const uint8_t *texture0, int32_t texture0_bytes, int32_t texture0_width,
  int32_t texture0_height, const uint8_t *texture1, int32_t texture1_bytes,
  int32_t texture1_width, int32_t texture1_height, uint8_t *output,
  int32_t output_bytes) {
  (void) layers;
  if (context == NULL || width <= 0 || height <= 0 || output == NULL ||
      output_bytes <= 0) {
    return 0;
  }
  uint64_t required_output = (uint64_t) width * (uint64_t) height * 4u;
  if ((uint64_t) output_bytes < required_output) {
    return 0;
  }
  if (!sun_vk_validate_two_image_payload(
        vertices, vertex_bytes, items, item_bytes, shapes, shape_bytes, layers,
        layer_bytes, texture0, texture0_bytes, texture0_width, texture0_height,
        texture1, texture1_bytes, texture1_width, texture1_height)) {
    return 0;
  }
  int32_t item_count = item_bytes / SUN_VK_ITEM_BYTES;
  SunVkTarget target;
  memset(&target, 0, sizeof(target));
  SunVkTexture textures[2];
  memset(textures, 0, sizeof(textures));
  VkBuffer vertex_buffer = 0;
  VkDeviceMemory vertex_memory = 0;
  void *vertex_mapped = NULL;
  VkBuffer readback_buffer = 0;
  VkDeviceMemory readback_memory = 0;
  void *readback_mapped = NULL;
  VkCommandBuffer command_buffer = 0;
  if (!sun_vk_create_target(context, width, height, &target)) {
    sun_vk_cleanup_draw_proof_two(
      context, &target, vertex_buffer, vertex_memory, readback_buffer,
      readback_memory, textures, &command_buffer);
    return 0;
  }
  if (!sun_vk_create_pipeline(context, target.render_pass, width, height,
                              context->visual_shader, &target.pipeline) ||
      !sun_vk_create_pipeline(context, target.render_pass, width, height,
                              context->image_shader, &target.image_pipeline)) {
    sun_vk_cleanup_draw_proof_two(
      context, &target, vertex_buffer, vertex_memory, readback_buffer,
      readback_memory, textures, &command_buffer);
    return 0;
  }
  if (!sun_vk_create_buffer(context, (VkDeviceSize) vertex_bytes,
                            VK_BUFFER_USAGE_VERTEX_BUFFER_BIT,
                            VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
                              VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
                            &vertex_buffer, &vertex_memory,
                            &vertex_mapped)) {
    sun_vk_cleanup_draw_proof_two(
      context, &target, vertex_buffer, vertex_memory, readback_buffer,
      readback_memory, textures, &command_buffer);
    return 0;
  }
  memcpy(vertex_mapped, vertices, (size_t) vertex_bytes);
  if (!sun_vk_create_buffer(context, (VkDeviceSize) required_output,
                            VK_BUFFER_USAGE_TRANSFER_DST_BIT,
                            VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
                              VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
                            &readback_buffer, &readback_memory,
                            &readback_mapped)) {
    sun_vk_cleanup_draw_proof_two(
      context, &target, vertex_buffer, vertex_memory, readback_buffer,
      readback_memory, textures, &command_buffer);
    return 0;
  }
  if (!sun_vk_create_texture(context, texture0, texture0_width,
                             texture0_height, &textures[0]) ||
      !sun_vk_create_texture(context, texture1, texture1_width,
                             texture1_height, &textures[1])) {
    sun_vk_cleanup_draw_proof_two(
      context, &target, vertex_buffer, vertex_memory, readback_buffer,
      readback_memory, textures, &command_buffer);
    return 0;
  }
  VkCommandBufferAllocateInfo allocate_info;
  memset(&allocate_info, 0, sizeof(allocate_info));
  allocate_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO;
  allocate_info.commandPool = context->command_pool;
  allocate_info.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
  allocate_info.commandBufferCount = 1;
  if (context->api.allocate_command_buffers(context->device, &allocate_info,
                                            &command_buffer) != VK_SUCCESS) {
    command_buffer = 0;
    sun_vk_cleanup_draw_proof_two(
      context, &target, vertex_buffer, vertex_memory, readback_buffer,
      readback_memory, textures, &command_buffer);
    return 0;
  }
  VkCommandBufferBeginInfo begin_info;
  memset(&begin_info, 0, sizeof(begin_info));
  begin_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO;
  if (context->api.begin_command_buffer(command_buffer, &begin_info) !=
      VK_SUCCESS) {
    sun_vk_cleanup_draw_proof_two(
      context, &target, vertex_buffer, vertex_memory, readback_buffer,
      readback_memory, textures, &command_buffer);
    return 0;
  }
  sun_vk_transition_proof_texture(context, command_buffer, &textures[0],
                                  texture0_width, texture0_height);
  sun_vk_transition_proof_texture(context, command_buffer, &textures[1],
                                  texture1_width, texture1_height);
  VkClearValue clear_value;
  memset(&clear_value, 0, sizeof(clear_value));
  clear_value.color.float32[0] = red;
  clear_value.color.float32[1] = green;
  clear_value.color.float32[2] = blue;
  clear_value.color.float32[3] = alpha;
  VkRenderPassBeginInfo pass_begin;
  memset(&pass_begin, 0, sizeof(pass_begin));
  pass_begin.sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO;
  pass_begin.renderPass = target.render_pass;
  pass_begin.framebuffer = target.framebuffer;
  pass_begin.renderArea.extent.width = (uint32_t) width;
  pass_begin.renderArea.extent.height = (uint32_t) height;
  pass_begin.clearValueCount = 1;
  pass_begin.pClearValues = &clear_value;
  context->api.cmd_begin_render_pass(command_buffer, &pass_begin,
                                      VK_COMMAND_BUFFER_LEVEL_PRIMARY);
  VkViewport viewport;
  memset(&viewport, 0, sizeof(viewport));
  viewport.width = (float) width;
  viewport.height = (float) height;
  viewport.minDepth = 0.0f;
  viewport.maxDepth = 1.0f;
  context->api.cmd_set_viewport(command_buffer, 0, 1, &viewport);
  VkDeviceSize vertex_offset = 0;
  context->api.cmd_bind_vertex_buffers(command_buffer, 0, 1, &vertex_buffer,
                                       &vertex_offset);
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t x = sun_vk_read_i32(item, 8);
    int32_t y = sun_vk_read_i32(item, 12);
    int32_t item_width = sun_vk_read_i32(item, 16);
    int32_t item_height = sun_vk_read_i32(item, 20);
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
    int32_t pipeline_mode = sun_vk_read_i32(item, 24);
    VkPipeline item_pipeline = target.pipeline;
    VkDescriptorSet descriptor_set = textures[0].set;
    if (pipeline_mode == 2) {
      int32_t texture_key = sun_vk_read_i32(item, 28);
      item_pipeline = target.image_pipeline;
      descriptor_set = textures[texture_key].set;
    }
    context->api.cmd_bind_pipeline(command_buffer,
                                   VK_PIPELINE_BIND_POINT_GRAPHICS,
                                   item_pipeline);
    context->api.cmd_bind_descriptor_sets(
      command_buffer, VK_PIPELINE_BIND_POINT_GRAPHICS, context->pipeline_layout,
      0, 1, &descriptor_set, 0, NULL);
    VkRect2D scissor;
    memset(&scissor, 0, sizeof(scissor));
    scissor.offset.x = x;
    scissor.offset.y = y;
    scissor.extent.width = (uint32_t) item_width;
    scissor.extent.height = (uint32_t) item_height;
    context->api.cmd_set_scissor(command_buffer, 0, 1, &scissor);
    float push_constants[20];
    memset(push_constants, 0, sizeof(push_constants));
    push_constants[0] = 1.0f;
    push_constants[1] = -1.0f;
    push_constants[2] = 0.0f;
    push_constants[3] = 0.0f;
    const uint8_t *shape = shapes + index * SUN_VK_SHAPE_BYTES;
    for (int i = 0; i < 16; i++) {
      push_constants[4 + i] = sun_vk_read_f32(shape, (size_t) i * 4);
    }
    context->api.cmd_push_constants(command_buffer, context->pipeline_layout,
                                    VK_SHADER_STAGE_ALL_GRAPHICS, 0,
                                    SUN_VK_PUSH_BYTES, push_constants);
    context->api.cmd_draw(command_buffer, (uint32_t) sun_vk_read_i32(item, 4),
                          1, (uint32_t) sun_vk_read_i32(item, 0), 0);
  }
  context->api.cmd_end_render_pass(command_buffer);
  VkImageMemoryBarrier barrier;
  memset(&barrier, 0, sizeof(barrier));
  barrier.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  barrier.srcAccessMask = VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT;
  barrier.dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
  barrier.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  barrier.newLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  barrier.srcQueueFamilyIndex = ~0u;
  barrier.dstQueueFamilyIndex = ~0u;
  barrier.image = target.image;
  barrier.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  barrier.subresourceRange.baseMipLevel = 0;
  barrier.subresourceRange.levelCount = 1;
  barrier.subresourceRange.baseArrayLayer = 0;
  barrier.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(
    command_buffer, VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
    VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, NULL, 0, NULL, 1, &barrier);
  VkBufferImageCopy copy;
  memset(&copy, 0, sizeof(copy));
  copy.imageSubresource.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  copy.imageSubresource.mipLevel = 0;
  copy.imageSubresource.baseArrayLayer = 0;
  copy.imageSubresource.layerCount = 1;
  copy.imageExtent.width = (uint32_t) width;
  copy.imageExtent.height = (uint32_t) height;
  copy.imageExtent.depth = 1;
  context->api.cmd_copy_image_to_buffer(
    command_buffer, target.image, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
    readback_buffer, 1, &copy);
  VkSubmitInfo submit;
  memset(&submit, 0, sizeof(submit));
  submit.sType = VK_STRUCTURE_TYPE_SUBMIT_INFO;
  submit.commandBufferCount = 1;
  submit.pCommandBuffers = &command_buffer;
  if (context->api.end_command_buffer(command_buffer) != VK_SUCCESS ||
      context->api.reset_fences(context->device, 1, &context->fence) !=
        VK_SUCCESS ||
      context->api.queue_submit(context->queue, 1, &submit, context->fence) !=
        VK_SUCCESS ||
      context->api.wait_for_fences(context->device, 1, &context->fence, 1,
                                   ~(uint64_t) 0) != VK_SUCCESS) {
    sun_vk_cleanup_draw_proof_two(
      context, &target, vertex_buffer, vertex_memory, readback_buffer,
      readback_memory, textures, &command_buffer);
    return 0;
  }
  memcpy(output, readback_mapped, (size_t) required_output);
  sun_vk_cleanup_draw_proof_two(context, &target, vertex_buffer, vertex_memory,
                                readback_buffer, readback_memory, textures,
                                &command_buffer);
  return 1;
}

#if defined(SUN_VK_XLIB_WINDOW)
typedef struct {
  Display *display;
  Window window;
  int32_t width;
  int32_t height;
} SunVkX11Window;
#endif

#if defined(SUN_VK_XCB_WINDOW)
typedef struct {
  xcb_connection_t *connection;
  xcb_window_t window;
  int32_t width;
  int32_t height;
} SunVkXcbWindow;
#endif

#if defined(SUN_VK_WIN32_WINDOW)
typedef struct {
  HWND hwnd;
  int32_t width;
  int32_t height;
} SunVkWin32Window;

static int sun_vk_win32_query_client_extent(HWND hwnd,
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
  RECT rect;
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

static int sun_vk_win32_wait_client_extent(HWND hwnd,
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
    if (sun_vk_win32_query_client_extent(hwnd, &live_width, &live_height)) {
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
    Sleep(10);
  }
  return 0;
}
#endif

typedef struct {
  SunVkContext *context;
  uint64_t display_handle;
  uint64_t window_handle;
  int32_t surface_kind;
  const char *window_backend;
  VkSurfaceKHR surface;
  VkSwapchainKHR swapchain;
  uint32_t image_count;
  VkImage *images;
  VkImageView *views;
  VkFramebuffer *framebuffers;
  VkRenderPass render_pass;
  VkPipeline pipeline;
  VkBuffer readback_buffer;
  VkDeviceMemory readback_memory;
  void *readback_mapped;
  uint64_t readback_size;
  uint32_t swapchain_format;
  uint32_t swapchain_color_space;
  int format_swizzle_bgra;
  int32_t width;
  int32_t height;
  int32_t acquired_valid;
  int32_t rendered_valid;
  uint32_t acquired_index;
  uint64_t acquired_serial;
  uint32_t frames_presented;
  uint32_t resize_count;
  char info[SUN_VK_INFO_BYTES];
  uint32_t info_len;
} SunVkPresentationSession;

static void sun_vk_pres_write_status(moonbit_bytes_t out_status,
                                     int32_t status) {
  if (out_status == NULL) {
    return;
  }
  int32_t value = status;
  memcpy(out_status, &value, sizeof(value));
}

static void sun_vk_pres_write_diag(moonbit_bytes_t out_diag,
                                   int32_t out_diag_bytes,
                                   const char *diag) {
  if (out_diag == NULL || out_diag_bytes <= 0) {
    return;
  }
  if (diag == NULL) {
    diag = "";
  }
  size_t length = strlen(diag);
  if ((int32_t) length >= out_diag_bytes) {
    length = (size_t) out_diag_bytes - 1;
  }
  memcpy(out_diag, diag, length);
  out_diag[length] = '\0';
}

static void sun_vk_pres_write_result(moonbit_bytes_t out_status,
                                     moonbit_bytes_t out_diag,
                                     int32_t out_diag_bytes,
                                     int32_t status,
                                     const char *diag) {
  sun_vk_pres_write_status(out_status, status);
  sun_vk_pres_write_diag(out_diag, out_diag_bytes, diag);
}

static void sun_vk_pres_set_diag(int32_t *status,
                                 char *diag,
                                 size_t diag_size,
                                 int32_t code,
                                 const char *message,
                                 int32_t vk_result) {
  if (status != NULL) {
    *status = code;
  }
  if (diag != NULL && diag_size > 0) {
    if (message == NULL) {
      message = "";
    }
    size_t message_length = strlen(message);
    if (vk_result != 0) {
      char suffix[40];
      int suffix_length =
        snprintf(suffix, sizeof(suffix), " (VkResult %d)", vk_result);
      size_t message_cap =
        suffix_length >= 0 && diag_size > (size_t) suffix_length + 1
          ? diag_size - (size_t) suffix_length - 1
          : 0;
      if (message_length > message_cap) {
        message_length = message_cap;
      }
      if (suffix_length > 0 &&
          message_length + (size_t) suffix_length + 1 <= diag_size) {
        memcpy(diag, message, message_length);
        memcpy(diag + message_length, suffix, (size_t) suffix_length + 1);
      } else {
        if (message_length >= diag_size) {
          message_length = diag_size - 1;
        }
        memcpy(diag, message, message_length);
        diag[message_length] = '\0';
      }
    } else {
      if (message_length >= diag_size) {
        message_length = diag_size - 1;
      }
      memcpy(diag, message, message_length);
      diag[message_length] = '\0';
    }
  }
}

static SunVkPresentationSession *sun_vk_pres_from_handle(uint64_t handle) {
  return (SunVkPresentationSession *) (uintptr_t) handle;
}

static void sun_vk_pres_info_field(const char *text,
                                   int index,
                                   char *out,
                                   size_t out_size) {
  if (out == NULL || out_size == 0) {
    return;
  }
  out[0] = '\0';
  if (text == NULL) {
    return;
  }
  const char *cursor = text;
  for (int i = 0; i < index; i++) {
    const char *newline = strchr(cursor, '\n');
    if (newline == NULL) {
      return;
    }
    cursor = newline + 1;
  }
  const char *newline = strchr(cursor, '\n');
  size_t length = newline == NULL ? strlen(cursor) : (size_t) (newline - cursor);
  if (length >= out_size) {
    length = out_size - 1;
  }
  memcpy(out, cursor, length);
  out[length] = '\0';
}

static const char *sun_vk_pres_format_label(uint32_t format) {
  switch (format) {
    case VK_FORMAT_R8G8B8A8_UNORM:
      return "rgba8-unorm";
    case VK_FORMAT_R8G8B8A8_SRGB:
      return "rgba8-srgb";
    case VK_FORMAT_B8G8R8A8_UNORM:
      return "bgra8-unorm-swizzle-rgba8";
    case VK_FORMAT_B8G8R8A8_SRGB:
      return "bgra8-srgb-swizzle-rgba8";
    default:
      return "unknown";
  }
}

static const char *sun_vk_pres_window_backend(int32_t surface_kind) {
  switch (surface_kind) {
    case SUN_VK_SURFACE_XLIB:
      return "x11-window";
    case SUN_VK_SURFACE_XCB:
      return "x11-xcb-window";
    case SUN_VK_SURFACE_WIN32:
      return "win32-hwnd";
    default:
      return "unavailable";
  }
}

static int sun_vk_pres_resolve_surface_kind(int32_t requested_kind,
                                            int32_t *out_kind,
                                            const char **out_extension) {
  *out_kind = -1;
  *out_extension = NULL;
  int32_t kind = requested_kind;
  if (kind == SUN_VK_SURFACE_DEFAULT) {
#if defined(SUN_VK_WIN32_WINDOW)
    kind = SUN_VK_SURFACE_WIN32;
#elif defined(SUN_VK_XLIB_WINDOW)
    kind = SUN_VK_SURFACE_XLIB;
#elif defined(SUN_VK_XCB_WINDOW)
    kind = SUN_VK_SURFACE_XCB;
#else
    kind = -1;
#endif
  }
  switch (kind) {
#if defined(SUN_VK_XLIB_WINDOW)
    case SUN_VK_SURFACE_XLIB:
      *out_extension = VK_KHR_XLIB_SURFACE_EXTENSION_NAME;
      break;
#endif
#if defined(SUN_VK_XCB_WINDOW)
    case SUN_VK_SURFACE_XCB:
      *out_extension = VK_KHR_XCB_SURFACE_EXTENSION_NAME;
      break;
#endif
#if defined(SUN_VK_WIN32_WINDOW)
    case SUN_VK_SURFACE_WIN32:
      *out_extension = VK_KHR_WIN32_SURFACE_EXTENSION_NAME;
      break;
#endif
    default:
      return 0;
  }
  *out_kind = kind;
  return 1;
}

static const char *sun_vk_pres_adapter_kind(const char *device_type) {
  if (strcmp(device_type, "cpu") == 0) {
    return "cpu-software-rasterizer";
  }
  if (strcmp(device_type, "virtual") == 0) {
    return "virtual-gpu";
  }
  if (strcmp(device_type, "integrated") == 0) {
    return "integrated-gpu";
  }
  if (strcmp(device_type, "discrete") == 0) {
    return "discrete-gpu";
  }
  return "other";
}

static const char *sun_vk_pres_driver_name(const char *adapter) {
  if (adapter != NULL && strstr(adapter, "llvmpipe") != NULL) {
    return "llvmpipe";
  }
  if (adapter != NULL && strstr(adapter, "lavapipe") != NULL) {
    return "lavapipe";
  }
  return adapter == NULL ? "" : adapter;
}

static void sun_vk_pres_refresh_info(SunVkPresentationSession *session) {
  char adapter[256];
  char driver_version[64];
  char api_version[64];
  char device_type[64];
  sun_vk_pres_info_field(session->context->info, 0, adapter,
                         sizeof(adapter));
  sun_vk_pres_info_field(session->context->info, 1, driver_version,
                         sizeof(driver_version));
  sun_vk_pres_info_field(session->context->info, 2, api_version,
                         sizeof(api_version));
  sun_vk_pres_info_field(session->context->info, 3, device_type,
                         sizeof(device_type));
  const char *adapter_kind = sun_vk_pres_adapter_kind(device_type);
  const char *driver_name = sun_vk_pres_driver_name(adapter);
  const char *format_label = sun_vk_pres_format_label(
    session->swapchain_format);
  const char *window_backend = session->window_backend == NULL
                                 ? sun_vk_pres_window_backend(session->surface_kind)
                                 : session->window_backend;
  snprintf(session->info, sizeof(session->info),
           "%s\n%s\n%s\n%s\n%s\n%s\n%s\n%d\n%d\n%d\n%d\n", adapter,
           driver_version, api_version, adapter_kind, format_label,
           window_backend, driver_name, session->width, session->height,
           (int) session->frames_presented, (int) session->resize_count);
  session->info_len = (uint32_t) strlen(session->info);
}

static void sun_vk_pres_destroy_resources(SunVkPresentationSession *session) {
  if (session == NULL) {
    return;
  }
  SunVkContext *context = session->context;
  if (context != NULL && context->device != 0) {
    if (context->queue != 0 && context->api.queue_wait_idle != NULL) {
      (void) context->api.queue_wait_idle(context->queue);
    }
    if (session->pipeline != 0 && context->api.destroy_pipeline != NULL) {
      context->api.destroy_pipeline(context->device, session->pipeline, NULL);
    }
    if (session->framebuffers != NULL && context->api.destroy_framebuffer != NULL) {
      for (uint32_t i = 0; i < session->image_count; i++) {
        if (session->framebuffers[i] != 0) {
          context->api.destroy_framebuffer(context->device,
                                           session->framebuffers[i], NULL);
        }
      }
    }
    if (session->render_pass != 0 &&
        context->api.destroy_render_pass != NULL) {
      context->api.destroy_render_pass(context->device, session->render_pass,
                                       NULL);
    }
    if (session->views != NULL && context->api.destroy_image_view != NULL) {
      for (uint32_t i = 0; i < session->image_count; i++) {
        if (session->views[i] != 0) {
          context->api.destroy_image_view(context->device, session->views[i],
                                          NULL);
        }
      }
    }
    if (session->swapchain != 0 && context->api.destroy_swapchain != NULL) {
      context->api.destroy_swapchain(context->device, session->swapchain, NULL);
    }
    if (session->readback_memory != 0) {
      sun_vk_unmap_and_destroy_buffer(context, session->readback_buffer,
                                      session->readback_memory);
    }
  }
  free(session->images);
  free(session->views);
  free(session->framebuffers);
  session->images = NULL;
  session->views = NULL;
  session->framebuffers = NULL;
  session->image_count = 0;
  session->swapchain = 0;
  session->render_pass = 0;
  session->pipeline = 0;
  session->readback_buffer = 0;
  session->readback_memory = 0;
  session->readback_mapped = NULL;
  session->readback_size = 0;
  session->swapchain_format = 0;
  session->swapchain_color_space = 0;
  session->format_swizzle_bgra = 0;
  session->acquired_valid = 0;
  session->rendered_valid = 0;
  session->acquired_index = 0;
  session->width = 0;
  session->height = 0;
}

static void sun_vk_pres_dispose_session(SunVkPresentationSession *session) {
  if (session == NULL) {
    return;
  }
  sun_vk_pres_destroy_resources(session);
  SunVkContext *context = session->context;
  if (context != NULL) {
    if (context->queue != 0 && context->api.queue_wait_idle != NULL) {
      (void) context->api.queue_wait_idle(context->queue);
    }
    if (session->surface != 0 && context->instance != 0 &&
        context->api.destroy_surface != NULL) {
      context->api.destroy_surface(context->instance, session->surface, NULL);
      session->surface = 0;
    }
    sun_vk_destroy_context(context);
    session->context = NULL;
  }
  free(session);
}

static int sun_vk_pres_create_swapchain_resources(
  SunVkPresentationSession *session,
  int32_t width,
  int32_t height,
  int32_t *out_status,
  char *diag,
  size_t diag_size) {
  SunVkContext *context = session->context;
  VkSurfaceFormatKHR *formats = NULL;
  uint32_t *present_modes = NULL;
  int ok = 0;
  if (context == NULL || context->device == 0 || session->surface == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SURFACE_UNAVAILABLE,
                         "Vulkan presentation context or surface is unavailable",
                         0);
    return 0;
  }
  if (width <= 0 || height <= 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation extent must be positive", 0);
    return 0;
  }
  VkSurfaceCapabilitiesKHR caps;
  memset(&caps, 0, sizeof(caps));
  VkResult caps_result = context->api.get_physical_device_surface_capabilities(
    context->physical_device, session->surface, &caps);
  if (caps_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(
      out_status, diag, diag_size,
      caps_result == VK_ERROR_SURFACE_LOST_KHR
        ? SUN_VK_PRES_SURFACE_UNAVAILABLE
        : SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
      "Vulkan surface capabilities query failed", caps_result);
    goto cleanup;
  }
  uint32_t extent_width = width;
  uint32_t extent_height = height;
  if (caps.currentExtent.width != 0xffffffffu &&
      caps.currentExtent.height != 0xffffffffu) {
    extent_width = caps.currentExtent.width;
    extent_height = caps.currentExtent.height;
  } else {
    if (extent_width < caps.minImageExtent.width) {
      extent_width = caps.minImageExtent.width;
    }
    if (extent_height < caps.minImageExtent.height) {
      extent_height = caps.minImageExtent.height;
    }
    if (caps.maxImageExtent.width != 0 &&
        extent_width > caps.maxImageExtent.width) {
      extent_width = caps.maxImageExtent.width;
    }
    if (caps.maxImageExtent.height != 0 &&
        extent_height > caps.maxImageExtent.height) {
      extent_height = caps.maxImageExtent.height;
    }
  }
  if (extent_width == 0 || extent_height == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan surface reports a zero swapchain extent", 0);
    goto cleanup;
  }
  if ((uint32_t) width != extent_width || (uint32_t) height != extent_height) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_RESIZE_NEEDED,
                         "Vulkan surface extent differs from the requested window size",
                         0);
    goto cleanup;
  }
  VkFlags required_usage =
    VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT;
  if ((caps.supportedUsageFlags & required_usage) != required_usage) {
    sun_vk_pres_set_diag(
      out_status, diag, diag_size,
      SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
      "Vulkan surface does not support color-attachment plus transfer-src swapchain usage",
      0);
    goto cleanup;
  }
  if ((caps.supportedTransforms & VK_SURFACE_TRANSFORM_IDENTITY_BIT_KHR) == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan surface does not support the identity transform",
                         0);
    goto cleanup;
  }
  uint32_t format_count = 0;
  VkResult formats_result = context->api.get_physical_device_surface_formats(
    context->physical_device, session->surface, &format_count, NULL);
  if (formats_result != VK_SUCCESS || format_count == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan surface exposes no swapchain formats",
                         formats_result);
    goto cleanup;
  }
  formats = (VkSurfaceFormatKHR *) calloc(format_count, sizeof(*formats));
  if (formats == NULL) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan surface-format allocation failed", 0);
    goto cleanup;
  }
  formats_result = context->api.get_physical_device_surface_formats(
    context->physical_device, session->surface, &format_count, formats);
  if (formats_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan surface formats enumeration failed",
                         formats_result);
    goto cleanup;
  }
  uint32_t chosen_format = 0;
  uint32_t chosen_color_space = 0;
  int found_format = 0;
  if (format_count == 1 && formats[0].format == VK_FORMAT_UNDEFINED) {
    chosen_format = VK_FORMAT_R8G8B8A8_UNORM;
    chosen_color_space = formats[0].colorSpace;
    found_format = 1;
  } else {
    const uint32_t candidates[4] = {
      VK_FORMAT_R8G8B8A8_UNORM, VK_FORMAT_B8G8R8A8_UNORM,
      VK_FORMAT_R8G8B8A8_SRGB, VK_FORMAT_B8G8R8A8_SRGB,
    };
    for (int candidate = 0; candidate < 4 && !found_format; candidate++) {
      for (uint32_t i = 0; i < format_count; i++) {
        if (formats[i].format == candidates[candidate] &&
            formats[i].colorSpace == VK_COLOR_SPACE_SRGB_NONLINEAR_KHR) {
          chosen_format = candidates[candidate];
          chosen_color_space = formats[i].colorSpace;
          found_format = 1;
          break;
        }
      }
    }
  }
  if (!found_format) {
    sun_vk_pres_set_diag(
      out_status, diag, diag_size,
      SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
      "Vulkan surface exposes no RGBA8/BGRA8 UNORM or SRGB swapchain format",
      0);
    goto cleanup;
  }
  uint32_t present_mode_count = 0;
  VkResult modes_result =
    context->api.get_physical_device_surface_present_modes(
      context->physical_device, session->surface, &present_mode_count, NULL);
  if (modes_result != VK_SUCCESS || present_mode_count == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan surface exposes no present modes", modes_result);
    goto cleanup;
  }
  present_modes = (uint32_t *) calloc(present_mode_count, sizeof(*present_modes));
  if (present_modes == NULL) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan present-mode allocation failed", 0);
    goto cleanup;
  }
  modes_result = context->api.get_physical_device_surface_present_modes(
    context->physical_device, session->surface, &present_mode_count,
    present_modes);
  if (modes_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan present modes enumeration failed", modes_result);
    goto cleanup;
  }
  int has_fifo = 0;
  for (uint32_t i = 0; i < present_mode_count; i++) {
    if (present_modes[i] == VK_PRESENT_MODE_FIFO_KHR) {
      has_fifo = 1;
      break;
    }
  }
  if (!has_fifo) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan surface does not expose FIFO present mode", 0);
    goto cleanup;
  }
  uint32_t composite_alpha = 0;
  if ((caps.supportedCompositeAlpha & VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR) != 0) {
    composite_alpha = VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR;
  } else if ((caps.supportedCompositeAlpha &
              VK_COMPOSITE_ALPHA_PRE_MULTIPLIED_BIT_KHR) != 0) {
    composite_alpha = VK_COMPOSITE_ALPHA_PRE_MULTIPLIED_BIT_KHR;
  } else if ((caps.supportedCompositeAlpha &
              VK_COMPOSITE_ALPHA_INHERIT_BIT_KHR) != 0) {
    composite_alpha = VK_COMPOSITE_ALPHA_INHERIT_BIT_KHR;
  } else {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan surface exposes no supported composite alpha",
                         0);
    goto cleanup;
  }
  uint32_t min_image_count = caps.minImageCount == 0 ? 1 : caps.minImageCount;
  uint32_t desired_images = min_image_count + 1;
  if (caps.maxImageCount != 0 && desired_images > caps.maxImageCount) {
    desired_images = caps.maxImageCount;
  }
  if (desired_images < min_image_count) {
    desired_images = min_image_count;
  }
  if (desired_images > SUN_VK_SWAP_IMAGE_LIMIT) {
    desired_images = SUN_VK_SWAP_IMAGE_LIMIT;
  }
  if (min_image_count > SUN_VK_SWAP_IMAGE_LIMIT ||
      desired_images < min_image_count) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan surface requires too many swapchain images", 0);
    goto cleanup;
  }
  VkSwapchainCreateInfoKHR create_info;
  memset(&create_info, 0, sizeof(create_info));
  create_info.sType = VK_STRUCTURE_TYPE_SWAPCHAIN_CREATE_INFO_KHR;
  create_info.surface = session->surface;
  create_info.minImageCount = desired_images;
  create_info.imageFormat = chosen_format;
  create_info.imageColorSpace = chosen_color_space;
  create_info.imageExtent.width = extent_width;
  create_info.imageExtent.height = extent_height;
  create_info.imageArrayLayers = 1;
  create_info.imageUsage = required_usage;
  create_info.imageSharingMode = VK_SHARING_MODE_EXCLUSIVE;
  create_info.preTransform = VK_SURFACE_TRANSFORM_IDENTITY_BIT_KHR;
  create_info.compositeAlpha = composite_alpha;
  create_info.presentMode = VK_PRESENT_MODE_FIFO_KHR;
  create_info.clipped = 1;
  VkResult swap_result = context->api.create_swapchain(
    context->device, &create_info, NULL, &session->swapchain);
  if (swap_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(
      out_status, diag, diag_size,
      swap_result == VK_ERROR_SURFACE_LOST_KHR
        ? SUN_VK_PRES_SURFACE_UNAVAILABLE
        : swap_result == VK_ERROR_OUT_OF_DATE_KHR
          ? SUN_VK_PRES_RESIZE_NEEDED
          : SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
      "Vulkan swapchain creation failed", swap_result);
    goto cleanup;
  }
  uint32_t image_count = 0;
  VkResult images_result = context->api.get_swapchain_images(
    context->device, session->swapchain, &image_count, NULL);
  if (images_result != VK_SUCCESS || image_count == 0 ||
      image_count > SUN_VK_SWAP_IMAGE_LIMIT) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan swapchain image enumeration failed",
                         images_result);
    goto cleanup;
  }
  session->images = (VkImage *) calloc(image_count, sizeof(*session->images));
  session->views =
    (VkImageView *) calloc(image_count, sizeof(*session->views));
  session->framebuffers =
    (VkFramebuffer *) calloc(image_count, sizeof(*session->framebuffers));
  if (session->images == NULL || session->views == NULL ||
      session->framebuffers == NULL) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan swapchain-resource allocation failed", 0);
    goto cleanup;
  }
  session->image_count = image_count;
  images_result = context->api.get_swapchain_images(
    context->device, session->swapchain, &image_count, session->images);
  if (images_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan swapchain image retrieval failed",
                         images_result);
    goto cleanup;
  }
  VkAttachmentDescription attachment;
  memset(&attachment, 0, sizeof(attachment));
  attachment.format = chosen_format;
  attachment.samples = 1;
  attachment.loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR;
  attachment.storeOp = VK_ATTACHMENT_STORE_OP_STORE;
  attachment.stencilLoadOp = VK_ATTACHMENT_LOAD_OP_DONT_CARE;
  attachment.stencilStoreOp = VK_ATTACHMENT_STORE_OP_DONT_CARE;
  attachment.initialLayout = VK_IMAGE_LAYOUT_UNDEFINED;
  attachment.finalLayout = VK_IMAGE_LAYOUT_PRESENT_SRC_KHR;
  VkAttachmentReference color_reference;
  memset(&color_reference, 0, sizeof(color_reference));
  color_reference.attachment = 0;
  color_reference.layout = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL;
  VkSubpassDescription subpass;
  memset(&subpass, 0, sizeof(subpass));
  subpass.pipelineBindPoint = VK_PIPELINE_BIND_POINT_GRAPHICS;
  subpass.colorAttachmentCount = 1;
  subpass.pColorAttachments = &color_reference;
  VkRenderPassCreateInfo pass_info;
  memset(&pass_info, 0, sizeof(pass_info));
  pass_info.sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO;
  pass_info.attachmentCount = 1;
  pass_info.pAttachments = &attachment;
  pass_info.subpassCount = 1;
  pass_info.pSubpasses = &subpass;
  if (context->api.create_render_pass(context->device, &pass_info, NULL,
                                      &session->render_pass) != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan swapchain render-pass creation failed", 0);
    goto cleanup;
  }
  for (uint32_t i = 0; i < image_count; i++) {
    VkImageViewCreateInfo view_info;
    memset(&view_info, 0, sizeof(view_info));
    view_info.sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO;
    view_info.image = session->images[i];
    view_info.viewType = VK_IMAGE_VIEW_TYPE_2D;
    view_info.format = chosen_format;
    view_info.components.r = VK_COMPONENT_SWIZZLE_IDENTITY;
    view_info.components.g = VK_COMPONENT_SWIZZLE_IDENTITY;
    view_info.components.b = VK_COMPONENT_SWIZZLE_IDENTITY;
    view_info.components.a = VK_COMPONENT_SWIZZLE_IDENTITY;
    view_info.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
    view_info.subresourceRange.baseMipLevel = 0;
    view_info.subresourceRange.levelCount = 1;
    view_info.subresourceRange.baseArrayLayer = 0;
    view_info.subresourceRange.layerCount = 1;
    if (context->api.create_image_view(context->device, &view_info, NULL,
                                       &session->views[i]) != VK_SUCCESS) {
      sun_vk_pres_set_diag(out_status, diag, diag_size,
                           SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                           "Vulkan swapchain image-view creation failed", 0);
      goto cleanup;
    }
    VkFramebufferCreateInfo framebuffer_info;
    memset(&framebuffer_info, 0, sizeof(framebuffer_info));
    framebuffer_info.sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO;
    framebuffer_info.renderPass = session->render_pass;
    framebuffer_info.attachmentCount = 1;
    framebuffer_info.pAttachments = &session->views[i];
    framebuffer_info.width = extent_width;
    framebuffer_info.height = extent_height;
    framebuffer_info.layers = 1;
    if (context->api.create_framebuffer(context->device, &framebuffer_info,
                                        NULL, &session->framebuffers[i]) !=
        VK_SUCCESS) {
      sun_vk_pres_set_diag(out_status, diag, diag_size,
                           SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                           "Vulkan swapchain framebuffer creation failed", 0);
      goto cleanup;
    }
  }
  if (!sun_vk_create_pipeline(context, session->render_pass, (int32_t) extent_width,
                              (int32_t) extent_height, context->visual_shader,
                              &session->pipeline)) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan swapchain visual-pipeline creation failed", 0);
    goto cleanup;
  }
  uint64_t readback_size = (uint64_t) extent_width * extent_height * 4u;
  if (!sun_vk_create_buffer(
        context, readback_size, VK_BUFFER_USAGE_TRANSFER_DST_BIT,
        VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
        &session->readback_buffer, &session->readback_memory,
        &session->readback_mapped)) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_READBACK_FAILED,
                         "Vulkan swapchain readback-buffer creation failed", 0);
    goto cleanup;
  }
  session->readback_size = readback_size;
  session->swapchain_format = chosen_format;
  session->swapchain_color_space = chosen_color_space;
  session->format_swizzle_bgra = chosen_format == VK_FORMAT_B8G8R8A8_UNORM ||
                                 chosen_format == VK_FORMAT_B8G8R8A8_SRGB;
  session->width = (int32_t) extent_width;
  session->height = (int32_t) extent_height;
  session->acquired_valid = 0;
  session->rendered_valid = 0;
  ok = 1;

cleanup:
  free(formats);
  free(present_modes);
  if (!ok) {
    sun_vk_pres_destroy_resources(session);
  }
  return ok;
}

static int sun_vk_pres_create_session(uint64_t display_handle,
                                      uint64_t window_handle,
                                      int32_t width,
                                      int32_t height,
                                      int32_t requested_surface_kind,
                                      SunVkPresentationSession **out_session,
                                      int32_t *out_status,
                                      char *diag,
                                      size_t diag_size) {
  *out_session = NULL;
  if (width <= 0 || height <= 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation target size must be positive", 0);
    return 0;
  }
  int32_t surface_kind = -1;
  const char *surface_extension = NULL;
  if (!sun_vk_pres_resolve_surface_kind(requested_surface_kind, &surface_kind,
                                        &surface_extension)) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SURFACE_UNAVAILABLE,
                         "Vulkan native-window surface extension is unavailable on this host",
                         0);
    return 0;
  }
  SunVkPresentationSession *session =
    (SunVkPresentationSession *) calloc(1, sizeof(SunVkPresentationSession));
  if (session == NULL) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan presentation session allocation failed", 0);
    return 0;
  }
  session->display_handle = display_handle;
  session->window_handle = window_handle;
  session->surface_kind = surface_kind;
  session->window_backend = sun_vk_pres_window_backend(surface_kind);
  const char *const instance_extensions[2] = {
    VK_KHR_SURFACE_EXTENSION_NAME,
    surface_extension,
  };
  const char *const device_extensions[1] = {
    VK_KHR_SWAPCHAIN_EXTENSION_NAME,
  };
  SunVkContext *context = NULL;
  int context_status = SUN_VK_INIT_FAILED;
  if (!sun_vk_create_context_ex(&context, &context_status, instance_extensions,
                                2u, device_extensions, 1, 0)) {
    const char *detail = context == NULL ? "" : context->info;
    int32_t presentation_status = SUN_VK_PRES_INIT_FAILED;
    if (context_status == SUN_VK_LOADER_MISSING) {
      presentation_status = SUN_VK_PRES_LOADER_MISSING;
    } else if (context_status == SUN_VK_NO_PHYSICAL_DEVICE) {
      presentation_status = SUN_VK_PRES_ICD_MISSING;
    } else if (context_status == SUN_VK_UNSUPPORTED) {
      if (strstr(detail, "surface") != NULL) {
        presentation_status = SUN_VK_PRES_SURFACE_UNAVAILABLE;
      } else if (strstr(detail, "swapchain") != NULL) {
        presentation_status = SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED;
      } else {
        presentation_status = SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED;
      }
    }
    sun_vk_pres_set_diag(out_status, diag, diag_size, presentation_status,
                         detail[0] == '\0' ? "Vulkan presentation context failed" : detail,
                         0);
    if (context != NULL) {
      sun_vk_destroy_context(context);
    }
    free(session);
    return 0;
  }
  session->context = context;
  if (!sun_vk_load_surface_instance_procs(context)) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SURFACE_UNAVAILABLE,
                         "Vulkan surface entry points are unavailable", 0);
    sun_vk_pres_dispose_session(session);
    return 0;
  }
  VkResult surface_result = VK_ERROR_INITIALIZATION_FAILED;
  VkSurfaceKHR surface = 0;
  if (surface_kind == SUN_VK_SURFACE_XCB) {
#if defined(SUN_VK_XCB_WINDOW)
    if (display_handle == 0 || window_handle == 0) {
      sun_vk_pres_set_diag(
        out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
        "Vulkan XCB surface requires a real connection and window handle", 0);
      sun_vk_pres_dispose_session(session);
      return 0;
    }
    if (context->api.create_xcb_surface == NULL) {
      sun_vk_pres_set_diag(
        out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
        "Vulkan loader did not expose vkCreateXcbSurfaceKHR", 0);
      sun_vk_pres_dispose_session(session);
      return 0;
    }
    VkXcbSurfaceCreateInfoKHR xcb_info;
    memset(&xcb_info, 0, sizeof(xcb_info));
    xcb_info.sType = VK_STRUCTURE_TYPE_XCB_SURFACE_CREATE_INFO_KHR;
    xcb_info.connection = (void *) (uintptr_t) display_handle;
    xcb_info.window = (uint32_t) window_handle;
    surface_result = context->api.create_xcb_surface(
      context->instance, &xcb_info, NULL, &surface);
#else
    sun_vk_pres_set_diag(
      out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
      "Vulkan XCB native-window surface is unavailable on this host", 0);
    sun_vk_pres_dispose_session(session);
    return 0;
#endif
  } else if (surface_kind == SUN_VK_SURFACE_XLIB) {
#if defined(SUN_VK_XLIB_WINDOW)
    if (display_handle == 0 || window_handle == 0) {
      sun_vk_pres_set_diag(
        out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
        "Vulkan Xlib surface requires a real display and window handle", 0);
      sun_vk_pres_dispose_session(session);
      return 0;
    }
    if (context->api.create_xlib_surface == NULL) {
      sun_vk_pres_set_diag(
        out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
        "Vulkan loader did not expose vkCreateXlibSurfaceKHR", 0);
      sun_vk_pres_dispose_session(session);
      return 0;
    }
    VkXlibSurfaceCreateInfoKHR xlib_info;
    memset(&xlib_info, 0, sizeof(xlib_info));
    xlib_info.sType = VK_STRUCTURE_TYPE_XLIB_SURFACE_CREATE_INFO_KHR;
    xlib_info.dpy = (void *) (uintptr_t) display_handle;
    xlib_info.window = window_handle;
    surface_result = context->api.create_xlib_surface(
      context->instance, &xlib_info, NULL, &surface);
#else
    sun_vk_pres_set_diag(
      out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
      "Vulkan Xlib native-window surface is unavailable on this host", 0);
    sun_vk_pres_dispose_session(session);
    return 0;
#endif
  } else if (surface_kind == SUN_VK_SURFACE_WIN32) {
#if defined(SUN_VK_WIN32_WINDOW)
    if (window_handle == 0) {
      sun_vk_pres_set_diag(
        out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
        "Vulkan Win32 surface requires a real HWND handle", 0);
      sun_vk_pres_dispose_session(session);
      return 0;
    }
    if (context->api.create_win32_surface == NULL) {
      sun_vk_pres_set_diag(
        out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
        "Vulkan loader did not expose vkCreateWin32SurfaceKHR", 0);
      sun_vk_pres_dispose_session(session);
      return 0;
    }
    VkWin32SurfaceCreateInfoKHR win32_info;
    memset(&win32_info, 0, sizeof(win32_info));
    win32_info.sType = VK_STRUCTURE_TYPE_WIN32_SURFACE_CREATE_INFO_KHR;
    win32_info.hinstance = display_handle != 0
                             ? display_handle
                             : (uint64_t) (uintptr_t) GetModuleHandleW(NULL);
    win32_info.hwnd = window_handle;
    surface_result = context->api.create_win32_surface(
      context->instance, &win32_info, NULL, &surface);
#else
    sun_vk_pres_set_diag(
      out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
      "Vulkan Win32 native-window surface is unavailable on this host", 0);
    sun_vk_pres_dispose_session(session);
    return 0;
#endif
  } else {
    sun_vk_pres_set_diag(
      out_status, diag, diag_size, SUN_VK_PRES_SURFACE_UNAVAILABLE,
      "Vulkan native-window surface route is invalid", 0);
    sun_vk_pres_dispose_session(session);
    return 0;
  }
  if (surface_result != VK_SUCCESS || surface == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SURFACE_UNAVAILABLE,
                         "Vulkan native-window surface creation failed",
                         surface_result);
    sun_vk_pres_dispose_session(session);
    return 0;
  }
  session->surface = surface;
  if (!sun_vk_load_swapchain_device_procs(context)) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SWAPCHAIN_UNSUPPORTED,
                         "Vulkan swapchain device entry points are unavailable",
                         0);
    sun_vk_pres_dispose_session(session);
    return 0;
  }
  VkBool32 supported = 0;
  VkResult support_result =
    context->api.get_physical_device_surface_support(
      context->physical_device, context->queue_family, session->surface,
      &supported);
  if (support_result != VK_SUCCESS || supported == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SURFACE_UNAVAILABLE,
                         "Vulkan physical device queue family cannot present to the native window surface",
                         support_result);
    sun_vk_pres_dispose_session(session);
    return 0;
  }
  int32_t resource_status = SUN_VK_PRES_INIT_FAILED;
  char resource_diag[256];
  resource_diag[0] = '\0';
  if (!sun_vk_pres_create_swapchain_resources(
        session, width, height, &resource_status, resource_diag,
        sizeof(resource_diag))) {
    sun_vk_pres_set_diag(out_status, diag, diag_size, resource_status,
                         resource_diag, 0);
    sun_vk_pres_dispose_session(session);
    return 0;
  }
  sun_vk_pres_refresh_info(session);
  *out_status = SUN_VK_PRES_OK;
  if (diag != NULL && diag_size > 0) {
    diag[0] = '\0';
  }
  *out_session = session;
  return 1;
}

static int sun_vk_pres_acquire_session(SunVkPresentationSession *session,
                                       int32_t *out_status,
                                       uint32_t *out_width,
                                       uint32_t *out_height,
                                       char *diag,
                                       size_t diag_size) {
  SunVkContext *context = session == NULL ? NULL : session->context;
  if (context == NULL || context->device == 0 || session->swapchain == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation session is not initialized", 0);
    return -1;
  }
  if (session->acquired_valid) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation frame is already acquired", 0);
    return -1;
  }
  VkResult reset_result =
    context->api.reset_fences(context->device, 1, &context->fence);
  if (reset_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan acquire fence reset failed", reset_result);
    return -1;
  }
  uint32_t image_index = 0;
  VkResult acquire_result = context->api.acquire_next_image(
    context->device, session->swapchain, SUN_VK_ACQUIRE_TIMEOUT_NS, 0,
    context->fence, &image_index);
  if (acquire_result == VK_TIMEOUT || acquire_result == VK_NOT_READY) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_ACQUIRE_TIMEOUT,
                         "Vulkan swapchain image acquisition timed out",
                         acquire_result);
    return -1;
  }
  if (acquire_result == VK_ERROR_OUT_OF_DATE_KHR) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_RESIZE_NEEDED,
                         "Vulkan swapchain image acquisition needs a resize",
                         acquire_result);
    return -1;
  }
  if (acquire_result == VK_ERROR_SURFACE_LOST_KHR) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SURFACE_UNAVAILABLE,
                         "Vulkan surface was lost during image acquisition",
                         acquire_result);
    return -1;
  }
  if (acquire_result != VK_SUCCESS && acquire_result != VK_SUBOPTIMAL_KHR) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_PRESENT_FAILED,
                         "Vulkan swapchain image acquisition failed",
                         acquire_result);
    return -1;
  }
  VkResult wait_result = context->api.wait_for_fences(
    context->device, 1, &context->fence, 1, SUN_VK_ACQUIRE_TIMEOUT_NS);
  if (wait_result == VK_TIMEOUT) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_ACQUIRE_TIMEOUT,
                         "Vulkan swapchain acquire fence timed out",
                         wait_result);
    return -1;
  }
  if (wait_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_PRESENT_FAILED,
                         "Vulkan swapchain acquire fence wait failed",
                         wait_result);
    return -1;
  }
  session->acquired_index = image_index;
  session->acquired_valid = 1;
  session->rendered_valid = 0;
  session->acquired_serial = session->acquired_serial + 1UL;
  if (out_width != NULL) {
    *out_width = (uint32_t) session->width;
  }
  if (out_height != NULL) {
    *out_height = (uint32_t) session->height;
  }
  if (out_status != NULL) {
    *out_status = SUN_VK_PRES_OK;
  }
  if (diag != NULL && diag_size > 0) {
    diag[0] = '\0';
  }
  return (int32_t) image_index;
}

static int sun_vk_pres_render_session(SunVkPresentationSession *session,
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
                                      int32_t *out_status,
                                      char *diag,
                                      size_t diag_size) {
  SunVkContext *context = session == NULL ? NULL : session->context;
  VkCommandBuffer command_buffer = 0;
  VkBuffer vertex_buffer = 0;
  VkDeviceMemory vertex_memory = 0;
  void *vertex_mapped = NULL;
  int submitted = 0;
  int ok = 0;
  if (context == NULL || context->device == 0 || session->swapchain == 0 ||
      session->render_pass == 0 || session->pipeline == 0 ||
      session->readback_buffer == 0 || session->image_count == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation session has no swapchain render target",
                         0);
    return 0;
  }
  if (!session->acquired_valid || session->rendered_valid) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation render requires a freshly acquired frame",
                         0);
    return 0;
  }
  if (session->acquired_index >= session->image_count) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan acquired swapchain image index is invalid", 0);
    return 0;
  }
  if (width <= 0 || height <= 0 || width != session->width ||
      height != session->height) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_RESIZE_NEEDED,
                         "Vulkan presentation render extent does not match the swapchain",
                         0);
    return 0;
  }
  uint64_t required_output = (uint64_t) width * (uint64_t) height * 4u;
  if (required_output > session->readback_size || vertex_bytes < 0 ||
      item_bytes < 0 || shape_bytes < 0 ||
      vertex_bytes % SUN_VK_VERTEX_BYTES != 0 ||
      item_bytes % SUN_VK_ITEM_BYTES != 0 ||
      (vertices == NULL && vertex_bytes != 0) ||
      (items == NULL && item_bytes != 0) ||
      (shapes == NULL && shape_bytes != 0)) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation wire geometry is invalid", 0);
    return 0;
  }
  int32_t vertex_count = vertex_bytes / SUN_VK_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_VK_ITEM_BYTES;
  if ((uint64_t) shape_bytes <
      (uint64_t) item_count * (uint64_t) SUN_VK_SHAPE_BYTES) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation shape payload is truncated", 0);
    return 0;
  }
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t pipeline_mode = sun_vk_read_i32(item, 24);
    int32_t owner = sun_vk_read_i32(item, 32);
    int32_t first = sun_vk_read_i32(item, 0);
    int32_t count = sun_vk_read_i32(item, 4);
    if (pipeline_mode != 0 || (owner != -1 && owner != 0) || first < 0 ||
        count <= 0 || first + count > vertex_count) {
      sun_vk_pres_set_diag(out_status, diag, diag_size,
                           SUN_VK_PRES_INVALID_TARGET,
                           "Vulkan presentation accepts only visual wire items",
                           0);
      return 0;
    }
  }
  VkCommandBufferAllocateInfo allocate_info;
  memset(&allocate_info, 0, sizeof(allocate_info));
  allocate_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO;
  allocate_info.commandPool = context->command_pool;
  allocate_info.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
  allocate_info.commandBufferCount = 1;
  if (context->api.allocate_command_buffers(context->device, &allocate_info,
                                            &command_buffer) != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan presentation command-buffer allocation failed",
                         0);
    goto cleanup;
  }
  if (vertex_bytes > 0 &&
      !sun_vk_create_buffer(
        context, (VkDeviceSize) vertex_bytes, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT,
        VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
        &vertex_buffer, &vertex_memory, &vertex_mapped)) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan presentation vertex-buffer creation failed", 0);
    goto cleanup;
  }
  if (vertex_bytes > 0 && vertex_mapped != NULL) {
    memcpy(vertex_mapped, vertices, (size_t) vertex_bytes);
  }
  VkCommandBufferBeginInfo begin_info;
  memset(&begin_info, 0, sizeof(begin_info));
  begin_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO;
  if (context->api.begin_command_buffer(command_buffer, &begin_info) !=
      VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan presentation command-buffer begin failed", 0);
    goto cleanup;
  }
  VkClearValue clear_value;
  memset(&clear_value, 0, sizeof(clear_value));
  clear_value.color.float32[0] = red;
  clear_value.color.float32[1] = green;
  clear_value.color.float32[2] = blue;
  clear_value.color.float32[3] = alpha;
  VkRenderPassBeginInfo pass_begin;
  memset(&pass_begin, 0, sizeof(pass_begin));
  pass_begin.sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO;
  pass_begin.renderPass = session->render_pass;
  pass_begin.framebuffer = session->framebuffers[session->acquired_index];
  pass_begin.renderArea.extent.width = (uint32_t) width;
  pass_begin.renderArea.extent.height = (uint32_t) height;
  pass_begin.clearValueCount = 1;
  pass_begin.pClearValues = &clear_value;
  context->api.cmd_begin_render_pass(command_buffer, &pass_begin,
                                     VK_COMMAND_BUFFER_LEVEL_PRIMARY);
  if (item_count > 0 && vertex_bytes > 0) {
    VkViewport viewport;
    memset(&viewport, 0, sizeof(viewport));
    viewport.width = (float) width;
    viewport.height = (float) height;
    viewport.minDepth = 0.0f;
    viewport.maxDepth = 1.0f;
    context->api.cmd_set_viewport(command_buffer, 0, 1, &viewport);
    VkDeviceSize vertex_offset = 0;
    context->api.cmd_bind_vertex_buffers(command_buffer, 0, 1, &vertex_buffer,
                                         &vertex_offset);
    context->api.cmd_bind_pipeline(command_buffer,
                                   VK_PIPELINE_BIND_POINT_GRAPHICS,
                                   session->pipeline);
    for (int32_t index = 0; index < item_count; index++) {
      const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
      int32_t x = sun_vk_read_i32(item, 8);
      int32_t y = sun_vk_read_i32(item, 12);
      int32_t item_width = sun_vk_read_i32(item, 16);
      int32_t item_height = sun_vk_read_i32(item, 20);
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
      VkRect2D scissor;
      memset(&scissor, 0, sizeof(scissor));
      scissor.offset.x = x;
      scissor.offset.y = y;
      scissor.extent.width = (uint32_t) item_width;
      scissor.extent.height = (uint32_t) item_height;
      context->api.cmd_set_scissor(command_buffer, 0, 1, &scissor);
      float push_constants[20];
      memset(push_constants, 0, sizeof(push_constants));
      push_constants[0] = 1.0f;
      push_constants[1] = -1.0f;
      push_constants[2] = 0.0f;
      push_constants[3] = 0.0f;
      const uint8_t *shape = shapes + index * SUN_VK_SHAPE_BYTES;
      for (int i = 0; i < 16; i++) {
        push_constants[4 + i] = sun_vk_read_f32(shape, (size_t) i * 4);
      }
      context->api.cmd_push_constants(command_buffer,
                                      context->pipeline_layout,
                                      VK_SHADER_STAGE_ALL_GRAPHICS, 0,
                                      SUN_VK_PUSH_BYTES, push_constants);
      context->api.cmd_draw(command_buffer, (uint32_t) sun_vk_read_i32(item, 4),
                            1, (uint32_t) sun_vk_read_i32(item, 0), 0);
    }
  }
  context->api.cmd_end_render_pass(command_buffer);
  VkImage swapchain_image = session->images[session->acquired_index];
  VkImageMemoryBarrier to_transfer;
  memset(&to_transfer, 0, sizeof(to_transfer));
  to_transfer.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  to_transfer.srcAccessMask = VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT;
  to_transfer.dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
  to_transfer.oldLayout = VK_IMAGE_LAYOUT_PRESENT_SRC_KHR;
  to_transfer.newLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  to_transfer.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
  to_transfer.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
  to_transfer.image = swapchain_image;
  to_transfer.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  to_transfer.subresourceRange.baseMipLevel = 0;
  to_transfer.subresourceRange.levelCount = 1;
  to_transfer.subresourceRange.baseArrayLayer = 0;
  to_transfer.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(
    command_buffer, VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
    VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, NULL, 0, NULL, 1, &to_transfer);
  VkBufferImageCopy copy;
  memset(&copy, 0, sizeof(copy));
  copy.imageSubresource.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  copy.imageSubresource.mipLevel = 0;
  copy.imageSubresource.baseArrayLayer = 0;
  copy.imageSubresource.layerCount = 1;
  copy.imageExtent.width = (uint32_t) width;
  copy.imageExtent.height = (uint32_t) height;
  copy.imageExtent.depth = 1;
  context->api.cmd_copy_image_to_buffer(
    command_buffer, swapchain_image, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
    session->readback_buffer, 1, &copy);
  VkImageMemoryBarrier to_present;
  memset(&to_present, 0, sizeof(to_present));
  to_present.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  to_present.srcAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
  to_present.dstAccessMask = 0;
  to_present.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  to_present.newLayout = VK_IMAGE_LAYOUT_PRESENT_SRC_KHR;
  to_present.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
  to_present.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
  to_present.image = swapchain_image;
  to_present.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  to_present.subresourceRange.baseMipLevel = 0;
  to_present.subresourceRange.levelCount = 1;
  to_present.subresourceRange.baseArrayLayer = 0;
  to_present.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(
    command_buffer, VK_PIPELINE_STAGE_TRANSFER_BIT,
    VK_PIPELINE_STAGE_BOTTOM_OF_PIPE_BIT, 0, 0, NULL, 0, NULL, 1, &to_present);
  if (context->api.end_command_buffer(command_buffer) != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan presentation command-buffer end failed", 0);
    goto cleanup;
  }
  VkResult reset_result =
    context->api.reset_fences(context->device, 1, &context->fence);
  if (reset_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INIT_FAILED,
                         "Vulkan presentation render fence reset failed",
                         reset_result);
    goto cleanup;
  }
  VkSubmitInfo submit;
  memset(&submit, 0, sizeof(submit));
  submit.sType = VK_STRUCTURE_TYPE_SUBMIT_INFO;
  submit.commandBufferCount = 1;
  submit.pCommandBuffers = &command_buffer;
  VkResult submit_result = context->api.queue_submit(
    context->queue, 1, &submit, context->fence);
  if (submit_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_PRESENT_FAILED,
                         "Vulkan presentation render queue submission failed",
                         submit_result);
    goto cleanup;
  }
  submitted = 1;
  VkResult wait_result = context->api.wait_for_fences(
    context->device, 1, &context->fence, 1, SUN_VK_ACQUIRE_TIMEOUT_NS);
  if (wait_result == VK_TIMEOUT) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_ACQUIRE_TIMEOUT,
                         "Vulkan presentation render fence timed out",
                         wait_result);
    goto cleanup;
  }
  if (wait_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_PRESENT_FAILED,
                         "Vulkan presentation render fence wait failed",
                         wait_result);
    goto cleanup;
  }
  session->rendered_valid = 1;
  *out_status = SUN_VK_PRES_OK;
  if (diag != NULL && diag_size > 0) {
    diag[0] = '\0';
  }
  ok = 1;

cleanup:
  if (submitted) {
    (void) context->api.queue_wait_idle(context->queue);
  }
  if (command_buffer != 0 &&
      context->api.free_command_buffers != NULL) {
    context->api.free_command_buffers(context->device, context->command_pool, 1,
                                      &command_buffer);
  }
  if (vertex_memory != 0 || vertex_buffer != 0) {
    sun_vk_unmap_and_destroy_buffer(context, vertex_buffer, vertex_memory);
  }
  return ok;
}

static int32_t sun_vk_pres_readback_session(SunVkPresentationSession *session,
                                            uint8_t *output,
                                            int32_t output_bytes,
                                            int32_t *out_status,
                                            char *diag,
                                            size_t diag_size) {
  if (session == NULL || session->context == NULL ||
      session->context->device == 0 || !session->rendered_valid ||
      session->readback_mapped == NULL || session->readback_size == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_READBACK_FAILED,
                         "Vulkan presentation readback requires a rendered frame",
                         0);
    return -1;
  }
  if (output == NULL || session->readback_size > (uint64_t) output_bytes ||
      session->readback_size > 2147483647ULL) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_READBACK_FAILED,
                         "Vulkan presentation readback output buffer is too small",
                         0);
    return -1;
  }
  int32_t required = (int32_t) session->readback_size;
  const uint8_t *source = (const uint8_t *) session->readback_mapped;
  if (session->format_swizzle_bgra) {
    for (int32_t offset = 0; offset + 3 < required; offset += 4) {
      output[offset] = source[offset + 2];
      output[offset + 1] = source[offset + 1];
      output[offset + 2] = source[offset];
      output[offset + 3] = source[offset + 3];
    }
  } else {
    memcpy(output, source, (size_t) required);
  }
  *out_status = SUN_VK_PRES_OK;
  if (diag != NULL && diag_size > 0) {
    diag[0] = '\0';
  }
  return required;
}

static int sun_vk_pres_present_session(SunVkPresentationSession *session,
                                       int32_t *out_status,
                                       char *diag,
                                       size_t diag_size) {
  SunVkContext *context = session == NULL ? NULL : session->context;
  if (context == NULL || context->device == 0 || context->queue == 0 ||
      session->swapchain == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation session has no swapchain", 0);
    return 0;
  }
  if (!session->acquired_valid || !session->rendered_valid ||
      session->acquired_index >= session->image_count) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation present requires a rendered acquired frame",
                         0);
    return 0;
  }
  VkPresentInfoKHR present_info;
  memset(&present_info, 0, sizeof(present_info));
  present_info.sType = VK_STRUCTURE_TYPE_PRESENT_INFO_KHR;
  uint64_t swapchain = session->swapchain;
  uint32_t image_index = session->acquired_index;
  present_info.swapchainCount = 1;
  present_info.pSwapchains = &swapchain;
  present_info.pImageIndices = &image_index;
  VkResult present_result =
    context->api.queue_present(context->queue, &present_info);
  if (present_result == VK_ERROR_OUT_OF_DATE_KHR) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_RESIZE_NEEDED,
                         "Vulkan swapchain present needs a resize", present_result);
    return 0;
  }
  if (present_result == VK_ERROR_SURFACE_LOST_KHR) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SURFACE_UNAVAILABLE,
                         "Vulkan surface was lost during present", present_result);
    return 0;
  }
  if (present_result != VK_SUCCESS && present_result != VK_SUBOPTIMAL_KHR) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_PRESENT_FAILED,
                         "Vulkan queue present failed", present_result);
    return 0;
  }
  VkResult idle_result = context->api.queue_wait_idle(context->queue);
  if (idle_result != VK_SUCCESS) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_PRESENT_FAILED,
                         "Vulkan queue wait after present failed", idle_result);
    return 0;
  }
  session->frames_presented = session->frames_presented + 1;
  session->acquired_valid = 0;
  session->rendered_valid = 0;
  sun_vk_pres_refresh_info(session);
  *out_status = SUN_VK_PRES_OK;
  if (diag != NULL && diag_size > 0) {
    diag[0] = '\0';
  }
  return 1;
}

static int sun_vk_pres_resize_session(SunVkPresentationSession *session,
                                      int32_t width,
                                      int32_t height,
                                      int32_t *out_status,
                                      char *diag,
                                      size_t diag_size) {
  SunVkContext *context = session == NULL ? NULL : session->context;
  if (context == NULL || context->device == 0 || session->surface == 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_SURFACE_UNAVAILABLE,
                         "Vulkan presentation session has no surface for resize",
                         0);
    return 0;
  }
  if (width <= 0 || height <= 0) {
    sun_vk_pres_set_diag(out_status, diag, diag_size,
                         SUN_VK_PRES_INVALID_TARGET,
                         "Vulkan presentation resize extent must be positive", 0);
    return 0;
  }
  (void) context->api.queue_wait_idle(context->queue);
#if defined(SUN_VK_XCB_WINDOW)
  if (session->surface_kind == SUN_VK_SURFACE_XCB &&
      session->display_handle != 0 && session->window_handle != 0) {
    xcb_connection_t *connection =
      (xcb_connection_t *) (uintptr_t) session->display_handle;
    xcb_window_t window = (xcb_window_t) session->window_handle;
    uint32_t values[2] = {(uint32_t) width, (uint32_t) height};
    xcb_configure_window(connection, window,
                         XCB_CONFIG_WINDOW_WIDTH | XCB_CONFIG_WINDOW_HEIGHT,
                         values);
    xcb_get_geometry_cookie_t cookie = xcb_get_geometry(connection, window);
    xcb_get_geometry_reply_t *reply =
      xcb_get_geometry_reply(connection, cookie, NULL);
    if (reply == NULL) {
      sun_vk_pres_set_diag(out_status, diag, diag_size,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan XCB window resize failed", 0);
      return 0;
    }
    free(reply);
  }
#endif
#if defined(SUN_VK_XLIB_WINDOW)
  if (session->surface_kind == SUN_VK_SURFACE_XLIB &&
      session->display_handle != 0 && session->window_handle != 0) {
    Display *display = (Display *) (uintptr_t) session->display_handle;
    Window window = (Window) session->window_handle;
    XResizeWindow(display, window, (unsigned) width, (unsigned) height);
    XSync(display, False);
  }
#endif
#if defined(SUN_VK_WIN32_WINDOW)
  if (session->surface_kind == SUN_VK_SURFACE_WIN32 &&
      session->window_handle != 0) {
    HWND hwnd = (HWND) (uintptr_t) session->window_handle;
    if (!SetWindowPos(
          hwnd, NULL, 0, 0, width, height,
          SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE)) {
      char message[128];
      snprintf(message, sizeof(message),
               "SetWindowPos(Vulkan hidden HWND resize %dx%d) failed err=%u",
               width, height, (unsigned) GetLastError());
      sun_vk_pres_set_diag(out_status, diag, diag_size,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE, message, 0);
      return 0;
    }
    int32_t live_width = 0;
    int32_t live_height = 0;
    if (!sun_vk_win32_wait_client_extent(hwnd, width, height, &live_width,
                                         &live_height)) {
      char message[128];
      snprintf(message, sizeof(message),
               "Vulkan hidden HWND did not adopt resize extent %dx%d live=%dx%d",
               width, height, live_width, live_height);
      sun_vk_pres_set_diag(out_status, diag, diag_size,
                           SUN_VK_PRES_RESIZE_NEEDED, message, 0);
      return 0;
    }
  }
#endif
  sun_vk_pres_destroy_resources(session);
  int32_t resource_status = SUN_VK_PRES_INIT_FAILED;
  char resource_diag[256];
  resource_diag[0] = '\0';
  if (!sun_vk_pres_create_swapchain_resources(
        session, width, height, &resource_status, resource_diag,
        sizeof(resource_diag))) {
    sun_vk_pres_set_diag(out_status, diag, diag_size, resource_status,
                         resource_diag, 0);
    return 0;
  }
  session->resize_count = session->resize_count + 1;
  sun_vk_pres_refresh_info(session);
  *out_status = SUN_VK_PRES_OK;
  if (diag != NULL && diag_size > 0) {
    diag[0] = '\0';
  }
  return 1;
}

SUN_VK_EXPORT
uint64_t moui_vulkan_win32_window_create(int32_t width,
                                         int32_t height,
                                         moonbit_bytes_t out_status,
                                         moonbit_bytes_t out_diag,
                                         int32_t out_diag_bytes) {
  if (width <= 0 || height <= 0) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INVALID_TARGET,
                             "Vulkan hidden Win32 HWND size must be positive");
    return 0;
  }
#if defined(SUN_VK_WIN32_WINDOW)
  HMODULE instance = GetModuleHandleW(NULL);
  if (instance == NULL) {
    char message[128];
    snprintf(message, sizeof(message),
             "GetModuleHandleW(NULL) failed err=%u",
             (unsigned) GetLastError());
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE, message);
    return 0;
  }
  HWND hwnd = CreateWindowExW(
    0u, L"STATIC", L"MoUI Sun Vulkan presentation", WS_POPUP, 0, 0, width,
    height, NULL, NULL, instance, NULL);
  if (hwnd == NULL) {
    char message[160];
    snprintf(message, sizeof(message),
             "CreateWindowExW(STATIC hidden HWND %dx%d) failed err=%u",
             width, height, (unsigned) GetLastError());
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE, message);
    return 0;
  }
  int32_t live_width = 0;
  int32_t live_height = 0;
  if (!sun_vk_win32_wait_client_extent(hwnd, width, height, &live_width,
                                       &live_height)) {
    if (!SetWindowPos(
          hwnd, NULL, 0, 0, width, height,
          SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE)) {
      char message[160];
      snprintf(message, sizeof(message),
               "SetWindowPos(hidden HWND %dx%d) failed err=%u live=%dx%d",
               width, height, (unsigned) GetLastError(), live_width,
               live_height);
      DestroyWindow(hwnd);
      sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                               SUN_VK_PRES_SURFACE_UNAVAILABLE, message);
      return 0;
    }
    if (!sun_vk_win32_wait_client_extent(hwnd, width, height, &live_width,
                                         &live_height)) {
      char message[160];
      snprintf(message, sizeof(message),
               "hidden HWND client extent did not adopt %dx%d live=%dx%d",
               width, height, live_width, live_height);
      DestroyWindow(hwnd);
      sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                               SUN_VK_PRES_SURFACE_UNAVAILABLE, message);
      return 0;
    }
  }
  SunVkWin32Window *state =
    (SunVkWin32Window *) calloc(1, sizeof(SunVkWin32Window));
  if (state == NULL) {
    DestroyWindow(hwnd);
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INIT_FAILED,
                             "Vulkan hidden HWND state allocation failed");
    return 0;
  }
  state->hwnd = hwnd;
  state->width = width;
  state->height = height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return (uint64_t) (uintptr_t) state;
#else
  (void) width;
  (void) height;
  sun_vk_pres_write_result(
    out_status, out_diag, out_diag_bytes, SUN_VK_PRES_SURFACE_UNAVAILABLE,
    "Vulkan hidden Win32 HWND is unavailable on this host");
  return 0;
#endif
}

SUN_VK_EXPORT
uint64_t moui_vulkan_win32_window_hwnd(uint64_t handle) {
#if defined(SUN_VK_WIN32_WINDOW)
  SunVkWin32Window *state = (SunVkWin32Window *) (uintptr_t) handle;
  if (state == NULL || state->hwnd == NULL) {
    return 0;
  }
  return (uint64_t) (uintptr_t) state->hwnd;
#else
  (void) handle;
  return 0;
#endif
}

SUN_VK_EXPORT
int32_t moui_vulkan_win32_window_resize(uint64_t handle,
                                        int32_t width,
                                        int32_t height,
                                        moonbit_bytes_t out_status,
                                        moonbit_bytes_t out_diag,
                                        int32_t out_diag_bytes) {
  if (width <= 0 || height <= 0) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INVALID_TARGET,
                             "Vulkan hidden HWND resize extent must be positive");
    return 0;
  }
#if defined(SUN_VK_WIN32_WINDOW)
  SunVkWin32Window *state = (SunVkWin32Window *) (uintptr_t) handle;
  if (state == NULL || state->hwnd == NULL) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE,
                             "Vulkan hidden HWND handle is invalid");
    return 0;
  }
  if (!SetWindowPos(
        state->hwnd, NULL, 0, 0, width, height,
        SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE)) {
    char message[128];
    snprintf(message, sizeof(message),
             "SetWindowPos(Vulkan hidden HWND resize %dx%d) failed err=%u",
             width, height, (unsigned) GetLastError());
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE, message);
    return 0;
  }
  int32_t live_width = 0;
  int32_t live_height = 0;
  if (!sun_vk_win32_wait_client_extent(state->hwnd, width, height, &live_width,
                                       &live_height)) {
    char message[128];
    snprintf(message, sizeof(message),
             "Vulkan hidden HWND did not adopt resize extent %dx%d live=%dx%d",
             width, height, live_width, live_height);
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_RESIZE_NEEDED, message);
    return 0;
  }
  state->width = width;
  state->height = height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return 1;
#else
  (void) handle;
  (void) width;
  (void) height;
  sun_vk_pres_write_result(
    out_status, out_diag, out_diag_bytes, SUN_VK_PRES_SURFACE_UNAVAILABLE,
    "Vulkan hidden Win32 HWND is unavailable on this host");
  return 0;
#endif
}

SUN_VK_EXPORT
void moui_vulkan_win32_window_dispose(uint64_t handle) {
#if defined(SUN_VK_WIN32_WINDOW)
  SunVkWin32Window *state = (SunVkWin32Window *) (uintptr_t) handle;
  if (state == NULL) {
    return;
  }
  if (state->hwnd != NULL) {
    DestroyWindow(state->hwnd);
  }
  free(state);
#else
  (void) handle;
#endif
}

SUN_VK_EXPORT
uint64_t moui_vulkan_x11_window_create(int32_t width,
                                       int32_t height,
                                       moonbit_bytes_t out_status,
                                       moonbit_bytes_t out_diag,
                                       int32_t out_diag_bytes) {
#if defined(SUN_VK_XLIB_WINDOW)
  if (width <= 0 || height <= 0) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INVALID_TARGET,
                             "Vulkan X11 window size must be positive");
    return 0;
  }
  Display *display = XOpenDisplay(NULL);
  if (display == NULL) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE,
                             "XOpenDisplay returned null; no usable X11 display");
    return 0;
  }
  int screen = DefaultScreen(display);
  Window root = RootWindow(display, screen);
  Window window = XCreateSimpleWindow(
    display, root, 0, 0, (unsigned) width, (unsigned) height, 0, 0, 0);
  if (window == 0) {
    XCloseDisplay(display);
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE,
                             "XCreateSimpleWindow failed for the X11 display");
    return 0;
  }
  XSelectInput(display, window, StructureNotifyMask);
  XMapWindow(display, window);
  XSync(display, False);
  SunVkX11Window *state =
    (SunVkX11Window *) calloc(1, sizeof(SunVkX11Window));
  if (state == NULL) {
    XDestroyWindow(display, window);
    XCloseDisplay(display);
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INIT_FAILED,
                             "Vulkan X11 window state allocation failed");
    return 0;
  }
  state->display = display;
  state->window = window;
  state->width = width;
  state->height = height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return (uint64_t) (uintptr_t) state;
#else
  (void) width;
  (void) height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan X11 native window is unavailable on this host");
  return 0;
#endif
}

SUN_VK_EXPORT
uint64_t moui_vulkan_x11_window_display(uint64_t handle) {
#if defined(SUN_VK_XLIB_WINDOW)
  SunVkX11Window *state = (SunVkX11Window *) (uintptr_t) handle;
  if (state == NULL || state->display == NULL) {
    return 0;
  }
  return (uint64_t) (uintptr_t) state->display;
#else
  (void) handle;
  return 0;
#endif
}

SUN_VK_EXPORT
uint64_t moui_vulkan_x11_window_id(uint64_t handle) {
#if defined(SUN_VK_XLIB_WINDOW)
  SunVkX11Window *state = (SunVkX11Window *) (uintptr_t) handle;
  if (state == NULL) {
    return 0;
  }
  return (uint64_t) state->window;
#else
  (void) handle;
  return 0;
#endif
}

SUN_VK_EXPORT
int32_t moui_vulkan_x11_window_resize(uint64_t handle,
                                      int32_t width,
                                      int32_t height,
                                      moonbit_bytes_t out_status,
                                      moonbit_bytes_t out_diag,
                                      int32_t out_diag_bytes) {
#if defined(SUN_VK_XLIB_WINDOW)
  SunVkX11Window *state = (SunVkX11Window *) (uintptr_t) handle;
  if (state == NULL || state->display == NULL || state->window == 0 ||
      width <= 0 || height <= 0) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE,
                             "Vulkan X11 window handle is invalid");
    return 0;
  }
  XResizeWindow(state->display, state->window, (unsigned) width,
                (unsigned) height);
  XSync(state->display, False);
  state->width = width;
  state->height = height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return 1;
#else
  (void) handle;
  (void) width;
  (void) height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan X11 native window is unavailable on this host");
  return 0;
#endif
}

SUN_VK_EXPORT
void moui_vulkan_x11_window_dispose(uint64_t handle) {
#if defined(SUN_VK_XLIB_WINDOW)
  SunVkX11Window *state = (SunVkX11Window *) (uintptr_t) handle;
  if (state == NULL) {
    return;
  }
  if (state->display != NULL) {
    if (state->window != 0) {
      XDestroyWindow(state->display, state->window);
    }
    XCloseDisplay(state->display);
  }
  free(state);
#else
  (void) handle;
#endif
}

SUN_VK_EXPORT
uint64_t moui_vulkan_xcb_window_create(int32_t width,
                                       int32_t height,
                                       moonbit_bytes_t out_status,
                                       moonbit_bytes_t out_diag,
                                       int32_t out_diag_bytes) {
#if defined(SUN_VK_XCB_WINDOW)
  if (width <= 0 || height <= 0) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INVALID_TARGET,
                             "Vulkan XCB window size must be positive");
    return 0;
  }
  xcb_connection_t *connection = xcb_connect(NULL, NULL);
  if (connection == NULL || xcb_connection_has_error(connection)) {
    if (connection != NULL) {
      xcb_disconnect(connection);
    }
    sun_vk_pres_write_result(
      out_status, out_diag, out_diag_bytes, SUN_VK_PRES_SURFACE_UNAVAILABLE,
      "xcb_connect returned no usable X11 display connection");
    return 0;
  }
  xcb_screen_iterator_t screen_iter =
    xcb_setup_roots_iterator(xcb_get_setup(connection));
  xcb_screen_t *screen = screen_iter.data;
  if (screen == NULL) {
    xcb_disconnect(connection);
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE,
                             "XCB connection exposed no usable screen");
    return 0;
  }
  xcb_window_t window = xcb_generate_id(connection);
  uint32_t values[1] = {screen->black_pixel};
  xcb_create_window(connection, XCB_COPY_FROM_PARENT, window, screen->root, 0,
                    0, (uint16_t) width, (uint16_t) height, 0,
                    XCB_WINDOW_CLASS_INPUT_OUTPUT, screen->root_visual,
                    XCB_CW_BACK_PIXEL, values);
  xcb_map_window(connection, window);
  xcb_flush(connection);
  xcb_get_geometry_cookie_t cookie = xcb_get_geometry(connection, window);
  xcb_get_geometry_reply_t *reply =
    xcb_get_geometry_reply(connection, cookie, NULL);
  if (reply == NULL) {
    xcb_destroy_window(connection, window);
    xcb_disconnect(connection);
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE,
                             "XCB window map round-trip failed");
    return 0;
  }
  free(reply);
  SunVkXcbWindow *state =
    (SunVkXcbWindow *) calloc(1, sizeof(SunVkXcbWindow));
  if (state == NULL) {
    xcb_destroy_window(connection, window);
    xcb_flush(connection);
    xcb_disconnect(connection);
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INIT_FAILED,
                             "Vulkan XCB window state allocation failed");
    return 0;
  }
  state->connection = connection;
  state->window = window;
  state->width = width;
  state->height = height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return (uint64_t) (uintptr_t) state;
#else
  (void) width;
  (void) height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan XCB native window is unavailable on this host");
  return 0;
#endif
}

SUN_VK_EXPORT
uint64_t moui_vulkan_xcb_window_display(uint64_t handle) {
#if defined(SUN_VK_XCB_WINDOW)
  SunVkXcbWindow *state = (SunVkXcbWindow *) (uintptr_t) handle;
  if (state == NULL || state->connection == NULL) {
    return 0;
  }
  return (uint64_t) (uintptr_t) state->connection;
#else
  (void) handle;
  return 0;
#endif
}

SUN_VK_EXPORT
uint64_t moui_vulkan_xcb_window_id(uint64_t handle) {
#if defined(SUN_VK_XCB_WINDOW)
  SunVkXcbWindow *state = (SunVkXcbWindow *) (uintptr_t) handle;
  if (state == NULL) {
    return 0;
  }
  return (uint64_t) state->window;
#else
  (void) handle;
  return 0;
#endif
}

SUN_VK_EXPORT
int32_t moui_vulkan_xcb_window_resize(uint64_t handle,
                                      int32_t width,
                                      int32_t height,
                                      moonbit_bytes_t out_status,
                                      moonbit_bytes_t out_diag,
                                      int32_t out_diag_bytes) {
#if defined(SUN_VK_XCB_WINDOW)
  SunVkXcbWindow *state = (SunVkXcbWindow *) (uintptr_t) handle;
  if (state == NULL || state->connection == NULL || state->window == 0 ||
      width <= 0 || height <= 0) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE,
                             "Vulkan XCB window handle is invalid");
    return 0;
  }
  uint32_t values[2] = {(uint32_t) width, (uint32_t) height};
  xcb_configure_window(
    state->connection, state->window,
    XCB_CONFIG_WINDOW_WIDTH | XCB_CONFIG_WINDOW_HEIGHT, values);
  xcb_get_geometry_cookie_t cookie =
    xcb_get_geometry(state->connection, state->window);
  xcb_get_geometry_reply_t *reply =
    xcb_get_geometry_reply(state->connection, cookie, NULL);
  if (reply == NULL) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_SURFACE_UNAVAILABLE,
                             "Vulkan XCB window resize round-trip failed");
    return 0;
  }
  free(reply);
  state->width = width;
  state->height = height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return 1;
#else
  (void) handle;
  (void) width;
  (void) height;
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan XCB native window is unavailable on this host");
  return 0;
#endif
}

SUN_VK_EXPORT
void moui_vulkan_xcb_window_dispose(uint64_t handle) {
#if defined(SUN_VK_XCB_WINDOW)
  SunVkXcbWindow *state = (SunVkXcbWindow *) (uintptr_t) handle;
  if (state == NULL) {
    return;
  }
  if (state->connection != NULL) {
    if (state->window != 0) {
      xcb_destroy_window(state->connection, state->window);
      xcb_flush(state->connection);
    }
    xcb_disconnect(state->connection);
  }
  free(state);
#else
  (void) handle;
#endif
}

SUN_VK_EXPORT
uint64_t moui_vulkan_presentation_create(uint64_t display_handle,
                                         uint64_t window_handle,
                                         int32_t width,
                                         int32_t height,
                                         moonbit_bytes_t out_status,
                                         moonbit_bytes_t out_diag,
                                         int32_t out_diag_bytes) {
  SunVkPresentationSession *session = NULL;
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  if (!sun_vk_pres_create_session(display_handle, window_handle, width, height,
                                  SUN_VK_SURFACE_DEFAULT, &session, &status,
                                  diag, sizeof(diag))) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes, status,
                             diag);
    return 0;
  }
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return (uint64_t) (uintptr_t) session;
}

SUN_VK_EXPORT
uint64_t moui_vulkan_xcb_presentation_create(uint64_t connection_handle,
                                             uint64_t window_handle,
                                             int32_t width,
                                             int32_t height,
                                             moonbit_bytes_t out_status,
                                             moonbit_bytes_t out_diag,
                                             int32_t out_diag_bytes) {
  SunVkPresentationSession *session = NULL;
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  if (!sun_vk_pres_create_session(connection_handle, window_handle, width,
                                  height, SUN_VK_SURFACE_XCB, &session, &status,
                                  diag, sizeof(diag))) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes, status,
                             diag);
    return 0;
  }
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return (uint64_t) (uintptr_t) session;
}

SUN_VK_EXPORT
uint64_t moui_vulkan_xlib_presentation_create(uint64_t display_handle,
                                              uint64_t window_handle,
                                              int32_t width,
                                              int32_t height,
                                              moonbit_bytes_t out_status,
                                              moonbit_bytes_t out_diag,
                                              int32_t out_diag_bytes) {
  SunVkPresentationSession *session = NULL;
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  if (!sun_vk_pres_create_session(display_handle, window_handle, width, height,
                                  SUN_VK_SURFACE_XLIB, &session, &status, diag,
                                  sizeof(diag))) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes, status,
                             diag);
    return 0;
  }
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return (uint64_t) (uintptr_t) session;
}

SUN_VK_EXPORT
uint64_t moui_vulkan_win32_presentation_create(uint64_t display_handle,
                                               uint64_t window_handle,
                                               int32_t width,
                                               int32_t height,
                                               moonbit_bytes_t out_status,
                                               moonbit_bytes_t out_diag,
                                               int32_t out_diag_bytes) {
  SunVkPresentationSession *session = NULL;
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  if (!sun_vk_pres_create_session(display_handle, window_handle, width,
                                  height, SUN_VK_SURFACE_WIN32, &session,
                                  &status, diag, sizeof(diag))) {
    sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes, status,
                             diag);
    return 0;
  }
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_OK, "");
  return (uint64_t) (uintptr_t) session;
}

SUN_VK_EXPORT
int32_t moui_vulkan_presentation_info(uint64_t handle,
                                      moonbit_bytes_t out,
                                      int32_t out_bytes) {
  SunVkPresentationSession *session =
    sun_vk_pres_from_handle(handle);
  if (session == NULL || out == NULL || out_bytes <= 0) {
    return 0;
  }
  int32_t length = (int32_t) session->info_len;
  if (length > out_bytes) {
    length = out_bytes;
  }
  memcpy(out, session->info, (size_t) length);
  return length;
}

SUN_VK_EXPORT
int32_t moui_vulkan_presentation_acquire(uint64_t handle,
                                         moonbit_bytes_t out_status,
                                         moonbit_bytes_t out_diag,
                                         int32_t out_diag_bytes) {
  SunVkPresentationSession *session =
    sun_vk_pres_from_handle(handle);
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  uint32_t width = 0;
  uint32_t height = 0;
  int32_t image_index = sun_vk_pres_acquire_session(
    session, &status, &width, &height, diag, sizeof(diag));
  if (out_status != NULL) {
    int32_t values[3] = {status, (int32_t) width, (int32_t) height};
    memcpy(out_status, values, sizeof(values));
  }
  sun_vk_pres_write_diag(out_diag, out_diag_bytes, diag);
  return image_index;
}

SUN_VK_EXPORT
int32_t moui_vulkan_presentation_render(
  uint64_t handle,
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
  moonbit_bytes_t out_status,
  moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  SunVkPresentationSession *session =
    sun_vk_pres_from_handle(handle);
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  int ok = sun_vk_pres_render_session(
    session, width, height, (float) red, (float) green, (float) blue,
    (float) alpha, vertices, vertex_bytes, items, item_bytes, shapes,
    shape_bytes, &status, diag, sizeof(diag));
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes, status, diag);
  return ok;
}

SUN_VK_EXPORT
int32_t moui_vulkan_presentation_readback(
  uint64_t handle,
  moonbit_bytes_t output,
  int32_t output_bytes,
  moonbit_bytes_t out_status,
  moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  SunVkPresentationSession *session =
    sun_vk_pres_from_handle(handle);
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  int32_t written = sun_vk_pres_readback_session(
    session, output, output_bytes, &status, diag, sizeof(diag));
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes, status, diag);
  return written;
}

SUN_VK_EXPORT
int32_t moui_vulkan_presentation_present(uint64_t handle,
                                         moonbit_bytes_t out_status,
                                         moonbit_bytes_t out_diag,
                                         int32_t out_diag_bytes) {
  SunVkPresentationSession *session =
    sun_vk_pres_from_handle(handle);
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  int ok = sun_vk_pres_present_session(session, &status, diag, sizeof(diag));
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes, status, diag);
  return ok;
}

SUN_VK_EXPORT
int32_t moui_vulkan_presentation_resize(uint64_t handle,
                                        int32_t width,
                                        int32_t height,
                                        moonbit_bytes_t out_status,
                                        moonbit_bytes_t out_diag,
                                        int32_t out_diag_bytes) {
  SunVkPresentationSession *session =
    sun_vk_pres_from_handle(handle);
  int32_t status = SUN_VK_PRES_INIT_FAILED;
  char diag[256];
  diag[0] = '\0';
  int ok = sun_vk_pres_resize_session(session, width, height, &status, diag,
                                      sizeof(diag));
  sun_vk_pres_write_result(out_status, out_diag, out_diag_bytes, status, diag);
  return ok;
}

SUN_VK_EXPORT
void moui_vulkan_presentation_dispose(uint64_t handle) {
  sun_vk_pres_dispose_session(sun_vk_pres_from_handle(handle));
}

SUN_VK_EXPORT
int32_t moui_vulkan_probe(moonbit_bytes_t out, int32_t out_bytes) {
  SunVkContext *context = NULL;
  int status = SUN_VK_INIT_FAILED;
  (void) sun_vk_create_context(&context, &status);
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
  sun_vk_destroy_context(context);
  return status;
}

SUN_VK_EXPORT
uint64_t moui_vulkan_context_create(void) {
  SunVkContext *context = NULL;
  int status = SUN_VK_INIT_FAILED;
  if (!sun_vk_create_context(&context, &status)) {
    sun_vk_destroy_context(context);
    return 0;
  }
  return (uint64_t) (uintptr_t) context;
}

SUN_VK_EXPORT
int32_t moui_vulkan_context_info(uint64_t handle,
                                 moonbit_bytes_t out,
                                 int32_t out_bytes) {
  SunVkContext *context = (SunVkContext *) (uintptr_t) handle;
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

SUN_VK_EXPORT
int32_t moui_vulkan_draw_proof(uint64_t handle,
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
  SunVkContext *context = (SunVkContext *) (uintptr_t) handle;
  return sun_vk_draw_proof(context, width, height, (float) red, (float) green,
                           (float) blue, (float) alpha, vertices, vertex_bytes,
                           items, item_bytes, shapes, shape_bytes, layers,
                           layer_bytes, texture, texture_bytes, texture_width,
                           texture_height, output, output_bytes);
}

SUN_VK_EXPORT
int32_t moui_vulkan_draw_proof_two(uint64_t handle,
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
  SunVkContext *context = (SunVkContext *) (uintptr_t) handle;
  return sun_vk_draw_proof_two(
    context, width, height, (float) red, (float) green, (float) blue,
    (float) alpha, vertices, vertex_bytes, items, item_bytes, shapes,
    shape_bytes, layers, layer_bytes, texture0, texture0_bytes, texture0_width,
    texture0_height, texture1, texture1_bytes, texture1_width, texture1_height,
    output, output_bytes);
}

SUN_VK_EXPORT

// ---------------------------------------------------------------------------
// Displayless GPU timing session (slice 1: rect).
//
// A session owns one VkContext plus one VkQueryPool (2 timestamp queries),
// one reusable target, one visual pipeline, one persistent vertex buffer
// and cached copies of the item/shape streams. A timed draw records a
// timestamp before the render pass and one after it in the same command
// buffer as the draws, submits, waits on the fence and fetches the two
// query results. Capture reuses the readback-buffer path with no query
// writes. The wall-clock submit window is measured natively with
// clock_gettime (GetTickCount64 on Windows) around reset_fences +
// vkQueueSubmit only and returned in the timing record, so the fence wait
// and query fetch stay out of both gpu_ns and cpu_submit_ns.
// ---------------------------------------------------------------------------

#define SUN_VK_TIMING_QUERY_COUNT 2
#define SUN_VK_TIMING_PIPELINE_STATS 11
#define SUN_VK_TIMING_PIPELINE_STATS_FLAGS 0x000007FFu
#define SUN_VK_TIMING_PIPELINE_STATS_REASON_UNSUPPORTED 1u
// Timing record layout (little-endian, 136 bytes): the existing 32-byte
// timestamp header is retained byte-for-byte (start_tick u64, end_tick u64,
// submit_ns u64, query_complete u32, reserved u32), the former 32..39 padding
// carries stats_available u32 and reason_code u32, query flags u32 at 40,
// reserved u32 at 44, and eleven pipeline statistics u64 values from offset
// 48 through 135. Statistics are only interpreted when stats_available is 1;
// unavailable records carry zeroed count slots that consumers must not report
// as observations.
#define SUN_VK_TIMING_RECORD_BYTES 136

typedef struct {
  SunVkContext *context;
  SunVkTarget target;
  VkPipeline pipeline;
  VkBuffer vertex_buffer;
  VkDeviceMemory vertex_memory;
  void *vertex_mapped;
  int32_t vertex_bytes;
  int32_t width;
  int32_t height;
  float red;
  float green;
  float blue;
  float alpha;
  VkQueryPool query_pool;
  VkQueryPool pipeline_stats_pool;
  uint32_t pipeline_stats_available;
  uint32_t pipeline_stats_reason_code;
  uint8_t *items_copy;
  int32_t items_bytes;
  uint8_t *shapes_copy;
  int32_t shapes_bytes;
  int32_t initialized;
  VkPipeline composite_pipeline;
  VkPipeline *pass_pipelines;
  VkPipeline *pass_composite_pipelines;
  SunVkTarget *pass_targets;
  VkDescriptorSet *pass_sets;
  VkDescriptorPool *pass_pools;
  VkImageView *pass_sampled_views;
  VkSampler *pass_samplers;
  uint8_t *layers_copy;
  int32_t layers_bytes;
  int32_t pass_count;
} SunVkTimingSession;



// Shared validation of the wire payload used by both the proof pass and the
// timing session. Returns the item count on success, -1 on rejection.
static int32_t sun_vk_timing_validate_payload(
  const uint8_t *vertices, int32_t vertex_bytes, const uint8_t *items,
  int32_t item_bytes, const uint8_t *shapes, int32_t shape_bytes,
  const uint8_t *layers, int32_t layer_bytes) {
  if (vertex_bytes < 0 || item_bytes < 0 || shape_bytes < 0 ||
      layer_bytes < 0 ||
      vertex_bytes % SUN_VK_VERTEX_BYTES != 0 ||
      item_bytes % SUN_VK_ITEM_BYTES != 0 ||
      layer_bytes % SUN_VK_LAYER_RECORD_BYTES != 0 ||
      (vertices == NULL && vertex_bytes != 0) ||
      (items == NULL && item_bytes != 0) || shapes == NULL ||
      (layers == NULL && layer_bytes != 0)) {
    return -1;
  }
  int32_t vertex_count = vertex_bytes / SUN_VK_VERTEX_BYTES;
  int32_t item_count = item_bytes / SUN_VK_ITEM_BYTES;
  if ((uint64_t) shape_bytes <
      (uint64_t) item_count * (uint64_t) SUN_VK_SHAPE_BYTES) {
    return -1;
  }
  int32_t pass_count = layer_bytes / SUN_VK_LAYER_RECORD_BYTES;
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t pipeline = sun_vk_read_i32(item, 24);
    int32_t texture_key = sun_vk_read_i32(item, 28);
    int32_t owner = sun_vk_read_i32(item, 32);
    // Pipelines 0 (visual) and 3 (composite) only. A composite must sample
    // a pass slot; every other owner belongs to a pass whose child range is
    // validated against the layer records below. Discarded owner -2 items
    // are never drawn by any pass, so they are rejected here too.
    if (pipeline != 0 && pipeline != 3) {
      return -1;
    }
    if (pipeline == 3 &&
        (texture_key < 0 || texture_key >= pass_count)) {
      return -1;
    }
    // A pass renders before every composite that samples it (slots render
    // deepest-first, i.e. from the highest slot down), so a composite owned
    // by pass slot `owner` may only sample a slot strictly above `owner`,
    // which renders earlier. Main-pass
    // composites (owner -1) run after all passes and may sample any slot.
    if (pipeline == 3 && owner >= 0 && texture_key <= owner) {
      return -1;
    }
    if (owner == -2 || owner < -1 || owner >= pass_count) {
      return -1;
    }
    int32_t first = sun_vk_read_i32(item, 0);
    int32_t count = sun_vk_read_i32(item, 4);
    if (first < 0 || count <= 0 ||
        (int64_t) first + (int64_t) count > (int64_t) vertex_count) {
      return -1;
    }
  }
  for (int32_t slot = 0; slot < pass_count; slot++) {
    int32_t device_x = sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES, 0);
    int32_t device_y = sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES, 4);
    int32_t device_width = sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES, 8);
    int32_t device_height = sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES, 12);
    int32_t child_first = sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES, 16);
    int32_t child_count = sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES, 20);
    if (device_width <= 0 || device_height <= 0 || device_x < 0 ||
        device_y < 0 || child_first < 0 || child_count <= 0 ||
        (int64_t) child_first + (int64_t) child_count > (int64_t) item_count ||
        (int64_t) device_x + (int64_t) device_width > (int64_t) INT32_MAX ||
        (int64_t) device_y + (int64_t) device_height > (int64_t) INT32_MAX) {
      return -1;
    }
  }
  // Every owner-tagged item must lie inside its own slot's child range. A
  // slot's range may also hold items owned by nested slots (their composites
  // are pushed while the enclosing walk is still open), so the range does
  // not have to be owner-homogeneous; the pass draws only its own owner tag.
  // An item claimed by one slot but sitting outside that slot's range (or in
  // no range at all) is an orphan this route refuses to draw.
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t owner = sun_vk_read_i32(item, 32);
    if (owner < 0) {
      continue;
    }
    int32_t child_first =
      sun_vk_read_i32(layers + owner * SUN_VK_LAYER_RECORD_BYTES, 16);
    int32_t child_count =
      sun_vk_read_i32(layers + owner * SUN_VK_LAYER_RECORD_BYTES, 20);
    if (index < child_first || index >= child_first + child_count) {
      return -1;
    }
  }
  return item_count;
}

static void sun_vk_timing_destroy_resources(SunVkTimingSession *session) {
  SunVkContext *context = session->context;
  if (context != NULL && context->device != 0) {
    if (session->vertex_mapped != NULL && session->vertex_memory != 0 &&
        context->api.unmap_memory != NULL) {
      context->api.unmap_memory(context->device, session->vertex_memory);
    }
    if (session->vertex_buffer != 0 && session->vertex_memory != 0) {
      sun_vk_destroy_buffer(context, session->vertex_buffer,
                            session->vertex_memory);
    }
    if (session->pipeline != 0 && context->api.destroy_pipeline != NULL) {
      context->api.destroy_pipeline(context->device, session->pipeline, NULL);
    }
    // Pass resources are destroyed in dependency order: pipelines first
    // (they use the descriptor sets and targets), then descriptor pools
    // (which own the allocated sets), then samplers and sampled views,
    // then the pass targets themselves. The main-target composite pipeline
    // is session-level and destroyed with the rest of the pipelines.
    if (session->composite_pipeline != 0 &&
        context->api.destroy_pipeline != NULL) {
      context->api.destroy_pipeline(context->device,
                                    session->composite_pipeline, NULL);
    }
    if (session->pass_count > 0) {
      if (session->pass_pipelines != NULL &&
          context->api.destroy_pipeline != NULL) {
        for (int32_t slot = 0; slot < session->pass_count; slot++) {
          if (session->pass_pipelines[slot] != 0) {
            context->api.destroy_pipeline(context->device,
                                          session->pass_pipelines[slot],
                                          NULL);
          }
        }
      }
      if (session->pass_composite_pipelines != NULL &&
          context->api.destroy_pipeline != NULL) {
        for (int32_t slot = 0; slot < session->pass_count; slot++) {
          if (session->pass_composite_pipelines[slot] != 0) {
            context->api.destroy_pipeline(
              context->device, session->pass_composite_pipelines[slot], NULL);
          }
        }
      }
      if (session->pass_pools != NULL &&
          context->api.destroy_descriptor_pool != NULL) {
        for (int32_t slot = 0; slot < session->pass_count; slot++) {
          if (session->pass_pools[slot] != 0) {
            context->api.destroy_descriptor_pool(context->device,
                                                 session->pass_pools[slot],
                                                 NULL);
          }
        }
      }
      if (session->pass_samplers != NULL &&
          context->api.destroy_sampler != NULL) {
        for (int32_t slot = 0; slot < session->pass_count; slot++) {
          if (session->pass_samplers[slot] != 0) {
            context->api.destroy_sampler(context->device,
                                         session->pass_samplers[slot], NULL);
          }
        }
      }
      if (session->pass_sampled_views != NULL &&
          context->api.destroy_image_view != NULL) {
        for (int32_t slot = 0; slot < session->pass_count; slot++) {
          if (session->pass_sampled_views[slot] != 0) {
            context->api.destroy_image_view(context->device,
                                            session->pass_sampled_views[slot],
                                            NULL);
          }
        }
      }
      if (session->pass_targets != NULL) {
        for (int32_t slot = 0; slot < session->pass_count; slot++) {
          sun_vk_destroy_target(context, &session->pass_targets[slot]);
        }
      }
    }
    if (session->query_pool != 0 &&
        context->api.destroy_query_pool != NULL) {
      context->api.destroy_query_pool(context->device, session->query_pool,
                                      NULL);
    }
    if (session->pipeline_stats_pool != 0 &&
        context->api.destroy_query_pool != NULL) {
      context->api.destroy_query_pool(context->device,
                                      session->pipeline_stats_pool, NULL);
    }
  }
  free(session->items_copy);
  free(session->shapes_copy);
  free(session->layers_copy);
  free(session->pass_pipelines);
  free(session->pass_composite_pipelines);
  free(session->pass_targets);
  free(session->pass_sets);
  free(session->pass_pools);
  free(session->pass_sampled_views);
  free(session->pass_samplers);
  sun_vk_destroy_target(context, &session->target);
  memset(session, 0, sizeof(*session));
}

static void sun_vk_timing_dispose(SunVkTimingSession *session) {
  if (session == NULL) {
    return;
  }
  if (session->context != NULL) {
    // Run teardown even when a later creation step failed: the calloc'd
    // session is zero-initialized, so every handle is still safe to destroy
    // and the payload copies and partially allocated arrays must be freed.
    // Capture the context first: destroy_resources zeroes the session.
    SunVkContext *context = session->context;
    sun_vk_timing_destroy_resources(session);
    session->context = NULL;
    sun_vk_destroy_context(context);
  }
  free(session);
}

static void sun_vk_timing_record_frame(SunVkTimingSession *session,
                                       VkCommandBuffer command_buffer,
                                       const uint8_t *items,
                                       int32_t item_count);

static void sun_vk_timing_image_barrier(SunVkContext *context,
                                        VkCommandBuffer command_buffer,
                                        VkImage image, VkFlags src_access,
                                        VkFlags dst_access,
                                        uint32_t src_stage,
                                        uint32_t dst_stage,
                                        uint32_t old_layout,
                                        uint32_t new_layout);

static int sun_vk_timing_record_draws(
  SunVkTimingSession *session, VkCommandBuffer command_buffer, int32_t width,
  int32_t height, const uint8_t *items, int32_t item_count,
  const uint8_t *shapes) {
  (void) width;
  (void) height;
  (void) shapes;
  sun_vk_timing_record_frame(session, command_buffer, items, item_count);
  return 1;
}

static int sun_vk_timing_submit_and_wait(SunVkTimingSession *session,
                                         VkCommandBuffer command_buffer,
                                         uint64_t *submit_ns_out) {
  SunVkContext *context = session->context;
  if (context->api.end_command_buffer(command_buffer) != VK_SUCCESS) {
    return 0;
  }
  VkSubmitInfo submit;
  memset(&submit, 0, sizeof(submit));
  submit.sType = VK_STRUCTURE_TYPE_SUBMIT_INFO;
  submit.commandBufferCount = 1;
  submit.pCommandBuffers = &command_buffer;
#if defined(_WIN32)
  uint64_t t0 = (uint64_t) GetTickCount64();
  if (context->api.reset_fences(context->device, 1, &context->fence) !=
          VK_SUCCESS ||
      context->api.queue_submit(context->queue, 1, &submit,
                                context->fence) != VK_SUCCESS) {
    return 0;
  }
  uint64_t t1 = (uint64_t) GetTickCount64();
  *submit_ns_out = (t1 - t0) * 1000000ULL;
#else
  struct timespec submit_start;
  struct timespec submit_end;
  clock_gettime(CLOCK_MONOTONIC, &submit_start);
  if (context->api.reset_fences(context->device, 1, &context->fence) !=
          VK_SUCCESS ||
      context->api.queue_submit(context->queue, 1, &submit,
                                context->fence) != VK_SUCCESS) {
    return 0;
  }
  clock_gettime(CLOCK_MONOTONIC, &submit_end);
  *submit_ns_out = (uint64_t) (submit_end.tv_sec - submit_start.tv_sec) *
                     1000000000ULL +
                   (uint64_t) (submit_end.tv_nsec - submit_start.tv_nsec);
#endif
  if (context->api.wait_for_fences(context->device, 1, &context->fence, 1,
                                   ~(uint64_t) 0) != VK_SUCCESS) {
    return 0;
  }
  return 1;
}

static int sun_vk_timing_allocate_command_buffer(SunVkTimingSession *session,
                                                 VkCommandBuffer *out) {
  SunVkContext *context = session->context;
  VkCommandBufferAllocateInfo allocate_info;
  memset(&allocate_info, 0, sizeof(allocate_info));
  allocate_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO;
  allocate_info.commandPool = context->command_pool;
  allocate_info.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
  allocate_info.commandBufferCount = 1;
  if (context->api.allocate_command_buffers(context->device, &allocate_info,
                                            out) != VK_SUCCESS) {
    return 0;
  }
  VkCommandBufferBeginInfo begin_info;
  memset(&begin_info, 0, sizeof(begin_info));
  begin_info.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO;
  if (context->api.begin_command_buffer(*out, &begin_info) != VK_SUCCESS) {
    context->api.free_command_buffers(context->device, context->command_pool,
                                      1, out);
    return 0;
  }
  return 1;
}

static void sun_vk_timing_free_command_buffer(SunVkTimingSession *session,
                                              VkCommandBuffer command_buffer) {
  SunVkContext *context = session->context;
  context->api.free_command_buffers(context->device, context->command_pool, 1,
                                    &command_buffer);
}

// Read one layer record field. Records are 44 bytes: device_x/y/width/height,
// child_first, child_count, blend_mode (int32), then pass_scale_x/y and
// pass_offset_x/y (float32).
static int32_t sun_vk_timing_layer_i32(const uint8_t *layers, int32_t slot,
                                       int32_t field) {
  return sun_vk_read_i32(layers + slot * SUN_VK_LAYER_RECORD_BYTES,
                         field * 4);
}

static float sun_vk_timing_layer_f32(const uint8_t *layers, int32_t slot,
                                     int32_t field) {
  return sun_vk_read_f32(layers + slot * SUN_VK_LAYER_RECORD_BYTES,
                         28 + field * 4);
}

// Create one pass target (image + render pass + framebuffer) at the record's
// device rect, a composite pipeline bound to its render pass, and a single
// descriptor set sampling the target for the blur/composite stages.
static int sun_vk_timing_create_pass(SunVkContext *context, SunVkTarget *target,
                                     VkDescriptorSet *set,
                                     VkDescriptorPool *pool_out,
                                     VkImageView *sampled_view_out,
                                     VkSampler *sampler_out,
                                     int32_t width, int32_t height) {
  if (!sun_vk_create_target(context, width, height, target)) {
    return 0;
  }
  VkImageViewCreateInfo view_info;
  memset(&view_info, 0, sizeof(view_info));
  view_info.sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO;
  view_info.image = target->image;
  view_info.viewType = VK_IMAGE_VIEW_TYPE_2D;
  view_info.format = VK_FORMAT_R8G8B8A8_UNORM;
  view_info.components.r = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.g = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.b = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.components.a = VK_COMPONENT_SWIZZLE_IDENTITY;
  view_info.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  view_info.subresourceRange.baseMipLevel = 0;
  view_info.subresourceRange.levelCount = 1;
  view_info.subresourceRange.baseArrayLayer = 0;
  view_info.subresourceRange.layerCount = 1;
  VkImageView sampled_view = 0;
  if (context->api.create_image_view(context->device, &view_info, NULL,
                                     &sampled_view) != VK_SUCCESS) {
    return 0;
  }
  VkSamplerCreateInfo sampler_info;
  memset(&sampler_info, 0, sizeof(sampler_info));
  sampler_info.sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO;
  sampler_info.magFilter = VK_FILTER_LINEAR;
  sampler_info.minFilter = VK_FILTER_LINEAR;
  sampler_info.mipmapMode = VK_SAMPLER_MIPMAP_MODE_NEAREST;
  sampler_info.addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
  sampler_info.anisotropyEnable = 0;
  sampler_info.compareEnable = 0;
  sampler_info.minLod = 0.0f;
  sampler_info.maxLod = 0.0f;
  sampler_info.borderColor = 0;
  sampler_info.unnormalizedCoordinates = 0;
  VkSampler sampler = 0;
  if (context->api.create_sampler(context->device, &sampler_info, NULL,
                                  &sampler) != VK_SUCCESS) {
    context->api.destroy_image_view(context->device, sampled_view, NULL);
    return 0;
  }
  VkDescriptorPoolSize pool_size;
  memset(&pool_size, 0, sizeof(pool_size));
  pool_size.type = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;
  pool_size.count = 1;
  VkDescriptorPoolCreateInfo pool_info;
  memset(&pool_info, 0, sizeof(pool_info));
  pool_info.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO;
  pool_info.maxSets = 1;
  pool_info.poolSizeCount = 1;
  pool_info.pPoolSizes = &pool_size;
  VkDescriptorPool pool = 0;
  if (context->api.create_descriptor_pool(context->device, &pool_info, NULL,
                                          &pool) != VK_SUCCESS) {
    context->api.destroy_sampler(context->device, sampler, NULL);
    context->api.destroy_image_view(context->device, sampled_view, NULL);
    return 0;
  }
  VkDescriptorSetAllocateInfo set_info;
  memset(&set_info, 0, sizeof(set_info));
  set_info.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO;
  set_info.descriptorPool = pool;
  set_info.descriptorSetCount = 1;
  set_info.pSetLayouts = &context->descriptor_set_layout;
  VkDescriptorSet descriptor_set = 0;
  if (context->api.allocate_descriptor_sets(context->device, &set_info,
                                            &descriptor_set) != VK_SUCCESS) {
    context->api.destroy_descriptor_pool(context->device, pool, NULL);
    context->api.destroy_sampler(context->device, sampler, NULL);
    context->api.destroy_image_view(context->device, sampled_view, NULL);
    return 0;
  }
  VkDescriptorImageInfo image_info_write;
  memset(&image_info_write, 0, sizeof(image_info_write));
  image_info_write.sampler = sampler;
  image_info_write.imageView = sampled_view;
  image_info_write.imageLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
  VkWriteDescriptorSet write;
  memset(&write, 0, sizeof(write));
  write.sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET;
  write.dstSet = descriptor_set;
  write.dstBinding = 0;
  write.dstArrayElement = 0;
  write.descriptorCount = 1;
  write.descriptorType = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;
  write.pImageInfo = &image_info_write;
  context->api.update_descriptor_sets(context->device, 1, &write, 0, NULL);
  *set = descriptor_set;
  *pool_out = pool;
  *sampled_view_out = sampled_view;
  *sampler_out = sampler;
  return 1;
}

// Shared barrier that moves an image from its last written layout into
// SHADER_READ_ONLY_OPTIMAL for sampling, or back to COLOR_ATTACHMENT_OPTIMAL
// for writing. src_access/dst_access describe the transition endpoints.
static void sun_vk_timing_image_barrier(SunVkContext *context,
                                        VkCommandBuffer command_buffer,
                                        VkImage image,
                                        VkFlags src_access,
                                        VkFlags dst_access,
                                        uint32_t src_stage,
                                        uint32_t dst_stage,
                                        uint32_t old_layout,
                                        uint32_t new_layout) {
  VkImageMemoryBarrier barrier;
  memset(&barrier, 0, sizeof(barrier));
  barrier.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  barrier.srcAccessMask = src_access;
  barrier.dstAccessMask = dst_access;
  barrier.oldLayout = old_layout;
  barrier.newLayout = new_layout;
  barrier.srcQueueFamilyIndex = ~0u;
  barrier.dstQueueFamilyIndex = ~0u;
  barrier.image = image;
  barrier.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  barrier.subresourceRange.baseMipLevel = 0;
  barrier.subresourceRange.levelCount = 1;
  barrier.subresourceRange.baseArrayLayer = 0;
  barrier.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(command_buffer, src_stage, dst_stage, 0, 0,
                                    NULL, 0, NULL, 1, &barrier);
}

// Render one item range into a pass target. Pipeline 0 uses the visual
// pipeline with the pass transform; pipeline 3 binds the composite pipeline
// and the descriptor set for texture_key, sampling the source pass. The
// scissor is expressed in target device coordinates (item rect minus the
// pass origin), matching the vertex transform.
static void sun_vk_timing_record_items(SunVkTimingSession *session,
                                       VkCommandBuffer command_buffer,
                                       int32_t slot, SunVkTarget *target,
                                       VkPipeline visual_pipeline,
                                       VkPipeline composite_pipeline,
                                       int32_t origin_x, int32_t origin_y,
                                       int32_t first_index, int32_t count,
                                       float pass_scale_x, float pass_scale_y,
                                       float pass_offset_x,
                                       float pass_offset_y) {
  SunVkContext *context = session->context;
  VkViewport viewport;
  memset(&viewport, 0, sizeof(viewport));
  viewport.width = (float) target->width;
  viewport.height = (float) target->height;
  viewport.minDepth = 0.0f;
  viewport.maxDepth = 1.0f;
  context->api.cmd_set_viewport(command_buffer, 0, 1, &viewport);
  VkDeviceSize vertex_offset = 0;
  context->api.cmd_bind_vertex_buffers(command_buffer, 0, 1,
                                       &session->vertex_buffer,
                                       &vertex_offset);
  for (int32_t rel = 0; rel < count; rel++) {
    int32_t index = first_index + rel;
    const uint8_t *item = session->items_copy + index * SUN_VK_ITEM_BYTES;
    // A pass draws only its own owner-tagged children, exactly as the Metal
    // host filters by owner: a mismatched item in the range is skipped here
    // rather than drawn into the wrong target (validation rejects such
    // payloads before the session exists, so this is defense in depth).
    if (sun_vk_read_i32(item, 32) != slot) {
      continue;
    }
    int32_t x = sun_vk_read_i32(item, 8) - origin_x;
    int32_t y = sun_vk_read_i32(item, 12) - origin_y;
    int32_t item_width = sun_vk_read_i32(item, 16);
    int32_t item_height = sun_vk_read_i32(item, 20);
    if (x < 0) {
      item_width += x;
      x = 0;
    }
    if (y < 0) {
      item_height += y;
      y = 0;
    }
    if (x + item_width > target->width) {
      item_width = target->width - x;
    }
    if (y + item_height > target->height) {
      item_height = target->height - y;
    }
    if (item_width <= 0 || item_height <= 0) {
      continue;
    }
    int32_t pipeline_mode = sun_vk_read_i32(item, 24);
    if (pipeline_mode == 0) {
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     visual_pipeline);
    } else if (pipeline_mode == 3) {
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     composite_pipeline);
      int32_t texture_key = sun_vk_read_i32(item, 28);
      if (texture_key >= 0 && texture_key < session->pass_count &&
          session->pass_sets != NULL) {
        context->api.cmd_bind_descriptor_sets(
          command_buffer, VK_PIPELINE_BIND_POINT_GRAPHICS,
          context->pipeline_layout, 0, 1, &session->pass_sets[texture_key], 0,
          NULL);
      }
    } else {
      continue;
    }
    VkRect2D scissor;
    memset(&scissor, 0, sizeof(scissor));
    scissor.offset.x = x;
    scissor.offset.y = y;
    scissor.extent.width = (uint32_t) item_width;
    scissor.extent.height = (uint32_t) item_height;
    context->api.cmd_set_scissor(command_buffer, 0, 1, &scissor);
    float push_constants[20];
    memset(push_constants, 0, sizeof(push_constants));
    push_constants[0] = pass_scale_x;
    push_constants[1] = pass_scale_y;
    push_constants[2] = pass_offset_x;
    push_constants[3] = pass_offset_y;
    const uint8_t *shape = session->shapes_copy + index * SUN_VK_SHAPE_BYTES;
    for (int i = 0; i < 16; i++) {
      push_constants[4 + i] = sun_vk_read_f32(shape, (size_t) i * 4);
    }
    context->api.cmd_push_constants(command_buffer,
                                    context->pipeline_layout,
                                    VK_SHADER_STAGE_ALL_GRAPHICS, 0,
                                    SUN_VK_PUSH_BYTES, push_constants);
    context->api.cmd_draw(command_buffer, (uint32_t) sun_vk_read_i32(item, 4),
                          1, (uint32_t) sun_vk_read_i32(item, 0), 0);
  }
}

// Begin a pass on the given target, clearing to the session clear colour.
static void sun_vk_timing_begin_pass_on(SunVkTimingSession *session,
                                        VkCommandBuffer command_buffer,
                                        SunVkTarget *target) {
  SunVkContext *context = session->context;
  VkClearValue clear_value;
  memset(&clear_value, 0, sizeof(clear_value));
  // Only the main target clears to the session colour. Offscreen pass
  // targets clear to transparent black so composite stages alpha-blend
  // over the main-pass content beneath them instead of erasing it.
  if (target->image == session->target.image) {
    clear_value.color.float32[0] = session->red;
    clear_value.color.float32[1] = session->green;
    clear_value.color.float32[2] = session->blue;
    clear_value.color.float32[3] = session->alpha;
  }
  VkRenderPassBeginInfo pass_begin;
  memset(&pass_begin, 0, sizeof(pass_begin));
  pass_begin.sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO;
  pass_begin.renderPass = target->render_pass;
  pass_begin.framebuffer = target->framebuffer;
  pass_begin.renderArea.extent.width = (uint32_t) target->width;
  pass_begin.renderArea.extent.height = (uint32_t) target->height;
  pass_begin.clearValueCount = 1;
  pass_begin.pClearValues = &clear_value;
  context->api.cmd_begin_render_pass(command_buffer, &pass_begin,
                                     VK_COMMAND_BUFFER_LEVEL_PRIMARY);
}

// Render the whole frame: pass records deepest-first (reverse slot order),
// then the main pass over owner -1 items and the main-pass composites in item
// order. A pass render ends by transitioning its image to
// SHADER_READ_ONLY_OPTIMAL so later composites can sample it. The main pass
// re-binds the vertex buffer and viewport after the pass renders so no pass
// state leaks into it.
static void sun_vk_timing_record_frame(SunVkTimingSession *session,
                                       VkCommandBuffer command_buffer,
                                       const uint8_t *items,
                                       int32_t item_count) {
  SunVkContext *context = session->context;
  (void) item_count;
  for (int32_t slot = session->pass_count - 1; slot >= 0; slot--) {
    int32_t origin_x = sun_vk_timing_layer_i32(session->layers_copy, slot, 0);
    int32_t origin_y = sun_vk_timing_layer_i32(session->layers_copy, slot, 1);
    int32_t child_first =
      sun_vk_timing_layer_i32(session->layers_copy, slot, 4);
    int32_t child_count =
      sun_vk_timing_layer_i32(session->layers_copy, slot, 5);
    SunVkTarget *target = &session->pass_targets[slot];
    sun_vk_timing_begin_pass_on(session, command_buffer, target);
    sun_vk_timing_record_items(
      session, command_buffer, slot, target, session->pass_pipelines[slot],
      session->pass_composite_pipelines[slot], origin_x, origin_y,
      child_first, child_count, sun_vk_timing_layer_f32(session->layers_copy,
                                                         slot, 0),
      sun_vk_timing_layer_f32(session->layers_copy, slot, 1),
      sun_vk_timing_layer_f32(session->layers_copy, slot, 2),
      sun_vk_timing_layer_f32(session->layers_copy, slot, 3));
    context->api.cmd_end_render_pass(command_buffer);
    sun_vk_timing_image_barrier(
      context, command_buffer, target->image,
      VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT, VK_ACCESS_SHADER_READ_BIT,
      VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
      VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT,
      VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
      VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL);
  }
  // Main pass: owner -1 items only, in item order. Composite items in the
  // main pass sample their source pass (already in SHADER_READ_ONLY_OPTIMAL).
  SunVkTarget main_target = session->target;
  sun_vk_timing_begin_pass_on(session, command_buffer, &main_target);
  {
    VkViewport viewport;
    memset(&viewport, 0, sizeof(viewport));
    viewport.width = (float) session->width;
    viewport.height = (float) session->height;
    viewport.minDepth = 0.0f;
    viewport.maxDepth = 1.0f;
    context->api.cmd_set_viewport(command_buffer, 0, 1, &viewport);
  }
  VkDeviceSize vertex_offset = 0;
  context->api.cmd_bind_vertex_buffers(command_buffer, 0, 1,
                                       &session->vertex_buffer,
                                       &vertex_offset);
  for (int32_t index = 0; index < (int32_t) (session->items_bytes /
                                             SUN_VK_ITEM_BYTES);
       index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t owner = sun_vk_read_i32(item, 32);
    if (owner != -1) {
      continue;
    }
    int32_t x = sun_vk_read_i32(item, 8);
    int32_t y = sun_vk_read_i32(item, 12);
    int32_t item_width = sun_vk_read_i32(item, 16);
    int32_t item_height = sun_vk_read_i32(item, 20);
    if (x < 0) {
      item_width += x;
      x = 0;
    }
    if (y < 0) {
      item_height += y;
      y = 0;
    }
    if (x + item_width > session->width) {
      item_width = session->width - x;
    }
    if (y + item_height > session->height) {
      item_height = session->height - y;
    }
    if (item_width <= 0 || item_height <= 0) {
      continue;
    }
    int32_t pipeline_mode = sun_vk_read_i32(item, 24);
    if (pipeline_mode == 0) {
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     session->pipeline);
    } else if (pipeline_mode == 3) {
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     session->composite_pipeline);
      int32_t texture_key = sun_vk_read_i32(item, 28);
      if (texture_key >= 0 && texture_key < session->pass_count &&
          session->pass_sets != NULL) {
        context->api.cmd_bind_descriptor_sets(
          command_buffer, VK_PIPELINE_BIND_POINT_GRAPHICS,
          context->pipeline_layout, 0, 1, &session->pass_sets[texture_key], 0,
          NULL);
      }
    } else {
      continue;
    }
    VkRect2D scissor;
    memset(&scissor, 0, sizeof(scissor));
    scissor.offset.x = x;
    scissor.offset.y = y;
    scissor.extent.width = (uint32_t) item_width;
    scissor.extent.height = (uint32_t) item_height;
    context->api.cmd_set_scissor(command_buffer, 0, 1, &scissor);
    float push_constants[20];
    memset(push_constants, 0, sizeof(push_constants));
    push_constants[0] = 1.0f;
    push_constants[1] = -1.0f;
    push_constants[2] = 0.0f;
    push_constants[3] = 0.0f;
    const uint8_t *shape = session->shapes_copy + index * SUN_VK_SHAPE_BYTES;
    for (int i = 0; i < 16; i++) {
      push_constants[4 + i] = sun_vk_read_f32(shape, (size_t) i * 4);
    }
    context->api.cmd_push_constants(command_buffer,
                                    context->pipeline_layout,
                                    VK_SHADER_STAGE_ALL_GRAPHICS, 0,
                                    SUN_VK_PUSH_BYTES, push_constants);
    context->api.cmd_draw(command_buffer, (uint32_t) sun_vk_read_i32(item, 4),
                          1, (uint32_t) sun_vk_read_i32(item, 0), 0);
  }
  context->api.cmd_end_render_pass(command_buffer);
  // Leave every pass image in COLOR_ATTACHMENT_OPTIMAL so the next frame's
  // render-pass begin starts from a layout the driver accepts after the
  // previous frame's sampling.
  for (int32_t slot = 0; slot < session->pass_count; slot++) {
    sun_vk_timing_image_barrier(
      context, command_buffer, session->pass_targets[slot].image,
      VK_ACCESS_SHADER_READ_BIT, VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT,
      VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT,
      VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
      VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL,
      VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL);
  }
}

SUN_VK_EXPORT
uint64_t moui_vulkan_timing_begin(int32_t width, int32_t height, double red,
                                  double green, double blue, double alpha,
                                  moonbit_bytes_t vertices,
                                  int32_t vertex_bytes,
                                  moonbit_bytes_t items,
                                  int32_t item_bytes,
                                  moonbit_bytes_t shapes,
                                  int32_t shape_bytes,
                                  moonbit_bytes_t layers,
                                  int32_t layer_bytes,
                                  moonbit_bytes_t out_info,
                                  int32_t out_info_bytes) {
  if (width <= 0 || height <= 0 || out_info == NULL || out_info_bytes <= 0) {
    return 0;
  }
  int32_t item_count =
    sun_vk_timing_validate_payload(vertices, vertex_bytes, items, item_bytes,
                                   shapes, shape_bytes, layers, layer_bytes);
  if (item_count < 0 || vertex_bytes <= 0) {
      return 0;
  }
  SunVkContext *context = NULL;
  int status = SUN_VK_INIT_FAILED;
  if (!sun_vk_create_context_ex(&context, &status, NULL, 0, NULL, 0, 1)) {
    sun_vk_destroy_context(context);
    return 0;
  }
  if (context->timestamp_period <= 0.0f ||
      context->timestamp_valid_bits == 0 ||
      context->device_type_value != VK_PHYSICAL_DEVICE_TYPE_CPU ||
      context->api.cmd_write_timestamp == NULL ||
      context->api.create_query_pool == NULL ||
      context->api.get_query_pool_results == NULL) {
    sun_vk_destroy_context(context);
    return 0;
  }
  int pipeline_statistics_supported =
    context->pipeline_statistics_feature_supported != 0 ||
    context->pipeline_statistics_extension_advertised != 0;
  if (pipeline_statistics_supported &&
      (context->api.cmd_begin_query == NULL ||
       context->api.cmd_end_query == NULL ||
       (context->api.reset_query_pool == NULL &&
        context->api.cmd_reset_query_pool == NULL))) {
    // The device advertises the feature or extension, so failing here is
    // fail-closed
    // rather than silently reporting unavailable statistics.
    sun_vk_destroy_context(context);
    return 0;
  }
  const char *device_name = context->info;
  if (strstr(device_name, "llvmpipe") == NULL) {
    sun_vk_destroy_context(context);
    return 0;
  }
  SunVkTimingSession *session =
    (SunVkTimingSession *) calloc(1, sizeof(SunVkTimingSession));
  if (session == NULL) {
    sun_vk_destroy_context(context);
    return 0;
  }
  session->context = context;
  session->width = width;
  session->height = height;
  session->red = (float) red;
  session->green = (float) green;
  session->blue = (float) blue;
  session->alpha = (float) alpha;
  session->vertex_bytes = vertex_bytes;
  session->pass_count = layer_bytes / SUN_VK_LAYER_RECORD_BYTES;
  if (session->pass_count > 0) {
    session->layers_copy = (uint8_t *) malloc((size_t) layer_bytes);
    if (session->layers_copy == NULL) {
      free(session);
      sun_vk_destroy_context(context);
      return 0;
    }
    memcpy(session->layers_copy, layers, (size_t) layer_bytes);
    session->layers_bytes = layer_bytes;
  }
  session->items_bytes = item_bytes;
  session->items_copy =
    (uint8_t *) malloc((size_t) (item_bytes > 0 ? item_bytes : 1));
  session->shapes_bytes = shape_bytes;
  session->shapes_copy =
    (uint8_t *) malloc((size_t) (shape_bytes > 0 ? shape_bytes : 1));
  if (session->items_copy == NULL || session->shapes_copy == NULL) {
    free(session->items_copy);
    free(session->shapes_copy);
    free(session);
    sun_vk_destroy_context(context);
    return 0;
  }
  memcpy(session->items_copy, items, (size_t) item_bytes);
  memcpy(session->shapes_copy, shapes, (size_t) shape_bytes);
  if (!sun_vk_create_target(context, width, height, &session->target)) {
      sun_vk_timing_dispose(session);
    return 0;
  }
  if (!sun_vk_create_pipeline(context, session->target.render_pass, width,
                              height, context->visual_shader,
                              &session->pipeline)) {
      sun_vk_timing_dispose(session);
    return 0;
  }
  if (!sun_vk_create_buffer(
        context, (VkDeviceSize) vertex_bytes,
        VK_BUFFER_USAGE_VERTEX_BUFFER_BIT,
        VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
          VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
        &session->vertex_buffer, &session->vertex_memory,
        &session->vertex_mapped)) {
    sun_vk_timing_dispose(session);
    return 0;
  }
  memcpy(session->vertex_mapped, vertices, (size_t) vertex_bytes);
  if (session->pass_count > 0) {
    if (!sun_vk_create_pipeline(context, session->target.render_pass, width,
                                height, context->composite_shader,
                                &session->composite_pipeline)) {
      sun_vk_timing_dispose(session);
      return 0;
    }
    session->pass_pipelines = (VkPipeline *) calloc(
      (size_t) session->pass_count, sizeof(VkPipeline));
    session->pass_composite_pipelines = (VkPipeline *) calloc(
      (size_t) session->pass_count, sizeof(VkPipeline));
    session->pass_targets =
      (SunVkTarget *) calloc((size_t) session->pass_count, sizeof(SunVkTarget));
    session->pass_sets = (VkDescriptorSet *) calloc(
      (size_t) session->pass_count, sizeof(VkDescriptorSet));
    session->pass_pools = (VkDescriptorPool *) calloc(
      (size_t) session->pass_count, sizeof(VkDescriptorPool));
    session->pass_sampled_views = (VkImageView *) calloc(
      (size_t) session->pass_count, sizeof(VkImageView));
    session->pass_samplers = (VkSampler *) calloc(
      (size_t) session->pass_count, sizeof(VkSampler));
    if (session->pass_pipelines == NULL ||
        session->pass_composite_pipelines == NULL ||
        session->pass_targets == NULL || session->pass_sets == NULL ||
        session->pass_pools == NULL || session->pass_sampled_views == NULL ||
        session->pass_samplers == NULL) {
      sun_vk_timing_dispose(session);
      return 0;
    }
    for (int32_t slot = 0; slot < session->pass_count; slot++) {
      int32_t pass_width =
        sun_vk_timing_layer_i32(session->layers_copy, slot, 2);
      int32_t pass_height =
        sun_vk_timing_layer_i32(session->layers_copy, slot, 3);
      if (pass_width <= 0 || pass_height <= 0 ||
          !sun_vk_timing_create_pass(
            context, &session->pass_targets[slot], &session->pass_sets[slot],
            &session->pass_pools[slot], &session->pass_sampled_views[slot],
            &session->pass_samplers[slot], pass_width, pass_height) ||
          !sun_vk_create_pipeline(context, session->pass_targets[slot].render_pass,
                                  pass_width, pass_height,
                                  context->visual_shader,
                                  &session->pass_pipelines[slot]) ||
          !sun_vk_create_pipeline(context, session->pass_targets[slot].render_pass,
                                  pass_width, pass_height,
                                  context->composite_shader,
                                  &session->pass_composite_pipelines[slot])) {
        sun_vk_timing_dispose(session);
        return 0;
      }
    }
  }
  VkQueryPoolCreateInfo pool_info;
  memset(&pool_info, 0, sizeof(pool_info));
  pool_info.sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO;
  pool_info.queryType = VK_QUERY_TYPE_TIMESTAMP;
  pool_info.queryCount = SUN_VK_TIMING_QUERY_COUNT;
  if (context->api.create_query_pool(context->device, &pool_info, NULL,
                                     &session->query_pool) != VK_SUCCESS) {
      sun_vk_timing_dispose(session);
    return 0;
  }
  if (pipeline_statistics_supported) {
    VkQueryPoolCreateInfo stats_pool_info;
    memset(&stats_pool_info, 0, sizeof(stats_pool_info));
    stats_pool_info.sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO;
    stats_pool_info.queryType = VK_QUERY_TYPE_PIPELINE_STATISTICS;
    stats_pool_info.queryCount = 1;
    stats_pool_info.pipelineStatistics =
      SUN_VK_TIMING_PIPELINE_STATS_FLAGS;
    if (context->api.create_query_pool(context->device, &stats_pool_info,
                                       NULL,
                                       &session->pipeline_stats_pool) !=
        VK_SUCCESS) {
      sun_vk_timing_dispose(session);
      return 0;
    }
    session->pipeline_stats_available = 1;
    session->pipeline_stats_reason_code = 0;
  } else {
    session->pipeline_stats_pool = 0;
    session->pipeline_stats_available = 0;
    session->pipeline_stats_reason_code =
      SUN_VK_TIMING_PIPELINE_STATS_REASON_UNSUPPORTED;
  }
  session->initialized = 1;
  // context->info already holds "device\ndriver\napi\ntype\n"; append
  // timestamp and feature-status fields so the MoonBit side parses one report.
  {
    size_t used = strlen(context->info);
    char tail[64];
    snprintf(tail, sizeof(tail), "%f\n%u\n%u\n%u\n",
             (double) context->timestamp_period,
             context->timestamp_valid_bits,
             context->pipeline_statistics_feature_supported,
             context->pipeline_statistics_extension_advertised);
    size_t tail_len = strlen(tail);
    size_t copy_len = tail_len;
    if (used + tail_len >= SUN_VK_INFO_BYTES) {
      copy_len = SUN_VK_INFO_BYTES - 1 - used;
    }
    memcpy(context->info + used, tail, copy_len);
    context->info[used + copy_len] = '\0';
    context->info_len = (uint32_t) (used + copy_len);
  }
  int32_t length = (int32_t) context->info_len;
  if (length > out_info_bytes) {
    length = out_info_bytes;
  }
  memcpy(out_info, context->info, (size_t) length);
  return (uint64_t) (uintptr_t) session;
}

SUN_VK_EXPORT
int32_t moui_vulkan_timing_draw(uint64_t handle, moonbit_bytes_t items,
                                int32_t item_bytes,
                                moonbit_bytes_t shapes,
                                int32_t shape_bytes,
                                moonbit_bytes_t record,
                                int32_t record_bytes) {
  SunVkTimingSession *session = (SunVkTimingSession *) (uintptr_t) handle;
  if (session == NULL || !session->initialized || items == NULL ||
      shapes == NULL || record == NULL || record_bytes < SUN_VK_TIMING_RECORD_BYTES) {
      return 0;
  }
  SunVkContext *context = session->context;
  if (context == NULL || item_bytes < 0 ||
      item_bytes % SUN_VK_ITEM_BYTES != 0 ||
      shape_bytes < (item_bytes / SUN_VK_ITEM_BYTES) * SUN_VK_SHAPE_BYTES) {
    return 0;
  }
  if (context->api.reset_query_pool != NULL &&
      context->api.reset_query_pool(context->device, session->query_pool, 0,
                                    SUN_VK_TIMING_QUERY_COUNT) != VK_SUCCESS) {
    return 0;
  }
  VkCommandBuffer command_buffer = 0;
  if (!sun_vk_timing_allocate_command_buffer(session, &command_buffer)) {
      return 0;
  }
  context->api.cmd_write_timestamp(command_buffer,
                                   VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT,
                                   session->query_pool, 0);
  // Item ranges were validated at begin; items/shapes are re-passed per draw
  // so the session stays geometry-faithful. The frame renderer records every
  // pass (deepest first) then the main pass, all inside the query window.
  int32_t item_count = item_bytes / SUN_VK_ITEM_BYTES;
  if (item_count > 0) {
    sun_vk_timing_record_draws(session, command_buffer, session->width,
                               session->height, items, item_count, shapes);
  }
  context->api.cmd_write_timestamp(command_buffer,
                                   VK_PIPELINE_STAGE_BOTTOM_OF_PIPE_BIT,
                                   session->query_pool, 1);
  uint64_t submit_ns = 0;
  if (!sun_vk_timing_submit_and_wait(session, command_buffer, &submit_ns)) {
    sun_vk_timing_free_command_buffer(session, command_buffer);
    return 0;
  }
  sun_vk_timing_free_command_buffer(session, command_buffer);
  uint64_t ticks[SUN_VK_TIMING_QUERY_COUNT] = {0, 0};
  // Fetch the two results individually: this llvmpipe build only writes
  // one result for a batched queryCount=2 read, while single-query reads
  // return the correct values for both slots.
  if (context->api.get_query_pool_results(
        context->device, session->query_pool, 0, 1, sizeof(ticks[0]),
        &ticks[0], VK_QUERY_RESULT_64_BIT | VK_QUERY_RESULT_WAIT_BIT) !=
        VK_SUCCESS ||
      context->api.get_query_pool_results(
        context->device, session->query_pool, 1, 1, sizeof(ticks[1]),
        &ticks[1], VK_QUERY_RESULT_64_BIT | VK_QUERY_RESULT_WAIT_BIT) !=
        VK_SUCCESS) {
    return 0;
  }
  uint64_t start_tick = ticks[0];
  uint64_t end_tick = ticks[1];
  int query_complete = end_tick >= start_tick && end_tick != 0;
  uint32_t complete_word = query_complete ? 1u : 0u;
  memcpy(record + 0, &start_tick, sizeof(start_tick));
  memcpy(record + 8, &end_tick, sizeof(end_tick));
  memcpy(record + 16, &submit_ns, sizeof(submit_ns));
  memcpy(record + 24, &complete_word, sizeof(complete_word));
  memcpy(record + 28, &complete_word, sizeof(complete_word));
  uint64_t stats[SUN_VK_TIMING_PIPELINE_STATS] = {0};
  int stats_collected = 0;
  if (session->pipeline_stats_available) {
    if (context->api.reset_query_pool != NULL) {
      if (context->api.reset_query_pool(context->device,
                                        session->pipeline_stats_pool, 0,
                                        1) != VK_SUCCESS) {
        return 0;
      }
    }
    VkCommandBuffer stats_command_buffer = 0;
    if (!sun_vk_timing_allocate_command_buffer(session,
                                               &stats_command_buffer)) {
      return 0;
    }
    if (context->api.reset_query_pool == NULL) {
      context->api.cmd_reset_query_pool(stats_command_buffer,
                                        session->pipeline_stats_pool, 0, 1);
    }
    context->api.cmd_begin_query(stats_command_buffer,
                                 session->pipeline_stats_pool, 0, 0);
    if (item_count > 0) {
      // The statistics command buffer re-records the same frame outside the
      // timestamp window. The timed command stream and its two timestamp
      // writes are untouched; this pass only bookkeeps pipeline counters.
      sun_vk_timing_record_draws(session, stats_command_buffer,
                                 session->width, session->height, items,
                                 item_count, shapes);
    }
    context->api.cmd_end_query(stats_command_buffer,
                               session->pipeline_stats_pool, 0);
    uint64_t stats_submit_ns = 0;
    if (!sun_vk_timing_submit_and_wait(session, stats_command_buffer,
                                       &stats_submit_ns)) {
      sun_vk_timing_free_command_buffer(session, stats_command_buffer);
      return 0;
    }
    (void) stats_submit_ns;
    sun_vk_timing_free_command_buffer(session, stats_command_buffer);
    if (context->api.get_query_pool_results(
          context->device, session->pipeline_stats_pool, 0, 1,
          sizeof(stats), stats,
          VK_QUERY_RESULT_64_BIT | VK_QUERY_RESULT_WAIT_BIT) != VK_SUCCESS) {
      return 0;
    }
    stats_collected = 1;
  }
  uint32_t stats_available_word = session->pipeline_stats_available ? 1u : 0u;
  uint32_t stats_reason_code = session->pipeline_stats_reason_code;
  uint32_t stats_query_flags = stats_collected
                                 ? SUN_VK_TIMING_PIPELINE_STATS_FLAGS
                                 : 0u;
  uint32_t stats_reserved = 0;
  memcpy(record + 32, &stats_available_word, sizeof(stats_available_word));
  memcpy(record + 36, &stats_reason_code, sizeof(stats_reason_code));
  memcpy(record + 40, &stats_query_flags, sizeof(stats_query_flags));
  memcpy(record + 44, &stats_reserved, sizeof(stats_reserved));
  if (stats_collected) {
    memcpy(record + 48, stats, sizeof(stats));
  } else {
    memset(record + 48, 0, sizeof(stats));
  }
  return 1;
}

SUN_VK_EXPORT
int32_t moui_vulkan_timing_capture(uint64_t handle, moonbit_bytes_t output,
                                   int32_t output_bytes) {
  SunVkTimingSession *session = (SunVkTimingSession *) (uintptr_t) handle;
  if (session == NULL || !session->initialized || output == NULL ||
      output_bytes <= 0) {
    return 0;
  }
  SunVkContext *context = session->context;
  int32_t width = session->width;
  int32_t height = session->height;
  uint64_t required_output = (uint64_t) width * (uint64_t) height * 4u;
  if (required_output > (uint64_t) output_bytes) {
    return 0;
  }
  VkDeviceSize readback_size = required_output;
  VkBuffer readback_buffer = 0;
  VkDeviceMemory readback_memory = 0;
  void *readback_mapped = NULL;
  if (!sun_vk_create_buffer(context, readback_size,
                            VK_BUFFER_USAGE_TRANSFER_DST_BIT,
                            VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT |
                              VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,
                            &readback_buffer, &readback_memory,
                            &readback_mapped)) {
    return 0;
  }
  VkCommandBuffer command_buffer = 0;
  if (!sun_vk_timing_allocate_command_buffer(session, &command_buffer)) {
    sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
    return 0;
  }
  // Capture re-renders the cached session geometry without timestamp writes.
  if (session->items_bytes > 0 && session->items_copy != NULL) {
    sun_vk_timing_record_draws(session, command_buffer, width, height,
                               session->items_copy,
                               session->items_bytes / SUN_VK_ITEM_BYTES,
                               session->shapes_copy);
  }
  VkImageMemoryBarrier barrier;
  memset(&barrier, 0, sizeof(barrier));
  barrier.sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
  barrier.srcAccessMask = VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT;
  barrier.dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
  barrier.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  barrier.newLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
  barrier.srcQueueFamilyIndex = ~0u;
  barrier.dstQueueFamilyIndex = ~0u;
  barrier.image = session->target.image;
  barrier.subresourceRange.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  barrier.subresourceRange.baseMipLevel = 0;
  barrier.subresourceRange.levelCount = 1;
  barrier.subresourceRange.baseArrayLayer = 0;
  barrier.subresourceRange.layerCount = 1;
  context->api.cmd_pipeline_barrier(command_buffer,
                                    VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
                                    VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, NULL,
                                    0, NULL, 1, &barrier);
  VkBufferImageCopy copy;
  memset(&copy, 0, sizeof(copy));
  copy.imageSubresource.aspectMask = VK_IMAGE_ASPECT_COLOR_BIT;
  copy.imageSubresource.mipLevel = 0;
  copy.imageSubresource.baseArrayLayer = 0;
  copy.imageSubresource.layerCount = 1;
  copy.imageExtent.width = (uint32_t) width;
  copy.imageExtent.height = (uint32_t) height;
  copy.imageExtent.depth = 1;
  context->api.cmd_copy_image_to_buffer(command_buffer, session->target.image,
                                        VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
                                        readback_buffer, 1, &copy);
  uint64_t submit_ns = 0;
  if (!sun_vk_timing_submit_and_wait(session, command_buffer, &submit_ns)) {
      sun_vk_timing_free_command_buffer(session, command_buffer);
    sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
    return 0;
  }
  (void) submit_ns;
  memcpy(output, readback_mapped, (size_t) readback_size);
  context->api.unmap_memory(context->device, readback_memory);
  sun_vk_timing_free_command_buffer(session, command_buffer);
  sun_vk_destroy_buffer(context, readback_buffer, readback_memory);
  return 1;
}

SUN_VK_EXPORT
void moui_vulkan_timing_release(uint64_t handle) {
  sun_vk_timing_dispose((SunVkTimingSession *) (uintptr_t) handle);
}

void moui_vulkan_context_release(uint64_t handle) {
  sun_vk_destroy_context((SunVkContext *) (uintptr_t) handle);
}
