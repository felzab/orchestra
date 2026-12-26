// What the coordinator reads of the one agent who reads the requirements before anybody builds, and what that one's order
// holds. The person sees the first four too, in the line at a turn's end.
import { listed } from './stop.ts'

/** How it is left out: the program writes the order, so there is one to take back. */
const leaveOut = 'Where that is not worth it here, take its order back with discard, which asks for the reason.'

export const planReadingTexts = {
  due:
    "Before anybody builds, somebody fresh reads the requirements for what a builder would have to guess. Call plan-show, which writes the reader's order, make " +
    `the call it gives, and send out nobody else before its report is judged and what it found is settled. ${leaveOut}`,
  /** `name` is of a reader that was cut off, died or ended without a report. */
  brokeOff: (name: string): string =>
    `Nobody builds yet, since ${name} ended without a report on the requirements. Call plan-show, which writes the order of a new reader, and make the call it gives. ${leaveOut}`,
  sentBack: (name: string): string =>
    `Nobody builds yet, since the report of ${name} on the requirements was sent back. Send ${name} a message, or call plan-show, which writes the order of a new reader.`,
  /** `ids` are the entries of what the reader found and asked. */
  points: (ids: readonly string[]): string =>
    `No further order to build or to mend goes out, since ${listed(ids)} ${ids.length === 1 ? 'is an open point' : 'are open points'} on the requirements. ` +
    'Put each right with plan or amend, or in the specification where that alone says it, and close it with settle as "moot", with the requirement that now says it as its evidence. ' +
    "Of a line from the person's own words amend changes the proof alone, and that to the same kind or a stronger one and never from their own look to another kind, so add with plan one that says what it leaves open. " +
    'A point that asks for no change closes so too, with the reason. ' +
    'Give none to a part with "fix", which would keep that part from landing. ' +
    'What only the person can decide becomes a question to them, by the field "ask" of settle: a part that holds a requirement it names then waits for the answer, which goes into its lines first, and the others can begin.',
  /** Why `brief` writes no order to build where no other sentence names the step, as while the reader is at work. */
  notOver: 'Nobody builds yet, since the reading of the requirements is not over. Judge its report first, as soon as it is there.',
  /** `items` are the parts whose question to the person is open. */
  waitsForAnswer: (items: readonly string[]): string =>
    `${listed(items)} ${items.length === 1 ? 'waits' : 'wait'} for the person's answer to what they are asked about the requirements.`,
  /** Why `brief` writes no order for a part. `ids` are the open questions. */
  notAnswered: (item: string, ids: readonly string[]): string =>
    `${item} waits for the person's answer to ${listed(ids)}, which can change what ${item} has to meet. Go on with the parts that do not wait for it, and put it to the person with the ask tool where they have not been asked yet.`,
  /** Of an accepted report that is the last text alone, of which nothing stands in the ledger. */
  asText:
    'Nobody builds before what it found is filed: send the agent a message to file its report.',

  /** The `Agent` call follows it. */
  goesOut:
    'Somebody fresh reads the requirements before anybody builds. Make the call below, and send out nobody else and build nothing yourself before its report is ' +
    `judged and what it found is settled. ${leaveOut}`,
  /** The same call follows it, for an order that stands already. */
  waits:
    'The reader of the requirements has not gone out yet. Make the call below, and send out nobody else and build nothing yourself before its report is judged ' +
    `and what it found is settled. ${leaveOut}`,
  /** In front of either, where the plan leaves something out. */
  gapsFirst: 'First add to the plan what is missing above, and then call plan-show again, so that the reader gets it whole.',
}

/** The order of the reader. A part, a requirement and a ruling each stand on one line. */
export const requirementsOrder = {
  /** The title of the order's item, which stands in no plan. */
  title: 'The requirements, read before anybody builds from them',
  aim: 'What to look for',
  questions: [
    'Nothing of what this session builds is there yet. The agents that build it get the lines of their own part and can ask nobody, so read all of them first as the one who builds, ' +
      'and then as the one who asked for it. Each checklist you hold asks here about these lines: pass over an item about a page, a commit or an amendment that does not exist yet. ' +
      'Ask the three things of your page, and look above all at these:',
    [
      '- The lines of each part beside those of the others, and all of them beside what the person said and noted.',
      '- Each premise, at the source it names.',
      '- Each state that no line names, such as nothing there yet, a wrong entry, a step that fails halfway, or the same thing done twice.',
      '- What the person will judge by seeing or reading it, that no line settles and that other parts copy or rest on, such as one look of many pages, the form of many letters or the chapters of a long report, ' +
        'where no part shows them the first finished piece or the outline before the rest is built. A look that stands in one part alone is no such point, and drafts of a look are made only where they ask for them.',
    ].join('\n'),
    'A point that only the person can settle is one finding, with the answers you see in its repair, and does not stand in `questions` again. Name in the place of each finding, by its id, ' +
      'every requirement whose words its answer could change, and where it would add a line, those of each part that would have to meet it, and no other: the parts that hold one of these wait for the answer.',
  ].join('\n\n'),
  specification: 'The specification',
  /** `path` is of the session's specification, and `design` the folder of the plan's design. */
  unread: (path: string, design: string): string =>
    `\`${path}\` was written as this session began, and nobody has read it yet. The session is built from it, so read it whole and ask your three things of it too. ` +
    `Then hold it against the design in \`${design}\`, of which you read the parts it realises, against what they decided since and against the lines of the parts below, which the person has approved: ` +
    'a finding is each place where it says something else than one of these, leaves out what one of them asks of this session, or takes something in the project for standing that is not there as it says.',
  words: "The person's words",
  /** `path` is the file of the request, whose text follows in a block. */
  asSaid: (path: string): string => `As \`${path}\` holds them.`,
  answers: 'What they decided since',
  /** `question` is `null` where they said it unasked, and `note` where they wrote nothing beside it. */
  answer: (number: number, question: string | null, answer: string, note: string | null): string =>
    `- Ruling ${String(number)}${question === null ? '' : `, asked "${question}"`}: ${answer}${note === null ? '' : ` · their note: ${note}`}`,
  parts: 'The parts and their requirements',
  /** `plan` is the file of the plan. */
  asOf: (plan: string): string =>
    `As they stood when this order was written. \`${plan}\` holds the plan as it stands now. You read these lines and give no verdict on them.`,
  /** `premise` is worded as in the order of who builds the part. */
  premise: (premise: string): string => `- Premise: ${premise}`,
  unplaced: '### On no part yet',
}

/** The names of the steps, as the answer gives them where one breaks. */
export const planReadingSteps = {
  readPlan: 'read the requirements for their reader',
  writeOrder: 'write the order of the reader of the requirements',
}
