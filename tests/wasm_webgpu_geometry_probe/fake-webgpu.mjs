import { buildCpuReferenceFixture } from "./geometry-fixture.mjs";

const hasFailure = (failures, stage, mode) => {
  const value = failures?.[stage];
  if (Array.isArray(value)) return value.includes(mode);
  return value === mode || value === true;
};

const errorText = message => new Error(message);

export function createFakeDomCanvas(failures = {}) {
  const counters = {
    putImageDataCalls: 0,
    getImageDataCalls: 0,
  };
  let context = null;
  const canvas = {
    id: "sun-wasm-webgpu-geometry",
    width: 0,
    height: 0,
    domCanvas: true,
    frameCount: 0,
    lastFrame: null,
    fakeCanvas: false,
    counters,
    getImageData(x, y, width, height) {
      if (!context?.getImageData) return null;
      return context.getImageData(x, y, width, height);
    },
  };
  if (hasFailure(failures, "present", "getContextMissing")) {
    delete canvas.getContext;
  } else {
    canvas.getContext = type => {
      if (type !== "2d") return null;
      if (hasFailure(failures, "present", "getContextThrow")) {
        throw errorText("fake canvas getContext threw");
      }
      if (hasFailure(failures, "present", "contextNull")) return null;
      if (context) return context;
      context = {
        canvas,
        putImageData: hasFailure(failures, "present", "putImageDataMissing")
          ? undefined
          : (imageData, x, y) => {
              if (hasFailure(failures, "present", "putImageDataThrow")) {
                throw errorText("fake canvas putImageData threw");
              }
              counters.putImageDataCalls += 1;
            },
        getImageData(x, y, width, height) {
          counters.getImageDataCalls += 1;
          const data = canvas.lastFrame ?? new Uint8ClampedArray(width * height * 4);
          const copy = new Uint8ClampedArray(width * height * 4);
          for (let row = 0; row < height; row += 1) {
            const sourceOffset = ((y + row) * canvas.width + x) * 4;
            const targetOffset = row * width * 4;
            copy.set(
              data.subarray(sourceOffset, sourceOffset + width * 4),
              targetOffset,
            );
          }
          return { data: copy, width, height };
        },
      };
      if (hasFailure(failures, "present", "putImageDataMissing")) {
        delete context.putImageData;
      }
      return context;
    };
  }
  return canvas;
}

