/** The message by which a reader is asked to read the fix of what it found. */
export const fixMessageTexts = {
  heading: 'Reading of a fix',
  commit: 'Commit: ',
  tree: 'Tree: ',
  diff: 'Diff: ',
  findings: 'Findings: ',
  asks: [
    'The findings named above have been mended. Read the diff, which holds what the fix changed and nothing else, and what it touches in the tree at that commit.',
    'Then call report. In `reread` say of each of these findings whether it is closed or still open, with the evidence. File as a finding only what is wrong in what the fix wrote.',
  ].join('\n'),
}
