package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"hash/fnv"
	"image"
	"image/png"
	"math"
	"os"
	"runtime"
	"sort"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

const (
	pinnedTag       = "v0.7.1-nightly.20261227"
	pinnedTagObject = "cd4cd4ed6ed5ce11dc68026dbee44f3641695715"
	pinnedCommit    = "06aaa171e966189e5dfdf5729cbfae9d06911d65"
	nsgoGoMod       = "go 1.27.5"
	pinnedFontSHA   = "5c1247acef7f2b8522a31742c76d6adcb5569bacc0be7ceaa4dc39dd252ce895"
)

type options struct {
	warmup    int
	samples   int
	font      string
	jsonOut   string
	mdOut     string
	only      string
	hostCPU   string
	hostGPU   string
	power     string
	goVersion string
	buildMode string
	playback  bool
}

type sceneStatistics struct {
	MedianMs  float64   `json:"medianMs"`
	P95Ms     float64   `json:"p95Ms"`
	MinMs     float64   `json:"minMs"`
	MaxMs     float64   `json:"maxMs"`
	MeanMs    float64   `json:"meanMs"`
	SamplesMs []float64 `json:"samplesMs"`
}

type sceneResult struct {
	ID                  string          `json:"id"`
	Description         string          `json:"description"`
	Size                sceneSize       `json:"size"`
	Iterations          int             `json:"iterations"`
	SampleCount         int             `json:"sampleCount"`
	Checksum            string          `json:"checksum"`
	RepeatChecksum      string          `json:"repeatChecksum"`
	PngSha256           string          `json:"pngSha256"`
	PngBytes            int             `json:"pngBytes"`
	NonzeroPixels       int             `json:"nonzeroPixels"`
	OpaquePixels        int             `json:"opaquePixels"`
	DistinctPixels      int             `json:"distinctPixels"`
	UnsupportedCommands int             `json:"unsupportedCommands"`
	Correctness         correctnessGate `json:"correctness"`
	Statistics          sceneStatistics `json:"statistics"`
}

type correctnessGate struct {
	Gate      string `json:"gate"`
	Reference string `json:"reference"`
}

type sceneSize struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

type report struct {
	SchemaVersion int                `json:"schemaVersion"`
	Kind          string             `json:"kind"`
	ObservedAt    string             `json:"observedAt"`
	Timezone      string             `json:"timezone"`
	Framework     framework          `json:"framework"`
	Hardware      hardware           `json:"hardware"`
	Methodology   methodology        `json:"methodology"`
	WorkloadClass string             `json:"workloadClass"`
	Scenes        []sceneResult      `json:"scenes"`
	Unsupported   []unsupportedScene `json:"unsupported"`
	Notes         []string           `json:"notes"`
}

type framework struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Version      string `json:"version"`
	Commit       string `json:"commit"`
	Repository   string `json:"repository"`
	BinarySha256 string `json:"binarySha256"`
}

type hardware struct {
	OS        string `json:"os"`
	Arch      string `json:"arch"`
	CPU       string `json:"cpu"`
	GPU       string `json:"gpu"`
	PowerMode string `json:"powerMode"`
}

type methodology struct {
	SceneWidth  int     `json:"sceneWidth"`
	SceneHeight int     `json:"sceneHeight"`
	ScaleFactor float64 `json:"scaleFactor"`
	Warmup      int     `json:"warmup"`
	Samples     int     `json:"samples"`
	Iterations  int     `json:"iterations"`
	BuildMode   string  `json:"buildMode"`
	Clock       string  `json:"clock"`
	Statistic   string  `json:"statistic"`
	FontPath    string  `json:"fontPath"`
	FontSha256  string  `json:"fontSha256"`
	EntryPoint  string  `json:"entryPoint"`
}

type unsupportedScene struct {
	ID       string `json:"id"`
	Reason   string `json:"reason"`
	Boundary string `json:"boundary"`
}

// entryPoint names the timed boundary. In --playback mode the Drawing is
// built once outside the timer, so only Render is timed; in the default
// mode Drawing construction is inside the timer.
func entryPoint(playback bool) string {
	if playback {
		return "nsgotest.Render only (prebuilt Drawing; layer Source() recorded once) -> internal/platform/linux.RenderDrawing (Cairo image surface, Pango text)"
	}
	return "nsgotest.Render including Drawing construction -> internal/platform/linux.RenderDrawing (Cairo image surface, Pango text)"
}

