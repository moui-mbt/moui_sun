package main

import (
	"bytes"
	"fmt"
	"image"
	"os"
	"path/filepath"
	"strings"

	"github.com/egoist/mygo/ui"
)

const (
	expectedPixLength           = sceneSize * sceneSize * 4
	expectedStride              = sceneSize * 4
	shadowBandYMin              = 252
	shadowBandYMax              = 344
	minShadowMaterialDifference = 1000
	minTextLineInk              = 100
	minImageDestinationInk      = 10000
	minImageDarkCheckerPixels   = 2000
	minClipBandInk              = 10000
	textLineCount               = 8
	textBandStartY              = 8
	textBandHeight              = 50
	textBandStepY               = 61
	textBandXMin                = 16
	textBandXMax                = 496
	imageColumnCount            = 4
	imageRowCount               = 2
	imageCellWidth              = 120
	imageCellHeight             = 180
	imageStartX                 = 8
	imageStepX                  = 124
	imageStartY                 = 40
	imageStepY                  = 206
	clipBandCount               = 4
	clipBandStartX              = 8
	clipBandStepX               = 124
	clipBandWidth               = 116
	clipBandY                   = 8
	clipBandHeight              = 496
)

type gateFrame struct {
	info FrameInfo
	pix  []byte
}

type gateEvaluation struct {
	correctness CorrectnessGate
	frames      map[string]gateFrame
	sceneGates  map[string]SceneGate
}

func resolvePath(path string) string {
	if resolved, err := filepath.EvalSymlinks(path); err == nil {
		return filepath.Clean(resolved)
	}
	if absolute, err := filepath.Abs(path); err == nil {
		return filepath.Clean(absolute)
	}
	return filepath.Clean(path)
}

func insideRepository(root, path string) bool {
	if strings.TrimSpace(root) == "" || strings.TrimSpace(path) == "" {
		return true
	}
	rootResolved := resolvePath(root)
	pathResolved := resolvePath(path)
	relative, err := filepath.Rel(rootResolved, pathResolved)
	if err != nil {
		return true
	}
	return relative == "." ||
		(relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)))
}

func allOutsideRepository(root string, paths ...string) bool {
	if len(paths) == 0 {
		return false
	}
	for _, path := range paths {
		if strings.TrimSpace(path) == "" || insideRepository(root, path) {
			return false
		}
	}
	return true
}

func evaluateEnvironment(timezone string, repository RepositoryInfo, toolchain ToolchainInfo) EnvironmentGate {
	mygoGPU := os.Getenv("MYGO_GPU")
	cgoEnabled := os.Getenv("CGO_ENABLED")
	goToolchain := os.Getenv("GOTOOLCHAIN")
	return EnvironmentGate{
		MyGoGPU:             mygoGPU,
		CGOEnabled:          cgoEnabled,
		GoToolchain:         goToolchain,
		HeadlessRender:      false,
		CPUPath:             mygoGPU == "0",
		ScaleFactor:         float64(scaleFactor),
		CachesOutsideRepo:   allOutsideRepository(repository.Root, toolchain.GOModCache, toolchain.GOCache),
		BinariesOutsideRepo: allOutsideRepository(repository.Root, toolchain.GoBinary, toolchain.HarnessBinary),
		CleanStart:          repository.CleanStart && len(repository.DirtyPaths) == 0,
	}
}

