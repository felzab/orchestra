"""speed.py: the wall time a plugin adds to each tool call of one fixed scripted session, with it on and off in turn.

    python speed.py <claude program> <plugin folder> <new folder> [--pairs 5] [--rounds 10] [--open]

A local server takes the model's place and asks for the same tool calls in the same order in every run: a round is
Read, Edit, Write, Bash (reads only) and Bash (writes). It uses no account, no network and no usage. A call's time
runs from the end of the answer that asks for it to the arrival of the request that carries its result, so it holds
the tool, its hooks and Claude Code's own work, and no model time. The plugin's share is "on" less "off".
--open gives each run's repository an open orchestra 0.5.3 session whose coordinator is the run itself.
The first pair warms the caches and is not counted. Exit 1 where a call failed or a run held the wrong plugins.
Needs Python 3.11 and git; the folder must not exist yet and must lie outside every checkout.
"""

# It runs alone, also beside a plugin that has no `orchestra.process`, so it starts its programs itself.
# ruff: noqa: TID251

import argparse
import contextlib
import json
import os
import pathlib
import statistics
import subprocess
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KINDS = ("Read", "Edit", "Write", "Bash, reads", "Bash, writes")


def script(work, rounds):
    """The session: one tool call for each step, as (kind, tool, input)."""
    notes = str(work / "notes.txt")
    for n in range(rounds):
        yield KINDS[0], "Read", {"file_path": notes}
        yield (
            KINDS[1],
            "Edit",
            {"file_path": notes, "old_string": f"line {n:02}.", "new_string": f"line {n:02}, edited."},
        )
        yield KINDS[2], "Write", {"file_path": str(work / f"new-{n:02}.txt"), "content": f"file {n:02}\n" * 20}
        yield KINDS[3], "Bash", {"command": "git status --short", "description": "Show the changed files"}
        yield KINDS[4], "Bash", {"command": f"echo {n:02} >> log.txt", "description": "Add a line to the log"}


class Model(BaseHTTPRequestHandler):
    """Answers as the model's API: the step whose number is the count of tool results the request carries."""

    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True
    steps, sent, came, failed = [], {}, {}, []

    def log_message(self, *_):
        pass

    def handle(self):
        with contextlib.suppress(ConnectionError):  # A session that ends drops its idle connections.
            super().handle()

    def reply(self, status, kind, data):
        head = f"HTTP/1.1 {status} X\r\ncontent-type: {kind}\r\ncontent-length: {len(data)}\r\n\r\n"
        self.wfile.write(head.encode() + data)
        self.wfile.flush()

    def do_HEAD(self):
        self.reply(200, "application/json", b"")

    def do_GET(self):
        self.reply(404, "application/json", b"{}")

    def do_POST(self):
        now = time.perf_counter()
        body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
        if not self.path.startswith("/v1/messages"):
            return self.reply(404, "application/json", b"{}")
        if "count_tokens" in self.path:
            return self.reply(200, "application/json", b'{"input_tokens":1}')
        blocks = [b for m in body["messages"] if isinstance(m["content"], list) for b in m["content"]]
        results = [b for b in blocks if b.get("type") == "tool_result"]
        # A request without the session's tools, such as one for a title, is no step of the script.
        step = len(results) if any(t.get("name") == "Edit" for t in body.get("tools", [])) else None
        content, stop = {"type": "text", "text": "done"}, "end_turn"
        if step is not None:
            Model.came.setdefault(step, now)
            if results and results[-1].get("is_error"):
                Model.failed.append((step, str(results[-1].get("content"))[:300]))
            if step < len(Model.steps):
                _, tool, given = Model.steps[step]
                content, stop = {"type": "tool_use", "id": f"toolu_{step:04}", "name": tool, "input": given}, "tool_use"
        message = {"id": f"msg_{uuid.uuid4().hex}", "type": "message", "role": "assistant", "model": body.get("model")}
        usage = {"input_tokens": 1000, "output_tokens": 10}
        if not body.get("stream"):
            whole = {**message, "content": [content], "stop_reason": stop, "stop_sequence": None, "usage": usage}
            return self.reply(200, "application/json", json.dumps(whole).encode())
        if stop == "tool_use":
            start, delta = (
                {**content, "input": {}},
                {"type": "input_json_delta", "partial_json": json.dumps(content["input"])},
            )
        else:
            start, delta = {"type": "text", "text": ""}, {"type": "text_delta", "text": content["text"]}
        events = [
            (
                "message_start",
                {"message": {**message, "content": [], "stop_reason": None, "stop_sequence": None, "usage": usage}},
            ),
            ("content_block_start", {"index": 0, "content_block": start}),
            ("content_block_delta", {"index": 0, "delta": delta}),
            ("content_block_stop", {"index": 0}),
            ("message_delta", {"delta": {"stop_reason": stop, "stop_sequence": None}, "usage": {"output_tokens": 10}}),
            ("message_stop", {}),
        ]
        sse = "".join(f"event: {k}\ndata: {json.dumps({'type': k, **v})}\n\n" for k, v in events)
        self.reply(200, "text/event-stream", sse.encode())
        if step is not None:
            Model.sent[step] = time.perf_counter()
        return None


