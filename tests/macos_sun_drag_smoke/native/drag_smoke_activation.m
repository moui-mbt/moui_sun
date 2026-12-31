// macOS test-only activation hook for the Sun drag smoke.
//
// Compiled by `tests/build.mbtx` on macOS only and linked into the drag-smoke
// executable through `link_configs`. The portable C fallback in
// `drag_smoke_activation_fallback.c` defines the same C ABI on non-macOS hosts.
//
// Called from MoUI's `on_ready` callback on the AppKit main thread. It makes a
// verified activation/key attempt and installs a bounded main-thread monitor.
// The first monitor pass after `on_ready` returns performs one bounded forced
// key transition with a cleanup-safe transient window, so the primary window
// receives a fresh BecomeKey (`Focused(true)`) after MoUI's run loop and
// dispatcher are ready. The monitor then keeps re-activating whenever the app
// is inactive or the primary window loses key/visibility. If no key is ever
// granted, the original 30s desktop-unavailable path stops the app cleanly. If
// key was granted but the smoke does not finish by the retention budget, a
// distinct retention-failure diagnostic stops the app cleanly.

#include <stdint.h>

typedef enum {
  MOUI_DRAG_SMOKE_FORCED_ACTION_CREATE_TRANSIENT = 0,
  MOUI_DRAG_SMOKE_FORCED_ACTION_MAKE_TRANSIENT_KEY = 1,
  MOUI_DRAG_SMOKE_FORCED_ACTION_ORDER_OUT_TRANSIENT = 2,
  MOUI_DRAG_SMOKE_FORCED_ACTION_RESTORE_PRIMARY = 3,
  MOUI_DRAG_SMOKE_FORCED_ACTION_CLEANUP_TRANSIENT = 4,
  MOUI_DRAG_SMOKE_FORCED_ACTION_DONE = 5
} MouiDragSmokeForcedAction;

static const unsigned int moui_drag_smoke_forced_transition_limit = 1u;

// Pure-C sequencing helpers. The portability test harness compiles this
// section with MOUI_DRAG_SMOKE_SEQUENCE_TEST to prove restore and cleanup for
// every success/failure path without pretending to exercise AppKit on Linux.
static MouiDragSmokeForcedAction moui_drag_smoke_forced_action_after(
  MouiDragSmokeForcedAction action,
  int succeeded
) {
  switch (action) {
    case MOUI_DRAG_SMOKE_FORCED_ACTION_CREATE_TRANSIENT:
      if (succeeded) {
        return MOUI_DRAG_SMOKE_FORCED_ACTION_MAKE_TRANSIENT_KEY;
      }
      return MOUI_DRAG_SMOKE_FORCED_ACTION_RESTORE_PRIMARY;
    case MOUI_DRAG_SMOKE_FORCED_ACTION_MAKE_TRANSIENT_KEY:
      return MOUI_DRAG_SMOKE_FORCED_ACTION_ORDER_OUT_TRANSIENT;
    case MOUI_DRAG_SMOKE_FORCED_ACTION_ORDER_OUT_TRANSIENT:
      return MOUI_DRAG_SMOKE_FORCED_ACTION_RESTORE_PRIMARY;
    case MOUI_DRAG_SMOKE_FORCED_ACTION_RESTORE_PRIMARY:
      return MOUI_DRAG_SMOKE_FORCED_ACTION_CLEANUP_TRANSIENT;
    case MOUI_DRAG_SMOKE_FORCED_ACTION_CLEANUP_TRANSIENT:
      return MOUI_DRAG_SMOKE_FORCED_ACTION_DONE;
    case MOUI_DRAG_SMOKE_FORCED_ACTION_DONE:
    default:
      return MOUI_DRAG_SMOKE_FORCED_ACTION_DONE;
  }
}

static int moui_drag_smoke_should_force_key_transition(
  int key_granted,
  unsigned int forced_transitions
) {
  return key_granted != 0 &&
         forced_transitions < moui_drag_smoke_forced_transition_limit;
}

#if !defined(MOUI_DRAG_SMOKE_SEQUENCE_TEST)

