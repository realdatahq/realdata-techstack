'use strict';

// The stdio MCP server, run as `realdata-techstack mcp` against a local mock of the Real Data API.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');
const readline = require('node:readline');
const { spawn } = require('node:child_process');

const BIN = path.join(__dirname, '..', 'bin', 'realdata-techstack.js');
const TOOL_NAMES = ['tech_stack_lookup', 'stack_changes', 'companies_using', 'key_balance', 'buy_lookups'];

let server;
let base;
let hits = [];
const children = [];

test.before(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const body = raw ? JSON.parse(raw) : null;
      hits.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), key: req.headers['x-api-key'], body });
      const send = (status, b) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(b));
      };
      const key = req.headers['x-api-key'];
      if (req.method === 'POST' && url.pathname === '/mcp') {
        const { name, arguments: args } = body.params;
        if (name === 'buy_lookups')
          return send(200, {
            jsonrpc: '2.0',
            id: body.id,
            result: {
              content: [{ type: 'text', text: `Checkout link: https://checkout.example/${args.pack}\nAdd the key to this MCP server as the x-api-key header.` }],
              structuredContent: { checkoutUrl: `https://checkout.example/${args.pack}`, addsToKey: !!key },
            },
          });
        if (key !== 'rd_test') return send(200, { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'invalid_api_key: bad key' }], isError: true } });
        if (name === 'companies_using')
          return send(200, { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: `2 sites using ${args.tech}` }], structuredContent: { returned: 2 } } });
        if (name === 'key_balance')
          return send(200, { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: '999 of 1,000 lookups left' }], structuredContent: { remaining: 999 } } });
        return send(200, { jsonrpc: '2.0', id: body.id, error: { code: -32602, message: 'Unknown tool' } });
      }
      if (key !== 'rd_test') return send(401, { error: { code: 'invalid_api_key', message: 'Unknown API key' } });
      if (url.pathname === '/api/v1/techstack') {
        if (url.searchParams.get('domain') === 'empty.example')
          return send(429, { error: { code: 'quota_exhausted', message: 'This key has no lookups left.' } });
        return send(200, { domain: url.searchParams.get('domain'), technologyCount: 1, technologies: [{ name: 'Shopify' }], usage: { remaining: 998 } });
      }
      if (url.pathname === '/api/v1/techstack/changes')
        return send(200, { count: 1, charged: 10, usage: { remaining: 988 }, rows: [{ domain: 'a.example', tech: url.searchParams.get('tech') }] });
      return send(404, { error: { code: 'not_found', message: 'not found' } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  for (const c of children) c.kill(); // a failed test can leave its server running
  server.close();
});
test.beforeEach(() => {
  hits = [];
});

