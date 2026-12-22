// Claude Code's sandbox.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { isSandboxed } from '../mod/io/sandbox.ts'

const settingsOf = (read: () => Promise<unknown>): EngineInterface =>
  ({
    settings: { read: ({ key }: { key?: string }) => (key === 'sandbox' ? read() : Promise.resolve({})) },
  }) as unknown as EngineInterface

test("the sandbox counts as on where the person's settings say so alone, and as unknown where they cannot be read", async () => {
  const cases: readonly (readonly [unknown, boolean])[] = [
    [{ enabled: true, failIfUnavailable: false }, true],
    [{ enabled: false }, false],
    [{}, false],
    [undefined, false],
    ['on', false],
  ]
  for (const [value, isOn] of cases) {
    expect([value, await isSandboxed(settingsOf(() => Promise.resolve(value)))]).toEqual([value, isOn])
  }
  const failed = await isSandboxed(settingsOf(() => Promise.reject(new Error('planted')))).catch(String)
  expect(failed).toEqual('Error: planted')
})
