package main

import (
	"image"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func fillTestPix(pix []byte, stride, width, height int, clear ColorRGBA) {
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			offset := y*stride + x*4
			pix[offset] = clear.R
			pix[offset+1] = clear.G
			pix[offset+2] = clear.B
			pix[offset+3] = clear.A
		}
	}
}

func setTestPix(pix []byte, stride, x, y int, value ColorRGBA) {
	offset := y*stride + x*4
	pix[offset] = value.R
	pix[offset+1] = value.G
	pix[offset+2] = value.B
	pix[offset+3] = value.A
}

func validToolchainForEnvironment(cacheRoot string) ToolchainInfo {
	return ToolchainInfo{
		GoVersion:        "go1.27.3",
		MinimumGoVersion: expectedMinimumGo,
		GoBinary:         filepath.Join(cacheRoot, "toolchains", "go1.27.3", "bin", "go"),
		GOModCache:       filepath.Join(cacheRoot, "gomodcache"),
		GOCache:          filepath.Join(cacheRoot, "gocache"),
		HarnessBinary:    filepath.Join(cacheRoot, "build", "mygo-bench"),
		GOOS:             "linux",
		GOARCH:           "amd64",
		CGOEnabled:       "0",
		GOToolchain:      "local",
		Module: ModuleInfo{
			Path:             "github.com/egoist/mygo",
			Version:          mygoPinnedVersion,
			Checksum:         expectedModuleChecksum,
			MinimumGoVersion: expectedMinimumGo,
		},
	}
}

func TestCoverageWithin(t *testing.T) {
	bounds := coverageBounds{Min: 0.7, Max: 0.82}
	for _, value := range []float64{0.7, 0.76, 0.82} {
		if !coverageWithin(value, bounds) {
			t.Fatalf("coverageWithin(%.6f, %+v) = false, want true", value, bounds)
		}
	}
	for _, value := range []float64{0.699999, 0.820001, math.NaN(), math.Inf(1), math.Inf(-1)} {
		if coverageWithin(value, bounds) {
			t.Fatalf("coverageWithin(%v, %+v) = true, want false", value, bounds)
		}
	}
}

func TestAnalyzeFrame(t *testing.T) {
	clear := ColorRGBA{R: 247, G: 250, B: 255, A: 255}
	img := image.NewRGBA(image.Rect(0, 0, sceneSize, sceneSize))
	fillTestPix(img.Pix, img.Stride, sceneSize, sceneSize, clear)
	setTestPix(img.Pix, img.Stride, 1, 0, ColorRGBA{R: clear.R, G: clear.G, B: clear.B, A: 254})
	for index := 0; index < 10; index++ {
		setTestPix(img.Pix, img.Stride, 10+index, 20, ColorRGBA{R: 235, G: 133, B: 41, A: 255})
	}
	bounds := coverageBounds{Min: 0.7, Max: 0.82}
	info := analyzeFrame(img, clear, bounds)

	if info.Width != sceneSize || info.Height != sceneSize {
		t.Fatalf("dimensions = %dx%d, want %dx%d", info.Width, info.Height, sceneSize, sceneSize)
	}
	if info.Stride != expectedStride || info.PixLength != expectedPixLength {
		t.Fatalf("stride/pixLength = %d/%d, want %d/%d", info.Stride, info.PixLength, expectedStride, expectedPixLength)
	}
	if info.Alpha255 != sceneSize*sceneSize-1 {
		t.Fatalf("Alpha255 = %d, want %d", info.Alpha255, sceneSize*sceneSize-1)
	}
	if info.NonclearPixels != 11 {
		t.Fatalf("NonclearPixels = %d, want 11", info.NonclearPixels)
	}
	wantFraction := float64(11) / float64(sceneSize*sceneSize)
	if info.NonclearFraction != wantFraction {
		t.Fatalf("NonclearFraction = %.12g, want %.12g", info.NonclearFraction, wantFraction)
	}
	if info.Checksum != sha256Bytes(true, img.Pix) {
		t.Fatalf("Checksum = %s, want %s", info.Checksum, sha256Bytes(true, img.Pix))
	}
	if info.ClearRGBA != clear {
		t.Fatalf("ClearRGBA = %+v, want %+v", info.ClearRGBA, clear)
	}
	if info.CoverageBounds != (CoverageBoundsJSON{Min: bounds.Min, Max: bounds.Max}) {
		t.Fatalf("CoverageBounds = %+v, want %+v", info.CoverageBounds, CoverageBoundsJSON{Min: bounds.Min, Max: bounds.Max})
	}
	if !clearPixelMatches(img, clear) {
		t.Fatal("clearPixelMatches rejected the clear origin pixel")
	}
}

