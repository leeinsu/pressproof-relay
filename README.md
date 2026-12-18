# TermSift

[Demo](#try-the-live-demo) · [Modes](#execution-modes) · [Consent](#data-sharing-and-consent) · [Policy guard](#try-a-policy-in-nodejs) · [Local provider](#run-a-local-provider) · [Tests](#testing-and-verification)

TermSift compares provider offers against user requirements.
This public repository contains the **community kit** for developers who build policies and provider integrations.

| Component | What you can use |
| --- | --- |
| [Policy guard](packages/agent-policy-guard/README.md) | Synchronous rule evaluation and [example policies](packages/agent-policy-guard/examples/) |
| [Provider starter](templates/shop-starter/README.md) | A fictional print shop and a [legacy response adapter](templates/shop-starter/legacy-adapter.js) |
| [Print contracts](packages/contracts/README.md) | Example messages and [JSON schemas](packages/contracts/schemas/) that define their structure |
| [Reference runtime](runtime/) | Provider communication code and a separate [partner check](scripts/check_partner.mjs) |

The [live demo](https://termsift.pages.dev/) runs the complete decision agent and browser interface outside this kit.
The kit excludes the application's PDF inspection, provider consent screens, quote comparison, ranking, recovery strategies, and live model integration.
`npm start` runs the local provider.

## Try the live demo

On 2026-12-16, we checked both consent steps and both Cedar quotes in S3.
We also checked full and partial approval in Replay.
The deployed application can change independently of this kit.

The fictional shops quote a 200-page book with a budget of JPY 60,000.
Use the default mode for this example.

1. Open the [live demo](https://termsift.pages.dev/).
2. Select **S3 · Fit 200 pages within ¥60,000**.
3. Select **Request four quotes →**.
4. Review the request for 100 copies.
5. Check the destinations. Every destination starts selected; turn any off to exclude it.
6. Select **Allow and continue**.

   > If the automatic revision request appears, select **Decline** before selecting Cedar.

7. Select **Cedar Standard Print · copies**.
8. Select **Ask agent to resolve**.
9. Review the revised request for 76 copies.
10. Check that **Cedar Standard Print** is selected.
11. Select **Allow and continue**.

Cedar quotes JPY 74,400 for 100 copies.
The revised quote for 76 copies totals JPY 60,000 and leaves JPY 0.
The demo shows **Within budget · Checked** above **Initial quotes for 100 copies**.
These prices apply to this fictional example.

![Cedar Standard Print shows a checked quote for 76 copies above the initial quotes for 100 copies.](docs/cedar-budget.png)

### Execution modes

A large language model (LLM) can propose a provider order within the list that the application permits.
You select the recipients.

| Mode | Model and key | How the demo works |
| --- | --- | --- |
| **Demo router (scripted, no LLM)** | No model or key | Code orders shops by priority or by rate for budget requests. |
| **Verified Live Trace replay** | Recorded model output, no key | Replay requires a plan with all four shops. Use the default 240-page job, 100 copies, RGB, and the default deadline and weights. |
| **Live BYOK (optional)** | Live model through OpenRouter, with your own API key | The model orders shops, reviews a revision, or selects from predefined options. |

In Replay, you can approve individual shops. Each approved shop receives a new request.
Partial approval can cause the demo to show local results instead of the recorded explanation.

Code constructs requests, checks messages against schemas, applies policies, normalizes quotes, checks eligibility, and ranks offers.
Shop code calculates prices.
The application calculates estimates, generates revision options, and prepares comparison facts.
For live explanations, the application asks the model to repeat those facts and checks its reply.

### Data sharing and consent

You specify the print requirements.
The application builds a compact request.
Here is an example from S3.

```text
Quote A5 200p x100 perfect matte128 bleed3 RGB ship JP by 2027-01-15
```

The page count, copy count, color mode, and deadline depend on the job.
The default deadline falls 30 days after the current date in Japan.
A revision can change the binding or paper.

| Data path | What the demo processes |
| --- | --- |
| Browser | The browser inspects PDF contents, page dimensions, and bleed locally. It uses the budget to compare totals. |
| Each approved shop | The request specifies the trim format, pages, copies, binding, paper, bleed, color mode, delivery country, and deadline. |
| OpenRouter in live mode | The API key authenticates requests. Planning prompts include page and copy counts, binding, paper, deadline, priorities, and shop profiles. |
| Model revisions and explanations | Prompts can include a proposed change, option identifiers, quantities, delivery times, or comparison facts. |

Shop profiles can include identifiers, rates, delivery times, quality scores, feasibility, and priority.
The planning prompt omits color mode, trim format, bleed, and delivery country.
The quote and model messages omit PDF contents, file name, file hash, raw page dimensions, and the numeric budget.
The options can reveal budget constraints.
The shop request excludes the model key.

Review the request before you select shops.
You can approve or decline transmission.
Use **Decline all** for the initial four shops or **Decline** for a single shop.
The consent screen has no individual field controls.
A revised shop request requires separate approval.

In live mode, **Allow OpenRouter · Plan and explain** authorizes model calls before you approve shop requests.
**Allow OpenRouter · Revise and explain** authorizes model calls for a revision.
Model calls and retries can incur charges.
Declining a shop request cannot cancel an earlier model call.

### When a quote misses a requirement

- If all ranked quotes exceed a positive budget, the demo checks lighter paper and saddle stitching where shop limits permit.
  It uses binary search to estimate the largest affordable lower quantity for each applicable shop.
- If an even page count exceeds a shop limit, the demo can check half the pages.
  If half the pages qualify, it estimates two runs from one revised quote. Combined delivery remains unconfirmed.
- If no quote ranks and the default shops miss the deadline, the demo can suggest a feasible later date or an eligible alternative shop.
- If the first quote misses a target date, different ranking weights can favor a faster quote that meets it.
  This change requires no new quote.

A local estimate does not commit a shop to a price.
Approval lets the application request a revised quote.
If the request fails, the estimate remains unconfirmed.
The application checks the response and compares the total with the budget.
A valid quote can still miss a requirement.
The demo tracks attempts by shop origin (scheme, host, and port) for each comparison.
Once a revision plan passes, the demo excludes that shop from further attempts unless you decline.
If no option qualifies, the demo can report no feasible date or show no revision.
It places no orders.

## Try a policy in Node.js

Run this example from the repository root.
The standalone guard has no runtime dependencies.

```sh
node --input-type=module <<'JS'
import { guard } from './packages/agent-policy-guard/index.js'
import hotel from './packages/agent-policy-guard/examples/hotel.js'
import procurement from './packages/agent-policy-guard/examples/procurement.js'

console.log(guard({ freeCancellation: false }, hotel).status) // needs_review
console.log(guard({ total: 5000 }, procurement).status)       // pass
console.log(guard({ total: 5001 }, procurement).status)       // blocked
JS
```

The application supplies a nonempty list of synchronous rules.
Each test must return its result immediately.
The guard runs each test and returns its checks and an overall status.
Set `review` to the Boolean value `true` to enable manual review.
If you omit `review`, the guard uses `false`.
The guard throws a `TypeError` before it runs tests if you supply a non-Boolean value, including `"false"` or `undefined`.

| Status | Condition |
| --- | --- |
| `pass` | Every test returns `true`. |
| `needs_review` | A test returns `false` with manual review enabled, and no test fails. |
| `blocked` | A test throws an exception, returns an unexpected value, or returns `false` with manual review disabled. Failures take precedence over warnings. |

The hotel policy flags unconfirmed free cancellation.
The procurement policy requires a nonnegative safe integer up to 5,000.

The legacy adapter uses Ajv to check responses against JSON schemas.
It compares shop details and the capability version with the configuration.
For legacy responses, the adapter takes `shop` from `cap.shop` and `capabilityVersion` from `cap.schemaVersion` in the caller's configuration.
It compares the response digest with the caller’s digest, recalculates prices, and checks expiration.
The digest identifies request text by its SHA-256 hash.
It cannot authenticate the shop.
`classifyTier` uses local checks, the caller's registry, and community settings.
Neither a registry match nor `pass` certifies a provider.
The host and communication runtime must control network access.
The guard cannot prevent arbitrary transmissions.

## Run a local provider

The [starter guide](templates/shop-starter/README.md) recommends Node.js 24.2 or later and OpenSSL 3.
We tested with Node.js 24.23.0, npm 11.21.3, and OpenSSL 3.5.10.
Use a POSIX shell for the examples.

1. Install the locked dependencies, including Ajv, from the repository root.
2. Run the default tests.
3. Start the fictional Ember Print HTTPS server.

```sh
npm ci --ignore-scripts
npm test
npm start
```

The server hosts [Ember Print](https://127.0.0.1:8791/) with a temporary self-signed certificate.
The certificate expires after one day.
Browsers can warn about it.
The server keeps the private key in memory and writes the public certificate to a temporary directory.

4. Keep the server running.
5. Open a second terminal in the repository root.
6. Run the complete `NODE_EXTRA_CA_CERTS` command from the server output.
7. Press Ctrl+C in the first terminal to stop the server and remove the temporary directory.

`NODE_EXTRA_CA_CERTS` lets that Node.js process trust the temporary certificate.
The reference partner check inspects the network description, required resources, and frame restrictions for `https://localhost:8790`.
It does not execute a quote, test user consent, or establish complete integration.
See the [provider guide](docs/provider-guide.md) for integration checks.

### Starter request limits

The [shop configuration](templates/shop-starter/shop.json) lists the values that Ember Print accepts.
The [request builder and parser](print.js) use this format.

```text
Quote <format> <pages>p x<copies> <binding> <paper> bleed3 <color> ship <country> by <date>
```

| Field | Ember Print values |
| --- | --- |
| Format | `A4`, `A5`, `B5`, `B6` |
| Binding | `perfect`, `saddle_stitch`, `wire`, `hardcover` |
| Paper | `matte90`, `matte128`, `gloss128`, `uncoated100` |
| Color | `RGB`, `CMYK`, `MIXED` |
| Country | `JP` |

Use 4–2,000 pages and 1–100,000 copies without leading zeros or separators.
Use a valid `YYYY-MM-DD` date.
Keep the request within 140 characters.

Ember Print further limits eligible jobs to 16–400 pages and 10–5,000 copies.
Allow 10 production days and 2 shipping days.
The shop uses the same printing rate for all supported combinations.
The [quote function](quote.js) and [shop action](templates/shop-starter/actions.js) reject malformed requests with `Invalid request`.
For valid requests outside its capabilities, Ember Print returns `ineligible` with reasons and no total.

## Testing and verification

`npm test` runs the guard, provider classification, shop starter, and Pages tests.
They cover example policies, local HTTPS, partner checks, quotes, legacy responses, and simulated deployment steps.
The starter tests check all 192 combinations of the listed Ember Print values for one job.
The tests do not cover browser consent, PDF privacy, live model calls, end-to-end comparisons, budget recovery, or the Cedar scenario.

Run the separate contract checks after `npm ci --ignore-scripts`.

1. Activate a Python 3 virtual environment in the repository root.
2. Install the schema validator with its format dependencies.
3. Run both validators from `packages/contracts`.

```sh
python3 -m pip install 'jsonschema[format-nongpl]'
cd packages/contracts
node validate-examples.mjs
python3 validate-schemas.py
```

See the [test guide](docs/testing.md) for the contract revision and test scope.

## Adapt the kit to another domain

The hotel and procurement examples cover policy rules alone.
A complete application also needs input and capability schemas, provider connections, request construction, and response normalization.
Implement domain policies, comparison criteria, and recovery strategies.
Connect these components to the host application through the [domain pack interface](docs/domain-pack.md).

## Licenses and attribution

The [MIT license](LICENSE) covers original kit code and names TermSift contributors.
The [reference project](https://github.com/cognizant-ai-labs/agentic-web/tree/0fcb1164e6bc8e0e24378d93226002e929231d9a/skills/agentify-website)
supplies the unchanged `runtime/` files and `scripts/check_partner.mjs`.
The [Apache License 2.0](reference-LICENSE) applies to those files.
