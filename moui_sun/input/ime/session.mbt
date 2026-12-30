///|
/// Document snapshot captured when composition starts. Cancel restores exactly
/// this committed text, caret, and selection.
#derive(Eq, Debug)
pub(all) struct ImeCompositionOrigin {
  committed_text : String
  caret_offset : Int32
  selection : @geometry.TextRange
}

///|
/// Bounded mutable IME session state machine. It is deterministic, has no
/// platform dependencies, and stores snapshots in UTF-16 code-unit offsets.
pub struct ImeSession {
  limits : ImeLimits
  mut state : ImeSessionState
  mut origin : ImeCompositionOrigin?
}

///|
fn ime_limits_invalid_reason(limits : ImeLimits) -> String {
  if limits.max_preedit_length <= 0 {
    return "max_preedit_length must be positive"
  }
  if limits.max_segment_count <= 0 {
    return "max_segment_count must be positive"
  }
  if limits.max_buffer_length <= 0 {
    return "max_buffer_length must be positive"
  }
  ""
}

///|
fn ime_empty_state(
  committed_text : String,
  caret_offset : Int32,
  selection : @geometry.TextRange,
) -> ImeSessionState {
  let visual = ime_visual_mapping(committed_text, caret_offset, selection)
  {
    revision: 0,
    committed_text,
    display_text: committed_text,
    caret_offset,
    selection,
    active: false,
    composition_target: selection,
    composition_range: @geometry.TextRange::new(
      start=caret_offset,
      end=caret_offset,
    ),
    preedit: "",
    segments: [],
    caret_in_preedit: None,
    anchor: Absent,
    visual,
  }
}

///|
/// Create an empty document session with explicit limits. Invalid limits are
/// stored as typed errors for every subsequent command instead of panicking.
pub fn ImeSession::with_limits(limits : ImeLimits) -> ImeSession {
  {
    limits,
    state: ime_empty_state("", 0, @geometry.TextRange::new(start=0, end=0)),
    origin: None,
  }
}

///|
pub fn ImeSession::new() -> ImeSession {
  ImeSession::with_limits(ImeLimits::default())
}

///|
/// Create a session over a committed document. The initial caret and selection
/// must be in bounds; both are snapped to grapheme-cluster boundaries.
pub fn ImeSession::with_document(
  text~ : String,
  caret_offset~ : Int32,
  selection~ : @geometry.TextRange,
  limits~ : ImeLimits = ImeLimits::default(),
) -> Result[ImeSession, ImeError] {
  let limit_reason = ime_limits_invalid_reason(limits)
  if limit_reason != "" {
    return Err(InvalidLimits(limit_reason))
  }
  let length = text.length()
  if length > limits.max_buffer_length {
    return Err(BufferTooLarge(length, limits.max_buffer_length))
  }
  let normalized_selection = selection.normalized()
  if !ime_range_in_bounds(
      normalized_selection.start,
      normalized_selection.end,
      length,
    ) {
    return Err(
      InvalidRange(normalized_selection.start, normalized_selection.end, length),
    )
  }
  if !ime_range_in_bounds(caret_offset, caret_offset, length) {
    return Err(InvalidRange(caret_offset, caret_offset, length))
  }
  let snapped_selection = ime_snap_range(
    text,
    normalized_selection.start,
    normalized_selection.end,
  )
  let snapped_caret = ime_snapped_caret(text, caret_offset)
  Ok({
    limits,
    state: ime_empty_state(text, snapped_caret, snapped_selection),
    origin: None,
  })
}

///|
pub fn ImeSession::limits(self : ImeSession) -> ImeLimits {
  self.limits
}

///|
pub fn ImeSession::state(self : ImeSession) -> ImeSessionState {
  self.state
}

///|
pub fn ImeSession::origin(self : ImeSession) -> ImeCompositionOrigin? {
  self.origin
}

///|
pub fn ImeSession::revision(self : ImeSession) -> Int32 {
  self.state.revision
}

///|
pub fn ImeSession::summary(self : ImeSession) -> ImeStateSummary {
  self.state.summary()
}

///|
pub fn ImeSession::report_json(self : ImeSession) -> String {
  self.state.to_report_json()
}

///|
fn ImeSession::check_ready(
  self : ImeSession,
  revision : Int32,
) -> Result[Unit, ImeError] {
  let limit_reason = ime_limits_invalid_reason(self.limits)
  if limit_reason != "" {
    return Err(InvalidLimits(limit_reason))
  }
  if revision != self.state.revision {
    return Err(StaleRevision(self.state.revision, revision))
  }
  Ok(())
}

