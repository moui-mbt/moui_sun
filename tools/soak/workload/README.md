# Bounded real-process soak workload (lab-only)

`tools/soak/workload/` is the minimal real workload for the bounded-soak mode.
It repeatedly renders the CPU benchmark's 512x512 gradient scene (four large
diagonal rounded gradients plus eight gradient bars) through
`SunRasterRenderer::render`, and emits the checked-in JSONL protocol
(`moui-sun-soak-jsonl-v1`) on stdout:

- `{"type":"frame","timestampSeconds":...,"frameMs":...}` once per real render,
  where `timestampSeconds` is native monotonic elapsed time relative to the
  observation origin and `frameMs` is the measured render duration;
- `{"type":"memory","timestampSeconds":...,"rssBytes":...}` for the current
  process resident set at start, about once per second, and at the end;
- `{"type":"crash","timestampSeconds":...,"node":"workload","reason":...}` if a
  render, presentation check, or RSS probe fails, followed by exit 1.

The workload never sleeps, seeds, or fills timestamps or memory values.
Unsupported arguments and invalid durations exit non-zero on stderr.

Run a short correctness check (not evidence):

```sh
moon check tools/soak/workload --target native
moon run tools/soak/workload --target native -- --duration-seconds 2 \
  > /tmp/soak-workload-short.jsonl
```

The bounded soak harness enforces the 60..3600 second lab window and labels
the report `lab-only-real-process-bounded-soak-not-72h-observation`. A real
72-hour observation remains unknown and is never inferred from this workload.
