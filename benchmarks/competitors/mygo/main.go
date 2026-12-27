package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"image"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const reportKind = "moui-sun-mygo-cpu-bench"

type ColorRGBA struct {
	R uint8 `json:"r"`
	G uint8 `json:"g"`
	B uint8 `json:"b"`
	A uint8 `json:"a"`
}

type CoverageBoundsJSON struct {
	Min float64 `json:"min"`
	Max float64 `json:"max"`
}

type RectBounds struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

type SceneSize struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

type FrameInfo struct {
	Width            int                `json:"width"`
	Height           int                `json:"height"`
	Stride           int                `json:"stride"`
	PixLength        int                `json:"pixLength"`
	Alpha255         int                `json:"alpha255"`
	Checksum         string             `json:"checksum"`
	NonclearPixels   int                `json:"nonclearPixels"`
	NonclearFraction float64            `json:"nonclearFraction"`
	ClearRGBA        ColorRGBA          `json:"clearRGBA"`
	CoverageBounds   CoverageBoundsJSON `json:"coverageBounds"`
}

type SceneSpecificGate struct {
	Kind                      string `json:"kind"`
	Passed                    bool   `json:"passed"`
	LineInkPixels             []int  `json:"lineInkPixels,omitempty"`
	MinimumPerLine            int    `json:"minimumPerLine,omitempty"`
	DestinationNonclearPixels []int  `json:"destinationNonclearPixels,omitempty"`
	MinimumPerDestination     int    `json:"minimumPerDestination,omitempty"`
	BandInkPixels             []int  `json:"bandInkPixels,omitempty"`
	MinimumPerBand            int    `json:"minimumPerBand,omitempty"`
	OutsideNonclear           *int   `json:"outsideNonclear,omitempty"`
	ChangedPixels             *int   `json:"changedPixels,omitempty"`
	ChangedPixelsInsideBand   *int   `json:"changedPixelsInsideBand,omitempty"`
	ChangedPixelsOutsideBand  *int   `json:"changedPixelsOutsideBand,omitempty"`
	MinimumMaterialDifference int    `json:"minimumMaterialDifference,omitempty"`
}

type SceneGate struct {
	Passed                     bool              `json:"passed"`
	DeterministicRepeat        bool              `json:"deterministicRepeat"`
	DeterministicChecksumMatch bool              `json:"deterministicChecksumMatch"`
	RepeatFrameChecksums       []string          `json:"repeatFrameChecksums"`
	TimedFramesMatchGate       bool              `json:"timedFramesMatchGate"`
	TimedFramesChecked         int               `json:"timedFramesChecked"`
	CPUPath                    bool              `json:"cpuPath"`
	ScaleOne                   bool              `json:"scaleOne"`
	PainterCount               int               `json:"painterCount"`
	RootDrawBounds             RectBounds        `json:"rootDrawBounds"`
	ChildDrawBounds            *RectBounds       `json:"childDrawBounds,omitempty"`
	AlphaAll255                bool              `json:"alphaAll255"`
	Nonblank                   bool              `json:"nonblank"`
	ClearMatches               bool              `json:"clearMatches"`
	CoverageWithinBounds       bool              `json:"coverageWithinBounds"`
	SceneSpecific              SceneSpecificGate `json:"sceneSpecific"`
}

type EnvironmentGate struct {
	MyGoGPU             string  `json:"MYGO_GPU"`
	CGOEnabled          string  `json:"CGO_ENABLED"`
	GoToolchain         string  `json:"GOTOOLCHAIN"`
	HeadlessRender      bool    `json:"headlessRender"`
	CPUPath             bool    `json:"cpuPath"`
	ScaleFactor         float64 `json:"scaleFactor"`
	CachesOutsideRepo   bool    `json:"cachesOutsideRepo"`
	BinariesOutsideRepo bool    `json:"binariesOutsideRepo"`
	CleanStart          bool    `json:"cleanStart"`
}

type ShadowControlGate struct {
	Status                     string    `json:"status"`
	BlurredChecksum            string    `json:"blurredChecksum"`
	ControlFrame               FrameInfo `json:"controlFrame"`
	DeterministicRepeat        bool      `json:"deterministicRepeat"`
	DeterministicChecksumMatch bool      `json:"deterministicChecksumMatch"`
	BoundsValid                bool      `json:"boundsValid"`
	AlphaAll255                bool      `json:"alphaAll255"`
	CPUPath                    bool      `json:"cpuPath"`
	ScaleOne                   bool      `json:"scaleOne"`
	ClearMatches               bool      `json:"clearMatches"`
	Nonblank                   bool      `json:"nonblank"`
	ChangedPixels              int       `json:"changedPixels"`
	ChangedPixelsInsideBand    int       `json:"changedPixelsInsideBand"`
	ChangedPixelsOutsideBand   int       `json:"changedPixelsOutsideBand"`
	MaterialBlurChanged        bool      `json:"materialBlurChanged"`
	BandYMin                   int       `json:"bandYMin"`
	BandYMax                   int       `json:"bandYMax"`
}

