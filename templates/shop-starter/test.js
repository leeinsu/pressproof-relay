import config from './shop.json' with {type:'json'}
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFileSync } from 'node:fs'
import { documents, start } from './server.js'
import { review } from './legacy-adapter.js'
import { compact, digest, parse, defaultDeadline } from '../../print.js'
import { quote } from '../../quote.js'
import shops from '../../packages/contracts/shops/shops.json' with {type:'json'}
import raw from '../../packages/contracts/examples/legacy-quote-d.json' with {type:'json'}

const weights = [.55,.30,.15]
test('new shop passes the official checker and returns a checked quote', async t => {
  const {server, origin, certPath, cap} = await start(0)
  t.after(() => server.close())
  const {stdout} = await promisify(execFile)(process.execPath, [
    'scripts/check_partner.mjs', origin + '/ember_print', '--origin', 'https://localhost:8790'
  ], {env:{...process.env, NODE_EXTRA_CA_CERTS:certPath}})
  assert.match(stdout,/OK:/)
  console.log(stdout.split('\n').find(s=>s.includes('OK:')))
  const job = {pages:240,copies:100,deadline:defaultDeadline()}
  const text = compact(job)
  const result = review(await quote(cap,text),{job,weights,cap,requestDigest:await digest(text)})
  assert.equal(result.guardVerdict.status,'pass')
  assert.equal(result.normalizedResponse.shop.origin,origin)
})
test('legacy adapter checks the digest and reports unmapped data',async () => {
  const text = readFileSync('packages/contracts/examples/compact-request.txt','utf8').trim()
  const ctx = {cap:shops[3],job:parse(text),weights,requestDigest:await digest(text),
    now:Date.parse('2026-12-12T17:10:00+09:00')}
  const result = review(raw,ctx)
  assert.equal(result.guardVerdict.status,'pass')
  assert.equal(result.normalizedResponse.totalMinor,114000)
  assert.deepEqual(result.unmappedFields,['internal_priority_code'])
  for (const change of [{request_digest:await digest(text+'!')},{needs:['card_payment']},{upload:true}])
    assert.equal(review({...raw,...change},ctx).guardVerdict.status,'blocked')
})

const base = { pages: 200, copies: 100, deadline: defaultDeadline() }
test('Ember quotes every declared combination without changing the request', async () => {
  const cap = documents('https://shop.example', 'https://caller.example').get(
    '/capability.json',
  )
  const s = cap.supported
  for (const trimFormat of s.trimFormats)
    for (const binding of s.bindings)
      for (const interiorPaper of s.interiorPapers)
        for (const mode of s.colorModes)
          for (const country of s.deliveryCountries) {
            const color = mode.toUpperCase()
            const job = {
              ...base,
              trimFormat,
              binding,
              interiorPaper,
              color,
              country,
            }
            const text = compact(job)
            const paper = interiorPaper.replace('_', '').replace('gsm', '')
            assert.equal(
              text,
              `Quote ${trimFormat} 200p x100 ${binding} ${paper} bleed3 ${color} ship ${country} by ${base.deadline}`,
            )
            assert.deepEqual(parse(text), job)
            const result = await quote(cap, text)
            assert.equal(result.status, 'eligible')
            assert.equal(result.totalMinor, 75400)
            const requestDigest = await digest(text)
            assert.equal(result.requestDigest, requestDigest)
            assert.equal(
              review(result, { cap, job, weights, requestDigest }).guardVerdict
                .status,
              'pass',
            )
          }
})

test('shop limits apply to each specification field and legacy quotes', async () => {
  const text = compact(base)
  for (const [field, values] of Object.entries({
    trimFormats: ['B5'],
    bindings: ['wire'],
    interiorPapers: ['matte_90gsm'],
    colorModes: ['mixed'],
    deliveryCountries: ['US'],
  })) {
    const cap = structuredClone(shops[0])
    cap.supported[field] = values
    const result = await quote(cap, text)
    assert.equal(result.status, 'ineligible', field)
    assert.equal(result.totalMinor, null)
    assert.match(result.ineligibilityReasons[0].code, /^UNSUPPORTED_/)
    const ctx = {
      cap,
      job: parse(text),
      weights,
      requestDigest: await digest(text),
    }
    assert.equal(
      review(await quote(shops[0], text), ctx).guardVerdict.status,
      'blocked',
    )
  }
  const revised = compact({ ...base, binding: 'saddle_stitch' })
  const legacy = await quote(shops[3], revised)
  assert.equal(legacy.can_do, false)
  assert.match(legacy.notes.join(' '), /binding/)
  const ctx = {
    cap: shops[3],
    job: parse(revised),
    weights,
    requestDigest: await digest(revised),
  }
  const checked = review(legacy, ctx)
  assert.equal(checked.normalizedResponse.status, 'ineligible')
  assert.equal(checked.normalizedResponse.totalMinor, null)
  assert.equal(checked.guardVerdict.status, 'needs_review')
})

test('invalid specifications cannot silently select the defaults', async () => {
  for (const field of [
    { trimFormat: 'A3' },
    { binding: 'tape' },
    { interiorPaper: 'plain' },
    { color: 'RED' },
    { country: 'USA' },
    { bleedRequiredMm: 5 },
  ])
    assert.throws(() => compact({ ...base, ...field }), /Invalid job/)
  await assert.rejects(
    quote(shops[0], compact(base).replace('A5', 'A3')),
    /Invalid request/,
  )
})

test('local and static shops cannot advertise values outside the request grammar', () => {
  const supported = config.capability.supported
  for (const [field, value] of Object.entries({
    trimFormats: 'custom',
    bindings: 'tape',
    interiorPapers: 'plain',
    colorModes: 'unknown',
    deliveryCountries: 'USA',
  })) {
    supported[field].push(value)
    try {
      assert.throws(
        () => documents('https://shop.example', 'https://caller.example'),
        /Unsupported/,
      )
    } finally {
      supported[field].pop()
    }
  }
})

for (const [field, value] of Object.entries({
  trimFormats: 'A5',
  bindings: 'perfect',
  interiorPapers: 'matte_128gsm',
  colorModes: 'rgb',
  deliveryCountries: 'JP',
})) {
  test(`local and static shops reject duplicate values in ${field}`, () => {
    const values = config.capability.supported[field]
    assert.ok(values.includes(value))
    values.push(value)
    try {
      assert.throws(
        () => documents('https://shop.example', 'https://caller.example'),
        new RegExp('Duplicate value in ' + field),
      )
    } finally {
      values.pop()
    }
  })

  test(`startup releases the port after a duplicate in ${field}`, async () => {
    const initial = await start(0)
    const { port } = initial.server.address()
    await initial.server[Symbol.asyncDispose]()

    const values = config.capability.supported[field]
    values.push(value)
    try {
      await assert.rejects(start(port), new RegExp('Duplicate value in ' + field))
    } finally {
      values.pop()
    }

    const restarted = await start(port)
    try {
      assert.equal(restarted.origin, initial.origin)
    } finally {
      await restarted.server[Symbol.asyncDispose]()
    }
  })
}