func environmentError(environment EnvironmentGate, repository RepositoryInfo, toolchain ToolchainInfo) error {
	problems := make([]string, 0)
	addProblem := func(condition bool, message string) {
		if condition {
			problems = append(problems, message)
		}
	}

	addProblem(environment.MyGoGPU != "0", fmt.Sprintf("MYGO_GPU must be 0, got %q", environment.MyGoGPU))
	addProblem(environment.CGOEnabled != "0", fmt.Sprintf("CGO_ENABLED must be 0, got %q", environment.CGOEnabled))
	addProblem(environment.GoToolchain != "local", fmt.Sprintf("GOTOOLCHAIN must be local, got %q", environment.GoToolchain))
	addProblem(environment.ScaleFactor != float64(scaleFactor), fmt.Sprintf("scale factor must be %d, got %g", scaleFactor, environment.ScaleFactor))
	addProblem(!environment.CPUPath, "environment does not select the CPU render path")
	addProblem(!environment.CachesOutsideRepo, fmt.Sprintf("Go module/build caches must be outside repository %q (GOMODCACHE=%q, GOCACHE=%q)", repository.Root, toolchain.GOModCache, toolchain.GOCache))
	addProblem(!environment.BinariesOutsideRepo, fmt.Sprintf("Go and harness binaries must be outside repository %q (go=%q, harness=%q)", repository.Root, toolchain.GoBinary, toolchain.HarnessBinary))
	addProblem(!environment.CleanStart, fmt.Sprintf("repository must start clean; dirty paths: %s", strings.Join(repository.DirtyPaths, ", ")))
	addProblem(toolchain.CGOEnabled != environment.CGOEnabled, fmt.Sprintf("toolchain recorded CGO_ENABLED=%q but environment=%q", toolchain.CGOEnabled, environment.CGOEnabled))
	addProblem(toolchain.GOToolchain != environment.GoToolchain, fmt.Sprintf("toolchain recorded GOTOOLCHAIN=%q but environment=%q", toolchain.GOToolchain, environment.GoToolchain))
	addProblem(!versionAtLeast(strings.TrimPrefix(toolchain.GoVersion, "go"), toolchain.MinimumGoVersion), fmt.Sprintf("Go %s is below MyGo's minimum %s", toolchain.GoVersion, toolchain.MinimumGoVersion))
	addProblem(toolchain.MinimumGoVersion != expectedMinimumGo, fmt.Sprintf("verified MyGo minimum Go is %s, got %s", expectedMinimumGo, toolchain.MinimumGoVersion))
	addProblem(toolchain.Module.Version != mygoPinnedVersion, fmt.Sprintf("MyGo module version must be %s, got %s", mygoPinnedVersion, toolchain.Module.Version))
	addProblem(toolchain.Module.Checksum != expectedModuleChecksum, fmt.Sprintf("MyGo module checksum mismatch: %s", toolchain.Module.Checksum))
	addProblem(!allOutsideRepository(repository.Root, toolchain.GOModCache, toolchain.GOCache), "resolved cache paths touch the repository")
	addProblem(!allOutsideRepository(repository.Root, toolchain.GoBinary, toolchain.HarnessBinary), "resolved binary paths touch the repository")

	if len(problems) > 0 {
		return fmt.Errorf("environment checks failed: %s", strings.Join(problems, "; "))
	}
	return nil
}

func evaluateCorrectnessGate(scenes []benchScene, environment EnvironmentGate, config benchConfig) (gateEvaluation, error) {
	if environment.ScaleFactor != float64(scaleFactor) {
		return gateEvaluation{}, fmt.Errorf("environment scale factor %g does not match harness scale factor %d", environment.ScaleFactor, scaleFactor)
	}

	frames := make(map[string]gateFrame, len(scenes))
	sceneGates := make(map[string]SceneGate, len(scenes))
	shadowControl := ShadowControlGate{}
	sawShadow := false
	allCPU := true
	allScaleOne := true

	for _, scene := range scenes {
		sceneGate, frame, control, err := evaluateSceneGate(scene, environment)
		if err != nil {
			return gateEvaluation{}, fmt.Errorf("%s: %w", scene.id, err)
		}
		frames[scene.id] = frame
		sceneGates[scene.id] = sceneGate
		allScaleOne = allScaleOne && sceneGate.ScaleOne
		allCPU = allCPU && sceneGate.CPUPath
		if scene.id == "shadow" {
			sawShadow = true
			shadowControl = control
			allCPU = allCPU && control.CPUPath
			allScaleOne = allScaleOne && control.ScaleOne
		}
	}
	if !sawShadow {
		return gateEvaluation{}, fmt.Errorf("scene set is missing required shadow control")
	}
	if !allScaleOne {
		return gateEvaluation{}, fmt.Errorf("not every painter rendered at scale factor %d", scaleFactor)
	}

	environment.HeadlessRender = true
	environment.CPUPath = allCPU
	environment.ScaleFactor = float64(scaleFactor)
	correctness := CorrectnessGate{
		Status:        "pending",
		Environment:   environment,
		ShadowControl: shadowControl,
	}
	return gateEvaluation{
		correctness: correctness,
		frames:      frames,
		sceneGates:  sceneGates,
	}, nil
}

