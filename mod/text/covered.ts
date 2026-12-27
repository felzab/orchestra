// What is said where something was not read yet, or stands open after its rounds of fixes.
import { type Gap, type Group, linesToRead } from '../core/covered.ts'
import type { BuiltOn } from '../core/due.ts'
import { listed } from './stop.ts'

/** What of a gap the sentence names besides: the agent or the Git commit that made the last change of the item. */
interface About {
  readonly by: string
  readonly isReview?: boolean
}

/** A part whose first repair is over and on which nothing is open but what is small. */
export interface SmallLeft {
  readonly item: string
  /** The small findings, of which there is one at least. */
  readonly ids: readonly string[]
  /** Whose work is to land now, or `null` where none waits for that or something else comes before it. */
  readonly agent: string | null
}

const [another, accept] = ['Another round', 'Accept what is left']

/** How Claude puts the question on another round: its first line finds the answer, and a yes covers each finding whose id it names. */
const inPlainWords =
  'below it "Still open:" and then for each finding listed here a line of its own: a hyphen, one plain sentence that says what the finding ' +
  'does to them, in words that somebody follows who has never seen code, with no name of a file, and at the end its id in brackets, such as (L-7)'
const answers =
  `one sentence of yours that says which of the two answers you recommend and why, and exactly the two answers "${another}" and ` +
  `"${accept}", each with what it does`

/** The question on another round, by its parts. */
interface Question {
  /** Its first line. */
  readonly head: string
  /** What holds the item back, in the words of whoever found it. */
  readonly lines: readonly string[]
  /** The line on the others, or `null` where there are none. */
  readonly rest: string | null
  /** The ids of those of the others that nobody has weighed yet. */
  readonly unweighed: readonly string[]
}

/** How Claude puts the question, and below it all that it is made of. Each text that has it asked holds both, since none knows what the one before said. */
const putIt = (when: string, { head, lines, rest, unweighed }: Question): { readonly how: string; readonly below: readonly string[] } => ({
  how:
    (unweighed.length === 0 ? '' : `${weighFirst(unweighed, 'else `minor`, and make this call again before you ask')} `) +
    `Put it to them ${when} with the ask tool: the first line below as it stands, ${inPlainWords}` +
    `${rest === null ? '' : ', then the line on the other things as it stands'}, then ${answers}, by the last two lines here. What you recommend stands in that sentence alone and in no answer.`,
  below: [head, coveredTexts.still, ...lines, ...(rest === null ? [] : [rest]), coveredTexts.means],
})

/**
 * Has Claude give what matters its class: of findings without one, which an agent met beside its task, or, with `isAgain`, of
 * those that somebody called small, which an accepted check can have settled. The entry stays, so its repair is read. `then`
 * ends the sentence.
 */
const weighFirst = (ids: readonly string[], then: string, isAgain = false): string =>
  `${isAgain ? `Look at ${listed(ids)} once more` : `Nobody has weighed ${listed(ids)} yet`}: where ${ids.length === 1 ? 'it' : 'one of them'} could do ` +
  `real harm that nobody would see in time or that could not be undone, or gives a wrong result that nobody would notice, ${isAgain ? 'and no accepted check gave it its class, ' : ''}give it the class \`important\` with "weigh" of ` +
  `\`settle\`, ${then}.`

/** Of what is small, so that nothing nobody wanted is mended round after round. */
const goesOut =
  'Where a small fault lies in something that no requirement asks for, such as a guard added unasked, have that thing taken out, or ' +
  'leave it as it is, before it is built a second time.'

/** How a reader is asked where the repair is in no Git commit, of which `review` could tell what changed. */
const byMessage = 'by a message of your own that names the files and the findings'

