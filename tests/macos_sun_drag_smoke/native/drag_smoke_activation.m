// macOS test-only activation hook for the Sun drag smoke.
//
// Compiled by `tests/build.mbtx` on macOS only and linked into the drag-smoke
// executable through `link_configs`. The portable C fallback in
// `drag_smoke_activation_fallback.c` defines the same C ABI on non-macOS hosts.
//
// Called from MoUI's `on_ready` callback on the AppKit main thread. It makes a
// verified activation/key attempt and installs a bounded main-thread monitor.
// The monitor keeps re-activating after an initial key grant whenever the app
// is inactive or the primary window loses key/visibility, so MoUI receives a
// fresh BecomeKey (`Focused(true)`) and the drag loop can resume. If no key is
// ever granted, the original 30s desktop-unavailable path stops the app
// cleanly. If key was granted but the smoke does not finish by the retention
// budget, a distinct retention-failure diagnostic stops the app cleanly.

#import <AppKit/AppKit.h>
#include "moonbit.h"

#include <stdint.h>
#include <stdio.h>

static const NSTimeInterval moui_drag_smoke_activation_timeout_seconds = 30.0;
static const NSTimeInterval moui_drag_smoke_retention_timeout_seconds = 95.0;
static const NSTimeInterval moui_drag_smoke_activation_retry_interval_seconds = 0.25;
static const unsigned int moui_drag_smoke_focus_diagnostic_limit = 20;
static NSString *const moui_drag_smoke_window_title = @"MoUI Slider Drag Smoke";

static NSTimer *g_moui_drag_smoke_activation_timer = nil;
static NSTimeInterval g_moui_drag_smoke_activation_started_at = 0.0;
static unsigned int g_moui_drag_smoke_activation_attempts = 0;
static BOOL g_moui_drag_smoke_key_ever_granted = NO;
static BOOL g_moui_drag_smoke_focus_lost = NO;
static unsigned int g_moui_drag_smoke_focus_losses = 0;
static unsigned int g_moui_drag_smoke_reacquisitions = 0;
static unsigned int g_moui_drag_smoke_focus_diagnostics_emitted = 0;
static unsigned int g_moui_drag_smoke_focus_diagnostics_suppressed = 0;

static void moui_drag_smoke_write_stderr(const char *line) {
  if (line == nil) {
    return;
  }
  fprintf(stderr, "%s\n", line);
  fflush(stderr);
}

static void moui_drag_smoke_emit_activation_success(void) {
  moui_drag_smoke_write_stderr(
    "MoUI macOS drag smoke activation: keyed=1"
  );
}

static NSWindow *moui_drag_smoke_find_primary_window(NSApplication *application) {
  if (application == nil) {
    return nil;
  }
  NSWindow *fallback = nil;
  for (NSWindow *window in application.windows) {
    if ([window isKindOfClass:[NSPanel class]]) {
      continue;
    }
    if ([window.title isEqualToString:moui_drag_smoke_window_title]) {
      return window;
    }
    if (fallback == nil) {
      fallback = window;
    }
  }
  return fallback;
}

static void moui_drag_smoke_observe(
  NSApplication *application,
  NSWindow **primary_out,
  BOOL *active_out,
  BOOL *visible_out,
  BOOL *keyed_out
) {
  if (primary_out != NULL) {
    *primary_out = nil;
  }
  if (active_out != NULL) {
    *active_out = NO;
  }
  if (visible_out != NULL) {
    *visible_out = NO;
  }
  if (keyed_out != NULL) {
    *keyed_out = NO;
  }
  if (application == nil) {
    return;
  }
  NSWindow *primary = moui_drag_smoke_find_primary_window(application);
  BOOL active = [application isActive];
  BOOL visible = primary != nil && [primary isVisible];
  BOOL keyed = primary != nil && [primary isKeyWindow] &&
               [application keyWindow] == primary;
  if (primary_out != NULL) {
    *primary_out = primary;
  }
  if (active_out != NULL) {
    *active_out = active;
  }
  if (visible_out != NULL) {
    *visible_out = visible;
  }
  if (keyed_out != NULL) {
    *keyed_out = keyed;
  }
}

