package com.moui.sun.proof;

import android.text.Editable;
import android.text.Selection;
import android.view.View;
import android.view.inputmethod.BaseInputConnection;
import android.view.inputmethod.CompletionInfo;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.widget.EditText;

/**
 * Bounded Sun-owned Android InputConnection wrapper.
 *
 * <p>This wrapper targets the real EditText/Editable owned by the proof and
 * delegates the scoped callbacks to the real InputConnection returned by the
 * framework. Each bounded callback is mapped to a shared Android raw code,
 * validated against the real buffer/selection by the C bridge, and only then
 * forwarded to the framework. Cursor-anchor requests and system cursor-anchor
 * callbacks are intentionally not part of this bridge.</p>
 */
public final class SunInputConnectionBridge extends BaseInputConnection {
  private static final int RAW_SET_COMPOSING_TEXT = 400;
  private static final int RAW_COMMIT_TEXT = 401;
  private static final int RAW_FINISH_COMPOSING_TEXT = 402;
  private static final int RAW_SET_COMPOSING_REGION = 403;
  private static final int RAW_SET_SELECTION = 404;
  private static final int RAW_DELETE_SURROUNDING_TEXT = 405;
  private static final int RAW_GET_TEXT_BEFORE_CURSOR = 406;
  private static final int RAW_GET_TEXT_AFTER_CURSOR = 407;
  private static final int RAW_GET_SELECTED_TEXT = 408;
  private static final int RAW_GET_CURSOR_CAPS_MODE = 409;
  private static final int RAW_CANCEL_COMPOSITION = 410;
  private static final int FLAG_COMPOSITION_START = 1;
  private static final int FLAG_CANCEL = 2;

  private static final int PROBE_AVAILABLE = 1;
  private static final int PROBE_UNAVAILABLE = 2;
  private static final int STALE_REVISION = 9;
  private static final int INVALID_RANGE = 8;
  private static final int MAX_QUERY_LENGTH = 4096;

  static {
    System.loadLibrary("moui_sun_device_proof");
  }

  private static native int nativeProbeCode();
  private static native String nativeProbeReason();
  private static native long nativeCreate();
  private static native int nativeAttach(long handle, int initialSelStart,
      int initialSelEnd, int inputType, int imeOptions, int textLength);
  private static native int nativeDetach(long handle);
  private static native String nativeMapLabel(long handle, int rawCode,
      int flags, int textLength, int caretPosition, int hasCaret,
      int segmentCount);
  private static native int nativeApply(long handle, int revision, int rawCode,
      int flags, int textLength, int caretPosition, int hasCaret,
      int selectedStart, int selectedEnd, int segmentCount);
  private static native int nativeQuery(long handle, int revision, int rawCode,
      int requestedLength, int selectionStart, int selectionEnd,
      int cursorCapsMode);
  private static native int nativeValidateRange(long handle, int start,
      int end, int preeditLength, int bufferLength);
  private static native int nativeRevision(long handle);
  private static native int nativeActive(long handle);
  private static native String nativeReason(long handle);
  private static native void nativeDispose(long handle);
  private static native int nativeRetainedHandles();
  private static native int nativeMoonbitAdapterProbe();

  private final EditText editText;
  private final Editable editable;
  private final InputConnection delegate;
  private final EditorInfo editorInfo;

  private int probeCode = PROBE_UNAVAILABLE;
  private String probeReason = "";
  private long bridgeHandle = 0L;
  private int attachStatus = -1;
  private int detachStatus = -1;
  private int currentRevision = -1;
  private int lastStatus = -1;
  private String lastLabel = "";
  private String lastReason = "";
  private boolean adapterCreated = false;
  private boolean adapterDisposed = false;
  private boolean bridgeAttached = false;
  private boolean bridgeDetached = false;
  private int callbackErrors = 0;
  private int cleanupErrors = 0;
  private int cursorAnchorRequestsStubbed = 0;
  private boolean closed = false;
  private String preCompositionText = "";
  private int preCompositionSelectionStart = -1;
  private int preCompositionSelectionEnd = -1;

