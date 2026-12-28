// Orders a new agent for a further look at the work, in place of one whose conversation would cost more to wake than a new
// one.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, messagesFile } from '../core/paths.ts'
import { asHelper, type Helper } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { nextCheckName, runs } from '../io/agents.ts'
import { findLiveSession } from '../io/at-hand.ts'
import { enter, readOpen } from '../io/ledger.ts'
import { messagesOf, type Party } from '../io/messages.ts'
import { readEntries, readText } from '../io/store.ts'
import { holdTexts } from '../text/dispatch.ts'
import { freshCheckTexts } from '../text/fresh-check.ts'
import { checkOrderTexts } from '../text/check.ts'
import { callOfCheck, reportedBy, tipOfSession } from './check-order.ts'
import { settleRefusal } from './do.ts'

/** What an agent wrote stays with Claude for five minutes. Behind that waking it pays for its whole conversation again. */
const staysFor = 5 * 60_000
/** The tokens of a conversation up to which waking it costs no more than what a new agent has to read. */
const mostToWake = 100_000

/**
 * Whether waking this agent costs more than a new one in its place. Claude Code drops an agent from its list soon after its
 * end, and one that starts again stands there without a request at first, so then its record tells. Without a figure in either
 * nothing is known.
 */
async function isDearToWake($: EngineInterface, record: Helper): Promise<boolean> {
  const agent = (await $.agent.list()).find(({ id }) => id === record.agentId)
  const [tokens = 0, at] = agent?.lastRequest === undefined ? [record.tokens, Date.parse(record.lastEventAt ?? '')] : [agent.tokenCount, agent.lastRequest.at]
  return tokens > mostToWake && (await $.clock.now()) - at > staysFor
}

/** Closes the entry of the ledger that held this very message back, which nobody is to send again. */
async function closeHeld($: EngineInterface, scope: Scope, { folder, name, work }: Party, message: string, evidence: string): Promise<void> {
  const path = messagesFile(folder, name)
  const [file, { items }] = await Promise.all([readText($, path), readOpen($, scope, work)])
  const held = (file.kind === 'found' ? messagesOf(file.value) : []).filter(({ text }) => text === message).map(({ at }) => holdTexts.message(name, path, at))
  const close = items.filter(({ kind, text }) => kind === 'message' && held.includes(text)).map(({ id }) => ({ id, how: 'moot', evidence }))
  if (close.length > 0) await enter($, scope, { close }, work)
}

/**
 * The call of a fresh agent in place of whoever checked the work, where a message would wake that one and waking it costs
 * more, with the reason the message is held for. `null` where the message goes out: also where no commit tells the new one
 * what changed since. The message stands in the older one's file by now, from which the order takes it.
 */
export async function orderFreshCheck($: EngineInterface, scope: Scope, receiver: Party, message: string): Promise<{ readonly reason: string; readonly text: string } | null> {
  const { folder, name, record } = receiver
  if (record.state !== 'reported' || !(await isDearToWake($, record)) || (await runs($, record))) return null
  const live = await findLiveSession($, scope)
  if (live === null || live.folder !== folder) return null
  const [{ seen }, tip] = await Promise.all([reportedBy($, folder, name), tipOfSession($, scope.place.workspace, live.session)])
  if (seen === null || tip === null || seen === tip) return null
  const reason = freshCheckTexts.rests(name)
  const { deny } = await settleRefusal($, scope, 'SendMessage', null, { reason, instead: null, isPassable: true })
  if (deny === null) return null
  await closeHeld($, scope, receiver, message, reason)
  const { items: helpers } = await readEntries($, agentsFolder(folder), asHelper)
  const next = await nextCheckName($, folder, helpers.map(({ value }) => value.name))
  const given = await callOfCheck($, scope, live, next, checkOrderTexts.inPlace(name))
  return { reason, text: [deny, freshCheckTexts.start(name, next, given)].join('\n\n') }
}
