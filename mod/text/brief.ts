/** Claude Code refuses Git there with the whole call it stands in, which can hold the first look at the order too. */
const lookInto =
  'Claude Code lets you run Git in your own tree alone, so look into this one with `ls`, with `diff -rq --exclude=.git` or by reading its files'

/** The fixed words of an agent's order. A value given in backticks is a path or a name the agent types as it stands. */
export const briefTexts = {
  agent: (name: string) => `Agent: ${name}`,
  job: (job: string) => `Job: ${job}`,
  item: (id: string, title: string) => `Item: ${id} · ${title}`,
  /** The agent whose work this one takes up. The order's first block alone holds it, where `status` finds it. */
  succeeds: (name: string) => `Succeeds: ${name}`,
  base: (branch: string, commit: string) => `Base: ${branch} at ${commit}`,
  /** `stage` names the stage of the review and its number, as its folder does. */
  stage: (stage: string) => `Stage: ${stage}`,
  /** The commit a reader reads. */
  reads: (commit: string) => `Reads: ${commit}`,
  /** The findings a writer mends, by their ids in the ledger. */
  mends: (ids: string) => `Findings: ${ids}`,

  succession: 'The work you take up',
  /** The successor's first step, where both agents have a tree. These words are fixed by the specification. */
  mergeFirst: (branch: string) => `First run \`git merge ${branch}\`.`,
  /** Each later merge, of a forerunner's branch after a newer one's. */
  mergeThen: (branch: string) => `Then run \`git merge ${branch}\`.`,
  takeUp: (name: string) => `You take up the work of the agent ${name}, which no longer runs. What it left:`,
  /** For whoever reads a fix in place of the one who found the faults. Its reports follow. */
  readFor: (name: string): string =>
    `You read a repair in place of the agent ${name}, and nothing else of its work is yours. The coordinator's words below ` +
    'say what to read and what to answer. To look things up in, not to read whole:',
  /** Behind what a reader left, for whoever reads the same in its place. */
  sameReading:
    'You make the same reading. Its order names the tree and the files to read and asks questions that this one does not ' +
    'repeat: read it first, and answer them in your report as if they stood here.',
  earlierOrder: (path: string) => `Its order: \`${path}\``,
  earlierReport: (round: number, path: string) => `Its report of round ${String(round)}: \`${path}\``,
  earlierMessages: (path: string) => `Its messages: \`${path}\``,
  earlierTree: (path: string) =>
    `Its tree, which stays as it is and may hold changes it never committed, which the merge does not bring: \`${path}\`. ${lookInto}`,
  earlierBranch: (branch: string) => `Its branch: \`${branch}\``,
  /** `name` is an agent whose work the earlier agent took up, or one before that, and `successor` the agent that took it up. */
  forerunnerBranch: (name: string, successor: string, branch: string) =>
    `The branch of ${name}, whose work ${successor} took up: \`${branch}\``,
  forerunnerTree: (name: string, successor: string, path: string) =>
    `The tree of ${name}, whose work ${successor} took up, which may hold changes it never committed: \`${path}\`. ${lookInto}`,
  reportedQuestions: (round: number) =>
    `The questions of its report of round ${String(round)}, each as it wrote it, in quotes, which its messages may have answered since:`,
  earlierQuestions: 'Its open questions, each as it wrote it, in quotes:',

  pages: 'The pages you work by',
  places: 'Where you may write',
  writeHere: 'Change files only in these places:',
  writeNothing: 'You change no file.',
  /** A command that writes into the scratch folder can wait for the person, so what it makes for a moment stays in the tree. */
  tree:
    'Your own tree: the folder you start in, a checkout of its own. A temporary file of a command goes here too, and you delete it ' +
    'before you report: one in `/tmp` is refused.',
  scratch: (path: string) => `Your scratch folder: \`${path}\``,
  scratchpad: (path: string) => `The session's scratchpad: \`${path}\``,
  drafts:
    'Write your draft of each of your paths into your scratch folder: the coordinator puts the judged draft in its place.',
  setUp: 'Read `set-up.txt` in the folder beside your scratch folder that is named like the folder you work in.',

  requirements: 'Requirements',
  /** `proof` opens with its kind. Where the plan's own words open with it too, it stands once. */
  requirement: (id: string, statement: string, source: string, proof: string) =>
    `${id} · ${statement} · source: ${source} · proof: ${proof.replace(/^([a-z]+: )\1/, '$1')}`,
  premises: 'Premises',
  premise: (claim: string, source: string) => `${claim} · source: ${source}`,
  paths: 'Paths',
  readPaths: 'What you read',
  /** The lines of the plan that a reader knows by and gives no verdict on. */
  heldLines: 'Requirement lines you hold as text',
  /** Behind those lines, since `readFacts` reads the ids from the first paragraph under the heading. */
  onlyHeld:
    'They tell you what was asked. Give no verdict on them in `requirements`: what you find wrong in one is a finding.',
  /** The same for whoever checks findings, whose page says where another fault goes. */
  onlyHeldAtCheck: 'They tell you what was asked. Give no verdict on them in `requirements`.',
  checklists: 'Checklists',

  // The findings that stand open
  findings: 'Open findings',
  /** For whoever mends them. */
  confirmFirst:
    'Before you edit anything, run the proof of each finding once as it stands, or read the quoted passage at its place. Where ' +
    'a finding is unproven, first make such a command or passage yourself. In your report give each command and its result ' +
    'before you name any edit. Where a proof does not show the fault, change nothing for that finding and give it by its id under ' +
    '`wrongInBrief`. Where you can make no proof, change nothing for it and give it by its id under `notVerified`. A question ' +
    'about one names its id too. What you name nowhere counts as mended.',
  /** For whoever takes up the work of the agent that found them. */
  foundBefore:
    'An agent before you found each of these, and they stand in the ledger already. Do not report them again as new: you will ' +
    'be asked whether the repair closes them.',
  /** `text` is in quotes, on one line. The proof follows as a block of its own, or `unproven`. */
  finding: (id: string, weight: string | null, text: string, report: string | null): string =>
    `${id}${weight === null ? '' : `, ${weight}`}: ${text}${report === null ? '' : ` (${report})`}`,
  /** `place` is the finding's number in the report, such as F3, or `null` where the page gives it none. */
  foundIn: (page: string, place: string | null): string => `${place === null ? '' : `${place} of `}the report \`${page}\``,
  /** `harm` is in quotes. For a finding that no report holds. */
  harm: (harm: string): string => `What goes wrong: ${harm}`,
  /** `sentence` is in quotes. */
  mendedAs: (sentence: string): string => `The coordinator decided on something else than the finding asks for: ${sentence} Make that.`,
  unproven: 'It is unproven.',

  always: 'How you work with this order',
  report: 'End with one call of `report`, once everything this order asks is done or only an answer is missing.',
  question:
    'Send a question to the coordinator with `SendMessage` to `main`, and say whether the rest of your work waits on the answer.',

  notes: 'Notes from the coordinator',
}

