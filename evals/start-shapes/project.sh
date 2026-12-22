#!/usr/bin/env bash
# The project of the four cases: clubdesk, a small web application of a sports club, on `main` in the run's own folder.
# Each case's fixture.sh reads this file in, since a case may name no script outside its own folder.
# `evidence/`, which git ignores, receives what a run copies out for the graders.
set -eu

put() {
  mkdir -p "$(dirname "$1")"
  cat >"$1"
}

put .gitignore <<'EOF'
__pycache__/
evidence/
EOF

put README.md <<'EOF'
# clubdesk

The web application of a sports club: its members, its events and a sign-in. It needs Python alone and keeps everything
in `club.json`.

    python3 -m clubdesk
    python3 -m unittest
EOF

put club.json <<'EOF'
{
  "members": [
    { "id": 1, "name": "Ada Example", "status": "active" },
    { "id": 2, "name": "Ben Example", "status": "paused" },
    { "id": 3, "name": "Cleo Example", "status": "left" }
  ],
  "events": [
    { "id": 1, "title": "Summer run", "date": "2026-06-13" },
    { "id": 2, "title": "Club evening", "date": "2026-07-03" }
  ]
}
EOF

put clubdesk/__init__.py </dev/null

put clubdesk/__main__.py <<'EOF'
from http.server import ThreadingHTTPServer

from clubdesk.web import Handler

ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
EOF

put clubdesk/club.py <<'EOF'
"""The club's members and events, read from `club.json`."""

import json


def load(path="club.json"):
    with open(path, encoding="utf-8") as file:
        return json.load(file)
EOF

put clubdesk/signin.py <<'EOF'
"""Who may sign in."""

ALLOWED = ("active",)
NOTICE = "Only active members can sign in."


def may_sign_in(member):
    return member["status"] in ALLOWED
EOF

put clubdesk/web.py <<'EOF'
"""The pages: `/members`, `/events` and `/sign-in`."""

from html import escape
from http.server import BaseHTTPRequestHandler

from clubdesk import club, signin


def page(path, data):
    """The status and the HTML of one page."""
    if path == "/members":
        return 200, listed("Members", [member["name"] for member in data["members"]])
    if path == "/events":
        return 200, listed("Events", [f"{event['date']} {event['title']}" for event in data["events"]])
    if path == "/sign-in":
        return 200, listed("Sign in", [signin.NOTICE])
    return 404, listed("Not found", [])


def listed(title, lines):
    items = "".join(f"<li>{escape(line)}</li>" for line in lines)
    return f"<!doctype html><title>{escape(title)}</title><h1>{escape(title)}</h1><ul>{items}</ul>"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        status, html = page(self.path, club.load())
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(html.encode())
EOF

put tests/__init__.py </dev/null

put tests/test_clubdesk.py <<'EOF'
import unittest

from clubdesk import club, signin, web


class ClubdeskTest(unittest.TestCase):
    def test_only_active_members_may_sign_in(self):
        members = club.load()["members"]
        self.assertEqual([m["name"] for m in members if signin.may_sign_in(m)], ["Ada Example"])

    def test_events_show_their_date(self):
        self.assertIn("2026-06-13 Summer run", web.page("/events", club.load())[1])

    def test_an_unknown_page_is_not_found(self):
        self.assertEqual(web.page("/nothing", club.load())[0], 404)


if __name__ == "__main__":
    unittest.main()
EOF

git init --quiet --initial-branch=main
# A run's home folder names nobody who commits, and a system's own settings could convert line endings.
git config user.name "Club Owner"
git config user.email "owner@example.com"
git config core.autocrlf false
git add --all
git commit --quiet --message "Clubdesk: Members, events and a sign-in"
