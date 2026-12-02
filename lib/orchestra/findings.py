"""`judge`, `show`, `route`, `close` and `findings`: every finding of a report given one owner or a closing.

A row is `<NAME>-F<n>`, finding n of `reports/<NAME>.md`, or `<NAME>.<r>-F<n>` for round r's report
from the second round. `judge` banks every finding of a report with its disposition in one append, so
none is left without an owner; a verifier's verdicts move rows already banked. A row has one owner at a
time, an agent with a record or a queue, and a row stays with an agent until that agent reports, so two
agents never build opposite fixes for one finding.
"""

from __future__ import annotations

import argparse
import dataclasses
import datetime
import importlib
import re
import typing
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from orchestra import DONE, REMAINS, Refused, cli, config, context, log, model, report, store
from orchestra.model import FindingEvent, FindingStatus

# The statuses of an agent that has not reported; `live` says which of them may still be working.
LIVE: frozenset[str] = frozenset({"briefed", "running"})
JUDGED: frozenset[str] = frozenset({"judged", "landed", "pruned"})
CLOSING: tuple[FindingStatus, ...] = tuple(status for status in model.FINDING_STATUSES if status in model.CLOSED)
# The closes that hold the finding real, which a verifier's CONFIRMED verdict agrees with.
REAL: frozenset[FindingStatus] = frozenset({"FIXED", "RULED", "HANDOFF"})
KEY_RE = re.compile(r"F[1-9][0-9]*")
FORM = "`route:<owner>` or `close:<STATUS>:<evidence>`, STATUS one of " + ", ".join(CLOSING)
# How a finding says its change is the owner's to decide: the run page's "the owner's call", and the reports' word.
OWNERS_RE = re.compile("\\bowner['\N{RIGHT SINGLE QUOTATION MARK}]s (?:word|call)\\b", re.IGNORECASE)


@dataclass(frozen=True)
class Route:
    owner: str


@dataclass(frozen=True)
class Close:
    status: FindingStatus
    evidence: str


Disposition = Route | Close


def disposition(value: str) -> Disposition:
    """`route:<owner>` or `close:<STATUS>:<evidence>` read; refused in any other shape."""
    head, _, rest = value.partition(":")
    if head == "route" and rest.strip():
        return Route(rest.strip())
    if head == "close":
        for status in CLOSING:
            if rest.startswith(f"{status}:") and (evidence := cli.one_line(rest[len(status) + 1 :])):
                return Close(status, evidence)
    raise Refused(f"`{value}` is no disposition: {FORM}")


def owners(state: Path, root: Path) -> Callable[[str], str]:
    """A check that a name may own a row: an agent with a record, or a queue the plugin or the project names."""
    queues = (*model.QUEUES, *config.load(root).queues)

    def owner(name: str) -> str:
        if name in queues or model.has_agent(state, name):
            return name
        raise Refused(f"{name} is no owner: no agent of that name has a record, and the queues are {', '.join(queues)}")

    return owner


def unjudged(agent: model.Agent) -> str | None:
    """Why the agent's latest report is judged before anything moves the agent on; None where none waits.

    `judge` reads the latest round alone, and refuses an agent landed or pruned, so a report passed over
    is never banked. A report stopped on a question waits on its answer instead, which resumes the agent, or
    `judge --unanswered` banks it as it stands once its question is settled elsewhere.
    """
    if agent.status != "reported" or agent.outcome in report.STOPPED:
        return None
    return (
        f"{agent.name}'s round {max(agent.reports, default=1)} report is not judged:"
        f" `orchestra judge {agent.name}` banks its findings first"
    )


def worktrees(root: Path) -> dict[str, Path]:
    """Each agent's worktree git lists that still stands, by its branch; the primary checkout left out."""
    listed = config.worktrees(root)[1:]
    return {
        tree["branch"]: Path(tree["worktree"])
        for tree in listed
        if "branch" in tree and Path(tree["worktree"]).is_dir()
    }


