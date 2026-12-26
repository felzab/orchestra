// How a large work is cut into pieces that are read one by one, and where two of them meet.
import type { PlannedItem } from './records.ts'

/** From so many changed lines on a work is read in pieces, and no piece holds more but a single larger item: the most that one reader was tried with. */
export const mostInPiece = 6500

export interface Piece {
  readonly items: readonly string[]
  readonly files: readonly string[]
}

/** What the work changed, and what each item did of it. */
interface Changed {
  readonly items: readonly PlannedItem[]
  readonly pathsOf: ReadonlyMap<string, readonly string[]>
  /** The changed lines of every changed file, 0 of one whose lines Git does not count. */
  readonly linesOf: ReadonlyMap<string, number>
}

/**
 * A place where two pieces meet: a `file` or a `flow` by its name with the items on it, or an item that has to `wait`, named by
 * its id, with those of other pieces it waited for.
 */
export interface Joint {
  readonly kind: 'file' | 'flow' | 'wait'
  readonly name: string
  readonly items: readonly string[]
}

/** What one piece holds whole: an item with its files, or a file that no item brought. */
interface Unit extends Piece {
  readonly lines: number
}

/**
 * As few pieces as hold the work, and of about one size, so that nobody goes out for a small rest. A file of several items goes
 * with the first of them. There is no piece where one item alone changed lines. It is worked out from these facts alone, so
 * the same work gives the same pieces each time.
 */
export function cutInPieces({ items, pathsOf, linesOf }: Changed): readonly Piece[] {
  const held = new Set<string>()
  const take = (files: readonly string[]): Pick<Unit, 'files' | 'lines'> => {
    const own = files.filter((path) => linesOf.has(path) && !held.has(path))
    for (const path of own) held.add(path)
    return { files: own, lines: own.reduce((sum, path) => sum + (linesOf.get(path) ?? 0), 0) }
  }
  const byId = new Map(items.map(({ id }) => [id, { items: [id], ...take(pathsOf.get(id) ?? []) }]))
  const units: readonly Unit[] = [
    ...sideBySide(items).flatMap(({ id }) => byId.get(id) ?? []),
    ...[...linesOf.keys()].filter((path) => !held.has(path)).map((path) => ({ items: [], ...take([path]) })),
  ]
  if (units.filter(({ lines }) => lines > 0).length < 2) return []
  // One that fills a piece by itself would part those beside it.
  const isLarge = ({ lines }: Unit): boolean => lines > mostInPiece
  return spread([...units.filter((one) => !isLarge(one)), ...units.filter(isLarge)]).map((piece) => ({
    items: piece.flatMap((one) => one.items),
    files: piece.flatMap((one) => one.files),
  }))
}

/** The items in the order of the plan, but behind each those that lie on a flow with it, and behind these theirs. */
function sideBySide(items: readonly PlannedItem[]): readonly PlannedItem[] {
  const placed = new Set<PlannedItem>()
  for (const item of items) {
    placed.add(item)
    // The loop comes to what is added within it too.
    for (const { flows: own = [] } of placed) {
      for (const other of items) if (other.flows?.some((flow) => own.includes(flow)) === true) placed.add(other)
    }
  }
  return [...placed]
}

/** A way to cut the first units into pieces: where each begins, and the sum of their lines squared. */
interface Way {
  readonly cost: number
  readonly begins: readonly number[]
}

/** These units in their order, cut into the fewest pieces from two on, and of these cuts the one with the least cost. */
function spread(units: readonly Unit[]): readonly (readonly Unit[])[] {
  /** For the units before each place the best way into as many pieces as this round has, or `null` where there is none. */
  let ways: readonly (Way | null)[] = [{ cost: 0, begins: [] }, ...units.map(() => null)]
  for (let count = 1; ; count += 1) {
    const before = ways
    ways = [null, ...units.map((_unit, end) => bestTo(units, end, before))]
    const found = ways.at(-1) ?? null
    if (count > 1 && found !== null) return found.begins.map((begin, index) => units.slice(begin, found.begins[index + 1]))
  }
}

/** The best way whose last piece ends with this unit, with one piece more than those `before`. */
function bestTo(units: readonly Unit[], end: number, before: readonly (Way | null)[]): Way | null {
  let best: Way | null = null
  let lines = 0
  for (let begin = end; begin >= 0; begin -= 1) {
    const own = units[begin]?.lines ?? 0
    // What Git counts no lines for can go beside the largest item too.
    if (lines > 0 && own > 0 && lines + own > mostInPiece) break
    lines += own
    const way = before[begin] ?? null
    const cost = (way?.cost ?? 0) + lines ** 2
    if (way !== null && (best === null || cost < best.cost)) best = { cost, begins: [...way.begins, begin] }
  }
  return best
}

/** Each place where two of these pieces meet, as far as the plan and Git show one. */
export function jointsOf(pieces: readonly Piece[], { items, pathsOf }: Pick<Changed, 'items' | 'pathsOf'>): readonly Joint[] {
  const pieceOf = new Map(pieces.flatMap((piece) => piece.items.map((id) => [id, piece] as const)))
  const areApart = (ids: readonly string[]): boolean => new Set(ids.map((id) => pieceOf.get(id))).size > 1
  const byName = (kind: 'file' | 'flow', namesOf: (item: PlannedItem) => readonly string[]): readonly Joint[] =>
    [...new Set(items.flatMap(namesOf))]
      .map((name) => ({ kind, name, items: items.filter((item) => namesOf(item).includes(name)).map(({ id }) => id) }))
      .filter((one) => areApart(one.items))
  return [
    ...byName('file', ({ id }) => pathsOf.get(id) ?? []),
    ...byName('flow', ({ flows = [] }) => flows),
    ...items
      .map(({ id, after = [] }) => ({ kind: 'wait' as const, name: id, items: after.filter((one) => pieceOf.has(one) && areApart([id, one])) }))
      .filter((one) => one.items.length > 0),
  ]
}
