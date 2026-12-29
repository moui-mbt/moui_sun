package main

import (
	"fmt"
	"math"
	"sort"
)

type Statistics struct {
	SampleCount         int       `json:"sampleCount"`
	MedianMs            float64   `json:"medianMs"`
	P95Ms               float64   `json:"p95Ms"`
	MinMs               float64   `json:"minMs"`
	MaxMs               float64   `json:"maxMs"`
	MeanMs              float64   `json:"meanMs"`
	ElapsedMs           float64   `json:"elapsedMs"`
	IterationsPerSecond float64   `json:"iterationsPerSecond"`
	SamplesMs           []float64 `json:"samplesMs"`
}

func computeStatistics(samples []float64) Statistics {
	if len(samples) == 0 {
		panic("computeStatistics requires at least one sample")
	}
	ordered := append([]float64(nil), samples...)
	sort.Float64s(ordered)

	median := ordered[len(ordered)/2]
	if len(ordered)%2 == 0 {
		median = (ordered[len(ordered)/2-1] + ordered[len(ordered)/2]) / 2
	}

	p95Index := int(math.Ceil(0.95*float64(len(ordered)))) - 1
	if p95Index < 0 {
		p95Index = 0
	}
	if p95Index >= len(ordered) {
		p95Index = len(ordered) - 1
	}

	total := 0.0
	for _, sample := range samples {
		total += sample
	}
	iterationsPerSecond := float64(len(samples)) / (total / 1000)

	return Statistics{
		SampleCount:         len(samples),
		MedianMs:            median,
		P95Ms:               ordered[p95Index],
		MinMs:               ordered[0],
		MaxMs:               ordered[len(ordered)-1],
		MeanMs:              total / float64(len(samples)),
		ElapsedMs:           total,
		IterationsPerSecond: iterationsPerSecond,
		SamplesMs:           append([]float64(nil), samples...),
	}
}

func validateStatistics(sceneID string, stats Statistics) error {
	if stats.SampleCount <= 0 || len(stats.SamplesMs) != stats.SampleCount {
		return fmt.Errorf("%s: sampleCount does not match raw samples", sceneID)
	}
	expected := computeStatistics(stats.SamplesMs)
	const tolerance = 1e-9
	checks := []struct {
		name     string
		expected float64
		actual   float64
	}{
		{"medianMs", expected.MedianMs, stats.MedianMs},
		{"p95Ms", expected.P95Ms, stats.P95Ms},
		{"minMs", expected.MinMs, stats.MinMs},
		{"maxMs", expected.MaxMs, stats.MaxMs},
		{"meanMs", expected.MeanMs, stats.MeanMs},
		{"elapsedMs", expected.ElapsedMs, stats.ElapsedMs},
		{"iterationsPerSecond", expected.IterationsPerSecond, stats.IterationsPerSecond},
	}
	for _, check := range checks {
		if math.IsNaN(check.actual) || math.IsInf(check.actual, 0) {
			return fmt.Errorf("%s: %s is not finite", sceneID, check.name)
		}
		if check.actual <= 0 {
			return fmt.Errorf("%s: %s must be positive", sceneID, check.name)
		}
		delta := math.Abs(check.actual - check.expected)
		limit := tolerance * math.Max(1, math.Abs(check.expected))
		if delta > limit {
			return fmt.Errorf("%s: %s %.12g does not match raw samples %.12g", sceneID, check.name, check.actual, check.expected)
		}
	}
	for _, sample := range stats.SamplesMs {
		if math.IsNaN(sample) || math.IsInf(sample, 0) || sample <= 0 {
			return fmt.Errorf("%s: raw sample %.12g must be finite and positive", sceneID, sample)
		}
	}
	return nil
}
