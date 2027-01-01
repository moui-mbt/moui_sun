// Current-process resident-set measurement for the GPU offscreen soak workload.
//
// This reports the real working-set/RSS at the moment of the call. It is not
// a peak value and never falls back to a synthetic number: a failed probe
// returns 0 so the MoonBit side fails closed and exits non-zero.

#if defined(_WIN32)
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <psapi.h>
#elif defined(__APPLE__)
#include <mach/mach.h>
#elif defined(__linux__)
#include <stdio.h>
#include <unistd.h>
#endif

double moui_gpu_soak_current_rss_bytes(void) {
#if defined(_WIN32)
  PROCESS_MEMORY_COUNTERS counters;
  if (GetProcessMemoryInfo(GetCurrentProcess(), &counters, sizeof(counters))) {
    return (double)counters.WorkingSetSize;
  }
  return 0.0;
#elif defined(__APPLE__)
  mach_task_basic_info_data_t info;
  mach_msg_type_number_t count = MACH_TASK_BASIC_INFO_COUNT;
  kern_return_t status = task_info(
    mach_task_self(),
    MACH_TASK_BASIC_INFO,
    (task_info_t)&info,
    &count
  );
  if (status == KERN_SUCCESS) {
    return (double)info.resident_size;
  }
  return 0.0;
#elif defined(__linux__)
  FILE *file = fopen("/proc/self/statm", "r");
  if (file == NULL) {
    return 0.0;
  }
  unsigned long long virtual_pages = 0;
  unsigned long long resident_pages = 0;
  int matched = fscanf(file, "%llu %llu", &virtual_pages, &resident_pages);
  fclose(file);
  if (matched != 2) {
    return 0.0;
  }
  long page_size = sysconf(_SC_PAGESIZE);
  if (page_size <= 0) {
    return 0.0;
  }
  return (double)resident_pages * (double)page_size;
#else
  return 0.0;
#endif
}