def gone(agent: model.Agent, root: Path, listed: Callable[[], dict[str, Path]] | None = None) -> str | None:
    """The branch of a writer or a driver whose worktree is gone, so that no resume reaches it; None otherwise.

    Claude Code removes a subagent's worktree when it finishes with no change (worktrees.md), so a writer
    that committed nothing, and any driver, has no worktree left once it stops, and none to resume in.
    `listed` gives `worktrees(root)` read once for a caller judging several agents.
    """
    if agent.type not in report.COMMITTING:
        return None
    if agent.branch is None:
        return "no branch recorded"
    held = worktrees(root) if listed is None else listed()
    return None if agent.branch in held else agent.branch


def unreached(agent: model.Agent, root: Path, listed: Callable[[], dict[str, Path]] | None = None) -> str | None:
    """Why the report of an agent stopped on a question is judged as it stands, no answer reaching it; else None."""
    if agent.outcome not in report.STOPPED or (branch := gone(agent, root, listed)) is None:
        return None
    return (
        f"{agent.name} stopped {agent.outcome}, and its worktree is gone ({branch}), so no answer reaches it:"
        f" `orchestra judge {agent.name}` banks its report as it stands"
    )


def waiting(state: Path, agent: model.Agent, root: Path, *, discard: bool = False) -> str | None:
    """Why an agent no longer working stays as it is: its report waits to be judged, or its question answered.

    A `stopped` agent's report, written before a limit, a takeover or a refused stop ended it, is judged
    too where it reads and asks nothing, as is a `running` one's whose stop hook never ran; one never
    written holds nothing back; one written that does not read holds the agent until it reads or is
    discarded, `discard` being the coordinator's word that its findings go with the work. A record `is_live`
    holds live cannot be judged, so its report holds nothing back either: only a discard settles it. A
    report stopped on a question that no answer can reach, its worktree gone from those the checkout at
    `root` lists, is judged as it stands, as `judge --unanswered` judges one whose question is settled elsewhere.
    """
    if agent.status == "stopped" or (agent.status == "running" and not is_live(agent)):
        round_ = max(agent.reports, default=1)
        path = report.path(state, agent.name, round_)
        why = f" ({agent.reason})" if agent.reason else ""
        try:
            held = report.read(path, agent.type)
        except Refused:
            # A report never written has nothing to bank; one written that does not read holds findings a landing or
            # a prune would lose, unless the coordinator discards them with the work.
            if discard or not path.is_file():
                return None
            lost = f"{agent.name} is {agent.status}{why}, and its round {round_} report does not read, so its findings"
            discarded = f"`orchestra prune --discard {agent.name}` drops them with its work"
            # No resume reaches a writer or a driver whose worktree is gone, so the repair is the coordinator's.
            if (branch := gone(agent, root)) is not None:
                return (
                    f"{lost} would be lost, and with its worktree gone ({branch}) no resume repairs it:"
                    f" `orchestra judge {agent.name} --verdict <line>` names each line to repair; your edit of the"
                    f' report is refused once, and `orchestra override "<reason>"` lets the next through; {discarded}'
                )
            return (
                f"{lost} would be lost: resume it to repair the report, then `orchestra judge {agent.name} --verdict"
                f" <line>`, which names each line to repair; {discarded}"
            )
        if held.status in report.STOPPED:
            return None
        return (
            f"{agent.name} is {agent.status}{why}, and its round {round_} report reads:"
            f" `orchestra judge {agent.name}` banks its findings first"
        )
    if agent.status != "reported":
        return None
    return (
        unjudged(agent)
        or unreached(agent, root)
        or f"{agent.name} stopped {agent.outcome}: answer it by message, and judge the report it writes, or"
        f" {_unanswered(agent.name)} banks it as it stands once its question is settled elsewhere"
    )


def _unanswered(name: str) -> str:
    """The `judge --unanswered` form, its flag after the dispositions.

    Before Python 3.12.7, and on 3.13.0, argparse ends a `*` positional at the first option, so dispositions typed
    after any option exit 2 as unrecognized arguments; 3.12.7 and 3.13.1 take them anywhere (gh-59317).
    """
    return f"`orchestra judge {name} F<n>=... --verdict <line> --unanswered`"