static BOOL moui_drag_smoke_activate_once(
  NSApplication *application,
  NSWindow **primary_out,
  BOOL *active_out,
  BOOL *visible_out,
  BOOL *key_out
) {
  if (primary_out != NULL) {
    *primary_out = nil;
  }
  if (active_out != NULL) {
    *active_out = NO;
  }
  if (visible_out != NULL) {
    *visible_out = NO;
  }
  if (key_out != NULL) {
    *key_out = NO;
  }
  if (application == nil) {
    return NO;
  }

  // Unbundled command-line executables may still be prohibited after launch
  // on newer arm64 hosts. Only switch when needed so an ordinary Regular app's
  // Dock icon registration is not reset.
  if ([application activationPolicy] != NSApplicationActivationPolicyRegular) {
    [application setActivationPolicy:NSApplicationActivationPolicyRegular];
  }
  NSRunningApplication *running = [NSRunningApplication currentApplication];
  if (running != nil) {
    [running
      activateWithOptions:(NSApplicationActivateAllWindows |
                          NSApplicationActivateIgnoringOtherApps)];
  }
  [application activateIgnoringOtherApps:YES];

  NSWindow *primary = moui_drag_smoke_find_primary_window(application);
  if (primary != nil) {
    [primary orderFrontRegardless];
    [primary makeKeyAndOrderFront:nil];
  }

  BOOL active = NO;
  BOOL visible = NO;
  BOOL keyed = NO;
  NSWindow *observed_primary = nil;
  moui_drag_smoke_observe(
    application,
    &observed_primary,
    &active,
    &visible,
    &keyed
  );
  if (primary_out != NULL) {
    *primary_out = observed_primary;
  }
  if (active_out != NULL) {
    *active_out = active;
  }
  if (visible_out != NULL) {
    *visible_out = visible;
  }
  if (key_out != NULL) {
    *key_out = keyed;
  }
  return keyed;
}

static void moui_drag_smoke_emit_focus_lost(
  NSWindow *primary,
  BOOL active,
  BOOL visible,
  BOOL keyed,
  NSTimeInterval elapsed_seconds
) {
  if (g_moui_drag_smoke_focus_diagnostics_emitted >=
      moui_drag_smoke_focus_diagnostic_limit) {
    g_moui_drag_smoke_focus_diagnostics_suppressed += 1;
    return;
  }
  char line[512];
  snprintf(
    line,
    sizeof(line),
    "MoUI macOS drag smoke focus retention: lost focus at %.0f ms "
    "(attempts=%u active=%d primary_found=%d primary_visible=%d "
    "primary_key=%d)\n",
    elapsed_seconds * 1000.0,
    g_moui_drag_smoke_activation_attempts,
    active ? 1 : 0,
    primary != nil ? 1 : 0,
    visible ? 1 : 0,
    keyed ? 1 : 0
  );
  g_moui_drag_smoke_focus_diagnostics_emitted += 1;
  moui_drag_smoke_write_stderr(line);
}

static void moui_drag_smoke_emit_focus_reacquired(
  NSWindow *primary,
  BOOL active,
  BOOL visible,
  BOOL keyed,
  NSTimeInterval elapsed_seconds
) {
  if (g_moui_drag_smoke_focus_diagnostics_emitted >=
      moui_drag_smoke_focus_diagnostic_limit) {
    g_moui_drag_smoke_focus_diagnostics_suppressed += 1;
    return;
  }
  char line[512];
  snprintf(
    line,
    sizeof(line),
    "MoUI macOS drag smoke focus retention: reacquired focus at %.0f ms "
    "(attempts=%u active=%d primary_found=%d primary_visible=%d "
    "primary_key=%d)\n",
    elapsed_seconds * 1000.0,
    g_moui_drag_smoke_activation_attempts,
    active ? 1 : 0,
    primary != nil ? 1 : 0,
    visible ? 1 : 0,
    keyed ? 1 : 0
  );
  g_moui_drag_smoke_focus_diagnostics_emitted += 1;
  moui_drag_smoke_write_stderr(line);
}

