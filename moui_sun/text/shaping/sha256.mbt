///|
/// Pure MoonBit SHA-256 used by deterministic run digests and font-file
/// evidence reports. No platform crypto library is required.
let sha256_initial : FixedArray[UInt32] = [
  0x6A09E667U, 0xBB67AE85U, 0x3C6EF372U, 0xA54FF53AU, 0x510E527FU, 0x9B05688CU, 0x1F83D9ABU,
  0x5BE0CD19U,
]

///|
let sha256_round_constants : FixedArray[UInt32] = [
  0x428A2F98U, 0x71374491U, 0xB5C0FBCFU, 0xE9B5DBA5U, 0x3956C25BU, 0x59F111F1U, 0x923F82A4U,
  0xAB1C5ED5U, 0xD807AA98U, 0x12835B01U, 0x243185BEU, 0x550C7DC3U, 0x72BE5D74U, 0x80DEB1FEU,
  0x9BDC06A7U, 0xC19BF174U, 0xE49B69C1U, 0xEFBE4786U, 0x0FC19DC6U, 0x240CA1CCU, 0x2DE92C6FU,
  0x4A7484AAU, 0x5CB0A9DCU, 0x76F988DAU, 0x983E5152U, 0xA831C66DU, 0xB00327C8U, 0xBF597FC7U,
  0xC6E00BF3U, 0xD5A79147U, 0x06CA6351U, 0x14292967U, 0x27B70A85U, 0x2E1B2138U, 0x4D2C6DFCU,
  0x53380D13U, 0x650A7354U, 0x766A0ABBU, 0x81C2C92EU, 0x92722C85U, 0xA2BFE8A1U, 0xA81A664BU,
  0xC24B8B70U, 0xC76C51A3U, 0xD192E819U, 0xD6990624U, 0xF40E3585U, 0x106AA070U, 0x19A4C116U,
  0x1E376C08U, 0x2748774CU, 0x34B0BCB5U, 0x391C0CB3U, 0x4ED8AA4AU, 0x5B9CCA4FU, 0x682E6FF3U,
  0x748F82EEU, 0x78A5636FU, 0x84C87814U, 0x8CC70208U, 0x90BEFFFAU, 0xA4506CEBU, 0xBEF9A3F7U,
  0xC67178F2U,
]

///|
fn sha256_rotr(value : UInt32, shift : Int32) -> UInt32 {
  (value >> shift) | (value << (32 - shift))
}

///|
fn sha256_read_u32_be(bytes : Array[Byte], offset : Int32) -> UInt32 {
  let b0 = bytes[offset].to_uint()
  let b1 = bytes[offset + 1].to_uint()
  let b2 = bytes[offset + 2].to_uint()
  let b3 = bytes[offset + 3].to_uint()
  (b0 << 24) | (b1 << 16) | (b2 << 8) | b3
}

///|
fn sha256_hex_nibble(value : Int32) -> Char {
  match value {
    0 => '0'
    1 => '1'
    2 => '2'
    3 => '3'
    4 => '4'
    5 => '5'
    6 => '6'
    7 => '7'
    8 => '8'
    9 => '9'
    10 => 'a'
    11 => 'b'
    12 => 'c'
    13 => 'd'
    14 => 'e'
    _ => 'f'
  }
}

///|
/// Compute the lowercase SHA-256 hex digest of raw bytes.
pub fn sha256_bytes(data : Bytes) -> String {
  let padded : Array[Byte] = []
  for index in 0..<data.length() {
    padded.push(data[index])
  }
  padded.push((0x80).to_byte())
  let zero_target = (data.length() + 1 + 8 + 63) / 64 * 64
  while padded.length() < zero_target - 8 {
    padded.push((0).to_byte())
  }
  let bit_length = data.length().to_uint64() * 8UL
  for index in 0..<8 {
    let shift = (7 - index) * 8
    padded.push(((bit_length >> shift) & 0xFFUL).to_byte())
  }
  guard padded.length() % 64 == 0 else {
    // The padding calculation is structural; this guard prevents an infinite
    // or malformed block read if arithmetic ever changes.
    return ""
  }
  let state : Array[UInt32] = [
    sha256_initial[0],
    sha256_initial[1],
    sha256_initial[2],
    sha256_initial[3],
    sha256_initial[4],
    sha256_initial[5],
    sha256_initial[6],
    sha256_initial[7],
  ]
  let words : Array[UInt32] = Array(capacity=64)
  for _ in 0..<64 {
    words.push(0U)
  }
  let mut block_offset = 0
  while block_offset < padded.length() {
    for index in 0..<16 {
      words[index] = sha256_read_u32_be(padded, block_offset + index * 4)
    }
    for index in 16..<64 {
      let w15 = words[index - 15]
      let w2 = words[index - 2]
      let sigma0 = sha256_rotr(w15, 7) ^ sha256_rotr(w15, 18) ^ (w15 >> 3)
      let sigma1 = sha256_rotr(w2, 17) ^ sha256_rotr(w2, 19) ^ (w2 >> 10)
      words[index] = words[index - 16] + sigma0 + words[index - 7] + sigma1
    }
    let mut a = state[0]
    let mut b = state[1]
    let mut c = state[2]
    let mut d = state[3]
    let mut e = state[4]
    let mut f = state[5]
    let mut g = state[6]
    let mut h = state[7]
    for index in 0..<64 {
      let s1 = sha256_rotr(e, 6) ^ sha256_rotr(e, 11) ^ sha256_rotr(e, 25)
      let ch = (e & f) ^ ((e ^ 0xFFFFFFFFU) & g)
      let temp1 = h + s1 + ch + sha256_round_constants[index] + words[index]
      let s0 = sha256_rotr(a, 2) ^ sha256_rotr(a, 13) ^ sha256_rotr(a, 22)
      let maj = (a & b) ^ (a & c) ^ (b & c)
      let temp2 = s0 + maj
      h = g
      g = f
      f = e
      e = d + temp1
      d = c
      c = b
      b = a
      a = temp1 + temp2
    }
    state[0] = state[0] + a
    state[1] = state[1] + b
    state[2] = state[2] + c
    state[3] = state[3] + d
    state[4] = state[4] + e
    state[5] = state[5] + f
    state[6] = state[6] + g
    state[7] = state[7] + h
    block_offset = block_offset + 64
  }
  let builder = StringBuilder(capacity=64)
  for value in state {
    for shift_index in 0..<8 {
      let nibble = ((value >> (28 - shift_index * 4)) & 0xF).reinterpret_as_int()
      builder.write_char(sha256_hex_nibble(nibble))
    }
  }
  builder.to_string()
}

///|
/// Compute the lowercase SHA-256 hex digest of UTF-8 encoded text.
pub fn sha256_text(text : String) -> String {
  sha256_bytes(@utf8.encode(text, bom=false))
}