  public SunInputConnectionBridge(EditText editText, InputConnection delegate,
      EditorInfo editorInfo) {
    super(editText, true);
    this.editText = editText;
    this.editable = editText == null ? null : editText.getText();
    this.delegate = delegate;
    this.editorInfo = editorInfo;

    probeCode = nativeProbeCode();
    String reason = nativeProbeReason();
    probeReason = reason == null ? "" : reason;
    if (probeCode != PROBE_AVAILABLE || delegate == null || editable == null
        || editorInfo == null) {
      lastReason = probeCode == PROBE_AVAILABLE
          ? "real Editable/InputConnection/EditorInfo framework prerequisite is unavailable"
          : probeReason;
      return;
    }
    bridgeHandle = nativeCreate();
    if (bridgeHandle == 0L) {
      lastReason = "native bridge handle allocation returned zero";
      return;
    }
    adapterCreated = true;
    attachStatus = nativeAttach(bridgeHandle,
        editorInfo.initialSelStart, editorInfo.initialSelEnd,
        editorInfo.inputType, editorInfo.imeOptions, editable.length());
    currentRevision = nativeRevision(bridgeHandle);
    if (attachStatus == 0) {
      bridgeAttached = true;
    } else {
      lastReason = validNativeReason(nativeReason(bridgeHandle));
    }
  }

  public static int probeRuntimeCode() {
    return nativeProbeCode();
  }

  public static String probeRuntimeReason() {
    String reason = nativeProbeReason();
    return reason == null ? "" : reason;
  }

  public static int probeMoonbitAdapterRuntime() {
    return nativeMoonbitAdapterProbe();
  }

  private static String validNativeReason(String reason) {
    return reason == null || reason.isEmpty()
        ? "native Android InputConnection bridge rejected the request"
        : reason;
  }

  private int selectionStart() {
    if (editable == null) {
      return -1;
    }
    return Selection.getSelectionStart(editable);
  }

  private int selectionEnd() {
    if (editable == null) {
      return -1;
    }
    return Selection.getSelectionEnd(editable);
  }

  private int boundedCaret(int textLength, int newCursorPosition) {
    if (newCursorPosition > 0) {
      int offset = textLength - (newCursorPosition - 1);
      return Math.max(0, Math.min(textLength, offset));
    }
    return Math.max(0, Math.min(textLength, newCursorPosition));
  }

  private int boundedBufferArgument(long length) {
    if (length > MAX_QUERY_LENGTH) {
      return MAX_QUERY_LENGTH + 1;
    }
    if (length < 0) {
      return -1;
    }
    return (int)length;
  }

  private int validateRange(int rawCode, int flags, int start, int end,
      int preeditLength, int bufferLength, int labelTextLength,
      int caretPosition, boolean hasCaret, int segmentCount) {
    if (!bridgeAttached || bridgeHandle == 0L) {
      lastStatus = -1;
      lastLabel = "unavailable";
      lastReason = "native Android InputConnection bridge is not attached";
      return lastStatus;
    }
    lastLabel = mapLabel(rawCode, flags, labelTextLength, caretPosition,
        hasCaret, segmentCount);
    int status = nativeValidateRange(bridgeHandle, start, end, preeditLength,
        bufferLength);
    lastStatus = status;
    if (status == 0) {
      lastReason = "";
    } else {
      lastReason = validNativeReason(nativeReason(bridgeHandle));
    }
    return status;
  }

  private int replacementStart(int selectionStartValue, boolean composingText,
      int flags) {
    if (editable == null || (composingText && activeAtStart(flags))) {
      return selectionStartValue;
    }
    int composingStart = BaseInputConnection.getComposingSpanStart(editable);
    int composingEnd = BaseInputConnection.getComposingSpanEnd(editable);
    if (composingStart >= 0 && composingEnd >= composingStart
        && composingEnd <= editable.length()) {
      return composingStart;
    }
    return selectionStartValue;
  }

  private int replacementEnd(int selectionStartValue, int selectionEndValue,
      boolean composingText, int flags) {
    if (editable == null || (composingText && activeAtStart(flags))) {
      return selectionEndValue;
    }
    int composingStart = BaseInputConnection.getComposingSpanStart(editable);
    int composingEnd = BaseInputConnection.getComposingSpanEnd(editable);
    if (composingStart >= 0 && composingEnd >= composingStart
        && composingEnd <= editable.length()) {
      return composingEnd;
    }
    return selectionEndValue;
  }

  private String mapLabel(int rawCode, int flags, int textLength,
      int caretPosition, boolean hasCaret, int segmentCount) {
    if (bridgeHandle == 0L) {
      return "unknown";
    }
    String label = nativeMapLabel(bridgeHandle, rawCode, flags, textLength,
        caretPosition, hasCaret ? 1 : 0, segmentCount);
    lastLabel = label == null ? "" : label;
    return lastLabel;
  }

