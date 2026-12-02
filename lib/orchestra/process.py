"""Every program orchestra starts, started here so that none opens a console window on Windows.

A hook Claude Code's desktop app starts may run with no console of its own, and Windows gives a
console program started from such a process, git among them, a new console and its window, which
flashes on the screen. `CREATE_NO_WINDOW` runs it with a console that has no window, and the
programs it starts in turn inherit that console (Win32's "Process Creation Flags"). A stream left
unredirected writes to that console and is lost, so every caller redirects each stream it reads.
"""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import IO

# Elsewhere the flag does not exist, and a process starts no window.
NO_WINDOW = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
# A process that outlives its caller gets a console of its own with no window, not `DETACHED_PROCESS`'s
# none at all: a program it starts would then get a new console, and its window, since a launcher such
# as a virtual environment's python.exe starts the real interpreter as its child. The new console and
# its own process group keep a Ctrl+C meant for the caller from reaching it.
DETACHED = NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP if sys.platform == "win32" else 0
# The most processes above this one `ancestors` reads: a session's tools run a few levels below it.
ANCESTORS = 16
# Win32's `TH32CS_SNAPPROCESS`, `INVALID_HANDLE_VALUE` and `PROCESS_QUERY_LIMITED_INFORMATION`.
SNAPPROCESS = 0x2
INVALID_HANDLE = 2**64 - 1 if sys.maxsize > 2**32 else 2**32 - 1
QUERY_LIMITED = 0x1000
# `OpenProcess`'s `bInheritHandle`: no process this one starts inherits the handle.
INHERIT_NONE = 0


def run(
    argv: Sequence[str], *, cwd: Path | None = None, timeout: float | None = None, into: IO[bytes] | None = None
) -> subprocess.CompletedProcess[bytes]:
    """The program run to its end, whatever its exit, its output captured.

    With `into`, its output and its errors go to that file instead, in the order written, and it reads
    no input: a long run such as the gate, whose log is read once it ends.
    """
    if into is None and timeout is None:
        return subprocess.run(argv, cwd=cwd, capture_output=True, check=False, creationflags=NO_WINDOW)
    if into is None:
        # Captured in files, not pipes: on Windows a timed-out run, once its program is killed, reads the
        # pipes to their end with no timeout, and a child a wrapper started, such as the `node` behind an
        # npm shim's `cmd.exe`, holds them open. A file's wait ends with the program itself
        # (python/cpython#87512, open: re-check this once it is fixed).
        with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
            done = subprocess.run(
                argv, cwd=cwd, timeout=timeout, stdout=out, stderr=err, check=False, creationflags=NO_WINDOW
            )
            out.seek(0)
            err.seek(0)
            return subprocess.CompletedProcess(done.args, done.returncode, out.read(), err.read())
    return subprocess.run(
        argv,
        cwd=cwd,
        timeout=timeout,
        stdin=subprocess.DEVNULL,
        stdout=into,
        stderr=subprocess.STDOUT,
        check=False,
        creationflags=NO_WINDOW,
    )


def ancestors(limit: int = ANCESTORS) -> list[Path]:
    """The program of each process above this one, nearest first; those that cannot be read left out.

    Read from Windows' process snapshot (Win32's "Taking a Snapshot and Viewing Processes"), Linux's `/proc`, or
    `ps` elsewhere. A process that ended may have its id taken by another, so the walk stops at a repeated id.
    """
    try:
        if sys.platform == "win32":
            return _windows_ancestors(limit)
        return _posix_ancestors(limit)
    except (OSError, ValueError):
        return []


def _posix_ancestors(limit: int) -> list[Path]:
    found: list[Path] = []
    pid, seen = os.getppid(), set[int]()
    while pid > 1 and pid not in seen and len(found) < limit:
        seen.add(pid)
        proc = Path("/proc") / str(pid)
        if proc.is_dir():
            # The command's name in the second field may hold spaces and parentheses, so the fields after the last
            # `)` are read: the state, then the parent's id (proc_pid_stat(5)).
            parent = int(proc.joinpath("stat").read_bytes().rsplit(b")", 1)[1].split()[1])
            program = str((proc / "exe").readlink())
        else:
            done = run(("ps", "-o", "ppid=", "-o", "comm=", "-p", str(pid)))
            ppid, _, program = done.stdout.decode("utf-8", "replace").strip().partition(" ")
            parent = int(ppid)
        if program.startswith("/"):
            found.append(Path(program.strip()))
        pid = parent
    return found


if sys.platform == "win32":
    import ctypes
    from ctypes import wintypes

    class _Entry(ctypes.Structure):
        """Win32's `PROCESSENTRY32W`."""

        _fields_ = (
            ("dwSize", wintypes.DWORD),
            ("cntUsage", wintypes.DWORD),
            ("th32ProcessID", wintypes.DWORD),
            ("th32DefaultHeapID", ctypes.c_size_t),
            ("th32ModuleID", wintypes.DWORD),
            ("cntThreads", wintypes.DWORD),
            ("th32ParentProcessID", wintypes.DWORD),
            ("pcPriClassBase", ctypes.c_long),
            ("dwFlags", wintypes.DWORD),
            ("szExeFile", wintypes.WCHAR * 260),
        )

    def _windows_ancestors(limit: int) -> list[Path]:
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
        kernel.CreateToolhelp32Snapshot.argtypes = (wintypes.DWORD, wintypes.DWORD)
        kernel.Process32FirstW.argtypes = (wintypes.HANDLE, ctypes.POINTER(_Entry))
        kernel.Process32NextW.argtypes = (wintypes.HANDLE, ctypes.POINTER(_Entry))
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        kernel.QueryFullProcessImageNameW.argtypes = (
            wintypes.HANDLE,
            wintypes.DWORD,
            wintypes.LPWSTR,
            ctypes.POINTER(wintypes.DWORD),
        )
        kernel.CloseHandle.argtypes = (wintypes.HANDLE,)
        snapshot = kernel.CreateToolhelp32Snapshot(SNAPPROCESS, 0)
        if not snapshot or snapshot == INVALID_HANDLE:
            raise ctypes.WinError(ctypes.get_last_error())
        parents: dict[int, int] = {}
        try:
            entry = _Entry()
            entry.dwSize = ctypes.sizeof(_Entry)
            more = kernel.Process32FirstW(snapshot, ctypes.byref(entry))
            while more:
                parents[int(entry.th32ProcessID)] = int(entry.th32ParentProcessID)
                more = kernel.Process32NextW(snapshot, ctypes.byref(entry))
        finally:
            kernel.CloseHandle(snapshot)
        found: list[Path] = []
        pid, seen = parents.get(os.getpid(), 0), set[int]()
        while pid and pid not in seen and len(found) < limit:
            seen.add(pid)
            handle = kernel.OpenProcess(QUERY_LIMITED, INHERIT_NONE, pid)
            if handle:
                try:
                    size = wintypes.DWORD(32_768)
                    name = ctypes.create_unicode_buffer(size.value)
                    if kernel.QueryFullProcessImageNameW(handle, 0, name, ctypes.byref(size)):
                        found.append(Path(name.value))
                finally:
                    kernel.CloseHandle(handle)
            pid = parents.get(pid, 0)
        return found


def detach(argv: Sequence[str], *, cwd: Path, env: Mapping[str, str]) -> None:
    """The program started in a process that outlives the caller and holds none of its streams."""
    subprocess.Popen(
        argv,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        env=env,
        cwd=cwd,
        creationflags=DETACHED,
        start_new_session=sys.platform != "win32",
    )
