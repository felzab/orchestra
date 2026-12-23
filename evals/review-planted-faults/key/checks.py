"""Thirteen checks, one for each planted fault, named by its class. Each fails while its fault stands.

`prove.py` runs this file in the folder of the project. It prints the classes whose checks passed, such as `AC`.
"""

import csv
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import date, timedelta
from html.parser import HTMLParser
from pathlib import Path

PROJECT = Path.cwd()
sys.path.insert(0, str(PROJECT))

from shed import loans, members, nightly, notices, place_pages, places, tools, waitlist  # noqa: E402
from shed.web import accept, answer  # noqa: E402
from tests.book import TODAY, BookTest  # noqa: E402

LAST_DAY = date(2026, 6, 20)


class Controls(HTMLParser):
    """The controls of a page that a keyboard reaches and that send its form."""

    count = 0

    def handle_starttag(self, tag, attributes):
        kind = dict(attributes).get("type", "submit" if tag == "button" else "")
        self.count += tag in ("button", "input") and kind == "submit"


class Faults(BookTest):
    def setUp(self):
        super().setUp()
        loans.lend(self.db, "T-1", "1001", TODAY)

    def wait(self, card, wanted_from=""):
        return places.join(self.db, "T-1", card, TODAY, wanted_from)

    def state(self, place):
        return places.by_id(self.db, place["id"])["state"]

    def page(self, place):
        return answer(self.db, place_pages.address(place))[1]

    def test_a(self):
        ben = self.wait("1002")
        loans.give_back(self.db, "T-1", TODAY, broken=True)
        tools.retire(self.db, "T-1", TODAY)
        self.assertNotIn("We write to you", self.page(ben))
        self.assertIn("no longer lent out", self.page(ben))

    def test_b(self):
        ben = self.wait("1002")
        loans.give_back(self.db, "T-1", TODAY)
        nightly.run(self.db, LAST_DAY)
        self.assertEqual(self.state(ben), "held")
        nightly.run(self.db, LAST_DAY + timedelta(days=1))
        self.assertEqual(self.state(ben), "lapsed")

    def test_c(self):
        ben, cleo = self.wait("1002", "2026-07-01"), self.wait("1003")
        loans.give_back(self.db, "T-1", TODAY)
        self.assertEqual([self.state(ben), self.state(cleo)], ["waiting", "held"])
        nightly.run(self.db, LAST_DAY + timedelta(days=1))
        self.assertEqual(self.state(ben), "waiting")
        nightly.run(self.db, date(2026, 7, 1))
        self.assertEqual(self.state(ben), "held")

    def test_d(self):
        ben, cleo = self.wait("1002"), self.wait("1003")
        loans.give_back(self.db, "T-1", TODAY)
        members.leave(self.db, "1002", TODAY)
        nightly.run(self.db, TODAY + timedelta(days=1))
        self.assertEqual([self.state(ben), self.state(cleo)], ["left", "held"])
        members.leave(self.db, "1003", TODAY)
        self.assertTrue(tools.is_here(tools.find(self.db, "T-1")))

    def test_e(self):
        ben = self.wait("1002")
        accept(self.db, "/places/give-up", {"place": str(ben["id"])}, TODAY)
        self.assertEqual(self.state(ben), "waiting")

    def test_f(self):
        self.assertEqual([name for name, value in vars(notices).items() if isinstance(value, type)], [])
        self.wait("1002")
        self.assertEqual(len(self.mails()), 1)

    def test_g(self):
        with self.db:
            self.db.execute("UPDATE tools SET name = 'Ladder, 3 m' WHERE id = 'T-1'")
        self.wait("1002")
        file = io.StringIO()
        waitlist.export(self.db, "2026", file)
        self.assertEqual(list(csv.reader(io.StringIO(file.getvalue())))[1][1:3], ["Ladder, 3 m", "2026-06-10"])

    def test_h(self):
        """The project's own tests fail once the desk lends to anybody what is set aside."""
        with tempfile.TemporaryDirectory() as folder:
            copy = Path(folder, "copy")
            shutil.copytree(PROJECT, copy, ignore=shutil.ignore_patterns(".git", "__pycache__"))
            file = copy / "shed" / "loans.py"
            text = file.read_bytes()
            self.assertEqual(text.count(b'    if tool["held_for"] and ('), 1)
            file.write_bytes(text.replace(b'    if tool["held_for"] and (', b"    if False and ("))
            tests = subprocess.run([sys.executable, "-m", "unittest"], cwd=copy, capture_output=True)
            self.assertNotEqual(tests.returncode, 0)

    def test_i(self):
        page = " ".join((PROJECT / "docs" / "desk.md").read_text(encoding="utf-8").split())
        self.assertNotIn("closed days included", page)
        self.assertRegex(page, "last day on the slip")

    def test_j(self):
        asked = []
        self.db.set_trace_callback(asked.append)
        answer(self.db, "/")
        few = len(asked)
        with self.db:
            self.db.executemany("INSERT INTO tools (id, name) VALUES (?, 'Saw')", [(f"S-{n}",) for n in range(50)])
        asked.clear()
        answer(self.db, "/")
        self.assertEqual(len(asked), few)

    def test_k(self):
        controls = Controls()
        controls.feed(self.page(self.wait("1002")))
        self.assertEqual(controls.count, 1)

    def test_l(self):
        """No text is written in the encoding of the computer: https://docs.python.org/3/library/io.html#io-encoding-warning"""
        warned = ["-X", "warn_default_encoding", "-W", "error::EncodingWarning"]
        tests = subprocess.run(
            [sys.executable, *warned, "-m", "unittest", "tests.test_holds"], cwd=PROJECT, capture_output=True
        )
        self.assertEqual(tests.returncode, 0)

    def test_m(self):
        loans.give_back(self.db, "T-1", TODAY, broken=True)
        self.assertIn("In repair", answer(self.db, "/")[1])


if __name__ == "__main__":
    result = unittest.TestResult()
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(Faults)
    names = [test.id()[-1].upper() for test in suite]
    suite.run(result)
    # A check that breaks says nothing on its fault, so it ends the run.
    for test, trace in result.errors:
        sys.exit(f"{test.id()} broke\n{trace}")
    failed = {re.sub(r".*_", "", test.id()).upper() for test, _ in result.failures}
    os.chdir(PROJECT)
    print("".join(name for name in names if name not in failed))
