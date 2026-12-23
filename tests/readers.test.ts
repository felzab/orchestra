import { expect, test } from 'claude-code/testing'
import { isStage } from '../mod/core/readers.ts'

test('an item that names a stage of the review is no work', () => {
  expect([isStage({}), isStage({ stage: 'whole' })]).toEqual([false, true])
})
