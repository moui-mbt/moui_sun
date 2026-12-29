package main

import (
	"bytes"
	"os"
	"testing"
)

func TestParseConfigPairedDefaults(t *testing.T) {
	config, err := parseConfig([]string{"--paired", "--json-out", "/tmp/paired.json"})
	if err != nil {
		t.Fatalf("parseConfig(--paired): %v", err)
	}
	if !config.Paired || config.Profile != "paired" {
		t.Fatalf("paired config = %+v, want Paired=true Profile=paired", config)
	}
	if config.Warmup != 1 || config.Samples != 7 || config.Iterations != 1 {
		t.Fatalf("paired protocol = warmup %d samples %d iterations %d, want 1/7/1", config.Warmup, config.Samples, config.Iterations)
	}
}

func TestParseConfigPairedRejectsOtherProfiles(t *testing.T) {
	for _, args := range [][]string{
		{"--paired", "--smoke", "--json-out", "/tmp/x.json"},
		{"--paired", "--warmup", "2", "--json-out", "/tmp/x.json"},
		{"--paired", "--samples", "21", "--json-out", "/tmp/x.json"},
		{"--paired", "--iterations", "2", "--json-out", "/tmp/x.json"},
		{"--paired", "--warmup", "1", "--samples", "7", "--iterations", "1", "--json-out", "/tmp/x.json", "extra"},
	} {
		if _, err := parseConfig(args); err == nil {
			t.Fatalf("parseConfig(%v): expected error, got nil", args)
		}
	}
	// Explicit matching values are accepted.
	if _, err := parseConfig([]string{"--paired", "--warmup", "1", "--samples", "7", "--iterations", "1", "--json-out", "/tmp/x.json"}); err != nil {
		t.Fatalf("parseConfig(explicit paired): %v", err)
	}
}

func TestParseConfigFullProfileUnchanged(t *testing.T) {
	config, err := parseConfig([]string{"--json-out", "/tmp/x.json"})
	if err != nil {
		t.Fatalf("parseConfig(full): %v", err)
	}
	if config.Paired || config.Profile != "full" || config.Warmup != 2 || config.Samples != 21 || config.Iterations != 1 {
		t.Fatalf("full config = %+v, want full 2/21/1", config)
	}
}

// TestPairedBuildMatchesFullPipelineGate proves the Tester-built scene
// reproduces the ui.Render gate frame byte-for-byte and that Tester.Image()
// is pure rasterization: engine stats do not move across raster calls.
func TestPairedBuildMatchesFullPipelineGate(t *testing.T) {
	if os.Getenv("MYGO_GPU") != "0" {
		t.Skip("paired build test requires MYGO_GPU=0")
	}
	for _, scene := range measuredScenes() {
		t.Run(scene.id, func(t *testing.T) {
			gate := scene.render()
			if gate.img == nil {
				t.Fatalf("%s: full-pipeline render returned nil image", scene.id)
			}
			built := scene.buildPaired()
			defer built.close()
			observed := built.observation()
			if observed.img == nil {
				t.Fatalf("%s: paired build returned nil image", scene.id)
			}
			if !bytes.Equal(observed.img.Pix, gate.img.Pix) {
				t.Fatalf("%s: Tester-built frame differs from ui.Render gate frame", scene.id)
			}
			if observed.painterCount != scene.expectedPainters {
				t.Fatalf("%s: paired painter count = %d, want %d", scene.id, observed.painterCount, scene.expectedPainters)
			}
			if observed.acceleratedAll {
				t.Fatalf("%s: paired build left the CPU path", scene.id)
			}
			if !observed.scaleAllOne {
				t.Fatalf("%s: paired build left scale factor 1", scene.id)
			}
			before := built.tester.Stats()
			for i := 0; i < 3; i++ {
				if img := built.raster(); !bytes.Equal(img.Pix, gate.img.Pix) {
					t.Fatalf("%s: raster %d differs from gate frame", scene.id, i+1)
				}
			}
			if after := built.tester.Stats(); after != before {
				t.Fatalf("%s: Tester.Image() changed engine stats (%+v -> %+v); raster is not pure", scene.id, before, after)
			}
		})
	}
}

// TestPairedSceneGateFrameConsistency checks the gate frame analysis used
// by measurePairedScene accepts a Tester-built scene.
func TestRasterMatchesGateRejectsDifferentPixels(t *testing.T) {
	scene := measuredScenes()[0]
	gate := scene.render()
	frame := gateFrame{info: analyzeFrame(gate.img, scene.clear, scene.coverage), pix: append([]byte(nil), gate.img.Pix...)}
	built := scene.buildPaired()
	defer built.close()
	if err := rasterMatchesGate(scene, built.raster(), frame); err != nil {
		t.Fatalf("rasterMatchesGate(paired raster): %v", err)
	}
	other := scene.render()
	// Corrupt one pixel of the gate copy; the raster must then be rejected.
	frame.pix[0] ^= 0xff
	if err := rasterMatchesGate(scene, other.img, frame); err == nil {
		t.Fatal("rasterMatchesGate accepted pixels differing from the gate frame")
	}
}
