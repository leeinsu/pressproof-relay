# Start a fictional print shop

Use Node.js 24.2 or later and OpenSSL 3.
Run the commands from the repository root.
The local shop needs no account, API key or npm install.

1. Run `npm start`.
2. Copy the complete command that starts with `NODE_EXTRA_CA_CERTS`.
3. Run that command in a second POSIX shell from the same directory.
4. Check for `OK: https://127.0.0.1:8791/ember_print can be called from https://localhost:8790.`
5. Stop the server with Ctrl+C.

The server generates a temporary certificate for the loopback address.
The key stays in memory.
The printed command trusts the certificate for one process.
Restart the server to renew the certificate after one day.
The checker tests partner configuration.
It does not execute a browser consent flow.

## Make your own shop

Edit `templates/shop-starter/shop.json`.
Give the network a unique lowercase name with underscores.
Set a unique shop ID and a fictional shop name.
Set the page limits and prices.
Choose [request values](../../README.md#starter-request-limits) that the parser accepts.
Use two uppercase letters for each delivery country.
The local server and static site generator reject unsupported configuration values.
The example form uses the default specification.
Use `read_quote` for other combinations.
The printing rate uses thousandths of a yen per page per copy.
Set `callerOrigin` to one exact HTTPS origin without a trailing slash.
Restart the server.
Run the new command that the server prints.
The bundled regression test uses the original Ember configuration.

The server derives the manifest and capability URLs from its listening address.
Only the three public JSON documents allow cross-origin reads.
The bridge checks the caller origin for the read action.
For a separate caller, add the shop origin to that caller's closed peer list.
Register the network URL in the caller's tools.
Keep a separate consent card for each origin.
Use the external provider input for a separate community request.

## Adapt a legacy response

Use `legacy-adapter.js` on the caller side.
See `test.js` for the complete Delta example.
Use the capability from trusted configuration.
Compute the digest from the exact request you sent.
Pass both values to `review` with the job and weights.
The adapter checks the legacy shape before it maps the fields.
It reports `internal_priority_code` without using it in the price.
Unexpected fields block the quote.
Request manual review when `tax_included` is false.
Use only `guardVerdict.normalizedQuote` when the verdict is `pass`.
Use a fixed clock only for fixtures.

## Deploy to Cloudflare Pages

The [Cloudflare deploy button](https://developers.cloudflare.com/workers/platform/deploy-buttons/) supports Workers only.
This starter provides a local Pages button.
Use Wrangler 4 on your PATH with an authenticated account.
Use an existing Direct Upload project with production branch `main`.
Check that the project name matches its exact `PROJECT.pages.dev` hostname.
Stop if Pages assigned a different hostname.

1. Replace `PROJECT` with the project name.
2. Specify the exact caller origin in the command.
   This origin replaces the local caller for this deployment.
3. Run this command from the repository root.

   ```sh
   npm run pages -- PROJECT https://termsift.pages.dev
   ```

4. Open the loopback URL that the command prints.
5. Check the production network and caller.
6. Select **Deploy to Cloudflare Pages** once to publish the static shop.
7. Wait for the partner check result.
8. Press Ctrl+C to close the local server.

The button runs Wrangler first.
It then runs the official checker against the production network.
A deployment error stops the check.
Check the Wrangler session and project settings before you restart the command.
If only the partner check fails, wait for Pages to serve the new files.
Repeat the check with your network name and caller origin.

```sh
node scripts/check_partner.mjs https://PROJECT.pages.dev/ember_print --origin https://termsift.pages.dev
```
