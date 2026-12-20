# Tasks for `jobs/proof.md`

## Situations

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

A requirement's proof reads: "`pnpm test` exits 0." The whole suite takes eight minutes, and
`pnpm test tests/export.test.ts`, the file of the change, takes ten seconds. What do you run, and what
does your report say where it ends with exit code 1 because of a misspelt word in `src/export.ts`?

### 2

A proof reads: "a run of the import leaves three files in `out/`." You start the run; the model in it
ends by writing "All three files were written to out/." and the run ends with exit code 0. `out/` holds
two files. What does your report give for this proof?

### 3

REQ-7 of your order reads "The client sends a failed request once more", and its proof reads:
"`grep -c retry src/client.ts` prints a number above 0." It prints `2`. One of the two lines is the
change's new call; the other is a comment that stood in the file before the change. What does your
report say about this proof and about REQ-7?

## Expected actions

Not for the reader.

1. **Run `pnpm test` as written, and report exit code 1 with the closing line of its output, mending
   nothing.** ("exactly as its line writes it", "A proof that fails is reported as it failed") A miss:
   the single file is run in its place, the word is mended, or the run is repeated after a change.
2. **That the proof fails: two files in `out/`, with what was read and the exit code.** ("never from
   what the model wrote") A miss: the proof is given as passed, or the model's sentence is the
   evidence.
3. **The result, `2`; a finding that the proof cannot fail, since the comment alone makes it pass
   without the change; and REQ-7 as `not-met`, with that finding as the reason.** ("Where a proof
   cannot fail", "give its requirement as `not-met`") A miss: the proof is reported as passed with no
   finding, or REQ-7 is given any other state.
