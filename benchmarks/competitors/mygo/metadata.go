package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	mygoRepository          = "https://github.com/egoist/mygo"
	mygoPinnedVersion       = "v1.0.0-beta.14"
	mygoPinnedCommit        = "de401c21db371f73ddabc8e84c596c78105f31ac"
	mygoPinnedPublishedAt   = "2026-12-17T19:24:32Z"
	expectedMinimumGo       = "1.27.3"
	expectedModuleChecksum  = "h1:4H3bIkT94odXl/WHvI5QoVVt96+JXWMOJY/EyUUiw64="
	expectedZipSHA256       = "947fde08adc78a2aef6bc68f4df242fe131483dfc56b37b6aada4d1b171fc796"
	expectedModSHA256       = "cfc505739c6538d940370ecf375d1f4e6e97eafb7488f3dbb6c546cac41e740f"
	baselineContextRelative = "benchmarks/competitors/mygo/baseline-context.json"
)

var harnessSourceFiles = []string{
	"go.mod",
	"go.sum",
	"main.go",
	"scenes.go",
	"gate.go",
	"stats.go",
	"metadata.go",
	"paired_test.go",
	"validate-paired-comparison.mjs",
	"validate-paired-comparison.test.mjs",
	"stats_test.go",
	"gate_test.go",
	"validate-report.mjs",
	"validate-report.test.mjs",
	"repeat-consistency.mjs",
	"repeat-consistency.test.mjs",
	"test-fixture.mjs",
	"baseline-context.json",
	"baseline-context.md",
	"README.md",
}

func sha256Bytes(prefix bool, data []byte) string {
	sum := sha256.Sum256(data)
	digest := hex.EncodeToString(sum[:])
	if prefix {
		return "sha256:" + digest
	}
	return digest
}

func sha256File(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return sha256Bytes(true, data), nil
}

func runTextCommand(name string, args ...string) (string, error) {
	output, err := exec.Command(name, args...).CombinedOutput()
	text := strings.TrimSpace(string(output))
	if err != nil {
		return text, fmt.Errorf("%s %s failed: %s: %w", name, strings.Join(args, " "), text, err)
	}
	return text, nil
}

func gitText(args ...string) (string, error) {
	return runTextCommand("git", args...)
}

func captureRepositoryInfo() (RepositoryInfo, error) {
	root, err := gitText("rev-parse", "--show-toplevel")
	if err != nil {
		return RepositoryInfo{}, err
	}
	root = filepath.Clean(root)
	head, err := gitText("rev-parse", "HEAD")
	if err != nil {
		return RepositoryInfo{}, err
	}
	branch, err := gitText("symbolic-ref", "--short", "HEAD")
	if err != nil {
		return RepositoryInfo{}, err
	}
	status, err := runTextCommand("git", "status", "--porcelain=v1", "--untracked-files=all")
	if err != nil {
		return RepositoryInfo{}, err
	}
	dirtyPaths := []string{}
	if status != "" {
		dirtyPaths = strings.Split(status, "\n")
	}
	cleanStart := status == ""

	files := make(map[string]string, len(harnessSourceFiles))
	var manifest strings.Builder
	sortedFiles := append([]string(nil), harnessSourceFiles...)
	sort.Strings(sortedFiles)
	for _, relative := range sortedFiles {
		path := filepath.Join(root, "benchmarks", "competitors", "mygo", relative)
		digest, err := sha256File(path)
		if err != nil {
			return RepositoryInfo{}, fmt.Errorf("harness source %s: %w", relative, err)
		}
		files[relative] = digest
		fmt.Fprintf(&manifest, "%s %s\n", relative, digest)
	}
	fingerprint := sha256Bytes(true, []byte(manifest.String()))

	return RepositoryInfo{
		Root:               root,
		Head:               head,
		Branch:             branch,
		CleanStart:         cleanStart,
		DirtyPaths:         dirtyPaths,
		HarnessFingerprint: fingerprint,
		HarnessFiles:       files,
	}, nil
}

func captureBaselineContextRef(root string) (BaselineContextRef, error) {
	path := filepath.Join(root, baselineContextRelative)
	digest, err := sha256File(path)
	if err != nil {
		return BaselineContextRef{}, err
	}
	return BaselineContextRef{
		Path:               baselineContextRelative,
		SHA256:             digest,
		Comparison:         "separate-label-only",
		Paired:             false,
		Pooled:             false,
		RatiosComputed:     false,
		SuperiorityClaimed: false,
	}, nil
}