def _latest(state: Path, agent: model.Agent) -> report.Report | None:
    """The agent's latest round's report as `judge` reads it; None where it does not read."""
    try:
        return report.read(report.path(state, agent.name, max(agent.reports, default=1)), agent.type)
    except Refused:
        return None


def readable(state: Path, agent: model.Agent) -> bool:
    """Whether `judge` can read the agent's latest report, one stopped on a question included."""
    return _latest(state, agent) is not None


def is_live(agent: model.Agent, session: str | None = None) -> bool:
    """Whether the agent may still be writing its report or working on the rows it holds.

    A `running` record outlives an agent whose session died or whose stop hook never ran, and its
    transcript then shows the turn ended and falls silent, which `context.ended` judges; a transcript
    that cannot be read shows nothing, so the record is believed, as `prune` believes it, rather than
    hand a live agent's rows to a second owner. A hook passes its input's `session`, as `context.ended` takes it.
    A takeover leaves an agent still at work `stopped`, so a `stopped` record is live while its transcript shows a
    turn under way; one whose transcript cannot be read is believed stopped.
    """
    if agent.status not in ("running", "stopped"):
        return agent.status == "briefed"
    quiet, why = context.ended(agent, datetime.datetime.now().astimezone(), session)
    # No minutes is no transcript read, which shows nothing either way, as a harness keeping them elsewhere leaves.
    return agent.status == "running" if quiet is None else why is None


def at_work(agent: model.Agent, session: str | None = None) -> bool:
    """Whether the agent may still be working: `is_live` past its brief, or a turn its transcript shows under way.

    What a session's end reads for "nothing running". A `running` record whose transcript cannot be found counts as
    at work, as `route` and `prune` hold it, and so does a resumed agent whose record still reads its last report,
    as `judge` and `land` hold it.
    """
    if agent.status == "briefed":
        return False
    return is_live(agent, session) or context.working(agent, session) is not None


def unfinished(agent: model.Agent, session: str | None = None) -> str | None:
    """Why `judge` cannot take the agent's report yet, as `judge` refuses it; None where its turn has ended.

    The one predicate `judge` and `status` read, so a report `status` lists to judge is one `judge` takes.
    """
    # A taken-over `stopped` agent at work is named by its transcript below, which says when it counts as ended.
    if agent.status in LIVE and is_live(agent, session):
        return f"{agent.name} is {agent.status}, so its report may be unfinished: judge it once it reports"
    # A takeover leaves a live agent `stopped`, and it fills its report as it goes; a resumed one reads `reported`
    # until its stop hook runs.
    if why := context.working(agent, session):
        return f"{agent.name} may still be working ({why}): judge it once its turn ends"
    return None


def live(state: Path, session: str | None = None) -> dict[str, str]:
    """Each agent `is_live` holds live, by name, with its status: one transcript read for each running agent."""
    return {agent.name: agent.status for agent in model.agents(state) if is_live(agent, session)}


def _route(
    row: str, held: FindingEvent | None, owner: str, live: dict[str, str], evidence: str | None = None
) -> FindingEvent | str | None:
    """The event moving the row to the owner; a refusal; None where the owner holds it already."""
    if held is None:
        return f"{row} is no row: `orchestra judge` banks a report's findings"
    if held.status in model.CLOSED:
        # Reopening keeps the close in the file, so the earlier evidence is never lost.
        return FindingEvent(row, "reopen", "ROUTED", owner, evidence)
    if held.status == "ROUTED" and held.owner == owner:
        # A verifier's correction is evidence the row must carry, even where its owner stays.
        return (
            None
            if evidence is None or evidence == held.evidence
            else FindingEvent(row, "route", "ROUTED", owner, evidence)
        )
    if held.status == "ROUTED" and held.owner in live:
        return f"{row} is routed to {held.owner}, which is {live[held.owner]}: its rows stay with it until it reports"
    return FindingEvent(row, "route", "ROUTED", owner, evidence)


def _close(row: str, held: FindingEvent | None, status: FindingStatus, evidence: str) -> FindingEvent | str:
    if held is None:
        return f"{row} is no row: `orchestra judge` banks a report's findings"
    if held.status in model.CLOSED:
        return f"{row} is {held.status} already ({held.evidence}): route it to reopen it"
    return FindingEvent(row, "close", status, held.owner, evidence)


