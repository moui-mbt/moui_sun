// Browser/Node runtime for the MoonBit Sun wasm-gc CPU presenter.
//
// wasm-gc strings and byte arrays are GC references, not linear-memory
// addresses, so the ABI deliberately uses scalar bridge calls:
//   - strings are appended code unit by code unit into JS-side handles;
//   - RGBA and asset bytes move in 32-bit words.
// Assets must be registered before the module starts because Sun's
// `AssetSource` contract is synchronous.

const encodeString = value => `${value ?? ""}`;

export function createSunWebImports(options = {}) {
  const canvasById = new Map();
  const stringHandles = new Map();
  const assets = new Map();
  let nextHandle = 1;

  const stringValue = handle => {
    if (typeof handle === "number") {
      return stringHandles.get(handle)?.value ?? "";
    }
    return encodeString(handle?.value);
  };

  const createStringHandle = value => {
    const id = nextHandle++;
    stringHandles.set(id, { value: encodeString(value) });
    return id;
  };

  const normalizeBytes = value => {
    if (value instanceof Uint8Array) {
      return value;
    }
    if (value instanceof ArrayBuffer) {
      return new Uint8Array(value);
    }
    if (Array.isArray(value)) {
      return Uint8Array.from(value);
    }
    return Uint8Array.from(value ?? []);
  };

  const registerAsset = (key, value) => {
    assets.set(encodeString(key), normalizeBytes(value));
  };

  const createCanvas = (id, width, height) => {
    if (options.createCanvas) {
      return options.createCanvas(id, width, height);
    }
    if (typeof document !== "undefined") {
      let canvas = document.getElementById(id);
      if (!(canvas instanceof HTMLCanvasElement)) {
        canvas = document.createElement("canvas");
        canvas.id = id;
        canvas.style.display = "block";
        document.body.appendChild(canvas);
      }
      canvas.width = Math.max(1, width | 0);
      canvas.height = Math.max(1, height | 0);
      canvasById.set(id, canvas);
      return canvas;
    }
    const canvas = {
      id,
      width: Math.max(1, width | 0),
      height: Math.max(1, height | 0),
      frameCount: 0,
      lastFrame: null,
      sunFakeCanvas: true,
    };
    canvasById.set(id, canvas);
    return canvas;
  };

  const api = {
    begin_string() {
      return createStringHandle("");
    },
    string_append_char(handle, ch) {
      const entry = stringHandles.get(handle);
      if (entry) {
        entry.value += String.fromCodePoint(Number(ch));
      }
    },
    finish_string(handle) {
      return handle;
    },

    create_canvas(idHandle, width, height) {
      return createCanvas(stringValue(idHandle), width | 0, height | 0);
    },
    canvas_is_valid(canvas) {
      return Boolean(canvas);
    },
    resize_canvas(canvas, width, height) {
      if (!canvas) return;
      canvas.width = Math.max(1, width | 0);
      canvas.height = Math.max(1, height | 0);
    },
    begin_frame(canvas, width, height) {
      return {
        canvas,
        width: Math.max(1, width | 0),
        height: Math.max(1, height | 0),
        data: new Uint8ClampedArray(
          Math.max(1, width | 0) * Math.max(1, height | 0) * 4,
        ),
      };
    },
    frame_write_word(frame, byteOffset, word) {
      if (!frame || byteOffset < 0 || byteOffset + 4 > frame.data.length) {
        return;
      }
      const value = word >>> 0;
      frame.data[byteOffset] = value & 0xff;
      frame.data[byteOffset + 1] = (value >>> 8) & 0xff;
      frame.data[byteOffset + 2] = (value >>> 16) & 0xff;
      frame.data[byteOffset + 3] = (value >>> 24) & 0xff;
    },
    present_frame(frame) {
      const canvas = frame?.canvas;
      if (!canvas) return;
      if (typeof document !== "undefined" && typeof ImageData !== "undefined") {
        canvas.width = frame.width;
        canvas.height = frame.height;
        const context = canvas.getContext("2d");
        context.putImageData(
          new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height),
          0,
          0,
        );
      }
      canvas.lastFrame = frame.data;
      canvas.frameCount = (canvas.frameCount ?? 0) + 1;
    },

    asset_bridge_available() {
      return true;
    },
    asset_has(keyHandle) {
      return assets.has(stringValue(keyHandle));
    },
    asset_length(keyHandle) {
      return assets.get(stringValue(keyHandle))?.length ?? 0;
    },
    asset_read_word(keyHandle, byteOffset) {
      const data = assets.get(stringValue(keyHandle));
      if (!data || byteOffset < 0 || byteOffset >= data.length) {
        return 0;
      }
      return (
        (data[byteOffset] |
          ((data[byteOffset + 1] ?? 0) << 8) |
          ((data[byteOffset + 2] ?? 0) << 16) |
          ((data[byteOffset + 3] ?? 0) << 24)) >>>
        0
      );
    },
  };

  Object.defineProperties(api, {
    registerAsset: { value: registerAsset },
    getCanvas: {
      value: id => canvasById.get(encodeString(id)) ?? null,
    },
    canvases: { value: canvasById },
    assets: { value: assets },
  });
  return api;
}
