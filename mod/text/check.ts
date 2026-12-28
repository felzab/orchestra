// What the program says of the check of a work: one conversation builds it, and fresh agents look at it.
import type { Changes } from '../core/changed-lines.ts'
import { fenceOf } from '../core/report.ts'
import { type Level, linesOfLargeCheck, linesOfOwnSize } from '../core/check.ts'
import type { Errand, Work } from '../core/records.ts'
import { namedAtMost } from './end-waiting.ts'
import { grouped } from './estimate.ts'
import { moment } from './holder.ts'

const block = (text: string): string => `---\n${text.trim()}\n---`

/** How a line behind the prompt opens that gives an agent one harm alone. */
const harmOpening = 'Make this happen:'
/** How the line behind the prompt opens that names two things the work keeps, each of which whoever checks is to follow. */
const keptOpening = 'Two things kept here:'
/** The line behind the prompt that has an agent read how the work is made and check nothing. */
export const howMadeLine = 'How is it made?'

/** How the call of a check becomes the one that has somebody read how the work is made. */
const asReader = `alone, with the next free number in its name and path and the line "${howMadeLine}" in place of whatever stands behind its prompt`

/**
 * The order of whoever checks. An order in nearly these words was tried on two works against a page of steps, a shorter page
 * and one harm to look for, and named the most of the faults that were known, though from few readings. So nothing is added
 * that merely sounds sensible.
 */