type CorrectnessGate struct {
	Status        string            `json:"status"`
	Environment   EnvironmentGate   `json:"environment"`
	ShadowControl ShadowControlGate `json:"shadowControl"`
}

type Protocol struct {
	ID             string   `json:"id"`
	SceneWidth     int      `json:"sceneWidth"`
	SceneHeight    int      `json:"sceneHeight"`
	ScaleFactor    float64  `json:"scaleFactor"`
	Warmup         int      `json:"warmup"`
	Samples        int      `json:"samples"`
	Iterations     int      `json:"iterations"`
	BuildMode      string   `json:"buildMode"`
	TimedOperation string   `json:"timedOperation"`
	Clock          string   `json:"clock"`
	Statistic      string   `json:"statistic"`
	SceneIDs       []string `json:"sceneIDs"`
}

type WorkloadBoundary struct {
	Class              string   `json:"class"`
	BaselineClass      string   `json:"baselineClass"`
	Includes           []string `json:"includes"`
	BaselineIncludes   []string `json:"baselineIncludes"`
	Paired             bool     `json:"paired"`
	Pooled             bool     `json:"pooled"`
	RatiosComputed     bool     `json:"ratiosComputed"`
	SuperiorityClaimed bool     `json:"superiorityClaimed"`
	Caveat             string   `json:"caveat"`
}

type HostGPUDevice struct {
	Driver string `json:"driver"`
	Vendor string `json:"vendor"`
	Device string `json:"device"`
	Class  string `json:"class"`
}

type HostGPU struct {
	Physical     string          `json:"physical"`
	Devices      []HostGPUDevice `json:"devices"`
	Acceleration string          `json:"acceleration"`
}

type PowerMode struct {
	Label  string `json:"label"`
	Source string `json:"source"`
}

type LoadAverage struct {
	OneMinute     float64 `json:"oneMinute"`
	FiveMinutes   float64 `json:"fiveMinutes"`
	FifteenMinute float64 `json:"fifteenMinute"`
}

type HostInfo struct {
	OS             string      `json:"os"`
	Distribution   string      `json:"distribution"`
	Version        string      `json:"version"`
	Kernel         string      `json:"kernel"`
	Architecture   string      `json:"architecture"`
	CPUModel       string      `json:"cpuModel"`
	LogicalCPUs    int         `json:"logicalCPUs"`
	Sockets        int         `json:"sockets"`
	PhysicalCores  int         `json:"physicalCores"`
	ThreadsPerCore int         `json:"threadsPerCore"`
	Virtualization string      `json:"virtualization"`
	GPU            HostGPU     `json:"gpu"`
	PowerMode      PowerMode   `json:"powerMode"`
	LoadAverage    LoadAverage `json:"loadAverage"`
	Timezone       string      `json:"timezone"`
}

type ModuleInfo struct {
	Path             string `json:"path"`
	Version          string `json:"version"`
	Checksum         string `json:"checksum"`
	ZipSHA256        string `json:"zipSha256"`
	ModSHA256        string `json:"modSha256"`
	MinimumGoVersion string `json:"minimumGoVersion"`
}

type DependencyInfo struct {
	Path    string `json:"path"`
	Version string `json:"version"`
	Sum     string `json:"sum"`
}

type ToolchainInfo struct {
	GoVersion           string           `json:"goVersion"`
	MinimumGoVersion    string           `json:"minimumGoVersion"`
	GoBinary            string           `json:"goBinary"`
	GoBinarySHA256      string           `json:"goBinarySha256"`
	GOModCache          string           `json:"gomodcache"`
	GOCache             string           `json:"gocache"`
	GOOS                string           `json:"goos"`
	GOARCH              string           `json:"goarch"`
	CGOEnabled          string           `json:"cgoEnabled"`
	GOToolchain         string           `json:"gotoolchain"`
	BuildMode           string           `json:"buildMode"`
	BuildCommand        string           `json:"buildCommand"`
	BuildFlags          []string         `json:"buildFlags"`
	HarnessBinary       string           `json:"harnessBinary"`
	HarnessBinarySHA256 string           `json:"harnessBinarySha256"`
	Module              ModuleInfo       `json:"module"`
	Dependencies        []DependencyInfo `json:"dependencies"`
}

type RepositoryInfo struct {
	Root               string            `json:"root"`
	Head               string            `json:"head"`
	Branch             string            `json:"branch"`
	CleanStart         bool              `json:"cleanStart"`
	DirtyPaths         []string          `json:"dirtyPaths"`
	HarnessFingerprint string            `json:"harnessFingerprint"`
	HarnessFiles       map[string]string `json:"harnessFiles"`
}

