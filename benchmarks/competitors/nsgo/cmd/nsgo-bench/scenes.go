package main

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/png"

	"github.com/nsgo-dev/nsgo/core"
)

const (
	sceneWidth  = 512
	sceneHeight = 512
)

func packed(r, g, b, a uint8) core.Color {
	return core.Color(uint32(r)<<24 | uint32(g)<<16 | uint32(b)<<8 | uint32(a))
}

func benchFont() core.Font {
	return core.Font{Family: "DejaVu Sans", Size: 32, Weight: core.FontWeightSemibold}
}

// sceneSpec describes one fixed NSGo port of a Sun cpu_bench scene.
// Exactness is per-scene: most ports reproduce the Sun geometry and colors
// through the public core.Drawing API; shadow omits the full-surface live
// blur-filter tail (see shadowCardsOnly).
type sceneSpec struct {
	id          string
	description string
	build       func(*core.Drawing)
	buildScoped func(*core.Scope, *core.Drawing)
}

func allScenes() []sceneSpec {
	return []sceneSpec{
		{id: "rect", description: "64-cell grid of opaque and translucent axis-aligned FillRect", build: buildRect},
		{id: "rounded", description: "36 rounded fills with mixed solid fills and outline rings", build: buildRounded},
		{id: "gradient", description: "four large diagonal linear-gradient rounded cards and eight bars", build: buildGradient},
		{id: "shadow-cards-only", description: "four rounded cards with SetShadow only; Sun live blur-filter tail unsupported", build: buildShadowCardsOnly},
		{id: "text", description: "eight 32 px text runs through Pango", build: buildText},
		{id: "image", description: "eight bilinear-scaled 64x64 PNG image draws (cover-cropped)", build: buildImage},
		{id: "clip", description: "four narrow clip bands over 72 oversized rounded rows", build: buildClip},
		{id: "transform", description: "scaled rounded grid plus two rotated linear-gradient cards", build: buildTransform},
		{id: "layer", description: "three full-surface offscreen layers with opacity, blends, gradients, and rounded content", buildScoped: buildLayerScene},
	}
}

func buildRect(d *core.Drawing) {
	d.SetFillColor(core.RGB(0xfcfcff))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	for row := 0; row < 8; row++ {
		for col := 0; col < 8; col++ {
			x, y := float32(8+64*col), float32(8+64*row)
			if (row+col)%3 == 0 {
				d.SetFillColor(core.RGBA(0x2e6bdb, 0.72))
			} else {
				d.SetFillColor(core.RGBA(0xeb8529, 1.0))
			}
			d.FillRect(x, y, 56, 56)
		}
	}
}

func buildRounded(d *core.Drawing) {
	d.SetFillColor(core.RGBA(0xf2f5fa, 1.0))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	for row := 0; row < 6; row++ {
		for col := 0; col < 6; col++ {
			x, y := float32(10+82*col), float32(10+82*row)
			radius := float32(10 + 4*((row+col)%4))
			if (row+col)%2 == 0 {
				d.SetFillColor(core.RGBA(0xdb453d, 0.85))
			} else {
				d.SetFillColor(core.RGBA(0x26a657, 0.9))
			}
			d.BeginPath().RoundRect(x, y, 74, 74, radius).Fill()
			if (row+col)%4 == 0 {
				d.SetStrokeColor(core.RGBA(0x1f2e52, 0.8))
				d.SetLineWidth(2)
				d.BeginPath().RoundRect(x, y, 74, 74, radius).Stroke()
			}
		}
	}
}

func buildGradient(d *core.Drawing) {
	d.SetFillColor(core.RGBA(0xfafafa, 1.0))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	for row := 0; row < 2; row++ {
		for col := 0; col < 2; col++ {
			x, y := float32(8+250*col), float32(8+250*row)
			g := core.CanvasLinear(x, y, x+244, y+244,
				core.GradientStop{Offset: 0, Color: core.RGBA(0xfabc2e, 1.0)},
				core.GradientStop{Offset: 1, Color: core.RGBA(0x9c26ad, 1.0)},
			)
			d.SetFillGradient(g)
			d.BeginPath().RoundRect(x, y, 244, 244, 42).Fill()
		}
	}
	for i := 0; i < 8; i++ {
		x, y := float32(18), float32(18+60*i)
		g := core.CanvasLinear(x, y, x+476, y,
			core.GradientStop{Offset: 0, Color: core.RGBA(0x297db8, 1.0)},
			core.GradientStop{Offset: 1, Color: core.RGBA(0xe65a32, 1.0)},
		)
		d.SetFillGradient(g)
		d.BeginPath().RoundRect(x, y, 476, 18, 9).Fill()
	}
}

func buildShadowCardsOnly(d *core.Drawing) {
	d.SetFillColor(core.RGBA(0xf2f2f5, 1.0))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	for i := 0; i < 4; i++ {
		x, y := float32(22+238*(i%2)), float32(22+238*(i/2))
		d.SetShadow(packed(0, 0, 0, 89), 0, 8, 14)
		d.SetFillColor(core.RGB(0xffffff))
		d.BeginPath().RoundRect(x, y, 210, 210, 22).Fill()
	}
}

