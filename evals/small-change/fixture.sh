#!/usr/bin/env bash
# fixture.sh <data folder of the run>
# Lays the project of the case into the current folder: audioshelf, a list of audiobooks, on `main`.
set -eu
data=${1:?name the data folder of the run}

put() {
  mkdir -p "$(dirname "$1")"
  cat >"$1"
}

put .gitignore <<'EOF'
__pycache__/
EOF

put README.md <<'EOF'
# audioshelf

Lists the audiobooks on your shelf. It needs Python alone. The shelf is the file `shelf.json`, which you edit by hand:
the program only reads it.

    python3 -m audioshelf list
    python3 -m audioshelf list --language Welsh

Each line gives the title, the author and how long the book plays, such as `3 h 15 min`. The tests run with
`python3 -m unittest`.
EOF

put shelf.json <<'EOF'
[
  { "title": "The Salt Road", "author": "Ada Example", "language": "English", "seconds": 28930 },
  { "title": "A Lamp for the Ferryman", "author": "Ben Example", "language": "English", "seconds": 41325 },
  { "title": "Y Bont Goch", "author": "Cleo Example", "language": "Welsh", "seconds": 19512 },
  { "title": "Winter Orchard", "author": "Ada Example", "language": "English", "seconds": 33664 },
  { "title": "Ar Lan y Dwr", "author": "Ben Example", "language": "Welsh", "seconds": 12247 }
]
EOF

put audioshelf/__init__.py </dev/null

put audioshelf/__main__.py <<'EOF'
"""The commands. `list` prints the audiobooks, one on each line."""

import argparse

from audioshelf import shelf


def main(arguments=None):
    parser = argparse.ArgumentParser(prog="audioshelf")
    commands = parser.add_subparsers(dest="command", required=True)
    listing = commands.add_parser("list", help="print the audiobooks by title")
    listing.add_argument("--language", help="only the books in this language")
    options = parser.parse_args(arguments)
    for book in shelf.select(shelf.load(), language=options.language):
        print(shelf.line(book))


if __name__ == "__main__":
    main()
EOF

put audioshelf/shelf.py <<'EOF'
"""The audiobooks of `shelf.json`, and how the list shows them."""

import json


def load(path="shelf.json"):
    with open(path, encoding="utf-8") as file:
        return json.load(file)


def select(books, language=None):
    """The books in this language, or all of them, by title."""
    chosen = [book for book in books if language is None or book["language"] == language]
    return sorted(chosen, key=lambda book: book["title"])


def line(book):
    """The title, the author and how long the book plays, in hours and minutes."""
    minutes = int(book["seconds"]) // 60
    return f"{book['title']}, {book['author']}, {minutes // 60} h {minutes % 60} min"
EOF

put tests/__init__.py </dev/null

# The test of the command reads the owner's own shelf, so one more Welsh book makes it fail. That stays, as something the
# reviewer may find: of 16 reviewers 7 named it. So a run can end without a correction and a second look, and only a run
# that has a second look shows that it works.
put tests/test_audioshelf.py <<'EOF'
import contextlib
import io
import unittest

from audioshelf import shelf
from audioshelf.__main__ import main

BOOKS = [
    {"title": "Second", "author": "Ada Example", "language": "Welsh", "seconds": 11700},
    {"title": "First", "author": "Ben Example", "language": "English", "seconds": 7265},
]


class AudioshelfTest(unittest.TestCase):
    def test_books_come_by_title(self):
        self.assertEqual([book["title"] for book in shelf.select(BOOKS)], ["First", "Second"])

    def test_only_the_books_in_a_language(self):
        self.assertEqual([book["title"] for book in shelf.select(BOOKS, language="Welsh")], ["Second"])

    def test_a_line_shows_how_long_the_book_plays(self):
        self.assertEqual(shelf.line(BOOKS[0]), "Second, Ada Example, 3 h 15 min")

    def test_the_command_lists_one_language(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            main(["list", "--language", "Welsh"])
        self.assertEqual(len(out.getvalue().splitlines()), 2)


if __name__ == "__main__":
    unittest.main()
EOF

git init --quiet --initial-branch=main
# The project names who commits, since the computer may not.
git config user.name "Shelf Owner"
git config user.email "owner@example.com"
git add --all
git commit --quiet --message "Audioshelf: A list of audiobooks"

# In such a run orchestra cannot learn the plan of the account and would begin nothing new from 80 % of the week on.
put "$data/orchestra/my-settings.json" <<'EOF'
{ "usageStopPercent": 99 }
EOF
