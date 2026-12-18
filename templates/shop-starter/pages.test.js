import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { start, documents, writePages } from './server.js'
import { launcher } from './pages.js'

const caller = 'https://main.example'
const network = 'https://shop-example.pages.dev/ember_print'
test('One local submission deploys once and checks the exact caller', async (t) => {
  await assert.rejects(launcher('shop-example', 'https://*.example'))
  const calls = []
  const { server, url } = await launcher(
    'shop-example',
    caller,
    async (file, args) => {
      calls.push([file, ...args])
      if (file === 'wrangler') {
        const cap = JSON.parse(readFileSync(join(args[2], 'capability.json')))
        assert.equal(cap.networkUrl, network)
      }
    },
  )
  t.after(() => server.close())
  const html = await (await fetch(url)).text()
  assert.match(html, /<button>Deploy to Cloudflare Pages<\/button>/)
  const path = html.match(/action="([^"]+)"/)[1]
  const post = (origin) =>
    fetch(url + path, { method: 'POST', headers: { origin } })
  assert.equal((await post(caller)).status, 403)
  assert.equal(calls.length, 0)
  assert.match(await (await post(url)).text(), /Partner check passed/)
  assert.equal((await post(url)).status, 409)
  const dir = calls[0][3]
  assert.equal(existsSync(dir), false)
  assert.deepEqual(calls, [
    [
      'wrangler',
      'pages',
      'deploy',
      dir,
      '--project-name',
      'shop-example',
      '--branch',
      'main',
    ],
    [
      process.execPath,
      'scripts/check_partner.mjs',
      network,
      '--origin',
      caller,
    ],
  ])
})
test('Deployment failure stops the partner check', async (t) => {
  const calls = []
  const { server, url } = await launcher(
    'shop-example',
    caller,
    async (file) => {
      calls.push(file)
      throw Error('private output')
    },
  )
  t.after(() => server.close())
  const path = (await (await fetch(url)).text()).match(/action="([^"]+)"/)[1]
  const res = await fetch(url + path, {
    method: 'POST',
    headers: { origin: url },
  })
  assert.equal(res.status, 500)
  assert.equal(
    await res.text(),
    'Deployment failed. See the starter instructions.',
  )
  assert.deepEqual(calls, ['wrangler'])
})
test('The official checker accepts the static Pages output over local HTTPS', async (t) => {
  const { server, origin, certPath } = await start(0)
  t.after(() => server.close())
  const dir = mkdtempSync(join(tmpdir(), 'shop-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writePages(dir, documents(origin, caller))
  const headers = readFileSync(join(dir, '_headers'), 'utf8')
  assert.equal(
    headers,
    ['capability', 'network', 'agent-manifest']
      .map((n) => '/' + n + '.json\n  Access-Control-Allow-Origin: *\n')
      .join(''),
  )
  for (const name of [
    'index.html',
    'bridge.html',
    'actions.js',
    'runtime/action-bridge.js',
    'app.js',
    'print.js',
    'quote.js',
  ])
    assert.ok(existsSync(join(dir, name)))
  server.removeAllListeners('request')
  server.on('request', (req, res) => {
    const name = req.url === '/bridge' ? '/bridge.html' : req.url
    if (!/^\/(?:runtime\/)?[a-z.-]+$/.test(name) || !existsSync(join(dir, name)))
      return res.writeHead(404).end()
    if (headers.split('\n').includes(name))
      res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader(
      'Content-Type',
      name.endsWith('.json')
        ? 'application/json'
        : name.endsWith('.html')
          ? 'text/html'
          : 'text/javascript',
    )
    res.end(readFileSync(join(dir, name)))
  })
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['scripts/check_partner.mjs', origin + '/ember_print', '--origin', caller],
    { env: { ...process.env, NODE_EXTRA_CA_CERTS: certPath } },
  )
  assert.match(stdout, /OK:/)
})
