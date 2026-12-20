/** The fixed words of an agent's order. A value given in backticks is a path or a name the agent types as it stands. */
export const briefTexts = {
  agent: (name: string) => `Agent: ${name}`,
  job: (job: string) => `Job: ${job}`,
  item: (id: string, title: string) => `Item: ${id} · ${title}`,
  round: (round: number) => `Round: ${String(round)}`,
  base: (branch: string, commit: string) => `Base: ${branch} at ${commit}`,

  pages: 'The pages you work by',
  places: 'Where you may write',
  writeHere: 'Change files only in these places:',
  writeNothing: 'You change no file.',
  treeUnmade: 'Your own tree: the folder you start in, a checkout of its own.',
  tree: (path: string) => `Your own tree: \`${path}\``,
  scratch: (path: string) => `Your scratch folder: \`${path}\``,
  scratchpad: (path: string) => `The session's scratchpad: \`${path}\``,
  drafts:
    'Write your draft of each of your paths into your scratch folder: the coordinator puts the judged draft in its place.',
  setUp: 'Read `set-up.txt` in the scratch folder named like the folder you work in.',

  requirements: 'Requirements',
  requirement: (id: string, statement: string, source: string, proof: string) =>
    `${id} · ${statement} · source: ${source} · proof: ${proof}`,
  premises: 'Premises',
  premise: (claim: string, source: string) => `${claim} · source: ${source}`,
  paths: 'Paths',
  checklists: 'Checklists',

  always: 'In every order',
  report: 'End with one call of `report`, once everything this order asks is done or only an answer is missing.',
  pageRule:
    'Where a command of this order breaks a rule of a page it names, run it in the form the page gives, and say in your report what you changed.',
  question:
    'Send a question to the coordinator with `SendMessage` to `main`, and say whether the rest of your work waits on the answer.',

  notes: 'Notes from the coordinator',
}
