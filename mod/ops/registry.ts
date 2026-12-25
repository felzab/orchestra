// Every operation there is, and what holds for each of them. A later session adds a file beside this one and its one line
// to the list.
import type { EngineInterface } from 'claude-code'
import { isFromPerson } from '../core/holder.ts'
import type {
  Answer,
  BriefPart,
  BriefRefusal,
  Caller,
  ChecklistRule,
  DispatchHold,
  Hold,
  JsonObject,
  LandingCheck,
  Operation,
  Outcome,
  StartSteps,
  Touch,
  UndoPart,
} from '../core/types.ts'
import { appliesRule } from '../io/checklists.ts'
import { takeClaims } from '../io/claims.ts'
import { mayRun } from '../io/command-approval.ts'
import { noteListing } from '../io/outside-changes.ts'
import { treeOf } from '../io/tree-record.ts'
import { setUpNote } from '../io/tree-setup.ts'
import { stopTexts } from '../text/stop.ts'
import { amend } from './amend.ts'
import { answers } from './answers.ts'
import { away } from './away.ts'
import { begin } from './begin.ts'
import { claimRefusal } from './brief-claims.ts'
import { findingsPart } from './brief-findings.ts'
import { gitRefusal, gitSincePart } from './brief-git.ts'
import { lessonsPart } from './brief-lessons.ts'
import { askedRefusal } from './brief-requirements.ts'
import { savingsPart } from './brief-savings.ts'
import { brief, pathRefusal, successorRefusal } from './brief.ts'
import { config } from './config.ts'
import { discard } from './discard.ts'
import { doctor } from './doctor.ts'
import { endParts } from './end-parts.ts'
import { end } from './end.ts'
import { estimate } from './estimate.ts'
import { fixRefusal, roundsHold } from './fix-rounds.ts'
import { gate } from './gate.ts'
import { issue } from './issue.ts'
import { judge } from './judge.ts'
import { land, landHold } from './land.ts'
import { carriedCheck } from './landing-carried.ts'
import { deniedCheck } from './landing-denied.ts'
import { openFindingCheck, unreadCheck } from './landing-reading.ts'
import { note } from './note.ts'
import { open } from './open.ts'
import { override } from './override.ts'
import { planShow } from './plan-show.ts'
import { plan } from './plan.ts'
import { prove } from './prove.ts'
import { remove } from './remove.ts'
import { render } from './render.ts'
import { report } from './report.ts'
import { readerParts } from './review-orders.ts'
import { review } from './review.ts'
import { rule } from './rule.ts'
import { settle } from './settle.ts'
import { show } from './show.ts'
import { status } from './status.ts'
import { stop, stopHold, type StopWords } from './stop.ts'
import { unchecked } from './unchecked.ts'
import { fixedPart } from './undo-findings.ts'
import { itemPart } from './undo-parts.ts'
import { undo } from './undo.ts'
import { weekHold } from './week-hold.ts'

function operations($: EngineInterface): readonly Operation[] {
  return [
    begin($),
    open($),
    status($),
    doctor($),
    config($),
    override($),
    unchecked($),
    plan($),
    planShow($),
    estimate($),
    amend($),
    brief($, briefParts($), briefRefusals($), checklistRules($)),
    report($),
    review($, { parts: briefParts($), rules: checklistRules($) }),
    judge($),
    settle($),
    prove($),
    rule($),
    show($),
    answers($),
    note($),
    away($),
    stop($, stopWords()),
    land($, landingChecks($)),
    gate($),
    discard($),
    undo($, undoParts($)),
    end($, endParts($)),
    remove($),
    render($),
    issue($),
  ]
}

/**
 * What `stop` says beside its own reply, standing here once: its reply ends with `atOnce`, which the page of commands
 * takes from here too, and every reply and text of a change of account takes `steps`.
 */
export function stopWords(): StopWords {
  return { atOnce: stopTexts.atOnce, steps: stopTexts.steps }
}