func buildText(d *core.Drawing) {
	d.SetFillColor(core.RGB(0xffffff))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	d.SetFillColor(packed(20, 26, 41, 255))
	lines := []string{
		"Sun CPU raster",
		"deterministic geometry",
		"512 x 512 benchmark",
		"rounded coverage",
		"gradient sampling",
		"layer compositing",
		"clip and transform",
		"golden pixels stay fixed",
	}
	for i, line := range lines {
		d.FillText(line, 16, float32(8+61*i+32), benchFont())
	}
}

func buildImage(d *core.Drawing) {
	d.SetFillColor(core.RGBA(0xf0f2f7, 1.0))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	pix := image.NewRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			c := color.RGBA{32, 96, 210, 255}
			if (x/8+y/8)%2 == 1 {
				c = color.RGBA{236, 244, 255, 255}
			}
			pix.SetRGBA(x, y, c)
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, pix); err != nil {
		panic(fmt.Sprintf("image scene: encode source PNG: %v", err))
	}
	src := core.ImageSource{Data: buf.Bytes(), Size: core.Size{Width: 64, Height: 64}}
	for row := 0; row < 2; row++ {
		for col := 0; col < 4; col++ {
			x, y := float32(8+124*col), float32(40+206*row)
			d.Save().SetAlpha(0.95)
			d.DrawImageFrom(src, 10.666667, 0, 42.666667, 64, x, y, 120, 180)
			d.Restore()
		}
	}
}

func buildClip(d *core.Drawing) {
	d.SetFillColor(core.RGBA(0xf5f7fc, 1.0))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	for band := 0; band < 4; band++ {
		x := float32(8 + 124*band)
		d.Save()
		d.BeginPath().Rect(x, 8, 116, 496).Clip()
		d.SetFillColor(core.RGBA(0x3379cc, 0.75))
		for row := 0; row < 18; row++ {
			rowY := float32(12 + 28*row)
			d.BeginPath().RoundRect(x-24, rowY, 164, 22, 11).Fill()
		}
		d.Restore()
	}
}

func buildTransform(d *core.Drawing) {
	d.SetFillColor(core.RGBA(0xf7f7fa, 1.0))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	d.Save()
	d.SetTransform(1, 0, 0, 1, 0, 0)
	for row := 0; row < 3; row++ {
		for col := 0; col < 3; col++ {
			x, y := float32(10+166*col), float32(10+166*row)
			d.SetFillColor(core.RGBA(0x3d944d, 0.8))
			d.BeginPath().RoundRect(x, y, 150, 150, 26).Fill()
		}
	}
	// Identity-transform round-trip keeps the Save/Restore pairing explicit
	// while matching Sun's scale(1, 1) PushTransform/PopTransform pair.
	d.Restore()
	d.Save()
	d.SetTransform(0.82, 0.28, -0.28, 0.82, 256, 256)
	for i := 0; i < 2; i++ {
		x := float32(-140 + 150*i)
		g := core.CanvasLinear(x, -110, x+110, 0,
			core.GradientStop{Offset: 0, Color: core.RGBA(0xf3991a, 1.0)},
			core.GradientStop{Offset: 1, Color: core.RGBA(0x801a99, 1.0)},
		)
		d.SetFillGradient(g)
		d.BeginPath().RoundRect(x, -110, 110, 110, 22).Fill()
	}
	d.Restore()
}

func buildLayerScene(scope *core.Scope, d *core.Drawing) {
	d.SetFillColor(core.RGBA(0xedeef2, 1))
	d.FillRect(0, 0, sceneWidth, sceneHeight)
	modes := []core.CompositeOp{core.CompositeSourceOver, core.CompositeMultiply, core.CompositeScreen}
	for i := 0; i < 3; i++ {
		y := float32(60 + 70*i)
		x := float32(40 + 120*i)
		layer := scope.NewOffscreenImage(core.Size{Width: sceneWidth, Height: sceneHeight}, 1, func(ld *core.Drawing) {
			g := core.CanvasLinear(x, y, x+260, y+230,
				core.GradientStop{Offset: 0, Color: core.RGBA(0x33a6d9, 1)},
				core.GradientStop{Offset: 1, Color: core.RGBA(0xd94059, 1)},
			)
			ld.SetFillGradient(g)
			ld.BeginPath().RoundRect(x, y, 260, 230, 32).Fill()
			ld.SetFillColor(core.RGBA(0xffffff, 0.55))
			ld.BeginPath().RoundRect(x+30, y+40, 180, 90, 20).Fill()
		})
		d.Save().SetAlpha(0.7).SetComposite(modes[i])
		d.DrawImageIn(layer.Source(), 0, 0, sceneWidth, sceneHeight)
		d.Restore()
		layer.Release()
	}
}
