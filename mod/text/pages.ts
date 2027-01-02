// The words of a page of questions, and what is said of one that `show` built and of the answers it brought.
import type { Decision } from '../core/block.ts'
import { asOneLine } from '../core/one-line.ts'

/** The words that stand on every page, in English as all that the program itself says to the person. */
export const fixedWords = {
  send: 'Send',
  copy: 'Copy answers',
  rest: 'Where you tap nothing and write nothing, the recommendation counts.',
  background: 'Background',
  problem: 'The problem',
  example: 'Example',
  recommended: 'Recommended',
  fits: 'Fits',
  change: 'Change',
  none: 'None of these',
  note: 'Add a note',
  removeNote: 'Remove note',
  askChange: 'What should change?',
  askOther: 'What instead?',
  fullSize: 'Full size',
  /** Of a long text, whose beginning stands there. */
  showAll: 'Show all',
  showLess: 'Show less',
  close: 'Close',
  previous: 'Previous',
  next: 'Next',
  /** Which of how many pictures is in view. */
  place: '{n} of {count}',
  sending: 'Sending',
  sent: 'Sent',
  gone: 'Your answers have gone to Claude, and you can close this page.',
  /** Of those they left open. */
  goneSome: 'Your answers have gone to Claude, {n} of them as recommended, and you can close this page.',
  /** Where no conversation can be reached from the page. */
  kept: 'Your answers are sent, but Claude does not hear of it from here: tell it in the conversation that you sent them.',
  copied: 'Nothing is lost. Your answers are copied and not sent yet: paste them into the conversation. Copy them again if you change one.',
  copyByHand: 'Nothing is lost, and nothing is sent yet: copy the text below and paste it into the conversation.',
  open: 'Open',
  openCount: '{n} open',
  given: 'Answered',
  answered: '{n} answered',
  needsYou: 'This one has no recommendation, so it needs your answer.',
  choose: 'Choose {n}',
  chosen: '{n} chosen',
  overview: 'Overview',
}

/** Why the fields of `show` do not fit together. Each is a clause without a full stop, as those of mod/text/tools.ts are. */
export const pageInputTexts = {
  notFor: (field: string, kind: string): string => `"${field}" is no field of an item of the kind ${kind}`,
  notForExhibit: (field: string): string =>
    `"${field}" does not fit there: "caption" and "scale" belong to a picture, which has a "file", "view" to a picture to approve, and "where", "meaning" and "language" to a text without one`,
  meaning: (field: string, lines: number, wanted: number): string =>
    `"${field}" needs as many lines as its "text", ${String(wanted)} and not ${String(lines)}`,
  language: (place: string): string =>
    `"${place}" needs "language" beside "meaning": the tag of the language that is to be judged there`,
  options: (field: string): string => `"${field}" takes from 2 to 26 options`,
  nothingShown: (item: string): string => `"${item}" needs "line", "exhibits" or both, since it shows nothing to judge`,
  recommended: (field: string, answers: readonly string[]): string => `"${field}" takes ${answers.join(', ')}`,
  pair: (item: string): string => `"${item}" needs "recommended" and "reason" together, or neither`,
}

/** Why a picture cannot stand on a page. Each is a clause without a full stop, behind the picture's place in the input. */
export const pictureTexts = {
  denied: (path: string): string => `a permission rule of the person's keeps Claude from reading ${path}`,
  asks: (path: string): string =>
    `Claude Code asks the person before Claude reads ${path}, and a page cannot ask. Copy it into the project or your ` +
    'scratchpad, for which Claude Code asks them, and name the copy',
  missing: (path: string): string => `there is no file ${path}`,
  /** `reason` is Claude Code's own words. */
  unread: (path: string, reason: string): string => `${path} cannot be read: ${reason}`,
  noPicture: (path: string): string => `${path} is no PNG, JPEG or WebP by its first bytes`,
}

/** The beginning of each reason in `publishTexts` that is no choice of the person's. */
const stays = 'so the page stays a file on this computer.'

