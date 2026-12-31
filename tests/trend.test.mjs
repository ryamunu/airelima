import test from 'node:test'
import assert from 'node:assert/strict'
import { splitDailyTrend } from '../src/trend.ts'

test('empty and single-day series can be drawn', () => {
  assert.deepEqual(splitDailyTrend([]), [])
  assert.deepEqual(splitDailyTrend([{ date: '2024-03-03', value: 7 }]), [
    [{ date: '2024-03-03', value: 7, position: 0.5 }],
  ])
})

test('missing days split the series and retain chronological spacing', () => {
  const segments = splitDailyTrend([
    { date: '2024-03-03', value: 1 },
    { date: '2024-03-04', value: 2 },
    { date: '2024-03-07', value: 3 },
  ])
  assert.deepEqual(segments.map(segment => segment.length), [2, 1])
  assert.deepEqual(segments.flat().map(point => point.position), [0, 0.25, 1])
})
