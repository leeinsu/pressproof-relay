# agent-policy-guard

This package evaluates synchronous policy rules without runtime dependencies.
Only an explicit true result passes a check.
A `false` result requires manual review when the rule specifies `review: true`.
If you omit `review`, the guard uses `false`.
The guard throws a `TypeError` before it runs tests if any rule supplies a non-Boolean `review` value.
A failed check blocks the result.
Exceptions block the result.

From the repository root, run `cd packages/agent-policy-guard`.
Save the example as `demo.mjs` in this directory.
Run `node demo.mjs`.
The example prints `pass`.

## Five-line quickstart

```js
import { guard } from 'agent-policy-guard'
const quote = { total: 4500 }
const rule = { id: 'CAP', test: q => q.total <= 5000, message: 'Over budget.' }
const result = guard(quote, [rule])
console.log(result.status)
```

Run `npm test` in this directory.
See examples/print.js, examples/hotel.js and examples/procurement.js.
The application supplies all domain rules and schema checks.

## Result labels

Call `classifyTier(verdict, { origin, networkUrl, registry, community })` after validation.
Use only local guard results.
Supply the caller's registry as an array of exact HTTPS origin and networkUrl pairs.
Set community to true only for external calls.
The caller supplies the complete schema, policy and arithmetic rules.

- Registry-Pinned requires a matching pair and passing checks. This label implies no business audit.
- Community Self-reported requires a separate origin and passing checks. The provider supplies price and quality.
- Policy-Blocked identifies a blocked verdict. Show the failure reason and exclude the result from ranking.

Other results have no label.