export const showTexts = {
  noWork: 'No work is open in this conversation, so no page was built. Call open first, and then show again.',
  away:
    'The person is away, so no page was built: ask nothing now. Once they are back, call show with the same ' +
    'fields, and do what it answers.',
  /** `faults` name each picture that is wrong, by its place in the input. */
  faulty: (faults: readonly string[]): string => `No page was built:\n${faults.map((fault) => `- ${fault}`).join('\n')}`,
  /** `why` is a clause of `pictureTexts`. */
  picture: (place: string, why: string): string => `"${place}.file": ${why}`,
  built: (page: string, round: number): string => `Round ${String(round)} of the page "${page}" is built.`,
  /** What the person had marked goes on into a new round only where that asks it in the same words. */
  left: (questions: readonly string[]): string =>
    `On the round before they had marked or written at ${questions.map((one) => JSON.stringify(one)).join(', ')} and not sent it. ` +
    'This round does not ask that in the same words, so it is not on the page any more: name it in your reply, for them to answer it again.',
}

/** The question whether a page may go onto the person's Claude account, and what is said of one that did or stayed a file. */
export const publishTexts = {
  yes: 'Yes, put it there',
  no: 'No, keep it on this computer',
  /** `pictures` say what each picture shows. */
  question: (title: string, count: number, pictures: readonly string[], isShared: boolean) => ({
    above:
      `May orchestra put the page "${asOneLine(title)}" with ${questions(count)} ` +
      "on your Claude account, so that you can open it on your phone too? It is then stored on Anthropic's servers, and so are " +
      'your answers. ' +
      (isShared
        ? 'You shared the page whose place it takes, so everybody you shared that with sees this one as well, and not your answers.'
        : 'Only you see it, unless you share it.') +
      (pictures.length > 0 ? ' Its pictures show:\n\n' : ''),
    entries: pictures.map((shown) => `- ${asOneLine(shown)}`),
    below: '',
  }),

  /** On their phone. */
  phone: (work: string, count: number): string => `A page with ${questions(count)} waits for you in "${work}".`,

  published: (link: string, canSend: boolean): string =>
    `It is on the person's Claude account: ${link}\n\nEnd your turn now with a message that gives them this link on a line of its own, since a text in front of a call can reach them without it. Say that ` +
    (canSend
      ? 'the button on the page sends you their answers. Where they say that they sent them and none are here, call answers ' +
        'without any field, and read no comments: it fetches them, and asks the person nothing.'
      : 'the button on the page copies their answers, for them to paste into this conversation.'),

  file: (path: string, why: string): string =>
    'Publish nothing yourself, and do not ask whether you may. End your turn now with a message that names the file by its whole path, ' +
    `${path}, and says why, unless you have said it before: ${why} The file's button copies the answers: ask ` +
    'them to paste these into this conversation.',
  never:
    'such pages stay on this computer unless they say otherwise. Tell them as well that they can say ' +
    '"publish my pages" to open them on their phone (the setting "publishPages"). Once they say so, set it with config ' +
    'and call show again with the same fields, which publishes the page. Where they have begun to answer the ' +
    'file, let them finish that first.',
  missing: `this conversation has none of Claude Code's page tools, ${stays}`,
  deny: `a permission rule of theirs keeps Claude from publishing a page or from reading it, ${stays}`,
  /** `why` is Claude Code's own words, or claude.ai's. */
  noLink: (why: string): string => `no link came back for it, ${stays} The page tools said: ${asOneLine(why)}`,
  saidNo: 'they want this one to stay on this computer.',
  closed: `they closed the question whether it may go onto their Claude account, ${stays}`,
  notAsked: (reason: string): string =>
    `the question whether it may go onto their Claude account could not be opened, ${stays} Claude Code said: ${asOneLine(reason)}`,
  ownWords: (words: string): string =>
    `asked whether it may go onto their Claude account, they answered in their own words, ${stays} They said: ` +
    `${JSON.stringify(words)}. Go by that.`,
}

/**
 * What is wrong with a line of a block. A line is named by the number of its item, or by its place below the first line of
 * the block, and never by its words, since those may hold a secret.
 */
