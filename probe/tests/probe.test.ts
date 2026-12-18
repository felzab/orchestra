import { expect, test } from 'claude-code/testing'

test('the probe answers its tool', async ($, on) => {
  on('env.get', () => ({ value: 'data' }))
  on('fs.exists', () => ({ value: false }))
  on('fs.write', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1 }))
  const answer = await $.tool.call({ tool: 'mcp__probe__echo', text: 'hi' })
  expect(answer.result).toBe('echo hi')
})