type OfficialMainHead struct {
	Commit      string `json:"commit"`
	CommittedAt string `json:"committedAt"`
	ObservedAt  string `json:"observedAt"`
	Note        string `json:"note"`
}

type NewerTag struct {
	Tag         string `json:"tag"`
	Commit      string `json:"commit"`
	PublishedAt string `json:"publishedAt"`
}

type MyGoIdentity struct {
	ID                   string           `json:"id"`
	Name                 string           `json:"name"`
	Repository           string           `json:"repository"`
	Version              string           `json:"version"`
	Commit               string           `json:"commit"`
	PublishedAt          string           `json:"publishedAt"`
	MinimumGoVersion     string           `json:"minimumGoVersion"`
	PinSource            string           `json:"pinSource"`
	PinRationale         string           `json:"pinRationale"`
	IdentityObservedAt   string           `json:"identityObservedAt"`
	NewerTags            []NewerTag       `json:"newerTags"`
	VersionDifference    string           `json:"versionDifference"`
	OfficialMainHead     OfficialMainHead `json:"officialMainHead"`
	RegistryMainEvidence struct {
		Commit     string `json:"commit"`
		ObservedAt string `json:"observedAt"`
		Note       string `json:"note"`
	} `json:"registryMainEvidence"`
}

type BaselineContextRef struct {
	Path               string `json:"path"`
	SHA256             string `json:"sha256"`
	Comparison         string `json:"comparison"`
	Paired             bool   `json:"paired"`
	Pooled             bool   `json:"pooled"`
	RatiosComputed     bool   `json:"ratiosComputed"`
	SuperiorityClaimed bool   `json:"superiorityClaimed"`
}

type Summary struct {
	Measured            int      `json:"measured"`
	Unavailable         int      `json:"unavailable"`
	UnavailableSceneIDs []string `json:"unavailableSceneIds"`
}

type SceneReport struct {
	ID          string      `json:"id"`
	Status      string      `json:"status"`
	Description string      `json:"description"`
	SkipReason  string      `json:"skipReason,omitempty"`
	Size        *SceneSize  `json:"size,omitempty"`
	SampleCount int         `json:"sampleCount,omitempty"`
	Iterations  int         `json:"iterations,omitempty"`
	Warmup      int         `json:"warmup,omitempty"`
	Frame       *FrameInfo  `json:"frame,omitempty"`
	Gate        *SceneGate  `json:"gate,omitempty"`
	Statistics  *Statistics `json:"statistics,omitempty"`
}

type Report struct {
	SchemaVersion    int                `json:"schemaVersion"`
	Kind             string             `json:"kind"`
	Status           string             `json:"status"`
	Profile          string             `json:"profile"`
	ObservedAt       string             `json:"observedAt"`
	ObservedAtUTC    string             `json:"observedAtUtc"`
	ObservedAtLocal  string             `json:"observedAtLocal"`
	Timezone         string             `json:"timezone"`
	Command          []string           `json:"command"`
	Protocol         Protocol           `json:"protocol"`
	WorkloadBoundary WorkloadBoundary   `json:"workloadBoundary"`
	Host             HostInfo           `json:"host"`
	Toolchain        ToolchainInfo      `json:"toolchain"`
	Repository       RepositoryInfo     `json:"repository"`
	MyGo             MyGoIdentity       `json:"mygo"`
	BaselineContext  BaselineContextRef `json:"baselineContext"`
	CorrectnessGate  CorrectnessGate    `json:"correctnessGate"`
	Summary          Summary            `json:"summary"`
	Scenes           []SceneReport      `json:"scenes"`
}

type benchConfig struct {
	Profile    string
	Paired     bool
	Warmup     int
	Samples    int
	Iterations int
	JSONOut    string
	MDOut      string
}

