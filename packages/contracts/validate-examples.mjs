import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const failures = [];
const check = (name, condition, detail = "") => {
  console.log(`${condition ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures.push(name);
};

// Every schema and example must at least be valid JSON.
for (const dir of ["schemas", "examples", "shops"]) {
  for (const file of readdirSync(join(root, dir))) {
    if (file.endsWith(".json")) readJson(join(dir, file));
  }
}
check("all JSON files parse", true);

const spec = readJson("examples/print-spec.json");
const weights = spec.preferences.weights;
check("weights sum to 1", Math.abs(weights.price + weights.turnaround + weights.quality - 1) < 1e-6);
check("artwork excluded", spec.privacy.artworkIncluded === false && spec.privacy.filenameIncluded === false && spec.privacy.fileHashIncluded === false);
check("geometry pages within total", spec.preflight.geometryCheckedPages <= spec.preflight.totalPages);
check("image pages within total", spec.preflight.imageCheckedPages <= spec.preflight.totalPages);

const compact = readFileSync(join(root, "examples/compact-request.txt"), "utf8").trim();
check("compact request fits consent card", compact.length <= 140, `${compact.length} chars`);
const digest = `sha256:${createHash("sha256").update(compact).digest("hex")}`;

const shops = readJson("shops/shops.json");
check("four shops configured", shops.length === 4);
check("shop origins are distinct", new Set(shops.map((s) => s.shop.origin)).size === 4);
const byId = Object.fromEntries(shops.map((s) => [s.shop.id, s]));
check("shop A rejects 240 pages", byId["shop-a"].limits.maxPages < spec.job.pages);
check("shop B requires artwork upload", byId["shop-b"].requiredData.includes("original_file_upload"));
check("shop D uses legacy adapter", byId["shop-d"].adapterId === "legacy-d-to-quote-v1");
check("shop D has multi-agent topology", byId["shop-d"].agentTopology.length > 1);

const printingMinor = (shop, pages, copies) =>
  Math.floor((shop.pricing.perPageCopyMilliMinor * pages * copies + 500) / 1000);
const expectedTotal = (shop) =>
  shop.pricing.setupMinor + printingMinor(shop, spec.job.pages, spec.job.copies) + shop.pricing.shippingMinor;
// C3 regression: 17 pages x 11 copies must still produce integer yen.
for (const shop of shops) {
  check(`${shop.shop.id} fractional-rate case rounds to integer yen`, Number.isInteger(printingMinor(shop, 17, 11)), `${printingMinor(shop, 17, 11)} yen`);
}

const quotes = readJson("examples/quotes-a-b-c.json");
for (const quote of quotes) {
  check(`${quote.shop.id} digest binds to compact request`, quote.requestDigest === digest);
  if (quote.status === "eligible") {
    const sum = quote.lineItems.reduce((acc, item) => acc + item.amountMinor, 0);
    check(`${quote.shop.id} line items sum to total`, sum === quote.totalMinor, `${sum} = ${quote.totalMinor}`);
    check(`${quote.shop.id} total matches pricing formula`, quote.totalMinor === expectedTotal(byId[quote.shop.id]));
  } else {
    check(`${quote.shop.id} ineligible has reasons and no total`, quote.ineligibilityReasons.length > 0 && quote.totalMinor === null);
  }
}

const legacy = readJson("examples/legacy-quote-d.json");
const legacySum =
  legacy.est_cost.breakdown.setup_yen +
  legacy.est_cost.breakdown.printing_yen +
  legacy.est_cost.breakdown.shipping_yen;
check("legacy D breakdown sums to amount", legacySum === legacy.est_cost.amount_yen);
check("legacy D total matches pricing formula", legacy.est_cost.amount_yen === expectedTotal(byId["shop-d"]));
check("legacy D digest binds to compact request", legacy.request_digest === digest);
check("legacy D expiry present", typeof legacy.valid_until === "string" && legacy.valid_until.length > 0);
check("legacy D tax included", legacy.est_cost.tax_included === true);

const verdicts = readJson("examples/guard-verdicts.json");
const blocked = verdicts.find((v) => v.status === "blocked");
const passed = verdicts.find((v) => v.status === "pass");
check("blocked verdict carries no quote", blocked && blocked.normalizedQuote === null);
check("passed verdict carries normalized D quote", passed?.normalizedQuote?.shop?.id === "shop-d");
check("passed verdict quote is eligible", passed?.normalizedQuote?.status === "eligible");
check("passed verdict has no fail check", passed?.checks?.every((c) => c.status !== "fail"));
check("unmapped legacy field reported", passed?.adapter?.unmappedFields?.includes("internal_priority_code"));

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nAll contract example checks passed.");
