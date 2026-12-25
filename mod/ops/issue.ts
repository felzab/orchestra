// Writes a text for orchestra's own tracker, with the link the person sends it by. It sends nothing itself.
import type { EngineInterface } from 'claude-code'
import { homeBeside, type IssueKind, type IssueText, issueText, linesOf, sectionsOf, withoutHome } from '../core/issue-text.ts'
import { issueFile } from '../core/paths.ts'
import { asIssue } from '../core/records.ts'
import type { Call, JsonObject, Operation, Outcome } from '../core/types.ts'
import { keepShown, lastLineOf, readVersions } from '../io/fault.ts'
import { showLines } from '../io/long-question.ts'
import { describeLook } from '../io/newer-release.ts'
import { readHome, readJson } from '../io/store.ts'
import { endUnreadable, ran, step } from '../io/work.ts'
import { maskValue } from '../io/words.ts'
import { issueByHand, issueSteps as steps, issueTexts as texts } from '../text/issue.ts'
import { secretStrings } from '../text/secrets.ts'
import { line } from './plan.ts'

type Field = 'line' | 'where' | 'what' | 'expected' | 'signature'

const words: readonly Field[] = ['line', 'where', 'what', 'expected']
/** What each kind takes beside it, all of it and nothing else. */
const fieldsOf: Readonly<Record<IssueKind | 'security', readonly Field[]>> = {
  report: words,
  question: words,
  wish: words,
  fault: ['signature'],
  security: [],
}

type Given = { readonly kind: IssueKind | 'security' } & Readonly<Record<Field, string>>

export function issue($: EngineInterface): Operation {
  return {
    name: 'issue',
    summary: "Writes a report, a question or a wish for orchestra's tracker, with the link that sends it",
    input: {
      type: 'object',
      properties: {
        kind: { enum: Object.keys(fieldsOf), description: texts.kind },
        line: { ...line, description: texts.line },
        where: { ...line, description: texts.where },
        what: { type: 'string', minLength: 1, description: texts.what },
        expected: { type: 'string', minLength: 1, description: texts.expected },
        signature: { type: 'string', pattern: '^[0-9a-f]{12}$', description: texts.signature },
      },
      required: ['kind'],
      additionalProperties: false,
    },
    findMisfit: findWrongFields,
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => writeIssue($, call),
    byHand: issueByHand,
  }
}

function findWrongFields(input: JsonObject): string | null {
  const { kind } = input as unknown as Given
  const wrong = [...words, 'signature' as const].flatMap((field) => {
    const isNeeded = fieldsOf[kind].includes(field)
    if (isNeeded === (input[field] !== undefined)) return []
    return [isNeeded ? texts.missing(kind, field) : texts.foreign(kind, field)]
  })
  return wrong.length === 0 ? null : wrong.join('; ')
}

async function writeIssue($: EngineInterface, call: Call): Promise<Outcome> {
  const { kind, signature } = call.input as unknown as Given
  if (kind === 'security') return ran([texts.security])
  if (kind === 'fault') {
    const found = await step(steps.readFault, () => readJson($, issueFile(call.place.roots, signature), asIssue))
    if (found.kind === 'unreadable') return endUnreadable(found.file)
    if (found.kind === 'missing') return { kind: 'failed', text: texts.noFault(signature) }
    const { report } = found.value
    // The record has the versions of the day of the fault, and an update may have come since.
    const versions = await step(steps.readVersions, () => readVersions($))
    const last = await lastLineOf($, call, { ...report, versions })
    const given = give($, call, 'report', issueText(kind, sectionsOf(report)), last, null, null)
    await keepShown($, call, signature)
    return given
  }

  const { value, fields, fault } = await step(steps.maskTexts, () => maskValue($, call, call.input, ''))
  const notKept = fields.length === 0 ? null : secretStrings.notKept
  const versions = await step(steps.readVersions, () => readVersions($))
  const [home, path] = await step(steps.findHome, () => Promise.all([readHome($), $.env.get('PATH')]))
  const beside = homeBeside(path ?? '')
  const given = value as unknown as Given
  const said = (field: Field): string => withoutHome(given[field], home, beside)
  const text = issueText(kind, {
    line: said('line'),
    versions,
    where: said('where'),
    what: said('what'),
    expected: said('expected'),
  })
  return give($, call, kind, text, await describeLook($, kind), notKept, fault)
}

/**
 * The person gets the text from the program itself, so that no model copies a link of several lines. What they typed the
 * call for is answered to them.
 */
function give(
  $: EngineInterface,
  { caller }: Call,
  kind: Exclude<IssueKind, 'fault'>,
  text: IssueText,
  last: string,
  notKept: string | null,
  fault: string | null,
): Outcome {
  const lines = [...linesOf(text, [texts.opens(kind, text.isFilled)], last), ...(notKept === null ? [] : ['', notKept])]
  if (caller !== 'person') {
    for (const one of lines) {
      if (one === text.link) $.ui.log(one)
      else showLines($, one)
    }
  }
  return ran([caller === 'person' ? null : texts.isShown, lines.join('\n'), fault])
}
