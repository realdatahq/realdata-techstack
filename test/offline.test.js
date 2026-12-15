'use strict';

// Offline tests against a local mock of the Real Data API.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { execFile } = require('node:child_process');
const path = require('node:path');

const Wappalyzer = require('..');
const { Client, analyze, RealDataError, toDomain } = Wappalyzer;

let server;
let base;
let inFlight = 0;
let maxInFlight = 0;
let hits = [];
let fail429 = 0;

const TECH = {
  slug: 'shopify',
  name: 'Shopify',
  versions: ['2.0'],
  categories: [{ id: 6, slug: 'ecommerce', name: 'Ecommerce' }],
  confidence: 100,
  confirmedAt: 1796909493,
};

test.before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    hits.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), key: req.headers['x-api-key'] });
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    setTimeout(() => {
      inFlight -= 1;
      const send = (status, body) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.headers['x-api-key'] !== 'rd_test') return send(403, { message: 'Invalid API key' });
      if (fail429 > 0) {
        fail429 -= 1;
        return send(429, { message: 'Too many requests' });
      }
      if (url.pathname === '/api/compat/wappalyzer/v2/lookup/') {
        const urls = url.searchParams.get('urls').split(',');
        return send(
          200,
          urls.map((u) => (u.includes('bad') ? { url: u, errors: ['Unreachable'] } : { url: u, technologies: [TECH] }))
        );
      }
      if (url.pathname === '/api/v1/techstack') return send(200, { domain: url.searchParams.get('domain'), technologies: [] });
      if (url.pathname === '/api/v1/usage') return send(200, { used: 1, limit: 1000, remaining: 999 });
      return send(404, { message: 'not found' });
    }, 20);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());
test.beforeEach(() => {
  hits = [];
  maxInFlight = 0;
  fail429 = 0;
});

test('wappalyzer 6.x style: init, open, analyze, destroy', async () => {
  const w = new Wappalyzer({ apiKey: 'rd_test', baseUrl: base, browser: 'chrome', maxDepth: 3 });
  await w.init();
  const site = await w.open('https://shop.example.com', { 'user-agent': 'x' });
  const results = await site.analyze();
  await w.destroy();
  assert.deepStrictEqual(results.urls, { 'https://shop.example.com': { status: 200 } });
  assert.strictEqual(results.technologies.length, 1);
  const t = results.technologies[0];
  assert.strictEqual(t.name, 'Shopify');
  assert.strictEqual(t.version, '2.0');
  assert.strictEqual(t.confidence, 100);
  assert.deepStrictEqual(t.categories, [{ id: 6, slug: 'ecommerce', name: 'Ecommerce' }]);
  for (const k of ['description', 'icon', 'website', 'cpe']) assert.ok(k in t);
  assert.strictEqual(hits[0].key, 'rd_test');
});

test('simple-wappalyzer style analyze({ url, html, headers })', async () => {
  const techs = await analyze({ url: 'example.com', html: '<html></html>', headers: {} }, { apiKey: 'rd_test', baseUrl: base });
  assert.strictEqual(techs[0].slug, 'shopify');
  assert.strictEqual(hits[0].query.urls, 'https://example.com');
});

test('errors per url become urls[url].error', async () => {
  const w = new Wappalyzer({ apiKey: 'rd_test', baseUrl: base });
  const site = await w.open('https://bad.example');
  let emitted = null;
  site.on('error', (e) => (emitted = e));
  const r = await site.analyze();
  assert.strictEqual(r.urls['https://bad.example'].status, 0);
  assert.match(r.urls['https://bad.example'].error, /Unreachable/);
  assert.ok(emitted);
});

test('missing key fails before any request, with the packs link', async () => {
  const old = process.env.REALDATA_API_KEY;
  delete process.env.REALDATA_API_KEY;
  try {
    await assert.rejects(new Wappalyzer({ baseUrl: base }).init(), (e) => e.code === 'missing_api_key' && /packs/.test(e.message));
    assert.strictEqual(hits.length, 0);
  } finally {
    if (old !== undefined) process.env.REALDATA_API_KEY = old;
  }
});

test('wrong key gives RealDataError 403', async () => {
  const c = new Client({ apiKey: 'rd_wrong', baseUrl: base });
  await assert.rejects(c.usage(), (e) => e instanceof RealDataError && e.status === 403);
});

