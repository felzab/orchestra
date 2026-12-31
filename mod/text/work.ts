// What `begin` and `open` say of a work.
import type { Level, Work } from '../core/work.ts'
import { awayTexts } from './away.ts'
import { counted, inConversation, listed, moment, quoted } from './words.ts'

/** How many weeks on a plan one on Ultra holds, by Anthropic's own pages: https://support.claude.com/en/articles/17728952-what-is-the-ultra-plan */
const weeksOnUltra: Readonly<Record<string, number>> = { max_20x: 1, max_5x: 2, pro: 10 }

/** Else what they wrote themselves would lie in no commit once Claude has changed the file. */
const savesFirst =
  'One of theirs that this work has to change goes first into a commit of its own, once open has said on which branch: that file alone, by its path and as it stands, unless it may hold a secret.'

const byPage = (page: string): string =>
  `Where the page of /orchestra:start stands whole above, go on by it; where it is missing or cut short, read ${page}.`

export const workTexts = {
  // How it was started
  nobodyThere:
    'A script typed this start, so nobody can answer. Open no dialog, whatever else stands here or on a page, leave guide/waiting.md, and name in the reply what you would have asked. ' +
    'Go on only where the words of the request themselves say yes beforehand. Otherwise open no work and send out no agent: say in the reply what "Shall I build this?" would say.',

  // What waits
  noneWaits: 'No work waits in this folder.',
  severalWait: (names: readonly string[]): string =>
    `Several works wait in this folder, and none was taken: ${quoted(names)}. Ask which one, and call begin with it in work.`,
  notWaiting: (name: string, names: readonly string[]): string =>
    `No work "${name}" waits in this folder. ${names.length === 0 ? 'None does.' : `These do: ${quoted(names)}.`}`,
  /** `isCutOff` is whether somebody was sent to check it who has given no answer that counts. */
  waits: (work: Work, answers: string, isCutOff: boolean): string =>
    `The work "${work.name}" waits here. The last step in it was ${moment(work.workedAt)}. ` +
    `What they asked for, answered and agreed to stands in ${answers}: read it first. ` +
    (work.stoppedAt === null ? '' : 'They stopped it, and open lifts that stop. ') +
    (isCutOff ? 'Its check has no answer that counts: it was cut off, or still runs in another conversation. Open and end say what is still to be checked. ' : '') +
    `To go on with it, call open with "${work.name}" in work.`,
  /** Behind what `unreadShares` in mod/text/check.ts says. */
  givesCall: 'Open gives the call for it.',
  /** Of a page of questions, for whoever takes the work up and behind a compaction, where nothing else names it. */
  pageWaits: ({ title, count, at }: { readonly title: string; readonly count: number; readonly at: string }): string =>
    `The page "${title}" at ${at} waits for ${counted(count, 'answer')} of theirs. Ask none of its questions anywhere else, and build no other page meanwhile.`,
  goesOnWaiting: (names: readonly string[]): string => `These works go on waiting here: ${quoted(names)}.`,
  isOpenHere: (name: string): string =>
    `The work "${name}" is open in this conversation. Where their words change it, call open with "${name}" in work and wish at true.`,
  nextStage: ({ name, nextStage }: Work, answers: string): string =>
    `The work "${name}" goes in stages, and the last one has ended. The next one: ${nextStage ?? ''} What they asked for and agreed to stands in ${answers}: read it before you ask or build. ` +
    `Open begins it, with "${name}" in work. Where they no longer want it, call end with "${name}" in work and their words in endsWork.`,
  leftToDo: (name: string, words: string): string => `Say once in your first reply what is still theirs to do from the work "${name}": ${words}`,
  folderGone: ({ name, folder }: Work, answers: string): string =>
    `The work "${name}" is not finished, and its folder ${folder} is no longer there. Where this folder is that one, renamed or moved, there are two ways: ` +
    `they give it back its old name or place and type /orchestra:start there, or a new work goes on here with what stands in ${answers}.`,
  /** A record that cannot be read. */
  unreadable: (why: string): string =>
    `Tell them that a file of a work cannot be read, that nothing is written over it, and that this work is left out until it is mended: ${why}.`,

  // Another conversation
  atWork: ({ name, title }: Work, isNew: boolean): string =>
    `${isNew ? 'Unless they want an answer or a review alone, which stops nobody, ask' : 'Ask'} before anything else: "'${name}' was worked on in ${inConversation(title)} in the last minutes. If you go on here, that conversation finishes what it is doing now and then stops. Nothing it has saved is lost. ` +
    (isNew ? 'For a different piece of work, open a conversation with a folder of its own: switch on Worktree in the app, or start claude --worktree <name> in a terminal. ' : '') +
    `Go on here${isNew ? ' all the same' : ''}?" On a no change nothing and stop.`,
  lastWorkedOn: ({ name, title, workedAt }: Work): string =>
    `Say in one sentence: '${name}' was last worked on in ${inConversation(title)} ${moment(workedAt)}; if that one is still open, it finishes what it is doing now and then stops.`,

  // What a new work has to settle first
  nothingFirst: 'Nothing has to be settled before a new work here.',
  levelSet: (level: string): string => `The person set the level "${level}" for their works, so give no other one in way unless they ask for it.`,
  /** `wrong` holds a sentence for each value in the settings files that does not count. */
  wrongSettings: (wrong: readonly string[]): string => `Tell them in your first reply: ${wrong.join(' ')}`,
  loose: (files: readonly string[]): string =>
    `In no Git commit here: ${listed(files)}. They are the person's, or an earlier work left them half made. Leave each as it is and in no commit of yours, and name in the closing message those that touch this work. ${savesFirst}`,
  /** The same as a work is taken up behind a break. */
  leftLoose: (files: readonly string[]): string =>
    `In no Git commit here: ${listed(files)}. The break left them so in the middle of a step of yours, or they are the person's: look at each before you build on. ${savesFirst}`,
  /**
   * From 39 trials of December 2026 and three large works that were measured then, of 47, 152 and 467 minutes. A week on Ultra
   * holds about 6.7 million weighted tokens for each percent, and they took 3.7, 9.9 and 42.7 million. `tier` is the plan as
   * Claude Code names it.
   */
  figures: (tier: string | null): string => {
    const weeks = weeksOnUltra[tier ?? '']
    const share = (points: number): string => String(Number((points * (weeks ?? 1)).toFixed(1)))
    return (
      'For "Shall I build this?": a work mostly takes under 10 minutes where one agent checks and under 20 where two do, and up to 45 with a whole new look or a workbook. ' +
      'One of about 6,400 to 28,700 changed lines took 47 to 467 minutes' +
      (weeks === undefined
        ? '. Say nothing of their week, since nobody can tell how much their plan holds.'
        : ` and about ${share(0.55)} to ${share(6.4)} % of a week on their plan, and a small one takes less than 1 %. Say that it is a rough guess.`) +
      ` Where nothing is to be asked, tell them before you build, in one sentence, how long a large work takes${weeks === undefined ? '' : ' and how much of their week'}.`
    )
  },
  leftOfWeek: (share: number, stop: number): string =>
    share < stop
      ? `${String(share)} % of this week is used, and new work stops at ${String(stop)} %. Where it needs more than is left until then, say so in that question and ask beside it which part comes first.`
      : `Say in that question: "${String(share)} % of your weekly limit is used, and no new work begins from ${String(stop)} % on. To change that, type /orchestra:setup."`,

  // What `open` answers
  opened: (name: string, level: Level): string =>
    `The work "${name}" is open${level === 'unchecked' ? ', and nobody checks it, so say that in the closing message' : `, at the level ${level}, so ${level === 'thorough' ? 'at least two agents check' : 'an agent checks'} it`}.`,
  nameTaken: (given: string, name: string): string => `The name "${given}" was taken, so this work is named "${name}" from now on.`,
  goesOn: (name: string): string => `The work "${name}" goes on in this conversation.`,
  /** `level` is that of the check that covers the wish. */
  wishTaken: (name: string, level: Level): string =>
    `The work "${name}" takes the wish in${level === 'unchecked' ? '. Nobody checks this wish, so say that in the closing message' : `, and its check at the level ${level} covers it`}.`,
  answers: (path: string): string =>
    `What they have written since they typed the start, and each answer of theirs, is written down by itself in ${path}, so copy nothing there. ` +
    'What they wrote before that and still want stands there only by `agreed`: where you left it out, call open once more with it.',
  /** For a work that somebody has checked by now, whose further check `end` asks for. */
  wasChecked: (reports: readonly string[]): string =>
    `It was checked before, and what was found stands in ${reports.join(', ')}: correct what of it is true, still stands and was not left on purpose. What is still to be checked end says.`,
  /** For a work that nobody has checked yet since the last wish. */
  wasFound: (reports: readonly string[]): string =>
    `An agent has already looked at one side of what is built, and what it found stands in ${reports.join(', ')}: correct first what of it is true and still stands, and commit.`,
  /** For a review. */
  wasReviewed: (reports: readonly string[]): string =>
    `What was found so far stands in ${reports.join(', ')}: read it before you give the answer.`,
  needsBuild: 'It changes nothing, as a review or an answer. Where they want it built after all, first call begin with `new` at true, which says whether another conversation builds here, and then open again with "build" in kind.',
  /** What the person is shown as a new work begins. `isAsked` is whether Claude Code asks them about each command. */
  begins: (isAsked: boolean): string =>
    `Before you leave, press "${awayTexts.button.leave}" above the message box or type /orchestra:away.` +
    (isAsked
      ? ' Claude Code will often ask for your permission: it asks less once you choose "Auto" under the message box, or by Shift+Tab in a terminal.'
      : ''),
  goesOnShown: 'Your stop is over: orchestra goes on with the work.',
}