export function createFakeWebGpu(options = {}) {
  const failures = options.failures ?? {};
  const fixture = options.readbackBytes
    ? Uint8Array.from(options.readbackBytes)
    : buildCpuReferenceFixture().bytes;
  const canvas = options.canvas ?? createFakeDomCanvas(failures);
  const counters = {
    requestAdapterCalls: 0,
    requestDeviceCalls: 0,
    createBufferCalls: 0,
    writeBufferCalls: 0,
    createTextureCalls: 0,
    createShaderModuleCalls: 0,
    createRenderPipelineCalls: 0,
    createCommandEncoderCalls: 0,
    renderPasses: 0,
    drawIndexedCalls: 0,
    copyTextureToBufferCalls: 0,
    finishCalls: 0,
    submitCalls: 0,
    mapAsyncCalls: 0,
    getMappedRangeCalls: 0,
    unmapCalls: 0,
    putImageDataCalls: 0,
    destroyCalls: 0,
  };
  const objects = {
    buffers: [],
    textures: [],
    pipelines: [],
    shaderModules: [],
    devices: [],
    samplers: [],
    bindGroups: [],
  };
  const writes = [];
  const draws = [];
  const copies = [];
  const uploads = [];
  const errorScopes = [];
  let errorScopeIndex = 0;
  let adapterCalls = 0;
  let currentScopeStage = null;

  const scopeStages = options.scopeStages ?? ["pipeline", "draw", "copy"];
  const scopeStageForIndex = index =>
    scopeStages[index] ?? scopeStages[scopeStages.length - 1] ?? "pipeline";

  const destroyObject = object => {
    if (!object || typeof object.destroy !== "function") return false;
    if (
      hasFailure(failures, "cleanup", "throwAll") ||
      hasFailure(
        failures,
        "cleanup",
        object.label?.includes("readback") ? "throwReadback" : "throwObject",
      )
    ) {
      throw errorText(`fake destroy failed for ${object.label ?? "object"}`);
    }
    object.destroyed = true;
    counters.destroyCalls += 1;
    return true;
  };

  const createBufferObject = descriptor => {
    const readback = descriptor.label?.includes("readback");
    const object = {
      kind: "buffer",
      label: descriptor.label,
      size: descriptor.size,
      usage: descriptor.usage,
      destroyed: false,
      mapped: false,
      mappedRange: null,
      writtenBytes: new Uint8Array(descriptor.size),
      mappedBytes: readback ? Uint8Array.from(fixture) : null,
      destroy() {
        destroyObject(object);
      },
    };
    if (readback) {
      if (hasFailure(failures, "map", "mapMissing")) {
        delete object.mapAsync;
      } else {
        object.mapAsync = (mode, offset, size) => {
          counters.mapAsyncCalls += 1;
          if (hasFailure(failures, "map", "mapThrow")) {
            throw errorText("fake mapAsync threw");
          }
          if (hasFailure(failures, "map", "mapReject")) {
            return Promise.reject(errorText("fake mapAsync rejected"));
          }
          if (mode !== 1 || offset !== 0 || size !== fixture.length) {
            return Promise.reject(errorText("fake mapAsync arguments mismatch"));
          }
          object.mapped = true;
          return Promise.resolve();
        };
      }
    }
    object.getMappedRange = hasFailure(failures, "readback", "getMappedRangeMissing")
      ? undefined
      : (offset = 0, size = object.size) => {
          counters.getMappedRangeCalls += 1;
          if (hasFailure(failures, "readback", "getMappedRangeThrow")) {
            throw errorText("fake getMappedRange threw");
          }
          if (hasFailure(failures, "readback", "getMappedRangeNull")) {
            return null;
          }
          const source = object.mappedBytes ?? new Uint8Array(object.size);
          if (hasFailure(failures, "readback", "shortRange")) {
            return source.subarray(offset, offset + Math.max(0, size - 4));
          }
          return source.subarray(offset, offset + size);
        };
    object.unmap = hasFailure(failures, "map", "unmapMissing")
      ? undefined
      : () => {
          counters.unmapCalls += 1;
          object.mapped = false;
          if (hasFailure(failures, "readback", "unmapThrow")) {
            throw errorText("fake unmap threw");
          }
        };
    return object;
  };

  const adapterInfo = {
    vendor: "google",
    architecture: "swiftshader",
    device: "",
    description: "SwiftShader Vulkan software adapter",
    subgroupMinSize: 4,
    subgroupMaxSize: 4,
    isFallbackAdapter: true,
    ...(options.adapterInfo ?? {}),
  };

  const adapter = {
    info: adapterInfo,
    isFallbackAdapter: true,
    features: ["shader-f16"],
    limits: { maxTextureDimension2D: 8192 },
    async requestDevice() {
      counters.requestDeviceCalls += 1;
      if (hasFailure(failures, "requestDevice", "throw")) {
        throw errorText("fake requestDevice threw");
      }
      if (hasFailure(failures, "requestDevice", "null")) return null;
      const device = createDevice();
      if (hasFailure(failures, "requestDevice", "noQueue")) delete device.queue;
      return device;
    },
  };

  const queue = {
    writeBuffer(buffer, offset, data) {
      counters.writeBufferCalls += 1;
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      const label = buffer?.label ?? "";
      if (
        hasFailure(failures, "buffer", "writeVertex") &&
        label.includes("vertices")
      ) {
        throw errorText("fake queue.writeBuffer threw for vertex buffer");
      }
      if (
        hasFailure(failures, "buffer", "writeIndex") &&
        label.includes("indices")
      ) {
        throw errorText("fake queue.writeBuffer threw for index buffer");
      }
      if (hasFailure(failures, "buffer", "writeBuffer")) {
        throw errorText("fake queue.writeBuffer threw");
      }
      writes.push({ label, offset, bytes: Uint8Array.from(bytes) });
      if (buffer?.writtenBytes && offset + bytes.length <= buffer.writtenBytes.length) {
        buffer.writtenBytes.set(bytes, offset);
      }
    },
    writeTexture(destination, data, copyLayout, copySize) {
      counters.writeTextureCalls = (counters.writeTextureCalls ?? 0) + 1;
      if (hasFailure(failures, "textureUpload", "writeTextureThrow")) {
        throw errorText("fake queue.writeTexture threw");
      }
      if (hasFailure(failures, "textureUpload", "writeTextureNull")) {
        return null;
      }
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      uploads.push({
        textureLabel: destination?.texture?.label ?? "",
        bytes: Uint8Array.from(bytes),
        mipLevel: destination?.mipLevel ?? null,
        origin: destination?.origin ? [...destination.origin] : null,
        offset: copyLayout?.offset ?? null,
        bytesPerRow: copyLayout?.bytesPerRow ?? null,
        rowsPerImage: copyLayout?.rowsPerImage ?? null,
        copySize: copySize ? [...copySize] : null,
      });
      counters.textureUploadCalls = (counters.textureUploadCalls ?? 0) + 1;
    },
    onSubmittedWorkDone() {
      if (hasFailure(failures, "queue", "workDoneReject")) {
        return Promise.reject(errorText("fake onSubmittedWorkDone rejected"));
      }
      return Promise.resolve();
    },
  };
  if (hasFailure(failures, "textureUpload", "writeTextureMissing")) {
    delete queue.writeTexture;
  }
  if (!hasFailure(failures, "queue", "submitMissing")) {
    queue.submit = commandBuffers => {
      counters.submitCalls += 1;
      if (hasFailure(failures, "queue", "submitThrow")) {
        throw errorText("fake queue.submit threw");
      }
      if (!Array.isArray(commandBuffers) || commandBuffers.length !== 1) {
        throw errorText("fake queue.submit expected one command buffer");
      }
    };
  }

  const popScope = stage => {
    if (hasFailure(failures, stage, "popThrow")) {
      throw errorText(`fake popErrorScope threw for ${stage}`);
    }
    if (hasFailure(failures, stage, "popReject")) {
      return Promise.reject(errorText(`fake ${stage} error scope rejected`));
    }
    if (hasFailure(failures, stage, "validationError")) {
      return Promise.resolve(errorText(`fake ${stage} validation error`));
    }
    if (hasFailure(failures, stage, "popReturnString")) {
      return Promise.resolve("fake validation message");
    }
    return Promise.resolve(null);
  };

  const createDevice = () => {
    const device = {
      label: "fake-device",
      queue,
      destroyed: false,
      pushErrorScope(scope) {
        if (scope !== "validation") {
          throw errorText(`fake pushErrorScope unexpected scope ${scope}`);
        }
        errorScopeIndex += 1;
        currentScopeStage = scopeStageForIndex(errorScopeIndex - 1);
        if (hasFailure(failures, currentScopeStage, "pushThrow")) {
          throw errorText(
            `fake ${currentScopeStage} error scope push threw`,
          );
        }
        errorScopes.push(currentScopeStage);
        return undefined;
      },
      popErrorScope() {
        const stage = currentScopeStage ?? scopeStageForIndex(errorScopeIndex - 1);
        return popScope(stage);
      },
      destroy() {
        destroyObject({ label: "fake-device", destroy: () => {} });
        device.destroyed = true;
      },
    };
    if (hasFailure(failures, "pipeline", "errorScopeMissing")) {
      delete device.pushErrorScope;
      delete device.popErrorScope;
    }
    if (!hasFailure(failures, "buffer", "missingCreate")) {
      device.createBuffer = descriptor => {
        counters.createBufferCalls += 1;
        const modeFor = label => {
          if (label.includes("vertices")) return "vertex";
          if (label.includes("indices")) return "index";
          if (label.includes("readback")) return "readback";
          return "buffer";
        };
        const mode = modeFor(descriptor.label ?? "");
        if (hasFailure(failures, "buffer", `${mode}Throw`)) {
          throw errorText(`fake createBuffer threw for ${descriptor.label}`);
        }
        if (hasFailure(failures, "buffer", `${mode}Null`)) return null;
        const buffer = createBufferObject(descriptor);
        objects.buffers.push(buffer);
        return buffer;
      };
    }
    if (!hasFailure(failures, "texture", "missingCreate")) {
      device.createTexture = descriptor => {
        counters.createTextureCalls += 1;
        if (hasFailure(failures, "texture", "createThrow")) {
          throw errorText("fake createTexture threw");
        }
        if (hasFailure(failures, "texture", "createNull")) return null;
        const texture = {
          kind: "texture",
          label: descriptor.label,
          size: [...descriptor.size],
          format: descriptor.format,
          usage: descriptor.usage,
          destroyed: false,
          createView() {
            return { kind: "textureView", texture };
          },
          destroy() {
            destroyObject(texture);
          },
        };
        objects.textures.push(texture);
        return texture;
      };
    }
    if (!hasFailure(failures, "shader", "missingCreate")) {
      device.createShaderModule = descriptor => {
        counters.createShaderModuleCalls += 1;
        if (hasFailure(failures, "shader", "createThrow")) {
          throw errorText("fake createShaderModule threw");
        }
        if (hasFailure(failures, "shader", "createNull")) return null;
        const module = {
          kind: "shaderModule",
          label: descriptor.label,
          code: descriptor.code,
          usedByPipeline: false,
        };
        if (!hasFailure(failures, "shader", "missingCompilationInfo")) {
          module.getCompilationInfo = () => {
            if (hasFailure(failures, "shader", "compilationInfoThrow")) {
              throw errorText("fake getCompilationInfo threw");
            }
            if (hasFailure(failures, "shader", "compilationInfoReject")) {
              return Promise.reject(errorText("fake getCompilationInfo rejected"));
            }
            if (hasFailure(failures, "shader", "compilationInfoBad")) {
              return Promise.resolve({ messages: null });
            }
            if (hasFailure(failures, "shader", "compileError")) {
              return Promise.resolve({
                messages: [{ type: "error", message: "fake WGSL compile error" }],
              });
            }
            return Promise.resolve({ messages: [] });
          };
        }
        objects.shaderModules.push(module);
        return module;
      };
    }
    if (!hasFailure(failures, "pipeline", "missingCreate")) {
      device.createRenderPipeline = descriptor => {
        counters.createRenderPipelineCalls += 1;
        if (hasFailure(failures, "pipeline", "createThrow")) {
          throw errorText("fake createRenderPipeline threw");
        }
        if (hasFailure(failures, "pipeline", "createNull")) return null;
        const pipeline = {
          kind: "renderPipeline",
          label: descriptor.label,
          descriptor,
        };
        pipeline.getBindGroupLayout = groupIndex => {
          if (hasFailure(failures, "bindGroup", "layoutMissing")) {
            return undefined;
          }
          if (hasFailure(failures, "bindGroup", "layoutThrow")) {
            throw errorText("fake getBindGroupLayout threw");
          }
          if (hasFailure(failures, "bindGroup", "layoutNull")) {
            return null;
          }
          return {
            kind: "bindGroupLayout",
            pipelineLabel: descriptor.label,
            groupIndex,
          };
        };
        descriptor.vertex?.module && (descriptor.vertex.module.usedByPipeline = true);
        descriptor.fragment?.module &&
          (descriptor.fragment.module.usedByPipeline = true);
        objects.pipelines.push(pipeline);
        return pipeline;
      };
    }
    if (!hasFailure(failures, "sampler", "missingCreate")) {
      device.createSampler = descriptor => {
        counters.createSamplerCalls = (counters.createSamplerCalls ?? 0) + 1;
        if (hasFailure(failures, "sampler", "createThrow")) {
          throw errorText("fake createSampler threw");
        }
        if (hasFailure(failures, "sampler", "createNull")) return null;
        const sampler = {
          kind: "sampler",
          label: descriptor?.label,
          descriptor: { ...(descriptor ?? {}) },
        };
        objects.samplers.push(sampler);
        return sampler;
      };
    }
    if (!hasFailure(failures, "bindGroup", "missingCreate")) {
      device.createBindGroup = descriptor => {
        counters.createBindGroupCalls =
          (counters.createBindGroupCalls ?? 0) + 1;
        if (hasFailure(failures, "bindGroup", "createThrow")) {
          throw errorText("fake createBindGroup threw");
        }
        if (hasFailure(failures, "bindGroup", "createNull")) return null;
        const bindGroup = {
          kind: "bindGroup",
          label: descriptor?.label,
          layout: descriptor?.layout,
          entries: (descriptor?.entries ?? []).map(entry => ({
            binding: entry.binding,
            resource: entry.resource,
          })),
        };
        objects.bindGroups.push(bindGroup);
        return bindGroup;
      };
    }
    if (
      !hasFailure(failures, "draw", "missingEncoder") &&
      !hasFailure(failures, "imageDraw", "missingEncoder")
    ) {
      device.createCommandEncoder = descriptor => {
        counters.createCommandEncoderCalls += 1;
        if (
          hasFailure(failures, "draw", "encoderThrow") ||
          hasFailure(failures, "imageDraw", "encoderThrow")
        ) {
          throw errorText("fake createCommandEncoder threw");
        }
        if (
          hasFailure(failures, "draw", "encoderNull") ||
          hasFailure(failures, "imageDraw", "encoderNull")
        ) {
          return null;
        }
        const encoder = {
          label: descriptor?.label,
          beginRenderPass(passDescriptor) {
            if (
              hasFailure(failures, "draw", "beginRenderPassNull") ||
              hasFailure(failures, "imageDraw", "beginRenderPassNull")
            ) {
              return null;
            }
            if (
              hasFailure(failures, "draw", "beginRenderPassThrow") ||
              hasFailure(failures, "imageDraw", "beginRenderPassThrow")
            ) {
              throw errorText("fake beginRenderPass threw");
            }
            counters.renderPasses += 1;
            const renderPass = {
              setPipeline(pipeline) {
                if (
                  hasFailure(failures, "draw", "setPipelineThrow") ||
                  hasFailure(failures, "imageDraw", "setPipelineThrow")
                ) {
                  throw errorText("fake setPipeline threw");
                }
                renderPass.pipeline = pipeline;
              },
              setBindGroup(slot, bindGroup) {
                if (
                  hasFailure(failures, "draw", "setBindGroupThrow") ||
                  hasFailure(failures, "imageDraw", "setBindGroupThrow")
                ) {
                  throw errorText("fake setBindGroup threw");
                }
                counters.setBindGroupCalls =
                  (counters.setBindGroupCalls ?? 0) + 1;
                renderPass.bindGroupSlot = slot;
                renderPass.bindGroup = bindGroup;
              },
              setVertexBuffer(slot, buffer) {
                if (
                  hasFailure(failures, "draw", "setVertexBufferThrow") ||
                  hasFailure(failures, "imageDraw", "setVertexBufferThrow")
                ) {
                  throw errorText("fake setVertexBuffer threw");
                }
                renderPass.vertexSlot = slot;
                renderPass.vertexBuffer = buffer;
              },
              setIndexBuffer(buffer, format) {
                if (
                  hasFailure(failures, "draw", "setIndexBufferThrow") ||
                  hasFailure(failures, "imageDraw", "setIndexBufferThrow")
                ) {
                  throw errorText("fake setIndexBuffer threw");
                }
                renderPass.indexBuffer = buffer;
                renderPass.indexFormat = format;
              },
              drawIndexed(indexCount, instanceCount, firstIndex, baseVertex) {
                if (
                  hasFailure(failures, "draw", "drawThrow") ||
                  hasFailure(failures, "imageDraw", "drawThrow")
                ) {
                  throw errorText("fake drawIndexed threw");
                }
                counters.drawIndexedCalls += 1;
                drawRecord = {
                  indexCount,
                  instanceCount,
                  firstIndex,
                  baseVertex,
                  passDescriptor,
                };
                draws.push(drawRecord);
              },
              end() {
                if (
                  hasFailure(failures, "draw", "endThrow") ||
                  hasFailure(failures, "imageDraw", "endThrow")
                ) {
                  throw errorText("fake renderPass.end threw");
                }
                renderPass.ended = true;
              },
            };
            if (
              hasFailure(failures, "draw", "setBindGroupMissing") ||
              hasFailure(failures, "imageDraw", "setBindGroupMissing")
            ) {
              delete renderPass.setBindGroup;
            }
            let drawRecord = null;
            return renderPass;
          },
          copyTextureToBuffer(source, destination, copySize) {
            counters.copyTextureToBufferCalls += 1;
            if (hasFailure(failures, "copy", "copyThrow")) {
              throw errorText("fake copyTextureToBuffer threw");
            }
            copies.push({ source, destination, copySize });
            if (
              destination?.buffer &&
              destination.offset + destination.bytesPerRow * destination.rowsPerImage <=
                destination.buffer.size
            ) {
              destination.buffer.mappedBytes = Uint8Array.from(fixture);
            }
          },
          finish() {
            counters.finishCalls += 1;
            if (hasFailure(failures, "queue", "finishNull")) return null;
            if (hasFailure(failures, "queue", "finishThrow")) {
              throw errorText("fake encoder.finish threw");
            }
            return { kind: "commandEncoderResult", label: encoder.label };
          },
        };
        return encoder;
      };
    }
    objects.devices.push(device);
    return device;
  };

  const gpu = {
    async requestAdapter(descriptor) {
      counters.requestAdapterCalls += 1;
      adapterCalls += 1;
      if (hasFailure(failures, "requestAdapter", "throw")) {
        throw errorText("fake requestAdapter threw");
      }
      if (hasFailure(failures, "requestAdapter", "null")) return null;
      if (
        hasFailure(failures, "requestAdapter", "defaultThrow") &&
        adapterCalls === 1
      ) {
        throw errorText("fake default requestAdapter threw");
      }
      if (
        hasFailure(failures, "requestAdapter", "defaultNull") &&
        adapterCalls === 1
      ) {
        return null;
      }
      if (
        hasFailure(failures, "requestAdapter", "defaultNullLowThrow") &&
        descriptor?.powerPreference === "low-power"
      ) {
        throw errorText("fake low-power requestAdapter threw");
      }
      return adapter;
    },
  };

  return {
    gpu,
    adapter,
    canvas,
    counters,
    objects,
    writes,
    draws,
    copies,
    uploads,
    errorScopes,
    readbackFixture: fixture,
  };
}

export function createFakeFallbackRuntime(options = {}) {
  const fallbackCanvas = options.fallbackCanvas ?? createFakeDomCanvas();
  const createCanvas = options.createCanvas ?? (() => fallbackCanvas);
  return { fallbackCanvas, createCanvas };
}
