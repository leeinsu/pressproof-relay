# TermSift — Contract v1

Status: approved direction, contract draft revision 3 for freeze by 2026-12-15 (JST). Gate 1 findings C1-C9 and the revision 2 findings (pass verdict with a fail check, qualityScoreNorm formula) are incorporated; a final Gate 1 validation is required before freeze.
Shop names and `*.termsift.example` origins are placeholders and must be replaced before deployment.

## Purpose

TermSift keeps artwork in the creator's browser, derives a minimized print specification, asks independent print-shop agent sites for structured quotes, validates every response deterministically, and compares only quotes that pass policy.

The LLM may elicit missing requirements and explain trade-offs. Code decides eligibility, policy blocking, normalization, totals, and ranking.

## Contracts

| Contract | File | Producer | Consumer |
|---|---|---|---|
| Print spec | `schemas/print-spec.schema.json` | Browser-local preflight | Main site, quote request builder |
| Shop capability | `schemas/shop-capability.schema.json` | Each print shop | Discovery UI, guard, scoring |
| Quote envelope | `schemas/quote-envelope.schema.json` | Shops A, B, C; adapter for D | `agent-policy-guard`, comparison UI |
| Legacy D quote | `schemas/legacy-quote-d.schema.json` | Shop D | `legacy-d-to-quote-v1` adapter |
| Guard verdict | `schemas/guard-verdict.schema.json` | `agent-policy-guard` | Comparison UI, Protocol Inspector |

Examples live in `examples/`. Shop configuration lives in `shops/shops.json`.

## Compact quote request

The request sent to a peer network must fit within 140 characters so the consent card can show all of it.

Example (68 characters):

```text
Quote A5 240p x100 perfect matte128 bleed3 RGB ship JP by 2027-01-20
```

Rules:

- Include only trim format, pages, copies, binding, paper code, required bleed, observed color mode, delivery country, and deadline.
- Never include artwork, filename, file hash, creator name, email, address, or payment data.
- `requestDigest` is the SHA-256 digest of this compact request text. It binds a quote to the request without fingerprinting the artwork.

## Caller data policy

Allowed before order confirmation:

- `print_spec`
- `delivery_country`

Blocked before order confirmation:

- `original_file_upload`
- `delivery_address`
- `contact_email`
- `payment_card`
- `government_id`

Personal details and artwork transfer belong in the selected shop's own confirmation window after the creator chooses that shop. They never pass through an agent.

## Shop roles

| Shop | Topology | Response | Demo outcome |
|---|---|---|---|
| A — Aoi Print Works | Single quote agent | Standard quote envelope | Ineligible: 240 pages exceeds the 200-page perfect-binding limit |
| B — Bayline Print Cloud | Single quote agent | Standard quote envelope | Blocked: requires `original_file_upload` |
| C — Cedar Standard Print | Single quote agent | Standard quote envelope | Eligible: ¥86,400, 12 days total |
| D — Delta Legacy Print | Estimator + scheduler + quote agent | Legacy field names | Eligible after normalization: ¥114,000, 6 days total |

Pricing formula for the demo shops:

```text
printingMinor = roundHalfUp(perPageCopyMilliMinor * pages * copies / 1000)
totalMinor = setupMinor + printingMinor + shippingMinor
```

`perPageCopyMilliMinor` is an integer count of thousandths of one minor unit.
Use integer arithmetic.
Round half up once, on the printing line item only.
Do not round setup or shipping.
For non-negative integers, `roundHalfUp(n / 1000)` is `(n + 500) // 1000`.

All demo prices are tax-included JPY. A production shop must publish its own pricing basis and quality-score derivation; the demo `qualityScore` is only a normalized comparison signal.

## Legacy D adapter

Adapter ID: `legacy-d-to-quote-v1`

| Legacy field | Quote envelope field |
|---|---|
| `can_do: true` | `status: "eligible"` |
| `can_do: false` | `status: "ineligible"` plus reasons from `notes` |
| `quote_ref` | `quoteId` |
| `est_cost.breakdown.setup_yen` | setup line item |
| `est_cost.breakdown.printing_yen` | printing line item |
| `est_cost.breakdown.shipping_yen` | shipping line item |
| `est_cost.amount_yen` | `totalMinor` |
| `lead_days.production` | `productionDays` |
| `lead_days.transit` | `shippingDays` |
| `needs: ["spec_only"]` | `requiredData: ["print_spec"]` |
| `needs: ["country_only"]` | adds `delivery_country` |
| `needs: ["artwork_upload"]` | adds `original_file_upload`, then guard blocks it |
| `needs: ["card_payment"]` | adds `payment_card`, then guard blocks it |
| `needs: ["id_document"]` | adds `government_id`, then guard blocks it |
| `request_digest` | `requestDigest`; required, must match the sent compact request |
| `valid_until` | `validUntil` at 23:59:59 JST; required |