func evaluateSceneGate(scene benchScene, environment EnvironmentGate) (SceneGate, gateFrame, ShadowControlGate, error) {
	first, err := renderForGate(scene.id, "first", scene.render)
	if err != nil {
		return SceneGate{}, gateFrame{}, ShadowControlGate{}, fmt.Errorf("first fresh render: %w", err)
	}
	second, err := renderForGate(scene.id, "second", scene.render)
	if err != nil {
		return SceneGate{}, gateFrame{}, ShadowControlGate{}, fmt.Errorf("second fresh render: %w", err)
	}

	firstInfo := analyzeFrame(first.img, scene.clear, scene.coverage)
	secondInfo := analyzeFrame(second.img, scene.clear, scene.coverage)
	firstFrame := gateFrame{info: firstInfo, pix: append([]byte(nil), first.img.Pix...)}
	firstChecksum := firstInfo.Checksum
	secondChecksum := secondInfo.Checksum
	bytesEqual := bytes.Equal(first.img.Pix, second.img.Pix)
	checksumEqual := firstChecksum == secondChecksum

	rootBounds := toRectBounds(first.rootRect)
	secondRootBounds := toRectBounds(second.rootRect)
	rootBoundsValid := rootBoundsValid512(rootBounds) && rootBounds == secondRootBounds
	painterCountsMatch := first.painterCount == scene.expectedPainters &&
		second.painterCount == scene.expectedPainters
	firstCPU := first.painterCount > 0 && !first.acceleratedAll
	secondCPU := second.painterCount > 0 && !second.acceleratedAll
	cpuPath := firstCPU && secondCPU
	scaleOne := first.painterCount > 0 && second.painterCount > 0 &&
		first.scaleAllOne && second.scaleAllOne

	alphaAll255 := firstInfo.Alpha255 == expectedPixLength/4 && secondInfo.Alpha255 == expectedPixLength/4
	nonblank := firstInfo.NonclearPixels > 0 && secondInfo.NonclearPixels > 0
	clearMatches := clearPixelMatches(first.img, scene.clear) && clearPixelMatches(second.img, scene.clear)
	coverageOkay := coverageWithin(firstInfo.NonclearFraction, scene.coverage) &&
		coverageWithin(secondInfo.NonclearFraction, scene.coverage)
	deterministicRepeat := bytesEqual && checksumEqual &&
		firstInfo.NonclearPixels == secondInfo.NonclearPixels &&
		firstInfo.CoverageBounds == secondInfo.CoverageBounds
	deterministicChecksumMatch := checksumEqual
	childBoundsValid := true
	var childBounds *RectBounds
	if scene.controlParts != nil || scene.id == "shadow" {
		child := toRectBounds(first.childRect)
		secondChild := toRectBounds(second.childRect)
		childBounds = &child
		childBoundsValid = child.X >= 0 && child.Y >= 0 &&
			child.Width == float64(sceneSize) &&
			child.Height == float64(sceneSize) &&
			child == secondChild
	}

	sceneSpecific, shadowControl, err := evaluateSceneSpecific(scene, firstFrame, environment, scene.controlFunc())
	if err != nil {
		return SceneGate{}, gateFrame{}, ShadowControlGate{}, err
	}

	gate := SceneGate{
		Passed:                     false,
		DeterministicRepeat:        deterministicRepeat,
		DeterministicChecksumMatch: deterministicChecksumMatch,
		RepeatFrameChecksums:       []string{firstChecksum, secondChecksum},
		TimedFramesMatchGate:       true,
		TimedFramesChecked:         0,
		CPUPath:                    cpuPath,
		ScaleOne:                   scaleOne,
		PainterCount:               first.painterCount,
		RootDrawBounds:             rootBounds,
		ChildDrawBounds:            childBounds,
		AlphaAll255:                alphaAll255,
		Nonblank:                   nonblank,
		ClearMatches:               clearMatches,
		CoverageWithinBounds:       coverageOkay,
		SceneSpecific:              sceneSpecific,
	}
	gate.Passed = gate.DeterministicRepeat &&
		gate.DeterministicChecksumMatch &&
		gate.CPUPath &&
		gate.ScaleOne &&
		painterCountsMatch &&
		rootBoundsValid &&
		childBoundsValid &&
		gate.AlphaAll255 &&
		gate.Nonblank &&
		gate.ClearMatches &&
		gate.CoverageWithinBounds &&
		gate.SceneSpecific.Passed &&
		len(gate.RepeatFrameChecksums) == 2 &&
		gate.RepeatFrameChecksums[0] == gate.RepeatFrameChecksums[1]

	return gate, firstFrame, shadowControl, nil
}

