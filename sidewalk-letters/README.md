# sidewalk-letters

Static Hebrew site plus a small Cloudflare Worker. A resident picks recipients, optionally adds a name, area and a free-text style hint, and gets a personal letter per recipient with mailto / wa.me links. The resident sends it themselves.

Design
- The Worker is a drafting function, not a chat agent. It holds no personal data and has no connection to any assistant account or private conversation.
- Free text is capped, cleaned and passed to the model as delimited data. Model output is validated (Hebrew only, length, no URLs/emails/numbers); if it fails, a fixed template is used. Off-topic requests (math etc.) never produce an answer.
- Recipient details are a Worker secret (`CONTACTS`), not in this repo.
- Limits: 6 drafts/hour per IP (hashed), 400/day total. Nothing is stored.
- Model: Cloudflare Workers AI (free tier).

Tests: `node --test test/logic.test.mjs`
