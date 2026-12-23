---
applies: ["**", "!**/*.md"]
perspective: [code]
---

# security

Can a caller reach, read or change what it should not, or does a secret or a person's data leave?

1. Who may call each new or changed entry point, such as a route, a handler, a command, a job or a hook,
   and where is that checked? (FL2)
2. Is that check on the server's side of the boundary, before any read or write? (FL2)
3. Can an identifier in the request name another person's record? (FL2)
4. Does input reach a query, a shell, a path, a template or markup unescaped, or, as anything but data, a
   model that holds tools or private data? (C4)
5. Is the target of a redirect or a fetch, where it comes from input, checked against a list? (C4)
6. Does a secret reach a log, an error message, a response, a commit or the client's bundle? (FL3)
7. Does a response or a log carry more of a person's data than its reader needs? (FL2)
8. Does a request that changes state prove that it came from the application's own page? (FL2)
9. Does a new dependency, script or action run with no more rights than its job needs, at a pinned
   version? (FL2)
10. Does the licence of each new dependency allow the project's use of it? (C3)
11. Does a failure fall back to allowing? (FL2)
12. Is a limit on attempts or size enforced where the cost is paid? (FL2)
13. Where the change makes or keeps a password, a token or a session, is it made, kept and ended as its
    library or platform documents? (FL2)

Not its business: whether stored data stays consistent (`data`), whether a check can fail (`tests`), a
password in a page or a commit message (`words`).