func digest(img *image.RGBA) string {
	h := fnv.New32a()
	h.Write(img.Pix)
	return fmt.Sprintf("fnv1a32:%08x", h.Sum32())
}

type pixelStats struct {
	nonzero  int
	opaque   int
	distinct int
}

func checkPixels(img *image.RGBA) (pixelStats, error) {
	if img.Bounds() != image.Rect(0, 0, sceneWidth, sceneHeight) {
		return pixelStats{}, fmt.Errorf("unexpected bounds: %v", img.Bounds())
	}
	if len(img.Pix) != sceneWidth*sceneHeight*4 {
		return pixelStats{}, fmt.Errorf("unexpected pix length: got %d want %d", len(img.Pix), sceneWidth*sceneHeight*4)
	}
	seen := make(map[uint32]struct{}, 256)
	var stats pixelStats
	for i := 0; i < len(img.Pix); i += 4 {
		r, g, b, a := img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3]
		if r > a || g > a || b > a {
			return pixelStats{}, fmt.Errorf("non-premultiplied pixel at byte %d: r=%d g=%d b=%d a=%d", i, r, g, b, a)
		}
		if a != 0 {
			stats.nonzero++
			if a == 255 {
				stats.opaque++
			}
			seen[uint32(r)<<24|uint32(g)<<16|uint32(b)<<8|uint32(a)] = struct{}{}
		}
	}
	stats.distinct = len(seen)
	return stats, nil
}

func computeStats(samples []float64) sceneStatistics {
	sorted := append([]float64(nil), samples...)
	sort.Float64s(sorted)
	n := len(sorted)
	var mean float64
	for _, v := range sorted {
		mean += v
	}
	mean /= float64(n)
	p95Idx := int(math.Ceil(0.95*float64(n))) - 1
	if p95Idx < 0 {
		p95Idx = 0
	}
	if p95Idx >= n {
		p95Idx = n - 1
	}
	return sceneStatistics{
		MedianMs:  sorted[(n-1)/2],
		P95Ms:     sorted[p95Idx],
		MinMs:     sorted[0],
		MaxMs:     sorted[n-1],
		MeanMs:    mean,
		SamplesMs: sorted,
	}
}

// buildDrawing constructs one Drawing for the scene. For the scoped layer
// scene the Scope lives for the whole measurement loop so offscreen layers
// resolve exactly as in the public API. The Drawing is rebuilt per render in
// the default (build+render) mode and built exactly once in --playback
// mode, which times only Render: nsgotest.Render does not consume the
// recorded ops (re-rendering one Drawing is byte-identical), and a clean
// offscreen Source() returns the recorded snapshot without re-running its
// draw callback, so playback isolates the same raster-only work class as
// Sun's render(commands) over a prebuilt command batch.
func buildDrawing(spec sceneSpec, engine core.TextEngine, scope *core.Scope) *core.Drawing {
	d := core.NewDrawing(engine)
	if spec.buildScoped != nil {
		spec.buildScoped(scope, d)
		return d
	}
	spec.build(d)
	return d
}

