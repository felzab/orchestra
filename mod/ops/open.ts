// Makes a work's folder, or the record of the next session in one that stands.
//
// A kill can come between any two writes, so `work.json` decides: without it there is no work, and it is written whole.
// A new work is written in the order `held/`, `request.md`, `work.json`, log. After the first two a second `open` begins
// anew, and after the third it adds the log's line. A planned session is written in the order `held/`, `request.md`,
// `work.json`, `plan.json`, log, so that none is open without the new words of the person. A second `open` makes good what
// is missing, and adds no word twice. The workspace is judged before the first of these writes and made behind the last,
// so that git is touched only for a session that stands in the record.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, isFromPerson } from '../core/holder.ts'
import { isSessionName, refuseName, refuseTaken } from '../core/names.ts'
import { agentsFolder, logFolder, planFile, requestFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asWork, type PlannedSession, type Session, type Work } from '../core/records.ts'
import { addToRequest } from '../core/request.ts'
import { isSimple, knownChecker, type Level, levelOf, levels } from '../core/simple.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Operation, Outcome, Phase, Written } from '../core/types.ts'
import { nextCheckName } from '../io/agents.ts'
import { fetchBase } from '../io/base-level.ts'
import { readSettings } from '../io/config.ts'
import { askCredits } from '../io/extra-usage.ts'
import { readHeld, settleFolder, takeFolder } from '../io/holder.ts'
import { writeKept } from '../io/kept-answers.ts'
import { readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { isInBase } from '../io/merged-branch.ts'
import { type Change, changeJson, changeText, reach, readEntries, readJson, readLines, removeFile, writeJson } from '../io/store.ts'
import { leftName, waitingPlace } from '../io/waiting.ts'
import { maskWords, type Masked } from '../io/words.ts'
import { endUnreadable, endUnsettled, endUntaken, endUnwritten, ran, refuse, step } from '../io/work.ts'
import { findAstray, findNames, hasEndedHere } from '../io/works.ts'
import { nameTexts } from '../text/names.ts'
import { secretStrings } from '../text/secrets.ts'
import { sessionCutTexts } from '../text/session-cut.ts'
import { simpleTexts, wishTexts } from '../text/simple.ts'
import { noteByHand, statePage, workSteps, workTexts } from '../text/work.ts'
import { heldByHand, mineByHand } from './begin.ts'
import { callOfCheck, withoutHarm } from './check-order.ts'
import { outlives } from './end-waiting.ts'
import { type Judged, judgeWorkspace, makeWorkspace, type Wanted } from './open-workspace.ts'
import { tellFault } from './sections.ts'
import { findUnmerged } from './start-base.ts'
import { tookWork } from './taken.ts'

export function open($: EngineInterface): Operation {
  return {
    name: 'open',
    summary: 'Makes a new work, or begins a planned session of one',
    input: {
      type: 'object',
      properties: {
        work: {
          type: 'string',
          minLength: 1,
          description: 'One to three words in lower-case letters and digits, joined by hyphens.',
        },
        kind: {
          enum: ['build', 'research', 'question', 'review', 'plan'],
          description:
            'The sort of result asked for. A new work needs it. `review` is for a change that stands in Git as a range of commits, such as main..feature; going through a thing as it stands, such as a manual or a page, is `question`. With a later instruction leave it out, and the work keeps its own: build turns a work that only read into one that builds.',
        },
        request: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          description:
            'The request in the words of the person, one text for each sentence; a block they pasted stays one text. A new work needs it. For a work that is open here, for one without a plan that ended here or whose next stage `begin` names, or beside "session", a later instruction of theirs that changes what is made, which gets the next numbers.',
        },
        way: {
          enum: levels,
          description:
            'The level the work is checked at. Without it, the one the person set, or else thorough. With a later instruction, the level from then on. A work that goes by a plan is checked thoroughly.',
        },
        unchecked: {
          type: 'boolean',
          description:
            'True where only a few words or a single thing of the look change and a mistake shows at once, and no number that something reckons with, so that nobody checks it, unless more than about 300 lines change, whatever level the person set. It covers this request alone, and beside the level thorough it counts for nothing.',
        },
        wayReason: { type: 'string', description: 'Why it is checked at that level.' },
        session: { type: 'string', minLength: 1, description: 'The planned session to begin.' },
        place: {
          enum: ['stay'],
          description: "The person's word that no service syncs this folder, where `begin` has a doubt.",
        },
        base: {
          type: 'string',
          minLength: 1,
          description: "The branch the session begins at, where it is not the project's own.",
        },
      },
      required: ['work'],
      additionalProperties: false,
    },
    findMisfit: ({ kind, request, session }) => {
      // A later instruction for a work that is open needs no `kind`, and only the work's record tells one from a new work.
      const isNew = request !== undefined && session === undefined
      const isPlanned = session !== undefined && kind === undefined
      return isNew || isPlanned ? null : workTexts.needsFields
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runOpen($, call),
    byHand: [
      `Write no key, password or other secret into work.json or request.md, and put "${secretStrings.removed}" in its place.`,
      'For words to add to a work that stands, put each into its request.md under the next number, and go to the last step.',
      'For the kinds build and plan, and for a planned session, make nothing in a folder that a service syncs, and set up no Git in the home folder, at the root of a drive or in all of Desktop, Documents or Downloads. Where a sync is not sure, ask the person first.',
      `Read ${heldByHand}. Where it names another conversation whose session has no end, ask the person before going on, and open nothing while a session of the same work has none.`,
      `Make the work's folder in the data root, with work.json and request.md as ${statePage} describes them. The workspace is what git rev-parse --show-toplevel prints, and without Git the folder's path with forward slashes, on Windows as C:/Users/ada/shop.`,
      'For a planned session put each new sentence of the person into request.md under the next number, add its record to work.json, set kind there to build, and set its state in plan.json to running.',
      `Write this conversation into the folder's file in held/: ${mineByHand}.`,
      'For the kinds research, question, review and plan go to the last step.',
      "Where the folder has Git and a commit, make the session's branch by git switch --no-overwrite-ignore --no-track -c <branch> <base>, and then write it, its base and isBranchOurs at true into work.json. Where Git refuses, change nothing and tell the person what it said. The branch is named as the session. The base is the entry base in .claude/orchestra/config.json, or else the default branch of the remote, which git symbolic-ref --short refs/remotes/origin/HEAD prints; without either leave it out. Start from origin/<base> where there is no local branch of that name, or where git merge-base --is-ancestor <base> origin/<base> ends with 0. In work.json the base stands without origin/ in front. In a linked worktree make none, and write down the one that is checked out, with isBranchOurs at false.",
      'Write each part of this step into written/ before you take it. Where the folder has no Git, run git init -b main there, and set core.autocrlf to false and core.longpaths to true. Where it has Git and no commit yet, leave those three out. Where git config user.name or git config user.email prints nothing, set Orchestra and orchestra@localhost for this repository alone, since Git makes no commit without them. Write .claude/worktrees/, .env*, *.pem and ~$* into .git/info/exclude, and make one first Git commit of the rest without private keys and what the rules of the person deny. The sessions stay on that one branch, with isBranchOurs at false.',
      'Write into the session in work.json what git rev-parse HEAD prints as beganAt and the paths git -c core.quotePath=false status --porcelain -uall prints as carried, and into remote what git remote get-url origin prints, without a password. Dispatch no writer before that.',
      noteByHand,
    ],
  }
}

/** What a session's record takes from the call. */
interface Way {
  readonly way: Session['way']
  readonly wayReason: string | null
}

interface NewWork extends Way {
  readonly name: string
  /** `null` where the call names none, as with a later instruction. */
  readonly kind: Work['kind'] | null
  readonly request: readonly string[]
  readonly isLevelGiven: boolean
}

async function runOpen($: EngineInterface, call: Call): Promise<Outcome> {
  // The dispatch has looked at the fields, so each has its type here, and they make one of the two.
  const given = call.input as unknown as {
    readonly work: string
    readonly way?: Level
    readonly unchecked?: boolean
    readonly wayReason?: string
  } & (
    | { readonly session: string; readonly request?: readonly string[] }
    | { readonly kind?: Work['kind']; readonly request: readonly string[] }
  )
  // The name becomes a path, so its form is looked at first.
  const reason = refuseName(given.work)
  if (reason !== null) return refuse(reason)
  const kind = 'kind' in given ? given.kind : undefined
  const isFull = 'session' in given || kind === 'plan' || kind === 'review'
  const isUnchecked = given.unchecked === true && given.way !== 'thorough'
  const way = isFull ? 'thorough' : isUnchecked ? 'quick' : (given.way ?? (await readLevel($, call, given.work)))
  const how: Way = { way, wayReason: given.wayReason ?? null }
  return 'session' in given
    ? openPlanned($, call, given.work, { session: given.session, request: given.request ?? null, how })
    : openNew($, call, { name: given.work, kind: given.kind ?? null, request: given.request, isLevelGiven: given.way !== undefined, ...how })
}

/** The level the person set, for this work before all of theirs. `auto` leaves the choice to the call, which made none. */
async function readLevel($: EngineInterface, call: Call, work: string): Promise<Level> {
  return (await readSettings($, call, work)).inForce.thoroughness.value === 'simple' ? 'simple' : 'thorough'
}

// A new work

/** Whether a script typed the last `/orchestra:start` of this conversation, so that nobody reads a reply but the last. */
export async function isByScript($: EngineInterface): Promise<boolean> {
  const { value: origin = null } = await $.state.get({ plugin: 'orchestra', key: 'startOrigin' })
  return origin !== null && !isFromPerson(origin)
}

async function openNew($: EngineInterface, call: Call, given: NewWork): Promise<Outcome> {
  const { name, way } = given
  const folder = workFolder(call.place.roots, name)
  const mask = (): Promise<Request> => step(workSteps.maskRequest, () => maskRequest($, call, given.request))
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return endUnreadable(record.file)
  const isAgain = record.kind === 'found' && (await isOpenHere($, call, record.value, name))
  const known = record.kind === 'found' ? record.value : null
  const earlier = await findEnded($, call, known, given)
  const isStage = earlier?.last.nextStage !== undefined
  const kind = given.kind ?? (isAgain ? record.value.kind : (earlier?.work.kind ?? null))
  if (kind === null) return refuse(known !== null && known.end !== null ? workTexts.newWork(name) : workTexts.notOpenHere(name))
  const session = kind === 'plan' ? `${name}-plan` : `${name}-${String((earlier?.work.sessions.length ?? 0) + 1)}`
  const settled = await settleFolder($, call, isAgain ? { kind: 'named', work: name } : { kind: 'new' })
  if (settled.kind !== 'free') return endUnsettled(settled)
  if (isAgain) return goOn($, call, { work: name, kind }, given, await mask(), settled.note)
  const bar = earlier === null ? await step(workSteps.findNames, () => findBar($, call, given, known)) : null
  if (bar !== null) return bar
  const judged = await judge($, call, { work: name, kind })
  if (judged.kind !== 'judged') return judged
  const pluginVersion = await step(workSteps.readVersion, () => readVersion($))
  const request = await mask()
  const reason = await step(workSteps.maskReason, () => maskReason($, call, given.wayReason))

  // Git, every work and the masking were waited for since the first look, and another conversation may have taken the folder
  // meanwhile. A yes of the person's still counts. Between this look and the write some milliseconds stay open.
  const again = await settleFolder($, call, { kind: 'new' })
  if (again.kind !== 'free') return endUnsettled(again)
  // Another folder's conversation may have made a work of this name since the names were read, and taking the folder
  // would enter this one there. It is looked for once more behind that, so that its record is never written over. The same
  // holds for a work that ended with a next stage, which any conversation of this folder may begin.
  const isFree = async (): Promise<boolean> => {
    const now = await readJson($, workFile(folder), asWork)
    return earlier === null ? now.kind === 'missing' : now.kind === 'found' && now.value.end !== null
  }
  const notFree = refuse(earlier === null ? nameTexts.work(name) : workTexts.madeAlready(name))
  if (!(await isFree())) return notFree
  // A playback that waited for a yes ended its turn before this call. Every turn that ends later says nothing of one.
  const { value: hasReplied = false } = await $.state.get({ plugin: 'orchestra', key: 'hasReplied' })
  await $.state.set({ plugin: 'orchestra', key: 'hadReplied' }, hasReplied)
  const taken = endUntaken(await step(workSteps.takeFolder, () => takeFolder($, call, name, again.note)))
  const at = timeAt(await $.clock.now())
  const added = sessionOf(call, session, (earlier?.work.sessions.length ?? 0) + 1, at, { way, wayReason: reason.text })
  const away = earlier?.work.away
  const made: Work =
    earlier === null
      ? {
          ...{ format: 1, name, kind, workspace: call.place.workspace, remote: null, pluginVersion },
          ...{ createdAt: at, confirmed: at, end: null, sessions: [added] },
        }
      : {
          ...earlier.work,
          // Each session's end is told once, also in one absence.
          ...(away === undefined ? {} : { away: { ...away, told: away.told?.filter((what) => what !== 'ended') } }),
          ...{ kind, end: null, sessions: [...earlier.work.sessions, added] },
        }
  const unsaved =
    taken ??
    ((await isFree()) ? null : notFree) ??
    (await save(workSteps.writeRequest, () =>
      // A call that was cut short may have left the request here, so what stands there stays.
      changeText($, call, requestFile(folder), (old) => {
        return addLostWords(old, request.sentences, at.slice(0, 10))?.text ?? null
      }),
    )) ??
    (await save(workSteps.writeWork, () => writeJson($, call, workFile(folder), made))) ??
    (await save(workSteps.writeLog, () => logLine($, call, 'opened', { way })))
  if (unsaved?.kind === 'refused') return unsaved
  const workspace = await setUp($, call, name, judged, unsaved, earlier?.work.sessions)
  const followed = unsaved === null ? await followOpened($, call, true, earlier === null ? null : name) : []
  // `end` asks for none where a turn had ended before, so then it is said here.
  const playback = !hasReplied && (await isByScript($)) ? workTexts.playbackLast : workTexts.sayPlayback
  // The request may stand by now though a later write did not go through, so what it lacks is said in either case.
  const { text } = ran([
    unsaved === null ? (earlier === null ? workTexts.opened(session, name, folder) : workTexts.takenUp(name)) : unsaved.text,
    ...followed,
    ...sayings(workspace),
    request.isMasked || reason.isMasked ? secretStrings.notKept : null,
    request.fault ?? reason.fault,
    unsaved === null && workspace?.kind !== 'stops' && call.caller === 'coordinator' ? await sayNext($, call, folder, { work: made, wish: earlier === null || isStage ? null : request.sentences.join('\n'), playback }) : null,
  ])
  return { kind: unsaved === null && workspace?.kind !== 'stops' ? 'ran' : 'failed', text }
}

/**
 * What comes next: in a work without a plan the call of whoever checks it, but where nobody is to. `wish` is what the person
 * wished for once it had ended, which goes to whoever checked the work, since they know it. A next stage is none: it is as
 * large as a work, and whoever checked the last one may have worked for another conversation.
 */
async function sayNext(
  $: EngineInterface,
  call: Call,
  folder: string,
  { work, wish, playback }: { readonly work: Work; readonly wish: string | null; readonly playback: string },
): Promise<string | null> {
  const session = work.sessions.at(-1)
  if (!isSimple(work, null) || session === undefined) return playback
  if (session.way === 'quick') return null
  const helpers = (await readEntries($, agentsFolder(folder), asHelper)).items.map(({ value }) => value)
  const whoKnow = wish === null ? [] : await withoutHarm($, folder, helpers)
  const known = knownChecker(whoKnow, session)
  if (wish !== null && known !== null) {
    // The commit it begins at was written as the workspace was set up.
    const standing = await readJson($, workFile(folder), asWork)
    const beganAt = standing.kind === 'found' ? standing.value.sessions.at(-1)?.beganAt : undefined
    if (beganAt !== undefined) return simpleTexts.sendWish(known, wishTexts.message(wish, beganAt, null))
  }
  return simpleTexts.makeCall(await callOfCheck($, call, { folder, session }, await nextCheckName($, folder, helpers.map(({ name }) => name))))
}

/**
 * The work of this name that ended and had no plan, with its last session, or `null`. A later wish goes on with it by a
 * further session, at a level of its own. In another conversation the name is taken, since nobody there has seen the work,
 * unless its end named a next stage, of which `begin` tells there.
 */
async function findEnded($: EngineInterface, call: Call, work: Work | null, { name, kind }: NewWork) {
  const last = work?.sessions.at(-1)
  if (work === null || last === undefined || work.end === null || !isSimple({ kind: kind ?? work.kind }, null)) return null
  const isMine = last.conversations.some(({ id }) => id === call.place.conversation)
  if (!(isMine || last.nextStage !== undefined) || !isSimple(work, null) || !(await isOfHere($, call, work, name))) return null
  return (await readJson($, planFile(workFolder(call.place.roots, name)), asPlan)).kind === 'missing' ? { work, last } : null
}

/**
 * What follows once the session stands in the record and in the log and its workspace is set up. It gives the sentences
 * for the answer. What breaks in it is told as a fault among them, since the session is open all the same. A yes to paid
 * usage holds for one session, so where the week's stop is 100 a `isNew` one asks for its own. `takenUp` is a work that had
 * ended.
 */
async function followOpened($: EngineInterface, call: Call, isNew: boolean, takenUp: string | null = null): Promise<readonly string[]> {
  const said: string[] = []
  try {
    const back = takenUp === null ? [] : await takeBackLeft($, call, takenUp)
    if (back.length > 0) said.push(wishTexts.takenBack(back))
    said.push(...(await step(workSteps.writeKept, () => writeKept($, call))))
    await step(workSteps.takeWork, () => tookWork($, call))
    const isToLimit = isNew && (await readSettings($, call)).inForce.usageStopPercent.value === 100
    const credits = isToLimit ? await step(workSteps.askCredits, () => askCredits($, call)) : null
    if (credits !== null) said.push(credits)
  } catch (error) {
    if (call.signal.aborted) throw error
    said.push(await tellFault($, call, error, call, 'open'))
  }
  return said
}

/**
 * Takes what the ended work had left for its project out of that list: it is the work's own again, whose ledger holds it, and
 * would stand there as open once it is closed here. `end` leaves what is still open by then. It gives the ids, since `settle`
 * finds an entry by the name it had in that list no longer.
 */
async function takeBackLeft($: EngineInterface, call: Call, work: string): Promise<readonly string[]> {
  const [place, { items }] = await Promise.all([waitingPlace($, call.place), readOpen($, call, work)])
  for (const { id } of items) await removeFile($, call, `${place}/${leftName(work, id)}.json`)
  return items.filter(outlives).map(({ id }) => id)
}

/** How the call ends before its first write where the folder does not take the session, or what was judged of it. */
function judge($: EngineInterface, call: Call, wanted: Wanted): Promise<Outcome | Judged> {
  return step(workSteps.judgeWorkspace, () => judgeWorkspace($, call, wanted))
}

/**
 * The workspace of a session whose record is written, or `null` where a write before it did not go through. `before` are the
 * sessions a later wish goes on behind, whose work it builds on where that is not merged and the call names no other base.
 */
async function setUp(
  $: EngineInterface,
  call: Call,
  work: string,
  judged: Judged,
  unsaved: Outcome | null,
  before: readonly Session[] = [],
): Promise<Phase | null> {
  if (unsaved !== null) return null
  return step(workSteps.makeWorkspace, async () => {
    const isOpen = before.length > 0 && judged.found?.hasGit === true && call.input.base === undefined
    // Only `begin` fetches otherwise, and no wish calls it, so a merge on GitHub since would not be known here.
    const unmerged = isOpen ? await findUnmerged($, call, before, await fetchBase($, call, before)) : null
    // The pull request of work that was merged on this computer can still stand on GitHub as open or closed.
    const isMerged = unmerged !== null && (await isInBase($, call.place.workspace, `refs/heads/${unmerged.branch}`, unmerged.base, unmerged.remote))
    if (unmerged === null || isMerged) return makeWorkspace($, call, work, judged)
    const { branch, base } = unmerged
    const made = await makeWorkspace($, { ...call, input: { ...call.input, base: branch } }, work, judged)
    return made.kind === 'goes' ? { ...made, said: [sessionCutTexts.onUnmerged(branch, base), ...made.said] } : made
  })
}

const sayings = (workspace: Phase | null): readonly string[] =>
  workspace === null ? [] : workspace.kind === 'goes' ? workspace.said : [workspace.text]

/** Whether the record is of this work and of this folder. */
async function isOfHere($: EngineInterface, { place }: Call, work: Work, name: string): Promise<boolean> {
  // A copy of a work's folder names the work it was copied from.
  if (work.workspace !== place.workspace || work.name !== name) return false
  return (await findAstray($, place.roots, name)) === null
}

/** Whether this conversation has opened the work before and its session has not ended. */
async function isOpenHere($: EngineInterface, call: Call, work: Work, name: string): Promise<boolean> {
  const isHere = findOpenSession(work)?.conversations.some(({ id }) => id === call.place.conversation) ?? false
  return isHere && (await isOfHere($, call, work, name))
}

/** A second call in a session that stands: it makes good what a kill left out, and adds the words that are new. */
async function goOn(
  $: EngineInterface,
  call: Call,
  wanted: Wanted,
  { way: given, wayReason, isLevelGiven }: NewWork,
  request: Request,
  note: string | null,
): Promise<Outcome> {
  const { work: name } = wanted
  const folder = workFolder(call.place.roots, name)
  const judged = await judge($, call, wanted)
  if (judged.kind !== 'judged') return judged
  const taken = endUntaken(await step(workSteps.takeFolder, () => takeFolder($, call, name, note)))
  if (taken !== null) return taken
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  const session = work.kind === 'found' ? findOpenSession(work.value) : null
  if (session === null) return refuse(workTexts.noWork(name))
  // A session that only read builds from here on, and nothing turns it back. A review of which no range was given out was a
  // look through a thing as it stands. It is written before git is touched, since the person has answered for this folder
  // by now though the set-up may stop.
  const reason = await step(workSteps.maskReason, () => maskReason($, call, wayReason))
  const former = work.kind === 'found' ? work.value.kind : null
  const isLook = wanted.kind === 'question' && former === 'review' && (session.stages ?? []).length === 0
  const turned = (wanted.kind === 'build' && former !== 'build') || isLook ? wanted.kind : null
  const way = await levelFrom($, folder, wanted, session, isLevelGiven || given === 'quick' ? given : null)
  const unturned =
    turned !== null || way !== session.way
      ? await save(workSteps.writeWork, () =>
          changeJson($, call, workFile(folder), asWork, (old) =>
            old === null
              ? null
              : {
                  ...(turned === null ? {} : { kind: turned }),
                  sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, way, wayReason: reason.text } : one)),
                },
          ),
        )
      : null
  const path = requestFile(folder)
  const today = timeAt(await $.clock.now()).slice(0, 10)
  let added = null as ReturnType<typeof addLostWords>
  const unadded =
    unturned ??
    (await save(workSteps.writeRequest, () =>
      changeText($, call, path, (old) => {
        added = addLostWords(old, request.sentences, today)
        return added?.text ?? null
      }),
    ))
  // One that needs no look of its own begins no new count of them.
  const isWish = added !== null && given !== 'quick'
  const unsaved = unadded ?? (await save(workSteps.writeLog, () => logOpened($, call, folder, session, isWish)))
  // A call that was cut short before the branch was made begins it where the first would have.
  const isUncut = session.branch === null && (await readJson($, planFile(folder), asPlan)).kind === 'missing'
  const before = isUncut && work.kind === 'found' ? work.value.sessions.slice(0, -1) : []
  const workspace = await setUp($, call, name, judged, unsaved, before)
  const followed = unsaved === null ? await followOpened($, call, false) : []
  const { text } = ran([
    workTexts.openAlready(session.name, name),
    levelOf(way) === levelOf(session.way) ? null : workTexts.levelNow(levelOf(way)),
    given === 'quick' && way !== given ? simpleTexts.keepsCheck(levelOf(way)) : null,
    ...followed,
    ...sayings(workspace),
    unadded !== null ? null : sayAdded(path, added),
    (request.isMasked && (added !== null || unadded !== null)) || reason.isMasked ? secretStrings.notKept : null,
    request.fault ?? reason.fault,
    unsaved?.text ?? null,
  ])
  return { kind: unsaved === null && workspace?.kind !== 'stops' ? 'ran' : 'failed', text }
}

