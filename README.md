# realdata-techstack

Find what any website is built with, from Node or the command line: CMS, ecommerce platform, frameworks, analytics, payments, CRM, chat, CDN and hosting, each with categories and confidence.

The `wappalyzer` npm package was deprecated in August 2023 and its last release ships no code. `realdata-techstack` keeps the same calls working (`new Wappalyzer()`, `init()`, `open(url)`, `site.analyze()`, `destroy()`) and gives the same result shape, so most projects switch by changing one `require` line. Detection runs on the Real Data Tech Stack API, so there is no headless browser to install.

**A paid Real Data API key is needed for every lookup.** There is no trial key. Keys come with a lookup pack: 1,000 lookups for $3, 10,000 for $15 or 50,000 for $60, paid once, no subscription. Buy one at https://realdatahq.com/tech-stack-api?source=npm#packs ; the key shows right after payment.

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

## Costs and limits

* 1 lookup per URL with `analyze()`, `site.analyze()`, `lookup()` and the command line.
* `usage()` uses no lookups.
* `changes()` uses 10 lookups per returned row; an answer with no rows uses none.
* One request at a time per key. This package queues calls on a client and retries `429` and server errors.

Errors are thrown as `RealDataError` with `status` and `code`. A missing key fails before any request is sent.

## Also available

* MCP server for AI agents: `https://realdatahq.com/mcp`, listed in the official MCP Registry as `com.realdatahq/tech-stack`
* BuiltWith and Wappalyzer compatible HTTP endpoints, an OpenAPI file and bulk jobs: https://realdatahq.com/docs/tech-stack-api?source=npm
* n8n node `n8n-nodes-realdata` and Activepieces piece `activepieces-piece-realdata`

## License

MIT