export const checkOrderTexts = {
  /** `scratch` is the folder of an agent that gets no copy, and else `null`. What it leaves elsewhere it may not delete again. */
  opening: (where: string, scratch: string | null): string =>
    `Please review this work with fresh eyes. It was made by somebody else: you did not build it. ${where} Try things out in ${scratch === null ? 'your copy' : `\`${scratch}\``}. Temporary files go there too, none into \`/tmp\`, and you delete them before you answer. Let no trial change a file or an account of the person's or reach a real person, as a mail would.`,
  commit: (commit: string, base: string): string => `The work to check stands at the commit ${commit}, as your copy does; ${base} is the state before.`,
  /** Of a result that no commit since the start holds. `hasPlace` is whether Claude said behind the prompt where it stands. */
  noCommit: (folder: string, hasPlace: boolean): string =>
    `The work to check stands in \`${folder}\`${hasPlace ? ', or where the next lines say' : ''}.`,
  request: (words: string): string => `What the person asked for, in their words:\n\n${block(words)}`,
  /**
   * For whoever checks more than `linesOfLargeCheck`, behind two examples of the work that Claude names, and behind these in a
   * review too, of whose size orchestra knows nothing. Readers with it named 16 and 13 of 25 known faults, and the general
   * order alone none of those 16.
   */
  follow:
    'Follow each thing that is kept, from where it is written to every place that reads it, also where it is told late or put right afterwards. Where do two places not agree?',
  answers: (given: readonly { readonly question: string | null; readonly answer: string; readonly note: string | null }[]): string =>
    `What they were asked on the way, and what they answered:\n\n${block(given.map(({ question, answer, note }) => `${question === null ? '' : `Asked: ${question}\n`}Answer: ${answer}${note === null ? '' : `\nTheir note: ${note}`}`).join('\n\n'))}`,
  /** Of the project's own goals. Whoever has one harm alone gets none, since its order says to leave all else. */
  goals: (path: string): string => `What holds for everything in this project stands in \`${path}\`: hold the work against it too.`,
  /** Of orchestra's own settings, whose form nobody else on the computer can tell. `faults` is what of them does not count. */
  settings: (path: string, faults: readonly string[]): string =>
    `\`${path}\` holds settings of orchestra, the program that gives you this order, which has read them and ${faults.length === 0 ? 'takes each one, so their names and their form are right.' : `does not take all: ${faults.join(' ')}`}`,
  all: 'Please check all of it.',
  /**
   * In its place where a stage or a part was checked before. `seen` is the commit looked at then. In published measurements
   * and in orchestra's own, what a later part of a large work breaks is mostly what stood before it.
   */
  allSince: (seen: string, commit: string): string =>
    `Please check all of it, in two steps. It was checked before, at the commit ${seen}: read first what came since, as \`git diff ${seen} ${commit}\` shows it. ` +
    'Then try whether what stood before still does what was agreed, each thing the person asked for and answered above, since a later part breaks or forgets that most often.',
  /** Behind the one harm, where somebody with one harm had looked before. */
  harmSince: (seen: string, commit: string): string =>
    `The work was checked before, at the commit ${seen}. Begin with what came since, as \`git diff ${seen} ${commit}\` shows it, and then try the same in what stood before.`,
  /**
   * The words on the tests found a test that holds nothing in each of six readings of small works, and every harm was tried in
   * them all the same. In a large one a break for each thing asked for took most of the time and found nothing of weight, so
   * the breaks have a bound and wait until the harm was tried.
   */
  oneHarm: (harm: string, hasTests: boolean): string =>
    hasTests
      ? [
          'Please do only two things, and leave all else to somebody else.',
          `First, in as many ways as people, files and days allow: make this happen: ${harm}.`,
          'Only then look at the tests. Choose at most ten lines of the work in all, those whose loss would do the most harm: which test would fail without each? ' +
            'Break it in your copy, run only the test files that touch it, and put it back. Run the whole suite once, at the end. ' +
            'A test that claims what it does not hold is a fault: it stays green, or checks something else than it says. So is it ' +
            'where the work took out a test from before or made one hold less, and nothing that was asked for wants that. ' +
            'Name a missing test only where otherwise nobody would see the harm.',
        ].join('\n\n')
      : `Please try only one thing, in as many ways as people, files and days allow, and leave all else to somebody else: make this happen: ${harm}.`,
  /**
   * For whoever reads how the work is made. In one work a reader with these words named 37 points, 28 of them worth the
   * change. Asked for both at once, a check named 10 of those 28 and fewer faults.
   */
  howMade: [
    'Please read only how this work is made, and leave its faults to somebody else. You will have to keep all of it for years: the front end and the back end, its data, its tests and checks, the build and CI, how it is set up and run, and its documents. What follows holds for all of it.',
    '',
    'First learn what the project has: its own instructions, its helpers, the settings of its checkers and the versions installed. Then read each file that changed, or all where none did. Last, look across all of it, older parts too, since each piece may be well made by itself. Look for:',
    '',
    '1. the same logic or the same fact in more than one place, also in other words, and a list kept by hand that has to match another;',
    '2. what the language and its standard library, the platform, a library here or a helper of the project already does, such as quoting a table, sorting or making an id;',
    '3. a way round something: a symptom mended and the cause left, text written only to be read back, an answer made up, a check switched off;',
    "4. a function or file that does several things, a name or comment that misleads, a part in the wrong place, such as a server's setting that a release needs and does not carry;",
    '5. an outdated interface, or a tool used in another way than its documentation says;',
    '6. work that grows faster than the data, such as a query for each row, or that is done twice, or waits though nothing makes it wait, such as the steps of CI: take their times from a run that is over, as `gh run view` shows it, and start none;',
    '7. a test that stays green when what it names breaks, or that holds how and not what, and a step of set-up, release or restore that no script or CI job ever runs.',
    '',
    'Then a pass of its own, from the wishes and the answers above: go through the pages, options, special cases, layers, stored fields and documents that this work made, and ask of each which wish or which likely harm needs it. Name what none needs, and everywhere what nobody uses or reads, even if a repair brought it in or you see no simpler form, and say what would be lost without it.',
    '',
    'Name a point only where you would make the change yourself. Leave out taste, whatever saves a line or two, and what only looks alike. What guards against real harm stays. Check each point: search for every caller, or try the change in your copy with the tests that touch it. For each, the weightiest first: all its places, what it costs whoever changes this next or what could go wrong unseen, what stands there instead in a few lines, and what the change could break. Put a point whose change the people would notice into a list of its own. If nothing is worth a change, say so.',
  ].join('\n'),
  /** For whoever `end` has sent out for what was built after an earlier check, as a line behind the prompt, by which `errandIn` knows them, and in their order. */
  further: (commit: string): string => `The newest part is all that changed since the commit ${commit}, and no check has reached it yet.`,
  /** Behind the prompt of whoever goes out in place of one that checked and would cost more to wake. `errandIn` reads it. */
  inPlace: (checker: string): string => `This check takes the place of ${checker}.`,
  /**
   * What that one left. `message` was written to it, and the files it names count as named to the new one. One on a wish
   * holds a block of the person's words, so another fence stands around it.
   */
  left: (checker: string, reports: readonly string[], message: string): string =>
    `${checker} checked this work before you and runs no longer. What it found stands in ${reports.map((path) => `\`${path}\``).join(', ')}. ` +
    `This message was written to ${checker} and is yours now:\n\n${[fenceOf(message), message.trim(), fenceOf(message)].join('\n')}`,
  /** In place of `all`. `seen` is the commit that one looked at last. */
  changed: (seen: string, commit: string): string =>
    `Please check what changed since the commit ${seen}, as \`git diff ${seen} ${commit}\` shows it. Try each point of the message again, ` +
    'and look for what the change broke elsewhere. The rest was checked before, so read of it only what this needs.',
  /** Behind the one harm, in place of one that had it. */
  changedOfHarm: (seen: string): string => `Begin with what changed since the commit ${seen} and with what the message names.`,
  answer: (browser: string | null): string =>
    'Report each fault, the most serious first: file and line, the exact steps, what happens, what should happen, how serious it is for the person, and whether you saw it or only suspect it. ' +
    checkOrderTexts.closing(browser),
  /** `browser` is the path of the one that stands here, or `null` where none was found. */
  closing: (browser: string | null): string =>
    (browser === null ? '' : `The browser here is \`${browser}\`, so look for no other. `) +
    'Start a browser only with `--headless --disable-gpu --disable-features=msImplicitSignin`, and open no window. End every command you started before you answer: your last message is all that arrives.',
}

