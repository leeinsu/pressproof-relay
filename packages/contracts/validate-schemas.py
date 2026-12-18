#!/usr/bin/env python3
"""Full JSON Schema validation for TermSift contracts.

Requires: pip install "jsonschema[format-nongpl]"
Fixture clock: 2026-12-12T17:10:00+09:00 (see README, test clock).
"""

import copy
import json
import pathlib
import sys

try:
    import jsonschema
except ImportError:
    print("FAIL jsonschema is not installed. Run: pip install \"jsonschema[format-nongpl]\"")
    sys.exit(1)

try:
    from referencing import Registry, Resource
except ImportError:
    Registry = None

ROOT = pathlib.Path(__file__).resolve().parent
failures = []


def check(name, condition, detail=""):
    print(f"{'PASS' if condition else 'FAIL'} {name}" + (f" — {detail}" if detail else ""))
    if not condition:
        failures.append(name)


def load(path):
    return json.loads((ROOT / path).read_text())


schemas = {}
for path in sorted((ROOT / "schemas").glob("*.json")):
    schemas[path.name] = json.loads(path.read_text())


def validator(schema_name):
    schema = schemas[schema_name]
    if Registry is not None:
        resources = []
        for name, item in schemas.items():
            resources.append((item["$id"], Resource.from_contents(item)))
            # Also register by filename so relative $ref values resolve.
            resources.append(((ROOT / "schemas" / name).as_uri(), Resource.from_contents(item)))
        return jsonschema.Draft202012Validator(
            schema,
            registry=Registry().with_resources(resources),
            format_checker=jsonschema.FormatChecker(),
        )
    # Older jsonschema releases use RefResolver with an explicit store.
    store = {}
    for name, item in schemas.items():
        store[item["$id"]] = item
        store[(ROOT / "schemas" / name).as_uri()] = item
        store[name] = item
    resolver = jsonschema.RefResolver(
        base_uri=(ROOT / "schemas" / schema_name).as_uri(),
        referrer=schema,
        store=store,
    )
    return jsonschema.Draft202012Validator(
        schema,
        resolver=resolver,
        format_checker=jsonschema.FormatChecker(),
    )


def valid(schema_name, instance):
    return not list(validator(schema_name).iter_errors(instance))


for name, schema in schemas.items():
    try:
        jsonschema.Draft202012Validator.check_schema(schema)
        check(f"meta-schema {name}", True)
    except jsonschema.SchemaError as exc:
        check(f"meta-schema {name}", False, str(exc))

check("print-spec example", valid("print-spec.schema.json", load("examples/print-spec.json")))
for shop in load("shops/shops.json"):
    check(f"capability {shop['shop']['id']}", valid("shop-capability.schema.json", shop))
for quote in load("examples/quotes-a-b-c.json"):
    check(f"quote {quote['shop']['id']}", valid("quote-envelope.schema.json", quote))
check("legacy D example", valid("legacy-quote-d.schema.json", load("examples/legacy-quote-d.json")))
verdicts = load("examples/guard-verdicts.json")
for verdict in verdicts:
    check(f"verdict {verdict['status']}", valid("guard-verdict.schema.json", verdict))

# Invalid cases that must be rejected (Gate 1 findings C1 and C2).
legacy = load("examples/legacy-quote-d.json")
for field in ("request_digest", "valid_until"):
    broken = copy.deepcopy(legacy)
    del broken[field]
    check(f"legacy D without {field} rejected", not valid("legacy-quote-d.schema.json", broken))

passed = next(v for v in verdicts if v["status"] == "pass")
for label, quote in (("null", None), ("empty object", {})):
    broken = copy.deepcopy(passed)
    broken["normalizedQuote"] = quote
    check(f"pass verdict with {label} quote rejected", not valid("guard-verdict.schema.json", broken))

broken = copy.deepcopy(passed)
broken["normalizedQuote"]["status"] = "ineligible"
check("pass verdict with ineligible quote rejected", not valid("guard-verdict.schema.json", broken))

broken = copy.deepcopy(passed)
broken["checks"][0]["status"] = "fail"
check("pass verdict with fail check rejected", not valid("guard-verdict.schema.json", broken))

blocked = next(v for v in verdicts if v["status"] == "blocked")
broken = copy.deepcopy(blocked)
broken["normalizedQuote"] = copy.deepcopy(passed["normalizedQuote"])
check("blocked verdict with quote rejected", not valid("guard-verdict.schema.json", broken))

if failures:
    print(f"\n{len(failures)} check(s) failed")
    sys.exit(1)
print("\nAll schema checks passed.")
