import test from 'node:test'
import assert from 'node:assert/strict'
import { jobPanelPlacement } from './jobs-panel.ts'

test('panel sits above the trigger, pinned to the right edge', () => {
  assert.deepEqual(
    jobPanelPlacement({ right: 1200, top: 780 }, { width: 1280, height: 800 }),
    { right: 80, bottom: 28 },
  )
})

test('panel stays inside a narrow viewport', () => {
  assert.deepEqual(
    jobPanelPlacement({ right: 390, top: 400 }, { width: 400, height: 420 }),
    { right: 12, bottom: 28 },
  )
})