def _apply(
    state: Path, plan: Callable[[dict[str, FindingEvent]], list[FindingEvent | str | None]]
) -> list[FindingEvent]:
    """The events `plan` makes from every row's state, appended in one write; refused, writing none, at a refusal."""

    def edit(rows: dict[str, FindingEvent]) -> list[FindingEvent]:
        made = plan(rows)
        if refused := [said for said in made if isinstance(said, str)]:
            raise Refused("; ".join(refused))
        return [event for event in made if isinstance(event, FindingEvent)]

    return model.write_findings(state, edit)


def route_rows(state: Path, owner: str, rows: list[str], alive: dict[str, str] | None = None) -> list[FindingEvent]:
    """Each row routed to the owner, all or none; the events written. The caller checks the owner with `owners`.

    `alive` is `live`'s answer where the caller routes several times in one go, so the transcripts are read once.
    """
    for row in rows:
        report.located(row)
    agents = live(state) if alive is None else alive

    def moved(row: str, held: FindingEvent | None) -> FindingEvent | str | None:
        # A row's state is its last line, so a route of a routed row carries its evidence, a correction included.
        kept = held.evidence if held is not None and held.status == "ROUTED" else None
        return _route(row, held, owner, agents, kept)

    return _apply(state, lambda now: [moved(row, now.get(row)) for row in dict.fromkeys(rows)])


def close_rows(state: Path, status: FindingStatus, evidence: str, rows: list[str]) -> list[FindingEvent]:
    """Each row closed with the status and its evidence, all or none; the events written."""
    if not (evidence := cli.one_line(evidence)):
        raise Refused("a row closes on its evidence, and the evidence is empty")
    for row in rows:
        report.located(row)
    return _apply(state, lambda now: [_close(row, now.get(row), status, evidence) for row in dict.fromkeys(rows)])


def _tail(event: FindingEvent) -> str:
    """What a printed row carries after its status: its owner where it is routed, and the evidence."""
    owner = f" to {event.owner}" if event.status == "ROUTED" else ""
    return owner + (f" ({event.evidence})" if event.evidence else "")


def said(event: FindingEvent) -> str:
    return f"{'REOPENED' if event.kind == 'reopen' else event.status} {event.row}{_tail(event)}"


# --- reading findings back from their reports ---------------------------------------------------------


class Reports:
    """Each report read once in a call, by the stem its rows open with."""

    def __init__(self, state: Path) -> None:
        self.state = state
        self.held: dict[str, report.Report | Refused] = {}

    def of(self, name: str, round_: int) -> report.Report:
        key = report.stem(name, round_)
        if key not in self.held:
            try:
                self.held[key] = report.read(report.path(self.state, name, round_))
            except Refused as refused:
                self.held[key] = refused
        found = self.held[key]
        if isinstance(found, Refused):
            raise found
        return found

    def finding(self, row: str) -> tuple[report.Finding, Path]:
        name, round_, number = report.located(row)
        found = self.of(name, round_)
        path = report.path(self.state, name, round_)
        if found.type == "verifier":
            raise Refused(f"{row}: {path} holds verdicts, and a verdict is shown with the row it judges")
        for finding in found.findings:
            if finding.number == number:
                return finding, path
        raise Refused(f"{row}: {path} holds no F{number}")


def _anchor(text: str) -> str:
    """An anchor as compared: no backticks, forward slashes and single spaces."""
    return " ".join(text.replace("`", "").replace("\\", "/").split())


def anchors(records: list[store.Record]) -> dict[str, str]:
    """Each banked row's finding anchor, as its bank line holds it; a row banked before the field has none."""
    return {
        record["row"]: record["anchor"]
        for record in records
        if record.get("kind") == "bank" and isinstance(record.get("anchor"), str)
    }


