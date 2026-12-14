// Compiled with tsc --noEmit to check index.d.ts.
import Wappalyzer = require('../index');

async function main(): Promise<void> {
  const w = new Wappalyzer({ apiKey: 'rd_x', browser: 'chrome' });
  await w.init();
  const site = await w.open('https://example.com');
  const r: Wappalyzer.Result = await site.analyze();
  const names: string[] = r.technologies.map((t) => t.name);
  const techs: Wappalyzer.Technology[] = await Wappalyzer.analyze({ url: 'https://example.com' });
  const u: Wappalyzer.Usage = await new Wappalyzer.Client().usage();
  console.log(names, techs.length, u.remaining);
  await w.destroy();
}

void main;