func parseConfig(args []string) (benchConfig, error) {
	config := benchConfig{
		Profile:    "full",
		Warmup:     2,
		Samples:    21,
		Iterations: 1,
	}
	explicitWarmup := false
	explicitSamples := false
	explicitIterations := false

	fs := flag.NewFlagSet("mygo-bench", flag.ContinueOnError)
	fs.SetOutput(os.Stderr)
	smoke := fs.Bool("smoke", false, "use bounded smoke profile (1 warmup, 5 samples, 1 iteration)")
	paired := fs.Bool("paired", false, "paired raster mode: build each scene once with ui.NewTester, then time only Tester.Image() rasterization of the prebuilt display list (requires --warmup 1 --samples 7 --iterations 1)")
	warmup := fs.Int("warmup", config.Warmup, "untimed renders before sampling (full profile requires at least 2)")
	samples := fs.Int("samples", config.Samples, "timed sample batches (minimum 5)")
	iterations := fs.Int("iterations", config.Iterations, "fresh renders per timed sample (minimum 1)")
	jsonOut := fs.String("json-out", "", "required JSON report output path")
	mdOut := fs.String("md-out", "", "optional Markdown summary output path")

	if err := fs.Parse(args); err != nil {
		return config, err
	}
	if fs.NArg() != 0 {
		return config, fmt.Errorf("unexpected positional arguments: %s", strings.Join(fs.Args(), " "))
	}
	fs.Visit(func(f *flag.Flag) {
		switch f.Name {
		case "warmup":
			explicitWarmup = true
		case "samples":
			explicitSamples = true
		case "iterations":
			explicitIterations = true
		}
	})

	config.JSONOut = *jsonOut
	config.MDOut = *mdOut
	if *paired {
		config.Paired = true
		if *smoke {
			return config, errors.New("--paired cannot be combined with --smoke")
		}
		if explicitWarmup && *warmup != 1 {
			return config, fmt.Errorf("--paired requires --warmup 1, got %d", *warmup)
		}
		if explicitSamples && *samples != 7 {
			return config, fmt.Errorf("--paired requires --samples 7, got %d", *samples)
		}
		if explicitIterations && *iterations != 1 {
			return config, fmt.Errorf("--paired requires --iterations 1, got %d", *iterations)
		}
		config.Profile = "paired"
		config.Warmup = 1
		config.Samples = 7
		config.Iterations = 1
	} else if *smoke {
		config.Profile = "smoke"
		if !explicitWarmup {
			config.Warmup = 1
		} else {
			config.Warmup = *warmup
		}
		if !explicitSamples {
			config.Samples = 5
		} else {
			config.Samples = *samples
		}
		if !explicitIterations {
			config.Iterations = 1
		} else {
			config.Iterations = *iterations
		}
		if config.Warmup != 1 || config.Samples != 5 || config.Iterations != 1 {
			return config, errors.New("smoke profile requires exactly --warmup 1 --samples 5 --iterations 1")
		}
	} else {
		config.Warmup = *warmup
		config.Samples = *samples
		config.Iterations = *iterations
	}
	if config.Paired {
		if config.Warmup != 1 || config.Samples != 7 || config.Iterations != 1 {
			return config, fmt.Errorf("--paired requires --warmup 1 --samples 7 --iterations 1, got warmup=%d samples=%d iterations=%d", config.Warmup, config.Samples, config.Iterations)
		}
	}
	if config.Samples < 5 {
		return config, fmt.Errorf("--samples must be at least 5, got %d", config.Samples)
	}
	if config.Iterations < 1 {
		return config, fmt.Errorf("--iterations must be at least 1, got %d", config.Iterations)
	}
	if config.Profile == "full" && config.Warmup < 2 {
		return config, fmt.Errorf("full profile requires --warmup at least 2, got %d", config.Warmup)
	}
	if config.Warmup < 1 {
		return config, fmt.Errorf("--warmup must be at least 1, got %d", config.Warmup)
	}
	if config.JSONOut == "" {
		return config, errors.New("--json-out is required")
	}
	return config, nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintf(os.Stderr, "mygo benchmark failed: %v\n", err)
		os.Exit(1)
	}
}