#import <AppKit/AppKit.h>
#include "moonbit.h"

#include <stdio.h>

static const NSTimeInterval moui_drag_smoke_activation_timeout_seconds = 30.0;
static const NSTimeInterval moui_drag_smoke_retention_timeout_seconds = 95.0;
static const NSTimeInterval moui_drag_smoke_activation_retry_interval_seconds = 0.25;
static const unsigned int moui_drag_smoke_focus_diagnostic_limit = 20;
static NSString *const moui_drag_smoke_window_title = @"MoUI Slider Drag Smoke";

static NSTimer *g_moui_drag_smoke_activation_timer = nil;
static NSWindow *g_moui_drag_smoke_transient_window = nil;
static NSTimeInterval g_moui_drag_smoke_activation_started_at = 0.0;
static unsigned int g_moui_drag_smoke_activation_attempts = 0;
static BOOL g_moui_drag_smoke_key_ever_granted = NO;
static BOOL g_moui_drag_smoke_focus_lost = NO;
static unsigned int g_moui_drag_smoke_focus_losses = 0;
static unsigned int g_moui_drag_smoke_reacquisitions = 0;
static unsigned int g_moui_drag_smoke_focus_diagnostics_emitted = 0;
static unsigned int g_moui_drag_smoke_focus_diagnostics_suppressed = 0;
static unsigned int g_moui_drag_smoke_forced_transitions = 0;
static BOOL g_moui_drag_smoke_forced_transient_created = NO;
static BOOL g_moui_drag_smoke_forced_transient_keyed = NO;
static BOOL g_moui_drag_smoke_forced_primary_resigned = NO;
static BOOL g_moui_drag_smoke_forced_primary_keyed = NO;
static BOOL g_moui_drag_smoke_forced_transient_cleaned = NO;

// A borderless NSWindow normally refuses key status. This test-only subclass
// exists solely to take key status for the bounded resign/re-key transition.
@interface MouiDragSmokeTransientWindow : NSWindow
@end

@implementation MouiDragSmokeTransientWindow

- (BOOL)canBecomeKeyWindow {
  return YES;
}

- (BOOL)canBecomeMainWindow {
  return YES;
}

@end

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

static BOOL moui_drag_smoke_cleanup_transient_window(
  NSApplication *application
) {
  NSWindow *transient = g_moui_drag_smoke_transient_window;
  if (transient == nil) {
    return YES;
  }
  @try {
    [transient orderOut:nil];
  } @catch (NSException *exception) {
    (void)exception;
  }
  @try {
    // `releasedWhenClosed` is set to NO before close, so ARC owns the window
    // lifetime and close only removes it from AppKit's visible window list.
    [transient close];
  } @catch (NSException *exception) {
    (void)exception;
  }
  BOOL visible = YES;
  @try {
    visible = [transient isVisible];
  } @catch (NSException *exception) {
    (void)exception;
  }
  (void)application;
  BOOL cleaned = !visible;
  if (cleaned && g_moui_drag_smoke_transient_window == transient) {
    g_moui_drag_smoke_transient_window = nil;
  }
  transient = nil;
  return cleaned;
}

static void moui_drag_smoke_emit_forced_transition(
  NSApplication *application,
  NSTimeInterval elapsed_seconds
) {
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
  char line[640];
  snprintf(
    line,
    sizeof(line),
    "MoUI macOS drag smoke forced key transition: attempt=%u/%u "
    "transient_created=%d transient_keyed=%d primary_resigned=%d "
    "primary_keyed=%d active=%d primary_found=%d primary_visible=%d "
    "primary_key=%d transient_cleaned=%d elapsed_ms=%.0f\n",
    g_moui_drag_smoke_forced_transitions,
    moui_drag_smoke_forced_transition_limit,
    g_moui_drag_smoke_forced_transient_created ? 1 : 0,
    g_moui_drag_smoke_forced_transient_keyed ? 1 : 0,
    g_moui_drag_smoke_forced_primary_resigned ? 1 : 0,
    g_moui_drag_smoke_forced_primary_keyed ? 1 : 0,
    active ? 1 : 0,
    primary != nil ? 1 : 0,
    visible ? 1 : 0,
    keyed ? 1 : 0,
    g_moui_drag_smoke_forced_transient_cleaned ? 1 : 0,
    elapsed_seconds * 1000.0
  );
  moui_drag_smoke_write_stderr(line);
}