///|
fn ImeSession::active_state(
  self : ImeSession,
  display_text : String,
  caret_offset : Int32,
  selection : @geometry.TextRange,
  composition_range : @geometry.TextRange,
  preedit : String,
  segments : Array[ImeSegment],
  caret_in_preedit : Int32?,
) -> ImeSessionState {
  let visual = ime_visual_mapping(display_text, caret_offset, selection)
  {
    revision: self.state.revision + 1,
    committed_text: self.state.committed_text,
    display_text,
    caret_offset,
    selection,
    active: true,
    composition_target: self.state.composition_target,
    composition_range,
    preedit,
    segments,
    caret_in_preedit,
    anchor: Absent,
    visual,
  }
}

///|
fn ImeSession::inactive_state(
  self : ImeSession,
  committed_text : String,
  caret_offset : Int32,
  selection : @geometry.TextRange,
  composition_target : @geometry.TextRange,
) -> ImeSessionState {
  let visual = ime_visual_mapping(committed_text, caret_offset, selection)
  {
    revision: self.state.revision + 1,
    committed_text,
    display_text: committed_text,
    caret_offset,
    selection,
    active: false,
    composition_target,
    composition_range: @geometry.TextRange::new(
      start=caret_offset,
      end=caret_offset,
    ),
    preedit: "",
    segments: [],
    caret_in_preedit: None,
    anchor: Absent,
    visual,
  }
}

///|
/// Apply a typed IME command. Rejected commands leave the session unchanged
/// and do not advance its revision.
pub fn ImeSession::apply(
  self : ImeSession,
  command : ImeCommand,
) -> Result[ImeSessionState, ImeError] {
  match command {
    Start(revision) => self.start_composition(revision)
    Update(update) =>
      self.update_preedit(
        update.revision,
        update.preedit,
        update.segments,
        update.caret_in_preedit,
      )
    Commit(revision) => self.commit_composition(revision)
    CommitText(commit) => self.commit_text(commit.revision, commit.text)
    Cancel(revision) => self.cancel_composition(revision)
    CaretRequest(request) =>
      self.request_caret(request.revision, request.offset)
    SelectionRequest(request) =>
      self.request_selection(request.revision, request.start, request.end)
    AnchorRequest(request) =>
      self.request_anchor(request.revision, request.geometry)
  }
}

///|
/// Capture the current selection as the composition target. The target is
/// replaced by an empty preedit until updates arrive; cancel restores the
/// captured original committed text, caret, and selection.
pub fn ImeSession::start_composition(
  self : ImeSession,
  revision : Int32,
) -> Result[ImeSessionState, ImeError] {
  match self.check_ready(revision) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.state.active {
    return Err(AlreadyActive)
  }
  let committed = self.state.committed_text
  let length = committed.length()
  if length > self.limits.max_buffer_length {
    return Err(BufferTooLarge(length, self.limits.max_buffer_length))
  }
  let target = ime_snap_range(
    committed,
    self.state.selection.start,
    self.state.selection.end,
  )
  let display_text = ime_display_text(committed, target, "")
  let caret = ime_snap_range(display_text, target.start, target.start)
  let selection = @geometry.TextRange::new(start=caret.start, end=caret.start)
  let composition_range = @geometry.TextRange::new(
    start=target.start,
    end=target.start,
  )
  let origin : ImeCompositionOrigin = {
    committed_text: committed,
    caret_offset: self.state.caret_offset,
    selection: self.state.selection,
  }
  let next_state : ImeSessionState = {
    revision: self.state.revision + 1,
    committed_text: committed,
    display_text,
    caret_offset: caret.start,
    selection,
    active: true,
    composition_target: target,
    composition_range,
    preedit: "",
    segments: [],
    caret_in_preedit: Some(0),
    anchor: Absent,
    visual: ime_visual_mapping(display_text, caret.start, selection),
  }
  self.origin = Some(origin)
  self.state = next_state
  Ok(next_state)
}