func TestValidateFrameGeometry(t *testing.T) {
	valid := image.NewRGBA(image.Rect(0, 0, sceneSize, sceneSize))
	if err := validateFrameGeometry(valid); err != nil {
		t.Fatalf("valid frame rejected: %v", err)
	}
	tests := []struct {
		name  string
		img   *image.RGBA
		token string
	}{
		{
			"origin",
			&image.RGBA{Rect: image.Rect(1, 1, sceneSize+1, sceneSize+1), Stride: expectedStride, Pix: make([]byte, expectedPixLength)},
			"origin",
		},
		{
			"dimensions",
			&image.RGBA{Rect: image.Rect(0, 0, sceneSize-1, sceneSize), Stride: expectedStride - 4, Pix: make([]byte, (sceneSize-1)*sceneSize*4)},
			"dimensions",
		},
		{
			"stride",
			&image.RGBA{Rect: image.Rect(0, 0, sceneSize, sceneSize), Stride: expectedStride - 4, Pix: make([]byte, expectedPixLength)},
			"stride",
		},
		{
			"pixLength",
			&image.RGBA{Rect: image.Rect(0, 0, sceneSize, sceneSize), Stride: expectedStride, Pix: make([]byte, expectedPixLength-4)},
			"pixel buffer length",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := validateFrameGeometry(test.img)
			if err == nil || !strings.Contains(err.Error(), test.token) {
				t.Fatalf("want error containing %q, got %v", test.token, err)
			}
		})
	}
}

func TestClearPixelMatches(t *testing.T) {
	clear := ColorRGBA{R: 1, G: 2, B: 3, A: 255}
	img := &image.RGBA{Pix: []byte{1, 2, 3, 255}}
	if !clearPixelMatches(img, clear) {
		t.Fatal("matching clear pixel rejected")
	}
	img.Pix[3] = 254
	if clearPixelMatches(img, clear) {
		t.Fatal("alpha mismatch accepted")
	}
	img.Pix = []byte{1, 2, 3}
	if clearPixelMatches(img, clear) {
		t.Fatal("short pixel buffer accepted")
	}
}

func TestRootBoundsValid512(t *testing.T) {
	valid := RectBounds{X: 0, Y: 0, Width: 512, Height: 512}
	if !rootBoundsValid512(valid) {
		t.Fatal("valid 512 root bounds rejected")
	}
	for _, bounds := range []RectBounds{
		{X: 1, Y: 0, Width: 512, Height: 512},
		{X: 0, Y: 1, Width: 512, Height: 512},
		{X: 0, Y: 0, Width: 511, Height: 512},
		{X: 0, Y: 0, Width: 512, Height: 513},
	} {
		if rootBoundsValid512(bounds) {
			t.Fatalf("invalid root bounds %+v accepted", bounds)
		}
	}
}

func TestCompareChangedPixels(t *testing.T) {
	control := make([]byte, expectedPixLength)
	blurred := make([]byte, expectedPixLength)
	copy(blurred, control)
	mark := func(x, y int, channel int) {
		blurred[(y*sceneSize+x)*4+channel] = 1
	}
	mark(100, 251, 0)
	mark(100, 252, 0)
	mark(100, 344, 0)
	mark(100, 345, 0)
	mark(20, 300, 1)
	mark(30, 100, 2)
	mark(50, 400, 3)

	changed, inside, outside := compareChangedPixels(blurred, control)
	if changed != 7 || inside != 3 || outside != 4 {
		t.Fatalf("changed/inside/outside = %d/%d/%d, want 7/3/4", changed, inside, outside)
	}
	if changed != inside+outside {
		t.Fatalf("changed %d != inside+outside %d", changed, inside+outside)
	}
}

