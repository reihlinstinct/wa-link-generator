import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CampaignMetrics, acceptEvent, recordMetric } from '../worker/metrics.js';
import worker from '../worker/index.js';
const origin = 'https://sidewalk-letters.reihlinstinct.workers.dev';
function fixture() {
  const db = new DatabaseSync(':memory:');
  const sql = { exec: (q, ...args) => { const s = db.prepare(q); return /^(SELECT|PRAGMA)/.test(q) ? s.all(...args) : s.run(...args); } };
  const obj = new CampaignMetrics({ storage: { sql } });
  const received = [];
  const env = { METRICS: { jurisdiction: (j) => { assert.equal(j, 'eu'); return { idFromName: (n) => n, get: (id) => { assert.equal(id, 'campaign-daily-v1'); return { fetch: async (req) => { received.push(await req.clone().json()); return obj.fetch(req); } }; } }; } } };
  return { db, obj, env, received, rows: () => db.prepare('SELECT * FROM counts ORDER BY campaign,event').all().map(x => ({...x})) };
}
function req(body, headers = {}) { return new Request(origin + '/event', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }); }
test('atomic SQLite counts preserve 100 concurrent increments and campaign isolation', async () => {
 const f = fixture(); await Promise.all(Array.from({length:100}, () => recordMetric(f.env, 'radak', 'whatsapp_open'))); await recordMetric(f.env,'sidewalks','page_load');
 assert.equal(f.rows().find(x=>x.campaign==='radak').n,100); assert.equal(f.rows().find(x=>x.campaign==='sidewalks').n,1);
 assert.deepEqual(Object.keys(f.rows()[0]).sort(),['campaign','day','event','n']);
});
test('event endpoint allowlists exact payload, campaign, event and origin', async () => {
 const f=fixture();
 for (const b of [{campaign:'radak',event:'whatsapp_open',name:'private'}, {campaign:'radak',event:'draft_ai'}, {campaign:'no-such',event:'page_load'}, null, []]) assert.equal((await acceptEvent(req(b),f.env)).status,400);
 assert.equal((await acceptEvent(req({campaign:'radak',event:'page_load'},{Origin:'https://evil.test'}),f.env)).status,403);
 assert.equal((await acceptEvent(req({campaign:'radak',event:'page_load'},{'Content-Type':'text/plain'}),f.env)).status,415);
 assert.equal((await acceptEvent(req('x'.repeat(161)),f.env)).status,413); assert.equal(f.rows().length,0);
 assert.equal((await acceptEvent(req({campaign:'radak',event:'whatsapp_open'}),f.env)).status,202); assert.equal(f.rows()[0].n,1);
});
test('failed or missing analytics fails closed as measurement, not campaign', async () => {
 assert.equal(await recordMetric({},'radak','page_load'),false);
 assert.equal((await acceptEvent(req({campaign:'radak',event:'page_load'}),{})).status,503);
 const env={METRICS:{jurisdiction(){throw Error('offline');}}}; assert.equal(await recordMetric(env,'radak','page_load'),false);
});
test('retains one year only and exposes no report/write/query endpoint', async () => {
 const f=fixture(); f.db.prepare('INSERT INTO counts VALUES (?,?,?,?)').run('2020-01-01','radak','page_load',2);
 await recordMetric(f.env,'radak','page_load'); assert.equal(f.rows().length,1);
 for(const path of ['/report','/query','/reset','/increment']) assert.equal((await f.obj.fetch(new Request('https://internal'+path))).status,404);
});
test('full Worker event path requires no contacts and leaks no request or content fields', async () => {
 const f=fixture(); const r=await worker.fetch(req({campaign:'radak',event:'page_load'}),f.env);assert.equal(r.status,202);
 assert.deepEqual(f.received,[{campaign:'radak',event:'page_load'}]);
});
test('client WhatsApp click sends only aggregate event and never prevents navigation', async () => {
 const code=readFileSync(new URL('../site/app.js',import.meta.url),'utf8');
 const metricCode=code.slice(code.indexOf('function metric('),code.indexOf('const $ ='));
 const cardCode=code.slice(code.indexOf('function card('),code.indexOf('// Example photos'));
 const requests=[]; const nodes=[];
 function el(tag,attrs={},text){const x={tag,attrs,text,children:[],handlers:{},append(...a){this.children.push(...a);},addEventListener(n,f){this.handlers[n]=f;}};nodes.push(x);return x;}
 const context={CAMP:'radak',el,navigator:{},fetch:(u,o)=>{requests.push({u,...o});return Promise.resolve({});}};vm.createContext(context);
 vm.runInContext(metricCode+'\n'+cardCode+'\ncard({name:"N",role:"R",text:"PRIVATE TEXT",links:{whatsapp:"https://example.test/?secret=private"}});',context);
 const a=nodes.find(x=>x.tag==='a');let prevented=false;a.handlers.click({preventDefault(){prevented=true;}});
 assert.equal(prevented,false);assert.equal(a.attrs.target,'_blank');assert.equal(requests.length,1);
 assert.equal(requests[0].keepalive,true);assert.deepEqual(JSON.parse(requests[0].body),{campaign:'radak',event:'whatsapp_open'}); assert.ok(!JSON.stringify(requests).includes('PRIVATE'));
});
test('server counts one template batch and no private details, without altering response', async () => {
 const f=fixture(); const env={...f.env,CONTACTS:JSON.stringify({lion:{name:'משה',role:'ראש העיר'}}), CAPS:{get:async()=>null,put:async()=>{}}, AI:{run:async()=>{throw Error('quota');}}};
 const r=await worker.fetch(new Request(origin+'/draft',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({campaign:'radak',recipients:['lion'],personas:[],name:'שם פרטי',area:'אזור אישי',note:'',length:'short'})}),env);
 assert.equal(r.status,200);assert.equal((await r.json()).source,'template');
 assert.deepEqual(f.received,[{campaign:'radak',event:'draft_template'}]);assert.equal(f.rows()[0].n,1);
});
