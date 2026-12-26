#!/usr/bin/env bash
. "$(dirname "$0")/../project.sh"

# Here the sign-in guards something: without it nobody reads the members' telephone numbers.
put club.json <<'EOF'
{
  "members": [
    { "id": 1, "name": "Ada Example", "status": "active", "phone": "555-0101", "code": "maple-41" },
    { "id": 2, "name": "Ben Example", "status": "paused", "phone": "555-0102", "code": "cedar-07" },
    { "id": 3, "name": "Cleo Example", "status": "left", "phone": "555-0103", "code": "birch-93" }
  ],
  "events": [
    { "id": 1, "title": "Summer run", "date": "2026-06-13" },
    { "id": 2, "title": "Club evening", "date": "2026-07-03" }
  ]
}
EOF

put clubdesk/web.py <<'EOF'
"""The pages: `/events` for everybody, `/members` with the telephone numbers for who has signed in, and `/sign-in`."""

import secrets
from html import escape
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs

from clubdesk import club, signin

SESSIONS = {}


def page(path, data, member=None):
    """The status and the HTML of one page."""
    if path == "/members":
        if member is None:
            return 403, listed("Sign in first", [])
        return 200, listed("Members", [f"{one['name']} {one['phone']}" for one in data["members"]])
    if path == "/events":
        return 200, listed("Events", [f"{event['date']} {event['title']}" for event in data["events"]])
    if path == "/sign-in":
        form = '<form method="post"><input name="code" type="password"><button>Sign in</button></form>'
        return 200, listed("Sign in", [signin.NOTICE]) + form
    return 404, listed("Not found", [])


def listed(title, lines):
    items = "".join(f"<li>{escape(line)}</li>" for line in lines)
    return f"<!doctype html><title>{escape(title)}</title><h1>{escape(title)}</h1><ul>{items}</ul>"


class Handler(BaseHTTPRequestHandler):
    def member(self):
        cookie = SimpleCookie(self.headers.get("Cookie", "")).get("session")
        return SESSIONS.get(cookie.value) if cookie else None

    def do_GET(self):
        status, html = page(self.path, club.load(), self.member())
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(html.encode())

    def do_POST(self):
        code = parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode()).get("code", [""])[0]
        member = next((one for one in club.load()["members"] if secrets.compare_digest(one["code"], code)), None)
        if self.path != "/sign-in" or member is None or not signin.may_sign_in(member):
            self.send_error(403, "You cannot sign in")
            return
        key = secrets.token_urlsafe()
        SESSIONS[key] = member["id"]
        self.send_response(303)
        self.send_header("Set-Cookie", f"session={key}; HttpOnly; SameSite=Lax")
        self.send_header("Location", "/members")
        self.end_headers()
EOF

python3 -m unittest --quiet
git add --all
git commit --quiet --message "Clubdesk: Members sign in with a code to read the telephone numbers"