func TestCountNonclearInAndOutsideRects(t *testing.T) {
	width, height := 8, 4
	stride := width * 4
	clear := ColorRGBA{R: 1, G: 2, B: 3, A: 255}
	painted := ColorRGBA{R: 200, G: 100, B: 50, A: 255}
	pix := make([]byte, width*height*4)
	fillTestPix(pix, stride, width, height, clear)
	for _, point := range [][2]int{{0, 0}, {1, 1}, {4, 1}, {5, 2}, {2, 0}, {7, 3}, {3, 2}} {
		setTestPix(pix, stride, point[0], point[1], painted)
	}
	info := FrameInfo{Width: width, Height: height, Stride: stride, ClearRGBA: clear}
	rects := []image.Rectangle{
		image.Rect(0, 0, 2, 2),
		image.Rect(4, 1, 6, 3),
	}
	if got := countNonclearInRects(pix, info, rects); got != 4 {
		t.Fatalf("countNonclearInRects = %d, want 4", got)
	}
	if got := countNonclearOutsideRects(pix, info, rects); got != 3 {
		t.Fatalf("countNonclearOutsideRects = %d, want 3", got)
	}
}

func TestPixelMatchesClear(t *testing.T) {
	clear := ColorRGBA{R: 1, G: 2, B: 3, A: 255}
	pix := []byte{1, 2, 3, 255}
	if !pixelMatchesClear(pix, 0, clear) {
		t.Fatal("exact clear pixel rejected")
	}
	pix[2] = 4
	if pixelMatchesClear(pix, 0, clear) {
		t.Fatal("different pixel accepted")
	}
}

func TestInsideRepositoryAndAllOutsideRepository(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()

	if !insideRepository(root, root) {
		t.Fatal("repository root should be inside itself")
	}
	if !insideRepository(root, filepath.Join(root, "benchmarks", "competitors", "mygo", "main.go")) {
		t.Fatal("nested repository path rejected")
	}
	if insideRepository(root, outside) {
		t.Fatal("outside path classified as inside")
	}
	if insideRepository(root, filepath.Join(outside, "cache")) {
		t.Fatal("nested outside path classified as inside")
	}
	if !insideRepository("", filepath.Join(root, "x")) {
		t.Fatal("empty root must be treated conservatively as inside")
	}
	if !insideRepository(root, "") {
		t.Fatal("empty target must be treated conservatively as inside")
	}
	if !allOutsideRepository(root, outside, filepath.Join(outside, "cache")) {
		t.Fatal("all-outside paths rejected")
	}
	if allOutsideRepository(root, outside, filepath.Join(root, "cache")) {
		t.Fatal("mixed inside/outside paths accepted")
	}
	if allOutsideRepository(root) {
		t.Fatal("empty path list accepted")
	}

	link := filepath.Join(root, "escape-link")
	if err := os.Symlink(outside, link); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}
	if insideRepository(root, link) {
		t.Fatal("symlink escaping repository classified as inside")
	}
}

