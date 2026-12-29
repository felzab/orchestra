// What `end` says.

export const endTexts = {
  noWork: 'This conversation holds no open work, so nothing ends.',
  stillChecking:
    'An agent is still checking this work, or waits for a command of its own. Wait for its answer, then call end again. A server that it left running is stopped with TaskStop.',
  takenOver: 'Another conversation went on with this work, so nothing ends here.',
  ended: (name: string): string => `The work "${name}" has ended.`,
  notChecked: 'Nobody has checked it: say so in the first line of the closing message.',
  checked: (count: number, commit: string | null): string =>
    `${count === 1 ? 'One fresh agent' : `${String(count)} fresh agents`} checked it${commit === null ? '' : `, last at the commit ${commit}`}.`,
  loose: (files: readonly string[]): string =>
    `In no commit: ${files.slice(0, 10).join(', ')}${files.length > 10 ? ` and ${String(files.length - 10)} more` : ''}.`,
  stage: (name: string): string => `The next stage begins with open and "${name}" in work.`,
}
