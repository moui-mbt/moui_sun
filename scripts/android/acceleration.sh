probe_kvm_device() {
  KVM_EXISTS=0
  KVM_READABLE=0
  KVM_WRITABLE=0
  if [[ -e /dev/kvm ]]; then
    KVM_EXISTS=1
    if [[ -r /dev/kvm ]]; then
      KVM_READABLE=1
    fi
    if [[ -w /dev/kvm ]]; then
      KVM_WRITABLE=1
    fi
  fi
}

select_acceleration() {
  local kvm_exists="$1"
  local kvm_readable="$2"
  local kvm_writable="$3"
  local user="$4"
  local timeout_override="${5:-}"
  local default_timeout
  local cap

  if [[ "$kvm_exists" == "1" && "$kvm_readable" == "1" && "$kvm_writable" == "1" ]]; then
    ACCELERATION_MODE="kvm"
    ACCELERATION_PLANNED_FLAG="-accel auto"
    ACCELERATION_ENV="none"
    ACCELERATION_REASON="/dev/kvm is readable/writable by ${user}; using KVM acceleration (-accel auto)"
    default_timeout=180
    cap=180
  else
    ACCELERATION_MODE="tcg-software"
    ACCELERATION_PLANNED_FLAG="-accel off"
    ACCELERATION_ENV="ANDROID_I_WANT_MY_TCG=yes"
    if [[ "$kvm_exists" == "0" ]]; then
      ACCELERATION_REASON="/dev/kvm is absent; using software-emulation TCG CPU (-accel off with ANDROID_I_WANT_MY_TCG=yes)"
    elif [[ "$kvm_readable" == "0" || "$kvm_writable" == "0" ]]; then
      ACCELERATION_REASON="/dev/kvm exists but is not readable/writable by ${user}; using software-emulation TCG CPU (-accel off with ANDROID_I_WANT_MY_TCG=yes)"
    else
      ACCELERATION_REASON="/dev/kvm is not usable by ${user}; using software-emulation TCG CPU (-accel off with ANDROID_I_WANT_MY_TCG=yes)"
    fi
    default_timeout=900
    cap=900
  fi

  BOOT_TIMEOUT_CAP="$cap"
  if [[ -z "$timeout_override" ]]; then
    BOOT_TIMEOUT="$default_timeout"
  elif [[ "$timeout_override" =~ ^[1-9][0-9]*$ ]]; then
    BOOT_TIMEOUT="$timeout_override"
    if (( BOOT_TIMEOUT > BOOT_TIMEOUT_CAP )); then
      BOOT_TIMEOUT="$BOOT_TIMEOUT_CAP"
      ACCELERATION_REASON="${ACCELERATION_REASON}; ANDROID_BOOT_TIMEOUT=${timeout_override}s capped to ${BOOT_TIMEOUT_CAP}s"
    fi
  else
    BOOT_TIMEOUT="$default_timeout"
    ACCELERATION_REASON="${ACCELERATION_REASON}; invalid ANDROID_BOOT_TIMEOUT=${timeout_override} ignored; using default ${default_timeout}s"
  fi
}

select_proof_timeout() {
  local timeout_override="${1:-}"
  PROOF_TIMEOUT_CAP=90
  if [[ -z "$timeout_override" ]]; then
    PROOF_TIMEOUT=90
  elif [[ "$timeout_override" =~ ^[1-9][0-9]*$ ]]; then
    PROOF_TIMEOUT="$timeout_override"
    if (( PROOF_TIMEOUT > PROOF_TIMEOUT_CAP )); then
      PROOF_TIMEOUT="$PROOF_TIMEOUT_CAP"
    fi
  else
    PROOF_TIMEOUT=90
  fi
}

select_script_timeout() {
  local boot_timeout="$1"
  local proof_timeout="$2"
  local timeout_override="${3:-}"
  local default_timeout

  SCRIPT_TIMEOUT_CAP=1740
  default_timeout=$(( boot_timeout + proof_timeout + 300 ))
  if (( default_timeout > SCRIPT_TIMEOUT_CAP )); then
    default_timeout="$SCRIPT_TIMEOUT_CAP"
  fi

  if [[ -z "$timeout_override" ]]; then
    SCRIPT_TIMEOUT="$default_timeout"
  elif [[ "$timeout_override" =~ ^[1-9][0-9]*$ ]]; then
    SCRIPT_TIMEOUT="$timeout_override"
    if (( SCRIPT_TIMEOUT > SCRIPT_TIMEOUT_CAP )); then
      SCRIPT_TIMEOUT="$SCRIPT_TIMEOUT_CAP"
    fi
  else
    SCRIPT_TIMEOUT="$default_timeout"
  fi
}

select_package_readiness_timeout() {
  local timeout_override="${1:-}"

  PACKAGE_READINESS_TIMEOUT_CAP=60
  if [[ -z "$timeout_override" ]]; then
    PACKAGE_READINESS_TIMEOUT=60
  elif [[ "$timeout_override" =~ ^[1-9][0-9]*$ ]]; then
    PACKAGE_READINESS_TIMEOUT="$timeout_override"
    if (( PACKAGE_READINESS_TIMEOUT > PACKAGE_READINESS_TIMEOUT_CAP )); then
      PACKAGE_READINESS_TIMEOUT="$PACKAGE_READINESS_TIMEOUT_CAP"
    fi
  else
    PACKAGE_READINESS_TIMEOUT=60
  fi
}

select_stability_timeout() {
  local timeout_override="${1:-}"

  STABILITY_TIMEOUT_CAP=15
  if [[ -z "$timeout_override" ]]; then
    STABILITY_TIMEOUT=15
  elif [[ "$timeout_override" =~ ^[1-9][0-9]*$ ]]; then
    STABILITY_TIMEOUT="$timeout_override"
    if (( STABILITY_TIMEOUT > STABILITY_TIMEOUT_CAP )); then
      STABILITY_TIMEOUT="$STABILITY_TIMEOUT_CAP"
    fi
  else
    STABILITY_TIMEOUT=15
  fi
}