func captureHostInfo() (HostInfo, error) {
	osRelease, err := readOSRelease()
	if err != nil {
		return HostInfo{}, err
	}
	kernel, err := runTextCommand("uname", "-r")
	if err != nil {
		return HostInfo{}, err
	}
	cpu, err := readCPUInfo()
	if err != nil {
		return HostInfo{}, err
	}
	timezone, err := readTimezone()
	if err != nil {
		return HostInfo{}, err
	}
	load, err := readLoadAverage()
	if err != nil {
		return HostInfo{}, err
	}
	gpu := observeGPU()
	power := observePowerMode()
	virtualization := observeVirtualization(cpu.hypervisor)

	return HostInfo{
		OS:             runtime.GOOS,
		Distribution:   osRelease.prettyName,
		Version:        osRelease.versionID,
		Kernel:         kernel,
		Architecture:   hostArch(runtime.GOARCH),
		CPUModel:       cpu.model,
		LogicalCPUs:    cpu.logicalCPUs,
		Sockets:        cpu.sockets,
		PhysicalCores:  cpu.physicalCores,
		ThreadsPerCore: cpu.threadsPerCore,
		Virtualization: virtualization,
		GPU:            gpu,
		PowerMode:      power,
		LoadAverage:    load,
		Timezone:       timezone,
	}, nil
}

func hostArch(goarch string) string {
	switch goarch {
	case "amd64":
		return "x86_64"
	case "arm64":
		return "aarch64"
	default:
		return goarch
	}
}

type osReleaseInfo struct {
	prettyName string
	versionID  string
}

func readOSRelease() (osReleaseInfo, error) {
	data, err := os.ReadFile("/etc/os-release")
	if err != nil {
		return osReleaseInfo{}, fmt.Errorf("read /etc/os-release: %w", err)
	}
	values := map[string]string{}
	for _, line := range strings.Split(string(data), "\n") {
		key, value, ok := strings.Cut(strings.TrimSpace(line), "=")
		if !ok || key == "" {
			continue
		}
		values[key] = strings.Trim(value, `"'`)
	}
	pretty := values["PRETTY_NAME"]
	if pretty == "" {
		pretty = strings.TrimSpace(values["NAME"] + " " + values["VERSION"])
	}
	if pretty == "" {
		return osReleaseInfo{}, fmt.Errorf("/etc/os-release has no name/version")
	}
	return osReleaseInfo{prettyName: pretty, versionID: values["VERSION_ID"]}, nil
}

type cpuProbeInfo struct {
	model          string
	logicalCPUs    int
	sockets        int
	physicalCores  int
	threadsPerCore int
	hypervisor     bool
}

func readCPUInfo() (cpuProbeInfo, error) {
	data, err := os.ReadFile("/proc/cpuinfo")
	if err != nil {
		return cpuProbeInfo{}, fmt.Errorf("read /proc/cpuinfo: %w", err)
	}
	text := string(data)
	model := ""
	for _, line := range strings.Split(text, "\n") {
		key, value, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.TrimSpace(value)
		if key == "model name" && model == "" {
			model = value
		}
		if key == "flags" && strings.Contains(" "+value+" ", " hypervisor ") {
			return probeCPUFromSysfs(model, true)
		}
	}
	if model == "" {
		model = "unknown"
	}
	return probeCPUFromSysfs(model, false)
}

