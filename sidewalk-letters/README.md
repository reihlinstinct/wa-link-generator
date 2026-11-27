# sidewalk-letters

Static Hebrew site plus a small Cloudflare Worker. A resident picks recipients, optionally adds a name, area and a free-text style hint, and gets a personal letter per recipient with mailto / wa.me links. The resident sends it themselves.

Design
- The Worker is a drafting function, not a chat agent. It holds no personal data and has no connection to any assistant account or private conversation. It is NOT the user's assistant drafting: it is a separate free-model function.
- Free text is capped, cleaned and passed to the model as delimited data. Model output is validated (Hebrew only, length, no URLs/emails/numbers); if it fails, a fixed template is used. Off-topic requests (math etc.) never produce an answer.
- Recipient details are a Worker secret (`CONTACTS`), not in this repo.
- Limits: 6 drafts/hour per IP (hashed), 400/day total. Letter text is not stored by us. KV keeps a truncated hash of the IP plus counters (about 1h / 25h TTL). Workers AI processes the visitor's text on Cloudflare's network (region not pinnable; check data-residency limits before enabling). Cloudflare plan: Workers Free (no payment method), so no overage billing.
- Model: Cloudflare Workers AI (free tier).

Tests: `node --test test/logic.test.mjs`

Optional image: drawn in the browser on a canvas, shared via the Web Share API or downloaded.
Recipients: `CONTACTS` secret is JSON `{id:{name,role,salutation,email?,wa?}}`; adding a recipient needs no code change.