static void moui_drag_smoke_run_forced_key_transition(
  NSApplication *application,
  NSWindow *primary
) {
  NSWindow *transient = nil;
  NSException *first_exception = nil;
  MouiDragSmokeForcedAction action =
    MOUI_DRAG_SMOKE_FORCED_ACTION_CREATE_TRANSIENT;
  while (action != MOUI_DRAG_SMOKE_FORCED_ACTION_DONE) {
    BOOL succeeded = NO;
    @try {
      switch (action) {
        case MOUI_DRAG_SMOKE_FORCED_ACTION_CREATE_TRANSIENT:
          // The 1x1 borderless window is transient, excluded from cycling and
          // the window menu, and owned by ARC for one bounded transition.
          transient = [[MouiDragSmokeTransientWindow alloc]
            initWithContentRect:NSMakeRect(0.0, 0.0, 1.0, 1.0)
                      styleMask:NSWindowStyleMaskBorderless
                        backing:NSBackingStoreBuffered
                          defer:YES];
          if (transient != nil) {
            g_moui_drag_smoke_transient_window = transient;
            g_moui_drag_smoke_forced_transient_created = YES;
            transient.releasedWhenClosed = NO;
            transient.collectionBehavior =
              NSWindowCollectionBehaviorTransient |
              NSWindowCollectionBehaviorIgnoresCycle;
            transient.excludedFromWindowsMenu = YES;
            transient.hasShadow = NO;
            succeeded = YES;
          }
          break;
        case MOUI_DRAG_SMOKE_FORCED_ACTION_MAKE_TRANSIENT_KEY:
          if (transient != nil && application != nil) {
            [application activateIgnoringOtherApps:YES];
            [transient makeKeyAndOrderFront:nil];
            BOOL transient_keyed =
              [transient isKeyWindow] &&
              [application keyWindow] == transient;
            BOOL primary_resigned =
              primary != nil &&
              [application keyWindow] != primary &&
              ![primary isKeyWindow];
            g_moui_drag_smoke_forced_transient_keyed = transient_keyed;
            g_moui_drag_smoke_forced_primary_resigned = primary_resigned;
            succeeded = transient_keyed && primary_resigned;
          }
          break;
        case MOUI_DRAG_SMOKE_FORCED_ACTION_ORDER_OUT_TRANSIENT:
          if (transient != nil) {
            [transient orderOut:nil];
            succeeded = ![transient isVisible];
          }
          break;
        case MOUI_DRAG_SMOKE_FORCED_ACTION_RESTORE_PRIMARY:
          if (application != nil && primary != nil) {
            NSWindow *observed_primary = nil;
            BOOL active = NO;
            BOOL visible = NO;
            BOOL keyed = NO;
            BOOL restored = moui_drag_smoke_activate_once(
              application,
              &observed_primary,
              &active,
              &visible,
              &keyed
            );
            BOOL restored_primary = restored && observed_primary == primary;
            g_moui_drag_smoke_forced_primary_keyed = restored_primary;
            succeeded = restored_primary;
          }
          break;
        case MOUI_DRAG_SMOKE_FORCED_ACTION_CLEANUP_TRANSIENT:
          g_moui_drag_smoke_forced_transient_cleaned =
            moui_drag_smoke_cleanup_transient_window(application);
          transient = nil;
          succeeded = g_moui_drag_smoke_forced_transient_cleaned;
          break;
        case MOUI_DRAG_SMOKE_FORCED_ACTION_DONE:
          break;
      }
    } @catch (NSException *exception) {
      succeeded = NO;
      if (first_exception == nil) {
        first_exception = exception;
      }
    }
    action = moui_drag_smoke_forced_action_after(
      action,
      succeeded ? 1 : 0
    );
  }
  if (g_moui_drag_smoke_transient_window != nil ||
      transient != nil) {
    BOOL cleaned = moui_drag_smoke_cleanup_transient_window(application);
    g_moui_drag_smoke_forced_transient_cleaned = cleaned;
    transient = nil;
  }
  // Cleanup and primary restoration have run before the exception escapes, so
  // the monitor can stop the app without leaking the transient or losing
  // visibility/key state.
  if (first_exception != nil) {
    @throw first_exception;
  }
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
    "reacquisitions=%u forced_transitions=%u forced_transient_keyed=%d "
    "forced_primary_resigned=%d forced_primary_keyed=%d "
    "forced_transient_cleaned=%d diagnostics_suppressed=%u)\n",
    elapsed_seconds * 1000.0,
    g_moui_drag_smoke_activation_attempts,
    active ? 1 : 0,
    primary != nil ? 1 : 0,
    visible ? 1 : 0,
    keyed ? 1 : 0,
    g_moui_drag_smoke_key_ever_granted ? 1 : 0,
    g_moui_drag_smoke_focus_losses,
    g_moui_drag_smoke_reacquisitions,
    g_moui_drag_smoke_forced_transitions,
    g_moui_drag_smoke_forced_transient_keyed ? 1 : 0,
    g_moui_drag_smoke_forced_primary_resigned ? 1 : 0,
    g_moui_drag_smoke_forced_primary_keyed ? 1 : 0,
    g_moui_drag_smoke_forced_transient_cleaned ? 1 : 0,
    g_moui_drag_smoke_focus_diagnostics_suppressed
  );
  moui_drag_smoke_write_stderr(line);
}