func run() error {
	config, err := parseConfig(os.Args[1:])
	if err != nil {
		return err
	}

	started := time.Now()
	repository, err := captureRepositoryInfo()
	if err != nil {
		return fmt.Errorf("repository metadata: %w", err)
	}
	host, err := captureHostInfo()
	if err != nil {
		return fmt.Errorf("host metadata: %w", err)
	}
	toolchain, err := captureToolchainInfo(repository.Root)
	if err != nil {
		return fmt.Errorf("toolchain metadata: %w", err)
	}
	mygoIdentity, err := captureMyGoIdentity(toolchain.Module.MinimumGoVersion)
	if err != nil {
		return fmt.Errorf("MyGo identity: %w", err)
	}
	baselineContext, err := captureBaselineContextRef(repository.Root)
	if err != nil {
		return fmt.Errorf("baseline context: %w", err)
	}

	environment := evaluateEnvironment(host.Timezone, repository, toolchain)
	if err := environmentError(environment, repository, toolchain); err != nil {
		return fmt.Errorf("environment gate: %w", err)
	}

	scenes := measuredScenes()
	evaluation, err := evaluateCorrectnessGate(scenes, environment, config)
	if err != nil {
		return fmt.Errorf("correctness gate: %w", err)
	}

	sceneReports := make([]SceneReport, 0, len(scenes)+1)
	for _, scene := range scenes {
		gateFrame, ok := evaluation.frames[scene.id]
		if !ok {
			return fmt.Errorf("%s: missing gate frame", scene.id)
		}
		gate := evaluation.sceneGates[scene.id]
		var statistics Statistics
		var checked int
		var err error
		if config.Paired {
			statistics, checked, err = measurePairedScene(scene, gateFrame, config)
		} else {
			statistics, checked, err = measureScene(scene, gateFrame, config)
		}
		if err != nil {
			return fmt.Errorf("%s: timing/gate: %w", scene.id, err)
		}
		gate.TimedFramesMatchGate = true
		gate.TimedFramesChecked = checked
		gate.Passed = gate.Passed && gate.DeterministicRepeat && gate.DeterministicChecksumMatch &&
			gate.TimedFramesMatchGate && gate.CPUPath && gate.ScaleOne && gate.AlphaAll255 &&
			gate.Nonblank && gate.ClearMatches && gate.CoverageWithinBounds && gate.SceneSpecific.Passed &&
			(len(gate.RepeatFrameChecksums) == 2 && gate.RepeatFrameChecksums[0] == gate.RepeatFrameChecksums[1])
		if !gate.Passed {
			return fmt.Errorf("%s: final correctness gate did not pass", scene.id)
		}
		frameInfo := gateFrame.info
		sceneReports = append(sceneReports, SceneReport{
			ID:          scene.id,
			Status:      "measured",
			Description: scene.description,
			Size:        &SceneSize{Width: sceneSize, Height: sceneSize},
			SampleCount: statistics.SampleCount,
			Iterations:  config.Iterations,
			Warmup:      config.Warmup,
			Frame:       &frameInfo,
			Gate:        &gate,
			Statistics:  &statistics,
		})
	}
	sceneReports = append(sceneReports, unavailableLayerScene())

	correctnessGate := evaluation.correctness
	correctnessGate.Status = "passed"
	if !correctnessGate.Environment.CPUPath || correctnessGate.Environment.ScaleFactor != 1 ||
		correctnessGate.ShadowControl.Status != "passed" {
		return errors.New("final aggregate correctness gate did not pass")
	}
	for _, report := range sceneReports {
		if report.Status == "measured" && (report.Gate == nil || !report.Gate.Passed) {
			return fmt.Errorf("%s: aggregate gate saw failed scene", report.ID)
		}
	}

	timezone := host.Timezone
	location, locationErr := time.LoadLocation(timezone)
	if locationErr != nil {
		location = time.Local
	}
	observedUTC := started.UTC().Format(time.RFC3339)
	observedLocal := started.In(location).Format(time.RFC3339)

	protocol := Protocol{
		ID:             "mygo-headless-cpu-512-v1",
		SceneWidth:     sceneSize,
		SceneHeight:    sceneSize,
		ScaleFactor:    scaleFactor,
		Warmup:         config.Warmup,
		Samples:        config.Samples,
		Iterations:     config.Iterations,
		BuildMode:      "release",
		TimedOperation: "fresh ui.Render(view, 512, 512, 1) with MYGO_GPU=0; each timed render mounts/lays out/paints and allocates a 512x512 RGBA frame",
		Clock:          "Go time.Now/time.Since monotonic wall clock around each fresh ui.Render",
		Statistic:      "per-iteration timing; median; nearest-rank p95; raw samples retained",
		SceneIDs:       []string{"rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform", "layer"},
	}
	if config.Paired {
		protocol.ID = "mygo-paired-raster-512-v1"
		protocol.TimedOperation = "ui.NewTester built once per scene (mount/layout/paint excluded); each timed Tester.Image() rasterizes the prebuilt display list on the CPU with MYGO_GPU=0 and allocates a 512x512 RGBA frame"
		protocol.Clock = "Go time.Now/time.Since monotonic wall clock around each Tester.Image() call"
		protocol.SceneIDs = []string{"rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform"}
	}
	boundary := WorkloadBoundary{
		Class:         "full-headless-render-pipeline",
		BaselineClass: "renderer-frame-work-only",
		Includes: []string{
			"UI tree mount and layout",
			"Paint command construction through public MyGo Painter APIs",
			"CPU rasterization on the MYGO_GPU=0 path",
			"fresh 512x512 *image.RGBA frame allocation",
		},
		BaselineIncludes: []string{
			"Sun/Skia renderer work for a prebuilt draw-command batch",
			"presentation and UI framework overhead excluded by the baseline protocol",
		},
		Paired:             false,
		Pooled:             false,
		RatiosComputed:     false,
		SuperiorityClaimed: false,
		Caveat:             "MyGo's ui.Render includes the full headless mount/layout/paint/raster/allocation pipeline. Published Sun and Skia paired evidence measures renderer-frame work only. These are separate workload classes: compare side-by-side labels only; do not pool data, compute ratios, or infer superiority.",
	}
	if config.Paired {
		boundary = WorkloadBoundary{
			Class:         "paired-raster-prebuilt-display-list",
			BaselineClass: "renderer-frame-work-only",
			Includes: []string{
				"CPU rasterization of a prebuilt display list through Tester.Image() on the MYGO_GPU=0 path",
				"fresh 512x512 *image.RGBA frame allocation per rasterization",
			},
			BaselineIncludes: []string{
				"Sun renderer work for a prebuilt draw-command batch through SunRasterRenderer.render",
				"UI mount, layout, paint-command construction, and presentation excluded on both sides",
			},
			Paired:             true,
			Pooled:             false,
			RatiosComputed:     false,
			SuperiorityClaimed: false,
			Caveat:             "Paired raster workload: the MyGo scene is built once (mount, layout, and paint excluded from timing) and each timed call only rasterizes the prebuilt display list; Sun's prebuilt draw-command batch is the matching renderer-frame work only workload class. This report contains no pooled full-pipeline timings and no superiority claim: do not pool the two workload classes; ratios may only be computed by a paired driver that runs both harnesses interleaved on the same host.",
		}
	}

	reportKind := reportKind
	if config.Paired {
		reportKind = "moui-sun-mygo-paired-cpu-bench"
	}
	report := Report{
		SchemaVersion:    1,
		Kind:             reportKind,
		Status:           "measured",
		Profile:          config.Profile,
		ObservedAt:       observedLocal,
		ObservedAtUTC:    observedUTC,
		ObservedAtLocal:  observedLocal,
		Timezone:         timezone,
		Command:          append([]string(nil), os.Args...),
		Protocol:         protocol,
		WorkloadBoundary: boundary,
		Host:             host,
		Toolchain:        toolchain,
		Repository:       repository,
		MyGo:             mygoIdentity,
		BaselineContext:  baselineContext,
		CorrectnessGate:  correctnessGate,
		Summary: Summary{
			Measured:            len(scenes),
			Unavailable:         1,
			UnavailableSceneIDs: []string{"layer"},
		},
		Scenes: sceneReports,
	}

	if err := writeJSON(config.JSONOut, report); err != nil {
		return fmt.Errorf("write JSON report: %w", err)
	}
	if config.MDOut != "" {
		if err := writeMarkdown(config.MDOut, renderReportMarkdown(report)); err != nil {
			return fmt.Errorf("write Markdown report: %w", err)
		}
	}
	return nil
}

