# MoUI Sun Renderer

Experimental MoonBit-native Sun renderer for `wzzc-dev/moui`. One public
provider, `raster()` with id `sun-raster`, selects between the all-platform
`moui_sun` CPU raster backend and the internal macOS `sun_metal` backend at
bind time. Metal is preferred only on macOS with a compatible native surface;
initialization or presentation failure falls back to CPU once, never per frame.

The provider and its release catalog live in the external
[MoUI-Sun lab](https://github.com/moui-mbt/moui_sun). The main MoUI repository
keeps `RendererFamily::Sun`, `RendererBackendKind::SunRasterNative`, the
`sun`/`sun-raster-native` labels, and the CLI's `--renderer sun` mapping. The
internal Metal backend is not a second MoUI provider and is not registered in
any composition root.
