package main

import (
	"math"
	"reflect"
	"strings"
	"testing"
)

func TestComputeStatisticsOddSamples(t *testing.T) {
	input := []float64{4, 1, 3, 2, 5}
	original := append([]float64(nil), input...)
	stats := computeStatistics(input)

	if stats.SampleCount != 5 {
		t.Fatalf("SampleCount = %d, want 5", stats.SampleCount)
	}
	if stats.MedianMs != 3 {
		t.Fatalf("MedianMs = %v, want 3", stats.MedianMs)
	}
	if stats.P95Ms != 5 {
		t.Fatalf("P95Ms = %v, want 5", stats.P95Ms)
	}
	if stats.MinMs != 1 || stats.MaxMs != 5 {
		t.Fatalf("MinMs/MaxMs = %v/%v, want 1/5", stats.MinMs, stats.MaxMs)
	}
	if math.Abs(stats.MeanMs-3) > 1e-12 {
		t.Fatalf("MeanMs = %.12g, want 3", stats.MeanMs)
	}
	if math.Abs(stats.ElapsedMs-15) > 1e-12 {
		t.Fatalf("ElapsedMs = %.12g, want 15", stats.ElapsedMs)
	}
	wantRate := 5 / (15.0 / 1000)
	if math.Abs(stats.IterationsPerSecond-wantRate) > 1e-9 {
		t.Fatalf("IterationsPerSecond = %.12g, want %.12g", stats.IterationsPerSecond, wantRate)
	}
	if !reflect.DeepEqual(input, original) {
		t.Fatalf("computeStatistics mutated input: got %v, want %v", input, original)
	}
	if !reflect.DeepEqual(stats.SamplesMs, original) {
		t.Fatalf("SamplesMs = %v, want retained copy %v", stats.SamplesMs, original)
	}
}

func TestComputeStatisticsEvenAndSingleSamples(t *testing.T) {
	even := computeStatistics([]float64{10, 20, 30, 40})
	if even.MedianMs != 25 {
		t.Fatalf("even MedianMs = %v, want 25", even.MedianMs)
	}
	if even.P95Ms != 40 {
		t.Fatalf("even P95Ms = %v, want 40", even.P95Ms)
	}
	if math.Abs(even.MeanMs-25) > 1e-12 || math.Abs(even.ElapsedMs-100) > 1e-12 {
		t.Fatalf("even mean/elapsed = %v/%v, want 25/100", even.MeanMs, even.ElapsedMs)
	}

	single := computeStatistics([]float64{7.5})
	if single.SampleCount != 1 || single.MedianMs != 7.5 || single.P95Ms != 7.5 ||
		single.MinMs != 7.5 || single.MaxMs != 7.5 ||
		math.Abs(single.MeanMs-7.5) > 1e-12 || math.Abs(single.ElapsedMs-7.5) > 1e-12 {
		t.Fatalf("single-sample stats mismatch: %+v", single)
	}
	if math.Abs(single.IterationsPerSecond-1000/7.5) > 1e-9 {
		t.Fatalf("single-sample rate = %v, want %v", single.IterationsPerSecond, 1000/7.5)
	}
}

func TestValidateStatisticsAcceptsDerivedValues(t *testing.T) {
	stats := computeStatistics([]float64{2.5, 3.1, 2.7, 4.9, 3.3, 2.8, 3.0})
	if err := validateStatistics("rect", stats); err != nil {
		t.Fatalf("validateStatistics rejected valid stats: %v", err)
	}
}

func TestValidateStatisticsRejectsSampleCountMismatch(t *testing.T) {
	stats := computeStatistics([]float64{1, 2, 3, 4, 5})
	stats.SampleCount = 4
	err := validateStatistics("rect", stats)
	if err == nil || !strings.Contains(err.Error(), "sampleCount") {
		t.Fatalf("want sampleCount error, got %v", err)
	}
}

func TestValidateStatisticsRejectsStaleDerivedValues(t *testing.T) {
	base := computeStatistics([]float64{1, 2, 3, 4, 5})
	tests := []struct {
		name   string
		mutate func(*Statistics)
		field  string
	}{
		{"median", func(s *Statistics) { s.MedianMs = 2.9 }, "medianMs"},
		{"p95", func(s *Statistics) { s.P95Ms = 5.1 }, "p95Ms"},
		{"min", func(s *Statistics) { s.MinMs = 0.9 }, "minMs"},
		{"max", func(s *Statistics) { s.MaxMs = 5.1 }, "maxMs"},
		{"mean", func(s *Statistics) { s.MeanMs = 3.1 }, "meanMs"},
		{"elapsed", func(s *Statistics) { s.ElapsedMs = 15.1 }, "elapsedMs"},
		{"rate", func(s *Statistics) { s.IterationsPerSecond = 334 }, "iterationsPerSecond"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			stats := base
			stats.SamplesMs = append([]float64(nil), base.SamplesMs...)
			test.mutate(&stats)
			err := validateStatistics("rect", stats)
			if err == nil || !strings.Contains(err.Error(), test.field) {
				t.Fatalf("want %s error, got %v", test.field, err)
			}
		})
	}
}

func TestValidateStatisticsRejectsInvalidRawAndDerivedNumbers(t *testing.T) {
	base := computeStatistics([]float64{1, 2, 3, 4, 5})
	tests := []struct {
		name      string
		mutate    func(*Statistics)
		wantError bool
		field     string
	}{
		{"nan sample", func(s *Statistics) { s.SamplesMs[2] = math.NaN() }, true, ""},
		{"inf sample", func(s *Statistics) { s.SamplesMs[2] = math.Inf(1) }, true, ""},
		{"zero sample", func(s *Statistics) { s.SamplesMs[2] = 0 }, true, ""},
		{"negative sample", func(s *Statistics) { s.SamplesMs[2] = -1 }, true, ""},
		{"nan median", func(s *Statistics) { s.MedianMs = math.NaN() }, true, "medianMs is not finite"},
		{"inf p95", func(s *Statistics) { s.P95Ms = math.Inf(1) }, true, "p95Ms is not finite"},
		{"zero rate", func(s *Statistics) { s.IterationsPerSecond = 0 }, true, "iterationsPerSecond must be positive"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			stats := base
			stats.SamplesMs = append([]float64(nil), base.SamplesMs...)
			test.mutate(&stats)
			err := validateStatistics("rect", stats)
			if test.wantError && err == nil {
				t.Fatalf("want error, got nil")
			}
			if test.field != "" && (err == nil || !strings.Contains(err.Error(), test.field)) {
				t.Fatalf("want %q error, got %v", test.field, err)
			}
		})
	}
}
