// Internal Sun Vulkan backend: loader-resolved, offscreen, and deliberately
// dependency-free apart from the system Vulkan loader.
//
// The MoonBit package owns command lowering; this translation unit owns the
// Vulkan lifecycle and the proof pass. The vertex stream is the same 76-byte
// record the Metal route writes, so the visual shaders are a second consumer
// of one wire format rather than a parallel renderer.

#include "moonbit.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>

#include "vulkan_abi.h"
#include "sun_spirv.h"

#if defined(_WIN32)
#include <windows.h>
#define SUN_VK_LOADER_NAME "vulkan-1.dll"
typedef HMODULE SunVkLibrary;
#else
#include <dlfcn.h>
#define SUN_VK_LOADER_NAME "libvulkan.so.1"
typedef void *SunVkLibrary;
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

#define SUN_VK_OK 1
#define SUN_VK_LOADER_MISSING 2
#define SUN_VK_NO_PHYSICAL_DEVICE 3
#define SUN_VK_UNSUPPORTED 4
#define SUN_VK_INIT_FAILED 5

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

typedef struct {
  SunPfnGetInstanceProcAddr get_instance_proc;
  SunPfnCreateInstance create_instance;
  SunPfnDestroyInstance destroy_instance;
  SunPfnEnumeratePhysicalDevices enumerate_physical_devices;
  SunPfnGetPhysicalDeviceProperties get_physical_device_properties;
  SunPfnGetPhysicalDeviceQueueFamilyProperties
    get_physical_device_queue_family_properties;
  SunPfnGetPhysicalDeviceFormatProperties get_physical_device_format_properties;
  SunPfnGetPhysicalDeviceMemoryProperties get_physical_device_memory_properties;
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
  VkPhysicalDeviceMemoryProperties memory_properties;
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

#define SUN_VK_LOAD(context, field, name)                                       \
  do {                                                                         \
    void *sun_vk_proc = sun_vk_lookup(context, name);                            \
    if (sun_vk_proc == NULL) {                                                  \
      return 0;                                                                  \
    }                                                                            \
    memcpy(&(context)->api.field, &sun_vk_proc, sizeof(sun_vk_proc));            \
  } while (0)

static int sun_vk_load_instance_procs(SunVkContext *context) {
  SUN_VK_LOAD(context, destroy_instance, "vkDestroyInstance");
  SUN_VK_LOAD(context, enumerate_physical_devices, "vkEnumeratePhysicalDevices");
  SUN_VK_LOAD(context, get_physical_device_properties,
              "vkGetPhysicalDeviceProperties");
  SUN_VK_LOAD(context, get_physical_device_queue_family_properties,
              "vkGetPhysicalDeviceQueueFamilyProperties");
  SUN_VK_LOAD(context, get_physical_device_format_properties,
              "vkGetPhysicalDeviceFormatProperties");
  SUN_VK_LOAD(context, get_physical_device_memory_properties,
              "vkGetPhysicalDeviceMemoryProperties");
  SUN_VK_LOAD(context, create_device, "vkCreateDevice");
  return 1;
}

static int sun_vk_load_device_procs(SunVkContext *context) {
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
                                  SunVkTarget *target,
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
  viewport.width = (float) target->width;
  viewport.height = (float) target->height;
  viewport.minDepth = 0.0f;
  viewport.maxDepth = 1.0f;
  VkRect2D scissor;
  memset(&scissor, 0, sizeof(scissor));
  scissor.extent.width = (uint32_t) target->width;
  scissor.extent.height = (uint32_t) target->height;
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
  pipeline_info.renderPass = target->render_pass;
  pipeline_info.subpass = 0;
  if (context->api.create_graphics_pipelines(context->device, 0, 1,
                                             &pipeline_info, NULL,
                                             out_pipeline) != VK_SUCCESS) {
    return 0;
  }
  return 1;
}

static int sun_vk_create_context(SunVkContext **out, int *status) {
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
  VkResult instance_result =
    context->api.create_instance(&instance_info, NULL, &context->instance);
  if (instance_result != VK_SUCCESS) {
    char message[128];
    snprintf(message, sizeof(message),
             "Vulkan instance creation failed (VkResult %d); no usable "
             "physical device",
             (int) instance_result);
    sun_vk_copy_info(context, message);
    *status = SUN_VK_NO_PHYSICAL_DEVICE;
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
  if (context->api.create_device(context->physical_device, &device_info, NULL,
                                 &context->device) != VK_SUCCESS) {
    sun_vk_copy_info(context, "Vulkan device creation failed");
    *status = SUN_VK_INIT_FAILED;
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
                            &context->composite_shader)) {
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
  (void) layer_bytes;
  if (context == NULL || width <= 0 || height <= 0 || output == NULL ||
      output_bytes <= 0) {
    return 0;
  }
  uint64_t required_output = (uint64_t) width * (uint64_t) height * 4u;
  if (required_output > (uint64_t) output_bytes) {
    return 0;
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
  // Visual items use pipeline 0; proof-only texture upload items use pipeline
  // 2 (image) and pipeline 3 (composite). Any other pipeline or owner scope is
  // outside this offscreen pass and must be rejected instead of dropped.
  for (int32_t index = 0; index < item_count; index++) {
    const uint8_t *item = items + index * SUN_VK_ITEM_BYTES;
    int32_t pipeline = sun_vk_read_i32(item, 24);
    int32_t owner = sun_vk_read_i32(item, 32);
    // The main pass tags its visual items with owner -1; proof-only callers
    // may use 0. Any other owner belongs to a layer/filter composite and is
    // not handled by this first, visual-only pass.
    if ((pipeline != 0 && pipeline != 2 && pipeline != 3) ||
        (owner != -1 && owner != 0)) {
      return 0;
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
  int32_t needs_texture = has_image_item || has_composite_item;
  if (needs_texture) {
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
  if (!sun_vk_create_pipeline(context, &target, context->visual_shader,
                              &target.pipeline) ||
      (has_image_item &&
       !sun_vk_create_pipeline(context, &target, context->image_shader,
                               &target.image_pipeline)) ||
      (has_composite_item &&
       !sun_vk_create_pipeline(context, &target, context->composite_shader,
                               &target.composite_pipeline))) {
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
  if (needs_texture &&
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
  if (needs_texture) {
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
      if (pipeline_mode == 2) {
        item_pipeline = target.image_pipeline;
      } else if (pipeline_mode == 3) {
        item_pipeline = target.composite_pipeline;
      }
      context->api.cmd_bind_pipeline(command_buffer,
                                     VK_PIPELINE_BIND_POINT_GRAPHICS,
                                     item_pipeline);
      if (needs_texture) {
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
void moui_vulkan_context_release(uint64_t handle) {
  sun_vk_destroy_context((SunVkContext *) (uintptr_t) handle);
}