// Starts `realdata-techstack mcp` and returns a small client over its stdio.
function startServer(env = {}) {
  const childEnv = { ...process.env, REALDATA_BASE_URL: base, ...env };
  for (const [k, v] of Object.entries(childEnv)) if (v === undefined) delete childEnv[k];
  const child = spawn(process.execPath, [BIN, 'mcp'], { env: childEnv, stdio: ['pipe', 'pipe', 'pipe'] });
  children.push(child);
  const lines = [];
  const waiters = [];
  let stderr = '';
  child.stderr.on('data', (c) => (stderr += c));
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    const msg = JSON.parse(line); // every stdout line must be JSON
    lines.push(msg);
    for (const w of waiters.splice(0)) w();
  });
  let id = 0;
  const waitFor = async (pred) => {
    for (;;) {
      const found = lines.find(pred);
      if (found) return found;
      await new Promise((r) => waiters.push(r));
    }
  };
  return {
    child,
    lines,
    stderr: () => stderr,
    send: (obj) => child.stdin.write(`${typeof obj === 'string' ? obj : JSON.stringify(obj)}\n`),
    async request(method, params) {
      id += 1;
      const myId = id;
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: myId, method, params })}\n`);
      return waitFor((m) => !Array.isArray(m) && m.id === myId);
    },
    waitFor,
    async close() {
      child.stdin.end();
      await new Promise((r) => child.on('close', r));
    },
  };
}

async function initialized(env) {
  const s = startServer(env);
  const init = await s.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  s.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return { s, init };
}

test('initialize handshake, ping and notifications', async () => {
  const { s, init } = await initialized({ REALDATA_API_KEY: 'rd_test' });
  assert.strictEqual(init.result.protocolVersion, '2025-06-18');
  assert.deepStrictEqual(init.result.capabilities, { tools: { listChanged: false } });
  assert.strictEqual(init.result.serverInfo.name, 'realdata-techstack');
  assert.strictEqual(init.result.serverInfo.version, require('../package.json').version);
  assert.match(init.result.instructions, /REALDATA_API_KEY/);
  const pong = await s.request('ping');
  assert.deepStrictEqual(pong.result, {});
  // The initialized notification got no answer: only the two responses are on stdout.
  assert.strictEqual(s.lines.length, 2);
  await s.close();
});

test('an unknown protocol version gets the newest supported one', async () => {
  const s = startServer({ REALDATA_API_KEY: 'rd_test' });
  const init = await s.request('initialize', { protocolVersion: '2099-01-01', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.strictEqual(init.result.protocolVersion, '2025-11-25');
  await s.close();
});

test('tools/list mirrors the hosted tools', async () => {
  const { s } = await initialized({ REALDATA_API_KEY: undefined });
  const r = await s.request('tools/list');
  assert.deepStrictEqual(r.result.tools.map((t) => t.name), TOOL_NAMES);
  for (const t of r.result.tools) {
    assert.strictEqual(t.inputSchema.type, 'object');
    assert.ok(t.description.length > 50);
    assert.ok(t.annotations);
    assert.doesNotMatch(JSON.stringify(t), /x-api-key/);
  }
  assert.deepStrictEqual(r.result.tools[0].inputSchema.required, ['domain']);
  assert.strictEqual(hits.length, 0, 'tools/list needs no network');
  await s.close();
});

test('tools/call tech_stack_lookup calls the REST API with the key', async () => {
  const { s } = await initialized({ REALDATA_API_KEY: 'rd_test' });
  const r = await s.request('tools/call', { name: 'tech_stack_lookup', arguments: { domain: 'https://www.Stripe.com/pricing' } });
  assert.strictEqual(r.result.isError, undefined);
  assert.strictEqual(r.result.structuredContent.domain, 'stripe.com');
  assert.strictEqual(JSON.parse(r.result.content[0].text).technologies[0].name, 'Shopify');
  assert.deepStrictEqual(hits.map((h) => [h.method, h.path, h.query.domain, h.key]), [['GET', '/api/v1/techstack', 'stripe.com', 'rd_test']]);
  await s.close();
});

test('tools/call stack_changes passes the filters and summarises', async () => {
  const { s } = await initialized({ REALDATA_API_KEY: 'rd_test' });
  const r = await s.request('tools/call', { name: 'stack_changes', arguments: { tech: 'Intercom', change: 'removed', limit: 5 } });
  assert.match(r.result.content[0].text, /^1 row, 10 lookups used, 988 left\./);
  assert.deepStrictEqual(hits[0].query, { tech: 'Intercom', change: 'removed', limit: '5' });
  await s.close();
});

test('companies_using and key_balance are forwarded to the hosted MCP endpoint', async () => {
  const { s } = await initialized({ REALDATA_API_KEY: 'rd_test' });
  const a = await s.request('tools/call', { name: 'companies_using', arguments: { tech: 'HubSpot', limit: 2 } });
  assert.strictEqual(a.result.content[0].text, '2 sites using HubSpot');
  const b = await s.request('tools/call', { name: 'key_balance', arguments: {} });
  assert.strictEqual(b.result.structuredContent.remaining, 999);
  assert.deepStrictEqual(hits.map((h) => [h.method, h.path, h.key, h.body.method, h.body.params.name]), [
    ['POST', '/mcp', 'rd_test', 'tools/call', 'companies_using'],
    ['POST', '/mcp', 'rd_test', 'tools/call', 'key_balance'],
  ]);
  await s.close();
});

test('without a key: lookups point to buy_lookups and the packs page, buy_lookups works', async () => {
  const { s } = await initialized({ REALDATA_API_KEY: undefined });
  for (const [name, args] of [['tech_stack_lookup', { domain: 'stripe.com' }], ['stack_changes', { tech: 'Intercom' }], ['companies_using', { tech: 'HubSpot' }], ['key_balance', {}]]) {
    const r = await s.request('tools/call', { name, arguments: args });
    assert.strictEqual(r.result.isError, true, name);
    assert.match(r.result.content[0].text, /^missing_api_key: .*REALDATA_API_KEY.*buy_lookups.*tech-stack-api\?source=npm#packs/, name);
  }
  assert.strictEqual(hits.length, 0, 'no request without a key');
  const buy = await s.request('tools/call', { name: 'buy_lookups', arguments: { pack: '1k' } });
  assert.strictEqual(buy.result.structuredContent.checkoutUrl, 'https://checkout.example/1k');
  assert.match(buy.result.content[0].text, /as REALDATA_API_KEY in its env/);
  assert.strictEqual(hits[0].key, undefined);
  await s.close();
});

test('API errors become tool errors; quota errors name buy_lookups', async () => {
  const { s } = await initialized({ REALDATA_API_KEY: 'rd_test' });
  const r = await s.request('tools/call', { name: 'tech_stack_lookup', arguments: { domain: 'empty.example' } });
  assert.strictEqual(r.result.isError, true);
  assert.match(r.result.content[0].text, /^quota_exhausted: This key has no lookups left\. .*buy_lookups/);
  assert.strictEqual(hits.length, 1, 'quota_exhausted is not retried');
  await s.close();
  const bad = await initialized({ REALDATA_API_KEY: 'rd_wrong' });
  const r2 = await bad.s.request('tools/call', { name: 'tech_stack_lookup', arguments: { domain: 'stripe.com' } });
  assert.match(r2.result.content[0].text, /^invalid_api_key: Unknown API key/);
  await bad.s.close();
});

test('bad arguments, unknown tools, unknown methods, parse errors and batches', async () => {
  const { s } = await initialized({ REALDATA_API_KEY: 'rd_test' });
  const missing = await s.request('tools/call', { name: 'tech_stack_lookup', arguments: {} });
  assert.match(missing.result.content[0].text, /^invalid_arguments: domain is required/);
  const range = await s.request('tools/call', { name: 'stack_changes', arguments: { tech: 'x', limit: 500 } });
  assert.match(range.result.content[0].text, /limit must be at most 100/);
  const extra = await s.request('tools/call', { name: 'buy_lookups', arguments: { pack: '2k' } });
  assert.match(extra.result.content[0].text, /pack must be one of 1k, 10k, 50k/);
  const unknown = await s.request('tools/call', { name: 'nope', arguments: {} });
  assert.strictEqual(unknown.error.code, -32602);
  const method = await s.request('resources/read', {});
  assert.strictEqual(method.error.code, -32601);
  assert.strictEqual(hits.length, 0);

  s.send('{not json');
  const parse = await s.waitFor((m) => !Array.isArray(m) && m.error && m.error.code === -32700);
  assert.strictEqual(parse.id, null);
  s.send([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 'b', method: 'tools/list' }]);
  const batch = await s.waitFor((m) => Array.isArray(m));
  assert.deepStrictEqual(batch.map((m) => m.id), ['a', 'b']);
  await s.close();
});

test('logs go to stderr and stdout stays protocol only', async () => {
  const { s } = await initialized({ REALDATA_API_KEY: undefined });
  await s.request('ping');
  await s.close();
  assert.match(s.stderr(), /REALDATA_API_KEY is not set/);
  assert.ok(s.lines.every((m) => m.jsonrpc === '2.0'));
});