def repeats(
    new: dict[str, report.Finding], rows: dict[str, FindingEvent], reports: Reports, banked: dict[str, str]
) -> list[str]:
    """Each new finding at the anchor of another report's row: one defect several agents reported.

    A closed row is named with its close and its evidence, so one defect raised again is not judged the other way
    without the first judgement in view. `banked` holds the anchors the rows' bank lines carry, and a report is read
    only for a row whose bank line carries none.
    """
    # A verifier's report banks no finding, so it repeats nothing, and no banked row's report is read for it.
    if not new:
        return []
    stems = {row.rsplit("-F", 1)[0] for row in new}
    said: list[str] = []
    for row, event in rows.items():
        if row in new or row.rsplit("-F", 1)[0] in stems:
            continue
        if (earlier := banked.get(row)) is None:
            try:
                earlier = reports.finding(row)[0].anchor
            except Refused:
                continue
        for named, finding in new.items():
            if (anchor := _anchor(finding.anchor)) == _anchor(earlier):
                if event.status in model.CLOSED:
                    held = f"{event.status}: {event.evidence}" if event.evidence else event.status
                else:
                    held = event.status + (f" to {event.owner}" if event.owner else "")
                said.append(f"{named} may repeat {row} ({held}): both at `{anchor}`")
    return said


def _owners_word(state: Path, given: dict[str, Disposition], texts: dict[str, tuple[str, str]]) -> list[str]:
    """A warning for each row routed to an agent whose text says its change is the owner's word or call.

    `texts` holds each disposition's key with its row and the text judged. A row on a queue waits to be
    taken, so its question can still be asked in time, and a queue's route is never warned of.
    """
    said: list[str] = []
    for key, chosen in given.items():
        if not isinstance(chosen, Route) or chosen.owner in model.QUEUES or not model.has_agent(state, chosen.owner):
            continue
        row, text = texts.get(key, (key, ""))
        if OWNERS_RE.search(text):
            said.append(
                f"{row} says its change is the owner's word or call, and goes to the agent {chosen.owner}:"
                " ask the owner before it is built, unless a ruling covers it"
            )
    return said


# --- the verbs ----------------------------------------------------------------------------------------


def add(verb: str, parser: argparse.ArgumentParser) -> None:
    if verb == "judge":
        parser.add_argument("name", help="the agent whose report is judged")
        parser.add_argument(
            "dispositions",
            nargs="*",
            metavar="F<n>=DISPOSITION",
            help=f"one for each finding, {FORM}; a verifier's report names each row it judged, <NAME>-F<n>=...",
        )
        parser.add_argument("--verdict", required=True, help="one line on the report, kept in the agent's record")
        parser.add_argument(
            "--unanswered",
            action="store_true",
            help="bank a BLOCKED or NEEDS-ANSWER report as it stands, its question settled elsewhere",
        )
    elif verb == "show":
        parser.add_argument("rows", nargs="+", metavar="ROW", help="<NAME>-F<n>, or <NAME>.<round>-F<n>")
    elif verb == "route":
        parser.add_argument("owner", help="an agent with a record, or a queue")
        parser.add_argument("rows", nargs="+", metavar="ROW")
    elif verb == "close":
        parser.add_argument("status", choices=CLOSING, help="quoted where it is several words")
        parser.add_argument("evidence", help="what shows the row is closed: a commit, a ruling, a command and its exit")
        parser.add_argument("rows", nargs="+", metavar="ROW")


def run(args: argparse.Namespace) -> int:
    here = config.checkout()
    state = store.state_dir(held=here)
    if args.verb == "judge":
        return judge(args, state, owners(state, here.root), here.root)
    if args.verb == "route":
        return route(args, state, owners(state, here.root))
    verbs: dict[str, Callable[[argparse.Namespace, Path], int]] = {"show": show, "close": close, "findings": unclosed}
    return verbs[args.verb](args, state)


def _given(values: list[str], *, verifier: bool) -> dict[str, Disposition]:
    """Each `KEY=DISPOSITION` by its key; refused where a key is malformed or named twice."""
    given: dict[str, Disposition] = {}
    for value in values:
        key, sep, rest = value.partition("=")
        valid = model.ROW_RE.fullmatch(key) if verifier else KEY_RE.fullmatch(key)
        if not sep or not valid:
            shape = "<NAME>-F<n>=" if verifier else "F<n>="
            raise Refused(f"`{value}` is no {shape}<disposition>: {FORM}")
        if key in given:
            raise Refused(f"{key} is given two dispositions: one finding, one disposition")
        given[key] = disposition(rest)
    return given