func TestEvaluateEnvironmentAndErrors(t *testing.T) {
	t.Setenv("MYGO_GPU", "0")
	t.Setenv("CGO_ENABLED", "0")
	t.Setenv("GOTOOLCHAIN", "local")
	root := t.TempDir()
	cacheRoot := t.TempDir()
	repository := RepositoryInfo{
		Root:       root,
		CleanStart: true,
		DirtyPaths: []string{},
	}
	toolchain := validToolchainForEnvironment(cacheRoot)
	environment := evaluateEnvironment("Asia/Shanghai", repository, toolchain)

	if environment.MyGoGPU != "0" || environment.CGOEnabled != "0" || environment.GoToolchain != "local" {
		t.Fatalf("environment strings mismatch: %+v", environment)
	}
	if !environment.CPUPath || environment.ScaleFactor != 1 || environment.HeadlessRender {
		t.Fatalf("environment CPU/scale/headless values mismatch: %+v", environment)
	}
	if !environment.CachesOutsideRepo || !environment.BinariesOutsideRepo || !environment.CleanStart {
		t.Fatalf("environment path/clean flags mismatch: %+v", environment)
	}
	if err := environmentError(environment, repository, toolchain); err != nil {
		t.Fatalf("valid environment rejected: %v", err)
	}

	t.Run("dirty repository", func(t *testing.T) {
		dirty := repository
		dirty.CleanStart = false
		dirty.DirtyPaths = []string{" M benchmarks/competitors/mygo/main.go"}
		env := evaluateEnvironment("Asia/Shanghai", dirty, toolchain)
		if env.CleanStart {
			t.Fatal("dirty repository reported clean")
		}
		err := environmentError(env, dirty, toolchain)
		if err == nil || !strings.Contains(err.Error(), "repository must start clean") {
			t.Fatalf("want clean-start error, got %v", err)
		}
	})

	t.Run("cache inside repository", func(t *testing.T) {
		bad := toolchain
		bad.GOCache = filepath.Join(root, "gocache")
		env := evaluateEnvironment("Asia/Shanghai", repository, bad)
		if env.CachesOutsideRepo {
			t.Fatal("inside-repository cache accepted")
		}
		err := environmentError(env, repository, bad)
		if err == nil || !strings.Contains(err.Error(), "caches must be outside repository") {
			t.Fatalf("want cache containment error, got %v", err)
		}
	})

	t.Run("binary inside repository", func(t *testing.T) {
		bad := toolchain
		bad.HarnessBinary = filepath.Join(root, "mygo-bench")
		env := evaluateEnvironment("Asia/Shanghai", repository, bad)
		if env.BinariesOutsideRepo {
			t.Fatal("inside-repository binary accepted")
		}
		err := environmentError(env, repository, bad)
		if err == nil || !strings.Contains(err.Error(), "binaries must be outside repository") {
			t.Fatalf("want binary containment error, got %v", err)
		}
	})

	t.Run("MYGO_GPU wrong", func(t *testing.T) {
		bad := environment
		bad.MyGoGPU = "1"
		err := environmentError(bad, repository, toolchain)
		if err == nil || !strings.Contains(err.Error(), "MYGO_GPU must be 0") {
			t.Fatalf("want MYGO_GPU error, got %v", err)
		}
	})

	t.Run("CGO_ENABLED wrong", func(t *testing.T) {
		bad := environment
		bad.CGOEnabled = "1"
		err := environmentError(bad, repository, toolchain)
		if err == nil || !strings.Contains(err.Error(), "CGO_ENABLED must be 0") {
			t.Fatalf("want CGO_ENABLED error, got %v", err)
		}
	})

	t.Run("GOTOOLCHAIN wrong", func(t *testing.T) {
		bad := environment
		bad.GoToolchain = "auto"
		err := environmentError(bad, repository, toolchain)
		if err == nil || !strings.Contains(err.Error(), "GOTOOLCHAIN must be local") {
			t.Fatalf("want GOTOOLCHAIN error, got %v", err)
		}
	})

	t.Run("Go too old", func(t *testing.T) {
		bad := toolchain
		bad.GoVersion = "go1.27.2"
		err := environmentError(environment, repository, bad)
		if err == nil || !strings.Contains(err.Error(), "below MyGo's minimum") {
			t.Fatalf("want minimum-Go error, got %v", err)
		}
	})

	t.Run("verified minimum mismatch", func(t *testing.T) {
		bad := toolchain
		bad.MinimumGoVersion = "1.26.0"
		err := environmentError(environment, repository, bad)
		if err == nil || !strings.Contains(err.Error(), "verified MyGo minimum Go") {
			t.Fatalf("want verified-minimum error, got %v", err)
		}
	})

	t.Run("module version mismatch", func(t *testing.T) {
		bad := toolchain
		bad.Module.Version = "v1.0.0-beta.17"
		err := environmentError(environment, repository, bad)
		if err == nil || !strings.Contains(err.Error(), "module version must be") {
			t.Fatalf("want module-version error, got %v", err)
		}
	})

	t.Run("module checksum mismatch", func(t *testing.T) {
		bad := toolchain
		bad.Module.Checksum = "h1:wrong"
		err := environmentError(environment, repository, bad)
		if err == nil || !strings.Contains(err.Error(), "MyGo module checksum mismatch") {
			t.Fatalf("want module-checksum error, got %v", err)
		}
	})
}

