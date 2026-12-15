// Live check of `realdata-techstack mcp` against realdatahq.com. Needs REALDATA_API_KEY; uses 1 lookup.
// Prints no key and no dashboard link.
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

if (!process.env.REALDATA_API_KEY) {
  console.log('REALDATA_API_KEY not set, live MCP check skipped');
  process.exit(0);
}

const bin = fileURLToPath(new URL('../bin/realdata-techstack.js', import.meta.url));
const child = spawn(process.execPath, [bin, 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'] });
const waiting = new Map();
readline.createInterface({ input: child.stdout }).on('line', (line) => {
  const msg = JSON.parse(line);
  waiting.get(msg.id)?.(msg);
});
let id = 0;
const request = (method, params) =>
  new Promise((resolve, reject) => {
    id += 1;
    const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 60000);
    waiting.set(id, (m) => (clearTimeout(timer), resolve(m)));
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });

try {
  const init = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'live-check', version: '1' } });
  assert.strictEqual(init.result.protocolVersion, '2025-06-18');
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);

  // Names and input schemas (types, enums, limits, required) must match the hosted server's tools/list.
  // Descriptions may differ: here they name REALDATA_API_KEY where the hosted ones name the x-api-key header.
  const local = (await request('tools/list')).result.tools;
  const res = await fetch('https://realdatahq.com/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  const hosted = (await res.json()).result.tools;
  const shape = (v) =>
    Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'description').map(([k, x]) => [k, shape(x)])) : v;
  const byName = (list) => Object.fromEntries(list.map((t) => [t.name, shape(t.inputSchema)]));
  const localSchemas = byName(local);
  for (const [name, schema] of Object.entries(byName(hosted))) {
    if (!localSchemas[name]) continue; // a hosted tool not in this package (for example a paused product)
    assert.deepStrictEqual(localSchemas[name], schema, `inputSchema of ${name} differs from the hosted server`);
  }
  for (const name of Object.keys(localSchemas)) assert.ok(hosted.some((t) => t.name === name), `${name} is not on the hosted server`);

  const before = await request('tools/call', { name: 'key_balance', arguments: {} });
  assert.notStrictEqual(before.result.isError, true, before.result.content[0].text.slice(0, 40));
  const lookup = await request('tools/call', { name: 'tech_stack_lookup', arguments: { domain: 'stripe.com' } });
  assert.notStrictEqual(lookup.result.isError, true, lookup.result.content[0].text.slice(0, 200));
  assert.strictEqual(lookup.result.structuredContent.domain, 'stripe.com');
  const after = await request('tools/call', { name: 'key_balance', arguments: {} });
  const used = after.result.structuredContent.used - before.result.structuredContent.used;
  console.log(
    `live MCP OK: ${local.length} tools match the hosted schemas, stripe.com ${lookup.result.structuredContent.technologyCount} technologies, lookups used ${used}`
  );
} finally {
  child.stdin.end();
}
