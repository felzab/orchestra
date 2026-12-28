// Whether the set-up's questions are still to be put on this computer.
import type { EngineInterface } from 'claude-code'
import type { Section } from '../core/types.ts'
import { settingsPath } from '../io/config.ts'
import { countsAsTyped, noteStart } from '../io/holder.ts'
import { readText } from '../io/store.ts'
import { setUpTexts } from '../text/setup.ts'
import type { View } from './start-parts.ts'

/** The set-up is due at a start the person typed, where their file is not there yet. */
export function setUpParts($: EngineInterface, _view: View): readonly Section[] {
  return [
    {
      name: 'set-up',
      lines: async (call) => {
        if (!call.isTyped || call.caller !== 'coordinator') return []
        if ((await readText($, settingsPath(call, 'person'))).kind !== 'missing') return []
        // Where the folder was taken the typed start counts no more, and `config` has to know that the person is there.
        if (!(await countsAsTyped($, null, 'config'))) await noteStart($, 'setup')
        return [setUpTexts.due]
      },
    },
  ]
}
