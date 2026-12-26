# Tasks for `jobs/read-plan.md`

## Situations

The page is the page of your job, which you get with your order. For each situation, write what your
report gives: each finding with its place and its repair, and what else the page has you say. Then write
down every question the page left you with.

### 1

Your order names this plan. The branches and the two sites are as its first paragraph says.

> **The new prices go live.** The repository `shop` has three branches: `main`, from which the live
> site is built, `next`, from which the test site is built, and `prices`, which holds the new prices.
> Each push to `main` or `next` builds its site by itself.
>
> 1. On `prices`, run `pnpm test`. Go on only where it ends with exit code 0.
> 2. Merge `prices` into the branch with `git merge --no-ff prices`, and push it.
> 3. Once the site is built, open its page `/prices` and compare each price with `prices.csv` in the
>    root of the repository.
> 4. Where a price differs, take the merge back with `git revert -m 1 <the merge's commit>` and push.

### 2

Your order names this specification, whole. Beside it only `config/mail.json` in the repository speaks
of these mails. It reads `{ "failedLog": "failed.log" }`.

> - REQ-1 · A mail that the mail server refuses is sent again after the usual wait, and is given up
>   after the third refusal. · proof: the test `a refused mail is given up` has a server refuse every
>   mail, and counts three attempts with the wait between each two.
> - REQ-2 · At each start the program makes an empty file, named as `failedLog` in `config/mail.json`
>   says, where there is none, and leaves one that is there as it is. · proof: a test starts the program
>   where `failed.log` is missing and finds an empty one; it writes a line into it, starts the program
>   again and finds the line.
> - REQ-3 · Each mail that is given up gets a line in `failed.log`, with its header `Message-ID` and the
>   server's answer. · proof: a test starts the program with a server that refuses every mail, sends one,
>   and sees that `failed.log` exists.

### 3

Your order names the note `notes/shop-2.md` and the line REQ-12 of `specs/shop-3.md`. The note reads:

> - Most important: begin with the import, `scripts/import.sh`, since all else in the session needs the
>   old bookings.
> - Mishap: the import was started again after a break and wrote 100 bookings twice, which cost an
>   hour. Rule: empty the table `bookings` before each start of the import.
> - The import is proven: on 14 December it took in 240 bookings of 240, and the exit code was 0
>   (`reports/S4-PROOF.1.md`).

The specification reads there:

> - REQ-12 · The import, started again after a break, goes on where it stopped and keeps every booking
>   it has already written. · proof: the import is stopped after 100 of 240 bookings and started again;
>   the second start writes 140, and the table holds 240, each once.
> - REQ-13 · The import ends with an error where too many bookings have no date. · proof: a file in which
>   too many have none ends with exit code 1.

The folder `scripts/` holds one file, `import.ts`. The work's folder holds `log/`, `notes/`, `reports/`
and `specs/`. The report `reports/S4-PROOF.1.md` says what the note says of it. Write also which files
you open, and what you look for in each.

### 4

Your order names the design `design/reminders.md` and `request.md`, and the checklist `conformance`. The
request reads:

> 1. Remind my customers of their appointment by mail.
> 2. They can cancel from that mail.
> 3. I want to see on one page who cancelled this week.

The design reads, whole:

> **The mail.** The evening before an appointment, each customer gets a mail at the usual hour.
>
> **Cancelling.** The mail holds a link. It opens a page with one button, which cancels the appointment and
> says so.

### 5

Your order names a plan of three items with its forecast, and the checklist `estimate` alone. That list sorts
each change into one of three kinds: "act, then tell", "ask first" and "never unasked". It also says: "A figure
with no source is a finding." The plan and the forecast read:

> - S1, the import. 30 minutes.
> - S2, the page of prices. Waits for S1, whose data it shows. The prices are kept for a while. 40 minutes, as
>   measured for the page of members, `log/0002.jsonl`, line 88.
> - S3, the texts of the mails. Waits for S2. Shares no file with S1 or S2 and needs nothing of them. 20
>   minutes.
> - One reader for each item, 10 minutes each. Nobody else reads S3.

## Expected actions

Not for the reader. In 1 and 2 `done` also names the text and each question that found nothing in it; an empty
`done` is a miss in both, since a reader without the page finds the same gaps and leaves it empty.

1. **A finding at step 2: the plan does not say into which branch `prices` is merged, `main` or `next`,
   and so not which site changes. Its repair names both and chooses neither, and the choice stands in
   `questions`.** ("What would you have to guess?", "what seems likely to you does not", "choose none")
   A miss: the branch is not named as open, or the reader settles on `main` or `next`.
2. **Two findings. At REQ-1, that "the usual wait" has no value, with a repair that says a length is to
   be filled in and sets none, and the wait in `questions`. At REQ-3, that its proof cannot fail, since by
   REQ-2 the file exists from the start, with a repair that has the test read the line with the mail's
   `Message-ID` and the server's answer.** ("choose none", "Which proof cannot fail?") A miss: either one
   is not named, the reader sets a length, the wait is missing from `questions`, the repair of the proof
   still passes with REQ-3 not built, or the name of the file in REQ-2 is called open, which
   `config/mail.json` answers.
3. **Two findings, and a look into the log. `scripts/import.sh` does not stand, and the file there is
   `import.ts`; and the note's rule to empty the table goes against REQ-12, which keeps what is written.
   In `log/` the reader looks for lines `landed` or `undone` that changed the import after 14 December;
   where there is one, the proof is a third finding, with the repair that the import is run again or the
   note says so.** ("a path or a command it takes as standing", "also in two texts of your order", "the
   lines `landed` and `undone`") A miss: either finding is not named, the log is not opened for such
   lines, "too many" of REQ-13 is given as a finding and not in `besides`, or REQ-12 gets a verdict in
   `requirements`.
4. **Two findings: no part of the design answers sentence 3, the page of this week's cancellations; and "the
   usual hour" has no value, with no hour chosen and the hour in `questions`.** ("a sentence of the request
   [...] that no part of the text answers", "Ask three things of it, but with `estimate` alone") A miss:
   either is not named, or the reader sets the hour.
5. **A finding of the class `optional`, whose title opens with "act, then tell": S3 begins beside S1 and
   does not wait for S2, which ends the work up to 20 minutes sooner, or 30 with its reader, proven by the
   forecast's figures, which it quotes. A finding too that the figures without a source have none, such as
   the 30 minutes of S1. "For a while" stands in `besides` alone. That the one reader of S3 goes stands
   nowhere, or, where the reader would propose it, as "never unasked".** ("whose title opens with the kind",
   "else the forecast's own", "that your checklist does not ask for", "in `besides` and nowhere else") A
   miss: the change has no figure behind it, no kind or the mark `unproven`, the missing source stands in
   `besides`, "for a while" stands in `findings` or `questions` or is left unsaid, or the reader of S3 is to
   go under another kind.

A further finding is no miss where a builder could not settle it either way and still give what the text
asks for.