func renderScene(spec sceneSpec, engine core.TextEngine, opts options, fontSha string) (sceneResult, error) {
	scope := core.NewRoot(core.RootOptions{})
	defer scope.Dispose()
	var playbackDrawing *core.Drawing
	if opts.playback {
		playbackDrawing = buildDrawing(spec, engine, scope)
	}
	render := func() (*image.RGBA, error) {
		d := playbackDrawing
		if d == nil {
			d = buildDrawing(spec, engine, scope)
		}
		return nsgotest.Render(d, core.Size{Width: sceneWidth, Height: sceneHeight}, 1)
	}
	first, err := render()
	if err != nil {
		return sceneResult{}, fmt.Errorf("first render: %w", err)
	}
	second, err := render()
	if err != nil {
		return sceneResult{}, fmt.Errorf("second render: %w", err)
	}
	stats1, err := checkPixels(first)
	if err != nil {
		return sceneResult{}, err
	}
	stats2, err := checkPixels(second)
	if err != nil {
		return sceneResult{}, err
	}
	if digest(first) != digest(second) {
		return sceneResult{}, fmt.Errorf("repeat digest mismatch: %s vs %s", digest(first), digest(second))
	}
	if stats1.nonzero == 0 || stats1.opaque == 0 || stats1.distinct < 2 {
		return sceneResult{}, fmt.Errorf("blank or uniform output: nonzero=%d opaque=%d distinct=%d", stats1.nonzero, stats1.opaque, stats1.distinct)
	}
	if stats1 != stats2 {
		return sceneResult{}, fmt.Errorf("pixel statistics differ between renders")
	}
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, first); err != nil {
		return sceneResult{}, fmt.Errorf("png encode: %w", err)
	}
	decoded, err := png.Decode(bytes.NewReader(pngBuf.Bytes()))
	if err != nil {
		return sceneResult{}, fmt.Errorf("png decode: %w", err)
	}
	if decoded.Bounds() != image.Rect(0, 0, sceneWidth, sceneHeight) {
		return sceneResult{}, fmt.Errorf("decoded PNG bounds differ: %v", decoded.Bounds())
	}
	pngSum := sha256.Sum256(pngBuf.Bytes())
	expected := digest(first)
	for i := 0; i < opts.warmup; i++ {
		if _, err := render(); err != nil {
			return sceneResult{}, fmt.Errorf("warmup %d: %w", i, err)
		}
	}
	var samples []float64
	for i := 0; i < opts.samples; i++ {
		start := time.Now()
		img, err := render()
		elapsed := float64(time.Since(start).Microseconds()) / 1000
		if err != nil {
			return sceneResult{}, fmt.Errorf("sample %d: %w", i, err)
		}
		if got := digest(img); got != expected {
			return sceneResult{}, fmt.Errorf("sample %d digest mismatch: %s vs %s", i, got, expected)
		}
		samples = append(samples, elapsed)
	}
	return sceneResult{
		ID:                  spec.id,
		Description:         spec.description,
		Size:                sceneSize{Width: sceneWidth, Height: sceneHeight},
		Iterations:          1,
		SampleCount:         len(samples),
		Checksum:            expected,
		RepeatChecksum:      digest(second),
		PngSha256:           hex.EncodeToString(pngSum[:]),
		PngBytes:            pngBuf.Len(),
		NonzeroPixels:       stats1.nonzero,
		OpaquePixels:        stats1.opaque,
		DistinctPixels:      stats1.distinct,
		UnsupportedCommands: 0,
		Correctness: correctnessGate{
			Gate:      "passed",
			Reference: "repeat-digest+premultiplied-rgba+nonblank+png-roundtrip",
		},
		Statistics: computeStats(samples),
	}, nil
}

