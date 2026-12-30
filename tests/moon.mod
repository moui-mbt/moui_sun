name = "wzzc-dev/moui_sun_tests"

version = "0.1.0"

preferred_target = "native"

import {
  "wzzc-dev/moui@0.11.3",
  "wzzc-dev/moui_sun@0.12.0",
  "wzzc-dev/moui_sun_renderer@0.12.0",
  "mizchi/pixelmatch@0.6.2",
  "moonbitlang/x@0.5.6",
}

repository = "https://github.com/moui-mbt/moui_sun.git"

license = "Apache-2.0"

description = "Sun renderer golden, visual-matrix, and host smoke tests for the external Sun lab"

options(
  "--moonbit-unstable-prebuild": "build.mbtx",
)