const closed = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`)

/** What a call of `review` names beside its stage. */
export const naming = ({ item, span }: Pick<Gap, 'span'> & { readonly item: string | null }, isReview = false): string => {
  if (span !== undefined) return ` and "span" as ${JSON.stringify(span)}`
  if (isReview) return ' and the range in "span"'
  return item === null ? '' : ` and the item ${item}`
}

export const coveredTexts = {
  /** How each sentence of `gap` on an item begins, by which the log's line of a refusal is told. */
  of: (item: string): string => `${item} was `,
  /** Each names what is missing and the call that brings it. */
  gap: (gap: Gap, { by, isReview = false }: About): string => {
    const what = gap.item ?? (gap.kind !== 'changed' && gap.stage === 'exercise' ? 'The result of the session' : 'The whole of the session')
    switch (gap.kind) {
      case 'changed':
        if (gap.ids !== undefined) {
          const them = gap.ids.length === 1 ? 'it' : 'each'
          return (
            `${coveredTexts.of(gap.item)}changed for ${listed(gap.ids)}, and no reader has said yet that ${them} is gone. Call \`review\` ` +
            `with "fix" as ${by} and "stage" as the one at which ${them} was found, or for what no reader of this session found as that ` +
            'of whoever reads this repair, and send its reader the message. Where that call finds ' +
            'nothing new, nothing was changed for it: say with `settle` what becomes of it, for which one of class `important` needs the ' +
            "verdict of an agent on the job `check-finding`, or the person's word."
          )
        }
        return gap.isInNoCommit === true
          ? `${coveredTexts.of(gap.item)}changed after it was read, and it is in no Git commit. Where a fault found in it is still ` +
              `open, give that to ${gap.item} with "fix" of \`settle\` and have whoever found it read the repair, by a message of your ` +
              'own that names the files and the findings and asks for `reread` on each. Otherwise, and for a file that kept a date from before this session, call ' +
              '`review` with the stage `whole`.'
          : `${coveredTexts.of(gap.item)}changed after it was read. Call \`review\` with "fix" as ${by} and "stage" as the one at which the ` +
              'fault was found, and send its reader the message. Where nobody found a fault, or that call finds nothing new, call ' +
              `\`review\` with the stage \`slice\`${naming(gap, isReview)}.`
      case 'waits':
        return (
          `${what} was ${gap.stage === 'exercise' ? 'not tried out' : 'not read'} yet: no accepted report of ${listed(gap.names)} ` +
          'is there. Send out each that has not begun, and judge each that has reported. Have one that ended without filing its ' +
          'report go on by a message that asks for it, or order who takes its work up by `brief` with "after".'
        )
      case 'unread': {
        if ('given' in gap) {
          const them = gap.given.length === 1 ? 'it' : 'them'
          return (
            `${coveredTexts.of(gap.item)}given ${listed(gap.given)}, or other words for ${them}, after it was read, and no reader has answered for ${them} yet. Call ` +
            `\`review\` with the stage \`slice\`, or with \`whole\` where its last change repairs what a reader found there, and "fix" as ${by}: that reader answers for ` +
            `${them}. Where the message reaches nobody, or that call finds nothing new, call \`review\` with the stage ` +
            `\`slice\`${naming(gap, isReview)}.`
          )
        }
        const verb = gap.stage === 'exercise' ? 'tried out by anybody' : 'read by all that its level asks for'
        return `${what} was not ${verb} yet. Call \`review\` with the stage \`${gap.stage}\`${naming(gap, isReview)}.`
      }
    }
  },
  /** How the refusal of work without an item begins, by which the log's line of it is told. */
  ofNobody: (agent: string): string => `The work of ${agent} `,
  /** Where all that the item was to meet was left out while `agent` built it. */
  unwanted: (item: string, agent: string): string =>
    `Nothing that ${item} was to do is wanted any more, so the work of ${agent} is not to be merged: give it up with \`discard\`, ` +
    'which keeps it on its Git branch for some days.',
  noItem: (agent: string): string =>
    `${coveredTexts.ofNobody(agent)}belongs to no item of the plan, so nobody can be asked to read it. Order it anew on an item with ` +
    '`brief`, or land it by `override` where the person agrees to that.',
  /** `told` names each file. */
  unreadable: (told: string): string => `Whether this work was read cannot be told. ${told}`,
  /** `ids` are the entries of the important findings. */
  open: (item: string, ids: readonly string[]): string =>
    `${ids.length === 1 ? 'An important finding' : `${String(ids.length)} important findings`} on ${item} ` +
    `${ids.length === 1 ? 'is' : 'are'} open: ${listed(ids)}. Have each mended and the repair read, or ask the person whether ` +
    'it may stay, and record a yes with `settle`.',

  /** `ids` are findings the landing would close, though the last report of the agent names each where one goes that it did not mend. */
  unmended: (item: string, agent: string, ids: readonly string[]): string =>
    `${agent} names ${listed(ids)} under what its order has wrong, what it could not check or what it asks, and this landing would close ` +
    `${ids.length === 1 ? 'it' : 'each'} as \`fixed\`. What was not mended you take off ${item} with "leave" of \`settle\`, with coordinator as its ` +
    `holder, or you send ${agent} a message to mend it. What was mended all the same you close there as \`fixed\` with the Git commit.`,

  /** Why a small finding holds its item. */
  restsOn: ({ ids, parts }: BuiltOn): string =>
    `${listed(parts)}, which nobody has begun, will change a file that ${listed(ids)} ${ids.length === 1 ? 'is' : 'are'} about.`,
  /** In front of what has small findings mended, with a space behind it, or nothing without `ids`, which are those that may be an idea. */
  offerFirst: (ids: readonly string[] = []): string =>
    ids.length === 0
      ? ''
      : `Where ${ids.length === 1 ? '' : 'one of '}${listed(ids)} would add something nobody asked for, give it to nobody before the person's yes: keep it by \`settle\` as an action ` +
        "for the last item's landing, to offer it before the end, and close it as `not a defect` with that as the reason. ",
  openBelow: (item: string, builtOn: BuiltOn): string =>
    `${builtOn.ids.length === 1 ? 'A small finding holds' : 'Small findings hold'} ${item}: ${coveredTexts.restsOn(builtOn)} ${coveredTexts.offerFirst(builtOn.optional)}Give ` +
    `${builtOn.ids.length === 1 ? 'it' : 'each'} with "fix" of \`settle\` to ${builtOn.parts.length === 1 ? listed(builtOn.parts) : 'the one of these parts that changes its file'}, ` +
    `whose order then names it, and call \`land\` again. Where it cannot stand until then, have it mended on ${item} and the repair read. Or ask the person whether it may stay, and record a yes with \`settle\`.`,

  /** `isHeld` is whether a message to the agent was held back for them. */
  smallWait: ({ item, ids, agent }: SmallLeft, isHeld = false): string => {
    const [them, one] = ids.length === 1 ? ['it', 'it'] : ['them', 'one of them']
    return [
      `Nothing that matters is open on ${item}, so ${listed(ids)} ${ids.length === 1 ? 'waits' : 'wait'} for the one repair of all that is small, before the end${isHeld ? '' : `: send nobody a message about ${them}`}.`,
      ...(agent === null ? [] : [`Land ${item} now: call \`land\` with the agent ${agent}.`]),
      `Where ${one} cannot wait, since a later part rests on it or the person would see it in what you show them next, give it the class ` +
        `\`important\` with "weigh" of \`settle\`, give it to ${item} with "fix" there, and ${agent === null ? 'have it mended first' : isHeld ? 'send the message again' : `send ${agent} a message to mend it first`}.`,
      goesOut,
    ].join(' ')
  },

  // Why a session stays open
  stays: (session: string, whys: readonly string[]): string =>
    [
      `The session ${session} was not ended, since something is still to be read, mended or checked. Orchestra itself starts none of it. ` +
        'If you typed this yourself, tell Claude to do the following and then to end the session:',
      ...whys,
    ].join(' '),
  /** Behind what is still missing, where that is only readings and what is small. */
  enough:
    'All that was planned is built. Where the person has said that it is enough, do nothing of this and call `end` with their words ' +
    'in "endsWork": the closing message then names what nobody has read and what stays open.',
  outside: (paths: readonly string[]): string =>
    `Nobody read what was changed outside every item: ${listed(paths)}. Record a change of your own with \`land\`, or call ` +
    '`review` with the stage `whole`.',
  /** The second way is for a work that was opened as a review though no range of commits is its subject. */
  noPart:
    'No part of what is to be reviewed was read yet. Where that is a range of Git commits, call `review` with the stage `slice` and ' +
    'the range in "span". Where a thing was gone through as it stands, call `open` with the name of this work, "kind" as `question` ' +
    'and the last words of the person in "request", and then `end` again.',
  openAtEnd: (ids: readonly string[]): string =>
    `${ids.length === 1 ? 'This important finding is' : 'These important findings are'} open: ${listed(ids)}. Have each mended ` +
    'and the repair read, or ask the person whether it may stay, and record a yes with `settle`.',
  /**
   * The repair of all that is left, which the line at a turn's end names too. `isRead` is whether the level asks for a reader,
   * and `isInGit` whether the session has a branch, on which a repair lands. What nobody has weighed is not called small.
   */
  together: (groups: readonly Group[], isRead: boolean, isInGit = true): string => {
    const ids = groups.flatMap((group) => group.ids)
    const onItems = groups.flatMap((group) => (group.item === null ? [] : [`${listed(group.ids)} on ${group.item}`]))
    const others = groups.flatMap((group) => (group.item === null ? group.ids : []))
    const unweighed = groups.flatMap((group) => group.unweighed ?? [])
    const small = ids.filter((id) => !unweighed.includes(id))
    const isLast = groups.some((group) => group.isLast === true)
    const isOwnUnread = groups.some((group) => group.isOwnUnread === true)
    const finders = `whoever found each read the repair, ${isInGit ? 'by `review` with "fix"' : byMessage}.`
    const closesAll =
      'A Git commit of your own closes all that its item was given, so before it take off the item, with "leave" of `settle`, what you did not mend.'
    return [
      ...(small.length === 0 ? [] : [`${coveredTexts.offerFirst(groups.flatMap((group) => group.optional ?? []))}What is small and still open is mended together before the end: ${listed(small)}.`]),
      // Whoever found it called it small while somebody was still to read its repair.
      ...((isLast || isOwnUnread) && isRead && small.length > 0 ? [weighFirst(small, 'before anything is mended', true)] : []),
      ...(unweighed.length === 0
        ? []
        : [`${weighFirst(unweighed, 'before anything is mended')} Else ${unweighed.length === 1 ? 'it' : 'each'} is mended ${small.length === 0 ? 'together before the end' : 'in the same go'}.`]),
      ...(small.length === 0 ? [] : [goesOut]),
      ...(onItems.length === 0
        ? []
        : [
            `Give each to its item with "fix" of \`settle\` and call \`brief\` with the job \`fix\` once for each item: ${listed(onItems)}. ` +
              'What you made yourself you mend yourself.',
          ]),
      ...(others.length === 0 ? [] : [`No item holds ${listed(others)}, so add one for ${others.length === 1 ? 'it' : 'them'} with \`plan\`.`]),
      ...(isLast
        ? [
            `This is the last such repair, so nobody reads it${isRead && unweighed.length > 0 ? ` but for ${listed(unweighed)}, whose repair a reader reads, ${isInGit ? 'by `review` with "fix"' : byMessage}` : ''}: ` +
              (isInGit
                ? `let it land once the checks of its item pass. ${closesAll}`
                : 'once the checks of its item pass, close with `settle` as `fixed` each that was mended.'),
          ]
        : isOwnUnread
          ? [
              `Where you mend them yourself, in fewer than ${String(linesToRead)} changed lines together and in no file whose lines Git does not count, such as a workbook, nobody reads the repair: run the checks of the ` +
                'project, see each new test fail once without what it guards, and take a test out only once you saw another one catch what it catches. ' +
                `${closesAll} Where the repair is any other, have ${finders}`,
            ]
          : isRead
            ? [`Then have ${finders}`]
            : []),
      'Whether one may stay the person decides: ask them, and record a yes with `settle`, by which you also close what is no defect.',
      ...(unweighed.length === 0 ? [] : [coveredTexts.outsideRequest(unweighed)]),
    ].join(' ')
  },
  /** What the person is not asked about, of findings that an agent met beside its task and nobody has weighed. */
  outsideRequest: (ids: readonly string[]): string =>
    `But ask nothing about ${ids.length === 1 ? `${listed(ids)} where it` : `any of ${listed(ids)} that`} lies outside the request and harms nothing the request touches: ` +
    'give it with "leave" of `settle` to nobody, and the closing message names it. What touches the wish or could do anybody real harm is never left so.',
  /** What an agent met beside its task, behind the list of it in the answer of `judge`. Weighed as important it holds a landing. */
  weighMet: (ids: readonly string[]): string => weighFirst(ids, 'before you go on'),
  /** What an agent met beside the last such repair, and nobody has weighed. The rest of it stays, and the handback names it. */
  weigh: (ids: readonly string[]): string =>
    `${weighFirst(ids, 'else `minor`')} No further repair of what is small begins, and the closing message names what is left open.`,
  /** Findings that are to be put to the person, and that nobody has tried to put to them. */
  unasked: (ids: readonly string[]): string =>
    `${listed(ids)} ${ids.length === 1 ? 'waits' : 'wait'} for the person's answer and ${ids.length === 1 ? 'was' : 'were'} not put to them ` +
    `yet: put ${ids.length === 1 ? 'it' : 'each'} to them with the ask tool.`,
  notLanded: (agents: readonly string[]): string =>
    `${agents.length === 1 ? 'This repair is' : 'These repairs are'} not merged with Git yet: ${listed(agents)}. Call \`land\` ` +
    'on each, or `discard` where it is not wanted.',
  gateFailed: (command: string, exitCode: number | null): string =>
    `The project's own check \`${command}\` ${exitCode === null ? 'was broken off' : `ended with ${String(exitCode)}`} on the ` +
    'last Git commit. Mend what it names, and call `gate` again.',
  gateDue: (commands: readonly string[]): string =>
    `The project's own ${commands.length === 1 ? 'check has' : 'checks have'} not run on the last Git commit: ` +
    `${commands.map((one) => `\`${one}\``).join(', ')}. Call \`gate\`.`,
  gateUnsure: (told: readonly string[]): string =>
    ["Whether the project's own check passed cannot be told.", ...told].join(' '),

  // In the handback, for the person
  heading: 'What nobody has read',
  notRead: (title: string): string => `${closed(title)} Nobody but whoever made it has looked at it.`,
  /** Of an item that was read before it had these requirements, or these words of them. */
  notReadSince: (title: string, added: readonly string[]): string =>
    `${closed(title)} ${added.length === 1 ? 'This was added or changed later, and nobody but whoever made it has looked at it yet' : 'These were added or changed later, and nobody but whoever made them has looked at them yet'}: ` +
    added.map(closed).join(' '),
  notReadLast: (title: string): string => `${closed(title)} Its last change was looked at by nobody but whoever made it.`,
  notReadByFinder: (title: string): string => `${closed(title)} Not everybody who found a fault in it has looked at its repair.`,
  notTried: (title: string): string => `${closed(title)} Nobody has tried it out.`,
  wholeNotRead: 'Nobody has looked at everything together.',
  wholeNotTried: 'Nobody has tried out the result as a whole.',
  lastByTests: "The last small repairs were checked by the project's own checks alone: nobody but whoever made them has read them.",
  /** The same where no check of the project has run and passed since, as for a result in no Git commit. */
  lastByNobody: 'Nobody but whoever made them has looked at the last small repairs.',
  notReadAtLast: 'Nobody has read the whole work once more against everything you asked for.',
  outsideNotRead: (paths: readonly string[]): string => `Nobody but whoever changed them has looked at ${listed(paths)}.`,
  /** What a reader itself said it had not read. `what` is the title of an item, or the reader's own words. */
  notToItsEnd: (what: string, left: string): string => `Not read to its end: ${closed(what)} What is missing: ${closed(left)}`,

  // The question behind the last round of fixes
  /**
   * The first line of the question, by which its answer is found again. `isOfWhole` is whether the rounds are those of what
   * was found with everything together.
   */
  asks: (item: string, title: string, rounds: number, isOfWhole = false): string =>
    `${isOfWhole ? 'Since everything was checked together, ' : ''}"${title}" ${coveredTexts.mended(item)} ` +
    `${rounds === 1 ? 'once' : `${String(rounds)} times`}, and something in it that matters is still open. What should happen now?`,
  /** What of that line is the same in each round. */
  mended: (item: string): string => `(${item}) was mended and looked at again`,
  /** Below the first line. `what` are the findings in their own words. */
  still: 'Still open:',
  /** `harm` is what the finding does to somebody, since its own words name a place in a file. */
  left: (harm: string, id: string): string => `- ${harm} (${id})`,
  /**
   * Below them. What is small waits for one repair of the whole, and what a writer has had is only not read again. So many of
   * them are `unweighed`.
   */
  rest: (count: number, unweighed = 0): string => {
    const isOne = count === 1
    const said = [
      `${isOne ? '1 more thing is' : `${String(count)} more things are`} noted here.`,
      ...(unweighed === 0 ? [] : [`How much ${isOne ? 'it matters' : unweighed === count ? 'they matter' : `${String(unweighed)} of them matter${unweighed === 1 ? 's' : ''}`} is not settled yet.`]),
      ...(unweighed === count
        ? []
        : [`${isOne ? 'It' : unweighed === 0 ? 'Each' : count - unweighed === 1 ? 'The other' : 'Each of the others'} is small, or mended already and not looked at again yet.`]),
      `Claude sees to ${isOne ? 'it' : 'them'} before the end, whatever you answer.`,
    ]
    return said.join(' ')
  },
  /** Beside the way to the next part, where the entries fill more than one dialog. The question then waits. */
  later: 'Decide later',
  /** Below what is open, since the dialog of the program has no place for what an answer does. */
  means:
    `${another}: Claude has what stands above mended and looked at once more. If something that matters is open after that too, you ` +
    `are asked again.\n${accept}: what stands above stays as it is, noted as open, and the work goes on.`,
  another,
  accept,

  // What the coordinator reads where no further fix begins
  /** Before the person was asked. */
  toWord: (item: string, entry: string, question: Question): string => {
    const { how, below } = putIt('now', question)
    return [
      `${item} has had its last round of fixes, so the person is asked whether another one begins, and no further fix of it starts before ` +
        `they answered. Their question stands in the ledger as ${entry}. ${how} Where you make the same call again without having asked ` +
        'them, orchestra asks with the words below.',
      ...below,
    ].join('\n')
  },
  unanswered: (item: string, entry: string | null, question: Question): string => {
    const { how, below } = putIt('once more', question)
    return [
      `${item} has had its last round of fixes, and the person has not said yet whether another one begins, so no further fix ` +
        `of it starts. ${entry === null ? '' : `Their question stands in the ledger as ${entry}. `}${how} Go on with what does not need it.`,
      ...below,
    ].join('\n')
  },
  /** In front of `unanswered`, where the person typed something of their own before the last part of a long question. */
  early: (words: string): string =>
    `Before they had seen the whole question, the person wrote ${JSON.stringify(words)}. That decides nothing and is no ruling: answer it.`,
  accepted: (item: string, ruling: number): string =>
    `The person lets stay what the question named on ${item} (ruling ${String(ruling)}), and nothing else. No further fix of that ` +
    'starts: close with `settle`, as `moot`, what waits in the ledger for it. What else is open on ' +
    `${item} is mended as usual, the small ones together before the end.`,
  ownWords: (item: string, ruling: number, words: string, question: Question): string => {
    const { how, below } = putIt('once more', question)
    return [
      `Asked whether another round of fixes of ${item} begins, the person answered in their own words (ruling ${String(ruling)}): ` +
        `${JSON.stringify(words)}. Do as they say. No further fix of it starts before they chose one of two answers. ${how}`,
      ...below,
    ].join('\n')
  },
  /** The evidence with which a question is closed that nobody needs an answer to any more. */
  stale: 'Nothing that the question was about waits for another round of fixes any more.',
  unrecorded: (item: string, why: string): string =>
    `The person was asked about another round of fixes of ${item}, and their answer could not be written down, so no further ` +
    `fix of it starts. ${why}`,
}

/** The name of the step, as the log and the stored report of a fault give it. */
export const askAboutReading = 'see that everything was read and nothing important is open'
