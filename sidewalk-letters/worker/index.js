import { recordMetric, acceptEvent } from './metrics.js';
export { CampaignMetrics } from './metrics.js';
import { ASSETS } from './assets.js';
import { campaignOf, allowedIds, CAMPAIGN_PATH } from './campaigns.js';
import { inferGender } from './names.js';
import { validateInput, buildPrompt, parseLetters, fallbackLetter, sign, buildLinks, PERSONAS, MAX, areaMatches } from './logic.js';

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' https://reihlinstinct.github.io; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const ALLOWED_ORIGINS = ['https://sidewalk-letters.reihlinstinct.workers.dev'];
const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const HOURLY_PER_IP = 6;
const DAILY_TOTAL = 400;

function cors(req) {
  const o = req.headers.get('Origin');
  const h = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
  if (o && ALLOWED_ORIGINS.includes(o)) {
    h['Access-Control-Allow-Origin'] = o;
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return h;
}
const json = (req, obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: cors(req) });

async function hit(kv, key, limit, ttl) {
  const cur = parseInt((await kv.get(key)) || '0', 10);
  if (cur >= limit) return false;
  await kv.put(key, String(cur + 1), { expirationTtl: ttl });
  return true;
}

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (url.pathname === '/event' && req.method === 'POST') {
      const result = await acceptEvent(req, env);
      return json(req, result.body, result.status);
    }
    let contacts;
    try { contacts = JSON.parse(env.CONTACTS); } catch { return json(req, { error: 'server_config' }, 500); }
    if (!contacts || typeof contacts !== 'object' || Array.isArray(contacts)) return json(req, { error: 'server_config' }, 500);

    const cm = url.pathname.match(CAMPAIGN_PATH);
    if (cm && req.method === 'GET') {
      if (!campaignOf(cm[1])) return json(req, { error: 'not_found' }, 404);
      return new Response(ASSETS['/'][1], { headers: { 'Content-Type': ASSETS['/'][0], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': CSP } });
    }

    if (url.pathname === '/recipients' && req.method === 'GET') {
      const camp = campaignOf(url.searchParams.get('c'));
      if (!camp) return json(req, { error: 'not_found' }, 404);
      return json(req, {
        campaign: { title: camp.title, lead: camp.lead, image: camp.image, knownStreets: Array.isArray(camp.knownStreets) ? camp.knownStreets : [], areaHint: camp.areaHint || '', examplesTitle: camp.examplesTitle || '' },
        recipients: allowedIds(camp, contacts).map((id) => ({ id, name: contacts[id].name, role: contacts[id].role })),
        personas: Object.entries(camp.personas).map(([id, label]) => ({ id, label })),
        limits: MAX,
      });
    }

    if (url.pathname === '/examples' && req.method === 'GET') {
      // Curated, user-approved real examples only. Empty until the user approves a selection.
      const camp = campaignOf(url.searchParams.get('c'));
      if (!camp) return json(req, { error: 'not_found' }, 404);
      let items = [];
      try { items = JSON.parse((await env.CAPS.get(camp.examplesKey)) || '[]'); } catch { items = []; }
      if (!Array.isArray(items)) items = [];
      const area = url.searchParams.get('area') || '';
      const match = (x) => areaMatches(area, x.streets);
      // Flag matches, put them first, THEN cap - a matched item beyond the first six must not be dropped.
      items = items.filter((x) => x && typeof x.caption === 'string').map((x) => ({
        caption: String(x.caption).slice(0, 200),
        note: x.note ? String(x.note).slice(0, 200) : undefined,
        case_no: x.case_no ? String(x.case_no).slice(0, 30) : undefined,
        image: typeof x.image === 'string' && x.image.startsWith('https://reihlinstinct.github.io/') ? x.image : undefined,
        matched: match(x) || undefined,
      }));
      items.sort((a, b) => (b.matched ? 1 : 0) - (a.matched ? 1 : 0));
      items = items.slice(0, 6);
      return json(req, { items });
    }

    if (url.pathname === '/draft' && req.method === 'POST') {
      const origin = req.headers.get('Origin');
      if (!origin || !ALLOWED_ORIGINS.includes(origin)) return json(req, { error: 'forbidden' }, 403);
      const len = parseInt(req.headers.get('Content-Length') || '0', 10);
      if (len > 4096) return json(req, { error: 'too_large' }, 413);
      let body;
      try { body = JSON.parse((await req.text()).slice(0, 4096)); } catch { return json(req, { error: 'bad_request' }, 400); }
      const camp = campaignOf(body && body.campaign);
      if (!camp) return json(req, { error: 'bad_campaign' }, 400);
      const v = validateInput(body, allowedIds(camp, contacts), camp);
      if (v.error) return json(req, { error: v.error }, 400);
      const input = v.value;
      // Gender of the first-person wording: the visitor's explicit choice, else the first name when it is a confident match, else ask (no model call, no rate-limit use).
      let genderSource = 'chosen';
      if (!input.gender) {
        const g = inferGender(input.name);
        if (!g) return json(req, { needGender: true, hasName: !!input.name });
        input.gender = g; genderSource = 'name';
      }

      const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
      const day = new Date().toISOString().slice(0, 10);
      const hour = new Date().toISOString().slice(0, 13);
      const okIp = await hit(env.CAPS, `ip:${await sha(ip)}:${hour}`, HOURLY_PER_IP, 3700);
      const okAll = okIp && (await hit(env.CAPS, `all:${day}`, DAILY_TOTAL, 90000));
      if (!okAll) return json(req, { error: 'rate_limited' }, 429);

      let letters = null;
      let source = 'ai';
      try {
        const { system, user } = buildPrompt(input, contacts, camp);
        // Up to two attempts: a rejected letter (gendered participle, invented claim, corrupted glyph) gets one retry before the template.
        for (let attempt = 0; attempt < 2 && !letters; attempt++) {
          const res = await env.AI.run(MODEL, {
            messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
            max_tokens: 2000,
            temperature: 0.8,
          });
          letters = parseLetters(res && (res.response ?? res), input.recipients, camp, input.gender);
        }
      } catch { letters = null; }
      if (!letters && !camp.fallback) return json(req, { error: 'unavailable' }, 503);
      if (!letters) {
        source = 'template';
        letters = {};
        input.recipients.forEach((id, i) => { letters[id] = fallbackLetter(input, contacts[id], i, camp); });
      }
      const out = input.recipients.map((id) => {
        const text = sign(letters[id], input.name);
        return { id, name: contacts[id].name, role: contacts[id].role, text, links: buildLinks(contacts[id], text, camp) };
      });
      // The neutral fallback does not implement the requested wording mode. Keep the
      // choice separately so a later AI retry can still honor it.
      // Count one successful draft batch, not individual recipient letters or sends.
      const metric = recordMetric(env, camp.id || body.campaign || 'sidewalks', `draft_${source}`);
      if (ctx) ctx.waitUntil(metric); else await metric;
      return json(req, { source, gender: source === 'template' ? 'n' : input.gender,
        genderSource: source === 'template' ? 'template' : genderSource,
        selectedGender: input.gender, selectedGenderSource: genderSource, letters: out });
    }
    const a = req.method === 'GET' && ASSETS[url.pathname === '/index.html' ? '/' : url.pathname];
    if (a) {
      return new Response(a[1], { headers: { 'Content-Type': a[0], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': CSP } });
    }
    return json(req, { error: 'not_found' }, 404);
  },
};