func TestParseConfig(t *testing.T) {
	full, err := parseConfig([]string{"--json-out", "/tmp/mygo-full.json"})
	if err != nil {
		t.Fatalf("full defaults rejected: %v", err)
	}
	if full.Profile != "full" || full.Warmup != 2 || full.Samples != 21 || full.Iterations != 1 ||
		full.JSONOut != "/tmp/mygo-full.json" || full.MDOut != "" {
		t.Fatalf("full defaults mismatch: %+v", full)
	}

	smoke, err := parseConfig([]string{"--json-out", "/tmp/mygo-smoke.json", "--smoke"})
	if err != nil {
		t.Fatalf("smoke defaults rejected: %v", err)
	}
	if smoke.Profile != "smoke" || smoke.Warmup != 1 || smoke.Samples != 5 || smoke.Iterations != 1 {
		t.Fatalf("smoke defaults mismatch: %+v", smoke)
	}

	explicit, err := parseConfig([]string{
		"--json-out", "/tmp/mygo-explicit.json",
		"--md-out", "/tmp/mygo-explicit.md",
		"--warmup", "3",
		"--samples", "7",
		"--iterations", "2",
	})
	if err != nil {
		t.Fatalf("explicit config rejected: %v", err)
	}
	if explicit.Warmup != 3 || explicit.Samples != 7 || explicit.Iterations != 2 ||
		explicit.MDOut != "/tmp/mygo-explicit.md" {
		t.Fatalf("explicit config mismatch: %+v", explicit)
	}

	tests := []struct {
		name string
		args []string
	}{
		{"missing json-out", []string{"--samples", "5"}},
		{"full warmup below two", []string{"--json-out", "/tmp/x.json", "--warmup", "1"}},
		{"warmup below one", []string{"--json-out", "/tmp/x.json", "--warmup", "0"}},
		{"samples below five", []string{"--json-out", "/tmp/x.json", "--samples", "4"}},
		{"iterations below one", []string{"--json-out", "/tmp/x.json", "--iterations", "0"}},
		{"smoke warmup mismatch", []string{"--json-out", "/tmp/x.json", "--smoke", "--warmup", "2"}},
		{"positional argument", []string{"--json-out", "/tmp/x.json", "extra"}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if _, err := parseConfig(test.args); err == nil {
				t.Fatalf("parseConfig(%v) accepted invalid arguments", test.args)
			}
		})
	}
}

func TestStateMatchesGate(t *testing.T) {
	pixels := make([]byte, expectedPixLength)
	pixels[0] = 1
	gate := gateFrame{info: FrameInfo{Checksum: "sha256:fixture"}, pix: append([]byte(nil), pixels...)}
	state := renderState{
		img: &image.RGBA{
			Pix:    append([]byte(nil), pixels...),
			Stride: expectedStride,
			Rect:   image.Rect(0, 0, sceneSize, sceneSize),
		},
		acceleratedAll: false,
		scaleAllOne:    true,
	}
	if err := stateMatchesGate(state, gate); err != nil {
		t.Fatalf("matching state rejected: %v", err)
	}

	state.img.Pix[0] = 2
	if err := stateMatchesGate(state, gate); err == nil || !strings.Contains(err.Error(), "differ") {
		t.Fatalf("want pixel-difference error, got %v", err)
	}
	state.img.Pix[0] = 1
	state.acceleratedAll = true
	if err := stateMatchesGate(state, gate); err == nil || !strings.Contains(err.Error(), "CPU path") {
		t.Fatalf("want CPU-path error, got %v", err)
	}
	state.acceleratedAll = false
	state.scaleAllOne = false
	if err := stateMatchesGate(state, gate); err == nil || !strings.Contains(err.Error(), "scale factor") {
		t.Fatalf("want scale-factor error, got %v", err)
	}
	state.img = nil
	if err := stateMatchesGate(state, gate); err == nil || !strings.Contains(err.Error(), "nil image") {
		t.Fatalf("want nil-image error, got %v", err)
	}
}

func TestVersionAtLeastAndNumericVersion(t *testing.T) {
	tests := []struct {
		current string
		minimum string
		want    bool
	}{
		{"go1.27.3", "1.27.3", true},
		{"go1.27.3", "go1.27.3", true},
		{"v1.27.3", "1.27.3", true},
		{"go1.27.2", "1.27.3", false},
		{"go1.28", "1.27.3", true},
		{"go1.27", "1.27.3", false},
		{"go1.27.3", "1.27", true},
		{"not-a-version", "1.27.3", false},
		{"go1.27.3", "bad", false},
	}
	for _, test := range tests {
		if got := versionAtLeast(test.current, test.minimum); got != test.want {
			t.Fatalf("versionAtLeast(%q, %q) = %v, want %v", test.current, test.minimum, got, test.want)
		}
	}
	if _, ok := numericVersion("go1.27.3"); !ok {
		t.Fatal("numericVersion rejected go1.27.3")
	}
	if _, ok := numericVersion("go"); ok {
		t.Fatal("numericVersion accepted go without a number")
	}
}