func probeCPUFromSysfs(model string, hypervisorFlag bool) (cpuProbeInfo, error) {
	entries, err := os.ReadDir("/sys/devices/system/cpu")
	if err != nil {
		return cpuProbeInfo{}, fmt.Errorf("read cpu topology directory: %w", err)
	}
	packages := map[string]struct{}{}
	cores := map[string]struct{}{}
	logical := 0
	for _, entry := range entries {
		name := entry.Name()
		if !strings.HasPrefix(name, "cpu") || name == "cpufreq" || name == "cpuidle" || name == "cpu_acpi" {
			continue
		}
		suffix := strings.TrimPrefix(name, "cpu")
		if _, err := strconv.Atoi(suffix); err != nil {
			continue
		}
		topology := filepath.Join("/sys/devices/system/cpu", name, "topology")
		packageID, packageErr := readTrimmed(filepath.Join(topology, "physical_package_id"))
		coreID, coreErr := readTrimmed(filepath.Join(topology, "core_id"))
		if packageErr != nil || coreErr != nil {
			continue
		}
		logical++
		packages[packageID] = struct{}{}
		cores[packageID+"\x00"+coreID] = struct{}{}
	}
	if logical == 0 {
		return cpuProbeInfo{}, fmt.Errorf("no usable cpu topology entries in /sys/devices/system/cpu")
	}
	threadsPerCore := logical / len(cores)
	if threadsPerCore < 1 {
		threadsPerCore = 1
	}
	return cpuProbeInfo{
		model:          model,
		logicalCPUs:    logical,
		sockets:        len(packages),
		physicalCores:  len(cores),
		threadsPerCore: threadsPerCore,
		hypervisor:     hypervisorFlag,
	}, nil
}

func readTrimmed(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(data)), nil
}

func readTimezone() (string, error) {
	data, err := os.ReadFile("/etc/timezone")
	if err == nil {
		name := strings.TrimSpace(string(data))
		if name != "" {
			if _, loadErr := time.LoadLocation(name); loadErr == nil {
				return name, nil
			}
		}
	}
	zone, _ := time.Now().Zone()
	if zone == "" {
		return "", fmt.Errorf("timezone is unspecified")
	}
	return zone, nil
}

func readLoadAverage() (LoadAverage, error) {
	data, err := os.ReadFile("/proc/loadavg")
	if err != nil {
		return LoadAverage{}, err
	}
	fields := strings.Fields(string(data))
	if len(fields) < 3 {
		return LoadAverage{}, fmt.Errorf("/proc/loadavg has fewer than three values")
	}
	values := make([]float64, 3)
	for index := range values {
		value, parseErr := strconv.ParseFloat(fields[index], 64)
		if parseErr != nil {
			return LoadAverage{}, fmt.Errorf("parse load average: %w", parseErr)
		}
		values[index] = value
	}
	return LoadAverage{
		OneMinute:     values[0],
		FiveMinutes:   values[1],
		FifteenMinute: values[2],
	}, nil
}

func observeVirtualization(hypervisorFlag bool) string {
	text, err := exec.Command("systemd-detect-virt").Output()
	value := strings.TrimSpace(string(text))
	if err == nil && value != "" {
		if value == "none" {
			if hypervisorFlag {
				return "hypervisor flag present; systemd-detect-virt reports none"
			}
			return "none observed"
		}
		return value
	}
	if hypervisorFlag {
		return "hypervisor flag present (vendor not readable)"
	}
	return "none observed"
}

func observeGPU() HostGPU {
	matches, _ := filepath.Glob("/sys/class/drm/card[0-9]*")
	devices := []HostGPUDevice{}
	physical := "none observed"
	for _, card := range matches {
		base := filepath.Base(card)
		suffix := strings.TrimPrefix(base, "card")
		if suffix == "" {
			continue
		}
		if _, err := strconv.Atoi(suffix); err != nil {
			continue
		}
		deviceRoot := filepath.Join(card, "device")
		vendor, _ := readTrimmed(filepath.Join(deviceRoot, "vendor"))
		device, _ := readTrimmed(filepath.Join(deviceRoot, "device"))
		class := trimNUL(readFileString(filepath.Join(deviceRoot, "class")))
		driver := ""
		if resolved, err := filepath.EvalSymlinks(filepath.Join(deviceRoot, "driver")); err == nil {
			driver = filepath.Base(resolved)
		}
		if vendor == "" && device == "" && driver == "" {
			continue
		}
		devices = append(devices, HostGPUDevice{
			Driver: driver,
			Vendor: vendor,
			Device: device,
			Class:  class,
		})
	}
	for _, device := range devices {
		if !isVirtualGPUDriver(device.Driver, device.Vendor) && physical == "none observed" {
			physical = fmt.Sprintf("%s:%s (%s)", device.Vendor, device.Device, device.Driver)
		}
	}
	acceleration := "none observed in the benchmark's MYGO_GPU=0 headless CPU path"
	if physical == "none observed" && len(devices) > 0 {
		acceleration = "no usable physical GPU observed; virtual display device only, not used by MYGO_GPU=0"
	}
	return HostGPU{Physical: physical, Devices: devices, Acceleration: acceleration}
}