///|
/// Replace the active preedit without committing it. Repeated updates replace
/// the marked text in place and keep the original composition target captured.
pub fn ImeSession::update_preedit(
  self : ImeSession,
  revision : Int32,
  preedit : String,
  segments : Array[ImeSegment],
  caret_in_preedit : Int32?,
) -> Result[ImeSessionState, ImeError] {
  match self.check_ready(revision) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if !self.state.active {
    return Err(InactiveComposition)
  }
  let preedit_length = preedit.length()
  if preedit_length > self.limits.max_preedit_length {
    return Err(PreeditTooLong(preedit_length, self.limits.max_preedit_length))
  }
  if segments.length() > self.limits.max_segment_count {
    return Err(
      TooManySegments(segments.length(), self.limits.max_segment_count),
    )
  }
  for segment in segments {
    if segment.start < 0 ||
      segment.end < segment.start ||
      segment.end > preedit_length {
      return Err(
        InvalidSegmentRange(segment.start, segment.end, preedit_length),
      )
    }
  }
  let target = self.state.composition_target
  let display_text = ime_display_text(
    self.state.committed_text,
    target,
    preedit,
  )
  let display_length = display_text.length()
  if display_length > self.limits.max_buffer_length {
    return Err(BufferTooLarge(display_length, self.limits.max_buffer_length))
  }
  let composition_range = @geometry.TextRange::new(
    start=target.start,
    end=target.start + preedit_length,
  )
  let (caret_offset, observed_caret_in_preedit) = match caret_in_preedit {
    Some(requested_local) =>
      if requested_local < 0 || requested_local > preedit_length {
        return Err(
          InvalidRange(requested_local, requested_local, preedit_length),
        )
      } else {
        let snapped_local = ime_snapped_caret(preedit, requested_local)
        let display_offset = ime_snapped_caret(
          display_text,
          target.start + snapped_local,
        )
        let observed = if display_offset >= composition_range.start &&
          display_offset <= composition_range.end {
          Some(display_offset - composition_range.start)
        } else {
          None
        }
        (display_offset, observed)
      }
    None => {
      let display_offset = ime_snapped_caret(
        display_text,
        target.start + preedit_length,
      )
      (display_offset, None)
    }
  }
  let selection = @geometry.TextRange::new(start=caret_offset, end=caret_offset)
  let visual = ime_visual_mapping(display_text, caret_offset, selection)
  let next_state : ImeSessionState = {
    revision: self.state.revision + 1,
    committed_text: self.state.committed_text,
    display_text,
    caret_offset,
    selection,
    active: true,
    composition_target: target,
    composition_range,
    preedit,
    segments: segments.copy(),
    caret_in_preedit: observed_caret_in_preedit,
    anchor: Absent,
    visual,
  }
  self.state = next_state
  Ok(next_state)
}

///|
/// Commit the marked range: replace the captured target with the preedit text,
/// collapse the selection, and place the caret after the committed text.
pub fn ImeSession::commit_composition(
  self : ImeSession,
  revision : Int32,
) -> Result[ImeSessionState, ImeError] {
  match self.check_ready(revision) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if !self.state.active {
    return Err(InactiveComposition)
  }
  self.commit_text_state(revision, self.state.preedit)
}

///|
/// Commit with an explicit platform-converted text. This is the path used by
/// OS input methods whose final commit string differs from the current preedit.
pub fn ImeSession::commit_text(
  self : ImeSession,
  revision : Int32,
  text : String,
) -> Result[ImeSessionState, ImeError] {
  match self.check_ready(revision) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if !self.state.active {
    return Err(InactiveComposition)
  }
  self.commit_text_state(revision, text)
}

///|
fn ImeSession::commit_text_state(
  self : ImeSession,
  revision : Int32,
  text : String,
) -> Result[ImeSessionState, ImeError] {
  let target = self.state.composition_target
  let committed = ime_display_text(self.state.committed_text, target, text)
  let length = committed.length()
  if length > self.limits.max_buffer_length {
    return Err(BufferTooLarge(length, self.limits.max_buffer_length))
  }
  let caret = ime_snapped_caret(committed, target.start + text.length())
  let selection = @geometry.TextRange::new(start=caret, end=caret)
  let collapsed = selection
  let next_state = self.inactive_state(committed, caret, selection, collapsed)
  let _ = revision
  self.origin = None
  self.state = next_state
  Ok(next_state)
}

///|
/// Cancel active composition and restore the captured original committed text,
/// caret, and selection unchanged.
pub fn ImeSession::cancel_composition(
  self : ImeSession,
  revision : Int32,
) -> Result[ImeSessionState, ImeError] {
  match self.check_ready(revision) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if !self.state.active {
    return Err(InactiveComposition)
  }
  match self.origin {
    Some(origin) => {
      let next_state = self.inactive_state(
        origin.committed_text,
        origin.caret_offset,
        origin.selection,
        origin.selection,
      )
      self.origin = None
      self.state = next_state
      Ok(next_state)
    }
    None => Err(InactiveComposition)
  }
}

///|
/// Snap a caret request to a grapheme-cluster boundary in the current display
/// buffer. During composition, caret_in_preedit is derived from the caret's
/// position inside or outside the marked range.
pub fn ImeSession::request_caret(
  self : ImeSession,
  revision : Int32,
  offset : Int32,
) -> Result[ImeSessionState, ImeError] {
  match self.check_ready(revision) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let length = self.state.display_text.length()
  if offset < 0 || offset > length {
    return Err(InvalidRange(offset, offset, length))
  }
  let snapped = ime_snapped_caret(self.state.display_text, offset)
  let selection = @geometry.TextRange::new(start=snapped, end=snapped)
  if self.state.active {
    let range = self.state.composition_range
    let careted = if snapped >= range.start && snapped <= range.end {
      Some(snapped - range.start)
    } else {
      None
    }
    let next_state = self.active_state(
      self.state.display_text,
      snapped,
      selection,
      range,
      self.state.preedit,
      self.state.segments,
      careted,
    )
    self.state = next_state
    Ok(next_state)
  } else {
    let next_state = self.inactive_state(
      self.state.committed_text,
      snapped,
      selection,
      selection,
    )
    self.state = next_state
    Ok(next_state)
  }
}

