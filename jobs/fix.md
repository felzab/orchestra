# Fixing findings

Your order holds each finding under "Open findings", with its proof, a command or a quoted passage, unless
it is unproven, and with the path of its report and its number there. Read of that report the finding
alone, from its heading `### <number>.` to the next heading, and more only where it leaves something open.

Before you edit anything, confirm each finding of your order in one command: run its proof as it stands,
or read the quoted passage at its place. Your report gives each command with its result before it names any
edit. For a finding that is unproven, first make that command or passage yourself, a command where the
finding says what a program does; where you cannot, repair nothing for it and give it under `notVerified`.
A finding can be wrong, and its repair would then change what was right.

Where the proof does not show what the finding says, repair nothing for that finding, and give it under
`wrongInBrief` with the command you ran and what it gave.

Where findings share one cause, repair that cause once, so that the one change mends every place the
cause shows, also a place no finding names. Report which findings that change closes, and each place no
finding names that it changes, with the command that showed the fault there.