  private int applyNative(int rawCode, int flags, int textLength,
      int caretPosition, boolean hasCaret, int selectedStart,
      int selectedEnd, int segmentCount) {
    if (!bridgeAttached || bridgeHandle == 0L) {
      lastStatus = -1;
      lastLabel = "unavailable";
      lastReason = "native Android InputConnection bridge is not attached";
      return lastStatus;
    }
    currentRevision = nativeRevision(bridgeHandle);
    lastLabel = mapLabel(rawCode, flags, textLength, caretPosition,
        hasCaret, segmentCount);
    lastStatus = nativeApply(bridgeHandle, currentRevision, rawCode, flags,
        textLength, caretPosition, hasCaret ? 1 : 0, selectedStart,
        selectedEnd, segmentCount);
    if (lastStatus == 0) {
      currentRevision = nativeRevision(bridgeHandle);
      lastReason = "";
    } else {
      lastReason = validNativeReason(nativeReason(bridgeHandle));
    }
    return lastStatus;
  }

  private int queryNative(int rawCode, int requestedLength,
      int cursorCapsMode) {
    if (!bridgeAttached || bridgeHandle == 0L) {
      lastStatus = -1;
      lastReason = "native Android InputConnection bridge is not attached";
      return lastStatus;
    }
    int start = selectionStart();
    int end = selectionEnd();
    int bufferLength = editable == null ? 0 : editable.length();
    int rangeStatus = validateRange(rawCode, 0, start, end, 0, bufferLength,
        requestedLength, 0, false, 0);
    if (rangeStatus != 0) {
      return rangeStatus;
    }
    currentRevision = nativeRevision(bridgeHandle);
    lastStatus = nativeQuery(bridgeHandle, currentRevision, rawCode,
        requestedLength, start, end, cursorCapsMode);
    if (lastStatus != 0) {
      lastReason = validNativeReason(nativeReason(bridgeHandle));
    } else {
      lastReason = "";
    }
    return lastStatus;
  }

  private boolean delegateCompositionCall(int rawCode, int flags,
      CharSequence text, int newCursorPosition, boolean composingText,
      boolean commit) {
    String value = text == null ? "" : text.toString();
    int textLength = value.length();
    int caret = composingText
        ? boundedCaret(textLength, newCursorPosition)
        : textLength;
    int start = selectionStart();
    int end = selectionEnd();
    int bufferLength = editable == null ? 0 : editable.length();
    int currentRange = validateRange(rawCode, flags, start, end, 0,
        bufferLength, textLength, caret, composingText, 0);
    if (currentRange != 0) {
      return false;
    }
    int replaceStart = replacementStart(start, composingText, flags);
    int replaceEnd = replacementEnd(start, end, composingText, flags);
    int targetRange = validateRange(rawCode, flags, replaceStart,
        replaceEnd, 0, bufferLength, textLength, caret, composingText, 0);
    if (targetRange != 0) {
      return false;
    }
    long resultLength = (long)bufferLength - (replaceEnd - replaceStart)
        + textLength;
    int resultArgument = boundedBufferArgument(resultLength);
    int resultRange = validateRange(rawCode, flags, 0, resultArgument,
        composingText ? textLength : 0, resultArgument, textLength, caret,
        composingText, 0);
    if (resultRange != 0) {
      return false;
    }
    int status = applyNative(rawCode, flags, textLength, caret,
        composingText, -1, -1, 0);
    if (status != 0) {
      return false;
    }
    try {
      if (composingText && activeAtStart(flags)) {
        preCompositionText = editable == null ? "" : editable.toString();
        preCompositionSelectionStart = selectionStart();
        preCompositionSelectionEnd = selectionEnd();
      }
      boolean accepted;
      if (composingText) {
        accepted = delegate.setComposingText(value, newCursorPosition);
      } else if (commit) {
        accepted = delegate.commitText(value, newCursorPosition);
      } else {
        accepted = false;
      }
      if (!accepted) {
        lastReason = "real InputConnection rejected the bounded composition callback";
      }
      return accepted;
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection callback threw: "
          + error.getClass().getName();
      return false;
    }
  }

  private static boolean activeAtStart(int flags) {
    return (flags & FLAG_COMPOSITION_START) != 0;
  }

