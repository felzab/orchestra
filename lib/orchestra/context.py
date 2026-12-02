"""Each agent's context size, and whether it is still working, read from its transcript.

The harness writes a sub-agent's transcript to
`<config dir>/projects/<project>/<session>/subagents/agent-<id>.jsonl`, one JSON object a line, and
an assistant message's `usage` gives the tokens its call read. The context at the agent's last call
is that call's input, cache-creation and cache-read tokens together.

Only the transcript's place and name are documented (sub-agents.md). The fields read here are not:
`message.usage`, `message.id`, shared by the lines one call's blocks reach the file as, the model name
`<synthetic>` on a line the harness wrote itself, `isApiErrorMessage`, and the `compact_boundary` subtype of
the row a compaction writes. A release changing them
makes the context sizes and the reading of whether an agent still works wrong with no error.
"""

from __future__ import annotations

import datetime
import json
import re
import typing
from pathlib import Path

from orchestra import config, model, store

# The harness's agent ids are letters and digits; anything else would widen the transcript glob.
ID_RE = re.compile(r"[A-Za-z0-9]+")
# A session id as a folder name, held to letters, digits and hyphens for the same reason.
SESSION_RE = re.compile(r"[A-Za-z0-9-]+")
# The model name the harness gives a message it wrote itself, which no model call made.
SYNTHETIC = "<synthetic>"
INPUT = ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")
# The Bash tool's longest foreground call is ten minutes, so a working agent writes its transcript at
# least that often; five more minutes are the margin.
SILENT_MINUTES = 15
# The tool Claude Code gives a subagent in auto mode from 2.1.271 to deliver its final report (tools-reference.md),
# whose call ends the subagent's turn where a final message calling no tool ended it before.
HANDBACK = "SubagentHandback"
# How a turn ends where its last message calls no tool, as every turn ended before `HANDBACK`.
TEXT = "text"
# The tails of a transcript read for its last message, each wider one only where the one before holds
# none of it whole, and the whole file last: a turn's end reads every agent's, so the first is small.
FIRST_BYTES = 1 << 16
TAIL_BYTES = 1 << 20


def projects() -> Path:
    return config.claude_dir() / "projects"


def transcript(agent: model.Agent, session: str | None = None) -> Path | None:
    """The transcript of the agent's latest id that has one; None where none of its ids has.

    The folder of `session`, the calling Claude Code session's unless given, holds the transcripts of
    the agents it dispatched and is searched first: the whole tree grows with every session stored,
    and a turn's end reads every agent's. An agent another session dispatched is found in the whole.
    """
    session = session or store.caller()
    folders = ["*/*"] if session is None or not SESSION_RE.fullmatch(session) else [f"*/{session}", "*/*"]
    for ident in reversed(agent.ids):
        if not ID_RE.fullmatch(ident):
            continue
        for folder in folders:
            found = sorted(
                projects().glob(f"{folder}/subagents/agent-{ident}.jsonl"), key=lambda path: path.stat().st_mtime
            )
            if found:
                return found[-1]
    return None


def as_object(value: object) -> dict[str, object]:
    return typing.cast("dict[str, object]", value) if isinstance(value, dict) else {}


def calls(path: Path) -> list[dict[str, object]]:
    """The usage of each call the agent's model made, in order: one per message, however many lines carry it."""
    return [as_object(message.get("usage")) for message in _made(path.read_bytes().splitlines())]


def last_call(path: Path) -> dict[str, object] | None:
    """The message of a transcript's last call, its `usage` and `model` among its keys; None where its tail holds none.

    Read from the transcript's last `TAIL_BYTES` alone, so a main session's transcript of hundreds of megabytes
    costs a hook one read of a megabyte. A tail holding no call, as after a pasted image wider than it, reads
    as none: the whole file would cost a prompt more than twice its size in memory, and the next prompt reads again.
    A tail whose last compaction follows its last call reads as none too: the compacted context is smaller than
    that call read, and no call has measured it yet.
    """
    lines = _tail(path, max(0, path.stat().st_size - TAIL_BYTES))
    # Only the calls after the tail's last compaction measure the context it left.
    for index in range(len(lines) - 1, -1, -1):
        if _boundary(lines[index]):
            lines = lines[index + 1 :]
            break
    made = _made(lines)
    return made[-1] if made else None