export const blockTexts = {
  formless: (place: number): string => `Line ${String(place)} below the first one has none of the forms of an answer.`,
  notAsked: (items: string, round: number): string => `"${items}" names nothing that round ${String(round)} asked.`,
  notAnAnswer: (item: number, pick: string, answers: readonly string[]): string =>
    `Item ${String(item)} does not take "${pick}". It takes ${answers.join(', ')}.`,
  notRecommended: (item: number): string => `Item ${String(item)} has no recommended answer, so it needs one of its own.`,
  twice: (item: number): string => `Item ${String(item)} is answered twice.`,
}

const questions = (count: number): string => (count === 1 ? 'one question' : `${String(count)} questions`)

/** Behind whatever stands in the place of a comment, since Claude Code orders the model to change the page and to answer there. */
const leavePage = 'Do not change the page and do not write in its thread.'

/** What is said of the answers a person gave on a page. Claude reads it, and the person sees it in place of their message. */
export const answersTexts = {
  summary: 'Takes in what the person answered on the page of show, also where no message of it came',
  block:
    'What the person pasted, or what a call that answers named has read: the lines from "orchestra answers <page> round <round>" ' +
    'on. Without it, the program reads what they sent from the page.',
  inConversation: 'True where they answered the page here in their own words instead, so that it waits no more.',
  oneAlone: 'give "block" or "inConversation", and not both',
  noBlock: '"block" holds no answers from a page: their first line reads "orchestra answers <page> round <round>"',

  // `isWhole` is whether each of them is recorded, and none stands below as asked anew since.
  opening: (page: string, round: number, path: string, isWhole: boolean): string =>
    `The person's answers to page ${page}, round ${String(round)}. ` +
    (isWhole
      ? `All of them are recorded, word for word, in ${path}: write them down nowhere else.`
      : `They are recorded, word for word, in ${path}, but for each whose line says that it is not.`),
  openingAgain: (page: string, round: number, path: string, isWhole: boolean): string =>
    `The person sent page ${page}, round ${String(round)}, once more. What they changed is recorded in ${path}` +
    `${isWhole ? ': write it down nowhere else' : ', but for each whose line says that it is not'}. Their other answers stand.`,
  // One line for each item, in the page's order. `said` is one of the clauses below.
  item: (number: number, question: string, said: string, note: string | null, isMasked: boolean): string =>
    `${String(number)}. ${JSON.stringify(question)}: ${said}.` +
    (note === null ? '' : ` Note: ${JSON.stringify(note)}.`) +
    (isMasked ? ' Part of this looked like a secret and was not kept.' : ''),
  /** How an item stands. A note alone beside a recommendation can be a yes to it, a change of it or a question back. */
  stands: (decision: Decision | null, recommended: string | null, note: string | null): string => {
    if (decision !== null) return `${JSON.stringify(decision.answer)}${decision.isMarked ? '' : ', left as recommended'}`
    if (note === null || recommended === null) return 'not decided, so the question stays open'
    return (
      `they tapped nothing and wrote the note, so judge by it whether ${JSON.stringify(recommended)}, which was recommended, holds, ` +
      'and ask only where it leaves that open'
    )
  },
  /** The same as it stands in the file of what the person said, or `null` where they said nothing of it. */
  recorded: (decision: Decision | null, recommended: string | null, note: string | null): string | null => {
    if (decision === null) {
      if (note === null) return null
      return `${recommended === null ? 'Not decided' : `Nothing tapped, and ${recommended} was recommended`}. Note: ${note}`
    }
    const answer = decision.isMarked ? decision.answer : `${decision.answer} (left as recommended)`
    return note === null ? answer : `${answer}\nNote: ${note}`
  },
  /** `said` is one of the clauses above. */
  anew: (said: string, later: number): string => `${said}, but not recorded, since round ${String(later)} asks it anew`,
  unmarked: 'What they left as recommended is answered too, unless they said something else of it in this conversation.',
  /** Where nothing on the page is open any more, which ends what `goOn` has Claude do. */
  waitsNoMore: 'The page waits for nothing more, so give its link no longer.',
  builtAfter: (later: number): string =>
    `Round ${String(later)} was built since, so look whether something there rests on an earlier answer.`,
  unsent: (count: number): string =>
    `Since then they marked or wrote at ${questions(count)} on the page and did not send it, so that counts for nothing yet.`,
  ending: `Reply here from this, and go on with the work. ${leavePage}`,
  /** Where they come while Claude works. */
  endingWithin:
    'They came while you work. Finish the step under way, then do first what they change or stop, and go on with the work. ' +
    leavePage,
  /** Where they came before a further round that Claude wanted to show. */
  endingUnbuilt: `No page was built, since these answers came before it. Go by them, and call show again with what is still to be asked. ${leavePage}`,
  endingOver: `Reply here from this. The work has ended: what these answers ask for beyond it is a later wish of it. ${leavePage}`,
  again: (page: string, round: number): string =>
    `What the person sent of page ${page}, round ${String(round)}, is recorded already, so there is nothing to do. ${leavePage}`,
  /** Where the turn was stopped for a press whose own notice did not come. */
  fetch: 'The person sent answers from the page: call answers without any field, and then go on with the work.',
  /** Behind the turn that gave them the page. */
  goOn:
    'The person has the page now. Go on with the work that does not wait for its answers. Until they have answered, end each turn ' +
    'with its link on a line of its own, since only the last message of a turn is sure to reach them whole. Where no work is left ' +
    'after all, that one line is enough.',
  settled: 'The page waits for no answers any more. What the person said of it in this conversation counts.',

  // Why nothing was recorded
  noPage: 'Nothing was recorded: the work of this conversation has no page that asks something.',
  noLink: 'Nothing was recorded: the page is a file on this computer, whose button copies the answers. Ask the person to paste them here.',
  notSent: (round: number, count: number): string =>
    `Nothing was recorded: the person has not sent round ${String(round)} of the page yet. ` +
    (count === 0 ? '' : `They have marked or written at ${questions(count)}, which counts for nothing until they press "Send" there. `) +
    'Tell them so where they think that they did.',
  noRound: (page: string, round: number): string => `Nothing was recorded: the page "${page}" had no round ${String(round)}.`,
  faulty: (faults: readonly string[]): string =>
    'Nothing was recorded, since these answers do not fit what the page asked. The person can give them again from the page.\n' +
    faults.map((fault) => `- ${fault}`).join('\n'),
  /** `call` is what Claude can do in the program's place, `null` where it can as little, and `why` one of the four below. */
  unread: (why: string, call: { readonly tool: string; readonly input: object } | null): string =>
    `Nothing is recorded yet. The person's answers are kept on their page, and orchestra could not read them there: ${why} ` +
    (call === null
      ? 'Tell'
      : `Call ${call.tool} with ${JSON.stringify(call.input)}. What it reads has a text under "block": then call answers with that ` +
        'text, unchanged, in its field "block". Where that fails too, tell') +
    ` the person that nothing is lost, and ask for their answers here. ${leavePage}`,
  missing: "this conversation has none of Claude Code's page tools.",
  deny: "a permission rule of the person's keeps Claude from reading them.",
  ask: 'a permission rule of theirs wants them to be asked first.',
  said: (why: string): string => `the page tools said: ${asOneLine(why)}`,
  /** For a conversation that the answers reached and that does not hold the page's work. */
  elsewhere:
    'Nothing was recorded here, since this conversation holds no work of orchestra with that page. Tell the person in one ' +
    'sentence that nothing is lost and that their answers belong in the conversation that gave them the page. Only where this is that ' +
    'conversation, or that one is closed, tell them to type /orchestra:start here; once the work is open, call answers, with ' +
    `"block" where the answers stand below. Do nothing else about these answers. ${leavePage}`,
  broke:
    'Something in orchestra broke while it recorded these answers, so some of them may not be recorded. Call answers once, with ' +
    `"block" where the answers stand below: it records what is missing. ${leavePage}`,
  /** Behind a text that says that something was not recorded, so that nothing the person wrote is lost. */
  asSent: (block: string): string => `These are the answers as they came:\n\n${block}`,
}