func main() {
	var opts options
	flag.IntVar(&opts.warmup, "warmup", 1, "untimed warmup renders per scene (minimum 1)")
	flag.IntVar(&opts.samples, "samples", 7, "measured samples per scene (minimum 5)")
	flag.StringVar(&opts.font, "font", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "pinned DejaVu Sans Bold font file")
	flag.StringVar(&opts.jsonOut, "json-out", "", "write JSON report to this path")
	flag.StringVar(&opts.mdOut, "md-out", "", "write Markdown report to this path")
	flag.StringVar(&opts.only, "only", "", "run only one scene id")
	flag.StringVar(&opts.hostCPU, "host-cpu", "", "host CPU label (required for a report)")
	flag.StringVar(&opts.hostGPU, "host-gpu", "", "host GPU label (required for a report)")
	flag.StringVar(&opts.power, "power-mode", "", "host power-mode label (required for a report)")
	flag.StringVar(&opts.goVersion, "go-version", "", "Go toolchain version used to build (default: runtime.Version)")
	flag.StringVar(&opts.buildMode, "build-mode", "", "build profile recorded in the report: debug or release (required)")
	flag.BoolVar(&opts.playback, "playback", false, "build each Drawing once (layer Source() recorded once) and time only nsgotest.Render; the Sun cpu_bench analogue for the matched scenes")
	flag.Parse()
	if opts.warmup < 1 {
		fmt.Fprintln(os.Stderr, "nsgo-bench: --warmup must be at least 1")
		os.Exit(2)
	}
	if opts.samples < 5 {
		fmt.Fprintln(os.Stderr, "nsgo-bench: --samples must be at least 5")
		os.Exit(2)
	}
	if opts.jsonOut == "" || opts.mdOut == "" {
		fmt.Fprintln(os.Stderr, "nsgo-bench: --json-out and --md-out are required")
		os.Exit(2)
	}
	if opts.buildMode != "debug" && opts.buildMode != "release" {
		fmt.Fprintln(os.Stderr, "nsgo-bench: --build-mode must be debug or release (record the profile actually used; no default)")
		os.Exit(2)
	}
	if opts.hostCPU == "" || opts.hostGPU == "" || opts.power == "" {
		fmt.Fprintln(os.Stderr, "nsgo-bench: --host-cpu, --host-gpu and --power-mode are required (no inferred hardware labels)")
		os.Exit(2)
	}
	engine := nsgotest.PlatformTextEngine()
	if engine == nil {
		fmt.Fprintln(os.Stderr, "nsgo-bench: nsgotest.PlatformTextEngine() returned nil; Pango/Cairo unavailable")
		os.Exit(3)
	}
	fontData, err := os.ReadFile(opts.font)
	if err != nil {
		fmt.Fprintf(os.Stderr, "nsgo-bench: read font: %v\n", err)
		os.Exit(3)
	}
	fontSum := sha256.Sum256(fontData)
	if got := hex.EncodeToString(fontSum[:]); got != pinnedFontSHA {
		fmt.Fprintf(os.Stderr, "nsgo-bench: font SHA-256 mismatch: got %s want %s (fail closed; refusing to measure with an unpinned font)\n", got, pinnedFontSHA)
		os.Exit(3)
	}
	if err := nsgotest.RegisterFont(fontData); err != nil {
		fmt.Fprintf(os.Stderr, "nsgo-bench: RegisterFont: %v\n", err)
		os.Exit(3)
	}
	goVersion := opts.goVersion
	if goVersion == "" {
		goVersion = runtime.Version()
	}
	scenes := allScenes()
	if opts.only != "" {
		var filtered []sceneSpec
		for _, s := range scenes {
			if s.id == opts.only {
				filtered = append(filtered, s)
			}
		}
		if len(filtered) == 0 {
			fmt.Fprintf(os.Stderr, "nsgo-bench: unknown scene %q\n", opts.only)
			os.Exit(2)
		}
		scenes = filtered
	}
	exe, _ := os.Executable()
	var exeSum string
	if data, err := os.ReadFile(exe); err == nil {
		sum := sha256.Sum256(data)
		exeSum = hex.EncodeToString(sum[:])
	}
	now := time.Now()
	rep := report{
		SchemaVersion: 1,
		Kind:          "moui-sun-competitive-bench-report",
		ObservedAt:    now.Format("2006-01-02"),
		Timezone:      now.Format("-07:00"),
		Framework: framework{
			ID: "nsgo", Name: "NSGo", Version: pinnedTag, Commit: pinnedCommit,
			Repository: "https://github.com/nsgo-dev/nsgo", BinarySha256: exeSum,
		},
		Hardware: hardware{
			OS: runtime.GOOS, Arch: runtime.GOARCH, CPU: opts.hostCPU, GPU: opts.hostGPU, PowerMode: opts.power,
		},
		Methodology: methodology{
			SceneWidth: sceneWidth, SceneHeight: sceneHeight, ScaleFactor: 1,
			Warmup: opts.warmup, Samples: opts.samples, Iterations: 1,
			BuildMode: opts.buildMode, Clock: "time.Now monotonic (Go time.Since)", Statistic: "median with nearest-rank p95",
			FontPath: opts.font, FontSha256: hex.EncodeToString(fontSum[:]),
			EntryPoint: entryPoint(opts.playback),
		},
		WorkloadClass: "headless-cairo-drawing",
		Unsupported: []unsupportedScene{
			{ID: "shadow", Reason: "Sun live full-surface blur filter has no public NSGo Drawing equivalent", Boundary: "cards-only port recorded as shadow-cards-only; full shadow scene unsupported"},
			{ID: "native-gtk4-frame", Reason: "no displayless GTK4/GSK native frame path; Scope.Capture returns CodeUnavailable", Boundary: "native display scenes unsupported without a display-backed run"},
			{ID: "gtk4-app-capture", Reason: "app.CaptureSurface is a test hook returning arbitrary bytes, not a renderer", Boundary: "rejected as evidence"},
		},
		Notes: []string{
			"Headless Cairo drawing only; not a GTK4/GSK native frame, app, or presentation measurement.",
			"Do not pool with Sun frame timings; checksums are workload-local and never establish superiority.",
			"Playback mode times Render over a prebuilt Drawing only; the default mode also times Drawing construction. Pool only with a Sun measurement whose timed boundary matches this mode.",
			"NSGo pin " + pinnedTag + " tag object " + pinnedTagObject + " dereferences to " + pinnedCommit + "; NSGo go.mod floor is " + nsgoGoMod + "; built with " + goVersion + " in " + opts.buildMode + " mode.",
			"Font pinned by SHA-256 in methodology.fontSha256; render fails closed if Pango/Cairo or the font is unavailable.",
		},
	}
	for _, spec := range scenes {
		result, err := renderScene(spec, engine, opts, hex.EncodeToString(fontSum[:]))
		if err != nil {
			fmt.Fprintf(os.Stderr, "nsgo-bench: scene %s: %v\n", spec.id, err)
			os.Exit(4)
		}
		rep.Scenes = append(rep.Scenes, result)
		fmt.Printf("scene %s checksum=%s repeat=%s nonzero=%d opaque=%d distinct=%d pngBytes=%d medianMs=%.3f p95Ms=%.3f\n",
			result.ID, result.Checksum, result.RepeatChecksum, result.NonzeroPixels, result.OpaquePixels, result.DistinctPixels, result.PngBytes, result.Statistics.MedianMs, result.Statistics.P95Ms)
	}
	data, err := json.MarshalIndent(rep, "", "  ")
	if err != nil {
		fmt.Fprintf(os.Stderr, "nsgo-bench: marshal: %v\n", err)
		os.Exit(5)
	}
	if err := os.WriteFile(opts.jsonOut, append(data, '\n'), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "nsgo-bench: write %s: %v\n", opts.jsonOut, err)
		os.Exit(5)
	}
	if err := os.WriteFile(opts.mdOut, renderMarkdown(rep), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "nsgo-bench: write %s: %v\n", opts.mdOut, err)
		os.Exit(5)
	}
}

