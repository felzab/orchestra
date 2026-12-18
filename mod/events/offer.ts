// Whether a conversation is offered orchestra's tools and agents. A plain chat gets neither.
import type { EngineInterface } from 'claude-code'

export async function isOffered($: EngineInterface): Promise<boolean> {
  return (await $.state.get({ plugin: 'orchestra', key: 'offered' })).value === true
}
