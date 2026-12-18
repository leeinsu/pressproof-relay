export function defaultDeadline() {
  // Use the same Japan calendar date as the delivery estimate.
  return new Date(Date.now() + 30 * 86400000 + 9 * 3600000)
    .toISOString()
    .slice(0, 10)
}

const papers = new Map([
  ['matte90', 'matte_90gsm'],
  ['matte128', 'matte_128gsm'],
  ['gloss128', 'gloss_128gsm'],
  ['uncoated100', 'uncoated_100gsm'],
])
const paperCodes = new Map([...papers].map(([code, paper]) => [paper, code]))

const formats = ['A4', 'A5', 'B5', 'B6']
const bindings = ['perfect', 'saddle_stitch', 'wire', 'hardcover']
const colors = ['rgb', 'cmyk', 'mixed']
const countryCode = /^[A-Z]{2}$/

export function checkSupported(supported) {
  const checks = {
    trimFormats: (value) => formats.includes(value),
    bindings: (value) => bindings.includes(value),
    interiorPapers: (value) => paperCodes.has(value),
    colorModes: (value) => colors.includes(value),
    deliveryCountries: (value) =>
      typeof value === 'string' && countryCode.test(value),
  }
  for (const [field, accepts] of Object.entries(checks)) {
    const values = supported?.[field]
    if (!Array.isArray(values) || !values.length || !values.every(accepts))
      throw Error('Unsupported shop configuration for ' + field)
    if (new Set(values).size !== values.length)
      throw Error('Duplicate value in ' + field)
  }
}

const defaults = {
  trimFormat: 'A5',
  binding: 'perfect',
  interiorPaper: 'matte_128gsm',
  color: 'RGB',
  country: 'JP',
}

export function compact(job) {
  const {
    pages,
    copies,
    deadline,
    color,
    trimFormat,
    binding,
    interiorPaper,
    country,
    bleedRequiredMm = 3,
  } = { ...defaults, ...job }
  const paper = paperCodes.get(interiorPaper)
  const text = `Quote ${trimFormat} ${pages}p x${copies} ${binding} ${paper} bleed${bleedRequiredMm} ${color} ship ${country} by ${deadline}`
  if (!parse(text)) throw Error('Invalid job')
  return text
}

export function parse(text) {
  if (typeof text !== 'string' || text.length > 140) return
  const match =
    /^Quote ([A-Z][0-9]) ([1-9]\d{0,3})p x([1-9]\d{0,5}) ([a-z_]+) ([a-z0-9]+) bleed3 ([A-Z]+) ship ([A-Z]{2}) by (\d{4}-\d\d-\d\d)$/.exec(
      text,
    )
  if (!match) return
  const [
    ,
    trimFormat,
    pages,
    copies,
    binding,
    paper,
    color,
    country,
    deadline,
  ] = match
  if (
    !formats.includes(trimFormat) ||
    !bindings.includes(binding) ||
    !colors.includes(color.toLowerCase())
  )
    return
  const interiorPaper = papers.get(paper)
  if (!interiorPaper || +pages < 4 || +pages > 2000 || +copies > 100000) return
  const date = new Date(deadline)
  if (isFinite(date) && date.toISOString().slice(0, 10) === deadline)
    return {
      trimFormat,
      pages: +pages,
      copies: +copies,
      binding,
      interiorPaper,
      color,
      country,
      deadline,
    }
}

export async function digest(text) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  )
  return (
    'sha256:' +
    Array.from(new Uint8Array(bytes), (x) =>
      x.toString(16).padStart(2, '0'),
    ).join('')
  )
}

