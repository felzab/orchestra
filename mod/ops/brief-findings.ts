// The findings that stand open, as a part of the order of whoever mends them or takes up the work of one who did.
import type { EngineInterface } from 'claude-code'
import { findJob } from '../core/jobs.ts'
import { onOneLine, PartUnreadable } from '../core/order.ts'
import { reportPage } from '../core/paths.ts'
import type { LedgerEntry } from '../core/records.ts'
import { fenceOf } from '../core/report.ts'
import type { BriefPart, OrderFacts } from '../core/types.ts'
import { readOpen } from '../io/ledger.ts'
import { briefTexts } from '../text/brief.ts'

/**
 * For a fix and for the successor of a writer, the open findings the ledger gives to its item, and for the successor of
 * any other agent those that agent found, since it has to read their repair. Each stands with its proof as it is, and a
 * writer is told to confirm it first.
 */
export function findingsPart($: EngineInterface): BriefPart {
  return {
    name: 'findings',
    applies: ({ job, input }) => job === 'fix' || input.after !== undefined,
    text: (facts) => describeFindings($, facts),
  }
}

async function describeFindings($: EngineInterface, { item, job, input, folder, scope }: OrderFacts): Promise<string> {
  // The work's folder bears its name.
  const { items, unreadable } = await readOpen($, scope, folder.slice(folder.lastIndexOf('/') + 1))
  // It may hold a finding, which the order would then leave out without a word.
  const [shut] = unreadable
  if (shut !== undefined) throw new PartUnreadable(shut)
  const found = findJob(job)
  const mends = found.kind === 'job' && found.type === 'writer'
  const { after = '' } = input as { readonly after?: string }
  const isDue = ({ item: given, from }: LedgerEntry): boolean =>
    mends ? given === item.id : from?.startsWith(`${after} `) === true
  const open = items.filter((entry) => entry.kind === 'finding' && isDue(entry))
  if (open.length === 0) return ''
  return [
    `## ${briefTexts.findings}`,
    ...(mends ? [briefTexts.confirmFirst] : []),
    ...open.flatMap((entry) => describe(folder, entry)),
  ].join('\n\n')
}

/** The finding on one line, and its proof in a fence, so that no line of either reads as one of the order's own. */
function describe(folder: string, { id, class: weight, text, proof, from = '' }: LedgerEntry): readonly string[] {
  const [, name, round, place] = /^(\S+) (\d+) (\S+)$/.exec(from) ?? []
  const page =
    name === undefined || place === undefined
      ? null
      : briefTexts.foundIn(reportPage(folder, name, Number(round)), place)
  const fence = fenceOf(proof ?? '')
  return [
    briefTexts.finding(id, weight ?? null, onOneLine(text), page),
    proof === undefined ? briefTexts.unproven : `${fence}\n${proof}\n${fence}`,
  ]
}