def _tail(path: Path, offset: int) -> list[bytes]:
    """The transcript's lines from `offset`; the first is left out where `offset` is past the start."""
    with path.open("rb") as held:
        held.seek(offset)
        data = held.read()
    # A read from the middle starts inside a line.
    return data.splitlines()[1:] if offset else data.splitlines()


def _boundary(raw: bytes) -> bool:
    """Whether a transcript line is the row a compaction writes where the conversation it summarised ends."""
    # Only a line naming the subtype is parsed, since a tail holds thousands.
    if b"compact_boundary" not in raw:
        return False
    try:
        entry = as_object(json.loads(raw))
    except ValueError:
        return False
    return entry.get("type") == "system" and entry.get("subtype") == "compact_boundary"


def _made(lines: list[bytes]) -> list[dict[str, object]]:
    """The message of each call a model made, in order: one per call, however many lines carry it."""
    messages: dict[object, dict[str, object]] = {}
    for raw in lines:
        try:
            entry = as_object(json.loads(raw))
        except ValueError:
            # A line still being written.
            continue
        message = as_object(entry.get("message"))
        if message.get("role") != "assistant" or message.get("model") == SYNTHETIC or entry.get("isApiErrorMessage"):
            continue
        if as_object(message.get("usage")):
            # A call's message reaches the transcript as one line per content block, each with its usage.
            messages[message.get("id")] = message
    return list(messages.values())


def _messages(path: Path, offset: int) -> list[dict[str, object]]:
    """Each user or assistant message of a transcript from `offset`, the harness's own notices left out."""
    found: list[dict[str, object]] = []
    for line in _tail(path, offset):
        try:
            entry = as_object(json.loads(line))
        except ValueError:
            continue
        message = as_object(entry.get("message"))
        # An API error, or the line a usage limit writes, is no turn of the agent's.
        if message.get("role") not in ("user", "assistant") or entry.get("isApiErrorMessage"):
            continue
        if message.get("model") != SYNTHETIC:
            found.append(message)
    return found


def _blocks(message: dict[str, object]) -> list[dict[str, object]]:
    content = message.get("content")
    return [as_object(block) for block in typing.cast("list[object]", content)] if isinstance(content, list) else []


def handed_back(path: Path) -> bool:
    """Whether the agent's turn ended delivering its report through `HANDBACK`, which only a message resumes."""
    return ending(path) == HANDBACK


def ending(path: Path) -> str | None:
    """How the transcript's last message ends the agent's turn: `HANDBACK`, or `TEXT` calling no tool; None mid-turn.

    A last message that calls `HANDBACK`, beside any other call of the same message, ends the turn once the
    harness has written that call's result with no error: Claude Code ends the subagent on delivering its report
    (`toolEndsTurn` on that result, seen with 2.1.330), and a refused one leaves it to call again. Only results of
    that message's calls may follow; a stop hook's refusal, written after it as an attachment that carries no
    message, resumes nothing. A last message calling no tool ends the turn only where no result follows it.
    """
    size = path.stat().st_size
    messages: list[dict[str, object]] = []
    for span in (FIRST_BYTES, TAIL_BYTES, size):
        messages = _messages(path, max(0, size - span))
        if span >= size:
            break
        # A tail opening on the last assistant message's own lines may have cut off an earlier block of it.
        own = [message for message in messages if message.get("role") == "assistant"]
        first, last = (messages[0], own[-1]) if own else ({}, {})
        cut = first.get("role") == "assistant" and first.get("id") == last.get("id")
        if messages and not cut:
            break
    answers: list[dict[str, object]] = []
    while messages and messages[-1].get("role") == "user":
        answers.append(messages.pop())
    if not messages:
        return None
    last = messages[-1]
    # One assistant message reaches the transcript as several lines sharing its id.
    blocks: list[dict[str, object]] = []
    for message in reversed(messages):
        if message.get("role") != "assistant" or message.get("id") != last.get("id"):
            break
        blocks += _blocks(message)
    called = [block for block in blocks if block.get("type") == "tool_use"]
    if not called:
        return None if answers else TEXT
    results = [result for answer in answers for result in _blocks(answer)]
    ids = {block.get("id") for block in called}
    # Anything after the message but its calls' results, such as a resume's message, is a turn under way.
    if not all(_blocks(answer) for answer in answers) or not all(
        result.get("type") == "tool_result" and result.get("tool_use_id") in ids for result in results
    ):
        return None
    handbacks = {block.get("id") for block in called if block.get("name") == HANDBACK}
    delivered = [result for result in results if result.get("tool_use_id") in handbacks]
    return HANDBACK if delivered and not any(result.get("is_error") for result in delivered) else None