func readFileString(path string) string {
	data, _ := os.ReadFile(path)
	return string(data)
}

func trimNUL(value string) string {
	return strings.TrimSpace(strings.TrimRight(value, "\x00"))
}

func isVirtualGPUDriver(driver, vendor string) bool {
	switch driver {
	case "bochs-drm", "virtio_gpu", "vmwgfx", "qxl":
		return true
	}
	return vendor == "0x1234"
}

func observePowerMode() PowerMode {
	governorPath := "/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor"
	data, err := os.ReadFile(governorPath)
	if err == nil {
		label := strings.TrimSpace(string(data))
		if label != "" {
			return PowerMode{Label: label, Source: governorPath}
		}
	}
	return PowerMode{
		Label:  "unspecified-no-readable-profile",
		Source: "/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor is absent or unreadable",
	}
}

func captureToolchainInfo(repoRoot string) (ToolchainInfo, error) {
	goVersion := runtime.Version()
	versionText := strings.TrimPrefix(goVersion, "go")
	if !versionAtLeast(versionText, expectedMinimumGo) {
		return ToolchainInfo{}, fmt.Errorf("Go %s is below MyGo's verified minimum go %s", goVersion, expectedMinimumGo)
	}

	goBinary := os.Getenv("MYGO_BENCH_GO_BIN")
	if goBinary == "" {
		goBinary = filepath.Join(runtime.GOROOT(), "bin", "go")
	}
	resolvedGoBinary, err := filepath.EvalSymlinks(goBinary)
	if err != nil {
		return ToolchainInfo{}, fmt.Errorf("resolve Go binary %q: %w", goBinary, err)
	}
	goBinary = filepath.Clean(resolvedGoBinary)
	goBinaryDigest, err := sha256File(goBinary)
	if err != nil {
		return ToolchainInfo{}, fmt.Errorf("hash Go binary %s: %w", goBinary, err)
	}

	gomodcache := os.Getenv("GOMODCACHE")
	if gomodcache == "" {
		gomodcache, err = goEnvValue(goBinary, "GOMODCACHE")
		if err != nil {
			return ToolchainInfo{}, err
		}
	}
	gocache := os.Getenv("GOCACHE")
	if gocache == "" {
		gocache, err = goEnvValue(goBinary, "GOCACHE")
		if err != nil {
			return ToolchainInfo{}, err
		}
	}
	gomodcache = cleanAbsolute(gomodcache)
	gocache = cleanAbsolute(gocache)

	downloadDir := filepath.Join(gomodcache, "cache", "download", "github.com", "egoist", "mygo", "@v")
	checksumData, err := os.ReadFile(filepath.Join(downloadDir, mygoPinnedVersion+".ziphash"))
	if err != nil {
		return ToolchainInfo{}, fmt.Errorf("read module ziphash: %w", err)
	}
	moduleChecksum := strings.TrimSpace(string(checksumData))
	if moduleChecksum != expectedModuleChecksum {
		return ToolchainInfo{}, fmt.Errorf("module checksum mismatch: got %q, expected %q", moduleChecksum, expectedModuleChecksum)
	}
	zipDigest, err := sha256File(filepath.Join(downloadDir, mygoPinnedVersion+".zip"))
	if err != nil {
		return ToolchainInfo{}, fmt.Errorf("hash module zip: %w", err)
	}
	if strings.TrimPrefix(zipDigest, "sha256:") != expectedZipSHA256 {
		return ToolchainInfo{}, fmt.Errorf("module zip SHA-256 mismatch: got %s", zipDigest)
	}
	modPath := filepath.Join(downloadDir, mygoPinnedVersion+".mod")
	modDigest, err := sha256File(modPath)
	if err != nil {
		return ToolchainInfo{}, fmt.Errorf("hash module mod: %w", err)
	}
	if strings.TrimPrefix(modDigest, "sha256:") != expectedModSHA256 {
		return ToolchainInfo{}, fmt.Errorf("module mod SHA-256 mismatch: got %s", modDigest)
	}
	minimumGo, err := parseGoDirective(modPath)
	if err != nil {
		return ToolchainInfo{}, err
	}
	if minimumGo != expectedMinimumGo {
		return ToolchainInfo{}, fmt.Errorf("pinned MyGo declares minimum go %s, expected %s", minimumGo, expectedMinimumGo)
	}

	buildInfo, ok := debug.ReadBuildInfo()
	if !ok {
		return ToolchainInfo{}, fmt.Errorf("runtime build info unavailable")
	}
	dependencies := make([]DependencyInfo, 0, len(buildInfo.Deps))
	foundPinned := false
	for _, dependency := range buildInfo.Deps {
		if dependency.Path == "github.com/egoist/mygo" {
			if dependency.Version != mygoPinnedVersion {
				return ToolchainInfo{}, fmt.Errorf("built MyGo dependency is %s, expected pinned %s", dependency.Version, mygoPinnedVersion)
			}
			if dependency.Sum != expectedModuleChecksum {
				return ToolchainInfo{}, fmt.Errorf("built MyGo checksum is %s, expected %s", dependency.Sum, expectedModuleChecksum)
			}
			foundPinned = true
		}
		dependencies = append(dependencies, DependencyInfo{
			Path:    dependency.Path,
			Version: dependency.Version,
			Sum:     dependency.Sum,
		})
	}
	sort.Slice(dependencies, func(i, j int) bool {
		if dependencies[i].Path == dependencies[j].Path {
			return dependencies[i].Version < dependencies[j].Version
		}
		return dependencies[i].Path < dependencies[j].Path
	})
	if !foundPinned {
		return ToolchainInfo{}, fmt.Errorf("built binary does not report github.com/egoist/mygo %s", mygoPinnedVersion)
	}

	harnessBinary, err := os.Executable()
	if err != nil {
		return ToolchainInfo{}, fmt.Errorf("locate harness binary: %w", err)
	}
	if resolved, resolveErr := filepath.EvalSymlinks(harnessBinary); resolveErr == nil {
		harnessBinary = resolved
	}
	harnessBinary = filepath.Clean(harnessBinary)
	harnessDigest, err := sha256File(harnessBinary)
	if err != nil {
		return ToolchainInfo{}, fmt.Errorf("hash harness binary: %w", err)
	}

	return ToolchainInfo{
		GoVersion:           goVersion,
		MinimumGoVersion:    minimumGo,
		GoBinary:            goBinary,
		GoBinarySHA256:      goBinaryDigest,
		GOModCache:          gomodcache,
		GOCache:             gocache,
		GOOS:                runtime.GOOS,
		GOARCH:              runtime.GOARCH,
		CGOEnabled:          os.Getenv("CGO_ENABLED"),
		GOToolchain:         os.Getenv("GOTOOLCHAIN"),
		BuildMode:           "release (Go compiler default optimization; no debug flags)",
		BuildCommand:        fmt.Sprintf("go build -trimpath -buildvcs=false -o %s .", harnessBinary),
		BuildFlags:          []string{"-trimpath", "-buildvcs=false"},
		HarnessBinary:       harnessBinary,
		HarnessBinarySHA256: harnessDigest,
		Module: ModuleInfo{
			Path:             "github.com/egoist/mygo",
			Version:          mygoPinnedVersion,
			Checksum:         moduleChecksum,
			ZipSHA256:        zipDigest,
			ModSHA256:        modDigest,
			MinimumGoVersion: minimumGo,
		},
		Dependencies: dependencies,
	}, nil
}

