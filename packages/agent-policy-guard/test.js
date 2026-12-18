import { guard } from './index.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import print from './examples/print.js'
import hotel from './examples/hotel.js'
import procurement from './examples/procurement.js'
test('print', () => {
  assert.equal(
    guard({ requiredData: ['original_file_upload'] }, print).status,
    'blocked',
  )
  assert.equal(guard({ requiredData: ['print_spec'] }, print).status, 'pass')
})
test('hotel', () =>
  assert.equal(
    guard({ freeCancellation: false }, hotel).status,
    'needs_review',
  ))
test('procurement', () =>
  assert.equal(guard({ total: 5001 }, procurement).status, 'blocked'))
test('exceptions fail closed', () => {
  assert.equal(guard({}, print).status, 'blocked')
  assert.throws(() => guard({}, []))
})

test('manual review requires a Boolean flag and a false test result', () => {
  const test = () => false
  assert.equal(guard({}, [{ test }]).status, 'blocked')
  assert.equal(guard({}, [{ test, review: false }]).status, 'blocked')
  assert.equal(guard({}, [{ test, review: true }]).status, 'needs_review')
  assert.equal(guard({}, [{ test: () => 0, review: true }]).status, 'blocked')
  for (const review of ['false', 'true', 0, 1, null, undefined, {}, []]) {
    for (const result of [true, false])
      assert.throws(() => guard({}, [{ test: () => result, review }]), TypeError)
  }
})
