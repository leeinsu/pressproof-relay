import { Engine } from '/runtime/engine.js'
import { defaultDeadline, compact, shopRunner } from '../print.js'
import { quote } from '../quote.js'
const $ = (s) => document.querySelector(s)
$('#deadline').value = defaultDeadline()
const cap = await (await fetch('/capability.json')).json()
document.title = $('h1').textContent = cap.shop.name
$('#terms').textContent = cap.requiredData.includes('original_file_upload')
  ? 'This shop requires original artwork before confirmation. Relay blocks this request.'
  : 'This shop needs only the print specification and delivery country.'
const engine = new Engine()
await engine.loadTop()
engine.agentRunner = (...args) =>
  shopRunner(cap, [], ...args, engine.top.manifest.actions ? quote : undefined)
$('form').onsubmit = async (event) => {
  event.preventDefault()
  const output = $('pre')
  output.hidden = false
  try {
    const text = compact({
      pages: $('#pages').value,
      copies: $('#copies').value,
      deadline: $('#deadline').value,
    })
    output.textContent = JSON.stringify(
      JSON.parse(await engine.run(text)),
      null,
      2,
    )
  } catch {
    output.textContent = 'Quote unavailable.'
  }
}