def judge(args: argparse.Namespace, state: Path, owner: Callable[[str], str], root: Path) -> int:
    agent = model.read_agent(state, args.name)
    if agent.status in JUDGED:
        raise Refused(f"{agent.name}'s report is judged already ({agent.status}): `orchestra findings` lists its rows")
    if why := unfinished(agent):
        raise Refused(why)
    verdict = cli.one_line(args.verdict)
    if not verdict:
        raise Refused("--verdict takes one line on the report")
    round_ = max(agent.reports, default=1)
    held = report.read(report.path(state, agent.name, round_), agent.type)
    # A question no answer can reach, its agent's worktree gone, or one the coordinator says is settled elsewhere,
    # leaves the report as it stands to be judged.
    unanswered = held.status in report.STOPPED and gone(agent, root) is None
    if unanswered and not args.unanswered:
        raise Refused(
            f"{agent.name} stopped {held.status}: {held.reason}. Answer it by message, and judge the report it writes;"
            f" {_unanswered(agent.name)} banks it as it stands once its question is settled elsewhere"
        )
    verifier = agent.type == "verifier"
    given = _given(args.dispositions, verifier=verifier)
    for chosen in given.values():
        if isinstance(chosen, Route):
            owner(chosen.owner)
    reports = Reports(state)
    new = {report.row(agent.name, round_, finding.number): finding for finding in held.findings}
    if verifier:
        # Only a verifier's routes can meet a row held by a live agent: a report's own rows are new.
        alive = live(state)
        banked = {verdict.row: _banked(reports, verdict.row) for verdict in held.verdicts}
        proved = [(verdict, _proof(verdict, banked[verdict.row])) for verdict in held.verdicts]
        # A verdict is read for the owner's word with the body of the finding it judges, where that still reads.
        bodies = {row: found.body if found else "" for row, found in banked.items()}
        texts = {verdict.row: (verdict.row, f"{verdict.body}\n{bodies[verdict.row]}") for verdict in held.verdicts}
        events = _apply(state, lambda now: _verdicts(agent.name, proved, given, now, alive))
    else:
        texts = {f"F{finding.number}": (row, finding.body) for row, finding in new.items()}
        events = _apply(state, lambda now: _bank(agent.name, held.findings, round_, given, now))
    # The judged round's own status, since only the stop hook writes `outcome` and a record it never moved to
    # `reported`, a limit's stop or a dead run, still holds the round before's: the landing's stamp reads it.
    model.update_agent(
        state,
        agent.name,
        lambda before: dataclasses.replace(before, status="judged", verdict=verdict, outcome=held.status),
    )
    routed = sum(event.status == "ROUTED" for event in events)
    closed = sum(event.status in model.CLOSED for event in events)
    # A question retired on the coordinator's word is named after the verdict, as an override names its reason;
    # the text before the first colon stays the report's stem, which `events._disclosure_only` reads.
    waived = f"; judged --unanswered, {held.status}: {held.reason}" if unanswered else ""
    log.record(
        state, log.JUDGE, f"{report.stem(agent.name, round_)}: {routed} routed, {closed} closed; {verdict}{waived}"
    )
    lines = [said(event) for event in events if event.kind != "bank"]
    # The raw lines too, since a row's anchor is on its bank line, which a later route or close replaces in the fold.
    records = store.read_jsonl(state / store.FINDINGS)
    rows = model.read_findings(state, records)
    # No write removes a row, so a verdict's row missing now was missing when the verdicts were applied.
    lines += [f"{v.row} is no banked row, so its verdict moves nothing" for v in held.verdicts if v.row not in rows]
    lines += [
        f"{v.row} is {rows[v.row].status} already, which its CONFIRMED verdict agrees with: it moves nothing"
        for v in held.verdicts
        if v.row in rows and _agrees(v, rows, given)
    ]
    if new and not events:
        lines.append(f"its {len(new)} row(s) were banked by an earlier judge, and stand as it left them")
    lines += repeats(new, rows, reports, anchors(records))
    lines += _owners_word(state, given, texts)
    # Imported here, since the hooks import this module and none of them reads the status view.
    paced = typing.cast("Callable[[Path], list[str]]", importlib.import_module("orchestra.status").paced)
    lines += paced(state)
    cli.emit(args, lines, f"judged {report.stem(agent.name, round_)}: {routed} routed, {closed} closed")
    return DONE


