// Live check against realdatahq.com. Needs REALDATA_API_KEY; uses 3 lookups.
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Wappalyzer = require('../index.js');

if (!process.env.REALDATA_API_KEY) {
  console.log('REALDATA_API_KEY not set, live check skipped');
  process.exit(0);
}

const before = await Wappalyzer.usage();
const w = new Wappalyzer();
await w.init();
const site = await w.open('https://www.shopify.com');
const r = await site.analyze();
assert.ok(r.technologies.length > 0, 'no technologies');
assert.ok(r.technologies.every((t) => t.name && Array.isArray(t.categories)));
const techs = await Wappalyzer.analyze({ url: 'https://wordpress.org' });
assert.ok(techs.length > 0);
const native = await Wappalyzer.lookup('stripe.com');
assert.strictEqual(native.domain, 'stripe.com');
const after = await Wappalyzer.usage();
console.log(`live OK: shopify.com ${r.technologies.length} technologies, wordpress.org ${techs.length}, stripe.com ${native.technologyCount}; lookups used ${after.used - before.used}`);