/** What is asked before an operation runs. */
function holds(): readonly Hold[] {
  return []
}

/** What every order meeting a part's condition holds besides. */
function briefParts($: EngineInterface): readonly BriefPart[] {
  return [gitSincePart($), findingsPart($), savingsPart($), lessonsPart($), ...readerParts($)]
}

/** The reasons for which `brief` refuses an order. */
function briefRefusals($: EngineInterface): readonly BriefRefusal[] {
  return [pathRefusal($), gitRefusal($), successorRefusal, claimRefusal($), fixRefusal($), askedRefusal($)]
}

/** The rules that name an order's checklists. The first one reads the header `applies` of each checklist. */
function checklistRules($: EngineInterface): readonly ChecklistRule[] {
  return [appliesRule($)]
}

/**
 * What is asked before an agent starts or is started again by a message. The landing is first: it reads no file, so it
 * cannot break and hide the stop. The rounds of fixes are last, since they put a question to the person, who is asked only
 * where nothing else holds the start.
 */
function dispatchHolds($: EngineInterface): readonly DispatchHold[] {
  return [landHold($), stopHold($), weekHold($), roundsHold($)]
}

/** The reasons for which a landing is refused before it merges. */
function landingChecks($: EngineInterface): readonly LandingCheck[] {
  return [deniedCheck($), carriedCheck($), unreadCheck($), openFindingCheck($)]
}

/** What an undo takes back beside the files. The line `itemPart` writes ends a repeated undo, so it comes last. */
function undoParts($: EngineInterface): readonly UndoPart[] {
  return [fixedPart($), itemPart($)]
}

/** What the start of an agent asks of the modules around it. */
export function startSteps($: EngineInterface): StartSteps {
  return {
    mayRun: (scope, command) => mayRun($, scope, command),
    treeOf: (asked) => treeOf($, asked),
    takeClaims: (scope, agent) => takeClaims($, scope, agent),
    setUpNote: (agentId) => setUpNote($, agentId),
    noteListing: (scope, agentId) => noteListing($, scope, agentId),
  }
}

/** What a call of an operation reads. */
export interface Registry {
  readonly operations: readonly Operation[]
  readonly holds: readonly Hold[]
}

interface Lists {
  readonly briefRefusals: readonly BriefRefusal[]
  readonly checklistRules: readonly ChecklistRule[]
  readonly dispatchHolds: readonly DispatchHold[]
  readonly landingChecks: readonly LandingCheck[]
}

export function makeRegistry($: EngineInterface): Registry & Lists {
  return {
    operations: operations($),
    holds: holds(),
    briefRefusals: briefRefusals($),
    checklistRules: checklistRules($),
    dispatchHolds: dispatchHolds($),
    landingChecks: landingChecks($),
  }
}

/** What `claude -p '/orchestra:do <operation>'` ends with. An unknown operation counts as a malformed call. */
export const exitCodes = { ran: 0, failed: 1, refused: 1, malformed: 2 } as const satisfies Record<
  Outcome['kind'] | 'malformed',
  Answer['exitCode']
>

/**
 * The person may call whatever the coordinator may, and so may a script. What is the person's alone no script may, since
 * a model can start one with `claude -p`.
 */
export function mayCall({ callers }: Operation, caller: Caller, origin: string | null): boolean {
  if (caller !== 'person') return callers.includes(caller)
  return callers.includes('coordinator') || (callers.includes('person') && isFromPerson(origin))
}

/** The operation of this name, or `null`. */
export const findOperation = ({ operations }: Registry, name: string): Operation | null =>
  operations.find((operation) => operation.name === name) ?? null

/** An operation the person alone may call has no tool, since a tool is called by a model. */
export const hasTool = ({ callers }: Operation): boolean => callers.some((caller) => caller !== 'person')

export const changesOf = ({ changes }: Operation, input: JsonObject): Touch =>
  typeof changes === 'function' ? changes(input) : changes
