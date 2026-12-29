// The answers from a page as they reach the conversation: as a block in the person's message, or as a notice that a comment
// waits on the page.
import type { EngineInterface, PromptSubmitInput } from 'claude-code'
import { findBlock } from '../core/block.ts'
import { readNotice, threadOf } from '../core/comment-frame.ts'
import { askedFile, workFolder } from '../core/paths.ts'
import { asAsked } from '../core/records.ts'
import type { Run, Scope } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { readSent, ruleOn } from '../io/publish.ts'
import { makeScope } from '../io/scope.ts'
import { readJson } from '../io/store.ts'
import { maskWords } from '../io/words.ts'
import { ran } from '../io/work.ts'
import { isRecorded, recordAnswers } from '../ops/answers.ts'
import { answersTexts } from '../text/answers.ts'
import { secretStrings } from '../text/secrets.ts'

/**
 * Records the block a message of the person's holds and gives the text that goes on in its place, with the person's own
 * words behind it, or `null` where it holds none. Behind a page's comment Claude Code orders the model to change the page
 * and to answer there, so the text stands in the place of the whole message, also where the recording breaks. `attempt` is
 * `orFault` for this step.
 */
export async function takeBlock(
  $: EngineInterface,
  e: PromptSubmitInput,
  run: Run,
  attempt: (part: () => Promise<string>) => Promise<string | null>,
): Promise<string | null> {
  const block = findBlock(e.text)
  if (block === null) return null
  const { page, round, words } = block
  const thread = threadOf(e.text)
  const inPlace = (said: readonly (string | null)[]): string =>
    ran([answersTexts.opening(page, round), ...said, words]).text
  /** Where not all was recorded, the answers stand behind the text, since the message itself is seen by nobody any more. */
  const withBlock = async (scope: Scope | null, said: readonly string[]): Promise<string> => {
    const { text, isMasked, fault } = await maskWords($, scope, block.text)
    return inPlace([...said, isMasked ? secretStrings.notKept : null, fault, answersTexts.asSent(text)])
  }

  // A conversation that never held a work is told so without a look at the disk.
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (heldWork === null) return thread === null ? withBlock(null, [answersTexts.noWork]) : inPlace([answersTexts.elsewhere])
  const known: { scope: Scope | null } = { scope: null }
  const taken = await attempt(async () => {
    const scope = await makeScope($, run)
    known.scope = scope
    run.know(scope)
    const standing = await look($, scope)
    if (standing.kind === 'replaced') {
      const { by } = standing
      return withBlock(scope, [by === null ? answersTexts.noWork : answersTexts.takenOver(by.title)])
    }
    const { kind, text, isOver, isAgain, isElsewhere } = await recordAnswers($, scope, block, thread)
    if (isAgain === true) return inPlace([text])
    if (isElsewhere === true && thread !== null) return inPlace([answersTexts.elsewhere])
    const said = [text, isOver === true ? answersTexts.endingOver : answersTexts.ending]
    return kind === 'ran' ? inPlace(said) : withBlock(scope, said)
  })
  return taken ?? withBlock(known.scope, [answersTexts.broke, answersTexts.ending])
}

/**
 * What goes on in the place of a notice that a page's button sent answers, or `null` for any other text. The notice orders
 * the model to read the comment and to answer in its thread. Whose page it is stands in the comment alone, since Claude Code
 * names one page by more than one address.
 */
export async function takeNotice($: EngineInterface, e: PromptSubmitInput, run: Run): Promise<string | null> {
  const notice = e.origin.kind === 'task-notification' ? readNotice(e.text) : null
  if (notice === null) return null
  const { thread, link } = notice
  if (isRecorded(thread)) return answersTexts.again
  if ((await ruleOn($, 'read_comments')) !== 'none') return null
  const sent = await readSent($, link, thread)
  const block = sent.kind === 'answered' ? findBlock(sent.value.text) : null
  if (block === null) return null
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (heldWork === null) return answersTexts.elsewhere
  const scope = await makeScope($, run)
  run.know(scope)
  const asked = await readJson($, askedFile(workFolder(scope.place.roots, heldWork), block.page), asAsked)
  return asked.kind === 'missing' ? answersTexts.elsewhere : answersTexts.notice(block.page, thread)
}