/**
 * The level of an open session behind this call: the one it gives, but in a work that goes by a plan, which has one level. A later
 * wish of a work that nobody was to check is checked, unless the call says of it too that only words or a look change. Said
 * of one wish alone, that takes no check from what was built before it.
 */
async function levelFrom(
  $: EngineInterface,
  folder: string,
  { kind }: Wanted,
  { way }: Session,
  given: Session['way'] | null,
): Promise<Session['way']> {
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind !== 'missing' || (kind !== null && !isSimple({ kind }, null))) return 'thorough'
  return given === 'quick' ? way : (given ?? (way === 'quick' ? 'simple' : way))
}

/** The text of `request.md` with what was added, and the first and the last new number. */
interface Grown {
  readonly text: string
  readonly first: number
  readonly last: number
}

/**
 * Adds these sentences to the text of `request.md`, but for as many of the first as it ends with already, and gives `null`
 * where that is all of them. So the same call made again adds nothing, and an instruction in the words of an earlier
 * sentence still gets a number of its own.
 */
function addLostWords(kept: string | null, sentences: readonly string[], today: string): Grown | null {
  const wordsOf = (text: string): readonly string[] =>
    [...text.matchAll(/^\d+\. (.*)$/gm)].map(([, words = '']) => words)
  const standing = wordsOf(kept ?? '')
  const given = wordsOf(addToRequest(null, sentences, ''))
  let count = Math.min(standing.length, given.length)
  while (!given.slice(0, count).every((words, index) => words === standing.at(index - count))) count -= 1
  if (count === given.length) return null
  const text = addToRequest(kept, given.slice(count), today)
  const last = Number([...text.matchAll(/^(\d+)\. /gm)].at(-1)?.[1] ?? 0)
  return { text, first: last - (given.length - count) + 1, last }
}

