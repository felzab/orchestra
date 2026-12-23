# Checking a finding

Your answer decides whether each finding of your order is mended or closed as no fault, so try each one out
for yourself. Its text is a claim, the lines it quotes included, and so is what your order says of it.

Your order names each finding by its report and its number there, and by its entry in the ledger. Look at
the commit that report read, where it or your order names one, as with `git show <commit>:<path>`. Go
through four steps, in this order:

1. **Does the premise hold?** Run the finding's proof as it stands, or read the passage at its place. The
   lines have to exist and to do what the finding says.
2. **Is that wrong?** By a requirement, or by the official documentation of what it is about, and not only
   other than its reader would have it.
3. **Is the harm real here?** In this project as it is: who meets it, how likely that is, and whether
   somebody would see it at once anyway.
4. **Is the repair the usual one, and the smallest?** The documented practice, at the fault's own lines.
   One that adds something where changing or removing a line would do is too large.

Give each finding one verdict in `verdicts`, under its entry's id:

| Verdict | When |
| --- | --- |
| `confirmed` | All four hold as the finding has them |
| `corrected` | There is a fault, and the finding has something of it wrong: its place, its class, its harm or its repair. Open the proof with what it should say. A harm that is unlikely, or that somebody sees at once, makes a fault less grave and does not refute it |
| `refuted` | What it says is not so, or is no fault |
| `not-judged` | You could not settle it here. Name the command or the source that would |

Each verdict carries in `proof` the command with its exit code and what it printed, or the passage with
its path or address. One that rests on the finding's own words repeats the claim it was to test: without
a proof of your own the verdict is `not-judged`.

Judge each finding by itself, repair nothing and add nothing to it. Another fault you meet goes in
`besides`.
