"""`ask` and `rule`: a question queued for the owner with its options, and the owner's ruling on it.

A question is queued rather than asked in the session while nobody may be there to answer it, so it
never parks the fleet; the owner rules on it later, and the ruling keeps the owner's own words under
the programme's next ruling number. `ask` with no question lists the open ones, as the owner's
return reads them. A question asked again with `--supersedes N` closes question N unruled, so one
answer is never recorded on both; where N is ruled already, its ruling is marked replaced by the new
question's, so no reader of the rulings takes it as standing. `--supersedes` repeats for each question
replaced; `rule N --supersedes M` marks M's ruling replaced by N's, with N's words when N is ruled in
the same call, or with none once N holds its ruling.
"""

from __future__ import annotations

import argparse
import dataclasses
from pathlib import Path

from orchestra import DONE, REMAINS, Refused, cli, log, model, store


def add(verb: str, parser: argparse.ArgumentParser) -> None:
    if verb == "ask":
        parser.add_argument("question", nargs="?", help="the question, readable alone; none lists the open ones")
        parser.add_argument(
            "--option",
            action="append",
            default=[],
            metavar='"<label>: <consequence>"',
            help="one answer the owner can give and what follows from it; repeat for each",
        )
        parser.add_argument("--recommend", type=int, metavar="N", help="the option recommended, counted from 1")
        parser.add_argument(
            "--supersedes",
            type=int,
            action="append",
            default=[],
            metavar="ID",
            help="the question this one asks again: an open one is closed and takes no ruling, a ruled one's ruling is"
            " marked replaced by this one's; repeat for each",
        )
    else:
        parser.add_argument("ask", type=int, metavar="ID", help="the question's number, as `orchestra ask` lists it")
        # Python 3.11's argparse ends a `*` positional at the first option, so there the words go before `--supersedes`.
        parser.add_argument(
            "words",
            nargs="*",
            help="the owner's ruling in the owner's own words, or - to read stdin; none where --supersedes marks a"
            " ruling already given",
        )
        parser.add_argument(
            "--supersedes",
            type=int,
            action="append",
            default=[],
            metavar="ID",
            help="a question whose ruling this question's ruling replaces whole; repeat for each",
        )


def open_questions(state: Path) -> list[model.Ruling]:
    """Every question of the programme with no ruling yet, oldest first."""
    return [held for held in model.read_rulings(state).values() if held.open]


def shown(question: model.Ruling) -> list[str]:
    """A question as printed lines: its number and words, then each option, the recommended one marked."""
    lines = [f"question {question.ask}, asked {question.asked[:16].replace('T', ' ')}: {question.question}"]
    for k, option in enumerate(question.options, 1):
        lines.append(f"  {k}. {option}" + (" (recommended)" if k == question.recommend else ""))
    return lines


def run(args: argparse.Namespace) -> int:
    state = store.state_dir()
    if args.verb == "rule":
        return _rule(args, state)
    if args.question is None:
        if args.option or args.recommend is not None or args.supersedes:
            raise Refused("--option, --recommend and --supersedes belong to a question: give the question first")
        waiting = open_questions(state)
        lines = [line for question in waiting for line in shown(question)]
        summary = (
            f'{len(waiting)} question(s) open: `orchestra rule ID "<the owner\'s words>"` records each ruling'
            if waiting
            else "no question is open"
        )
        cli.emit(args, lines, summary)
        return REMAINS if waiting else DONE
    return _ask(args, state)


def _ask(args: argparse.Namespace, state: Path) -> int:
    question = cli.one_line(str(args.question))
    if not question:
        raise Refused("a question needs words")
    options: list[str] = []
    for given in args.option:
        label, colon, consequence = str(given).partition(":")
        # Each option carries what follows from it, so the owner chooses between outcomes, not labels.
        if not (colon and label.strip() and consequence.strip()):
            raise Refused(f'`--option {given}` needs a label and its consequence: "<label>: <consequence>"')
        options.append(f"{label.strip()}: {consequence.strip()}")
    recommend: int | None = args.recommend
    if recommend is not None and not 1 <= recommend <= len(options):
        raise Refused(f"--recommend {recommend} names no option: give 1 to {len(options)}, counted in the order given")
    session = model.read_session(state)
    # The rulings file belongs to the programme, beside the sessions, so no state write checks the lease for it.
    store.check_lease(state)

    def append(held: dict[int, model.Ruling]) -> list[model.Ruling]:
        number = max(held, default=0) + 1
        made = model.Ruling(number, question, session.session, tuple(options), recommend)
        return [*_replace(held, args.supersedes, number), made]

    *replaced, asked = model.write_rulings(state, append)
    again = _superseding(replaced, session.session)
    log.record(state, "ask", f"question {asked.ask}{again}: {question}")
    cli.emit(args, shown(asked)[1:], f"queued question {asked.ask}{again}: {question}")
    return DONE