static void moui_drag_smoke_emit_retention_failure(
  NSWindow *primary,
  BOOL active,
  BOOL visible,
  BOOL keyed,
  NSTimeInterval elapsed_seconds
) {
  char line[512];
  snprintf(
    line,
    sizeof(line),
    "MoUI macOS drag smoke focus retention failed: smoke did not complete "
    "within %.0f ms (attempts=%u active=%d primary_found=%d "
    "primary_visible=%d primary_key=%d key_granted=%d focus_losses=%u "
    "reacquisitions=%u diagnostics_suppressed=%u)\n",
    elapsed_seconds * 1000.0,
    g_moui_drag_smoke_activation_attempts,
    active ? 1 : 0,
    primary != nil ? 1 : 0,
    visible ? 1 : 0,
    keyed ? 1 : 0,
    g_moui_drag_smoke_key_ever_granted ? 1 : 0,
    g_moui_drag_smoke_focus_losses,
    g_moui_drag_smoke_reacquisitions,
    g_moui_drag_smoke_focus_diagnostics_suppressed
  );
  moui_drag_smoke_write_stderr(line);
}

static void moui_drag_smoke_emit_retention_schedule_failure(
  NSTimeInterval elapsed_seconds
) {
  char line[512];
  snprintf(
    line,
    sizeof(line),
    "MoUI macOS drag smoke focus retention failed: cannot schedule "
    "key-window retention monitor after key grant within %.0f ms "
    "(attempts=%u key_granted=1)\n",
    elapsed_seconds * 1000.0,
    g_moui_drag_smoke_activation_attempts
  );
  moui_drag_smoke_write_stderr(line);
}

static void moui_drag_smoke_emit_timeout(
  NSWindow *primary,
  BOOL active,
  BOOL visible,
  BOOL keyed,
  NSTimeInterval elapsed_seconds
) {
  fprintf(
    stderr,
    "MoUI macOS drag smoke desktop unavailable: gui session did not grant "
    "key window focus within %.0f ms (attempts=%u active=%d primary_found=%d "
    "primary_visible=%d primary_key=%d)\n",
    elapsed_seconds * 1000.0,
    g_moui_drag_smoke_activation_attempts,
    active ? 1 : 0,
    primary != nil ? 1 : 0,
    visible ? 1 : 0,
    keyed ? 1 : 0
  );
  fflush(stderr);
}

static void moui_drag_smoke_emit_exception(
  NSException *exception,
  NSTimeInterval elapsed_seconds
) {
  const char *exception_name =
    exception != nil && exception.name != nil
      ? exception.name.UTF8String
      : "unknown";
  if (g_moui_drag_smoke_key_ever_granted) {
    char line[512];
    snprintf(
      line,
      sizeof(line),
      "MoUI macOS drag smoke focus retention failed: reactivation "
      "exception after key grant within %.0f ms (attempts=%u exception=%s)\n",
      elapsed_seconds * 1000.0,
      g_moui_drag_smoke_activation_attempts,
      exception_name
    );
    moui_drag_smoke_write_stderr(line);
    return;
  }
  fprintf(
    stderr,
    "MoUI macOS drag smoke desktop unavailable: NSApplication activation "
    "failed in gui session within %.0f ms (attempts=%u exception=%s)\n",
    elapsed_seconds * 1000.0,
    g_moui_drag_smoke_activation_attempts,
    exception_name
  );
  fflush(stderr);
}

static void moui_drag_smoke_stop_application(NSApplication *application) {
  if (application == nil) {
    return;
  }
  @try {
    [application stop:nil];
    NSEvent *wake_event = [NSEvent
      otherEventWithType:NSEventTypeApplicationDefined
                location:NSZeroPoint
           modifierFlags:0
               timestamp:0.0
            windowNumber:0
                 context:nil
                 subtype:0
                   data1:0
                   data2:0];
    if (wake_event != nil) {
      [application postEvent:wake_event atStart:YES];
    }
  } @catch (NSException *exception) {
    (void)exception;
  }
}

