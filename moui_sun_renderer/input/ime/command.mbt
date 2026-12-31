///|
/// Request payload for replacing the active preedit text.
#derive(Eq, Debug)
pub(all) struct ImeUpdateCommand {
  revision : Int32
  preedit : String
  segments : Array[ImeSegment]
  caret_in_preedit : Int32?
}

///|
pub fn ImeUpdateCommand::new(
  revision~ : Int32,
  preedit~ : String,
  segments~ : Array[ImeSegment] = [],
  caret_in_preedit~ : Int32? = None,
) -> ImeUpdateCommand {
  { revision, preedit, segments, caret_in_preedit, }
}

///|
#derive(Eq, Debug)
pub(all) struct ImeCommitTextCommand {
  revision : Int32
  text : String
}

///|
pub fn ImeCommitTextCommand::new(
  revision~ : Int32,
  text~ : String,
) -> ImeCommitTextCommand {
  { revision, text, }
}

///|
#derive(Eq, Debug)
pub(all) struct ImeCaretRequest {
  revision : Int32
  offset : Int32
}

///|
pub fn ImeCaretRequest::new(
  revision~ : Int32,
  offset~ : Int32,
) -> ImeCaretRequest {
  { revision, offset, }
}

///|
#derive(Eq, Debug)
pub(all) struct ImeSelectionRequest {
  revision : Int32
  start : Int32
  end : Int32
}

///|
pub fn ImeSelectionRequest::new(
  revision~ : Int32,
  start~ : Int32,
  end~ : Int32,
) -> ImeSelectionRequest {
  { revision, start, end, }
}

///|
#derive(Eq, Debug)
pub(all) struct ImeAnchorRequest {
  revision : Int32
  geometry : ImeGeometry
}

///|
pub fn ImeAnchorRequest::new(
  revision~ : Int32,
  geometry~ : ImeGeometry,
) -> ImeAnchorRequest {
  { revision, geometry, }
}

///|
/// Typed IME commands. Every accepted command advances the session revision by
/// one; a rejected command returns a typed error and changes nothing.
#derive(Eq, Debug)
pub(all) enum ImeCommand {
  Start(Int32)
  Update(ImeUpdateCommand)
  Commit(Int32)
  CommitText(ImeCommitTextCommand)
  Cancel(Int32)
  CaretRequest(ImeCaretRequest)
  SelectionRequest(ImeSelectionRequest)
  AnchorRequest(ImeAnchorRequest)
}
