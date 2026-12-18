import { parse, digest, offer, specialist } from './print.js'
export async function quote(cap, text) {
  const job = parse(text)
  if (!job) throw Error('Invalid request')
  const now = Date.now(),
    issuedAt = new Date(now).toISOString()
  if (cap.adapterId) {
    const result = offer(cap, job, issuedAt)
    return {
      can_do: result.status === 'eligible',
      quote_ref: 'D-' + crypto.randomUUID(),
      request_digest: await digest(text),
      valid_until: new Date(now + 604800000 + 32400000)
        .toISOString()
        .slice(0, 10),
      est_cost: specialist(cap, 'estimator', text),
      lead_days: specialist(cap, 'scheduler', text),
      needs: ['spec_only', 'country_only'],
      notes: result.ineligibilityReasons?.map((r) => r.message) || [
        'Tax included.',
        'Legacy response shape v1.',
      ],
      internal_priority_code: 'P2',
    }
  }
  return {
    schemaVersion: 'termsift.quote/1',
    shop: cap.shop,
    quoteId: crypto.randomUUID(),
    requestDigest: await digest(text),
    currency: 'JPY',
    requiredData: cap.requiredData,
    assumptions: ['Tax included.'],
    capabilityVersion: cap.schemaVersion,
    issuedAt,
    validUntil: new Date(now + 604800000).toISOString(),
    ...offer(cap, job, issuedAt),
  }
}