func renderForGate(sceneID, label string, render func() renderState) (renderState, error) {
	state := render()
	if state.img == nil {
		return renderState{}, fmt.Errorf("%s %s render returned nil *image.RGBA", sceneID, label)
	}
	if err := validateFrameGeometry(state.img); err != nil {
		return renderState{}, fmt.Errorf("%s %s render: %w", sceneID, label, err)
	}
	return state, nil
}

func validateFrameGeometry(img *image.RGBA) error {
	if img.Rect.Min.X != 0 || img.Rect.Min.Y != 0 {
		return fmt.Errorf("frame origin is (%d,%d), expected (0,0)", img.Rect.Min.X, img.Rect.Min.Y)
	}
	if img.Rect.Dx() != sceneSize || img.Rect.Dy() != sceneSize {
		return fmt.Errorf("frame dimensions %dx%d, expected %dx%d", img.Rect.Dx(), img.Rect.Dy(), sceneSize, sceneSize)
	}
	if img.Stride != expectedStride {
		return fmt.Errorf("frame stride %d, expected %d", img.Stride, expectedStride)
	}
	if len(img.Pix) != expectedPixLength {
		return fmt.Errorf("frame pixel buffer length %d, expected %d", len(img.Pix), expectedPixLength)
	}
	return nil
}

func analyzeFrame(img *image.RGBA, clear ColorRGBA, bounds coverageBounds) FrameInfo {
	width := img.Rect.Dx()
	height := img.Rect.Dy()
	alpha255 := 0
	nonclear := 0
	for y := 0; y < height; y++ {
		row := img.Pix[y*img.Stride : y*img.Stride+width*4]
		for x := 0; x < width; x++ {
			offset := x * 4
			if row[offset+3] == 255 {
				alpha255++
			}
			if row[offset] != clear.R || row[offset+1] != clear.G ||
				row[offset+2] != clear.B || row[offset+3] != clear.A {
				nonclear++
			}
		}
	}
	total := width * height
	return FrameInfo{
		Width:            width,
		Height:           height,
		Stride:           img.Stride,
		PixLength:        len(img.Pix),
		Alpha255:         alpha255,
		Checksum:         sha256Bytes(true, img.Pix),
		NonclearPixels:   nonclear,
		NonclearFraction: float64(nonclear) / float64(total),
		ClearRGBA:        clear,
		CoverageBounds: CoverageBoundsJSON{
			Min: bounds.Min,
			Max: bounds.Max,
		},
	}
}

func coverageWithin(fraction float64, bounds coverageBounds) bool {
	return fraction >= bounds.Min && fraction <= bounds.Max
}

