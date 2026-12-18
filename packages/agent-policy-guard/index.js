export function guard(value, rules) {
  if (!Array.isArray(rules) || !rules.length)
    throw TypeError('Supply policy rules.')
  for (const rule of rules) {
    if ('review' in rule && typeof rule.review !== 'boolean')
      throw TypeError('Set review to true or false.')
  }
  const checks = []
  for (const { id, test, message, review = false } of rules) {
    let status = 'fail'
    try {
      const result = test(value)
      if (result === true) status = 'pass'
      else if (review === true && result === false) status = 'warning'
    } catch {}
    checks.push({ id, status, message: status === 'pass' ? 'OK' : message })
  }
  const status = checks.some((c) => c.status === 'fail')
    ? 'blocked'
    : checks.some((c) => c.status === 'warning')
      ? 'needs_review'
      : 'pass'
  return { checks, status }
}

// Use the caller's registry and local verdict. Never use a provider's label.
export function classifyTier(
  verdict,
  { origin, networkUrl, registry, community },
) {
  if (verdict?.status === 'blocked') return 'Policy-Blocked'
  if (
    verdict?.status !== 'pass' ||
    !Array.isArray(verdict.checks) ||
    !verdict.checks.length ||
    verdict.checks.some((c) => c?.status !== 'pass')
  )
    return null
  if (!URL.canParse(networkUrl)) return null
  const url = new URL(networkUrl)
  if (
    url.protocol !== 'https:' ||
    url.origin !== origin ||
    url.username ||
    url.password ||
    url.href !== networkUrl ||
    url.pathname === '/' ||
    url.search ||
    url.hash
  )
    return null
  const pins = registry.filter((p) => p.origin === origin)
  if (community === true && !pins.length) return 'Community Self-reported'
  if (community === false && pins.some((p) => p.networkUrl === networkUrl))
    return 'Registry-Pinned'
  return null
}
