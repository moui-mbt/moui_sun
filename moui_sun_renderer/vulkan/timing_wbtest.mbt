///|
fn timing_wb_le_bytes(value : UInt64) -> Bytes {
  Bytes::makei(8, index => (value >> (index * 8)).to_byte())
}

///|
test "timing record tick decoding is little-endian" {
  let bytes = timing_wb_le_bytes(0x0102030405060708UL)
  assert_eq(vulkan_timing_read_u64_le(bytes, 0), 0x0102030405060708UL)
  let tail = timing_wb_le_bytes(42UL)
  let mixed = Bytes::makei(12, index => {
    if index >= 4 {
      tail[index - 4]
    } else {
      (0).to_byte()
    }
  })
  assert_eq(vulkan_timing_read_u64_le(mixed, 4), 42UL)
  assert_eq(vulkan_timing_read_u32_le(mixed, 4), 42)
}

///|
test "timing identity parses the native report and gates llvmpipe CPU" {
  let identity = SunGpuTimingIdentity::parse(
    "llvmpipe (LLVM 20.1.2, 256 bits)\n104865800\n1.4.318\ncpu\n1.000000\n64\n",
  ).unwrap()
  assert_eq(identity.device_type, "cpu")
  assert_eq(identity.timestamp_valid_bits, 64)
  assert_eq(identity.timestamp_period, 1.0)
  assert_eq(identity.is_llvmpipe_cpu(), true)

  let other = SunGpuTimingIdentity::parse(
    "NVIDIA GeForce RTX 4090\n123\n1.3.0\ncpu\n1.0\n64\n",
  ).unwrap()
  assert_eq(other.is_llvmpipe_cpu(), false)

  let zero_period = SunGpuTimingIdentity::parse(
    "llvmpipe (LLVM 20.1.2, 256 bits)\n1\n1.3.0\ncpu\n0.000000\n64\n",
  )
  match zero_period {
    Err(SunGpuTimingNoTimestampSupport) => ()
    _ => fail("zero timestampPeriod must fail closed")
  }
  let zero_bits = SunGpuTimingIdentity::parse(
    "llvmpipe (LLVM 20.1.2, 256 bits)\n1\n1.3.0\ncpu\n1.0\n0\n",
  )
  match zero_bits {
    Err(SunGpuTimingNoTimestampSupport) => ()
    _ => fail("zero timestampValidBits must fail closed")
  }
  let short = SunGpuTimingIdentity::parse("llvmpipe\n1\n")
  match short {
    Err(SunGpuTimingIdentityMismatch) => ()
    _ => fail("short identity report must fail closed")
  }
}

///|
test "timing identity rejects a non-numeric timestamp period" {
  let bad = SunGpuTimingIdentity::parse(
    "llvmpipe\n1\n1.3.0\ncpu\nnot-a-number\n64\n",
  )
  match bad {
    Err(SunGpuTimingIdentityMismatch) => ()
    _ => fail("non-numeric timestampPeriod must fail closed")
  }
}
