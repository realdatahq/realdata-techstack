'use strict';

// Local MCP server over stdio for the Real Data Tech Stack API: `realdata-techstack mcp`.
// Zero dependencies. Messages are JSON-RPC 2.0, one per line on stdin and stdout (MCP stdio transport).
// Logs go to stderr only, because stdout carries the protocol.
//
// The tools mirror Real Data's hosted MCP server at https://realdatahq.com/mcp (names, schemas, descriptions).
//   tech_stack_lookup  GET /api/v1/techstack           (REST)
//   stack_changes      GET /api/v1/techstack/changes   (REST)
//   companies_using, key_balance, buy_lookups: these have no REST endpoint (the list rows, the private
//   dashboard link and the checkout link exist only behind the hosted MCP endpoint), so their calls are
//   forwarded to POST /mcp tools/call with the same key.

const readline = require('readline');
const { Client, RealDataError, VERSION, PACKS_URL } = require('./index.js');

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'realdata-techstack', title: 'Real Data Tech Stack', version: VERSION };
const HOSTED_PROTOCOL = '2025-06-18';

const INSTRUCTIONS = "Use tech_stack_lookup to see what a website is built with: technologies with categories, evidence and first and last seen dates, SaaS accounts from DNS, email provider, SPF and DMARC. For about 445,000 domains it also gives monthly technology history since January 2019 from HTTP Archive (each technology's archive dates, and history.archive with the crawl range and the technologies the site dropped); credit HTTP Archive when you show those dates. This server reads the Real Data API key from its REALDATA_API_KEY environment variable. Keys come with a lookup pack, 10,000 lookups for $15, 50,000 for $60, or 1,000 for $3 to try (https://realdatahq.com/tech-stack-api#packs). No key, or no lookups left: call buy_lookups and show the checkout link to your user; after payment their page shows the key. key_balance shows what is left and the key's private dashboard link. stack_changes finds domains that removed or added a technology (for example tech Intercom, change removed), from HTTP Archive's monthly crawl (month precision, the last 24 months; credit HTTP Archive when you show those rows) merged with our own dated checks (day precision), each row with its source; it costs 10 lookups per returned row and nothing when no row comes back. companies_using lists the domains that use a technology (for example HubSpot) from our crawl of 133,006 domains, with rank, detection, dates, related technologies, a country guess and a public role email; 1 lookup per row, at most 1,000 per list.";

