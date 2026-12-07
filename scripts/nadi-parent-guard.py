#!/usr/bin/env python3
"""Launch the independent AC/NADI CLI with a Linux parent-death signal.

The Python AC source remains an independent component. This Ocha-side adapter
only guarantees that a local NADI child is terminated when its owning Ocha
process exits unexpectedly, including SIGKILL or a host process teardown.
"""

from __future__ import annotations

import ctypes
import os
import runpy
import signal
import sys

PR_SET_PDEATHSIG = 1


def _proc_start_ticks(pid: int) -> int | None:
    try:
        raw = open(f"/proc/{pid}/stat", "r", encoding="utf-8").read()
        closing = raw.rfind(")")
        if closing < 0:
            return None
        fields = raw[closing + 1 :].strip().split()
        return int(fields[19])
    except (OSError, ValueError, IndexError):
        return None


def _arm_parent_death_signal() -> bool:
    expected_pid = int(os.environ.get("OCHA_NADI_PARENT_PID", "0"))
    expected_ticks_raw = os.environ.get("OCHA_NADI_PARENT_START_TICKS", "")
    expected_ticks = int(expected_ticks_raw) if expected_ticks_raw.isdigit() else None
    if expected_pid <= 1:
        raise RuntimeError("OCHA_NADI_PARENT_PID is missing or invalid")

    if not sys.platform.startswith("linux"):
        # Non-Linux deployments retain the previous child lifecycle behavior.
        # The operator status report must not claim a parent-death guarantee.
        return False

    libc = ctypes.CDLL(None, use_errno=True)
    result = libc.prctl(PR_SET_PDEATHSIG, int(signal.SIGTERM), 0, 0, 0)
    if result != 0:
        error_number = ctypes.get_errno()
        raise OSError(error_number, os.strerror(error_number), "prctl(PR_SET_PDEATHSIG)")

    # Close the race where the parent exits immediately before prctl is set.
    if os.getppid() != expected_pid:
        os.kill(os.getpid(), signal.SIGTERM)
    actual_ticks = _proc_start_ticks(expected_pid)
    if expected_ticks is not None and actual_ticks != expected_ticks:
        os.kill(os.getpid(), signal.SIGTERM)
    return True


def main() -> None:
    if os.environ.get("OCHA_NADI_PARENT_GUARD_TEST") == "1":
        armed = _arm_parent_death_signal()
        print("PARENT_GUARD_ARMED" if armed else "PARENT_GUARD_UNAVAILABLE", flush=True)
        while True:
            signal.pause()

    _arm_parent_death_signal()
    arguments = sys.argv[1:]
    sys.argv = ["ac", *arguments]
    runpy.run_module("ac", run_name="__main__", alter_sys=True)


if __name__ == "__main__":
    main()
