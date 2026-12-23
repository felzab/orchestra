// The block of answers a page gives back, once for both sides: scripts/page-test.ts has the page write it, and the tests of
// the operation `answers` read it.

interface BlockCase {
  readonly kind: 'choose' | 'approve'
  readonly recommended?: string
  /** What the person marked, as the page keeps it. An item without it was left as it stood. */
  readonly mark?: { readonly pick?: string; readonly text?: string; readonly note?: string }
  /** The lines that begin with this item. An item within a run has none, since the run's first item has its line. */
  readonly lines: readonly string[]
}

const choose = { kind: 'choose', recommended: 'A' } as const
const approve = { kind: 'approve', recommended: 'fits' } as const

/** One page's items in their order, so the first is number 1. A choose item has the options A to C, an approve item a draft. */
export const blockCases: readonly BlockCase[] = [
  { ...choose, mark: { pick: 'B' }, lines: ['1 B'] },
  {
    // The recommended answer, chosen by the person, with a note whose lines look like those of the block.
    ...choose,
    mark: { pick: 'A', note: 'Three lines:\n3 B\nand \\n is no line break in C:\\new' },
    lines: [String.raw`2 A: Three lines:\n3 B\nand \\n is no line break in C:\\new`],
  },
  { ...choose, lines: ['3 to 4 as recommended'] },
  { ...approve, lines: [] },
  { ...choose, mark: { pick: 'none' }, lines: ['5 none'] },
  { ...choose, mark: { pick: 'none', note: 'show me two more: one large, one small' }, lines: ['6 none: show me two more: one large, one small'] },
  { ...approve, lines: ['7 as recommended'] },
  { ...approve, mark: { pick: 'fits' }, lines: ['8 fits'] },
  { ...approve, mark: { pick: 'fits', note: 'Grüße, “quoted” & <plain>' }, lines: ['9 fits: Grüße, “quoted” & <plain>'] },
  { ...approve, mark: { pick: 'change' }, lines: ['10 change'] },
  { ...approve, mark: { pick: 'change', note: 'make the button larger' }, lines: ['11 change: make the button larger'] },
  {
    ...approve,
    mark: { pick: 'change', text: 'Your order is on its way.\n\nIt lies in \\orders.' },
    lines: [String.raw`12 text: Your order is on its way.\n\nIt lies in \\orders.`],
  },
  {
    ...approve,
    mark: { pick: 'change', text: 'Your order: on its way.', note: 'shorter' },
    lines: ['13 text: Your order: on its way.', '13 note: shorter'],
  },
  { kind: 'choose', mark: { note: 'does this add complexity?' }, lines: ['14 note: does this add complexity?'] },
  { ...choose, lines: ['15 as recommended'] },
  { ...approve, mark: { note: 'as recommended, but why?' }, lines: ['16 note: as recommended, but why?'] },
  { ...approve, lines: ['17 to 19 as recommended'] },
  { ...choose, lines: [] },
  { ...approve, lines: [] },
]

/** The whole block of that page, as the page `k3f2` gives it in its round 2. */
export const block = ['orchestra answers k3f2 round 2', ...blockCases.flatMap(({ lines }) => lines)].join('\n')