def ended(agent: model.Agent, clock: datetime.datetime, session: str | None = None) -> tuple[int | None, str | None]:
    """Minutes since the agent's transcript changed, and why it is no longer working; None for why while it may be.

    The one answer to "is this agent still working", whatever its record reads: a crashed stop hook
    leaves it `running`, a takeover leaves a live agent `stopped`, and a resumed agent's reads as its
    last report did until its hook runs. A turn that ended has ended where the record says the agent
    stopped. Under a `running` record it has ended only once silent past `SILENT_MINUTES` too: the stop
    hook runs after the turn's last line, and refuses a stop whose report does not yet read, and a
    message whose blocks stream may show a finished block first. A turn ended by a delivered `HANDBACK`
    has ended at once, since Claude Code resumes no subagent after it, the stop hook's refusal included.
    One silent past `SILENT_MINUTES` mid-turn is a process that died mid-call.
    """
    quiet, why, _, _ = _judged(agent, clock, session)
    return quiet, why


def _judged(
    agent: model.Agent, clock: datetime.datetime, session: str | None = None
) -> tuple[int | None, str | None, datetime.datetime | None, bool]:
    """`ended`'s answer, when the transcript was last written, and whether its turn ended.

    None for the time where the transcript cannot be read.
    """
    path = transcript(agent, session)
    if path is None:
        return None, f"no transcript found for {', '.join(agent.ids) or 'an agent with no id recorded'}", None, False
    try:
        written = datetime.datetime.fromtimestamp(path.stat().st_mtime).astimezone()
        how = ending(path)
    except OSError as error:
        return None, f"its transcript cannot be read: {error}", None, False
    done = how is not None
    # Windows' clock before Python 3.13 ticks every 15.6 ms, behind the precise one a file's time is stamped from, so a
    # transcript just written can read as written after `clock`: that is no time quiet, never a negative one.
    quiet = max(0, int((clock - written).total_seconds() // 60))
    silent = quiet > SILENT_MINUTES
    # A delivered handback ends the agent whatever its stop hook then says, since no refusal resumes it.
    if done and (silent or agent.status != "running" or how == HANDBACK):
        return quiet, "its transcript's last message ends its turn", written, done
    if silent:
        return quiet, f"its transcript is silent {quiet} min mid-turn, past {SILENT_MINUTES}", written, done
    return quiet, None, written, done


def working(agent: model.Agent, session: str | None = None) -> str | None:
    """Why the agent may still be working, as `ended` judges it, and when it counts as ended; None where it is not.

    A crashed session's agent reads as working until then, so a caller waits for the time named
    rather than removing what the agent may still be writing.
    """
    quiet, why, written, done = _judged(agent, datetime.datetime.now().astimezone(), session)
    if why is not None or written is None:
        return None
    # `ended` counts whole minutes, so the first one past `SILENT_MINUTES` is when it reads silent.
    at = store.clock_time(written + datetime.timedelta(minutes=SILENT_MINUTES + 1))
    shown = (
        f"its record is running, and its transcript's turn ended {quiet} min ago, which its stop hook may still refuse"
        if done
        else f"its transcript is mid-turn, written {quiet} min ago"
    )
    return f"{shown}; it counts as ended once silent past {SILENT_MINUTES} min, at {at}"


def mid_turn(agent: model.Agent, session: str | None = None) -> bool:
    """Whether the agent's transcript shows a turn under way, its last message calling a tool and not yet silent.

    A call of `HANDBACK` alone ends the turn rather than continuing it.
    """
    _, why, written, done = _judged(agent, datetime.datetime.now().astimezone(), session)
    return why is None and written is not None and not done


def tokens(usage: dict[str, object]) -> int:
    return sum(value for key in INPUT if isinstance(value := usage.get(key), int))


def size(agent: model.Agent, session: str | None = None) -> int | None:
    """The agent's context at its last call, in tokens; None where it has no transcript or made no call."""
    path = transcript(agent, session)
    made = calls(path) if path is not None else []
    return tokens(made[-1]) if made else None
