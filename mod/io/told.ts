// What this conversation was told as its turns ended, which is said once.
import type { EngineInterface } from 'claude-code'
import type { Told } from '../../types/index.d.ts'

const told = { plugin: 'orchestra', key: 'told' } as const

export async function readTold($: EngineInterface): Promise<Told> {
  return (await $.state.get(told)).value ?? { due: [], week: [] }
}

/** Notes the parts that changed. */
export async function noteTold($: EngineInterface, changed: Partial<Told>): Promise<void> {
  await $.state.set(told, { ...(await readTold($)), ...changed })
}
