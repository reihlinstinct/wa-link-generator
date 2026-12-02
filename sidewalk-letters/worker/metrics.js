// No identifiers, raw requests, content or user-level records enter this store.
import { campaignOf } from './campaigns.js';
export const EVENTS = new Set(['page_load', 'whatsapp_open', 'draft_ai', 'draft_template']);
const ORIGIN = 'https://sidewalk-letters.reihlinstinct.workers.dev';
export function campaignId(value) {
  if (value === 'sidewalks' || value === '') return 'sidewalks';
  return typeof value === 'string' && campaignOf(value) ? value : null;
}
export async function recordMetric(env, campaign, event) {
  if (!env.METRICS || !EVENTS.has(event) || !campaignId(campaign)) return false;
  try {
    const ns = env.METRICS.jurisdiction('eu');
    const stub = ns.get(ns.idFromName('campaign-daily-v1'));
    const r = await stub.fetch(new Request('https://metrics.internal/increment', {
      method: 'POST', body: JSON.stringify({ campaign: campaignId(campaign), event }),
    }));
    return r.ok;
  } catch { return false; } // Measurement must never break drafting or outgoing navigation.
}
export async function acceptEvent(req, env) {
  if (req.headers.get('Origin') !== ORIGIN) return { status: 403, body: { error: 'forbidden' } };
  if (!req.headers.get('Content-Type')?.startsWith('application/json')) return { status: 415, body: { error: 'json_required' } };
  // Bounded stream: do not buffer an arbitrary body or trust Content-Length.
  const reader = req.body?.getReader(); let n = 0, chunks = [];
  if (!reader) return { status: 400, body: { error: 'bad_event' } };
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    n += value.length; if (n > 160) { await reader.cancel(); return { status: 413, body: { error: 'too_large' } }; }
    chunks.push(value);
  }
  let data;
  try { const all = new Uint8Array(n); let i = 0; for (const c of chunks) { all.set(c, i); i += c.length; } data = JSON.parse(new TextDecoder().decode(all)); } catch { return { status: 400, body: { error: 'bad_event' } }; }
  if (!data || Object.keys(data).sort().join(',') !== 'campaign,event' || !campaignId(data.campaign) || !['page_load', 'whatsapp_open'].includes(data.event)) return { status: 400, body: { error: 'bad_event' } };
  const ok = await recordMetric(env, data.campaign, data.event);
  return { status: ok ? 202 : 503, body: { recorded: ok } };
}
export class CampaignMetrics {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, campaign TEXT NOT NULL, event TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day,campaign,event))');
  }
  async fetch(req) {
    // Private DO binding only. The Worker exposes no report, reset or query endpoint.
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/increment') return new Response(null, { status: 404 });
    const { campaign, event } = await req.json();
    if (!campaignId(campaign) || !EVENTS.has(event)) return new Response(null, { status: 400 });
    const now = new Date(), day = now.toISOString().slice(0, 10);
    const cutoff = new Date(now.getTime() - 365 * 86400000).toISOString().slice(0, 10);
    this.sql.exec('DELETE FROM counts WHERE day < ?', cutoff);
    // Atomic aggregate update. No user-level rows or identifiers.
    this.sql.exec('INSERT INTO counts(day,campaign,event,n) VALUES (?,?,?,1) ON CONFLICT(day,campaign,event) DO UPDATE SET n=n+1', day, campaignId(campaign), event);
    return new Response(null, { status: 204 });
  }
}
