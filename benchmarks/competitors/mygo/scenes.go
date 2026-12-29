package main

import (
	"image"
	"image/color"

	"github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

const (
	sceneSize   = 512
	scaleFactor = 1
)

type coverageBounds struct {
	Min float64
	Max float64
}

type renderState struct {
	img            *image.RGBA
	acceleratedAll bool
	scaleAllOne    bool
	rootRect       ui.Rect
	childRect      ui.Rect
	painterCount   int
}

type benchScene struct {
	id               string
	description      string
	clear            ColorRGBA
	coverage         coverageBounds
	expectedPainters int
	parts            func() sceneParts
	controlParts     func() sceneParts
}

// render replays the scene through the full-pipeline ui.Render entry point.
func (scene benchScene) render() renderState {
	return renderParts(scene.parts())
}

// renderControl replays the scene's no-blur control through ui.Render.
func (scene benchScene) renderControl() renderState {
	return renderParts(scene.controlParts())
}

// controlFunc returns the no-blur control render function, or nil for
// scenes without one.
func (scene benchScene) controlFunc() func() renderState {
	if scene.controlParts == nil {
		return nil
	}
	return scene.renderControl
}

// buildPaired builds the scene once as a Tester. Only the initial
// construction lays out and paints; raster() calls after that rasterize
// the prebuilt display list.
func (scene benchScene) buildPaired() *pairedScene {
	return buildParts(scene.parts())
}

func newRenderState() renderState {
	return renderState{
		acceleratedAll: true,
		scaleAllOne:    true,
	}
}

func (state *renderState) observe(painter *ui.Painter, rect ui.Rect, root bool) {
	accelerated := painter.Accelerated()
	oneScale := painter.Scale() == scaleFactor
	if state.painterCount == 0 {
		state.acceleratedAll = accelerated
		state.scaleAllOne = oneScale
	} else {
		state.acceleratedAll = state.acceleratedAll && accelerated
		state.scaleAllOne = state.scaleAllOne && oneScale
	}
	state.painterCount++
	if root {
		state.rootRect = rect
	} else {
		state.childRect = rect
	}
}

// sceneParts is the paint definition of one scene: the clear colour, the
// root Painter draw, and the optional child element. Both entry points
// (ui.Render and ui.NewTester) build the identical tree from these parts,
// so a paired raster measurement paints exactly what the full-pipeline
// gate measured.
type sceneParts struct {
	clear style.Color
	draw  func(*ui.Painter, ui.Rect)
	child func(*renderState) ui.Element
}

// sceneView builds the public UI tree for one scene. It is shared by the
// full-pipeline render (ui.Render) and by the paired raster mode
// (ui.NewTester), so both paths paint exactly the same Painter commands.
func sceneView(clear style.Color, draw func(*ui.Painter, ui.Rect), child func(*renderState) ui.Element, state *renderState) func() {
	return func() {
		ui.Current().Root().Style(style.Background(style.Transparent))
		root := ui.Box().
			Style(style.Width(style.Fill), style.Height(style.Fill), style.Background(clear)).
			Draw(func(painter *ui.Painter, rect ui.Rect) {
				state.observe(painter, rect, true)
				draw(painter, rect)
			})
		if child != nil {
			root.Children(func() {
				child(state)
			})
		}
	}
}

func renderScene(clear style.Color, draw func(*ui.Painter, ui.Rect), child func(*renderState) ui.Element) renderState {
	state := newRenderState()
	state.img = ui.Render(sceneView(clear, draw, child, &state), sceneSize, sceneSize, scaleFactor)
	return state
}

func renderParts(parts sceneParts) renderState {
	return renderScene(parts.clear, parts.draw, parts.child)
}

func buildParts(parts sceneParts) *pairedScene {
	return buildPairedScene(parts.clear, parts.draw, parts.child)
}

// pairedScene holds one Tester whose frame has already been laid out and
// painted once. Paired timing calls only Tester.Image(), which rasterizes
// the prebuilt display list on the CPU and neither re-mounts, re-lays out,
// nor re-paints. The Tester is closed when the scene is released.
type pairedScene struct {
	tester *ui.Tester
	state  renderState
}

func buildPairedScene(clear style.Color, draw func(*ui.Painter, ui.Rect), child func(*renderState) ui.Element) *pairedScene {
	paired := &pairedScene{}
	tester := ui.NewTester(sceneView(clear, draw, child, &paired.state), float32(sceneSize), float32(sceneSize))
	paired.tester = tester
	paired.state.img = tester.Image()
	return paired
}

func (paired *pairedScene) raster() *image.RGBA {
	return paired.tester.Image()
}

func (paired *pairedScene) close() {
	if paired.tester != nil {
		paired.tester.Close()
		paired.tester = nil
	}
}

// renderState returns a snapshot of the observation made while the
// Tester's first frame was laid out and painted.
func (paired *pairedScene) observation() renderState {
	return paired.state
}

func rect(x, y, width, height float32) ui.Rect {
	return ui.Rect{X: x, Y: y, W: width, H: height}
}

func rgb(r, g, b uint8) style.Color {
	return style.RGB(r, g, b)
}

func rgba(r, g, b uint8, alpha float32) style.Color {
	return style.RGBA(r, g, b, alpha)
}

func linear(from, to style.Color, angle float32) ui.LinearGradient {
	return ui.LinearGradient{From: from, To: to, Angle: angle}
}

func rectParts(clear style.Color) sceneParts {
	return sceneParts{clear: clear, draw: func(painter *ui.Painter, _ ui.Rect) {
		for row := 0; row < 8; row++ {
			for column := 0; column < 8; column++ {
				x := float32(8 + column*64)
				y := float32(8 + row*64)
				if (row+column)%3 == 0 {
					painter.Fill(rect(x, y, 56, 56), rgba(46, 107, 219, 0.72), 0)
				} else {
					painter.Fill(rect(x, y, 56, 56), rgb(235, 133, 41), 0)
				}
			}
		}
	}}
}

func roundedParts(clear style.Color) sceneParts {
	return sceneParts{clear: clear, draw: func(painter *ui.Painter, _ ui.Rect) {
		for row := 0; row < 6; row++ {
			for column := 0; column < 6; column++ {
				x := float32(10 + column*82)
				y := float32(10 + row*82)
				radius := float32(10 + 4*((row+column)%4))
				if (row+column)%2 == 0 {
					painter.Fill(rect(x, y, 74, 74), rgba(219, 69, 61, 0.85), radius)
				} else {
					painter.Fill(rect(x, y, 74, 74), rgba(38, 166, 87, 0.90), radius)
				}
				if (row+column)%4 == 0 {
					painter.Border(rect(x, y, 74, 74), rgba(31, 46, 82, 0.80), 2, radius)
				}
			}
		}
	}}
}

func gradientParts(clear style.Color) sceneParts {
	return sceneParts{clear: clear, draw: func(painter *ui.Painter, _ ui.Rect) {
		for row := 0; row < 2; row++ {
			for column := 0; column < 2; column++ {
				x := float32(8 + column*250)
				y := float32(8 + row*250)
				painter.FillGradient(
					rect(x, y, 244, 244),
					linear(rgb(250, 189, 46), rgb(156, 38, 171), 135),
					42,
				)
			}
		}
		for index := 0; index < 8; index++ {
			y := float32(18 + index*60)
			painter.FillGradient(
				rect(18, y, 476, 18),
				linear(rgb(41, 128, 186), rgb(230, 89, 51), 90),
				9,
			)
		}
	}}
}

func shadowBaseDraw(painter *ui.Painter) {
	for index := 0; index < 4; index++ {
		x := float32(22 + (index%2)*238)
		y := float32(22 + (index/2)*238)
		painter.Shadow(rect(x, y, 210, 210), 22, 0, 8, 14, 0, rgba(0, 0, 0, 0.35))
		painter.Fill(rect(x, y, 210, 210), rgb(255, 255, 255), 22)
	}
}

func shadowBarsDraw(painter *ui.Painter) {
	for index := 0; index < 3; index++ {
		x := float32(80 + index*130)
		painter.Fill(rect(x, 280, 110, 36), rgba(46, 107, 219, 0.65), 18)
	}
}

func shadowParts(clear style.Color) sceneParts {
	return sceneParts{
		clear: clear,
		draw: func(painter *ui.Painter, _ ui.Rect) {
			shadowBaseDraw(painter)
		},
		child: func(state *renderState) ui.Element {
			return ui.Box().
				Style(
					style.Position(style.Absolute),
					style.Left(0),
					style.Top(0),
					style.Width(sceneSize),
					style.Height(sceneSize),
					style.Blur(8),
				).
				Draw(func(painter *ui.Painter, rect ui.Rect) {
					state.observe(painter, rect, false)
					shadowBarsDraw(painter)
				})
		},
	}
}

func shadowControlParts(clear style.Color) sceneParts {
	return sceneParts{
		clear: clear,
		draw: func(painter *ui.Painter, _ ui.Rect) {
			shadowBaseDraw(painter)
			shadowBarsDraw(painter)
		},
	}
}

func textParts(clear style.Color) sceneParts {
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
	return sceneParts{
		clear: clear,
		draw: func(painter *ui.Painter, _ ui.Rect) {
			attr := style.Of(style.FontSize(float32(32)), style.FontWeight(style.Semibold))
			for index, line := range lines {
				layout := painter.ShapeText(line, attr, 0)
				y := float32(8 + index*61)
				originY := y + (50-layout.Height)/2
				painter.Text(layout, 16, originY, rgb(20, 26, 41))
			}
		},
	}
}

func checkerBitmap() *ui.Bitmap {
	bitmap := image.NewRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			pixel := color.RGBA{R: 236, G: 244, B: 255, A: 255}
			if (x/8+y/8)%2 == 0 {
				pixel = color.RGBA{R: 32, G: 96, B: 210, A: 255}
			}
			bitmap.SetRGBA(x, y, pixel)
		}
	}
	return ui.NewBitmap(bitmap)
}

