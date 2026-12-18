# Test the community kit

Run these commands from the repository root to test the kit.

```sh
npm ci --ignore-scripts
npm test
```

The adapter uses Ajv for JSON Schema validation.
The standalone guard does not import Ajv.
The shop test starts a local HTTPS server.
It runs the official partner check against that server.
It also checks the quote and the legacy adapter.

Run both contract checks in a Python virtual environment.

```sh
python3 -m pip install 'jsonschema[format-nongpl]'
cd packages/contracts
node validate-examples.mjs
python3 validate-schemas.py
```

Revision 3 is frozen.
Its original README retains the draft status and example origins from the review.