/** What fills the gap in the line of `lines` that is this sentence, or `null` where none is. */
function gapIn(lines: readonly string[], sentence: (gap: string) => string): string | null {
  const [before = '', behind = ''] = sentence('\n').split('\n')
  const line = lines.find((one) => one.startsWith(before) && one.endsWith(behind))
  return line === undefined ? null : line.slice(before.length, line.length - behind.length)
}

/**
 * What the lines behind the prompt of a call send an agent out for. The two sentences that orchestra gives stand each on a
 * line of its own, the line on how it is made anywhere, and behind the opening of the harm all is the harm.
 */
export function errandIn(behind: string): Errand {
  const lines = behind.split(/\r?\n/)
  const { further: since, inPlace } = checkOrderTexts
  const further = gapIn(lines, since)
  const succeeds = gapIn(lines, inPlace)
  const given = [...(further === null ? [] : [since(further)]), ...(succeeds === null ? [] : [inPlace(succeeds)])]
  const rest = lines.filter((line) => !given.includes(line)).join('\n')
  const own = rest.replace(howMadeLine, '')
  const [, where = own, harm] = new RegExp(`^([^]*?)\\b${harmOpening}\\s*([^]+?)[\\s.]*$`).exec(own) ?? []
  return { where: where.trim(), harm: harm?.replace(/\s+/g, ' ') ?? null, asks: own === rest ? null : 'howMade', further, succeeds }
}

/** Whether Claude named two things the work keeps, as section 5 of the start page has it do for a large check. */
export const namesKept = (where: string): boolean => where.includes(keptOpening)

/** What is said of a later wish. */
export const wishTexts = {
  /** Has whoever checked the work check the wish too. What is `null` Claude fills in. */
  message: (wish: string | null, base: string, commit: string | null): string =>
    [
      `The person has a further wish, in their words:\n\n${wish === null ? '<the wish>' : block(wish)}`,
      `It is built on the commit ${base} and stands at the commit ${commit ?? '<commit>'}. Bring your copy there first: \`git checkout --detach ${commit ?? '<commit>'}\`.`,
      'Please check what changed.',
    ].join('\n\n'),
  /** `ids` are those of the entries that the ended work had left in the project's list. */
  takenBack: (ids: readonly string[]): string =>
    `What the work had left in this project's list is its own again, and \`settle\` finds it by its number alone now: ${ids.map((id) => `\`${id}\``).join(', ')}.`,
}

/** Behind the message to somebody who may be gone, as one that worked for an earlier conversation is. */
const orElse = (call: string): string => `Where it does not arrive and no other call comes in its place, make this one, as it stands:\n${call}`

const agents = (count: number): string => (count === 1 ? 'A fresh agent' : `${String(count)} fresh agents`)
const lines = (count: number): string => (count === 1 ? '1 line' : `${String(count)} lines`)

/** The files by their names, and of many the first alone. */
function files(paths: readonly string[]): string {
  const named = paths.slice(0, namedAtMost).map((path) => `\`${path}\``)
  const rest = paths.length - named.length
  return [...named, ...(rest === 0 ? [] : [`${String(rest)} more`])].join(', ')
}