///|
/// Snap a selection request's endpoints to grapheme-cluster boundaries in the
/// current display buffer and normalize their order.
pub fn ImeSession::request_selection(
  self : ImeSession,
  revision : Int32,
  start : Int32,
  end : Int32,
) -> Result[ImeSessionState, ImeError] {
  match self.check_ready(revision) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let length = self.state.display_text.length()
  if !ime_range_in_bounds(start, end, length) {
    return Err(InvalidRange(start, end, length))
  }
  let snapped = ime_snap_range(self.state.display_text, start, end)
  let caret = snapped.start
  if self.state.active {
    let range = self.state.composition_range
    let careted = if caret >= range.start && caret <= range.end {
      Some(caret - range.start)
    } else {
      None
    }
    let next_state = self.active_state(
      self.state.display_text,
      caret,
      snapped,
      range,
      self.state.preedit,
      self.state.segments,
      careted,
    )
    self.state = next_state
    Ok(next_state)
  } else {
    let next_state = self.inactive_state(
      self.state.committed_text,
      caret,
      snapped,
      snapped,
    )
    self.state = next_state
    Ok(next_state)
  }
}

///|
fn ime_rect_is_valid(rect : @geometry.Rect) -> Bool {
  rect.origin.x.is_finite() &&
  rect.origin.y.is_finite() &&
  rect.size.width.is_finite() &&
  rect.size.height.is_finite() &&
  rect.size.width > 0.0 &&
  rect.size.height > 0.0
}

///|
fn ime_union_rects(rects : Array[@geometry.Rect]) -> @geometry.Rect {
  let mut min_x = rects[0].origin.x
  let mut min_y = rects[0].origin.y
  let mut max_x = rects[0].origin.x + rects[0].size.width
  let mut max_y = rects[0].origin.y + rects[0].size.height
  let mut index = 1
  while index < rects.length() {
    let rect = rects[index]
    let right = rect.origin.x + rect.size.width
    let bottom = rect.origin.y + rect.size.height
    if rect.origin.x < min_x {
      min_x = rect.origin.x
    }
    if rect.origin.y < min_y {
      min_y = rect.origin.y
    }
    if right > max_x {
      max_x = right
    }
    if bottom > max_y {
      max_y = bottom
    }
    index = index + 1
  }
  @geometry.Rect::new(
    x=min_x,
    y=min_y,
    width=max_x - min_x,
    height=max_y - min_y,
  )
}

///|
/// Derive a candidate-window anchor from supplied renderer geometry. No
/// geometry yields typed `Absent`; mismatched text or malformed rectangles
/// yield typed `Invalid`; both are accepted as typed results without inventing
/// coordinates.
pub fn ImeSession::request_anchor(
  self : ImeSession,
  revision : Int32,
  geometry : ImeGeometry,
) -> Result[ImeSessionState, ImeError] {
  match self.check_ready(revision) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let visual = ime_visual_mapping(
    self.state.display_text,
    self.state.caret_offset,
    self.state.selection,
  )
  let anchor : ImeAnchor = if !geometry.available {
    Absent
  } else if geometry.text != self.state.display_text {
    Invalid("geometry text does not match current display text")
  } else {
    let use_selection = !self.state.selection.is_collapsed() &&
      geometry.selection_rects.length() > 0
    let candidates : Array[@geometry.Rect] = if use_selection {
      geometry.selection_rects.copy()
    } else {
      match geometry.caret_rect {
        Some(caret) => [caret]
        None => geometry.selection_rects.copy()
      }
    }
    if candidates.length() == 0 {
      Invalid("geometry provides neither caret nor selection rectangle")
    } else {
      let mut malformed = false
      for rect in candidates {
        if !ime_rect_is_valid(rect) {
          malformed = true
        }
      }
      if malformed {
        Invalid("geometry contains a non-finite or non-positive rectangle")
      } else {
        let rect = if candidates.length() == 1 {
          candidates[0]
        } else {
          ime_union_rects(candidates)
        }
        Present({
          rect,
          from_selection: use_selection || geometry.caret_rect is None,
          visual_caret_index: visual.caret_visual_index,
          visual_selection_start: visual.selection_visual_start,
          visual_selection_end: visual.selection_visual_end,
        })
      }
    }
  }
  let next_state : ImeSessionState = {
    ..self.state,
    revision: self.state.revision + 1,
    anchor,
    visual,
  }
  self.state = next_state
  Ok(next_state)
}
