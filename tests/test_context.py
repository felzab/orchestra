"""An agent's context size, and whether it works, from a transcript laid out as the harness writes one."""

from __future__ import annotations

import datetime
import json
import sys
from pathlib import Path

import pytest

from conftest import inprocess, line, transcript, write_agent
from orchestra import context, model, store

if sys.platform == "win32":
    import msvcrt


@pytest.fixture
def config(project: Path) -> Path:
    """The harness's folder, which the command line's environment points `CLAUDE_CONFIG_DIR` at."""
    return project.parent / "claude-config"


def test_the_context_is_the_last_calls_input_and_each_call_counts_once(
    project: Path, config: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert inprocess("init", "s1", cwd=project).returncode == 0
    state = store.state_dir(project)
    transcript(config, "old1", line("assistant", "m0", 999_999))
    path = transcript(
        config,
        "new2",
        line("user"),
        # One call reaches the transcript as a line per content block, each carrying its usage.
        *[line("assistant", "m1", 1_000)] * 2,
        *[line("assistant", "m2", 276_773)] * 2,
        line("assistant", "m3", 5, isApiErrorMessage=True),
        line("assistant", "m4", 7, model="<synthetic>"),
        b'{"message": {"role": "assist',
        session="later",
    )
    write_agent(state, model.Agent("A", "writer", "running", ids=("old1", "new2")))
    write_agent(state, model.Agent("B", "writer", "briefed"))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    agent = model.read_agent(state, "A")
    assert context.transcript(agent) == path
    assert context.size(agent) == 2 + 472 + 276_773
    assert context.size(model.read_agent(state, "B")) is None


def test_a_mid_turn_agent_is_working_until_the_clock_time_it_names(
    project: Path, config: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A crashed session's agent reads as working, so the reason names when that stops, not only its age."""
    assert inprocess("init", "s1", cwd=project).returncode == 0
    state = store.state_dir(project)
    path = transcript(config, "a1", line("assistant", "m1", 9, calls=True), minutes=5.5)
    write_agent(state, model.Agent("A", "writer", "running", ids=("a1",)))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    written = datetime.datetime.fromtimestamp(path.stat().st_mtime).astimezone()
    at = store.clock_time(written + datetime.timedelta(minutes=context.SILENT_MINUTES + 1))
    assert context.working(model.read_agent(state, "A")) == (
        f"its transcript is mid-turn, written 5 min ago; it counts as ended once silent past 15 min, at {at}"
    )
    # The time named is when `ended` first reads it silent.
    later = written + datetime.timedelta(minutes=context.SILENT_MINUTES + 1)
    assert context.ended(model.read_agent(state, "A"), later - datetime.timedelta(seconds=1))[1] is None
    assert context.ended(model.read_agent(state, "A"), later)[1] is not None


def test_a_running_records_ended_turn_counts_only_once_silent_and_a_stopped_records_at_once(
    project: Path, config: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The stop hook runs after the turn's last line and can refuse the stop, so a `running` agent may write on."""
    assert inprocess("init", "s1", cwd=project).returncode == 0
    state = store.state_dir(project)
    path = transcript(config, "a1", line("assistant", "m1", 9), minutes=2.5)
    write_agent(state, model.Agent("A", "writer", "running", ids=("a1",)))
    write_agent(state, model.Agent("B", "writer", "reported", ids=("a1",)))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    running, reported = model.read_agent(state, "A"), model.read_agent(state, "B")
    written = datetime.datetime.fromtimestamp(path.stat().st_mtime).astimezone()
    at = store.clock_time(written + datetime.timedelta(minutes=context.SILENT_MINUTES + 1))
    assert context.working(running) == (
        "its record is running, and its transcript's turn ended 2 min ago, which its stop hook may still refuse;"
        f" it counts as ended once silent past 15 min, at {at}"
    )
    assert context.ended(running, datetime.datetime.now().astimezone())[1] is None
    later = written + datetime.timedelta(minutes=context.SILENT_MINUTES + 1)
    assert context.ended(running, later)[1] == "its transcript's last message ends its turn"
    assert context.working(reported) is None
    assert (
        context.ended(reported, datetime.datetime.now().astimezone())[1]
        == "its transcript's last message ends its turn"
    )


def test_a_turn_the_last_64_kib_settle_reads_nothing_before_them(
    project: Path, config: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A turn's end reads every agent's transcript, so the first read is the small tail, which settles most."""
    if sys.platform != "win32":
        pytest.skip("only Windows refuses a read of a byte range another handle locked")
    assert inprocess("init", "s1", cwd=project).returncode == 0
    state = store.state_dir(project)
    filler = b'{"type": "progress"}\n' * (2 * context.TAIL_BYTES // 21)
    path = transcript(config, "a1", filler, line("user"), line("assistant", "m1", 9))
    write_agent(state, model.Agent("A", "writer", "reported", ids=("a1",)))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    with path.open("rb+") as held:
        # Everything before the last 64 KiB is locked, so a read reaching into it fails.
        msvcrt.locking(held.fileno(), msvcrt.LK_NBLCK, path.stat().st_size - context.FIRST_BYTES)
        try:
            ended = context.ended(model.read_agent(state, "A"), datetime.datetime.now().astimezone())
            assert ended[1] == "its transcript's last message ends its turn"
        finally:
            held.seek(0)
            msvcrt.locking(held.fileno(), msvcrt.LK_UNLCK, path.stat().st_size - context.FIRST_BYTES)


def test_the_last_call_is_read_from_the_tail_alone(tmp_path: Path) -> None:
    """Each of the coordinator's prompts reads its transcript, which reaches hundreds of megabytes."""
    if sys.platform != "win32":
        pytest.skip("only Windows refuses a read of a byte range another handle locked")
    filler = b'{"type": "progress"}\n' * (2 * context.TAIL_BYTES // 21)
    path = tmp_path / "main.jsonl"
    path.write_bytes(line("assistant", "m1", 9) + filler + line("user") + line("assistant", "m2", 900_000))
    with path.open("rb+") as held:
        # Everything before the last MiB is locked, so a read reaching into it fails.
        msvcrt.locking(held.fileno(), msvcrt.LK_NBLCK, path.stat().st_size - context.TAIL_BYTES)
        try:
            last = context.last_call(path)
        finally:
            held.seek(0)
            msvcrt.locking(held.fileno(), msvcrt.LK_UNLCK, path.stat().st_size - context.TAIL_BYTES)
    assert last is not None
    assert context.tokens(context.as_object(last.get("usage"))) == 2 + 472 + 900_000
    # A tail holding no call, as after a long tool result, reads as none rather than reading the whole file.
    path.write_bytes(line("assistant", "m1", 9) + filler + line("user"))
    assert context.last_call(path) is None
    path.write_bytes(line("user"))
    assert context.last_call(path) is None


def test_the_last_call_before_a_compaction_reads_as_none_until_the_next_call(tmp_path: Path) -> None:
    """A compaction between turns shrinks the context, so the call before it no longer measures it."""
    # The row the harness writes where a compaction ends the conversation it summarised.
    boundary = b'{"type": "system", "subtype": "compact_boundary", "compactMetadata": {"postTokens": 8160}}\n'
    path = tmp_path / "main.jsonl"
    path.write_bytes(line("assistant", "m1", 400_000) + boundary + line("user"))
    assert context.last_call(path) is None
    path.write_bytes(line("assistant", "m1", 400_000) + boundary + line("user") + line("assistant", "m2", 46_000))
    last = context.last_call(path)
    assert last is not None
    assert last.get("id") == "m2"


def test_a_clock_time_is_rounded_up_to_the_minute() -> None:
    """A time named as the earliest something succeeds must never be early."""
    moment = datetime.datetime.now().astimezone().replace(hour=21, minute=17, second=0, microsecond=0)
    assert store.clock_time(moment) == "21:17"
    assert store.clock_time(moment.replace(second=5)) == "21:18"
    assert store.clock_time(moment.replace(minute=59, second=1)) == "22:00"


def test_the_calling_sessions_folder_is_searched_before_the_whole_tree(
    config: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A turn's end reads every agent's transcript, and the whole tree grows with every session stored."""
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    own = transcript(config, "a1", line("assistant", "m1"), session="mine", minutes=5.5)
    newer = transcript(config, "a1", line("assistant", "m1"), session="elsewhere")
    agent = model.Agent("A", "writer", "running", ids=("a1",))
    monkeypatch.setenv(store.SESSION_ID, "mine")
    assert context.transcript(agent) == own
    # Dispatched by another session, as before a takeover, it is found in the whole tree, the newest first.
    assert context.transcript(agent, "other") == newer
    # A hook names its session from its input, which the judgement of whether the agent works passes on.
    monkeypatch.delenv(store.SESSION_ID)
    now = datetime.datetime.now().astimezone()
    assert [context.ended(agent, now, session)[0] for session in ("mine", None)] == [5, 0]
    # Windows' clock before Python 3.13 ticks every 15.6 ms, behind the precise one a file's time is stamped from,
    # so a transcript just written can read as written after the clock's `now`: it is quiet 0 minutes, never -1.
    written = datetime.datetime.fromtimestamp(newer.stat().st_mtime).astimezone()
    assert context.ended(agent, written - datetime.timedelta(seconds=1))[0] == 0


def result(ident: str, *, error: bool = False) -> bytes:
    """The line the harness writes with a tool's result, answering the call `line(..., calls=...)` made in `ident`."""
    block = {"type": "tool_result", "tool_use_id": f"toolu_{ident}", "content": [{"type": "text", "text": "ok"}]}
    message = {"role": "user", "content": [block | ({"is_error": True} if error else {})]}
    return json.dumps({"isSidechain": True, "sessionId": "s", "type": "user", "message": message}).encode() + b"\n"


def test_a_turn_handed_back_through_its_tool_has_ended_and_any_other_call_is_mid_turn(
    config: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """In auto mode Claude Code ends a subagent with a `SubagentHandback` call carrying its report, then its result."""
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    now = datetime.datetime.now().astimezone()
    handed = line("assistant", "m2", calls="SubagentHandback")
    ends = {"a1": (line("user"), line("assistant", "m1", calls=True), result("m1"), handed, result("m2"))}
    for ident, lines in ends.items():
        transcript(config, ident, *lines, minutes=1.5)
        agent = model.Agent("A", "writer", "reported", ids=(ident,))
        assert context.ended(agent, now) == (1, "its transcript's last message ends its turn")
        assert context.working(agent) is None
    goes_on = {
        # Not yet answered, the handback may still be refused, and the agent then goes on.
        "a2": (line("user"), handed),
        "a3": (line("user"), line("assistant", "m1", calls=True), result("m1")),
        "a4": (line("user"), handed, result("m2", error=True)),
        "a5": (line("user"), line("assistant", "m2", calls="SubagentHandback"), line("assistant", "m2", calls=True)),
    }
    for ident, lines in goes_on.items():
        transcript(config, ident, *lines, minutes=1.5)
        agent = model.Agent("A", "writer", "reported", ids=(ident,))
        assert context.ended(agent, now) == (1, None)
        assert context.mid_turn(agent)


def called(ident: str, tool: str, use: str) -> bytes:
    """One line of message `ident` calling `tool` as the call `use`, as the harness writes each block of a message."""
    block: dict[str, object] = {"type": "tool_use", "id": use, "name": tool, "input": {}}
    message: dict[str, object] = {"role": "assistant", "id": ident, "model": "claude-test", "content": [block]}
    entry: dict[str, object] = {"isSidechain": True, "sessionId": "s", "type": "assistant", "message": message}
    return json.dumps(entry).encode() + b"\n"


def answered(use: str, *, error: bool = False, ends: bool = False) -> bytes:
    """The result the harness writes for the call `use`; `ends` marks a handback's, as Claude Code 2.1.330 does."""
    block = {"type": "tool_result", "tool_use_id": use, "content": "ok"} | ({"is_error": True} if error else {})
    entry = {"isSidechain": True, "type": "user", "message": {"role": "user", "content": [block]}}
    return json.dumps(entry | ({"toolEndsTurn": True} if ends else {})).encode() + b"\n"


# The line a `SubagentStop` hook's refusal writes after a handback, which carries no message and resumes nothing.
REFUSED = json.dumps({"type": "attachment", "attachment": {"type": "hook_blocking_error"}}).encode() + b"\n"


def test_a_handback_beside_another_call_in_its_message_ends_the_turn_at_once_whatever_the_record(
    config: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Seen on 2 December: a writer's last message edited its report and handed it back in one message.

    A handback delivered ends the agent for good: a stop hook's refusal after it is written as an attachment that
    resumes nothing, so a `running` record left by that refusal reads as ended at once, not after 15 silent minutes.
    """
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    now = datetime.datetime.now().astimezone()
    edit, back = called("m2", "Edit", "toolu_e"), called("m2", "SubagentHandback", "toolu_h")
    ends = {
        "b1": (line("user"), edit, back, answered("toolu_e"), answered("toolu_h", ends=True)),
        "b2": (line("user"), back, answered("toolu_h", ends=True), REFUSED),
        "b3": (line("user"), edit, back, answered("toolu_e", error=True), answered("toolu_h")),
    }
    for ident, lines in ends.items():
        transcript(config, ident, *lines, minutes=0.5)
        for status in ("reported", "running"):
            agent = model.Agent("A", "writer", status, ids=(ident,))
            assert context.ended(agent, now) == (0, "its transcript's last message ends its turn"), (ident, status)
            assert context.working(agent) is None
            assert not context.mid_turn(agent)
    goes_on = {
        # The handback not yet answered, or refused, leaves the agent to go on.
        "c1": (line("user"), edit, back, answered("toolu_e")),
        "c2": (line("user"), edit, back, answered("toolu_e"), answered("toolu_h", error=True)),
        # A message after the handback's result, such as a resume, is a turn under way.
        "c3": (line("user"), back, answered("toolu_h"), line("user")),
    }
    for ident, lines in goes_on.items():
        transcript(config, ident, *lines, minutes=0.5)
        agent = model.Agent("A", "writer", "reported", ids=(ident,))
        assert context.ended(agent, now) == (0, None), ident
        assert context.mid_turn(agent)


def test_a_tail_holding_only_the_last_messages_later_lines_reads_on_to_its_first(
    config: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """One message reaches the transcript as a line per block, and the tool call may sit before a long block."""
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    long = "x" * (context.FIRST_BYTES + 1000)
    transcript(
        config,
        "a1",
        line("user"),
        line("assistant", "m9", calls=True),
        line("assistant", "m9", padding=long),
        line("assistant", "m9"),
        minutes=1.5,
    )
    assert context.ended(model.Agent("A", "writer", "running", ids=("a1",)), datetime.datetime.now().astimezone()) == (
        1,
        None,
    )
