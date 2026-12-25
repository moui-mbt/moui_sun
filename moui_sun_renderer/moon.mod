name = "wzzc-dev/moui_sun_renderer"

version = "0.12.0"

preferred_target = "native"

supported_targets = "+native+wasm-gc"

import {
  "wzzc-dev/moui@0.11.3",
  "wzzc-dev/moui_sun@0.12.0",
  "mizchi/image@0.5.0",
  "moonbitlang/x@0.5.6",
}

options(
  "--moonbit-unstable-prebuild": "build.mbtx",
)

readme = "README.mbt.md"

repository = "https://github.com/moui-mbt/moui_sun.git"

license = "Apache-2.0"

keywords = [ "moui", "renderer", "cpu-raster", "experimental" ]

description = "Experimental Sun CPU raster renderer provider for MoUI"
