// macOS test-only activation hook for the Sun drag smoke.
//
// Compiled by `tests/build.mbtx` on macOS only and linked into the drag-smoke
// executable through `link_configs`. The portable C fallback in
// `drag_smoke_activation_fallback.c` defines the same C ABI on non-macOS hosts.
//
// Called from MoUI's `on_ready` callback on the AppKit main thread. It makes a
// verified activation/key attempt and, when the primary window is not yet key,
// installs a bounded main-thread retry timer. A no-focus result writes an
// explicit desktop-unavailable diagnostic to stderr, flushes it, and stops the
// AppKit run loop so the smoke exits cleanly without emitting a frames marker.

#import <AppKit/AppKit.h>
#include "moonbit.h"

#include <stdint.h>
#include <stdio.h>

static const NSTimeInterval moui_drag_smoke_activation_timeout_seconds = 30.0;
static const NSTimeInterval moui_drag_smoke_activation_retry_interval_seconds = 0.25;
static NSString *const moui_drag_smoke_window_title = @"MoUI Slider Drag Smoke";

static NSTimer *g_moui_drag_smoke_activation_timer = nil;
static NSTimeInterval g_moui_drag_smoke_activation_started_at = 0.0;
static unsigned int g_moui_drag_smoke_activation_attempts = 0;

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
  if (key_out != NULL) {
    *key_out = keyed;
  }
  return keyed;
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

static BOOL moui_drag_smoke_schedule_retry(NSApplication *application) {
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
                           [fired_timer invalidate];
                           g_moui_drag_smoke_activation_timer = nil;
                           moui_drag_smoke_emit_activation_success();
                           return;
                         }
                         NSTimeInterval elapsed =
                           [[NSProcessInfo processInfo] systemUptime] -
                           g_moui_drag_smoke_activation_started_at;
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
      moui_drag_smoke_emit_activation_success();
      return 1;
    }
    if (!moui_drag_smoke_schedule_retry(application)) {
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
