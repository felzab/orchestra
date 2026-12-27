// What the coordinator or the person reads where `prove` is called.
import type { PlannedRequirement } from '../core/records.ts'
import type { RequirementState } from '../core/requirement-table.ts'
import { planTexts } from './plan.ts'
import { verdictWords } from './report.ts'
import { secretStrings } from './secrets.ts'
import { noteByHand } from './work.ts'

type Kind = NonNullable<PlannedRequirement['kind']>
const listed = (names: readonly string[]): string => names.join(', ')
/** A text of the caller's, so that a line break in it cannot word a line of orchestra's own. */
const quoted = (words: string): string => JSON.stringify(words)
const short = (commit: string): string => commit.slice(0, 12)

/** What each field is, as the tool shows it and a misfit names it. */
export const proveFields = {
  entries: 'The proofs. Where one is refused none is taken.',
  requirements: 'The ids of the requirements that this proof covers.',
  requirement: 'an id such as REQ-7',
  kind:
    'What sort of proof it is. It proves a requirement only where the plan names the same kind for it. A look also proves ' +
    "each requirement of drafts in design/ or specs/ of the work's folder, which go into no Git commit.",
  what:
    'For a test, a command, a driven run or an evaluation: the command. For a reading: the name of the agent whose report ' +
    'it is, such as S1-READ. For a look of the person: the ruling, such as "ruling 3".',
  exitCode:
    'The exit code of the command. A driven run gives this or "result", and a wrong use that was refused as it should be ' +
    'gives "result" alone.',
  result: 'What was read or seen, on one line. A reading and a look need it.',
  commit:
    'The commit it ran on, by its digits, such as 4d5e6f7. It is needed where the session has a Git branch, and is not ' +
    'kept for a reading, for a look and where nothing of the item goes into Git.',
  left:
    'The last step of the one requirement of this entry, where the person said that they make it themselves. It is entered as ' +
    'theirs to do, and the closing message counts the requirement apart until it is closed.',
  leftStep: 'What the person is to do and what they should see, as they are to read it, such as "Open the page with a double-click: it opens without a question."',
  leftRuling: 'The number of the ruling that leaves it with them.',
}

export const proveTexts = {
  // What the schema cannot say. Each is a clause without a full stop.
  lacks: (field: string, kind: Kind): string => `"${field}" is missing: a proof of the kind ${kind} needs it`,

  leftOfOne: (field: string): string => `"${field}" is the last step of one requirement, so the entry names that one alone`,

  // Why a call is refused
  refused: (faults: readonly string[]): string => `No proof was taken, since one in this call is refused:\n${faults.map((fault) => `- ${fault}`).join('\n')}`,
  /** `place` is the entry of the call. */
  inEntry: (place: number, fault: string): string => `"entries[${String(place)}]": ${fault}`,
  noRequirement: (id: string): string => `The plan holds no requirement ${id}.`,
  isOver: (id: string, state: RequirementState): string => `${id} is ${state} in the plan, so nothing is to be proven.`,
  onNoItem: (id: string): string => `${id} is on no item. Place it on one with \`plan\` first.`,
  failedRun: (kind: Kind, exitCode: number): string =>
    kind === 'driven'
      ? `A driven run with the exit code ${String(exitCode)} is not taken. Where the flow was used wrongly and refused as it ` +
        'should, give what it answered in "result" and leave "exitCode" out. Otherwise mend the cause and prove it again.'
      : `The exit code ${String(exitCode)} shows that it does not hold. Mend the cause, and give the proof that ends with 0.`,
  notLanded: (id: string, item: string): string =>
    `The work on ${item}, which ${id} is on, is not merged yet. Merge it with \`land\`, and prove ${id} on that commit or a later one.`,
  noCommit: (branch: string): string =>
    `"commit" is missing: name the commit of the Git branch "${branch}" on which it ran.`,
  unknownCommit: (commit: string): string => `Git knows no commit ${commit} here, or several that begin so.`,
  /** `landed` is what was merged for the item in this session, and `null` where an earlier one merged it. */
  notOnBranch: (commit: string, branch: string, landed: { readonly item: string; readonly as: string } | null): string =>
    `The commit ${short(commit)} is not on the Git branch "${branch}", on which this session works` +
    (landed === null ? '. ' : ` and on which ${landed.item} was merged as ${short(landed.as)}. `) +
    'Run the proof on a commit of that branch.',
  beforeLanding: (commit: string, item: string, landing: string): string =>
    `The commit ${short(commit)} does not hold ${short(landing)}, with which ${item} was merged. Run the proof on that ` +
    'commit or a later one of the branch.',
  noReport: (name: string): string => `No agent ${quoted(name)} has filed a report in this work.`,
  /** Of the agent's newest report that answers it. */
  notShown: (name: string, id: string, verdict: keyof typeof verdictWords): string =>
    `The report of ${name} calls ${id} "${verdictWords[verdict]}", so it does not show that ${id} holds.`,
  /** Of an agent that ended without the call, or that waits on a question. */
  saysNothing: (name: string): string =>
    `No report of ${name} says what it read: it ended without one, or waits on a question. Answer that, or send another agent to read it.`,
  /** Of a round that read the repair of what an earlier one called unmet. */
  notMended: (name: string, round: number, id: string, entry: string): string =>
    `Round ${String(round)} of ${name} calls ${entry} still open, which says that ${id} is not met, so it does not show that ${id} holds.`,
  noRuling: (what: string): string =>
    `${quoted(what)} names no decision of the person that stands. A look is proven by one, such as "ruling 3".`,
  noSession: 'No session of a work is open in this conversation, so nothing was proven.',
  noPlan: 'The work has no plan yet. Write its requirements and items with `plan` first.',

  // What it answers
  proven: (ids: readonly string[]): string => `Proven: ${listed(ids)}.`,
  /** The findings that are younger than the proof the plan held already. */
  sameProof: (ids: readonly string[]): string =>
    `Still open: ${listed(ids)}, found after this very proof was given. Mend it and prove it on the commit that holds the repair, or close it with \`settle\`.`,
  /** `asked` is the kind the plan names. */
  beside: (id: string, given: Kind, asked: Kind): string =>
    `The proof of the kind ${given} stands beside ${id} and does not prove it alone: the plan asks for one of the kind ${asked}.`,
  leftWith: (id: string, entry: string): string =>
    `The last step of ${id} is the person's to do, as ${entry}. Open no other entry for it, and close it with settle once they made it.`,
  notLeft: (id: string): string =>
    `The last step of ${id} was not entered, since ${id} is not proven yet. Give "left" with the proof that proves it.`,
  /** The note of the entry. */
  leftBy: (ruling: number): string => `Left with the person by ruling ${String(ruling)}`,
  maskedIn: planTexts.maskedIn,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const proveSteps = {
  maskTexts: 'take secrets out of the proofs',
  judge: 'compare the proofs with what was merged, reported and decided',
  writePlan: 'write the proofs into the plan',
  leaveSteps: 'enter what is left for the person, once the proofs were written',
}

export const proveByHand: readonly string[] = [
  `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
  'Run each proof on the newest commit of the branch of the session, once the work on its item is merged there.',
  'Count a reading only where the report stands in reports/, and a look only where the decision stands in rulings.jsonl.',
  'For each requirement write its id, the kind of the proof, the command or the place, the exit code or what was read, and ' +
    'the commit.',
  'Where the person makes the last step of a requirement themselves, write it as theirs to do.',
  noteByHand,
]