static BOOL moui_drag_smoke_schedule_monitor(NSApplication *application) {
  if (g_moui_drag_smoke_activation_timer != nil) {
    [g_moui_drag_smoke_activation_timer invalidate];
    g_moui_drag_smoke_activation_timer = nil;
  }
  NSTimer *timer = [NSTimer
    timerWithTimeInterval:moui_drag_smoke_activation_retry_interval_seconds
                   repeats:YES
                     block:^(NSTimer *fired_timer) {
                       (void)fired_timer;
                       if (![NSThread isMainThread]) {
                         return;
                       }
                       @try {
                         if (g_moui_drag_smoke_activation_timer == nil) {
                           return;
                         }
                         NSTimeInterval elapsed =
                           [[NSProcessInfo processInfo] systemUptime] -
                           g_moui_drag_smoke_activation_started_at;
                         if (!g_moui_drag_smoke_key_ever_granted) {
                           g_moui_drag_smoke_activation_attempts += 1;
                           NSWindow *primary = nil;
                           BOOL active = NO;
                           BOOL visible = NO;
                           BOOL keyed = NO;
                           BOOL keyed_now = moui_drag_smoke_activate_once(
                             application,
                             &primary,
                             &active,
                             &visible,
                             &keyed
                           );
                           if (keyed_now) {
                             g_moui_drag_smoke_key_ever_granted = YES;
                             moui_drag_smoke_emit_activation_success();
                             return;
                           }
                           if (elapsed >=
                               moui_drag_smoke_activation_timeout_seconds) {
                             moui_drag_smoke_emit_timeout(
                               primary,
                               active,
                               visible,
                               keyed,
                               elapsed
                             );
                             [fired_timer invalidate];
                             g_moui_drag_smoke_activation_timer = nil;
                             moui_drag_smoke_stop_application(application);
                           }
                           return;
                         }
                         NSWindow *primary = nil;
                         BOOL active = NO;
                         BOOL visible = NO;
                         BOOL keyed = NO;
                         moui_drag_smoke_observe(
                           application,
                           &primary,
                           &active,
                           &visible,
                           &keyed
                         );
                         if (active && visible && keyed) {
                           if (g_moui_drag_smoke_focus_lost) {
                             g_moui_drag_smoke_focus_lost = NO;
                             g_moui_drag_smoke_reacquisitions += 1;
                             moui_drag_smoke_emit_focus_reacquired(
                               primary,
                               active,
                               visible,
                               keyed,
                               elapsed
                             );
                           }
                         } else {
                           if (!g_moui_drag_smoke_focus_lost) {
                             g_moui_drag_smoke_focus_lost = YES;
                             g_moui_drag_smoke_focus_losses += 1;
                             moui_drag_smoke_emit_focus_lost(
                               primary,
                               active,
                               visible,
                               keyed,
                               elapsed
                             );
                           }
                           g_moui_drag_smoke_activation_attempts += 1;
                           BOOL keyed_now = moui_drag_smoke_activate_once(
                             application,
                             &primary,
                             &active,
                             &visible,
                             &keyed
                           );
                           if (keyed_now) {
                             g_moui_drag_smoke_focus_lost = NO;
                             g_moui_drag_smoke_reacquisitions += 1;
                             moui_drag_smoke_emit_focus_reacquired(
                               primary,
                               active,
                               visible,
                               keyed,
                               elapsed
                             );
                           }
                         }
                         if (elapsed >=
                             moui_drag_smoke_retention_timeout_seconds) {
                           moui_drag_smoke_observe(
                             application,
                             &primary,
                             &active,
                             &visible,
                             &keyed
                           );
                           moui_drag_smoke_emit_retention_failure(
                             primary,
                             active,
                             visible,
                             keyed,
                             elapsed
                           );
                           [fired_timer invalidate];
                           g_moui_drag_smoke_activation_timer = nil;
                           moui_drag_smoke_stop_application(application);
                         }
                       } @catch (NSException *exception) {
                         NSTimeInterval elapsed =
                           [[NSProcessInfo processInfo] systemUptime] -
                           g_moui_drag_smoke_activation_started_at;
                         moui_drag_smoke_emit_exception(exception, elapsed);
                         [fired_timer invalidate];
                         g_moui_drag_smoke_activation_timer = nil;
                         moui_drag_smoke_stop_application(application);
                       }
                     }];
  if (timer == nil) {
    return NO;
  }
  g_moui_drag_smoke_activation_timer = timer;
  [[NSRunLoop mainRunLoop]
    addTimer:timer
     forMode:NSRunLoopCommonModes];
  return YES;
}

