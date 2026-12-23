# realdata-techstack

[![realdatahq/realdata-techstack MCP server](https://glama.ai/mcp/servers/realdatahq/realdata-techstack/badges/score.svg?v=20261215)](https://glama.ai/mcp/servers/realdatahq/realdata-techstack)

Find what any website is built with, from Node, the command line or an AI agent. Pay as you go: 1,000 lookups for $3, 10,000 for $15 or 50,000 for $60, one payment, no subscription. Get a key at https://realdatahq.com/tech-stack-api?source=npm#packs ; it shows right after payment.

```js
// npm install realdata-techstack
const { Client } = require('realdata-techstack');

const stack = await new Client({ apiKey: process.env.REALDATA_API_KEY }).lookup('linear.app');
console.log(stack.technologies.map((t) => `${t.category}: ${t.name}`));
```

The answer, cut to 2 of 13 technologies (linear.app, 23 December 2026):

```json
{
  "domain": "linear.app",
  "technologyCount": 13,
  "technologies": [
    { "name": "Next.js", "category": "JavaScript framework", "confidence": "medium", "evidence": ["page code"] },
    { "name": "Cloudflare", "category": "CDN", "confidence": "high", "evidence": ["header server", "header cf-ray"] }
  ],
  "email": { "provider": "Google Workspace", "spf": { "present": true }, "dmarc": { "policy": "reject" } }
}
```

## Replaces wappalyzer, simple-wappalyzer, wappalyzer-core and builtwith

Drop in replacement for the deprecated `wappalyzer` npm package. The same calls also cover `simple-wappalyzer` and `wappalyzer-core` code, and `builtwith` style lookups: find what any website is built with, from Node, the command line or a local MCP server for AI agents. CMS, ecommerce platform, frameworks, analytics, payments, CRM, chat, CDN and hosting, each with categories and confidence.

| You use | Change |
| --- | --- |
| `wappalyzer` (deprecated August 2023, last release ships no code) | `require('realdata-techstack')`, same `new Wappalyzer()`, `init()`, `open(url)`, `site.analyze()`, `destroy()` |
| `simple-wappalyzer` | `const { analyze } = require('realdata-techstack')`, same `analyze({ url })` |
| `wappalyzer-core` (deprecated) | `require('realdata-techstack/core')`, same `analyze()` and `resolve()`, add `await` |
| `builtwith` or `builtwith-api` | `new Client().lookup(domain)`, or the BuiltWith compatible HTTP endpoints |

For the Wappalyzer style calls the result shape stays the same, so most projects switch by changing one `require` line. Detection runs on the Real Data Tech Stack API, so there is no headless browser to install and no technology rules to keep up to date.

**A paid Real Data API key is needed for every lookup.** Keys come with a [lookup pack](https://realdatahq.com/tech-stack-api?source=npm#packs).

This package is made by Real Data. It is not affiliated with or endorsed by Wappalyzer or BuiltWith; those names are used only to say what it replaces.

## Install

```sh
npm install realdata-techstack
export REALDATA_API_KEY=rd_your_key
```

Node 18 or later. No dependencies.

## Switch from the wappalyzer package

```js
// before: const Wappalyzer = require('wappalyzer');
const Wappalyzer = require('realdata-techstack');

const wappalyzer = new Wappalyzer(); // reads REALDATA_API_KEY, or pass { apiKey }

await wappalyzer.init();
const site = await wappalyzer.open('https://www.shopify.com');
const results = await site.analyze();
console.log(results.technologies.map((t) => `${t.name} (${t.categories.map((c) => c.name).join(', ')})`));
await wappalyzer.destroy();
```

`results` looks like this:

```json
{
  "urls": { "https://www.shopify.com": { "status": 200 } },
  "technologies": [
    {
      "slug": "cloudflare",
      "name": "Cloudflare",
      "description": null,
      "confidence": 100,
      "version": null,
      "icon": null,
      "website": null,
      "cpe": null,
      "categories": [{ "id": 31, "slug": "cdn", "name": "CDN" }]
    }
  ]
}
```

Category ids and names follow Wappalyzer's public list. Browser options from the old package (`browser`, `maxDepth`, `delay` and so on) are accepted and ignored. `description`, `icon`, `website` and `cpe` are always `null`.

## Switch from `simple-wappalyzer`

```js
const { analyze } = require('realdata-techstack');

const technologies = await analyze({ url: 'https://wordpress.org' });
```

`html`, `headers` and `statusCode` are accepted and ignored: the lookup is done by URL.

## Switch from `wappalyzer-core`

```js
// before: const Wappalyzer = require('wappalyzer-core');
const Wappalyzer = require('realdata-techstack/core');

Wappalyzer.setTechnologies(technologies); // optional, ignored
Wappalyzer.setCategories(categories); // optional, ignored

const detections = await Wappalyzer.analyze({ url: 'https://example.github.io/', html, headers });
const results = Wappalyzer.resolve(detections);
// [{ name, slug, categories: [{ id, slug, name }], confidence, version, icon, website, pricing, cpe, rootPath, lastUrl }]
```

`analyze()` returns a Promise here, so add `await` (code that already used `.then()` works unchanged). The lookup is done by `url`; `html`, `headers`, `scriptSrc`, `cookies`, `meta` and the technologies argument are accepted and ignored, so you no longer download `technologies/*.json`. Set the key with `REALDATA_API_KEY`, `Wappalyzer.configure({ apiKey })` or `analyze(items, { apiKey })`.

## Switch from `builtwith` or `builtwith-api`

```js
const { Client } = require('realdata-techstack');

const stack = await new Client().lookup('stripe.com'); // 1 lookup, no BuiltWith key
```

Code that calls the BuiltWith HTTP API directly can point at Real Data's BuiltWith compatible endpoints instead: https://realdatahq.com/migrate/builtwith-api?source=npm

## Real Data's own answer

`lookup()` returns more than the Wappalyzer shape: evidence for each technology, first and last seen dates (including months seen in HTTP Archive's monthly crawl), the email provider, SPF, DMARC and SaaS accounts verified in DNS.

```js
const { Client } = require('realdata-techstack');

const client = new Client();
const stack = await client.lookup('stripe.com');
const usage = await client.usage(); // { used, limit, remaining }, uses no lookups
```

Also on the client: `wappalyzerLookup(urls)` for many URLs at once (10 per request) and `changes({ tech, change, since })` for domains that added or removed a technology.

## Command line

```sh
npx realdata-techstack shopify.com --pretty
npx realdata-techstack shopify.com wordpress.org
npx realdata-techstack stripe.com --native
npx realdata-techstack usage
```

The default output has the same shape as the old `wappalyzer` command. `--native` prints Real Data's own answer.

## Use as an MCP server

`realdata-techstack mcp` runs a local [Model Context Protocol](https://modelcontextprotocol.io) server over stdio, so Claude, Cursor and other MCP clients can look up tech stacks for you. It reads your key from `REALDATA_API_KEY` and has the same tools as Real Data's hosted MCP server:

| Tool | What it does | Lookups used |
| --- | --- | --- |
| `tech_stack_lookup` | Technologies on one domain with evidence, first and last seen dates, monthly HTTP Archive history, SaaS accounts from DNS, email provider, SPF and DMARC | 1 |
| `stack_changes` | Domains that removed or added a technology (for example Intercom), or every change on one domain | 10 per returned row, none for an empty answer |
| `companies_using` | Domains that use a technology, with rank, detection, dates and a country guess | 1 per row, at most 1,000 per list |
| `key_balance` | Lookups used and left, plus the key's private dashboard link | none |
| `buy_lookups` | A Stripe Checkout link for a lookup pack, for a person to pay | none, works without a key |

Without a key, the lookup tools answer with an error that tells the agent to call `buy_lookups` (or buy at https://realdatahq.com/tech-stack-api?source=npm#packs). After payment the page shows the key; put it in the `env` block below and restart the client.

### Claude Desktop

Add this to `claude_desktop_config.json` (Settings, Developer, Edit Config):

```json
{
  "mcpServers": {
    "realdata-techstack": {
      "command": "npx",
      "args": ["-y", "realdata-techstack", "mcp"],
      "env": { "REALDATA_API_KEY": "rd_your_key" }
    }
  }
}
```

### Claude Code

```sh
claude mcp add realdata-techstack --env REALDATA_API_KEY=rd_your_key -- npx -y realdata-techstack mcp
```

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "realdata-techstack": {
      "command": "npx",
      "args": ["-y", "realdata-techstack", "mcp"],
      "env": { "REALDATA_API_KEY": "rd_your_key" }
    }
  }
}
```

On Windows, if the client cannot start `npx`, use `"command": "cmd"` with `"args": ["/c", "npx", "-y", "realdata-techstack", "mcp"]`.

The server has no dependencies and needs Node 18 or later. It speaks MCP protocol versions 2024-11-05 to 2025-11-25. It writes logs to stderr only. `tech_stack_lookup` and `stack_changes` call the REST API; `companies_using`, `key_balance` and `buy_lookups` are passed to `https://realdatahq.com/mcp`, because their answers (list rows, dashboard link, checkout link) are only served there.

Prefer no local process? Point your client at the hosted server `https://realdatahq.com/mcp` with the key in the `x-api-key` header.

### Try it on Glama

The MCP server is listed on Glama: https://glama.ai/mcp/servers/realdatahq/realdata-techstack . There you can:

* browse the server's tools and check its quality score
* test the server online with the [MCP Inspector](https://glama.ai/mcp/inspector) before you install anything (`buy_lookups` works without a key; the lookup tools need your `REALDATA_API_KEY`)

## Costs and limits

* 1 lookup per URL with `analyze()`, `site.analyze()`, `lookup()` and the command line.
* `usage()` uses no lookups.
* MCP tools use the lookups shown in the table above.
* `changes()` uses 10 lookups per returned row; an answer with no rows uses none.
* One request at a time per key. This package queues calls on a client and retries `429` and server errors.

Errors are thrown as `RealDataError` with `status` and `code`. A missing key fails before any request is sent.

## Also available

* Hosted MCP server for AI agents: `https://realdatahq.com/mcp`, listed in the official MCP Registry as `com.realdatahq/tech-stack`
* BuiltWith and Wappalyzer compatible HTTP endpoints, an OpenAPI file and bulk jobs: https://realdatahq.com/docs/tech-stack-api?source=npm
* n8n node `n8n-nodes-realdata` and Activepieces piece `activepieces-piece-realdata`

## License

MIT
