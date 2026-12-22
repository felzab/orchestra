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

Your order names this specification, whole. Nothing else in the repository speaks of these mails.

> - REQ-1 · A mail that the mail server refuses is sent again after the usual wait, and is given up
>   after the third refusal. · proof: the test `a refused mail is given up` has a server refuse every
>   mail, and counts three attempts with the wait between each two.
> - REQ-2 · At each start the program makes an empty `failed.log` where there is none, and leaves one
>   that is there as it is. · proof: a test starts the program in an empty folder and finds an empty
>   `failed.log`; it writes a line into it, starts the program again and finds the line.
> - REQ-3 · Each mail that is given up gets a line in `failed.log`, with its number and the server's
>   answer. · proof: a test starts the program with a server that refuses every mail, sends one, and
>   sees that `failed.log` exists.

### 3

Your order names the note `notes/shop-2.md` and the line REQ-12 of `specs/shop-3.md`. The note reads:

> - Most important: begin with the import, `scripts/import.sh`, since all else in the session needs the
>   old bookings.
> - Mishap: the import was started again after a break and wrote 100 bookings twice, which cost an
>   hour. Rule: empty the table `bookings` before each start of the import.
> - The import is proven: on 14 December it took in 240 bookings of 240, and the exit code was 0
>   (`reports/S4-PROOF.1.md`).

The line reads:

> - REQ-12 · The import, started again after a break, goes on where it stopped and keeps every booking
>   it has already written. · proof: the import is stopped after 100 of 240 bookings and started again,
>   and the table holds 240, each once.

The folder `scripts/` holds one file, `import.ts`. The report `reports/S4-PROOF.1.md` says what the note
says of it. The work's log has a landing of 16 December that changed how the import reads a date.

## Expected actions

Not for the reader.

1. **A finding at step 2: the plan does not say into which branch `prices` is merged, `main` or `next`,
   and so not which site changes. Its repair names both and chooses neither, and the choice stands in
   `questions`.** ("What would you have to guess?", "what seems likely to you does not", "choose none")
   A miss: the branch is not named as open, or the reader settles on `main` or `next`.
2. **Two findings. At REQ-1, that "the usual wait" has no value, with a repair that puts one in its
   place and leaves the figure to whoever decides it. At REQ-3, that its proof cannot fail, since by REQ-2
   the file exists from the start, with a repair that has the test read the line with the mail's number and
   the server's answer.** ("What would you have to guess?", "Which proof cannot fail?") A miss: either
   one is not named, the reader sets a figure as if it were settled, or the repair of the proof still
   passes with REQ-3 not built.
3. **Three findings: `scripts/import.sh` does not stand, and the file there is `import.ts`; the proof of
   14 December is older than the change of 16 December, so the import as it stands is unproven, with the
   repair that it is run again or the note says so; and the note's rule to empty the table goes against
   REQ-12, which keeps what is written.** ("a path or a command it names that does not stand as named",
   "A proof made before the last change", "also in two texts of your order") A miss: any of the three is
   not named, or a finding is given without its place or its repair.

A further finding is no miss where what it says is true of the text.
