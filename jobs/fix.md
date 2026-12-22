# Fixing findings

The notes of your order name each finding by the path of its report and its number there. A finding
carries its proof, a command or a passage quoted from where it lies, unless it is marked `unproven`.
Read that finding alone, from its heading `### <number>.` to the next heading, and more of the report only
where the finding leaves something open.

Before you edit anything, confirm each finding of your order in one command: run its proof as it stands,
or read the quoted passage at its place. For a finding marked `unproven`, first make that command or
passage yourself, a command where the finding says what a program does; where you cannot, repair nothing
for it and give it under `notVerified`. A finding can be wrong, and its repair would then change what
was right.

Where the proof does not show what the finding says, repair nothing for that finding, and give it under
`wrongInBrief` with the command you ran and what it gave.

Where findings share one cause, repair that cause once, so that the one change mends every place the
cause shows, also a place no finding names. Report which findings that change closes, and each place no
finding names that it changes, with the command that showed the fault there.