  @Override
  public boolean setComposingText(CharSequence text, int newCursorPosition) {
    int active = bridgeHandle == 0L ? 0 : nativeActive(bridgeHandle);
    int flags = active == 1 ? 0 : FLAG_COMPOSITION_START;
    return delegateCompositionCall(RAW_SET_COMPOSING_TEXT, flags, text,
        newCursorPosition, true, false);
  }

  /**
   * Explicit composition-text update route supplied by the bounded wrapper.
   * It uses the same native/revision path as setComposingText.
   */
  public boolean updateCompositionText(CharSequence text,
      int newCursorPosition) {
    int active = bridgeHandle == 0L ? 0 : nativeActive(bridgeHandle);
    int flags = active == 1 ? 0 : FLAG_COMPOSITION_START;
    return delegateCompositionCall(RAW_SET_COMPOSING_TEXT, flags, text,
        newCursorPosition, true, false);
  }

  @Override
  public boolean commitText(CharSequence text, int newCursorPosition) {
    return delegateCompositionCall(RAW_COMMIT_TEXT, 0, text,
        newCursorPosition, false, true);
  }

  @Override
  public boolean finishComposingText() {
    int status = applyNative(RAW_FINISH_COMPOSING_TEXT, 0, 0, 0, false,
        -1, -1, 0);
    if (status != 0) {
      return false;
    }
    try {
      return delegate.finishComposingText();
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection finish callback threw: "
          + error.getClass().getName();
      return false;
    }
  }

  /**
   * Explicit bounded cancel route. It validates the cancel callback through the
   * native bridge, ends the framework composition, and restores the captured
   * pre-composition document snapshot through the delegate's text operations.
   */
  public boolean cancelComposition() {
    int status = applyNative(RAW_CANCEL_COMPOSITION, 0, 0, 0, false,
        -1, -1, 0);
    if (status != 0) {
      return false;
    }
    try {
      boolean finished = delegate.finishComposingText();
      if (!finished) {
        return false;
      }
      if (editable == null || preCompositionSelectionStart < 0 ||
          preCompositionSelectionEnd < preCompositionSelectionStart) {
        return false;
      }
      int currentLength = editable.length();
      if (!delegate.setSelection(currentLength, currentLength)) {
        return false;
      }
      if (currentLength > 0 &&
          !delegate.deleteSurroundingText(currentLength, 0)) {
        return false;
      }
      if (!delegate.commitText(preCompositionText, 1)) {
        return false;
      }
      return delegate.setSelection(preCompositionSelectionStart,
          preCompositionSelectionEnd);
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection cancel callback threw: "
          + error.getClass().getName();
      return false;
    }
  }

  @Override
  public boolean setComposingRegion(int start, int end) {
    int bufferLength = editable == null ? 0 : editable.length();
    int preeditLength = end >= start ? end - start : 0;
    int rangeStatus = validateRange(RAW_SET_COMPOSING_REGION, 0, start, end,
        preeditLength, bufferLength, bufferLength, 0, false, 0);
    if (rangeStatus != 0) {
      return false;
    }
    int status = applyNative(RAW_SET_COMPOSING_REGION, 0, bufferLength, 0,
        false, start, end, 0);
    if (status != 0) {
      return false;
    }
    try {
      return delegate.setComposingRegion(start, end);
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection composing-region callback threw: "
          + error.getClass().getName();
      return false;
    }
  }

  @Override
  public boolean setSelection(int start, int end) {
    int bufferLength = editable == null ? 0 : editable.length();
    int rangeStatus = validateRange(RAW_SET_SELECTION, 0, start, end, 0,
        bufferLength, bufferLength, 0, false, 0);
    if (rangeStatus != 0) {
      return false;
    }
    int status = applyNative(RAW_SET_SELECTION, 0, bufferLength, 0, false,
        start, end, 0);
    if (status != 0) {
      return false;
    }
    try {
      return delegate.setSelection(start, end);
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection selection callback threw: "
          + error.getClass().getName();
      return false;
    }
  }

  @Override
  public boolean deleteSurroundingText(int beforeLength, int afterLength) {
    return deleteAround(RAW_DELETE_SURROUNDING_TEXT, beforeLength,
        afterLength, false);
  }

  private int codePointDeleteStart(int from, int codePoints) {
    int cursor = from;
    int remaining = codePoints;
    while (remaining > 0 && cursor > 0) {
      cursor--;
      if (cursor > 0
          && Character.isLowSurrogate(editable.charAt(cursor))
          && Character.isHighSurrogate(editable.charAt(cursor - 1))) {
        cursor--;
      }
      remaining--;
    }
    return cursor;
  }

