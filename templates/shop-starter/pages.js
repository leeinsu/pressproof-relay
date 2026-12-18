import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { documents, writePages } from './server.js'

export async function launcher(project, caller, run = promisify(execFile)) {
  if (
    typeof project !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{0,56}[a-z0-9]$/.test(project)
  )
    throw Error('Specify a Pages project name.')
  const docs = documents('https://' + project + '.pages.dev', caller)
  const { networkUrl } = docs.get('/capability.json')
  const action = '/' + randomUUID()
  let used = false
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; form-action 'self'",
    )
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    if (req.headers.host !== host) return res.writeHead(403).end()
    if (req.method === 'GET' && req.url === '/') {
      return res.end(`<!doctype html><title>Shop deployment</title>
 <h1>Publish the shop</h1><p>Production network: ${networkUrl}</p>
 <p>Only this caller can use the bridge: ${caller}</p>
 <form method="post" action="${action}"><button>Deploy to Cloudflare Pages</button></form>`)
    }
    if (
      req.method !== 'POST' ||
      req.url !== action ||
      req.headers.origin !== 'http://' + host
    )
      return res.writeHead(403).end()
    if (used) return res.writeHead(409).end()
    used = true
    let dir
    let stage = 'Build'
    try {
      dir = mkdtempSync(join(tmpdir(), 'shop-pages-'))
      writePages(dir, docs)
      stage = 'Deployment'
      await run(
        'wrangler',
        ['pages', 'deploy', dir, '--project-name', project, '--branch', 'main'],
        { timeout: 180000 },
      )
      stage = 'Deployment completed. Partner check'
      await run(
        process.execPath,
        ['scripts/check_partner.mjs', networkUrl, '--origin', caller],
        { timeout: 30000 },
      )
      res.end('Deployment completed. Partner check passed for ' + networkUrl)
    } catch {
      res.writeHead(500).end(stage + ' failed. See the starter instructions.')
    } finally {
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const host = '127.0.0.1:' + server.address().port
  return { server, url: 'http://' + host }
}

if (import.meta.main) {
  const { url } = await launcher(...process.argv.slice(2, 4))
  console.log('Open', url, 'to review the deployment. Press Ctrl+C to exit.')
}
