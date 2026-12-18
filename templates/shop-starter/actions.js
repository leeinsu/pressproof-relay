import { Engine } from '/runtime/engine.js'
import { shopRunner, parse } from '../print.js'
import { quote } from '../quote.js'
export async function registerActions(actions) {
  const [cap, manifest] = await Promise.all(
    ['/capability.json', '/agent-manifest.json'].map(async (url) =>
      (await fetch(url)).json(),
    ),
  )
  if (cap.shop.origin !== location.origin) throw Error('Unexpected shop origin')
  actions.register({
    name: 'read_quote',
    description: 'Calculate a print quote.',
    effect: 'read',
    availability: 'bridge',
    callerOrigins: manifest.actions.callerOrigins,
    inputSchema: {
      type: 'object',
      properties: { request: { type: 'string', maxLength: 140 } },
      required: ['request'],
      additionalProperties: false,
    },
    async execute({ request }) {
      if (!parse(request)) throw Error('Invalid request')
      if (!cap.adapterId) return quote(cap, request)
      const engine = new Engine()
      await engine.loadTop()
      engine.agentRunner = (...args) => shopRunner(cap, [], ...args, quote)
      return JSON.parse(await engine.run(request))
    },
  })
}
