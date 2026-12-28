// What becomes of the agents that still run where a session is to end.
import type { EngineInterface } from 'claude-code'
import { agentsFolder } from '../core/paths.ts'
import { asHelper } from '../core/records.ts'
import type { EndFacts } from '../core/types.ts'
import { findRunning, stopRunning } from '../io/agents.ts'
import { readEntries } from '../io/store.ts'
import { nameFile, ran } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { endAgentTexts } from '../text/end-agents.ts'
import { endTexts } from '../text/end.ts'
import { stopTexts } from '../text/stop.ts'
import { askCheck } from './end-simple.ts'

/**
 * Puts the question to the person where agents run. It gives why the session stays open, or `null`, and the answer where one
 * was given. No answer, as after Esc, in a headless run and while the person is away, stops none.
 */
export async function askAboutAgents($: EngineInterface, facts: EndFacts): Promise<{ readonly why: string | null; readonly answer?: string }> {
  const { call, folder, work, session, endsWork } = facts
  const { agents } = await findRunning($, work.name, folder)
  if (agents.length === 0) return { why: null }
  const names = agents.map(({ name }) => name)
  // Without what one of them is to say of this session, or with something else still due, it would not end once they are
  // stopped. Where the person ends the whole work, neither keeps it open.
  const { items: helpers } = await readEntries($, agentsFolder(folder), asHelper)
  const isNeeded = helpers.some(({ value: { name, item } }) => names.includes(name) && item === session.name)
  const hold = endsWork !== null ? null : isNeeded ? 'needed' : (await askCheck($, facts)) !== null ? 'anyway' : null
  const { question, wait, stop, stay } = endAgentTexts
  const words = await $.ui
    .ask(question(session.name, endsWork === null ? null : work.name, names, hold), hold === null ? [wait, stop, stay] : [wait, stay])
    .catch(() => '')
  if (words === '') return { why: endTexts.running(session.name, names) }
  const answer = (await maskWords($, call, words)).text
  if (words === stop) return { why: await stopAgents($, facts), answer }
  if (words === stay) return { why: endAgentTexts.stays, answer }
  return { why: ran([endTexts.running(session.name, names), words === wait ? null : endAgentTexts.answered(words)]).text, answer }
}

/** Sets no stop of the person's, since the session ends anyway. */
async function stopAgents($: EngineInterface, { folder, work, session }: EndFacts): Promise<string | null> {
  const { unstopped, unreadable } = await stopRunning($, work.name, folder)
  if (unstopped.length === 0 && unreadable.length === 0) return null
  return ran([
    ...unstopped.map(({ name, reason }) => stopTexts.unstopped(name, reason)),
    ...unreadable.map(nameFile),
    endAgentTexts.notAllStopped(session.name),
  ]).text
}