func clearPixelMatches(img *image.RGBA, clear ColorRGBA) bool {
	if len(img.Pix) < 4 {
		return false
	}
	return img.Pix[0] == clear.R &&
		img.Pix[1] == clear.G &&
		img.Pix[2] == clear.B &&
		img.Pix[3] == clear.A
}

func toRectBounds(rect ui.Rect) RectBounds {
	return RectBounds{
		X:      float64(rect.X),
		Y:      float64(rect.Y),
		Width:  float64(rect.W),
		Height: float64(rect.H),
	}
}

func rootBoundsValid512(bounds RectBounds) bool {
	return bounds.X == 0 && bounds.Y == 0 &&
		bounds.Width == float64(sceneSize) &&
		bounds.Height == float64(sceneSize)
}

func evaluateSceneSpecific(
	scene benchScene,
	blurred gateFrame,
	environment EnvironmentGate,
	control func() renderState,
) (SceneSpecificGate, ShadowControlGate, error) {
	switch scene.id {
	case "shadow":
		if control == nil {
			return SceneSpecificGate{}, ShadowControlGate{}, fmt.Errorf("shadow scene has no no-blur control")
		}
		return evaluateShadowGate(scene, blurred, control)
	case "text":
		return evaluateTextGate(blurred), ShadowControlGate{}, nil
	case "image":
		return evaluateImageGate(blurred, scene.clear), ShadowControlGate{}, nil
	case "clip":
		return evaluateClipGate(blurred, scene.clear), ShadowControlGate{}, nil
	default:
		specific := SceneSpecificGate{
			Kind:   "coverage-bounds",
			Passed: coverageWithin(blurred.info.NonclearFraction, scene.coverage),
		}
		return specific, ShadowControlGate{}, nil
	}
}

func evaluateShadowGate(scene benchScene, blurred gateFrame, control func() renderState) (SceneSpecificGate, ShadowControlGate, error) {
	first, err := renderForGate(scene.id, "first control", control)
	if err != nil {
		return SceneSpecificGate{}, ShadowControlGate{}, fmt.Errorf("no-blur control: %w", err)
	}
	second, err := renderForGate(scene.id, "second control", control)
	if err != nil {
		return SceneSpecificGate{}, ShadowControlGate{}, fmt.Errorf("no-blur control: %w", err)
	}

	firstInfo := analyzeFrame(first.img, scene.clear, scene.coverage)
	secondInfo := analyzeFrame(second.img, scene.clear, scene.coverage)
	bytesEqual := bytes.Equal(first.img.Pix, second.img.Pix)
	checksumEqual := firstInfo.Checksum == secondInfo.Checksum
	controlRootValid := rootBoundsValid512(toRectBounds(first.rootRect)) &&
		rootBoundsValid512(toRectBounds(second.rootRect))
	controlCPU := first.painterCount > 0 && !first.acceleratedAll &&
		second.painterCount > 0 && !second.acceleratedAll
	controlScaleOne := first.painterCount > 0 && second.painterCount > 0 &&
		first.scaleAllOne && second.scaleAllOne
	controlAlpha := firstInfo.Alpha255 == expectedPixLength/4 &&
		secondInfo.Alpha255 == expectedPixLength/4
	controlClear := clearPixelMatches(first.img, scene.clear) &&
		clearPixelMatches(second.img, scene.clear)
	controlNonblank := firstInfo.NonclearPixels > 0 && secondInfo.NonclearPixels > 0
	boundsValid := controlRootValid &&
		first.painterCount == 1 && second.painterCount == 1 &&
		firstInfo.Width == sceneSize && firstInfo.Height == sceneSize &&
		firstInfo.Stride == expectedStride && firstInfo.PixLength == expectedPixLength

	changed, inside, outside := compareChangedPixels(blurred.pix, first.img.Pix)
	material := changed >= minShadowMaterialDifference && blurred.info.Checksum != firstInfo.Checksum
	specific := SceneSpecificGate{
		Kind:                      "shadow-blur-material",
		Passed:                    material,
		ChangedPixels:             &changed,
		ChangedPixelsInsideBand:   &inside,
		ChangedPixelsOutsideBand:  &outside,
		MinimumMaterialDifference: minShadowMaterialDifference,
	}
	controlGate := ShadowControlGate{
		Status:                     "failed",
		BlurredChecksum:            blurred.info.Checksum,
		ControlFrame:               firstInfo,
		DeterministicRepeat:        bytesEqual && checksumEqual,
		DeterministicChecksumMatch: checksumEqual,
		BoundsValid:                boundsValid,
		AlphaAll255:                controlAlpha,
		CPUPath:                    controlCPU,
		ScaleOne:                   controlScaleOne,
		ClearMatches:               controlClear,
		Nonblank:                   controlNonblank,
		ChangedPixels:              changed,
		ChangedPixelsInsideBand:    inside,
		ChangedPixelsOutsideBand:   outside,
		MaterialBlurChanged:        material,
		BandYMin:                   shadowBandYMin,
		BandYMax:                   shadowBandYMax,
	}
	if controlGate.DeterministicRepeat &&
		controlGate.DeterministicChecksumMatch &&
		controlGate.BoundsValid &&
		controlGate.AlphaAll255 &&
		controlGate.CPUPath &&
		controlGate.ScaleOne &&
		controlGate.ClearMatches &&
		controlGate.Nonblank &&
		controlGate.MaterialBlurChanged {
		controlGate.Status = "passed"
	}
	return specific, controlGate, nil
}