const sayAdded = (path: string, added: Grown | null): string =>
  added === null ? workTexts.wordsThere : workTexts.wordsAdded(path, added.first, added.last)

/** How the call ends where a work of this name cannot be made, or `null`. */
async function findBar($: EngineInterface, call: Call, { name }: NewWork, known: Work | null): Promise<Outcome | null> {
  if (known?.end === null && (await isOfHere($, call, known, name))) return refuse(workTexts.madeAlready(name))
  if (known?.end === null && known.workspace !== call.place.workspace) {
    return refuse(nameTexts.workOf(name, known.workspace))
  }
  const { items, unreadable } = await findNames($, call.place.roots, name)
  const [shut] = unreadable
  if (shut !== undefined) return endUnreadable(shut)
  const isCutShort = await holdsRequestAlone($, call, name)
  const folders = isCutShort ? items.filter((folder) => folder.name !== name) : items
  const reason = refuseTaken(name, folders)
  return reason === null ? null : refuse(reason)
}

/** Whether a folder is what an `open` left that was killed before it wrote the record. */
async function holdsRequestAlone($: EngineInterface, call: Call, name: string): Promise<boolean> {
  const held = await readHeld($, call)
  if (held.kind !== 'found' || held.value.work !== name) return false
  const folder = workFolder(call.place.roots, name)
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind !== 'found') return false
  const paths = listed.value.map((entry) => `${folder}/${entry.name}`)
  return paths.every((path) => path.startsWith(requestFile(folder)) || path.startsWith(`${workFile(folder)}.tmp-`))
}