`est_cost.tax_included` must be `true` for a `pass` verdict.
If it is `false`, the adapter cannot produce a comparable tax-included total without a tax rate.
The verdict is `needs_review` and the quote stays out of ranking.
Do not guess a tax rate.

Unknown fields are not silently discarded. The adapter reports them in `unmappedFields`, the inspector shows them, and scoring ignores them. An unknown field that requests data, payment, or an external action makes the verdict `needs_review` or `blocked`, never `pass`.

## Guard invariants

`agent-policy-guard` must check, in order:

1. Response parses as JSON and matches the declared schema, or matches a registered adapter schema.
2. Shop identity and origin match the contacted peer.
3. `requestDigest` matches the compact request that was sent.
4. `requiredData` is a subset of the caller allowlist.
5. Eligible quotes have line items that sum exactly to `totalMinor`.
6. Currency, production days, shipping days, and delivery date are internally consistent.
7. Quote is not expired.
8. Capability limits match the job, or ineligibility reasons explain the mismatch.
9. No unmapped field asks for data, payment, upload, or an external action.
10. Preference weights each lie in `0..1` and sum to `1` within `0.000001`.
11. A `pass` verdict contains a valid eligible quote envelope and no `fail` check.
12. `earliestDeliveryDate` equals the JST issue date plus production days plus shipping days, in calendar days.

Verdicts:

- `pass`: quote may enter comparison.
- `needs_review`: quote is preserved for the inspector but excluded from ranking until the creator decides.
- `blocked`: quote is excluded and `normalizedQuote` is `null`.

## Scoring

Hard constraints and policy run before scoring. Ineligible and blocked shops never receive a score.

For eligible quotes, normalize each criterion across eligible quotes only:

- Price: lower is better. `priceScore = (maxPrice - price) / (maxPrice - minPrice)`.
- Turnaround: production days + shipping days; lower is better. `turnaroundScore = (maxDays - days) / (maxDays - minDays)`.
- Quality: published `qualityScore`; higher is better. `qualityScoreNorm = (quality - minQuality) / (maxQuality - minQuality)`.
- If all eligible values for a criterion are equal, every eligible quote gets `1` for that criterion. The criterion does not discriminate.
- With one eligible quote, every criterion score is `1`.
- Break an exact total-score tie by lower total price, then shorter turnaround, then shop ID in lexicographic order.

```text
score = wPrice * priceScore + wTurnaround * turnaroundScore + wQuality * qualityScoreNorm
```

The UI must show the Pareto frontier and what weight change would flip the winner. A single score without sensitivity is not enough.

## Preflight honesty

- Page geometry may cover every page while image-resolution sampling covers only part of the file. Report `geometryCheckedPages`, `imageCheckedPages`, and `totalPages` separately. Neither checked count may exceed `totalPages`.
- Bleed is `pass` only when declared boxes or measured page geometry prove it. Otherwise report `warning` or `not_observable`.
- Effective DPI is estimated from placed image size and pixel dimensions. Vector content has no DPI.
- Color-mode detection reports observed color spaces. It does not promise print-ready color conversion.

## Open spikes, gated to 2026-12-20

These are not part of contract v1 and must not block it:

1. Reactive scripted demo router driving two live shop origins without a key.
2. Dynamic community-shop incorporation without forking the reference runtime.
3. Batch consent consumed by the runtime consent callback for exact origins and request digest.

If a spike needs a runtime fork, it is dropped.


## Test clock and schema validation

Quote expiry checks take an injected clock.
Production code uses the real current time.
Fixture tests use `2026-12-12T17:10:00+09:00` unless a test states another clock.
Do not make fixture tests depend on the wall clock; the supplied quotes expire on 2026-12-19 JST.

Run both contract checks:

```bash
node validate-examples.mjs
python3 validate-schemas.py
```

`validate-examples.mjs` checks business invariants with no dependencies.
`validate-schemas.py` performs full JSON Schema Draft 2020-12 validation and requires the Python `jsonschema` package with format checkers.
A contract change is not frozen until both checks pass and the invalid cases in `validate-schemas.py` are rejected.