export function offer(cap, job, issuedAt) {
  const { pricing: p, limits: l } = cap
  const { pages, copies, deadline } = job
  const days = p.productionDays + p.shippingDays
  const delivery = new Date(
    Date.parse(issuedAt) + days * 86400000 + 9 * 3600000,
  )
    .toISOString()
    .slice(0, 10)
  const reasons = []
  const { trimFormat, binding, interiorPaper, color, country } = {
    ...defaults,
    ...job,
  }
  const supported = cap.supported
  function requireSupport(values, value, code, label) {
    if (!values.includes(value))
      reasons.push({
        code,
        message: 'The shop does not support this ' + label + '.',
      })
  }
  requireSupport(
    supported.trimFormats,
    trimFormat,
    'UNSUPPORTED_FORMAT',
    'trim format',
  )
  requireSupport(supported.bindings, binding, 'UNSUPPORTED_BINDING', 'binding')
  requireSupport(
    supported.interiorPapers,
    interiorPaper,
    'UNSUPPORTED_PAPER',
    'paper',
  )
  requireSupport(
    supported.colorModes,
    color.toLowerCase(),
    'UNSUPPORTED_COLOR',
    'color mode',
  )
  requireSupport(
    supported.deliveryCountries,
    country,
    'UNSUPPORTED_COUNTRY',
    'delivery country',
  )
  if (pages < l.minPages || pages > l.maxPages)
    reasons.push({
      code: 'PAGE_LIMIT',
      message:
        'Page count ' +
        pages +
        ' is outside ' +
        l.minPages +
        '–' +
        l.maxPages +
        ' pages.',
    })
  if (copies < l.minCopies || copies > l.maxCopies)
    reasons.push({
      code: 'COPY_LIMIT',
      message: 'Copy count outside shop limits.',
    })
  if (delivery > deadline)
    reasons.push({ code: 'LATE', message: 'Delivery misses the deadline.' })
  if (reasons.length)
    return {
      status: 'ineligible',
      ineligibilityReasons: reasons,
      lineItems: [],
      totalMinor: null,
      productionDays: null,
      shippingDays: null,
      earliestDeliveryDate: null,
    }
  const printing = Math.floor(
    (p.perPageCopyMilliMinor * pages * copies + 500) / 1000,
  )
  return {
    status: 'eligible',
    lineItems: [
      { code: 'setup', label: 'Setup', amountMinor: p.setupMinor },
      { code: 'printing', label: 'Printing', amountMinor: printing },
      { code: 'shipping', label: 'Shipping', amountMinor: p.shippingMinor },
    ],
    totalMinor: p.setupMinor + printing + p.shippingMinor,
    productionDays: p.productionDays,
    shippingDays: p.shippingDays,
    earliestDeliveryDate: delivery,
  }
}

// Each local specialist receives the same compact request.
export function specialist(cap, name, text) {
  const job = parse(text)
  if (!job) throw Error('Invalid request')
  const p = cap.pricing
  if (name === 'estimator') {
    const printing_yen = Math.floor(
      (p.perPageCopyMilliMinor * job.pages * job.copies + 500) / 1000,
    )
    return {
      amount_yen: p.setupMinor + printing_yen + p.shippingMinor,
      tax_included: true,
      breakdown: {
        setup_yen: p.setupMinor,
        printing_yen,
        shipping_yen: p.shippingMinor,
      },
    }
  }
  if (name === 'scheduler')
    return { production: p.productionDays, transit: p.shippingDays }
  throw Error('Unknown agent')
}
export async function shopRunner(
  cap,
  agents,
  ctx,
  name,
  text,
  span,
  chain,
  tools,
  calculate,
) {
  if (name !== 'quote_assistant') {
    const output = specialist(cap, name, text)
    agents.push(name)
    return JSON.stringify(output)
  }
  let estimate, schedule
  if (cap.adapterId) {
    const { toolByName } = await tools.buildToolTable(
      ctx,
      ctx.network.getAgentSpec(name),
      chain,
      span,
    )
    const call = async (ref) =>
      JSON.parse(
        (
          await tools.dispatchToolCall(
            ctx,
            toolByName.get(ref),
            { request: text },
            span,
            chain,
          )
        ).text,
      )
    estimate = await call('estimator')
    schedule = await call('scheduler')
  }
  agents.push(name)
  const raw = calculate
    ? await calculate(cap, text)
    : await postQuote(ctx.baseOrigin, text)
  if (
    cap.adapterId &&
    raw.can_do &&
    (estimate.amount_yen !== raw.est_cost?.amount_yen ||
      schedule.production !== raw.lead_days?.production ||
      schedule.transit !== raw.lead_days?.transit)
  )
    agents.push('Specialist checks differ from the quote.')
  return JSON.stringify(raw)
}

async function postQuote(origin, text) {
  const response = await fetch(origin + '/quote', {
    method: 'POST',
    body: text,
    credentials: 'omit',
    redirect: 'error',
  })
  if (!response.ok) throw Error('Shop error')
  return response.json()
}
