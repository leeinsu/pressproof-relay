import { checkSupported } from '../../print.js'
import { createServer } from 'node:https'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { once } from 'node:events'
import config from './shop.json' with { type: 'json' }

const root = import.meta.dirname
const files = new Map()
function add(path, file) {
  const type = file.endsWith('.html')
    ? 'text/html'
    : file.endsWith('.css')
      ? 'text/css'
      : 'text/javascript'
  files.set(path, { type, body: readFileSync(join(root, file)) })
}
add('/', 'shop.html')
add('/bridge', 'bridge.html')
add('/app.js', 'shop.js')
for (const name of ['actions.js', 'style.css']) add('/' + name, name)
for (const name of ['print.js', 'quote.js']) add('/' + name, '../../' + name)
for (const dir of ['runtime', 'runtime/generated']) {
  for (const name of readdirSync(join(root, '../..', dir))) {
    if (/\.m?js$/.test(name))
      add('/' + dir + '/' + name, '../../' + dir + '/' + name)
  }
}

export function documents(origin, callerOrigin) {
  const { network, capability } = config
  checkSupported(capability.supported)
  if (!/^[a-z][a-z0-9_]{1,63}$/.test(network)) throw Error('Invalid network name.')
  const docs = new Map()
  const caller = new URL(callerOrigin)
  if (
    caller.origin !== callerOrigin ||
    caller.protocol !== 'https:' ||
    caller.hostname.includes('*')
  )
    throw Error('Set one exact HTTPS caller origin.')
  const cap = {
    ...capability,
    shop: { ...capability.shop, origin },
    networkUrl: origin + '/' + network,
  }
  const graph = JSON.parse(readFileSync(join(root, 'network.json')))
  docs.set('/capability.json', cap)
  docs.set('/network.json', graph)
  docs.set('/agent-manifest.json', {
    brand: cap.shop.name,
    networks: [
      {
        name: network,
        front_man: 'quote_assistant',
        hocon: '/network.json',
        description: graph.metadata.description,
      },
    ],
    allowed_peers: [],
    peer_policy: { mode: 'closed' },
    deployment: { mode: 'static' },
    llm_router: { base_url: origin + '/scripted', mock: true },
    actions: {
      version: 1,
      bridge: '/bridge',
      module: '/actions.js',
      agentTools: ['read_quote'],
      callerOrigins: [callerOrigin],
    },
  })

  return docs
}

export function writePages(dir, docs) {
  for (const [path, file] of files) {
    const name =
      path === '/'
        ? 'index.html'
        : path === '/bridge'
          ? 'bridge.html'
          : path.slice(1)
    const dest = join(dir, name)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, file.body)
  }
  let headers = ''
  for (const [path, value] of docs) {
    writeFileSync(join(dir, path.slice(1)), JSON.stringify(value))
    headers += path + '\n  Access-Control-Allow-Origin: *\n'
  }
  writeFileSync(join(dir, '_headers'), headers)
  writeFileSync(join(dir, '404.html'), 'Page unavailable.')
}

export async function start(port = 8791) {
  const dir = mkdtempSync(join(tmpdir(), 'ember-'))
  const certPath = join(dir, 'public.crt')
  let server
  try {
    const key = execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'ec',
        '-pkeyopt',
        'ec_paramgen_curve:P-256',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=127.0.0.1',
        '-addext',
        'subjectAltName=IP:127.0.0.1',
        '-keyout',
        '-',
        '-out',
        certPath,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    )
    let docs
    server = createServer(
      { key, cert: readFileSync(certPath) },
      (req, res) => {
        const file = files.get(req.url)
        if (docs.has(req.url)) {
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          })
          res.end(JSON.stringify(docs.get(req.url)))
        } else if (file) {
          res.writeHead(200, { 'Content-Type': file.type })
          res.end(file.body)
        } else res.writeHead(404).end()
      },
    )
    server.once('close', () => rmSync(dir, { recursive: true, force: true }))
    server.listen(port, '127.0.0.1')
    await once(server, 'listening')
    const origin = 'https://127.0.0.1:' + server.address().port
    docs = documents(origin, config.callerOrigin)
    const cap = docs.get('/capability.json')
    return { server, origin, certPath, cap }
  } catch (error) {
    if (server?.listening) await server[Symbol.asyncDispose]()
    else rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

if (import.meta.main) {
  const { server, cap, certPath } = await start()
  console.log('Shop:', cap.shop.origin)
  console.log(
    'NODE_EXTRA_CA_CERTS="' +
      certPath +
      '" node scripts/check_partner.mjs ' +
      cap.networkUrl +
      ' --origin ' +
      config.callerOrigin,
  )
  process.once('SIGINT', () => server.close())
  process.once('SIGTERM', () => server.close())
}
