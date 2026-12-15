#!/usr/bin/env node
'use strict';

const { Client, Wappalyzer, PACKS_URL, RealDataError } = require('..');
const VERSION = require('../package.json').version;

const HELP = `realdata-techstack ${VERSION}

Usage:
  realdata-techstack <url or domain> [more urls] [options]
  realdata-techstack usage
  realdata-techstack mcp

Prints what each site is built with as JSON. Default output has the same
shape as the old wappalyzer CLI: { urls, technologies }.

\`realdata-techstack mcp\` runs a local MCP server on stdio with the tools
tech_stack_lookup, stack_changes, companies_using, key_balance and
buy_lookups. Add it to an MCP client as: npx -y realdata-techstack mcp
with REALDATA_API_KEY in its env.

Options:
  --native     Print Real Data's own answer (evidence, first and last seen
               dates, email provider, SPF, DMARC, SaaS accounts)
  --pretty     Indent the JSON
  --key KEY    API key (better: set REALDATA_API_KEY)
  -h, --help   Show this help
  -v, --version

Every lookup needs a paid Real Data API key: ${PACKS_URL}
`;

async function main(argv) {
  const args = [];
  const opts = { native: false, pretty: false, key: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '-h' || a === '--help') return process.stdout.write(HELP);
    if (a === '-v' || a === '--version') return process.stdout.write(`${VERSION}\n`);
    if (a === '--native') opts.native = true;
    else if (a === '--pretty' || a === '-P') opts.pretty = true;
    else if (a === '--key') opts.key = argv[++i] || '';
    else if (a.startsWith('--key=')) opts.key = a.slice(6);
    else if (a.startsWith('-')) {
      // Old wappalyzer CLI flags (browser, depth, delay and so on) do not apply here.
      if (!a.includes('=') && argv[i + 1] && !argv[i + 1].startsWith('-') && !/[./]/.test(argv[i + 1])) i += 1;
    } else args.push(a);
  }
  if (!args.length) {
    process.stdout.write(HELP);
    process.exitCode = 1;
    return;
  }
  if (args[0] === 'mcp') {
    if (args.length > 1) throw new RealDataError(`mcp takes no more arguments, got: ${args.slice(1).join(' ')}`);
    return require('../mcp.js').runStdio({ apiKey: opts.key });
  }
  const client = new Client({ apiKey: opts.key });
  const print = (v) => process.stdout.write(`${JSON.stringify(v, null, opts.pretty ? 2 : 0)}\n`);

  if (args.length === 1 && args[0] === 'usage') return print(await client.usage());

  if (opts.native) {
    const out = [];
    for (const a of args) out.push(await client.lookup(a));
    return print(out.length === 1 ? out[0] : out);
  }

  const wappalyzer = new Wappalyzer(client);
  await wappalyzer.init();
  const out = [];
  for (const a of args) {
    const site = await wappalyzer.open(a);
    out.push(await site.analyze());
  }
  return print(out.length === 1 ? out[0] : out);
}

main(process.argv.slice(2)).catch((e) => {
  const msg = e instanceof RealDataError ? e.message : (e && e.stack) || String(e);
  process.stderr.write(`realdata-techstack: ${msg}\n`);
  process.exitCode = 1;
});