  private int codePointDeleteEnd(int from, int codePoints) {
    int cursor = from;
    int remaining = codePoints;
    while (remaining > 0 && cursor < editable.length()) {
      if (cursor + 1 < editable.length()
          && Character.isHighSurrogate(editable.charAt(cursor))
          && Character.isLowSurrogate(editable.charAt(cursor + 1))) {
        cursor += 2;
      } else {
        cursor++;
      }
      remaining--;
    }
    return cursor;
  }

  private boolean deleteAround(int rawCode, int beforeLength,
      int afterLength, boolean codePoints) {
    if (beforeLength < 0 || afterLength < 0) {
      lastStatus = INVALID_RANGE;
      lastLabel = bridgeHandle == 0L
          ? "update"
          : mapLabel(rawCode, 0, 0, 0, false, 0);
      lastReason = "delete surrounding lengths must be non-negative";
      return false;
    }
    int bufferLength = editable == null ? 0 : editable.length();
    int start = selectionStart();
    int end = selectionEnd();
    int currentRange = validateRange(rawCode, 0, start, end, 0, bufferLength,
        bufferLength, 0, false, 0);
    if (currentRange != 0) {
      return false;
    }
    if (beforeLength > MAX_QUERY_LENGTH || afterLength > MAX_QUERY_LENGTH) {
      validateRange(rawCode, 0, 0, 0, 0, MAX_QUERY_LENGTH + 1,
          bufferLength, bufferLength, 0, false, 0);
      return false;
    }
    int deleteStart;
    int deleteEnd;
    if (codePoints) {
      deleteStart = codePointDeleteStart(start, beforeLength);
      deleteEnd = codePointDeleteEnd(end, afterLength);
    } else {
      long proposedStart = (long)start - beforeLength;
      long proposedEnd = (long)end + afterLength;
      deleteStart = (int)Math.max(0L, proposedStart);
      deleteEnd = (int)Math.min((long)bufferLength, proposedEnd);
    }
    int spanStatus = validateRange(rawCode, 0, deleteStart, deleteEnd, 0,
        bufferLength, bufferLength, 0, false, 0);
    if (spanStatus != 0) {
      return false;
    }
    int status = applyNative(rawCode, 0, bufferLength, 0, false,
        -1, -1, 0);
    if (status != 0) {
      return false;
    }
    try {
      boolean accepted = codePoints
          ? delegate.deleteSurroundingTextInCodePoints(beforeLength,
              afterLength)
          : delegate.deleteSurroundingText(beforeLength, afterLength);
      if (!accepted) {
        lastReason = "real InputConnection rejected the bounded delete callback";
      }
      return accepted;
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection delete callback threw: "
          + error.getClass().getName();
      return false;
    }
  }

  @Override
  public boolean deleteSurroundingTextInCodePoints(int beforeLength,
      int afterLength) {
    return deleteAround(RAW_DELETE_SURROUNDING_TEXT, beforeLength,
        afterLength, true);
  }

  @Override
  public CharSequence getTextBeforeCursor(int length, int flags) {
    if (queryNative(RAW_GET_TEXT_BEFORE_CURSOR, length, 0) != 0) {
      return null;
    }
    try {
      return delegate.getTextBeforeCursor(length, flags);
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection before-cursor query threw: "
          + error.getClass().getName();
      return null;
    }
  }

  @Override
  public CharSequence getTextAfterCursor(int length, int flags) {
    if (queryNative(RAW_GET_TEXT_AFTER_CURSOR, length, 0) != 0) {
      return null;
    }
    try {
      return delegate.getTextAfterCursor(length, flags);
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection after-cursor query threw: "
          + error.getClass().getName();
      return null;
    }
  }

  @Override
  public CharSequence getSelectedText(int flags) {
    if (queryNative(RAW_GET_SELECTED_TEXT, MAX_QUERY_LENGTH, 0) != 0) {
      return null;
    }
    try {
      return delegate.getSelectedText(flags);
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection selected-text query threw: "
          + error.getClass().getName();
      return null;
    }
  }

  @Override
  public int getCursorCapsMode(int reqModes) {
    if (queryNative(RAW_GET_CURSOR_CAPS_MODE, 0, reqModes) != 0) {
      return 0;
    }
    try {
      return delegate.getCursorCapsMode(reqModes);
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection cursor-caps query threw: "
          + error.getClass().getName();
      return 0;
    }
  }