// measurePairedScene builds the scene once with ui.NewTester (mount, layout,
// and paint are untimed), verifies the built scene reproduces the
// full-pipeline gate frame byte-for-byte and that Tester.Image() is pure
// raster (Stats unchanged, pixels unchanged), then times only
// Tester.Image() calls. Each timed raster is checked against the gate
// frame, so a stale or drifting display list fails the run closed.
func measurePairedScene(scene benchScene, gateFrame gateFrame, config benchConfig) (Statistics, int, error) {
	built := scene.buildPaired()
	defer built.close()

	observed := built.observation()
	if err := validateFrameGeometry(observed.img); err != nil {
		return Statistics{}, 0, fmt.Errorf("built scene: %w", err)
	}
	if !bytes.Equal(observed.img.Pix, gateFrame.pix) {
		return Statistics{}, 0, fmt.Errorf("built scene pixels differ from full-pipeline gate frame %s", gateFrame.info.Checksum)
	}
	if observed.painterCount != scene.expectedPainters {
		return Statistics{}, 0, fmt.Errorf("built scene painter count = %d, want %d", observed.painterCount, scene.expectedPainters)
	}
	if observed.acceleratedAll {
		return Statistics{}, 0, errors.New("built scene did not stay on the CPU path")
	}
	if !observed.scaleAllOne {
		return Statistics{}, 0, errors.New("built scene did not stay at scale factor 1")
	}

	before := built.tester.Stats()
	warmup := built.raster()
	if err := rasterMatchesGate(scene, warmup, gateFrame); err != nil {
		return Statistics{}, 0, fmt.Errorf("warmup raster: %w", err)
	}
	if after := built.tester.Stats(); after != before {
		return Statistics{}, 0, fmt.Errorf("Tester.Image() changed engine stats (%+v -> %+v); raster is not pure display-list rasterization", before, after)
	}

	checked := 0
	samples := make([]float64, 0, config.Samples*config.Iterations)
	for sample := 0; sample < config.Samples; sample++ {
		for iteration := 0; iteration < config.Iterations; iteration++ {
			start := time.Now()
			img := built.raster()
			elapsed := time.Since(start)
			if err := rasterMatchesGate(scene, img, gateFrame); err != nil {
				return Statistics{}, checked, fmt.Errorf("timed sample %d iteration %d: %w", sample+1, iteration+1, err)
			}
			checked++
			samples = append(samples, elapsed.Seconds()*1000)
		}
	}
	if len(samples) == 0 {
		return Statistics{}, checked, errors.New("no paired raster samples collected")
	}
	if after := built.tester.Stats(); after != before {
		return Statistics{}, checked, fmt.Errorf("timed Tester.Image() calls changed engine stats (%+v -> %+v); raster is not pure display-list rasterization", before, after)
	}
	statistics := computeStatistics(samples)
	if err := validateStatistics(scene.id, statistics); err != nil {
		return Statistics{}, checked, err
	}
	return statistics, checked, nil
}

