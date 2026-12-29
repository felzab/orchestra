// Makes a text for orchestra's own tracker fit to be public, with the link the person sends it by. It sends nothing itself.
import type { EngineInterface } from 'claude-code'
import { type IssueKind, issueText, withoutHome } from '../core/issue-text.ts'
import { lineBreaks } from '../core/one-line.ts'
import type { Answer, Schema, ToolForm } from '../core/types.ts'
import { readVersions } from '../io/fault.ts'
import { readHome } from '../io/store.ts'
import { maskValue } from '../io/words.ts'
import { issueFieldTexts, issueTexts } from '../text/issue.ts'
import { secretStrings } from '../text/secrets.ts'

/** A text that cannot word a further line. */
const line: Schema = { type: 'string', pattern: `^[^${lineBreaks}]+$` }
const lines: Schema = { type: 'string', minLength: 1 }

export const issueForm: ToolForm = {
  name: 'issue',
  summary: "Makes a report, a question or a wish for orchestra's makers fit to be public, with the link that sends it",
  input: {
    type: 'object',
    properties: {
      kind: { enum: ['report', 'question', 'wish'], description: issueFieldTexts.kind },
      title: { ...line, description: issueFieldTexts.title },
      where: { ...line, description: issueFieldTexts.where },
      what: { ...lines, description: issueFieldTexts.what },
      expected: { ...lines, description: issueFieldTexts.expected },
      signature: { type: 'string', pattern: '^[0-9a-f]{12}$', description: issueFieldTexts.signature },
    },
    required: ['kind', 'title', 'where', 'what', 'expected'],
    additionalProperties: false,
  },
}

export interface IssueInput {
  readonly kind: IssueKind
  readonly title: string
  readonly where: string
  readonly what: string
  readonly expected: string
  readonly signature?: string
}

export async function issue($: EngineInterface, input: IssueInput): Promise<Answer> {
  const home = await readHome($)
  const { value, fields } = await maskValue($, { ...input })
  const masked = value as unknown as IssueInput
  const { plugin, claudeCode, system } = await readVersions($)
  const { block, link, isFilled } = issueText(input.kind, withoutHome(masked.title, home), {
    versions: issueTexts.versions(plugin, claudeCode, system),
    where: withoutHome(masked.where, home),
    what: withoutHome(masked.what, home),
    expected: withoutHome(masked.expected, home),
    ...(input.signature === undefined ? {} : { signature: input.signature }),
  })
  const notKept = fields.length === 0 ? [] : [secretStrings.notKept]
  return { isDone: true, text: [issueTexts.handOn, issueTexts.opens(input.kind, isFilled), link, block, ...notKept].join('\n\n') }
}
