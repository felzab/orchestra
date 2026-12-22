/** The fixed words of an agent's order. A value given in backticks is a path or a name the agent types as it stands. */
export const briefTexts = {
  agent: (name: string) => `Agent: ${name}`,
  job: (job: string) => `Job: ${job}`,
  item: (id: string, title: string) => `Item: ${id} · ${title}`,
  round: (round: number) => `Round: ${String(round)}`,
  /** That the coordinator asked for the strongest model. The order's first block alone holds it, where the dispatch reads it. */
  strongest: 'Model: strongest',
  /** The agent whose work this one takes up. The order's first block alone holds it, where `status` finds it. */
  succeeds: (name: string) => `Succeeds: ${name}`,
  base: (branch: string, commit: string) => `Base: ${branch} at ${commit}`,

  succession: 'The work you take up',
  /** The successor's first step, where both agents have a tree. These words are fixed by the specification. */
  mergeFirst: (branch: string) =>
    `First run \`git merge ${branch}\`. Where it fails, run \`git merge --abort\`, say so in your report and read the files on that branch.`,
  /** Each later merge, of a forerunner's branch after a newer one's, in the same words on a merge that fails. */
  mergeThen: (branch: string) =>
    `Then run \`git merge ${branch}\`. Where it fails, run \`git merge --abort\`, say so in your report and read the files on that branch.`,
  takeUp: (name: string) => `You take up the work of the agent ${name}, which no longer runs. What it left:`,
  earlierOrder: (path: string) => `Its order: \`${path}\``,
  earlierReport: (round: number, path: string) => `Its report of round ${String(round)}: \`${path}\``,
  earlierMessages: (path: string) => `Its messages: \`${path}\``,
  takenUpBefore: (path: string) => `An order that took up this work before, which carries its questions: \`${path}\``,
  earlierTree: (path: string) =>
    `Its tree, which stays as it is and may hold changes it never committed, which the merge does not bring: \`${path}\``,
  earlierBranch: (branch: string) => `Its branch: \`${branch}\``,
  /** `name` is an agent whose work the earlier agent took up, or one before that, and `successor` the agent that took it up. */
  forerunnerBranch: (name: string, successor: string, branch: string) =>
    `The branch of ${name}, whose work ${successor} took up: \`${branch}\``,
  forerunnerTree: (name: string, successor: string, path: string) =>
    `The tree of ${name}, whose work ${successor} took up, which may hold changes it never committed: \`${path}\``,
  reportedQuestions: (round: number) =>
    `The questions of its report of round ${String(round)}, each as it wrote it, in quotes, which its messages may have answered since:`,
  earlierQuestions: 'Its open questions, each as it wrote it, in quotes:',

  pages: 'The pages you work by',
  places: 'Where you may write',
  writeHere: 'Change files only in these places:',
  writeNothing: 'You change no file.',
  tree: 'Your own tree: the folder you start in, a checkout of its own.',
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

  always: 'How you work with this order',
  report: 'End with one call of `report`, once everything this order asks is done or only an answer is missing.',
  pageRule:
    'Where a command of this order breaks a rule of a page it names, run it in the form the page gives, and say in your report what you changed.',
  question:
    'Send a question to the coordinator with `SendMessage` to `main`, and say whether the rest of your work waits on the answer.',

  notes: 'Notes from the coordinator',
}

/** A text of the caller's, on one line in quotes, so that a line break in it cannot word a line of orchestra's own. */
const quoted = (words: string): string => JSON.stringify(words)

/** What the coordinator or the person reads where `brief` is called. */
export const briefCallTexts = {
  // A call that is refused
  noSession: (work: string): string =>
    `No session of the work "${work}" is open, and an order belongs to one. /orchestra:do begin work=${work} says ` +
    'how the next one opens.',
  unknownJob: (job: string, jobs: readonly string[]): string =>
    `There is no job ${quoted(job)}. The jobs are ${jobs.join(', ')}.`,
  unknownItem: (item: string): string => `The plan holds no item ${item}. /orchestra:do plan adds one.`,
  /** `name` is the caller's `after`. */
  unknownAfter: (name: string, work: string): string =>
    `No agent of the work "${work}" bears the name ${quoted(name)}, so "after" names nobody whose work could be taken ` +
    'up. /orchestra:status names the agents of the work.',
  /** `name` is the earlier agent's, and `successor` the agent of the order `path`, which takes its work up already. */
  succeeded: (name: string, path: string, successor: string): string =>
    `The order ${path} takes up the work of ${quoted(name)} already. If its agent has not started, make the Agent call ` +
    `that brief gave for it, with the name ${quoted(successor)}; once that agent has ended, name it in "after".`,
  /** `name` is an agent's whose record stands. */
  afterRuns: (name: string): string =>
    `The agent ${quoted(name)} still runs, and a successor takes up only the work of one that does not. Stop it first ` +
    "with Claude Code's TaskStop, or send it more work with SendMessage.",
  noPaths: (field: string, path: string, job: string): string =>
    `"${field}" names ${quoted(path)}, and an agent on the job "${job}" changes no file: give it no paths.`,
  /** `folder` is the work's. `brief` takes each form `plan` takes, and an absolute path inside the project too. */
  misplaced: (field: string, path: string, folder: string): string =>
    `"${field}" names ${quoted(path)}, which is not taken: a path is relative to the project's folder, opens with a ` +
    'plain name, never climbs out by ".." nor holds a part of dots and spaces alone, or is absolute inside the ' +
    `project's folder, or inside the work's own ${folder}/design/ or ${folder}/specs/.`,
  /** `check` is the name of the reason that could not be asked, and `told` the sentence on the fault. */
  unjudged: (check: string, told: string): string =>
    `The check "${check}" of the order broke, so no order was written. ${told}`,
  /** `value` is the entry's value in force, which only the person sets. */
  notStrongest: (job: string, value: string): string =>
    `The person's setting strongestModelFor reads "${value}", which does not let an agent on the job "${job}" run on ` +
    'the strongest model: brief it without "strongest".',

  // What it answers
  /** The `Agent` call follows it, as JSON. */
  briefed: (path: string): string => `The order stands in ${path}. Make this call of the tool Agent, as it stands:`,
  /** `name` is the earlier agent's, and `why` the sentence on what kept the close from being written. */
  unclosed: (id: string, name: string, why: string): string =>
    `The order carries the open question ${id} of ${name}, which stays open in the ledger all the same: ${why}`,
  ledgerLeft: "The work's ledger is no longer this conversation's to write.",
  /** How an open question of an earlier agent was closed, in its line of the ledger. */
  handedOn: "carried by the successor's order",
  /** The call's `description`, which Claude Code shows while the agent works. */
  description: (job: string, item: string): string => `${job} of ${item}`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const briefSteps = {
  readPlan: 'read the plan',
  readEarlier: 'read what the earlier agent left',
  askRefusals: 'ask the reasons for which an order is refused',
  maskTexts: 'take secrets out of the notes and the paths',
  placePaths: "place the paths in the project's folder",
  gather: 'gather what the order is rendered from',
  findChecklists: 'find the checklists of the order',
  findName: "find the agent's name",
  writeOrder: 'write the order',
}