func rasterMatchesGate(scene benchScene, img *image.RGBA, gate gateFrame) error {
	if img == nil {
		return errors.New("raster returned nil image")
	}
	if err := validateFrameGeometry(img); err != nil {
		return err
	}
	if !bytes.Equal(img.Pix, gate.pix) {
		return fmt.Errorf("raster pixels differ from gate frame %s", gate.info.Checksum)
	}
	return nil
}

func measureScene(scene benchScene, gateFrame gateFrame, config benchConfig) (Statistics, int, error) {
	checked := 0
	for warmup := 0; warmup < config.Warmup; warmup++ {
		state := scene.render()
		if err := stateMatchesGate(state, gateFrame); err != nil {
			return Statistics{}, checked, fmt.Errorf("warmup frame %d: %w", warmup+1, err)
		}
	}

	samples := make([]float64, 0, config.Samples*config.Iterations)
	for sample := 0; sample < config.Samples; sample++ {
		for iteration := 0; iteration < config.Iterations; iteration++ {
			start := time.Now()
			state := scene.render()
			elapsed := time.Since(start)
			if err := stateMatchesGate(state, gateFrame); err != nil {
				return Statistics{}, checked, fmt.Errorf("timed sample %d iteration %d: %w", sample+1, iteration+1, err)
			}
			checked++
			samples = append(samples, elapsed.Seconds()*1000)
		}
	}
	if len(samples) == 0 {
		return Statistics{}, checked, errors.New("no timed samples collected")
	}
	statistics := computeStatistics(samples)
	if err := validateStatistics(scene.id, statistics); err != nil {
		return Statistics{}, checked, err
	}
	return statistics, checked, nil
}

func stateMatchesGate(state renderState, gate gateFrame) error {
	if state.img == nil {
		return errors.New("fresh render returned nil image")
	}
	if !bytes.Equal(state.img.Pix, gate.pix) {
		return fmt.Errorf("fresh render pixels differ from gate frame %s", gate.info.Checksum)
	}
	if state.acceleratedAll {
		return errors.New("fresh render did not stay on the CPU path")
	}
	if !state.scaleAllOne {
		return errors.New("fresh render did not stay at scale factor 1")
	}
	return nil
}

func writeJSON(path string, value any) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}

func writeMarkdown(path string, text string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, []byte(text), 0o644)
}

