# Private daily campaign counters

Status: implemented on a branch; not active until reviewed, merged, CI-qualified and deployed. No historical clicks can be reconstructed.

## Definitions

- `page_load`: successful client initialization. Reloads, bots running JavaScript, and our checks may count. Not unique people, sessions, or a server pageview.
- `draft_ai` / `draft_template`: one successfully prepared server response batch, independent of recipient count. Includes responses discarded by a visitor who changed inputs. Not proof the visitor read or sent anything.
- `whatsapp_open`: activation of a prepared WhatsApp link. Repeated activations count repeatedly. Browser blocking, leaving the page or network failure can lose the event. Not proof WhatsApp opened, a message was sent, or an official received it.

No response cache or forced uniqueness is added. This change does not change message generation.

## Privacy and storage

Only UTC day, allowlisted campaign ID, allowlisted event name and integer count are persisted. No IP, IP hash, name, note, location, recipient phone, message body, outgoing link, cookie, fingerprint, stable visitor ID or raw event log is stored by the analytics code. Requests necessarily pass through Cloudflare's existing network and ordinary platform telemetry; this is not a promise that Cloudflare sees no network metadata.

The public `/event` endpoint accepts only exact `{campaign,event}` JSON under 161 bytes from the site's Origin. Browser events cannot claim server draft success. It rejects extra keys, unknown campaigns/events and other origins. No new analytics script, third party or browser storage is used. Origin is not proof of a human: scripted clients can forge events. Counts are operational estimates, not fraud-resistant audited numbers.

An EU-jurisdiction SQLite Durable Object serializes atomic increments in one aggregate table. No raw request is forwarded to it. Existing CAPS data is neither reused nor migrated. Rows older than 365 days are removed on the next event, so an idle object may retain old aggregates until activity resumes. Cloudflare logs object IDs outside the jurisdiction for billing/debugging; Worker ingress is not region restricted. Anonymous aggregates only, not user content, enter this new store.

## Free-only rollout gate

Official pricing currently lists Workers Free SQLite Durable Objects, 100,000 requests/day, 100,000 rows written/day, 5 million rows read/day and 5GB storage. Exceeding the Free limits fails operations rather than charging overage. Never upgrade, add a card, or deploy under a paid plan without separate approval. The existing account's actual Free plan and binding/migration support must be checked before rollout. Aggregate upserts/index maintenance/retention can use more than one row write per event. High traffic can exhaust shared account limits; failed measurement must not block drafting or navigation. The per-cell values are not silently capped.

Sources checked November 28, 2026:
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://developers.cloudflare.com/durable-objects/reference/data-location/
- https://developers.cloudflare.com/durable-objects/observability/data-studio/

## Reporting and checks

There is deliberately no public report, SQL, reset or export endpoint. Read the `CampaignMetrics` object's `campaign-daily-v1` name in the EU jurisdiction through authenticated Cloudflare Durable Objects Data Studio. Use a SELECT such as:

```sql
SELECT day, campaign, event, n FROM counts ORDER BY day DESC, campaign, event;
```

Data Studio requires account access. Confirm the production namespace and jurisdiction in the dashboard before using it. If Data Studio cannot locate the EU object, reporting remains blocked; do not expose a public report as a shortcut. Screenshots and reports must label UTC window, campaign, event definitions and incomplete/client-event limitations. Zero before deployment means unmeasured, not zero usage.

Rollout acceptance: green native CI and independent review on exact source; verified Free plan; migration/bindings including existing AI/CAPS/CONTACTS preserved; actual production asset hashes; authenticated report query. Use a separate local/test object for synthetic event verification, never production. Do not make new AI calls or click real WhatsApp links to test counters. A synthetic production increment would contaminate the only aggregates and cannot be distinguished later.