const TOOLS = [
  {
    "name": "tech_stack_lookup",
    "title": "Tech stack lookup",
    "description": "Detect the technologies a website uses (CMS, ecommerce platform, frameworks, analytics, advertising, payments, CRM, chat, CDN, hosting), each with the evidence found and the first and last date we saw it, plus the first and last month HTTP Archive saw it (monthly history since January 2019 for about 445,000 domains, in archive; history.archive.dropped lists technologies the site used before and not now), SaaS accounts verified in DNS TXT (Stripe, OpenAI, Slack and more), its email provider, MX hosts, SPF and DMARC records. Pass one domain such as stripe.com. Each call uses one lookup from your Real Data key; results are cached for 7 days. Needs a key from a paid lookup pack: if there is none, or it has no lookups left, call buy_lookups.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "domain": {
          "type": "string",
          "description": "A public domain or URL, for example stripe.com or https://www.shopify.com"
        }
      },
      "required": [
        "domain"
      ],
      "additionalProperties": false
    },
    "annotations": {
      "title": "Tech stack lookup",
      "readOnlyHint": true,
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": true
    }
  },
  {
    "name": "stack_changes",
    "title": "Stack changes",
    "description": "Find companies that just dropped or added a technology: pass tech (for example \"Intercom\") and change \"removed\" or \"added\", or pass domain to see every change on one site. Each row has the domain, the change date or month, the last check before it, how many checks confirm it (by default only changes seen on 2 or more checks or monthly crawls in a row; confidence \"any\" adds changes only the latest check shows) and the evidence. Checks that flip back and forth are left out. Rows come from two sources: source archive, HTTP Archive's monthly crawl of about 445,000 of our domains (changedMonth, firstSeen and lastSeen are months; added means an earlier crawl lacked the tool and the latest has it, removed means it was missing on at least the last 2 crawls; credit HTTP Archive when you show them), and source recheck, our own dated checks (paid lookups, watch lists and a weekly recheck of the domains on our Companies using lists) with day precision. Where both have a domain, our own checks win. Rows also carry rank and, when one appeared, the replacement tool in the same category. Every answer carries coverage for both sources. https://realdatahq.com/api/v1/techstack/coverage shows the same numbers without a key. Costs 10 lookups per returned row (per domain with changes in domain mode); an empty answer costs nothing. Needs a Real Data key; without one, call buy_lookups.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "tech": {
          "type": "string",
          "description": "Technology or SaaS account name as the lookup returns it, for example Intercom, HubSpot, Shopify, Klaviyo"
        },
        "domain": {
          "type": "string",
          "description": "Instead of tech: one domain, to list every change on it"
        },
        "change": {
          "type": "string",
          "enum": [
            "removed",
            "added"
          ],
          "description": "removed (default) or added"
        },
        "since": {
          "type": "string",
          "description": "Start date, YYYY-MM-DD. Default 30 days ago"
        },
        "until": {
          "type": "string",
          "description": "End date, YYYY-MM-DD. Default today"
        },
        "confidence": {
          "type": "string",
          "enum": [
            "confirmed",
            "any"
          ],
          "description": "confirmed (default): only changes seen on 2 or more checks in a row. any: also changes only the latest check shows, which can be noise"
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100,
          "description": "Rows at most, 1 to 100. Each row costs 10 lookups"
        },
        "offset": {
          "type": "integer",
          "minimum": 0,
          "description": "Skip this many rows (paging)"
        }
      },
      "additionalProperties": false
    },
    "annotations": {
      "title": "Stack changes",
      "readOnlyHint": true,
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": true
    }
  },
  {
    "name": "companies_using",
    "title": "Companies using a technology",
    "description": "List the domains that use a technology (for example \"HubSpot\", \"Shopify\", \"Klaviyo\"), from our crawl of 133,006 domains from the Majestic Million. Each row: domain, Majestic rank, how we detected it (home page, SPF, MX, name servers or TXT verification), first and last seen, category, related technologies on the same site, a country guess and a public role email (such as info@) when the site lists one. Best ranked first. Costs 1 lookup per returned row, never more than 1,000 lookups for one list on one key, and nothing more once the key has had the full list. The same lists sell as CSV on realdatahq.com/companies-using. Needs a Real Data key; without one, call buy_lookups.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "tech": {
          "type": "string",
          "description": "Technology name or slug as on realdatahq.com/companies-using, for example HubSpot, google-tag-manager, Shopify"
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 5000,
          "description": "Rows at most, best ranked first, 1 to 5000. Default 100. Each row costs 1 lookup"
        }
      },
      "required": [
        "tech"
      ],
      "additionalProperties": false
    },
    "annotations": {
      "title": "Companies using a technology",
      "readOnlyHint": true,
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false
    }
  },
  {
    "name": "key_balance",
    "title": "Key balance",
    "description": "Lookups used and left on a Real Data key, plus the link to its private dashboard (lookups per day, recent domains, top up, replace key). Never uses a lookup. Needs the key: this server's REALDATA_API_KEY or the key argument.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "key": {
          "type": "string",
          "description": "Optional. An rd_ key. Defaults to this server's REALDATA_API_KEY."
        }
      },
      "additionalProperties": false
    },
    "annotations": {
      "title": "Key balance",
      "readOnlyHint": true,
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": false
    }
  },
  {
    "name": "buy_lookups",
    "title": "Buy lookups",
    "description": "Get a Stripe Checkout link for a Tech Stack API lookup pack: \"10k\" is 10,000 lookups for $15, \"50k\" is 50,000 for $60, \"1k\" is 1,000 for $3 (dearer per lookup, best for trying), one payment. Works without a key. Show the link to your user: a person pays, you never do. Without a key, the page after payment shows a new key once plus its private dashboard link. With a key (the key argument or this server's REALDATA_API_KEY), the lookups land on that key. Limited to 5 links a day per network and per key.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "pack": {
          "type": "string",
          "enum": [
            "1k",
            "10k",
            "50k"
          ],
          "description": "\"10k\" (10,000 lookups, $15), \"50k\" (50,000 lookups, $60) or \"1k\" (1,000 lookups, $3, best for trying)"
        },
        "email": {
          "type": "string",
          "description": "Optional. Email for the Stripe receipt."
        },
        "key": {
          "type": "string",
          "description": "Optional. An existing rd_ key to add the lookups to. Defaults to this server's REALDATA_API_KEY."
        }
      },
      "required": [
        "pack"
      ],
      "additionalProperties": false
    },
    "annotations": {
      "title": "Buy lookups",
      "readOnlyHint": false,
      "destructiveHint": false,
      "idempotentHint": false,
      "openWorldHint": true
    }
  }
];