func renderReportMarkdown(report Report) string {
	paired := report.Profile == "paired"
	var out strings.Builder
	if paired {
		fmt.Fprintf(&out, "# MyGo paired CPU raster benchmark\n\n")
	} else {
		fmt.Fprintf(&out, "# MyGo headless CPU benchmark\n\n")
	}
	fmt.Fprintf(&out, "- Status: `%s`\n", report.Status)
	fmt.Fprintf(&out, "- Observed: `%s` (UTC `%s`, `%s`)\n", report.ObservedAtLocal, report.ObservedAtUTC, report.Timezone)
	fmt.Fprintf(&out, "- Profile: `%s`, %d warmup, %d sample batches, %d iteration per sample\n",
		report.Profile, report.Protocol.Warmup, report.Protocol.Samples, report.Protocol.Iterations)
	fmt.Fprintf(&out, "- Surface: %dx%d at scale %.1f on `MYGO_GPU=0`\n", report.Protocol.SceneWidth, report.Protocol.SceneHeight, report.Protocol.ScaleFactor)
	fmt.Fprintf(&out, "- Workload class: `%s`\n", report.WorkloadBoundary.Class)
	fmt.Fprintf(&out, "- Caveat: %s\n\n", report.WorkloadBoundary.Caveat)

	fmt.Fprintf(&out, "## Scene results\n\n")
	fmt.Fprintf(&out, "| scene | status | median ms | p95 ms | samples | checksum | nonclear coverage | correctness |\n")
	fmt.Fprintf(&out, "| --- | --- | ---: | ---: | ---: | --- | ---: | --- |\n")
	for _, scene := range report.Scenes {
		if scene.Status == "unavailable" {
			fmt.Fprintf(&out, "| %s | unavailable | — | — | — | — | — | skipped: %s |\n", scene.ID, escapeMarkdownCell(scene.SkipReason))
			continue
		}
		fmt.Fprintf(&out, "| %s | measured | %.6f | %.6f | %d | `%s` | %.4f | passed |\n",
			scene.ID, scene.Statistics.MedianMs, scene.Statistics.P95Ms, scene.Statistics.SampleCount,
			scene.Frame.Checksum, scene.Frame.NonclearFraction)
	}
	if paired {
		fmt.Fprintf(&out, "\nNo timings exist for unavailable scenes. Timed values are CPU rasterization of a prebuilt display list only (mount, layout, and paint excluded); they are not comparable with full-pipeline `ui.Render` timings. This report contains no Sun/Skia ratios, pooled timings, or superiority claim.\n\n")
	} else {
		fmt.Fprintf(&out, "\nNo timings exist for unavailable scenes. This report contains no Sun/Skia ratios, pooled timings, or superiority claim.\n\n")
	}

	fmt.Fprintf(&out, "## Correctness gate\n\n")
	fmt.Fprintf(&out, "- Status: `%s`; two fresh renders per scene matched byte-for-byte and by SHA-256.\n", report.CorrectnessGate.Status)
	if paired {
		fmt.Fprintf(&out, "- `MYGO_GPU=%s`, CPU path observed, scale factor %.1f, headless `ui.Render` gate only; timed values are `Tester.Image()` rasterizations of the prebuilt display list built once per scene.\n",
			report.CorrectnessGate.Environment.MyGoGPU, report.CorrectnessGate.Environment.ScaleFactor)
	} else {
		fmt.Fprintf(&out, "- `MYGO_GPU=%s`, CPU path observed, scale factor %.1f, headless `ui.Render` only.\n",
			report.CorrectnessGate.Environment.MyGoGPU, report.CorrectnessGate.Environment.ScaleFactor)
	}
	fmt.Fprintf(&out, "- Shadow blur was deterministic and changed %d pixels vs the no-blur control (%d inside y=%d..%d, %d outside that band); control checksum `%s`.\n",
		report.CorrectnessGate.ShadowControl.ChangedPixels,
		report.CorrectnessGate.ShadowControl.ChangedPixelsInsideBand,
		report.CorrectnessGate.ShadowControl.BandYMin,
		report.CorrectnessGate.ShadowControl.BandYMax,
		report.CorrectnessGate.ShadowControl.ChangedPixelsOutsideBand,
		report.CorrectnessGate.ShadowControl.ControlFrame.Checksum)
	fmt.Fprintf(&out, "- Timed/warmup renders matched the gate frame for every measured scene.\n\n")

	fmt.Fprintf(&out, "## Measurement metadata\n\n")
	fmt.Fprintf(&out, "- Host: %s, %s, kernel `%s`, `%s`, %s, %d logical CPUs (%d sockets, %d physical cores, %d thread/core), virtualization `%s`.\n",
		report.Host.Distribution, report.Host.Architecture, report.Host.Kernel,
		report.Host.CPUModel, report.Host.OS, report.Host.LogicalCPUs, report.Host.Sockets,
		report.Host.PhysicalCores, report.Host.ThreadsPerCore, report.Host.Virtualization)
	fmt.Fprintf(&out, "- GPU: %s; acceleration: %s.\n", report.Host.GPU.Physical, report.Host.GPU.Acceleration)
	fmt.Fprintf(&out, "- Power mode: `%s` (%s). Load average: %.2f / %.2f / %.2f.\n",
		report.Host.PowerMode.Label, report.Host.PowerMode.Source,
		report.Host.LoadAverage.OneMinute, report.Host.LoadAverage.FiveMinutes, report.Host.LoadAverage.FifteenMinute)
	fmt.Fprintf(&out, "- Toolchain: `%s` (minimum `%s`), `GOTOOLCHAIN=%s`, `CGO_ENABLED=%s`, Go `%s/%s`.\n",
		report.Toolchain.GoVersion, report.Toolchain.MinimumGoVersion,
		report.Toolchain.GOToolchain, report.Toolchain.CGOEnabled,
		report.Toolchain.GOOS, report.Toolchain.GOARCH)
	fmt.Fprintf(&out, "- Harness binary SHA-256: `%s`; Go binary SHA-256: `%s`.\n",
		report.Toolchain.HarnessBinarySHA256, report.Toolchain.GoBinarySHA256)
	fmt.Fprintf(&out, "- MyGo: `%s` at `%s` (published `%s`); official main observed at `%s`.\n",
		report.MyGo.Version, report.MyGo.Commit, report.MyGo.PublishedAt, report.MyGo.OfficialMainHead.Commit)
	fmt.Fprintf(&out, "- Repository: branch `%s`, clean start `%t`, head `%s`, harness fingerprint `%s`.\n",
		report.Repository.Branch, report.Repository.CleanStart, report.Repository.Head, report.Repository.HarnessFingerprint)
	fmt.Fprintf(&out, "- Baseline context: `%s` at `%s`; separate labels only, paired=%t, pooled=%t, ratios=%t, superiority=%t.\n",
		report.BaselineContext.Path, report.BaselineContext.SHA256, report.BaselineContext.Paired,
		report.BaselineContext.Pooled, report.BaselineContext.RatiosComputed, report.BaselineContext.SuperiorityClaimed)
	return out.String()
}

func escapeMarkdownCell(text string) string {
	return strings.ReplaceAll(text, "|", `\|`)
}
