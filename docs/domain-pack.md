# Domain pack interface

A domain pack defines the rules for one type of service.
TermSift uses one print pack.
The community kit supplies the provider template and example rules.
The host application supplies the following interface.

1. Create a pack directory beside the print pack in the host application.
   Define the input schema and the capability schema there.
   Keep the plan and resolution schemas in the application layer.
   Keep revision 3 unchanged.
2. Set `maxBytes` and implement `inspect(blob)` for local checks.
   Keep the file inside the browser.
   Implement `compact(fields)` with an explicit field list.
   Implement `parse(text)` as a strict inverse.
   Reject requests longer than 140 characters.
3. Implement `validCap(cap)` and `profile(cap, job, weights)`.
   Return an ID, feasibility flag and numeric priority for planning.
   Lower priority values go first.
   Use only public metadata and allowed job fields.
4. Set `action`, `quoteSchema`, `currency`, `symbol` and example labels.
   Register a read action with one request string in the provider bridge.
   Set the exact caller origin.
   Supply `shopRunner` only for the local HTTP regression server.
5. Implement `review(raw, context)`.
   Normalize provider data before you check the digest and required fields.
   Recalculate all amounts in integer minor units.
   Return the guard verdict, normalized response, quality and unmapped fields.
   Map eligible results to price, delivery days and quality for comparison.
6. Implement `recovery(record, cap, fields)` for supported rejections.
   Return the target, revised fields and a permitted proposal.
   Return no option when a safe recovery is unavailable.
   Implement `combine(quote)` for checked results.
   Supply the recovery explanation in `recovered`.
7. Connect the pack to the host form and provider configuration.
   Test consent refusal, invalid plans, invalid totals and expired responses.
   Test a user request for one recovery round.
   Use the print, hotel and procurement guard examples as test references.

A new domain needs its own host integration.
The external URL input accepts compatible print providers only.
