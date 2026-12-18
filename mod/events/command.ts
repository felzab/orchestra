// The command pages a person types. Most are answered by the program itself, without calling a model.
import type { CommandRunInput, EngineInterface } from 'claude-code'
import type { Answer } from '../core/types.ts'
import { countsAsTyped, noteStart } from '../io/holder.ts'
import { answerTyped, type Run } from '../ops/do.ts'
import { makeRegistry } from '../ops/registry.ts'
import { setOffered } from './offer.ts'
import { makeScope } from './session.ts'

interface Page {
  /** The prefixed name, which Claude Code gives however the command was typed. */
  readonly command: string
  /** What the page stands for behind `/orchestra:do`, or `null` for one that a model reads and acts on. */
  readonly asTyped: ((args: string) => string) | null
}

/** Every command page. */
const pages: readonly Page[] = [
  { command: 'orchestra:do', asTyped: (args) => args },
  { command: 'orchestra:status', asTyped: (args) => `status ${args}` },
  { command: 'orchestra:start', asTyped: null },
  { command: 'orchestra:setup', asTyped: null },
  { command: 'orchestra:away', asTyped: null },
  { command: 'orchestra:back', asTyped: null },
  { command: 'orchestra:issue', asTyped: null },
]

const findPage = (command: string): Page | undefined => pages.find((page) => page.command === command)

/** Whether the program answers a page itself, so that nothing stands beneath the hook. */
export const isAnswered = (command: string): boolean => (findPage(command)?.asTyped ?? null) !== null

/** The program's answer, or `null` for a page that goes on to a model, which then finds orchestra's tools. */
export async function answerCommand($: EngineInterface, e: CommandRunInput, run: Run): Promise<Answer | null> {
  const page = findPage(e.command)
  if (page === undefined) return null
  if (page.asTyped !== null) return answerTyped($, makeRegistry($), page.asTyped(e.args), e.origin.kind, run)

  await setOffered($, true)
  const name = e.command.slice('orchestra:'.length)
  if ((name === 'start' || name === 'setup') && (await countsAsTyped($, e.origin.kind, name))) {
    const scope = await makeScope($, run.signal)
    run.know(scope)
    await noteStart($, scope, name)
  }
  return null
}
