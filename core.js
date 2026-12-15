'use strict';

// Drop in for the deprecated wappalyzer-core package (6.x):
//   const Wappalyzer = require('realdata-techstack/core');
//   const detections = await Wappalyzer.analyze({ url });
//   const results = Wappalyzer.resolve(detections);
// Detection runs on the Real Data Tech Stack API by URL, so setTechnologies() and setCategories()
// are no-ops and the html, headers, scripts, cookies and meta fields are accepted and ignored.
// The one change from wappalyzer-core: analyze() returns a Promise, so add `await`.

const { Client, RealDataError } = require('./index');

let defaults = {};

const Wappalyzer = {
  technologies: [],
  categories: [],

  /** Set { apiKey, baseUrl, timeout, maxRetries } for later analyze() calls. Defaults to env REALDATA_API_KEY. */
  configure(options = {}) {
    defaults = { ...options };
  },

  setTechnologies() {},
  setCategories() {},

  /**
   * Looks up items.url. Resolves to detections for resolve(). 1 lookup.
   * The second argument of wappalyzer-core (a technologies list) is ignored; a plain options object
   * ({ apiKey, baseUrl, ... }) or a Client is used for the request.
   */
  async analyze(items = {}, options) {
    const url = typeof items === 'string' ? items : items && items.url;
    if (!url) throw new RealDataError('analyze() needs { url }: Real Data detects by URL', { code: 'bad_input' });
    const opts = options instanceof Client || (options && !Array.isArray(options) && typeof options === 'object') ? options : defaults;
    const client = opts instanceof Client ? opts : new Client(opts);
    const [entry] = await client.wappalyzerLookup([url]);
    if (!entry || (entry.errors && !(entry.technologies && entry.technologies.length))) {
      const errors = entry && entry.errors;
      const message = Array.isArray(errors) ? errors.join('; ') : errors ? String(errors) : 'No answer';
      throw new RealDataError(message, { code: 'lookup_failed' });
    }
    return (entry.technologies || []).map((technology) => ({ technology, lastUrl: entry.url || url }));
  },

  /** Same item shape as wappalyzer-core resolve(): name, slug, categories [{ id, slug, name }], confidence, version, ... */
  resolve(detections = []) {
    if (detections && typeof detections.then === 'function') {
      throw new RealDataError('resolve() got a Promise: use resolve(await analyze(...))', { code: 'bad_input' });
    }
    const seen = new Set();
    const out = [];
    for (const { technology: t, lastUrl } of detections) {
      if (!t || seen.has(t.slug)) continue;
      seen.add(t.slug);
      out.push({
        name: t.name,
        description: null,
        slug: t.slug,
        categories: (t.categories || []).map((c) => ({ id: c.id, slug: c.slug, name: c.name })),
        confidence: t.confidence,
        version: (t.versions && t.versions[0]) || '',
        icon: null,
        website: null,
        pricing: [],
        cpe: null,
        rootPath: undefined,
        lastUrl,
      });
    }
    return out;
  },
};

module.exports = Wappalyzer;
module.exports.default = Wappalyzer;