def run(given, name, plugin, port):
    """One session in a repository of its own; its times in milliseconds."""
    base = given.folder
    work = base / name
    work.mkdir()
    (work / "notes.txt").write_bytes("".join(f"line {n:02}.\n" for n in range(100)).encode())
    # What the calling session hands its children would make this run a child of it, or sign it in.
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("CLAUDE", "ANTHROPIC"))}
    ident = str(uuid.uuid4())
    env |= {
        "CLAUDE_CONFIG_DIR": str(base / "config"),
        "XDG_DATA_HOME": str(base / "data"),
        "XDG_CACHE_HOME": str(base / "cache"),
        "ANTHROPIC_BASE_URL": f"http://127.0.0.1:{port}",
        "ANTHROPIC_API_KEY": "stand-in",
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        "DISABLE_AUTOUPDATER": "1",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": str(base / "no.gitconfig"),
    }
    git = ["git", "-c", "user.name=speed", "-c", "user.email=speed@example.invalid"]
    for words in (
        ["init", "-q", "-b", "main"],
        ["add", "."],
        ["commit", "-q", "-m", "start"],
        ["switch", "-q", "-c", "work"],
    ):
        subprocess.run([*git, *words], cwd=work, env=env, check=True)
    if given.open:
        owner = {**env, "CLAUDE_CODE_SESSION_ID": ident, "PYTHONPATH": str(given.plugin / "lib")}
        opened = [sys.executable, "-P", "-m", "orchestra", "init", "speed", "--base", "main"]
        # `init` exits 1 where its `doctor` finds no signed-in account, so the branch's pointer is what is checked.
        subprocess.run(opened, cwd=work, env=owner, stdout=subprocess.DEVNULL, check=False)
        if not (work / ".git" / "orchestra" / "work").is_file():
            sys.exit(f"{name}: no orchestra session was opened")
    Model.steps, Model.sent, Model.came, Model.failed = list(script(work, given.rounds)), {}, {}, []
    words = [given.claude, "-p", "Run the script.", "--model", "claude-sonnet-4-5", "--session-id", ident]
    words += ["--permission-mode", "acceptEdits", "--allowedTools", "Read,Edit,Write,Bash"]
    words += ["--output-format", "stream-json", "--verbose"]
    words += ["--plugin-dir", str(given.plugin)] if plugin else []
    began = time.perf_counter()
    done = subprocess.run(words, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, check=False)
    ended = time.perf_counter()
    lines = [json.loads(line) for line in done.stdout.splitlines() if line.startswith(b"{")]
    plugins = next((said.get("plugins", []) for said in lines if said.get("subtype") == "init"), None)
    # Claude Code lists its own built-in plugins on both sides.
    loaded = plugins is not None and ("orchestra" in [p["name"] for p in plugins]) == plugin
    total = len(Model.steps)
    if done.returncode or Model.failed or not loaded or len(Model.came) != total + 1:
        named = None if plugins is None else [p["name"] for p in plugins]
        sys.exit(
            f"{name}: exit {done.returncode}, {len(Model.came)} requests, plugins {named}, failed {Model.failed[:3]}"
        )
    calls = [1000 * (Model.came[n + 1] - Model.sent[n]) for n in range(total)]
    kinds = {k: [t for t, s in zip(calls, Model.steps, strict=True) if s[0] == k] for k in KINDS}
    return {
        "call": statistics.fmean(calls),
        **{k: statistics.fmean(v) for k, v in kinds.items()},
        "start": 1000 * (Model.came[0] - began),
        "end": 1000 * (ended - Model.sent[total]),
        "whole": 1000 * (ended - began),
    }


def main():
    say = argparse.ArgumentParser()
    say.add_argument("claude")
    say.add_argument("plugin", type=lambda p: pathlib.Path(p).resolve())
    say.add_argument("folder", type=lambda p: pathlib.Path(p).resolve())
    say.add_argument("--pairs", type=int, default=5)
    say.add_argument("--rounds", type=int, default=10)
    say.add_argument("--open", action="store_true")
    given = say.parse_args()
    # Asked before the folder is made, so that a wrong program leaves none behind.
    version = subprocess.run([given.claude, "--version"], capture_output=True, check=True).stdout.decode().strip()
    given.folder.mkdir(parents=True)
    server = ThreadingHTTPServer(("127.0.0.1", 0), Model)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(
        f"{version}; {sys.platform}; Python {sys.version.split()[0]};"
        f" {5 * given.rounds} calls a run; open: {given.open}"
    )
    pairs = []
    with (given.folder / "pairs.jsonl").open("w", newline="\n", encoding="utf-8") as kept:
        for n in range(given.pairs + 1):
            pair = {side: run(given, f"{n}-{side}", side == "on", server.server_port) for side in ("on", "off")}
            kept.write(json.dumps({"pair": n, **pair}) + "\n")
            kept.flush()
            if n:
                pairs.append(pair)
    fields = list(pairs[0]["on"])
    for n, pair in enumerate(pairs, 1):
        print(f"pair {n}, ms, on/off: " + "; ".join(f"{f} {pair['on'][f]:.0f}/{pair['off'][f]:.0f}" for f in fields))
    print("added by the plugin, ms: median (lowest to highest) over the pairs; ratio on/off the same way")
    for f in fields:
        added = [p["on"][f] - p["off"][f] for p in pairs]
        ratio = [p["on"][f] / p["off"][f] for p in pairs]
        print(
            f"  {f}: {statistics.median(added):.1f} ({min(added):.1f} to {max(added):.1f});"
            f" {statistics.median(ratio):.2f} ({min(ratio):.2f} to {max(ratio):.2f})"
        )


if __name__ == "__main__":
    main()
