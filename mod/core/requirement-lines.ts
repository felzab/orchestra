// A requirement as one line of a specification, read and written here alone:
// `- REQ-4 · <statement> · source: <source> · proof: <kind>: <proof> · needs: REQ-1, REQ-2`, where the id is missing until
// `plan` gives it, and `needs:` where the requirement needs nothing.
import { proofKinds, type ProofKind } from './records.ts'

/** What a line holds, each part as it stands there. A part it lacks is `null`, for whoever judges the line. */
export interface RequirementLine {
  readonly id: string | null
  readonly statement: string
  readonly source: string | null
  /** `null` too where the proof opens with no kind. */
  readonly kind: ProofKind | null
  readonly proof: string | null
  /** The ids behind `needs:`, unjudged. */
  readonly needs: readonly string[]
}

const opening = /^- (?:(REQ-[1-9]\d*) · )?(.*)$/su
const marks = { source: ' · source:', proof: ' · proof:', needs: ' · needs:' } as const

/**
 * Reads one line, given without its line end, or gives `null` for one that is no requirement: it opens otherwise than with
 * `- `, or holds neither a source nor a proof. The last `source:` counts, the first `proof:` behind it and the last
 * `needs:` behind that, so that the statement may hold any of these words itself.
 */
export function readRequirementLine(line: string): RequirementLine | null {
  const [, id = null, rest = ''] = opening.exec(line) ?? []
  const sourceAt = rest.lastIndexOf(marks.source)
  const proofAt = rest.indexOf(marks.proof, Math.max(sourceAt, 0))
  if (sourceAt === -1 && proofAt === -1) return null
  const lastNeeds = rest.lastIndexOf(marks.needs)
  const needsAt = lastNeeds > Math.max(sourceAt, proofAt) ? lastNeeds : rest.length
  const proofEnd = proofAt === -1 ? needsAt : proofAt
  const proof = proofAt === -1 ? null : rest.slice(proofAt + marks.proof.length, needsAt).trim()
  const kind = proofKinds.find((one) => proof?.startsWith(`${one}:`)) ?? null
  const needs = rest.slice(needsAt + marks.needs.length).trim()
  return {
    id,
    statement: rest.slice(0, sourceAt === -1 ? proofEnd : sourceAt).trim(),
    source: sourceAt === -1 ? null : rest.slice(sourceAt + marks.source.length, proofEnd).trim(),
    kind,
    proof: kind === null ? proof : (proof?.slice(kind.length + 1).trim() ?? null),
    needs: needsAt === rest.length ? [] : needs.split(',').map((one) => one.trim()),
  }
}

/** The line that holds these parts. */
export function writeRequirementLine({ id, statement, source, kind, proof, needs }: RequirementLine): string {
  return [
    `- ${id === null ? '' : `${id} · `}${statement}`,
    ...(source === null ? [] : [`${marks.source} ${source}`]),
    ...(proof === null ? [] : [`${marks.proof} ${kind === null ? '' : `${kind}: `}${proof}`]),
    ...(needs.length === 0 ? [] : [`${marks.needs} ${needs.join(', ')}`]),
  ].join('')
}

/** The same line with an id before its statement, and every other character as it stands. */
export const giveId = (line: string, id: string): string => `- ${id} · ${line.slice('- '.length)}`