  /**
   * System cursor-anchor request callbacks remain outside this bounded bridge.
   */
  public boolean requestCursorUpdates(int cursorUpdateMode) {
    cursorAnchorRequestsStubbed++;
    lastReason = "requestCursorUpdates remains outside the bounded Sun bridge";
    return false;
  }

  public void updateCursorAnchorInfo(android.view.inputmethod.CursorAnchorInfo info) {
    lastReason = "system cursor-anchor callbacks remain outside the bounded Sun bridge";
  }

  @Override
  public void closeConnection() {
    closed = true;
    try {
      delegate.closeConnection();
    } catch (RuntimeException error) {
      callbackErrors++;
      lastReason = "real InputConnection close callback threw: "
          + error.getClass().getName();
    }
  }

  public int exerciseInvalidSelectionForProof() {
    int beforeRevision = bridgeHandle == 0L ? -1 : nativeRevision(bridgeHandle);
    int status = applyNative(RAW_SET_SELECTION, 0,
        editable == null ? 0 : editable.length(), 0, false, -1, -1, 0);
    int afterRevision = bridgeHandle == 0L ? -1 : nativeRevision(bridgeHandle);
    if (status != INVALID_RANGE || beforeRevision != afterRevision ||
        lastLabel == null || !lastLabel.equals("selected-range")) {
      cleanupErrors++;
    }
    return status;
  }

  public int exerciseStaleRevisionForProof(int staleRevision) {
    if (!bridgeAttached || bridgeHandle == 0L) {
      return -1;
    }
    lastLabel = mapLabel(RAW_SET_COMPOSING_TEXT, 0, 0, 0, false, 0);
    lastStatus = nativeApply(bridgeHandle, staleRevision,
        RAW_SET_COMPOSING_TEXT, 0, 0, 0, 0, -1, -1, 0);
    if (lastStatus != STALE_REVISION || lastLabel == null ||
        !lastLabel.equals("update")) {
      cleanupErrors++;
    } else {
      lastReason = validNativeReason(nativeReason(bridgeHandle));
    }
    return lastStatus;
  }

  public boolean updateSelectionForProof(int start, int end) {
    return setSelection(start, end);
  }

  public boolean isAdapterCreated() {
    return adapterCreated;
  }

  public boolean isAdapterDisposed() {
    return adapterDisposed;
  }

  public boolean isBridgeAttached() {
    return bridgeAttached;
  }

  public boolean isBridgeDetached() {
    return bridgeDetached;
  }

  public boolean isCompositionActive() {
    if (bridgeHandle == 0L) {
      return false;
    }
    return nativeActive(bridgeHandle) == 1;
  }

  public int probeCode() {
    return probeCode;
  }

  public String probeReason() {
    return probeReason == null ? "" : probeReason;
  }

  public long bridgeHandle() {
    return bridgeHandle;
  }

  public int attachStatus() {
    return attachStatus;
  }

  public int currentRevision() {
    return bridgeHandle == 0L ? -1 : nativeRevision(bridgeHandle);
  }

  public int lastStatus() {
    return lastStatus;
  }

  public String lastLabel() {
    return lastLabel == null ? "" : lastLabel;
  }

  public String lastReason() {
    return lastReason == null ? "" : lastReason;
  }

  public int callbackErrors() {
    return callbackErrors;
  }

  public int cleanupErrors() {
    return cleanupErrors;
  }

  public int cursorAnchorRequestsStubbed() {
    return cursorAnchorRequestsStubbed;
  }

  public EditorInfo editorInfo() {
    return editorInfo;
  }

  public EditText editText() {
    return editText;
  }

  public Editable editable() {
    return editable;
  }

  public boolean dispose() {
    if (adapterDisposed) {
      return cleanupErrors == 0;
    }
    if (bridgeHandle != 0L) {
      if (bridgeAttached) {
        detachStatus = nativeDetach(bridgeHandle);
        if (detachStatus != 0) {
          cleanupErrors++;
        } else {
          bridgeDetached = true;
          bridgeAttached = false;
        }
      }
      nativeDispose(bridgeHandle);
      bridgeHandle = 0L;
      adapterDisposed = true;
    }
    int retained = nativeRetainedHandles();
    if (retained != 0) {
      cleanupErrors++;
    }
    return cleanupErrors == 0 && retained == 0;
  }

  public int retainedHandles() {
    return nativeRetainedHandles();
  }
}
