import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

export interface PublishWay {
  readonly what: 'publish' | 'ask' | 'file'
  /** The sentences for the coordinator. */
  readonly told: readonly string[]
}

/** What is to be done with the built page. `link` is that of an earlier round. */
export function publishWay(
  _$: EngineInterface,
  _scope: Scope,
  _page: { readonly path: string; readonly link: string | null },
): Promise<PublishWay> {
  return Promise.resolve({ what: 'file', told: [] })
}