MOONBIT_FFI_EXPORT
int32_t moui_macos_drag_smoke_activate_primary_window(void) {
  if (![NSThread isMainThread]) {
    moui_drag_smoke_write_stderr(
      "MoUI macOS drag smoke desktop unavailable: activation hook called "
      "outside the main thread in gui session"
    );
    return 0;
  }
  if (g_moui_drag_smoke_activation_timer != nil) {
    [g_moui_drag_smoke_activation_timer invalidate];
    g_moui_drag_smoke_activation_timer = nil;
  }
  g_moui_drag_smoke_activation_attempts = 0;
  g_moui_drag_smoke_key_ever_granted = NO;
  g_moui_drag_smoke_focus_lost = NO;
  g_moui_drag_smoke_focus_losses = 0;
  g_moui_drag_smoke_reacquisitions = 0;
  g_moui_drag_smoke_focus_diagnostics_emitted = 0;
  g_moui_drag_smoke_focus_diagnostics_suppressed = 0;
  g_moui_drag_smoke_activation_started_at =
    [[NSProcessInfo processInfo] systemUptime];
  NSApplication *application = nil;
  @try {
    application = [NSApplication sharedApplication];
    if (application == nil) {
      moui_drag_smoke_write_stderr(
        "MoUI macOS drag smoke desktop unavailable: NSApplication "
        "sharedApplication=nil in gui session"
      );
      return -1;
    }
    NSWindow *primary = nil;
    BOOL active = NO;
    BOOL visible = NO;
    BOOL keyed = NO;
    g_moui_drag_smoke_activation_attempts = 1;
    BOOL keyed_now = moui_drag_smoke_activate_once(
      application,
      &primary,
      &active,
      &visible,
      &keyed
    );
    if (keyed_now) {
      g_moui_drag_smoke_key_ever_granted = YES;
      moui_drag_smoke_emit_activation_success();
      if (!moui_drag_smoke_schedule_monitor(application)) {
        NSTimeInterval elapsed =
          [[NSProcessInfo processInfo] systemUptime] -
          g_moui_drag_smoke_activation_started_at;
        moui_drag_smoke_emit_retention_schedule_failure(elapsed);
        moui_drag_smoke_stop_application(application);
        return -1;
      }
      return 1;
    }
    if (!moui_drag_smoke_schedule_monitor(application)) {
      NSTimeInterval elapsed =
        [[NSProcessInfo processInfo] systemUptime] -
        g_moui_drag_smoke_activation_started_at;
      moui_drag_smoke_write_stderr(
        "MoUI macOS drag smoke desktop unavailable: gui session cannot "
        "schedule key-window activation retry"
      );
      moui_drag_smoke_stop_application(application);
      (void)elapsed;
      return -1;
    }
    return 0;
  } @catch (NSException *exception) {
    NSTimeInterval elapsed =
      [[NSProcessInfo processInfo] systemUptime] -
      g_moui_drag_smoke_activation_started_at;
    moui_drag_smoke_emit_exception(exception, elapsed);
    moui_drag_smoke_stop_application(application);
    return -1;
  }
}
