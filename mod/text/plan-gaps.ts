// What a plan leaves out, a sentence for each sort, as `plan-show` prints it and `end` declines with it.
import type { PlanGaps } from '../core/plan-gaps.ts'
import { planTexts } from './plan.ts'

const listed = (names: readonly (string | number)[]): string => names.join(', ')

/** Each names every one of its sort. */
const texts: { readonly [K in keyof PlanGaps]: (found: PlanGaps[K]) => string } = {
  sentences: (numbers) =>
    `No requirement cites these sentences of the request: ${listed(numbers)}. Give each a requirement with \`plan\`, or ` +
    'name it there in "context" where it asks for nothing.',
  rulings: (numbers) =>
    `No requirement and no amendment cites these decisions of the person, for the whole work, on a finding or on a page: ` +
    `${listed(numbers.map((number) => `ruling ${String(number)}`))}. Give each a requirement with \`plan\`, or name it ` +
    'there in "context", such as "ruling 2", where nothing is built for it.',
  answers: (numbers) =>
    `The person answered these questions, and no requirement cites the answers: ` +
    `${listed(numbers.map((number) => `ruling ${String(number)}`))}. Give each that shapes the work a requirement with \`plan\`, ` +
    'and name the others there in "context", such as "ruling 2".',
  again: (wanted) =>
    `These requirements were left out or passed on by a decision that the person has taken back or replaced: ` +
    `${listed(wanted.map(([id, ruling]) => `${id} (now ruling ${String(ruling)})`))}. Enter each that they want again as a new one with ` +
    '`plan`, with that ruling in its source, or name the ruling there in "context", such as "ruling 2", where nothing is built for it.',
  baseless: (ids) =>
    `These requirements rest on decisions alone that the person has taken back or replaced: ${listed(ids)}. Change or drop each ` +
    'with `amend`, by the decision that counts now.',
  outdated: (changed) =>
    `These requirements still go by a decision that the person has taken back or replaced: ` +
    `${listed(changed.map(([id, ruling]) => `${id} (now ruling ${String(ruling)})`))}. Change or drop each with \`amend\` by that ruling, ` +
    'or name the ruling with `plan` in "context", such as "ruling 2", where nothing changes.',
  unplaced: (ids) =>
    `These requirements are on no item, so nobody builds them: ${listed(ids)}. Place each on one with \`plan\`. ` +
    'Where a review read it and it holds already, show that with `prove` instead.',
  unowned: (ids) =>
    `These requirements belong to no session: ${listed(ids)}. Give each to one with \`plan\`, in "sessions".`,
  bare: (items) =>
    `These items hold no requirement, so nothing shows that they are done: ` +
    `${listed(items.map(({ id, unknown }) => (unknown.length === 0 ? id : `${id} (it names ${listed(unknown)}, which the plan does not hold)`)))}. ` +
    'With `plan`, move the requirement such an item serves to it, or give it one of its own with its proof, whose source is ' +
    'such as "derived: L-7". One that nobody needs and that has not landed is given up there by ' +
    '"dropped".',
  early: (pairs) => `${pairs.map(([id, needed]) => planTexts.needsLater(id, needed)).join('; ')}.`,
  unsaid: (marks) =>
    `Nobody has said these of an item, and each counts as no, which can take away a reader or the pictures one judges by: ` +
    `${marks.map(([mark, ids]) => `"${mark}" for ${listed(ids)}`).join('; ')}. Say each with \`plan\`, a no as false and ` +
    'no flow as an empty list.',
}

/** A sentence for each sort of gap the plan has. */
export function gapLines(gaps: PlanGaps): readonly string[] {
  const { sentences, rulings, answers, again, baseless, outdated, unplaced, unowned, bare, early, unsaid } = gaps
  return [
    ...(sentences.length === 0 ? [] : [texts.sentences(sentences)]),
    ...(rulings.length === 0 ? [] : [texts.rulings(rulings)]),
    ...(answers.length === 0 ? [] : [texts.answers(answers)]),
    ...(again.length === 0 ? [] : [texts.again(again)]),
    ...(baseless.length === 0 ? [] : [texts.baseless(baseless)]),
    ...(outdated.length === 0 ? [] : [texts.outdated(outdated)]),
    ...(unplaced.length === 0 ? [] : [texts.unplaced(unplaced)]),
    ...(unowned.length === 0 ? [] : [texts.unowned(unowned)]),
    ...(bare.length === 0 ? [] : [texts.bare(bare)]),
    ...(early.length === 0 ? [] : [texts.early(early)]),
    ...(unsaid.length === 0 ? [] : [texts.unsaid(unsaid)]),
  ]
}
