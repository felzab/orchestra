// What an amendment makes of a requirement and of its line in a specification. Each function gives the same again for what
// it has changed already, so that a call that was cut short is made good by the same call.
import { lineTexts } from '../text/specification-line.ts'
import type { PlannedRequirement, ProofKind } from './records.ts'
import { readRequirementLine, type RequirementLine, writeRequirementLine } from './requirement-lines.ts'
import { readSource } from './sources.ts'

/** What one amendment changes of one requirement: its words, or one of the three. */
export interface GivenChange {
  readonly requirement: string
  readonly statement?: string
  readonly proof?: string
  readonly kind?: ProofKind
  readonly added?: boolean
  readonly notBuilt?: boolean
  readonly dropped?: boolean
}

/** `amendment` is the id of the amendment, and `ruling` the number of the ruling it rests on, or `null`. */
export function amendRequirement(
  one: PlannedRequirement,
  given: GivenChange,
  amendment: string,
  ruling: number | null,
): PlannedRequirement {
  const joined = { ...one, source: joinRuling(one.source, ruling) }
  if (given.dropped === true && ruling !== null) return { ...joined, notBuilt: undefined, dropped: { ruling } }
  if (given.notBuilt === true) return { ...joined, notBuilt: amendment }
  if (!changesWords(one, given)) return joined
  const { statement = one.statement, proof = one.proof, kind = one.kind } = given
  // What showed the old words shows nothing of the new ones.
  return { ...joined, statement, proof, kind, notBuilt: undefined, evidence: undefined }
}

/** Whether the words differ from those that hold now, which are none where the requirement is not built. */
export function changesWords(one: PlannedRequirement, given: GivenChange): boolean {
  const { statement, proof, kind } = given
  if (statement === undefined && proof === undefined) return false
  const isSame = (statement ?? one.statement) === one.statement && (proof ?? one.proof) === one.proof
  return !isSame || (kind ?? one.kind) !== one.kind || one.notBuilt !== undefined
}

/** The source with the ruling behind what the person said, and so before `derived:`, whose words may hold commas. */
function joinRuling(source: string, ruling: number | null): string {
  if (ruling === null || readSource(source)?.rulings.includes(ruling) === true) return source
  const named = `ruling ${String(ruling)}`
  const derived = /(^\s*|,\s*)derived:/u
  return derived.test(source) ? source.replace(derived, `$1${named}, derived:`) : `${source}, ${named}`
}

/** Whether a line of a specification says what the plan says of this requirement. */
export function holdsWords({ statement, kind, proof }: RequirementLine, one: PlannedRequirement): boolean {
  return statement === statementOf(one).trim() && kind === (one.kind ?? null) && proof === one.proof.trim()
}

/** The line of this requirement as the plan has it now. What the line alone says, such as what it needs, stays. */
export function amendLine(line: string, one: PlannedRequirement, ruling: number | null): string {
  const read = readRequirementLine(line)
  if (read === null) return line
  const { kind = null, proof } = one
  const source = read.source === null ? null : joinRuling(read.source, ruling)
  return writeRequirementLine({ ...read, statement: statementOf(one), kind, proof, source })
}

/** The line of this requirement where none stands that could be changed. */
export function writeLine(one: PlannedRequirement): string {
  const { id, source, kind = null, proof, needs = [] } = one
  return writeRequirementLine({ id, statement: statementOf(one), source, kind, proof, needs })
}

function statementOf({ statement, notBuilt, dropped }: PlannedRequirement): string {
  if (dropped !== undefined) return `${lineTexts.dropped(dropped.ruling)}${statement}`
  return notBuilt === undefined ? statement : `${lineTexts.notBuilt(notBuilt)}${statement}`
}
