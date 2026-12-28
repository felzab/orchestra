// What this conversation was told as its turns ended, which is said once.
import type { EngineInterface } from 'claude-code'

const toldDue = { plugin: 'orchestra', key: 'toldDue' } as const

export async function readTold($: EngineInterface): Promise<readonly string[]> {
  return (await $.state.get(toldDue)).value ?? []
}

export async function noteTold($: EngineInterface, told: readonly string[]): Promise<void> {
  await $.state.set(toldDue, [...told])
}