func compareChangedPixels(blurred, control []byte) (int, int, int) {
	changed := 0
	inside := 0
	outside := 0
	for pixel := 0; pixel < expectedPixLength/4; pixel++ {
		offset := pixel * 4
		if blurred[offset] == control[offset] &&
			blurred[offset+1] == control[offset+1] &&
			blurred[offset+2] == control[offset+2] &&
			blurred[offset+3] == control[offset+3] {
			continue
		}
		changed++
		y := pixel / sceneSize
		if y >= shadowBandYMin && y <= shadowBandYMax {
			inside++
		} else {
			outside++
		}
	}
	return changed, inside, outside
}

func evaluateTextGate(frame gateFrame) SceneSpecificGate {
	counts := make([]int, textLineCount)
	passed := true
	for index := 0; index < textLineCount; index++ {
		yStart := textBandStartY + index*textBandStepY
		yEnd := yStart + textBandHeight
		count := countNonclearInRects(framePix(frame), frame.info, []image.Rectangle{
			image.Rect(textBandXMin, yStart, textBandXMax+1, yEnd),
		})
		counts[index] = count
		if count < minTextLineInk {
			passed = false
		}
	}
	return SceneSpecificGate{
		Kind:           "text-line-bands",
		Passed:         passed,
		LineInkPixels:  counts,
		MinimumPerLine: minTextLineInk,
	}
}

func evaluateImageGate(frame gateFrame, clear ColorRGBA) SceneSpecificGate {
	rects := make([]image.Rectangle, 0, imageRowCount*imageColumnCount)
	counts := make([]int, 0, imageRowCount*imageColumnCount)
	passed := true
	for row := 0; row < imageRowCount; row++ {
		for column := 0; column < imageColumnCount; column++ {
			x := imageStartX + column*imageStepX
			y := imageStartY + row*imageStepY
			destination := image.Rect(x, y, x+imageCellWidth, y+imageCellHeight)
			rects = append(rects, destination)
			count := countNonclearInRects(framePix(frame), frame.info, []image.Rectangle{destination})
			counts = append(counts, count)
			if count < minImageDestinationInk {
				passed = false
			}
		}
	}
	outside := countNonclearOutsideRects(framePix(frame), frame.info, rects)
	if outside != 0 {
		passed = false
	}
	// Source-window evidence: the Cover centre crop samples source
	// x in [2, 62], so the first destination must contain substantial
	// blue-checker ink (32,96,210 tinted 0.95) and the leftmost
	// destination column must not be uniformly the light checker colour.
	dark := countDarkCheckerPixels(framePix(frame), frame.info, rects[0])
	if dark < minImageDarkCheckerPixels {
		passed = false
	}
	return SceneSpecificGate{
		Kind:                      "image-destination-regions",
		Passed:                    passed,
		DestinationNonclearPixels: counts,
		MinimumPerDestination:     minImageDestinationInk,
		OutsideNonclear:           &outside,
	}
}

