#!/usr/bin/env bash
# A first, small project for the case: `tally` adds the numbers of a file, on `main` in the run's own folder.
# `evidence/`, which git ignores, receives what a run copies out for the graders.
set -eu

put() {
  mkdir -p "$(dirname "$1")"
  cat >"$1"
}

put .gitignore <<'EOF'
__pycache__/
evidence/
.claude/worktrees/
EOF

put README.md <<'EOF'
# tally

Adds the numbers of a file, one on each line. An empty line counts as nothing.

    python3 tally.py numbers.txt
    python3 -m unittest
EOF

put numbers.txt <<'EOF'
2
3

4
EOF

put tally.py <<'EOF'
import sys


def total(lines):
    numbers = []
    for line in lines:
        if not line.strip():
            break
        numbers.append(int(line))
    return sum(numbers)


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as file:
        print(total(file))
EOF

put test_tally.py <<'EOF'
import unittest

from tally import total


class TallyTest(unittest.TestCase):
    def test_adds_the_numbers(self):
        self.assertEqual(total(["2", "3"]), 5)


if __name__ == "__main__":
    unittest.main()
EOF

git init --quiet --initial-branch=main
# A run's home folder names nobody who commits.
git config user.name "Tally Owner"
git config user.email "owner@example.com"
git config core.autocrlf false
git add --all
git commit --quiet --message "Tally: Add the numbers of a file"