def _bank(
    name: str,
    found: tuple[report.Finding, ...],
    round_: int,
    given: dict[str, Disposition],
    now: dict[str, FindingEvent],
) -> list[FindingEvent | str | None]:
    """A finding report's rows banked, each with its disposition; a refusal where one has none or is banked."""
    keys = [f"F{finding.number}" for finding in found]
    if unknown := [key for key in given if key not in keys]:
        return [
            f"{', '.join(unknown)} names no finding of {name}'s report, whose findings are {', '.join(keys) or 'none'}"
        ]
    if missing := [key for key in keys if key not in given]:
        return [f"every finding takes a disposition, and {', '.join(missing)} has none: F<n>={FORM}"]
    rows = [report.row(name, round_, finding.number) for finding in found]
    banked = [row for row in rows if row in now]
    if rows and banked == rows:
        # One append banks a report's rows, so all of them banked means a judge that stopped before
        # it marked the agent judged: this one completes it, adding nothing.
        return []
    if banked:
        return [f"{', '.join(banked)} is banked already: a report is judged once"]
    made: list[FindingEvent | str | None] = []
    for finding, key, row in zip(found, keys, rows, strict=True):
        made.append(FindingEvent(row, "bank", "OPEN", anchor=finding.anchor))
        match given[key]:
            case Route(owner):
                made.append(FindingEvent(row, "route", "ROUTED", owner))
            case Close(status, evidence):
                made.append(FindingEvent(row, "close", status, evidence=evidence))
    return made


def _banked(reports: Reports, row: str) -> report.Finding | None:
    """The finding the row was banked from; None where its report no longer reads."""
    try:
        return reports.finding(row)[0]
    except Refused:
        return None


def _proof(verdict: report.Verdict, banked: report.Finding | None) -> str:
    """What a verdict's row records as its evidence: the body's first line that is no finding heading.

    A CORRECTED body opens with the corrected heading, which is often the banked one unchanged; it leads
    the evidence only where it differs from the heading of `banked`, the finding the row was banked from.
    """
    lines = [cli.one_line(line) for line in verdict.body.split("\n") if line.strip()]
    proof = next((line for line in lines if not report.FINDING_RE.fullmatch(line)), None)
    corrected = lines[0] if verdict.verdict == "CORRECTED" and lines else None
    if corrected is not None and banked is not None and _anchor(corrected) == _anchor(banked.heading):
        corrected = None
    return "; ".join(part for part in (corrected, proof) if part) or cli.one_line(verdict.first)


def _agrees(verdict: report.Verdict, now: dict[str, FindingEvent], given: dict[str, Disposition]) -> bool:
    """Whether a CONFIRMED verdict given no disposition confirms a row closed on its finding being real."""
    held = now.get(verdict.row)
    return verdict.verdict == "CONFIRMED" and verdict.row not in given and held is not None and held.status in REAL