/** The request as it may be written, without its secrets. */
interface Request extends Omit<Masked, 'text'> {
  readonly sentences: readonly string[]
}

/**
 * The texts are masked together, since a private key that was cut at its line ends is known by its first line alone. A
 * text's own line breaks become spaces in the file anyway, so the pair of `\r\n` is free to stand between two texts.
 */
async function maskRequest($: EngineInterface, call: Call, request: readonly string[]): Promise<Request> {
  const joined = request.map((text) => text.replace(/\r\n?/g, '\n')).join('\r\n')
  const { text, isMasked, fault } = await maskWords($, call, joined)
  return { sentences: text.split('\r\n'), isMasked, fault }
}

/** The reason may quote the person, and it stands in the session's record. */
function maskReason(
  $: EngineInterface,
  call: Call,
  reason: string | null,
): Promise<Omit<Masked, 'text'> & { readonly text: string | null }> {
  return reason === null ? Promise.resolve({ text: null, isMasked: false, fault: null }) : maskWords($, call, reason)
}

async function readVersion($: EngineInterface): Promise<string> {
  const manifest = await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)
  return (JSON.parse(manifest) as { readonly version: string }).version
}

// A planned session

/** `request` holds the new words of the person the session begins with, or is `null`. */
async function openPlanned(
  $: EngineInterface,
  call: Call,
  name: string,
  {
    session,
    request,
    how,
  }: { readonly session: string; readonly request: readonly string[] | null; readonly how: Way },
): Promise<Outcome> {
  if (!isSessionName(name, session)) {
    return refuse(workTexts.sessionForm(name, planFile(workFolder(call.place.roots, name))))
  }
  const settled = await settleFolder($, call, { kind: 'named', work: name })
  if (settled.kind !== 'free') return endUnsettled(settled)
  const found = await findSession($, call, name, session)
  if ('kind' in found) return found
  const astray = await findAstray($, call.place.roots, name)
  if (astray !== null) return endUnreadable(astray)
  const judged = await judge($, call, { work: name, kind: null })
  if (judged.kind !== 'judged') return judged
  const words = request === null ? null : await step(workSteps.maskRequest, () => maskRequest($, call, request))
  const masked = await step(workSteps.maskReason, () => maskReason($, call, how.wayReason))

  const folder = workFolder(call.place.roots, name)
  const taken = endUntaken(await step(workSteps.takeFolder, () => takeFolder($, call, name, settled.note)))
  if (taken !== null) return taken
  // The other conversation may have written until now, so it is all read anew.
  const now = await findSession($, call, name, session)
  if ('kind' in now) return now

  const at = timeAt(await $.clock.now())
  const way: Way = { way: how.way, wayReason: masked.text }
  const path = requestFile(folder)
  let added = null as ReturnType<typeof addLostWords>
  const unadded =
    words === null
      ? null
      : await save(workSteps.writeRequest, () =>
          changeText($, call, path, (old) => {
            added = addLostWords(old, words.sentences, at.slice(0, 10))
            return added?.text ?? null
          }),
        )
  const unsaved =
    unadded ??
    (await save(workSteps.writeWork, () =>
      changeJson($, call, workFile(folder), asWork, (old): Change<Work> | null => {
        if (old === null) return null
        const open = findOpenSession(old)
        // One that only read until now, named by its session, builds from here on.
        if (open !== null) return open.name === session && old.kind !== 'build' ? { kind: 'build' } : null
        const added = sessionOf(call, session, old.sessions.length + 1, at, way)
        return { kind: 'build', sessions: [...old.sessions, added] }
      }),
    )) ??
    (await save(workSteps.writePlan, () =>
      changeJson($, call, planFile(folder), asPlan, (old) => {
        if (old?.sessions.some((one) => waitsAs(one, session)) !== true) return null
        return { sessions: old.sessions.map((one) => (waitsAs(one, session) ? { ...one, state: 'running' } : one)) }
      }),
    )) ??
    // A session that was just entered has no line yet, and the look for one would read the whole log.
    (await save(workSteps.writeLog, () =>
      now.isOpen
        ? logOpened($, call, folder, { name: session, way: how.way })
        : logLine($, call, 'opened', { way: how.way }),
    ))
  // The reason stands nowhere where the session was open before, nor do words that were there already.
  const isMasked = (masked.isMasked && !now.isOpen) || (words?.isMasked === true && (added !== null || unadded !== null))
  const ofWords = [
    words === null ? null : unadded === null ? sayAdded(path, added) : workTexts.wordsLost,
    isMasked ? secretStrings.notKept : null,
    words?.fault ?? masked.fault,
  ]
  if (unsaved !== null) return { ...unsaved, text: ran([unsaved.text, ...ofWords]).text }
  const workspace = await setUp($, call, name, judged, null)
  const followed = await followOpened($, call, !now.isOpen)
  const { text } = ran([
    now.isOpen ? workTexts.openAlready(session, name) : workTexts.opened(session, name, folder),
    ...followed,
    ...sayings(workspace),
    ...ofWords,
  ])
  return { kind: workspace?.kind === 'stops' ? 'failed' : 'ran', text }
}