func imageParts(clear style.Color, bitmap *ui.Bitmap) sceneParts {
	// Source window matching Sun's Cover fit: 64x64 scaled by
	// max(120/64, 180/64) = 2.8125 gives a 180x180 display, cropped
	// 60 source pixels horizontally and centred, i.e. source x in [2, 62].
	source := rect(2, 0, 60, 64)
	return sceneParts{
		clear: clear,
		draw: func(painter *ui.Painter, _ ui.Rect) {
			for row := 0; row < 2; row++ {
				for column := 0; column < 4; column++ {
					x := float32(8 + column*124)
					y := float32(40 + row*206)
					painter.ImageRegion(
						bitmap,
						source,
						rect(x, y, 120, 180),
						ui.ImageOptions{Tint: rgba(255, 255, 255, 0.95)},
					)
				}
			}
		},
	}
}

func clipParts(clear style.Color) sceneParts {
	return sceneParts{
		clear: clear,
		draw: func(painter *ui.Painter, _ ui.Rect) {
			for band := 0; band < 4; band++ {
				x := float32(8 + band*124)
				painter.Clip(rect(x, 8, 116, 496), 0, func() {
					for index := 0; index < 18; index++ {
						y := float32(12 + index*28)
						painter.Fill(rect(x-24, y, 164, 22), rgba(51, 122, 204, 0.75), 11)
					}
				})
			}
		},
	}
}

