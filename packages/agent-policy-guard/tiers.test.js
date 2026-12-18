import { guard, classifyTier } from './index.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import print from './examples/print.js'
import hotel from './examples/hotel.js'

const source = {
  origin: 'https://example.org',
  networkUrl: 'https://example.org/quote',
}
const config = { ...source, registry: [source], community: false }
const pass = guard({ requiredData: ['print_spec'] }, print)
test('Only an exact registry origin and network pair can receive Registry-Pinned', () => {
  assert.equal(classifyTier(pass, config), 'Registry-Pinned')
  for (const changes of [
    { origin: 'https://other.org' },
    { networkUrl: source.networkUrl + '2' },
    { community: true },
    { registry: [] },
  ])
    assert.equal(classifyTier(pass, { ...config, ...changes }), null)
})
test('A separate community network must pass every rule', () => {
  const external = { ...config, registry: [], community: true }
  assert.equal(classifyTier(pass, external), 'Community Self-reported')
  assert.equal(
    classifyTier(pass, { ...external, networkUrl: 'https://other.org/quote' }),
    null,
  )
  for (const v of [
    null,
    { status: 'pass', checks: [] },
    guard({ freeCancellation: false }, hotel),
    { ...pass, checks: [{ status: 'warning' }] },
  ])
    assert.equal(classifyTier(v, external), null)
})
test('Policy-Blocked takes priority over provider source', () => {
  const denied = guard({ requiredData: ['original_file_upload'] }, print)
  assert.equal(classifyTier(denied, config), 'Policy-Blocked')
  assert.equal(
    classifyTier(denied, { ...config, community: true, registry: [] }),
    'Policy-Blocked',
  )
})