/** Behind the sentence on why this conversation stops. `count` is how many agents were at work from it. */
const agentsStopped = (count: number): string =>
  count === 0
    ? ''
    : ` It stopped ${count === 1 ? 'the agent that was' : `the ${String(count)} agents that were`} at work from here. Nothing they wrote is deleted.`

export const sessionTexts = {
  wentOn: (name: string, title: string | null, stopped: number): string =>
    `The work "${name}" went on in ${inConversation(title)}, so orchestra writes nothing from here any more. Type /orchestra:start to go on here.${agentsStopped(stopped)}`,
  /** `other` is the work that another conversation began in this folder. */
  gaveWay: (name: string, other: string, stopped: number): string =>
    `The work "${name}" stopped here, since another conversation began the work "${other}" in the same folder. Nothing it saved is lost. Type /orchestra:start to go on with it here.${agentsStopped(stopped)}`,
  wentOnForModel: (sentence: string): string =>
    `The person was just shown this: "${sentence}" Until they type /orchestra:start here, do not go on with that work: change no file for it and start no agent. If they ask for it, tell them the same. Answer everything else as in any other chat.`,
  compacted: (name: string, page: string, answers: string): string =>
    `This conversation was compacted. The work "${name}" goes on: read again first what the person asked for, answered and agreed to, in ${answers}. ` +
    byPage(page),
  startWasPasted: (page: string): string =>
    `The person pasted /orchestra:start with their request, and Claude Code runs no command in a paste. It counts as typed. ${byPage(page)}`,
}