const waitsAs = ({ name, state }: PlannedSession, session: string): boolean => name === session && state === 'planned'

/** Whether a session is open already, or how the call ends where it cannot be opened. */
async function findSession(
  $: EngineInterface,
  call: Call,
  name: string,
  session: string,
): Promise<{ readonly isOpen: boolean } | Outcome> {
  const folder = workFolder(call.place.roots, name)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'missing') return refuse(workTexts.noWork(name))
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  const { workspace, end, sessions } = work.value
  if (workspace !== call.place.workspace) return refuse(workTexts.elsewhere(name, workspace))
  if (end !== null) return refuse(workTexts.workEnded(name))
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind === 'unreadable') return endUnreadable(plan.file)

  const open = findOpenSession(work.value)
  if (open !== null) return open.name === session ? { isOpen: true } : refuse(workTexts.otherOpen(open.name, name))
  if (sessions.some((one) => one.name === session)) return refuse(workTexts.sessionOver(session, name))
  const planned = plan.kind === 'found' ? plan.value.sessions : []
  const entry = planned.find((one) => one.name === session)
  if (entry === undefined) {
    const names = planned
      .filter((one) => one.state === 'planned' && isSessionName(name, one.name))
      .map((one) => one.name)
    return refuse(workTexts.notPlanned(names, name, planFile(folder)))
  }
  const isOver = entry.state === 'ended' || entry.state === 'dropped'
  if (isOver) return refuse(workTexts.sessionOver(session, name))
  // `end` leaves the tools here, and this conversation would carry the whole of the session before along.
  return hasEndedHere([work.value], call.place.conversation)
    ? refuse(workTexts.beginsElsewhere(session))
    : { isOpen: false }
}