def _verdicts(
    name: str,
    proved: list[tuple[report.Verdict, str]],
    given: dict[str, Disposition],
    now: dict[str, FindingEvent],
    live: dict[str, str],
) -> list[FindingEvent | str | None]:
    """A verifier's rows moved: a REFUTED one closed by itself, a CORRECTED one routed with its correction.

    `proved` holds each verdict with the evidence `_proof` reads from it. A verdict on a row never banked
    moves nothing and takes no disposition, and neither needs a CONFIRMED one on a row closed FIXED, RULED
    or HANDOFF, which agrees with that close; one on a row closed NOT A DEFECT or MOOT contradicts it, so
    it takes a disposition, a route reopening the row.
    """
    proofs = {verdict.row: proof for verdict, proof in proved}
    rows = list(proofs)
    if unknown := [row for row in given if row not in rows]:
        return [
            f"{', '.join(unknown)} has no verdict in {name}'s report, whose verdicts are {', '.join(rows) or 'none'}"
        ]
    if moot := [row for row in given if row not in now]:
        return [f"{', '.join(moot)} is no banked row, so its verdict moves nothing: give it no disposition"]
    # A confirmation of a row closed as real agrees with its close, so with no disposition it moves nothing.
    banked = [verdict for verdict, _ in proved if verdict.row in now and not _agrees(verdict, now, given)]
    if missing := [verdict.row for verdict in banked if verdict.verdict != "REFUTED" and verdict.row not in given]:
        return [f"every verdict but REFUTED takes a disposition, and {', '.join(missing)} has none: <ROW>={FORM}"]
    made: list[FindingEvent | str | None] = []
    for verdict in banked:
        held = now.get(verdict.row)
        # A refutation names its proof, so the row closes on the verifier's evidence unless the judge says otherwise.
        refuted = Close("NOT A DEFECT", f"refuted by {name}: {proofs[verdict.row]}")
        match given.get(verdict.row, refuted):
            case Route(owner):
                # A row's state is its last line, so a route of a routed row carries its evidence, an earlier
                # verifier's correction included, unless this verifier corrects it again.
                kept = held.evidence if held is not None and held.status == "ROUTED" else None
                corrected = f"corrected by {name}: {proofs[verdict.row]}" if verdict.verdict == "CORRECTED" else kept
                made.append(_route(verdict.row, held, owner, live, corrected))
            case Close(status, evidence):
                # A row closed so already was closed by a judge of this report that stopped before it marked
                # the agent judged, so this one completes it; a route to the same owner is likewise nothing.
                same = held is not None and (held.status, held.evidence) == (status, evidence)
                made.append(None if same else _close(verdict.row, held, status, evidence))
    return made


def show(args: argparse.Namespace, state: Path) -> int:
    rows = model.read_findings(state)
    reports = Reports(state)
    lines: list[str] = []
    refused: list[str] = []
    for row in args.rows:
        try:
            finding, path = reports.finding(row)
        except Refused as error:
            refused.append(str(error))
            continue
        event = rows.get(row)
        where = "not judged" if event is None else f"{event.status}{_tail(event)}"
        lines += [f"{row} · {where} · {path}", f"### {finding.heading}", *finding.body.split("\n"), ""]
    if refused:
        cli.emit(args, lines, f"{len(args.rows) - len(refused)} of {len(args.rows)} finding(s) shown")
        raise Refused("; ".join(refused))
    cli.emit(args, lines, f"{len(args.rows)} finding(s) shown")
    return DONE


def route(args: argparse.Namespace, state: Path, owner: Callable[[str], str]) -> int:
    events = route_rows(state, owner(args.owner), args.rows)
    cli.emit(args, [said(event) for event in events], f"{len(events)} row(s) moved to {args.owner}")
    return DONE


def close(args: argparse.Namespace, state: Path) -> int:
    events = close_rows(state, args.status, args.evidence, args.rows)
    cli.emit(args, [said(event) for event in events], f"{len(events)} row(s) closed {args.status}")
    return DONE


def unclosed(args: argparse.Namespace, state: Path) -> int:
    rows = {row: event for row, event in model.read_findings(state).items() if event.status not in model.CLOSED}
    if not rows:
        cli.emit(args, [], "every row is closed")
        return DONE
    reports = Reports(state)
    by: dict[str, list[str]] = {}
    for row, event in rows.items():
        try:
            heading = reports.finding(row)[0].heading.split(report.SEP, 1)[1]
        except Refused:
            heading = "(its report cannot be read: `orchestra show` names why)"
        note = f" ({event.evidence})" if event.evidence else ""
        by.setdefault(event.owner or "nobody (OPEN)", []).append(f"  {row} · {heading}{note}")
    lines = [line for owner, held in by.items() for line in (f"{owner}: {len(held)}", *held)]
    opened = sum(event.status == "OPEN" for event in rows.values())
    cli.emit(args, lines, f"{len(rows)} unclosed row(s): {opened} OPEN, {len(rows) - opened} ROUTED")
    return REMAINS