func transformParts(clear style.Color) sceneParts {
	return sceneParts{
		clear: clear,
		draw: func(painter *ui.Painter, _ ui.Rect) {
			painter.Transform(ui.Identity, func() {
				for row := 0; row < 3; row++ {
					for column := 0; column < 3; column++ {
						x := float32(10 + column*166)
						y := float32(10 + row*166)
						painter.Fill(rect(x, y, 150, 150), rgba(61, 148, 92, 0.80), 26)
					}
				}
			})
			rotation := ui.Matrix{A: 0.82, B: 0.28, C: -0.28, D: 0.82, X: 256, Y: 256}
			painter.Transform(rotation, func() {
				for index := 0; index < 2; index++ {
					x := float32(-140 + index*150)
					painter.FillGradient(
						rect(x, -110, 110, 110),
						linear(rgb(242, 153, 26), rgb(128, 26, 153), 135),
						22,
					)
				}
			})
		},
	}
}

func measuredScenes() []benchScene {
	bitmap := checkerBitmap()
	rectClear := rgb(247, 250, 255)
	roundedClear := rgb(242, 245, 250)
	gradientClear := rgb(250, 250, 250)
	shadowClear := rgb(242, 242, 245)
	textClear := rgb(255, 255, 255)
	imageClear := rgb(240, 242, 247)
	clipClear := rgb(245, 247, 252)
	transformClear := rgb(247, 247, 250)

	return []benchScene{
		{
			id:               "rect",
			description:      "clear plus a 64-cell opaque/translucent FillRect grid",
			clear:            ColorRGBA{R: 247, G: 250, B: 255, A: 255},
			coverage:         coverageBounds{Min: 0.70, Max: 0.82},
			expectedPainters: 1,
			parts:            func() sceneParts { return rectParts(rectClear) },
		},
		{
			id:               "rounded",
			description:      "36 rounded fills with mixed fills and one stroked ring",
			clear:            ColorRGBA{R: 242, G: 245, B: 250, A: 255},
			coverage:         coverageBounds{Min: 0.65, Max: 0.78},
			expectedPainters: 1,
			parts:            func() sceneParts { return roundedParts(roundedClear) },
		},
		{
			id:               "gradient",
			description:      "four large diagonal rounded gradients plus eight gradient bars",
			clear:            ColorRGBA{R: 250, G: 250, B: 250, A: 255},
			coverage:         coverageBounds{Min: 0.82, Max: 0.94},
			expectedPainters: 1,
			parts:            func() sceneParts { return gradientParts(gradientClear) },
		},
		{
			id:               "shadow",
			description:      "four cached rounded shadows plus one live full-surface blur filter",
			clear:            ColorRGBA{R: 242, G: 242, B: 245, A: 255},
			coverage:         coverageBounds{Min: 0.80, Max: 0.95},
			expectedPainters: 2,
			parts:            func() sceneParts { return shadowParts(shadowClear) },
			controlParts:     func() sceneParts { return shadowControlParts(shadowClear) },
		},
		{
			id:               "text",
			description:      "eight 32 px text runs, mask cache warm after warmup",
			clear:            ColorRGBA{R: 255, G: 255, B: 255, A: 255},
			coverage:         coverageBounds{Min: 0.03, Max: 0.18},
			expectedPainters: 1,
			parts:            func() sceneParts { return textParts(textClear) },
		},
		{
			id:               "image",
			description:      "eight bilinear-scaled 64x64 checker bitmap draws covering 120x180 frames",
			clear:            ColorRGBA{R: 240, G: 242, B: 247, A: 255},
			coverage:         coverageBounds{Min: 0.60, Max: 0.70},
			expectedPainters: 1,
			parts:            func() sceneParts { return imageParts(imageClear, bitmap) },
		},
		{
			id:               "clip",
			description:      "four narrow clip bands over 72 oversized rounded rows",
			clear:            ColorRGBA{R: 245, G: 247, B: 252, A: 255},
			coverage:         coverageBounds{Min: 0.62, Max: 0.75},
			expectedPainters: 1,
			parts:            func() sceneParts { return clipParts(clipClear) },
		},
		{
			id:               "transform",
			description:      "identity rounded grid plus two rotated gradient cards",
			clear:            ColorRGBA{R: 247, G: 247, B: 250, A: 255},
			coverage:         coverageBounds{Min: 0.70, Max: 0.84},
			expectedPainters: 1,
			parts:            func() sceneParts { return transformParts(transformClear) },
		},
	}
}

func unavailableLayerScene() SceneReport {
	return SceneReport{
		ID:          "layer",
		Status:      "unavailable",
		Description: "three full-surface layers with opacity, SourceOver/Multiply/Screen blending, gradients and rounded content",
		SkipReason:  "MyGo v1.0.0-beta.14 exposes grouped element opacity and masks, but no public full-surface layer/compositing API equivalent to Sun's PushLayer(opacity, SourceOver|Multiply|Screen) stack; timing or checksum is not invented.",
	}
}