const changedIn = (count: number | null, paths: readonly string[]): string =>
  count === null ? `${files(paths)} changed` : `${lines(count)} changed in ${files(paths)}`

/** Those who looked at the last commit that was checked, where not all looked at that one alone. */
interface Later {
  readonly count: number
  /** Whether each of them had looked before. */
  readonly isAgain: boolean
}

export const checkTexts = {
  // What `open` says
  /** `call` is the `Agent` call as it stands. */
  makeCall: (call: string): string =>
    `Once all is built and committed, make this call as it stands. The file it names is written when you make the call:\n${call}`,

  /** The same once somebody has checked it or is at it, for whoever goes on with the work later. `reports` are the pages of what was found. */
  makeLaterCall: (call: string, reports: readonly string[], kind: Work['kind']): string =>
    `Somebody has checked it already or is checking it now. ${reports.length === 0 ? '' : `What was found stands in ${reports.map((path) => `\`${path}\``).join(', ')}: read it${kind === 'build' ? ', and correct what of it is true and still stands' : ', and put what of it is true into your answer, also where that stands in a file, and change nothing else'}. `}What is built behind that and is more than a correction, such as the next part, is checked by this call, as it stands, once it is committed; of a correction \`end\` says who looks at it. The file it names is written when you make the call:\n${call}`,

  sendWish: (name: string, message: string): string =>
    `Once it is built and committed, send \`${name}\`, who knows the work, this one message. Where it does not arrive and no call comes in its place, or the wish changed more than about ${String(linesOfOwnSize)} lines, call \`end\`, which gives the call of somebody fresh.\n\n${message}`,

  /** Behind a wish that needs no check, in a session with a level that has one, whether or not that one was made by now. */
  keepsCheck: (level: Level): string =>
    `The level stays "${level}" for what was built before this wish. Where its check has not gone out yet, that check takes the wish in; otherwise the wish gets none.`,

  /** Behind the result of a call that sends out a check, also of one that looks for one harm alone. `isSince` is whether all of it was checked before. */
  grown: (count: number, isSince: boolean): string =>
    `${lines(count)} changed since ${isSince ? 'all of it was last checked' : 'the start, and no check of all of it has come back yet'}. Such a check is due: build nothing more on them until it is back and what it names is corrected.`,

  /** Why a first check that covers no change does not go out, as where the work stands on another branch or in no commit. */
  nothingToCheck:
    'This check has nothing to look at: the commit it would get holds no change since the start, and nothing behind the prompt says where to look, so commit the result where this folder stands, or write behind the prompt where it is, or the text itself, and make the same call again.',

  /** Why a large check waits, where nobody has answered yet on how the work is made. `reader` is who reads it now, or `null`. */
  unread: (reader: string | null): string =>
    reader === null
      ? `More than about ${grouped(linesOfLargeCheck)} lines are to be checked, and nobody has read how they are made. First make this call once, ${asReader}. ` +
        'Correct what its answer names, and then make this one again. Where most of these lines are data or were written by a program, that reading can be left out.'
      : `\`${reader}\` is still reading how it is made. Wait for its answer, correct what it names, and then make this call again.`,

  /**
   * Behind the answer of whoever read how the work is made. A work that builds nothing, such as a review, changes nothing. The
   * bound on tests was tried, the one on growing work was not.
   */
  correct: (kind: Work['kind']): string =>
    kind !== 'build'
      ? 'Change nothing: what of these points is true belongs in what you tell the person.'
      : 'Of each point above decide: change it in all its places, or leave it, and say in one line of the closing message what you left and why. Points with one cause get one change. Nothing changes for whoever uses it: no page, sum, mail or permission, and data stored before is still read, so a stored field stays where the program may be in use. What they would notice the person decides: ask all of that in one dialog before the check goes out, and build none of it before. No change may add work that grows with the data: one query stays one. Run the tests that touch a point, then commit it by itself. After the last run all tests once, and compare once with the state before the first of these commits: every page, sum, mail and file, also over data that the old version wrote. Change a test that a point names, and any other only where it checked how something is done and not what comes out. Leave a point whose change would need a special case of its own. Then send out the check.',
  /** The same for whoever goes on with the work later, in front of the call. `page` holds that answer. */
  correctFirst: (page: string, kind: Work['kind']): string =>
    `Somebody has read how the work is made, and what they named stands in \`${page}\`. ${kind === 'build' ? 'Work off what of it is still open before you make the call below. ' : ''}${checkTexts.correct(kind)}`,
  /** In its place where `reader` broke off before it answered, as where its conversation ended. */
  readerLost: (reader: string): string =>
    `\`${reader}\` was to read how the work is made and broke off before it answered. Make the call below once before, ${asReader}, and wait for its answer.`,

  // How far it is, in `status` and `begin`
  noneYet: 'Nothing is committed yet.',
  built: (commits: number): string => `Built so far: ${commits === 1 ? '1 commit' : `${String(commits)} commits`}.`,
  uncheckedYet: 'Nobody has checked it yet.',
  checking: (count: number): string => (count === 1 ? 'One agent is checking it.' : `${String(count)} agents are checking it.`),
  /** Behind any of these. */
  reading: 'An agent is reading how it is made.',
  /** `since` is `null` where the result is in no commit. */
  checkedAt: (at: string, since: Changes | null): string => {
    if (since === null) return `Checked ${moment(at)}.`
    const { paths, changedLines, hasUncounted } = since
    if (paths.length === 0) return `Checked ${moment(at)}. No commit changed anything since.`
    const what = hasUncounted ? (paths.length === 1 ? '1 file' : `${String(paths.length)} files`) : lines(changedLines)
    return `Checked ${moment(at)}. ${what} changed since, which nobody has looked at.`
  },

  // Why `end` keeps the session open
  /** `what` is all of it, a wish that somebody fresh checks for its size, or what was built after the last check. */
  unchecked: (call: string, what: 'all' | 'wish' | 'part'): string =>
    `Nobody who did not build it has checked ${{
      all: 'it yet',
      wish: `the last wish yet, which changed more than about ${String(linesOfOwnSize)} lines`,
      part: `what was built after the last check yet, more than about ${String(linesOfOwnSize)} lines`,
    }[what]}. ` +
    `Commit what stands, and make this call as it stands:\n${call}`,
  wishUnchecked: (name: string, message: string, call: string): string =>
    `Nobody has checked the wish yet. Commit what stands, and send \`${name}\`, who knows the work, this one message:\n\n${message}\n\n${orElse(call)}`,
  orElse,
  oneMore: (name: string): string => `One more is asked for here, \`${name}\`, with the harm it is to make happen.`,
  /** What somebody is to make happen beside a check above `linesForOwnHarm`, and at `thorough` beside each large one. */
  missingHarm: `${harmOpening} I am told that everything is finished, and I rely on it, although something I asked for is missing and nobody says so.`,
  /**
   * `harm` is which one is asked for: this work's own, which Claude writes, or `missingHarm`, which the call holds, as it does
   * for both. Nothing tells which of the two has answered.
   */
  largeCheck: (call: string, harm: 'own' | 'missing' | 'both'): string => {
    const ofStage = 'Of a stage, say before the last line of the prompt what only a later one brings.'
    return `The check looked at more than about ${String(linesOfLargeCheck)} lines, so ${harm === 'both' ? 'two more are' : 'one more is'} asked for beside it. ${{
      own: `Make this call with one line more behind its prompt, "${harmOpening} " and this work's own harm`,
      missing: `${ofStage} Make this call`,
      both: `${ofStage} Make this call, unless one with its harm has answered beside this check, and one with the next number and this work's own harm in its place, unless that one has`,
    }[harm]}:\n${call}`
  },
  /** `changed` is `null` where Git counts no lines in a file. */
  lookAgain: (name: string, changed: number | null, commit: string): string =>
    `Since the check ${changed === null ? 'a file changed in which Git counts no lines' : `${lines(changed)} changed`}. ` +
    `Send \`${name}\` one message with the points and the commit ${commit}, which its copy goes to by \`git checkout --detach\`, and call \`end\` again.`,

  // What nobody checked, once it has ended
  /** `minutes` is `null` where nobody worked on it all the while. `isStage` is whether a further stage was named. */
  ended: (work: string, minutes: number | null, isStage = false): string => {
    const over = `${isStage ? 'This stage of the work' : 'The work'} ${work} has ended.`
    if (minutes === null) return over
    const whole = Math.round(minutes)
    return `${over} It took ${whole < 1 ? 'less than a minute' : whole === 1 ? '1 minute' : `${String(whole)} minutes`} from its start to this end.`
  },
  stageNamed: (work: string): string =>
    `The next stage is written down. Once this one is brought in, or left on its branch for a pull request, \`open\` with the name "${work}" begins it, here or in a new conversation, where \`begin\` names it.`,
  stageMayBeOpen: (work: string, stage: string): string =>
    `Before this session the next stage of "${work}" was: ${JSON.stringify(stage)}. Where this session did not build all of it, call \`end\` once more with what is still to be built in "nextStage", or no later start names it.`,
  /** `numbers` are those of the rulings that hold such a list. */
  listMayBeOpen: (work: string, numbers: readonly number[], path: string): string =>
    `They agreed to a list, which stands as ${numbers.length === 1 ? 'ruling' : 'rulings'} ${numbers.join(', ')} in ${path}. Whatever is still open in it has to be opened under the same name, "${work}": ` +
    'then call `end` once more with what comes next in "nextStage", so that a new conversation finds it too.',
  /** For Claude, with what the week's figure says. */
  ifAsked: (week: string): string => `Only where they ask what it took of their week: ${week}`,
  /** Of a session opened as one that changes only words or a look. The program does not know whether that held. */
  onlyWords: 'Nobody checked it.',
  /** Behind it. `count` is as in `since`. */
  sinceStart: (count: number | null, paths: readonly string[]): string => `Since the start ${changedIn(count, paths)}.`,
  notChecked: 'Nobody who did not build it has checked it.',
  /** Behind either of the two, for Claude. */
  saySo: 'Say so.',
  /** `later` is how many of them looked at the commit `last` after somebody's first look, or `null` where one look was all. */
  checked: (count: number, first: string | null, last: string | null, later: Later | null): string => {
    const at = (commit: string | null): string => (commit === null ? '' : ` at ${commit}`)
    if (later === null) return `${agents(count)} checked it${at(first)}.`
    if (later.isAgain && later.count === count) return `${agents(count)} checked it${at(first)} and looked again${at(last)}.`
    const looked = later.isAgain ? `looked again${at(last)}` : `looked at a later state${last === null ? '' : `, ${last}`}`
    return `${agents(count)} checked it${first === last ? '' : `, first${at(first)}`}, and ${String(later.count)} of them ${looked}.`
  },
  nothingSince: 'No commit changed anything since then.',
  /** `count` is `null` where Git counts no lines in one of them. */
  since: (count: number | null, paths: readonly string[]): string =>
    `Since then ${changedIn(count, paths)}, which nobody has looked at.`,
  /** Of files that nobody was told of. */
  inNoCommit: (paths: readonly string[]): string => `In no commit, and looked at by nobody: ${files(paths)}.`,
  /** Of files that somebody who checked was told of. Git tells neither whether they looked nor what changed later. */
  toldOf: (paths: readonly string[]): string =>
    `In no commit, but named to whoever checked: ${files(paths)}. Only the report says whether ${paths.length === 1 ? 'it was' : 'they were'} looked at, and a change since then would show nowhere.`,
  /** `line` is one of `updateTexts`. */
  howUpdatesCome: (line: string): string => `Say too, in one sentence and wholly in their language, how new versions come, and by the one way for where they write now, since no end on this computer has said it yet. ${line}`,
  /** In its place for the person who typed the command. */
  askWhatFound: 'Ask Claude what the check found and what of it was left.',
  notReached: (reports: readonly string[]): string =>
    `What the check found stands in ${reports.map((path) => `\`${path}\``).join(', ')}. Say in plain words what nobody looked at and what they name as unchecked.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const checkSteps = {
  writeOrder: 'write the order of whoever checks the work',
  askCheck: 'see that somebody checked the work',
  nextCheck: 'name the call by which the work is checked',
  sayOutcome: 'say what came of the session',
  nameStage: 'name the next stage of the work',
  namePages: "say what is the person's to do",
  sayUpdates: 'say how updates come',
  giveFresh: 'order a fresh agent in place of one that rests',
}
