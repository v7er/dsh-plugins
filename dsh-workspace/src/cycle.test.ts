import test from 'node:test'
import assert from 'node:assert/strict'
import { cycleName, nextCycles } from './cycle.ts'

test('cycle name is year, month, and week of month', () => {
  assert.equal(cycleName(new Date(2026, 11, 1)), '261201')
  assert.equal(cycleName(new Date(2026, 11, 7)), '261201')
  assert.equal(cycleName(new Date(2026, 11, 8)), '261202')
  assert.equal(cycleName(new Date(2026, 11, 11)), '261202')
  assert.equal(cycleName(new Date(2026, 11, 31)), '261205')
})

test('next cycles step one week into the next month and year', () => {
  assert.deepEqual(nextCycles(3, new Date(2026, 11, 28)), ['270101', '270102', '270103'])
})