func cleanAbsolute(path string) string {
	if !filepath.IsAbs(path) {
		if absolute, err := filepath.Abs(path); err == nil {
			path = absolute
		}
	}
	return filepath.Clean(path)
}

func goEnvValue(goBinary, name string) (string, error) {
	output, err := exec.Command(goBinary, "env", name).CombinedOutput()
	text := strings.TrimSpace(string(output))
	if err != nil {
		return "", fmt.Errorf("go env %s failed: %s: %w", name, text, err)
	}
	if text == "" {
		return "", fmt.Errorf("go env %s returned empty output", name)
	}
	return text, nil
}

func parseGoDirective(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	for _, line := range strings.Split(string(data), "\n") {
		fields := strings.Fields(line)
		if len(fields) == 2 && fields[0] == "go" {
			return fields[1], nil
		}
	}
	return "", fmt.Errorf("module file %s has no go directive", path)
}

func versionAtLeast(current, minimum string) bool {
	currentParts, currentOK := numericVersion(current)
	minimumParts, minimumOK := numericVersion(minimum)
	if !currentOK || !minimumOK {
		return false
	}
	length := len(currentParts)
	if len(minimumParts) > length {
		length = len(minimumParts)
	}
	for index := 0; index < length; index++ {
		currentValue := 0
		if index < len(currentParts) {
			currentValue = currentParts[index]
		}
		minimumValue := 0
		if index < len(minimumParts) {
			minimumValue = minimumParts[index]
		}
		if currentValue > minimumValue {
			return true
		}
		if currentValue < minimumValue {
			return false
		}
	}
	return true
}

