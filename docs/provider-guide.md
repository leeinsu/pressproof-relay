# Provider guide

## Build a provider · MIT

[Deploy to Cloudflare Pages](../templates/shop-starter/README.md#deploy-to-cloudflare-pages)

Follow the setup instructions for `templates/shop-starter`.
Run `npm run pages -- PROJECT https://termsift.pages.dev` with your project name.
Select **Deploy to Cloudflare Pages** in the local launcher.
The launcher runs `check_partner.mjs` after deployment.
Check the result before you share your URL.

## Read the result labels

- **Registry-Pinned** identifies a configured origin and network that passed the checks.
  This label does not certify the business.
- **Community Self-reported** identifies an external provider that passed format and policy checks.
  The provider supplies the price and quality.
- **Policy-Blocked** identifies a failed policy check.
  The result receives no score.

## Architecture

The live browser checks the PDF locally.
After consent, it sends a print specification of at most 140 characters to each selected shop.
The shop bridge exposes one read action called `read_quote`.
The shop calculates the price in integer yen.
The caller checks the request digest, totals, data requirements and expiry.
An adapter converts legacy fields before the caller checks the standard quote.
Only eligible quotes with a `pass` verdict enter comparison.
The kit contains the shop and reusable checks.
The live comparison interface runs separately.

## Security position

The design uses capability absence.
The shop action has no file input, upload tool, order action or payment action.
The guard evaluates the rules that your application supplies.
It cannot control network access or prevent other code from sending data.
Validate the input schema before you apply domain rules.
Use trusted configuration for the expected shop and price.
A digest binds the response to the request text.
It does not authenticate a shop.

The default manifest allows only the four listed shops.
The live site grants access to one additional origin for one approved request.
Use the full HTTPS network URL from the provider capability document.
Community prices and quality scores are self-reported.
A successful partner check does not grant access to the live demo.
Use your own caller for integration tests.