static void moui_drag_smoke_emit_forced_cleanup_failure(
  NSTimeInterval elapsed_seconds
) {
  fprintf(
    stderr,
    "MoUI macOS drag smoke focus retention failed: forced key transition "
    "could not clean up its transient key window within %.0f ms "
    "(attempts=%u forced_transitions=%u transient_cleaned=%d)\n",
    elapsed_seconds * 1000.0,
    g_moui_drag_smoke_activation_attempts,
    g_moui_drag_smoke_forced_transitions,
    g_moui_drag_smoke_forced_transient_cleaned ? 1 : 0
  );
  fflush(stderr);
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
      "MoUI macOS drag smoke focus retention failed: key-window retention "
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
  moui_drag_smoke_cleanup_transient_window(application);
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
                          if (moui_drag_smoke_should_force_key_transition(
                                g_moui_drag_smoke_key_ever_granted ? 1 : 0,
                                g_moui_drag_smoke_forced_transitions
                              )) {
                            g_moui_drag_smoke_forced_transitions += 1;
                            @try {
                              moui_drag_smoke_run_forced_key_transition(
                                application,
                                primary
                              );
                            } @catch (NSException *exception) {
                              moui_drag_smoke_emit_forced_transition(
                                application,
                                elapsed
                              );
                              moui_drag_smoke_emit_exception(
                                exception,
                                elapsed
                              );
                              [fired_timer invalidate];
                              g_moui_drag_smoke_activation_timer = nil;
                              moui_drag_smoke_stop_application(application);
                              return;
                            }
                            moui_drag_smoke_emit_forced_transition(
                              application,
                              elapsed
                            );
                            if (!g_moui_drag_smoke_forced_transient_cleaned) {
                              moui_drag_smoke_emit_forced_cleanup_failure(
                                elapsed
                              );
                              [fired_timer invalidate];
                              g_moui_drag_smoke_activation_timer = nil;
                              moui_drag_smoke_stop_application(application);
                              return;
                            }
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
  moui_drag_smoke_cleanup_transient_window(nil);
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
  g_moui_drag_smoke_forced_transitions = 0;
  g_moui_drag_smoke_forced_transient_created = NO;
  g_moui_drag_smoke_forced_transient_keyed = NO;
  g_moui_drag_smoke_forced_primary_resigned = NO;
  g_moui_drag_smoke_forced_primary_keyed = NO;
  g_moui_drag_smoke_forced_transient_cleaned = NO;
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

#endif
