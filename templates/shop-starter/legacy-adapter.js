import { guard as evaluate } from '../../packages/agent-policy-guard/index.js'
import Ajv from 'ajv/dist/2020.js'
import formats from 'ajv-formats'
import envelope from '../../packages/contracts/schemas/quote-envelope.schema.json' with { type: 'json' }
import legacy from '../../packages/contracts/schemas/legacy-quote-d.schema.json' with { type: 'json' }
const ajv = formats(new Ajv({ strict: false, ownProperties: true }))
const schema = ajv.compile(envelope),
  validLegacy = ajv.compile(legacy)
import { offer } from '../../print.js'

export function guard(
  q,
  {
    schema,
    cap,
    requestDigest,
    job,
    weights,
    now = Date.now(),
    reviewTax = false,
    unknown = false,
  },
) {
  const rules = []
  function check(id, ok, message, review = false) {
    rules.push({ id, test: () => ok, message, review })
    return ok
  }
  function verdict() {
    const result = evaluate(q, rules)
    return {
      schemaVersion: 'agent-policy-guard.verdict/1',
      ...result,
      normalizedQuote: result.status === 'blocked' ? null : q,
    }
  }
  if (!check('SCHEMA', schema(q), 'Invalid quote envelope.')) return verdict()
  check(
    'IDENTITY',
    Object.keys(cap.shop).every((k) => q.shop[k] === cap.shop[k]) &&
      q.capabilityVersion === cap.schemaVersion,
    'Unexpected shop.',
  )
  check('REQUEST_DIGEST', q.requestDigest === requestDigest, 'DIGEST_MISMATCH')
  const forbidden = q.requiredData.filter(
    (k) => !['print_spec', 'delivery_country'].includes(k),
  )
  check(
    'DATA_POLICY',
    !forbidden.length &&
      JSON.stringify(q.requiredData) === JSON.stringify(cap.requiredData),
    forbidden.join(', ') || 'Unexpected data requirements.',
  )
  const expected = offer(cap, job, q.issuedAt)
  check(
    'TOTAL',
    q.totalMinor === expected.totalMinor &&
      (q.status !== 'eligible' ||
        q.lineItems.reduce((sum, i) => sum + i.amountMinor, 0) ===
          q.totalMinor) &&
      q.lineItems.length === expected.lineItems.length &&
      expected.lineItems.every((i) =>
        q.lineItems.some(
          (j) => j.code === i.code && j.amountMinor === i.amountMinor,
        ),
      ),
    'Incorrect price.',
  )
  check(
    'TERMS',
    q.currency === 'JPY' &&
      ['productionDays', 'shippingDays', 'earliestDeliveryDate'].every(
        (k) => q[k] === expected[k],
      ),
    'Inconsistent delivery or currency.',
  )
  check(
    'VALIDITY',
    Date.parse(q.issuedAt) <= now && now < Date.parse(q.validUntil),
    'Quote outside its validity period.',
  )
  check(
    'LIMITS',
    q.status === expected.status &&
      (q.status === 'eligible' ||
        expected.ineligibilityReasons.every((r) =>
          q.ineligibilityReasons.some((i) => i.code === r.code),
        )),
    'Shop limits do not match.',
  )
  check(
    'WEIGHTS',
    weights.length === 3 &&
      weights.every((x) => x >= 0 && x <= 1) &&
      Math.abs(weights.reduce((a, b) => a + b, 0) - 1) <= 1e-6,
    'Invalid weights.',
  )

  check('UNMAPPED', !unknown, 'Unexpected legacy field.')
  check('TAX', !reviewTax, 'Tax is not included.', true)
  check('ELIGIBLE', q.status === 'eligible', 'Ineligible job.', true)
  return verdict()
}
const needs = {
  spec_only: 'print_spec',
  country_only: 'delivery_country',
  card_payment: 'payment_card',
  id_document: 'government_id',
  artwork_upload: 'original_file_upload',
}
export function review(raw, ctx) {
  const { cap, now = Date.now() } = ctx
  let q = raw,
    unmappedFields = [],
    unknown = false,
    reviewTax = false
  if (cap.adapterId) {
    q = null
    if (validLegacy(raw)) {
      unmappedFields = Object.keys(raw).filter(
        (k) => !Object.hasOwn(legacy.properties, k),
      )
      unknown = unmappedFields.some(
        (k) =>
          k !== 'internal_priority_code' ||
          typeof raw[k] !== 'string' ||
          !/^P[0-9]+$/.test(raw[k]),
      )
      const { can_do: ok, est_cost: cost, lead_days: days } = raw
      const issuedAt = new Date(now).toISOString()
      const expected = offer(cap, ctx.job, issuedAt)
      reviewTax = !cost.tax_included
      q = {
        schemaVersion: 'termsift.quote/1',
        shop: cap.shop,
        quoteId: raw.quote_ref,
        issuedAt,
        validUntil: raw.valid_until + 'T23:59:59+09:00',
        requestDigest: raw.request_digest,
        status: ok ? 'eligible' : 'ineligible',
        currency: 'JPY',
        capabilityVersion: cap.schemaVersion,
        requiredData: raw.needs.map((k) => needs[k]),
        assumptions: raw.notes || [],
        totalMinor: ok ? cost.amount_yen : null,
        productionDays: ok ? days.production : null,
        shippingDays: ok ? days.transit : null,
        earliestDeliveryDate: ok
          ? days.production <= 365 && days.transit <= 365
            ? new Date(
                now + (days.production + days.transit) * 86400000 + 32400000,
              )
                .toISOString()
                .slice(0, 10)
            : null
          : null,
        lineItems: ok
          ? ['setup', 'printing', 'shipping'].map((code) => ({
              code,
              label: code,
              amountMinor: cost.breakdown[code + '_yen'],
            }))
          : [],
        ...(!ok
          ? {
              ineligibilityReasons: (raw.notes || []).map((message) => ({
                message,
                code:
                  expected.ineligibilityReasons?.find(
                    (r) => r.message === message,
                  )?.code || 'DECLINED',
              })),
            }
          : {}),
      }
    }
  }
  const guardVerdict = guard(q, { ...ctx, schema, now, unknown, reviewTax })
  if (cap.adapterId && q)
    guardVerdict.adapter = {
      id: cap.adapterId,
      mappedFields: Object.keys(raw).filter((k) => !unmappedFields.includes(k)),
      unmappedFields,
    }
  return {
    normalizedResponse: q,
    unmappedFields,
    quality: cap.qualityScore,
    guardVerdict,
  }
}
