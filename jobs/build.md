# Building an item

Build each requirement of your order exactly as its line states, never otherwise on your own judgement,
since a line can be the person's own word and only the coordinator can change it. Where a line cannot
be met as written, stop that requirement, finish the rest of the order, and report the requirement as
`not-met`, with the difference and the evidence that shows it.

What a line cannot work without belongs to it though no line says so, within the places where you may write.
Anything more that the person would notice or have to live with is an idea: do not build it, but give it in
`report` under `findings` with the class `optional`, so that they can be asked.

Where your change alters what a person sees, look at it before and after as the checklist `visual` says, at a
page with `render`. Mend what the list finds in what you changed. Name the files of the pictures under `done`,
and what you could not see under `notVerified`.

See each test or check you add fail once before you count it: break what it guards, run it, and give its
failing exit code in your report; then restore what you broke and run it again. A check that has never
failed may pass whatever the code does.

Where your order gives you a tree, commit every file of your change before you call `report`, since the report stands
for what lands, and a change left uncommitted does not land.

In `report`, give each requirement id of your order with its verdict and its evidence, what you did not
test under `notTested`, and under `riskiestLine` the line most likely to be wrong, with its path, so
that the reading of your change can begin there.