func TestParseGoDirective(t *testing.T) {
	directory := t.TempDir()
	good := filepath.Join(directory, "good.mod")
	if err := os.WriteFile(good, []byte("module fixture\n\ngo 1.27.3\n\nrequire github.com/egoist/mygo v1.0.0-beta.14\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	version, err := parseGoDirective(good)
	if err != nil || version != expectedMinimumGo {
		t.Fatalf("parseGoDirective(good) = %q, %v; want %q, nil", version, err, expectedMinimumGo)
	}

	missing := filepath.Join(directory, "missing.mod")
	if err := os.WriteFile(missing, []byte("module fixture\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := parseGoDirective(missing); err == nil || !strings.Contains(err.Error(), "no go directive") {
		t.Fatalf("want no-go-directive error, got %v", err)
	}
}

func TestSha256BytesAndHostHelpers(t *testing.T) {
	const emptyDigest = "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	if got := sha256Bytes(true, []byte{}); got != emptyDigest {
		t.Fatalf("sha256Bytes(true, empty) = %s, want %s", got, emptyDigest)
	}
	if got := sha256Bytes(false, []byte{}); got != strings.TrimPrefix(emptyDigest, "sha256:") {
		t.Fatalf("sha256Bytes(false, empty) = %s", got)
	}
	if got := hostArch("amd64"); got != "x86_64" {
		t.Fatalf("hostArch(amd64) = %q, want x86_64", got)
	}
	if got := hostArch("arm64"); got != "aarch64" {
		t.Fatalf("hostArch(arm64) = %q, want aarch64", got)
	}
	if got := hostArch("386"); got != "386" {
		t.Fatalf("hostArch(386) = %q, want 386", got)
	}
	if got := trimNUL("value\x00\x00"); got != "value" {
		t.Fatalf("trimNUL = %q, want value", got)
	}
}

func TestMeasuredScenesAndUnavailableLayerContract(t *testing.T) {
	scenes := measuredScenes()
	wantIDs := []string{"rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform"}
	if len(scenes) != len(wantIDs) {
		t.Fatalf("measuredScenes count = %d, want %d", len(scenes), len(wantIDs))
	}
	for index, scene := range scenes {
		if scene.id != wantIDs[index] {
			t.Fatalf("scene[%d].id = %q, want %q", index, scene.id, wantIDs[index])
		}
		if scene.description == "" {
			t.Fatalf("%s: empty description", scene.id)
		}
		if scene.expectedPainters < 1 {
			t.Fatalf("%s: expectedPainters = %d", scene.id, scene.expectedPainters)
		}
		if scene.coverage.Min <= 0 || scene.coverage.Min >= scene.coverage.Max || scene.coverage.Max > 1 {
			t.Fatalf("%s: invalid coverage bounds %+v", scene.id, scene.coverage)
		}
		if scene.render == nil {
			t.Fatalf("%s: nil render function", scene.id)
		}
		if scene.id == "shadow" {
			if scene.renderControl == nil {
				t.Fatal("shadow scene has no no-blur control")
			}
		} else if scene.renderControl != nil {
			t.Fatalf("%s: unexpected renderControl", scene.id)
		}
	}

	layer := unavailableLayerScene()
	if layer.ID != "layer" || layer.Status != "unavailable" {
		t.Fatalf("layer scene contract mismatch: %+v", layer)
	}
	if layer.Size != nil || layer.Frame != nil || layer.Gate != nil || layer.Statistics != nil ||
		layer.SampleCount != 0 || layer.Iterations != 0 || layer.Warmup != 0 {
		t.Fatalf("unavailable layer must not carry measurements: %+v", layer)
	}
	for _, phrase := range []string{"no public full-surface layer/compositing API", "PushLayer", "not invented"} {
		if !strings.Contains(layer.SkipReason, phrase) {
			t.Fatalf("layer skip reason missing %q", phrase)
		}
	}
}
