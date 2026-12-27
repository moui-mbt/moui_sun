package main

import (
	"strings"
	"testing"
)

func TestEntryPointPlaybackNamesPrebuiltDrawing(t *testing.T) {
	if got := entryPoint(true); !strings.Contains(got, "prebuilt Drawing") || !strings.Contains(got, "nsgotest.Render") {
		t.Fatalf("playback entry point = %q, want prebuilt-Drawing Render boundary", got)
	}
	if got := entryPoint(false); !strings.Contains(got, "including Drawing construction") {
		t.Fatalf("build+render entry point = %q, want Drawing-construction boundary", got)
	}
}

func TestComputeStatsNearestRankP95(t *testing.T) {
	stats := computeStats([]float64{2.0, 1.0, 3.0, 1.5, 2.5, 4.0, 1.25})
	if stats.MedianMs != 2.0 {
		t.Fatalf("median = %v, want 2.0", stats.MedianMs)
	}
	if stats.P95Ms != 4.0 {
		t.Fatalf("p95 = %v, want 4.0 (nearest-rank over 7 samples)", stats.P95Ms)
	}
	if len(stats.SamplesMs) != 7 {
		t.Fatalf("samples = %d, want 7", len(stats.SamplesMs))
	}
}

func TestPinnedIdentityConstants(t *testing.T) {
	if pinnedTag != "v0.7.1-nightly.20261227" || pinnedTagObject != "cd4cd4ed6ed5ce11dc68026dbee44f3641695715" || pinnedCommit != "06aaa171e966189e5dfdf5729cbfae9d06911d65" {
		t.Fatalf("NSGo pin drifted: tag=%s object=%s commit=%s", pinnedTag, pinnedTagObject, pinnedCommit)
	}
	if pinnedFontSHA != "5c1247acef7f2b8522a31742c76d6adcb5569bacc0be7ceaa4dc39dd252ce895" {
		t.Fatalf("font pin drifted: %s", pinnedFontSHA)
	}
}