const BUY_LINE = `Call the buy_lookups tool with pack "10k" ($15), "50k" ($60) or "1k" ($3, 1,000 lookups to try) to get a checkout link for your user, or buy at ${PACKS_URL}`;
const MISSING_KEY_TEXT =
  `missing_api_key: No Real Data API key. Set REALDATA_API_KEY in the env of this MCP server (the "env" block of your MCP client config) and restart it. ` +
  `Keys come with a lookup pack. ${BUY_LINE}. After payment the page shows the key.`;

const toolError = (text) => ({ content: [{ type: 'text', text }], isError: true });
const okTool = (text, structuredContent) => ({ content: [{ type: 'text', text }], structuredContent });
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en') : String(n));

function errorResult(e) {
  if (!(e instanceof RealDataError)) throw e;
  if (e.code === 'missing_api_key') return toolError(MISSING_KEY_TEXT);
  const code = e.code || (e.status ? `http_${e.status}` : 'request_failed');
  const tail = e.code === 'quota_exhausted' ? ` ${BUY_LINE.replace('to get', 'and this key to get')}.` : '';
  return toolError(`${code}: ${e.message}${tail}`);
}

// The hosted server talks about its x-api-key header; here the key lives in REALDATA_API_KEY.
function adaptText(text) {
  return String(text)
    .replace(/this server's x-api-key header/g, "this server's REALDATA_API_KEY")
    .replace(/(?:to )?this MCP server as the x-api-key header/g, 'to this MCP server as REALDATA_API_KEY in its env')
    .replace(/in the x-api-key header/g, 'in REALDATA_API_KEY');
}

/** Check arguments against the tool's inputSchema (the subset these schemas use). Returns an error text or null. */
function checkArgs(tool, args) {
  const s = tool.inputSchema;
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return 'arguments must be an object';
  for (const k of s.required || []) if (args[k] === undefined || args[k] === null || args[k] === '') return `${k} is required`;
  for (const [k, v] of Object.entries(args)) {
    const p = s.properties[k];
    if (!p) {
      if (s.additionalProperties === false) return `unknown argument ${k}`;
      continue;
    }
    if (v === undefined || v === null) continue;
    if (p.type === 'string' && typeof v !== 'string') return `${k} must be a string`;
    if (p.type === 'integer') {
      if (!Number.isInteger(v)) return `${k} must be an integer`;
      if (p.minimum !== undefined && v < p.minimum) return `${k} must be at least ${p.minimum}`;
      if (p.maximum !== undefined && v > p.maximum) return `${k} must be at most ${p.maximum}`;
    }
    if (p.enum && !p.enum.includes(v)) return `${k} must be one of ${p.enum.join(', ')}`;
  }
  return null;
}

function createServer(options = {}) {
  const client = options.client || new Client(options);
  const log = options.log || (() => {});
  const cancelled = new Set();
  let rpcId = 0;

  async function forward(name, args, { needsKey }) {
    if (needsKey && !client.apiKey && !(typeof args.key === 'string' && args.key.trim())) return toolError(MISSING_KEY_TEXT);
    rpcId += 1;
    let reply;
    try {
      reply = await client.post(
        '/mcp',
        { jsonrpc: '2.0', id: rpcId, method: 'tools/call', params: { name, arguments: args } },
        { accept: 'application/json, text/event-stream', 'mcp-protocol-version': HOSTED_PROTOCOL }
      );
    } catch (e) {
      return errorResult(e);
    }
    if (!reply || typeof reply !== 'object') return toolError('bad_reply: Real Data answered with something that is not JSON RPC. Try again in a minute.');
    if (reply.error) return toolError(`${reply.error.code}: ${adaptText(reply.error.message)}`);
    const r = reply.result || {};
    const content = (r.content || []).map((c) => (c && c.type === 'text' ? { ...c, text: adaptText(c.text) } : c));
    const out = { content };
    if (r.structuredContent !== undefined) out.structuredContent = r.structuredContent;
    if (r.isError) out.isError = true;
    return out;
  }

  const handlers = {
    async tech_stack_lookup(a) {
      try {
        const out = await client.lookup(a.domain);
        return okTool(JSON.stringify(out, null, 2), out);
      } catch (e) {
        if (e instanceof RealDataError && e.code === 'bad_input') return toolError(`invalid_domain: ${e.message}. Pass a domain, for example stripe.com.`);
        return errorResult(e);
      }
    },
    async stack_changes(a) {
      try {
        const out = await client.changes(a);
        const head = out.count
          ? `${out.count} row${out.count === 1 ? '' : 's'}, ${out.charged} lookups used, ${fmt(out.usage && out.usage.remaining)} left.`
          : `No changes found in our history for this query. Nothing was charged. We have checked ${
              out.coverage && out.coverage.domains ? fmt(out.coverage.domains) : 'some'
            } domains so far.`;
        return okTool(`${head}\n${JSON.stringify(out, null, 2)}`, out);
      } catch (e) {
        return errorResult(e);
      }
    },
    companies_using: (a) => forward('companies_using', a, { needsKey: true }),
    key_balance: (a) => forward('key_balance', a, { needsKey: true }),
    buy_lookups: (a) => forward('buy_lookups', a, { needsKey: false }),
  };

  async function callTool(params) {
    const name = params && params.name;
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) return { error: { code: -32602, message: `Unknown tool: ${name}` } };
    const args = params.arguments === undefined ? {} : params.arguments;
    const bad = checkArgs(tool, args);
    if (bad) return { result: toolError(`invalid_arguments: ${bad}.`) };
    try {
      return { result: await handlers[name](args) };
    } catch (e) {
      log(`tool ${name} failed: ${(e && e.stack) || e}`);
      return { result: toolError('internal_error: Something went wrong in the local MCP server. Try again in a minute.') };
    }
  }

  /** Handle one parsed JSON-RPC message. Resolves to the response object, or null for notifications. */
  async function handle(msg) {
    const isObj = msg && typeof msg === 'object' && !Array.isArray(msg);
    const hasId = isObj && 'id' in msg && msg.id !== null && (typeof msg.id === 'string' || typeof msg.id === 'number');
    if (!isObj || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      // A response from the client (we never send requests) or garbage.
      if (isObj && msg.jsonrpc === '2.0' && !('method' in msg) && ('result' in msg || 'error' in msg)) return null;
      return { jsonrpc: '2.0', id: hasId ? msg.id : null, error: { code: -32600, message: 'Invalid Request' } };
    }
    const p = msg.params || {};
    if (!hasId) {
      // Notifications: notifications/initialized, notifications/cancelled and others need no answer.
      if (msg.method === 'notifications/cancelled' && p.requestId !== undefined) cancelled.add(p.requestId);
      return null;
    }
    const ok = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    const fail = (code, message) => ({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
    switch (msg.method) {
      case 'initialize': {
        if (typeof p.protocolVersion !== 'string') return fail(-32602, 'params.protocolVersion is required');
        const version = PROTOCOL_VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : PROTOCOL_VERSIONS[0];
        return ok({ protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
      }
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools: TOOLS });
      case 'tools/call': {
        const r = await callTool(p);
        return r.error ? fail(r.error.code, r.error.message) : ok(r.result);
      }
      default:
        return fail(-32601, `Method not found: ${msg.method}`);
    }
  }

  return { handle, cancelled, tools: TOOLS, client };
}

/** Run the server on stdin and stdout until stdin closes. */
function runStdio(options = {}) {
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  const log = options.log || ((m) => process.stderr.write(`realdata-techstack mcp: ${m}\n`));
  const server = createServer({ ...options, log });
  const write = (obj) => output.write(`${JSON.stringify(obj)}\n`);
  const pending = new Set();

  if (!server.client.apiKey) log(`REALDATA_API_KEY is not set: tools/list works, lookups will ask for a key (${PACKS_URL})`);
  log(`ready (${VERSION}, stdio)`);

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch (e) {
      write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const batch = Array.isArray(msg);
    const items = batch ? msg : [msg];
    if (batch && !items.length) {
      write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
      return;
    }
    const job = Promise.all(items.map((m) => server.handle(m).catch((e) => {
      log(`request failed: ${(e && e.stack) || e}`);
      return m && m.id !== undefined ? { jsonrpc: '2.0', id: m.id, error: { code: -32603, message: 'Internal error' } } : null;
    }))).then((outs) => {
      const live = outs.filter((o) => o && !(o.id !== null && server.cancelled.delete(o.id)));
      if (!live.length) return;
      write(batch ? live : live[0]);
    });
    pending.add(job);
    job.finally(() => pending.delete(job));
  });
  return new Promise((resolve) => {
    rl.on('close', async () => {
      await Promise.all([...pending]);
      resolve();
    });
  });
}

module.exports = { createServer, runStdio, TOOLS, PROTOCOL_VERSIONS, MISSING_KEY_TEXT };