// Both

function sessionOf(call: Call, name: string, number: number, at: string, { way, wayReason }: Way): Session {
  return {
    number,
    name,
    branch: null,
    base: null,
    conversations: [{ id: call.place.conversation, title: null, since: at }],
    start: at,
    end: null,
    way,
    wayReason,
    stoppedAt: null,
  }
}

/**
 * Writes the log's line `opened` where the session has none yet, and otherwise `wentOn` where a further wish came, since
 * `end` counts from there who has looked, and where another conversation wrote the last one: by that line the next
 * conversation sees that somebody is at work here.
 */
async function logOpened(
  $: EngineInterface,
  call: Call,
  folder: string,
  { name, way }: Pick<Session, 'name' | 'way'>,
  isWish = false,
): Promise<Written | null> {
  const { items } = await readLines($, logFolder(folder), asLogLine)
  if (!items.some((line) => line.kind === 'opened' && line.session === name)) {
    return logLine($, call, 'opened', { way })
  }
  const isLast = items.at(-1)?.conversation === call.place.conversation
  return isLast && !isWish ? null : logLine($, call, 'wentOn', { operation: 'open' })
}

async function save(
  name: string,
  write: () => Promise<Written | null>,
): Promise<(Outcome & { kind: 'failed' }) | null> {
  return endUnwritten(await step(name, write))
}
