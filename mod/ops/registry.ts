// Every operation there is. A later session adds a file beside this one and its one line to the list.
import type { EngineInterface } from 'claude-code'
import type { Operation } from '../core/types.ts'
import { begin } from './begin.ts'
import { checked } from './checked.ts'
import { config } from './config.ts'
import { doctor } from './doctor.ts'
import { open } from './open.ts'
import { override } from './override.ts'
import { status } from './status.ts'
import { unchecked } from './unchecked.ts'

export function operations($: EngineInterface): readonly Operation[] {
  return [begin($), open($), status($), doctor($), config($), override($), unchecked($), checked($)]
}