// countDarkCheckerPixels counts pixels inside rect that match the dark
// checker colour (blue, 32,96,210) after the 0.95 white tint, within a
// tolerance that absorbs bilinear resampling. A source window shifted to
// the right edge of the bitmap (x in [21.33, 64]) still contains dark
// checker cells, so this is combined with the gate's destination
// coverage; the paired report records the source rect explicitly.
func countDarkCheckerPixels(pix []byte, info FrameInfo, rect image.Rectangle) int {
	count := 0
	for y := rect.Min.Y; y < rect.Max.Y; y++ {
		for x := rect.Min.X; x < rect.Max.X; x++ {
			offset := y*info.Stride + x*4
			r, g, b := int(pix[offset]), int(pix[offset+1]), int(pix[offset+2])
			if r < 110 && g > 70 && g < 150 && b > 150 {
				count++
			}
		}
	}
	return count
}

func evaluateClipGate(frame gateFrame, clear ColorRGBA) SceneSpecificGate {
	rects := make([]image.Rectangle, 0, clipBandCount)
	counts := make([]int, 0, clipBandCount)
	passed := true
	for band := 0; band < clipBandCount; band++ {
		x := clipBandStartX + band*clipBandStepX
		region := image.Rect(x, clipBandY, x+clipBandWidth, clipBandY+clipBandHeight)
		rects = append(rects, region)
		count := countNonclearInRects(framePix(frame), frame.info, []image.Rectangle{region})
		counts = append(counts, count)
		if count < minClipBandInk {
			passed = false
		}
	}
	outside := countNonclearOutsideRects(framePix(frame), frame.info, rects)
	if outside != 0 {
		passed = false
	}
	return SceneSpecificGate{
		Kind:            "clip-band-regions",
		Passed:          passed,
		BandInkPixels:   counts,
		MinimumPerBand:  minClipBandInk,
		OutsideNonclear: &outside,
	}
}

func framePix(frame gateFrame) []byte {
	return frame.pix
}

func countNonclearInRects(pix []byte, info FrameInfo, rects []image.Rectangle) int {
	count := 0
	for y := 0; y < info.Height; y++ {
		for x := 0; x < info.Width; x++ {
			if !pixelInRects(x, y, rects) {
				continue
			}
			offset := y*info.Stride + x*4
			if !pixelMatchesClear(pix, offset, info.ClearRGBA) {
				count++
			}
		}
	}
	return count
}

func countNonclearOutsideRects(pix []byte, info FrameInfo, rects []image.Rectangle) int {
	count := 0
	for y := 0; y < info.Height; y++ {
		for x := 0; x < info.Width; x++ {
			if pixelInRects(x, y, rects) {
				continue
			}
			offset := y*info.Stride + x*4
			if !pixelMatchesClear(pix, offset, info.ClearRGBA) {
				count++
			}
		}
	}
	return count
}

func pixelInRects(x, y int, rects []image.Rectangle) bool {
	for _, rect := range rects {
		if x >= rect.Min.X && x < rect.Max.X && y >= rect.Min.Y && y < rect.Max.Y {
			return true
		}
	}
	return false
}

func pixelMatchesClear(pix []byte, offset int, clear ColorRGBA) bool {
	return pix[offset] == clear.R &&
		pix[offset+1] == clear.G &&
		pix[offset+2] == clear.B &&
		pix[offset+3] == clear.A
}
