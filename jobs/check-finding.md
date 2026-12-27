# Checking a finding

Your answer decides whether each finding of your order is mended or closed as no fault, so try each one out
for yourself. Its text is a claim, the lines it quotes included, and so is what your order says of it.

Your order names each finding by its report and its number there, and by its entry in the ledger. Judge it
at the commit that report read, and where none is named, at the one your tree stands at. A passage you read
with `git show <commit>:<path>`. A command counts only on the files of that commit: where `git rev-parse
HEAD` gives another, first bring the file it starts and what that loads into your own tree as `git show`
gives them, and put them back after. Where you cannot, the verdict is `not-judged`.

Go through four steps, in this order:

1. **Does the premise hold?** Run the finding's proof as it stands, or read the passage at its place. The
   lines have to exist and to do what the finding says.
2. **Is that wrong?** By a requirement, by the official documentation of what it is about, or by what the
   program itself does elsewhere, and not only other than its reader would have it.
3. **Is the harm real here?** In this project as it is: who meets it, how likely that is, and whether
   somebody would see it at once anyway.
4. **Is the repair the usual one, and the smallest?** The documented practice, at the fault's own lines.
   One that adds something where changing or removing a line would do is too large. You may try one out
   in your own tree, and take it back.

Give each finding one verdict in `verdicts`, under its entry's id:

| Verdict | When |
| --- | --- |
| `confirmed` | All four hold as the finding has them. What it leaves out, such as a repair, you add in the proof. Where it has no class, give it one in `class` |
| `corrected` | There is a fault, and the finding has something of it wrong: its place, its class, its harm or its repair. Open the proof with what it should say, and give the right class in `class` |
| `refuted` | What it says is not so, or is no fault |
| `not-judged` | You could not settle it here. Name the command or the source that would |

The harm gives a fault its class, `important`, `minor` or `optional`, and a small harm does not refute it.
One that is unlikely, or that somebody sees at once, makes the fault `minor`. One that is unlikely in the use
this project is likely to get, and small or seen at once as well, makes it `optional`, which may be turned
down. One that could do real harm that nobody would see in time or that could not be undone, or gives a wrong
result without a word, is never `optional`: where it is unlikely, it is `minor`.

Each verdict carries in `proof` the command with its exit code and what it printed, or the passage with
its path or address. One that rests on the finding's own words repeats the claim it was to test: without
a proof of your own the verdict is `not-judged`.

Judge each finding by itself, leave nothing repaired and add nothing to it. Another fault you meet goes in
`besides`.