def _replace(held: dict[int, model.Ruling], olds: list[int], by: int) -> list[model.Ruling]:
    """Each question of `olds` marked replaced by question `by`, refused whole before anything is written."""
    replaced: list[model.Ruling] = []
    # A repeated id marks its question once.
    for old in dict.fromkeys(olds):
        if old not in held:
            raise Refused(
                f"--supersedes {old} names no question in this programme: `orchestra ask` lists the open ones"
            )
        if old == by:
            raise Refused(f"`--supersedes {old}` names the question itself: name the one whose ruling it replaces")
        # A ruled question may be replaced too, so the ruling it held is marked as replaced.
        if (later := held[old].superseded_by) is not None:
            # The mark, which nothing clears, says all it can; the ruling that replaced it may be replaced in turn by
            # a later one: a new question's, a ruling given in this call, or one given after it.
            given = held[by].number if by in held else None
            standing = held[later].number if later in held else None
            if by not in held or (standing is not None and (given is None or standing < given)):
                then = f"`--supersedes {later}` replaces the latest"
            else:
                then = f"drop `--supersedes {old}`" + (", which has nothing left to do" if later == by else "")
            raise Refused(
                f"question {old} is marked replaced by question {later} already, which nothing clears: {then}"
            )
        replaced.append(dataclasses.replace(held[old], superseded_by=by))
    return replaced


def _superseding(replaced: list[model.Ruling], session: str) -> str:
    """The summary's words for the questions marked replaced, each with its ruling where it had one."""
    # The programme's questions interleave across its sessions, so one another session asked is named as that
    # session's, though not refused: a successor session may ask its predecessor's ruling again.
    return "".join(
        ", superseding "
        + (f"session {old.session}'s " if old.session != session else "")
        + f"question {old.ask}"
        + (f" and its ruling {old.number}" if old.number is not None else "")
        for old in replaced
    )


def _rule(args: argparse.Namespace, state: Path) -> int:
    text = cli.given(args.words).strip()
    if not text and not args.supersedes:
        raise Refused("a ruling needs the owner's words: give them as arguments, or `-` and the words on stdin")
    session = model.read_session(state)
    store.check_lease(state)
    # The question as the edit read it, since a call with no words writes no line of its own.
    found: list[model.Ruling] = []

    def record(held: dict[int, model.Ruling]) -> list[model.Ruling]:
        if args.ask not in held:
            raise Refused(f"no question {args.ask} in this programme: `orchestra ask` lists the open ones")
        asked = held[args.ask]
        if (later := asked.superseded_by) is not None:
            # Only a question asked again stands unruled; one ruled stands for this one, by `rule --supersedes` or not.
            if (standing := held[later].number if later in held else None) is None:
                raise Refused(f"question {args.ask} was asked again as question {later}: rule on that one")
            if text:
                then = f"a changed ruling is a new question, asked with `--supersedes {later}`"
            elif set(args.supersedes) <= {later, args.ask}:
                then = "nothing is left to do"
            else:
                # A question the call names besides stays unmarked, and the ruling that stands is the one to mark it.
                then = f"a replaced ruling replaces none, so name question {later} in its place"
            raise Refused(
                f"question {args.ask} is marked replaced by question {later}'s ruling {standing} already, which nothing"
                f" clears: {then}"
            )
        if not text:
            # Only a ruling already given can be found to replace another; an unruled one takes the owner's words.
            if asked.number is None:
                raise Refused(f"question {args.ask} has no ruling yet: give the owner's words")
            # Rulings are numbered in order, so the replacing one is the later: a later one named is a swapped call,
            # which would mark the standing ruling replaced with no way back.
            for old in args.supersedes:
                # A question already replaced gets `_replace`'s refusal, which names its mark, since the advice below
                # would meet that refusal itself.
                if (
                    old in held
                    and (number := held[old].number) is not None
                    and number > asked.number
                    and held[old].superseded_by is None
                ):
                    raise Refused(
                        f"question {old}'s ruling {number} is later than question {args.ask}'s ruling {asked.number},"
                        f" and a ruling replaces only an earlier one: `orchestra rule {old} --supersedes {args.ask}`"
                        " marks the earlier replaced"
                    )
            found.append(asked)
            return _replace(held, args.supersedes, args.ask)
        if asked.number is not None:
            # The owner's words often end a sentence already, so they take no second stop.
            words = asked.words or ""
            stop = "" if words.endswith((".", "!", "?")) else "."
            raise Refused(
                f"question {args.ask} has ruling {asked.number} already: {words}{stop}"
                f" A changed ruling is a new question, asked with `--supersedes {args.ask}`, and its own ruling"
            )
        number = model.next_ruling(state, held)
        ruled = dataclasses.replace(asked, number=number, words=text, date=model.now())
        found.append(ruled)
        return [ruled, *_replace(held, args.supersedes, args.ask)]

    written = model.write_rulings(state, record)
    (ruled,) = found
    replaced = written[1:] if text else written
    said = f"ruling {ruled.number} on question {ruled.ask}{_superseding(replaced, session.session)}"
    if text:
        said += f": {cli.one_line(text)}"
    log.record(state, "rule", said)
    cli.emit(args, [], said)
    return DONE