/** A text of the caller's, on one line in quotes, so that a line break in it cannot word a line of orchestra's own. */
const quoted = (words: string): string => JSON.stringify(words)

/** How much of a title the line on an agent holds, in letters. A longer one ends with its last whole word. */
const longestTitle = 50

/** What the coordinator or the person reads where `brief` is called. */
export const briefCallTexts = {
  // A call that is refused
  noSession: (work: string): string =>
    `No session of the work "${work}" is open, and an order belongs to one. /orchestra:do begin work=${work} says ` +
    'how the next one opens.',
  unknownItem: (item: string): string => `The plan holds no item ${item}. /orchestra:do plan adds one.`,
  /** `reason` is what `plan` was given with it. */
  itemDropped: (item: string, reason: string): string =>
    `The item ${item} was given up, with the reason ${quoted(reason)}, so nobody is sent out for it. /orchestra:do plan ` +
    'adds a new one.',
  nothingLeft: (item: string): string =>
    `Each requirement of the item ${item} was given up, is not built or was carried to somebody else, so nobody is sent ` +
    'out for it. /orchestra:do plan gives the item up, or gives it another requirement.',
  /** `name` is the caller's `after`. */
  unknownAfter: (name: string, work: string): string =>
    `No agent of the work "${work}" bears the name ${quoted(name)}, so "after" names nobody whose work could be taken ` +
    'up. /orchestra:status names the agents of the work.',
  /** `name` is the earlier agent's, and `successor` the agent of the order `path`, which takes its work up already. */
  succeeded: (name: string, path: string, successor: string): string =>
    `The order ${path} takes up the work of ${quoted(name)} already. If its agent has not started, make the Agent call ` +
    `that brief gave for it, with the name ${quoted(successor)}, or take that order back with \`discard\` where it is not to go ` +
    'out; once that agent has ended, name it in "after".',
  /** `name` is an agent's whose record stands. */
  afterRuns: (name: string): string =>
    `The agent ${quoted(name)} still runs, and a successor takes up only the work of one that does not. Stop it first ` +
    "with Claude Code's TaskStop, or send it more work with SendMessage.",
  /** `name` is a reader's, `stage` the stage of the review it read at, and `item` the id of what it read. */
  readingOver: (name: string, stage: string, item: string): string =>
    `The stage that ${name} read for was closed, or the copy of the project it was to read is gone or holds another state by ` +
    'now. No order was written. Where that stage is still open, close it first by `review` with `end` and, for the stage ' +
    `\`slice\` or \`exercise\` of one item, with that \`item\` (${item}), or every open reading of the stage is closed. Then order ` +
    `the reading anew: call \`review\` with the stage \`${stage}\` for the same item or range.`,
  /** Of a call that names a reader whose stage is open, and another item or job than that one's. */
  readsAnother: (name: string, { stage, number }: { readonly stage: string; readonly number: number }, { job, item }: { readonly job: string; readonly item: string }): string =>
    `${name} reads for the stage ${stage}-${String(number)}, which is still open and would count this agent as its reader. No order ` +
    `was written. To have its reading taken up, make this call with the item ${item} and the job ${quoted(job)}. For anything else make ` +
    'it without "after".',
  /** A clause, as each on a field that does not fit. */
  checklistsElsewhere: (job: string): string =>
    `"checklists" goes with the job "read-plan" alone, since the job "${job}" gets those that fit what it reads`,
  /** `names` are those of the call that no usable file bears, and `usable` those it can take. */
  noChecklist: (names: readonly string[], usable: readonly string[]): string =>
    `No checklist is called ${names.map(quoted).join(' or ')}, or its first lines cannot be used, so no order was written. ` +
    `These can be given: ${usable.length === 0 ? 'none' : usable.join(', ')}. /orchestra:do doctor says what is wrong with a file.`,
  /** `name` was given out by the caller of the writing. */
  nameTaken: (name: string): string =>
    `An order for the agent ${quoted(name)} stands already and was left as it is. No second one was written, so make the ` +
    'call again for a new name.',
  // The findings of an order
  /** A clause, as each on a field that does not fit. */
  findingsElsewhere: (job: string): string => `"findings" goes with the job "fix" alone, and the job is "${job}"`,
  notGiven: (ids: readonly string[], item: string): string =>
    `"findings" names ${ids.join(', ')}, and no open finding of that number was given to ${item}, so no order was written. ` +
    'Give it to the item with `settle` and its field `fix`.',
  /** `ids` stood in the order of the agent whose work is taken up. */
  unplaced: (ids: readonly string[], item: string): string =>
    'These open findings stood in the order before this one, and no item has them now, so no order was written: ' +
    `${ids.join(', ')}. Give each to ${item} with \`settle\` and its field \`fix\`, or close it, and make the call again.`,
  nothingToMend: (item: string): string =>
    `No open finding was given to ${item}, and ${item} holds no requirement, so there is nothing to repair and no order was ` +
    'written. Give each finding to it with `settle` and its field `fix`, and make the call again.',
  /** `isSuccessor` is whether the order takes up another agent's work, which only one order can. */
  noFinding: (item: string, isSuccessor: boolean): string =>
    `This order holds no finding, since no open one was given to ${item}. That is right only where the requirements of ${item} ` +
    `say what is to be repaired. Otherwise ${isSuccessor ? '' : 'do not start this agent: '}give each finding to ${item} with ` +
    `\`settle\` and its field \`fix\`, and ${
      isSuccessor
        ? 'send it to this agent in a message once it runs.'
        : 'call `brief` again. Take this order back with `discard`, since it keeps its paths from the orders of other items as long as it stands.'
    }`,
  leftOut: (ids: readonly string[], item: string): string =>
    `Open findings of ${item} that this order leaves out: ${ids.join(', ')}. Each needs an order of its own, unless an agent ` +
    'has it already.',
  /** `agent` was sent out for the finding `id` before. `isSuccessor` is as `noFinding` takes it. */
  sharedFinding: (id: string, agent: string, isSuccessor: boolean): string =>
    `${id} stands in the order of ${agent} too: where that agent still has it, ` +
    (isSuccessor ? 'tell this one in a message to leave it alone.' : 'order this one with `findings` and without it.'),
  noPaths: (field: string, path: string, job: string): string =>
    `"${field}" names ${quoted(path)}, and an agent on the job "${job}" changes no file: give it no paths.`,
  /** `check` is the name of the reason that could not be asked, and `told` the sentence on the fault. */
  unjudged: (check: string, told: string): string =>
    `The check "${check}" of the order broke, so no order was written. ${told}`,

  // What it answers
  /** The `Agent` call follows it, as JSON. */
  briefed: (path: string): string => `The order stands in ${path}. Make this call of the tool Agent, as it stands:`,
  /** Behind it. `names` are the agents before this one, the last first, whose orders hold notes. Each order names the one before. */
  notesHold: (names: readonly string[]): string =>
    `The order leads back to ${names.length === 1 ? 'that' : 'those'} of ${names.join(' and ')}, whose notes hold on: do not give them again.`,
  /** How an open question of an earlier agent was closed, in its line of the ledger. */
  handedOn: "carried by the successor's order",
  /**
   * The call's `description`, which Claude Code shows the person on one line while the agent works. A document of a plan is a
   * `build` too, right after the promise that nothing is built yet, so that job is not named. `title` is the item's.
   */
  description: (job: string, item: string, title?: string): string => {
    const what = job === 'build' ? item : `${job} of ${item}`
    if (title === undefined) return what
    const line = title.replace(/\s+/g, ' ').trim()
    return `${what}: ${line.length > longestTitle ? `${line.slice(0, longestTitle).replace(/ \S*$/, '')}…` : line}`
  },
}

/** The names of the steps, as the answer gives them where one breaks. */
export const briefSteps = {
  readPlan: 'read the plan',
  readEarlier: 'read what the earlier agent left',
  askRefusals: 'ask the reasons for which an order is refused',
  maskTexts: 'take secrets out of the notes and the paths',
  gather: 'gather what the order is rendered from',
  findChecklists: 'find the checklists of the order',
  findFindings: 'find the open findings of the order',
  findName: "find the agent's name",
  writeOrder: 'write the order',
}