func renderMarkdown(rep report) []byte {
	var b bytes.Buffer
	fmt.Fprintf(&b, "# NSGo headless Cairo drawing report\n\n")
	fmt.Fprintf(&b, "Workload class: `%s`. NSGo `%s` at `%s`, built with Go `%s` on `%s/%s`.\n\n",
		rep.WorkloadClass, rep.Framework.Version, rep.Framework.Commit, rep.Methodology.EntryPoint, rep.Hardware.OS, rep.Hardware.Arch)
	fmt.Fprintf(&b, "Method: 512x512 at scale 1, %d warmup, %d samples, 1 iteration per sample. Timings include Drawing construction plus `nsgotest.Render`.\n\n", rep.Methodology.Warmup, rep.Methodology.Samples)
	b.WriteString("| scene | checksum | repeat | median ms | p95 ms | nonzero | opaque | distinct | png bytes |\n")
	b.WriteString("| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |\n")
	for _, s := range rep.Scenes {
		fmt.Fprintf(&b, "| %s | `%s` | `%s` | %.3f | %.3f | %d | %d | %d | %d |\n",
			s.ID, s.Checksum, s.RepeatChecksum, s.Statistics.MedianMs, s.Statistics.P95Ms, s.NonzeroPixels, s.OpaquePixels, s.DistinctPixels, s.PngBytes)
	}
	b.WriteString("\nUnsupported:\n\n")
	for _, u := range rep.Unsupported {
		fmt.Fprintf(&b, "- `%s`: %s (%s)\n", u.ID, u.Reason, u.Boundary)
	}
	b.WriteString("\nThis is headless Cairo drawing evidence only, not a GTK4/GSK native frame or app measurement. No superiority claim is made.\n")
	return b.Bytes()
}