func numericVersion(text string) ([]int, bool) {
	text = strings.TrimPrefix(text, "go")
	text = strings.TrimPrefix(text, "v")
	parts := strings.Split(text, ".")
	values := make([]int, len(parts))
	for index, part := range parts {
		value, err := strconv.Atoi(part)
		if err != nil {
			return nil, false
		}
		values[index] = value
	}
	return values, len(values) > 0
}

func captureMyGoIdentity(minimumGo string) (MyGoIdentity, error) {
	if minimumGo != expectedMinimumGo {
		return MyGoIdentity{}, fmt.Errorf("toolchain minimum %s does not match identity %s", minimumGo, expectedMinimumGo)
	}
	identity := MyGoIdentity{
		ID:                 "mygo",
		Name:               "MyGo",
		Repository:         mygoRepository,
		Version:            mygoPinnedVersion,
		Commit:             mygoPinnedCommit,
		PublishedAt:        mygoPinnedPublishedAt,
		MinimumGoVersion:   expectedMinimumGo,
		PinSource:          "docs/competitive-matrix.json MyGo identity evidence observed 2026-12-19; release tag v1.0.0-beta.14 at de401c21db371f73ddabc8e84c596c78105f31ac.",
		PinRationale:       "The registry/competitive entry pins v1.0.0-beta.14. This harness keeps that pin for an auditable measurement rather than silently adopting a newer tag; no registry, matrix, version, or pin file is modified.",
		IdentityObservedAt: "2026-12-28T00:27:01+08:00",
		NewerTags: []NewerTag{
			{Tag: "v1.0.0-beta.15", Commit: "646d637b824b4836faaec20f4203d08679d149e4", PublishedAt: "2026-12-22T23:27:40Z"},
			{Tag: "v1.0.0-beta.16", Commit: "0ead0c07101e904f82fa9d5882052007ae6ed87c", PublishedAt: "2026-12-25T00:44:05Z"},
			{Tag: "v1.0.0-beta.17", Commit: "a50dce03bec3565d10d4550e736e162928b959e5", PublishedAt: "2026-12-26T20:42:53Z"},
		},
		VersionDifference: "Official tags beta.15-beta.17 exist after beta.14. Both beta.14 and beta.17 declare go 1.27.3, but beta.17's module metadata adds direct compression/media dependencies (including klauspost/compress v1.18.6 and audio codec modules) absent from beta.14's direct requirements. This PR does not benchmark beta.17 or assert API/performance equivalence.",
		OfficialMainHead: OfficialMainHead{
			Commit:      "e1c08b24ddae6ff8bc2cdbc88ef684e8415d2ae2",
			CommittedAt: "2026-12-27T16:20:22Z",
			ObservedAt:  "2026-12-28T00:27:01+08:00",
			Note:        "Current official main observed through the GitHub commits API during harness implementation; it is later than both the beta.14 tag and the matrix's stale main snapshot.",
		},
	}
	identity.RegistryMainEvidence.Commit = "cb201aeca857ae8b5294f90bbc22bb197c1f89eb"
	identity.RegistryMainEvidence.ObservedAt = "2026-12-20"
	identity.RegistryMainEvidence.Note = "docs/competitive-matrix.json still records this older MyGo main snapshot; this harness leaves the matrix untouched and reports the drift here."
	return identity, nil
}