test('requests on one key run one at a time and batch 10 urls per call', async () => {
  const c = new Client({ apiKey: 'rd_test', baseUrl: base });
  const urls = Array.from({ length: 23 }, (_, i) => `site${i}.example`);
  const [a, b] = await Promise.all([c.wappalyzerLookup(urls), c.usage()]);
  assert.strictEqual(a.length, 23);
  assert.strictEqual(b.remaining, 999);
  assert.strictEqual(maxInFlight, 1);
  assert.strictEqual(hits.filter((h) => h.path.includes('wappalyzer')).length, 3);
});

test('429 is retried', async () => {
  fail429 = 2;
  const c = new Client({ apiKey: 'rd_test', baseUrl: base, maxRetries: 3 });
  const u = await c.usage();
  assert.strictEqual(u.used, 1);
  assert.strictEqual(hits.length, 3);
});

test('lookup sends a bare domain', async () => {
  const c = new Client({ apiKey: 'rd_test', baseUrl: base });
  const r = await c.lookup('https://www.Example.com/pricing?x=1');
  assert.strictEqual(r.domain, 'example.com');
  assert.strictEqual(toDomain('shop.example.co.uk'), 'shop.example.co.uk');
});

function cli(args, env) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(__dirname, '..', 'bin', 'realdata-techstack.js'), ...args], { env: { ...process.env, ...env } }, (err, stdout, stderr) =>
      resolve({ code: err ? err.code : 0, stdout, stderr })
    );
  });
}

test('cli prints the wappalyzer shape and ignores old browser flags', async () => {
  const r = await cli(['--delay', '500', 'example.com', '--pretty'], { REALDATA_API_KEY: 'rd_test', REALDATA_BASE_URL: base });
  assert.strictEqual(r.code, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.strictEqual(j.technologies[0].name, 'Shopify');
});

test('cli without a key exits 1 with the packs link', async () => {
  const r = await cli(['example.com'], { REALDATA_API_KEY: '', REALDATA_BASE_URL: base });
  assert.strictEqual(r.code, 1);
  assert.match(r.stderr, /tech-stack-api/);
});

test('cli usage and --native', async () => {
  const env = { REALDATA_API_KEY: 'rd_test', REALDATA_BASE_URL: base };
  assert.strictEqual(JSON.parse((await cli(['usage'], env)).stdout).limit, 1000);
  assert.strictEqual(JSON.parse((await cli(['--native', 'www.example.com'], env)).stdout).domain, 'example.com');
});

test('wappalyzer-core style: setTechnologies, await analyze, resolve', async () => {
  const Core = require('../core');
  Core.setTechnologies({});
  Core.setCategories({});
  const detections = await Core.analyze(
    { url: 'https://shop.example.com', html: '<div>', headers: { server: ['nginx'] } },
    { apiKey: 'rd_test', baseUrl: base }
  );
  const results = Core.resolve(detections);
  assert.strictEqual(results.length, 1);
  const t = results[0];
  assert.strictEqual(t.name, 'Shopify');
  assert.strictEqual(t.version, '2.0');
  assert.strictEqual(t.lastUrl, 'https://shop.example.com');
  assert.deepStrictEqual(t.categories, [{ id: 6, slug: 'ecommerce', name: 'Ecommerce' }]);
  for (const k of ['description', 'icon', 'website', 'pricing', 'cpe', 'rootPath']) assert.ok(k in t);
  assert.strictEqual(hits[0].query.urls, 'https://shop.example.com');
});

test('wappalyzer-core style: configure() defaults, errors and a forgotten await', async () => {
  const Core = require('../core');
  Core.configure({ apiKey: 'rd_test', baseUrl: base });
  // wappalyzer-core passes a technologies array as the second argument: ignored, defaults used.
  assert.strictEqual(Core.resolve(await Core.analyze({ url: 'example.com' }, [])).length, 1);
  await assert.rejects(Core.analyze({ url: 'https://bad.example' }), (e) => e instanceof RealDataError && /Unreachable/.test(e.message));
  await assert.rejects(Core.analyze({ html: '<html>' }), (e) => e.code === 'bad_input');
  assert.throws(() => Core.resolve(Core.analyze({ url: 'example.com' }).catch(() => {})), /await/);
  Core.configure({});
});
