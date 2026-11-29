# sidewalk-letters

Static Hebrew site plus a small Cloudflare Worker. A resident picks recipients, optionally adds a name, area and a free-text style hint, and gets a personal letter per recipient with mailto / wa.me links. The resident sends it themselves.

Design
- The Worker is a drafting function, not a chat agent. It holds no personal data and has no connection to any assistant account or private conversation. It is NOT the user's assistant drafting: it is a separate free-model function.
- Free text is capped, cleaned and passed to the model as delimited data. Model output is validated (Hebrew only, length, no URLs/emails/numbers); if it fails, a fixed template is used. Off-topic requests (math etc.) never produce an answer.
- Recipient details are a Worker secret (`CONTACTS`), not in this repo.
- Limits: 6 drafts/hour per IP (hashed), 400/day total. Letter text is not stored by us. KV keeps a truncated hash of the IP plus counters (about 1h / 25h TTL). Workers AI processes the visitor's text on Cloudflare's network (region not pinnable; check data-residency limits before enabling). Cloudflare plan: Workers Free (no payment method), so no overage billing.
- Model: Cloudflare Workers AI (free tier).

Gender of the wording: Hebrew first-person verbs and adjectives depend on gender, which the site cannot know. The Worker takes the first word of the visitor's name (honorifics skipped) and looks it up in `worker/namestats.js`: counts of Israeli residents with that current first name, by sex, born 1949-2024. P(female) = female / (male + female). At 90 percent or more for one gender (`CONFIDENCE` in `worker/names.js`) it writes in that gender. A missing, mixed (for example נועם, יובל, שחר), rare or unknown name makes `/draft` answer `{needGender:true}` before any model call or rate-limit use, and the page shows a popup (masculine, feminine, or neutral wording). The visitor can change it after the draft. The lookup runs inside the Worker on the typed name only: nothing is sent to a third party and the name is not stored. A hyphenated name (for example דוד-מיכל) is used only when every part points to the same gender with at least 90 percent; otherwise it asks. A few common Latin spellings (David, Dana, Moshe) map to the Hebrew name; other Latin-letter names ask. Model output is checked for the common first-person forms of the wrong gender and for slash forms; a miss falls back to the neutral template. That check is best-effort, not a guarantee.

Name data: aggregate counts per name only. Source: babynamesIL (CC0, https://github.com/aviezerl/babynamesIL, data from the Israel Central Bureau of Statistics release 391/2025, which is published under the CBS open license). Regenerate with `node data/build-names.mjs <babynamesIL.csv>` (names with at least 40 people in total are kept; names with quotes or non-letters are skipped, so they ask). The statistics describe people's registered names; they are a probability, not a certainty about any individual.

Tests: `node --test test/*.test.mjs`

Optional image: drawn in the browser on a canvas, shared via the Web Share API or downloaded.
Recipients: `CONTACTS` secret is JSON `{id:{name,role,salutation,email?,wa?}}`; adding a recipient needs no code change.

## Campaigns and direct links
Each campaign is an entry in `worker/campaigns.js` (title, intro, AI topic, mail subject, examples KV key, optional share image, and its own `recipients` allowlist of contact ids). Its direct link is `<worker host>/c/<id>`; `/` opens the default campaign (`sidewalks`). Unknown ids return 404. A campaign exposes only the contacts in its own `recipients` list (none if omitted); the CONTACTS secret is never exposed as a whole. Examples are read from the campaign's own KV key. A new campaign needs a registry entry and review, and is not enabled by KV or secret changes alone.

Template fallback wording is neutral. Its response reports `gender: n` and `genderSource: template`; `selectedGender` and `selectedGenderSource` retain the choice or inference for the next AI retry. The page labels that fallback as neutral and omits the ineffective gender switch.
