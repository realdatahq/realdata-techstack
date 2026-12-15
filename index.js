'use strict';

// realdata-techstack: tech stack lookups through the Real Data Tech Stack API.
// Zero dependencies. Needs Node 18 or later (global fetch).

const { EventEmitter } = require('events');

const DEFAULT_BASE_URL = 'https://realdatahq.com';
const PACKS_URL = 'https://realdatahq.com/tech-stack-api?source=npm#packs';
const VERSION = require('./package.json').version;

class RealDataError extends Error {
  constructor(message, { status = 0, code = null, body = null } = {}) {
    super(message);
    this.name = 'RealDataError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveKey(options) {
  const key = (options && (options.apiKey || options.key)) || process.env.REALDATA_API_KEY || '';
  return String(key).trim();
}

function toDomain(input) {
  const s = String(input || '').trim();
  if (!s) throw new RealDataError('A domain or URL is needed', { code: 'bad_input' });
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch (e) {
    throw new RealDataError(`Not a domain or URL: ${s}`, { code: 'bad_input' });
  }
}

function toUrl(input) {
  const s = String(input || '').trim();
  if (!s) throw new RealDataError('A domain or URL is needed', { code: 'bad_input' });
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

class Client {
  /**
   * @param {object} [options]
   * @param {string} [options.apiKey] Real Data API key (rd_...). Defaults to env REALDATA_API_KEY.
   * @param {string} [options.baseUrl]
   * @param {number} [options.timeout] Milliseconds per request, default 30000.
   * @param {number} [options.maxRetries] Retries on 429 and 5xx, default 3.
   */
  constructor(options = {}) {
    this.apiKey = resolveKey(options);
    this.baseUrl = String(options.baseUrl || process.env.REALDATA_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeout = options.timeout || 30000;
    this.maxRetries = options.maxRetries == null ? 3 : options.maxRetries;
    // The API answers 429 to a second request in flight on the same key, so calls run one at a time.
    this._queue = Promise.resolve();
  }

  _requireKey() {
    if (!this.apiKey) {
      throw new RealDataError(
        `No Real Data API key. Set REALDATA_API_KEY or pass { apiKey }. Keys come with a lookup pack: ${PACKS_URL}`,
        { code: 'missing_api_key' }
      );
    }
  }

  request(path, query) {
    return this._enqueue(() => this._send(path, query));
  }

  /**
   * POST a JSON body (used for Real Data's hosted MCP endpoint). Not retried, since a POST can charge
   * lookups or create a checkout. Sends the key when there is one; does not require it.
   */
  post(path, body, headers = {}) {
    return this._enqueue(() => this._send(path, null, { method: 'POST', payload: body, headers, requireKey: false, retries: 0 }));
  }

  _enqueue(run) {
    const p = this._queue.then(run, run);
    this._queue = p.catch(() => {});
    return p;
  }

  async _send(path, query, { method = 'GET', payload, headers = {}, requireKey = true, retries = this.maxRetries } = {}) {
    if (requireKey) this._requireKey();
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query || {})) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    let attempt = 0;
    for (;;) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeout);
      let res;
      try {
        res = await fetch(url, {
          method,
          headers: {
            ...(this.apiKey ? { 'x-api-key': this.apiKey } : {}),
            accept: 'application/json',
            'user-agent': `realdata-techstack-node/${VERSION}`,
            ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
            ...headers,
          },
          body: payload !== undefined ? JSON.stringify(payload) : undefined,
          signal: ctrl.signal,
        });
      } catch (e) {
        clearTimeout(timer);
        if (attempt < retries) {
          attempt += 1;
          await sleep(500 * 2 ** attempt);
          continue;
        }
        throw new RealDataError(`Request failed: ${e.message}`, { code: 'network_error' });
      }
      clearTimeout(timer);
      const text = await res.text();
      let body = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch (e) {
        body = text;
      }
      if (res.ok) return body;
      // Real Data errors look like { error: { code, message } }; older shapes are { message } or { error: "code" }.
      const err = body && typeof body.error === 'object' && body.error ? body.error : null;
      const code = (err && err.code) || (body && typeof body.error === 'string' && body.error) || (body && body.code) || null;
      // An empty balance or a daily cap will not clear by waiting, so those 429s are not retried.
      const final = code === 'quota_exhausted' || code === 'too_many_checkouts';
      if ((res.status === 429 || res.status >= 500) && !final && attempt < retries) {
        attempt += 1;
        const retryAfter = Number(res.headers.get('retry-after'));
        await sleep(retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt);
        continue;
      }
      const message =
        (err && err.message) ||
        (body && typeof body === 'object' && (body.message || body.error_description || (typeof body.error === 'string' && body.error))) ||
        `HTTP ${res.status}`;
      const needsHint = (res.status === 401 || res.status === 403 || res.status === 402) && !/#packs/.test(message);
      const hint = needsHint ? ` Lookup packs: ${PACKS_URL}` : '';
      throw new RealDataError(`${message}${hint}`, { status: res.status, code, body });
    }
  }

  /** Real Data's own answer for one domain: technologies with evidence and dates, email setup, SaaS accounts. 1 lookup. */
  lookup(domainOrUrl) {
    return this.request('/api/v1/techstack', { domain: toDomain(domainOrUrl) });
  }

  /** Wappalyzer Lookup API v2 shaped answers, one object per URL. 1 lookup per URL. */
  async wappalyzerLookup(urls) {
    const list = (Array.isArray(urls) ? urls : [urls]).map(toUrl);
    const out = [];
    for (let i = 0; i < list.length; i += 10) {
      const chunk = list.slice(i, i + 10);
      const body = await this.request('/api/compat/wappalyzer/v2/lookup/', { urls: chunk.join(',') });
      out.push(...(Array.isArray(body) ? body : []));
    }
    return out;
  }

  /** Lookups used and left on the key. Uses no lookups. */
  usage() {
    return this.request('/api/v1/usage');
  }

  /** Domains that added or removed a technology. 10 lookups per returned row. */
  changes(params = {}) {
    return this.request('/api/v1/techstack/changes', params);
  }
}

function toWappalyzerTechnology(t) {
  return {
    slug: t.slug,
    name: t.name,
    description: null,
    confidence: t.confidence,
    version: (t.versions && t.versions[0]) || null,
    icon: null,
    website: null,
    cpe: null,
    categories: (t.categories || []).map((c) => ({ id: c.id, slug: c.slug, name: c.name })),
  };
}

function toWappalyzerResult(entry, url) {
  const errors = entry && entry.errors;
  if (!entry || (errors && (!entry.technologies || !entry.technologies.length))) {
    const message = Array.isArray(errors) ? errors.join('; ') : errors ? String(errors) : 'No answer';
    return { urls: { [url]: { status: 0, error: message } }, technologies: [] };
  }
  return {
    urls: { [url]: { status: 200 } },
    technologies: (entry.technologies || []).map(toWappalyzerTechnology),
  };
}

class Site extends EventEmitter {
  constructor(url, client) {
    super();
    this.url = toUrl(url);
    this.client = client;
  }

  /** Same result shape as wappalyzer 6.x site.analyze(): { urls, technologies }. */
  async analyze() {
    try {
      const [entry] = await this.client.wappalyzerLookup([this.url]);
      const result = toWappalyzerResult(entry, this.url);
      if (result.urls[this.url].error) this.emit('error', new RealDataError(result.urls[this.url].error));
      return result;
    } catch (e) {
      if (this.listenerCount('error')) this.emit('error', e);
      throw e;
    }
  }

  async destroy() {}
}

/**
 * Drop in for the class exported by the deprecated wappalyzer npm package (6.x):
 * new Wappalyzer(options), init(), open(url), site.analyze(), destroy().
 * Browser options are accepted and ignored: detection runs on Real Data's side.
 */
class Wappalyzer {
  constructor(options = {}) {
    this.options = options;
    this.client = options instanceof Client ? options : new Client(options);
  }

  async init() {
    this.client._requireKey();
  }

  async open(url /* , headers, storage */) {
    return new Site(url, this.client);
  }

  async destroy() {}
}

/**
 * One call, like simple-wappalyzer: analyze({ url }) or analyze(url) gives the technologies array.
 * html, headers and statusCode are accepted and ignored.
 */
async function analyze(input, options = {}) {
  const url = typeof input === 'string' ? input : input && input.url;
  const client = options instanceof Client ? options : new Client(options);
  const [entry] = await client.wappalyzerLookup([url]);
  const result = toWappalyzerResult(entry, toUrl(url));
  const status = result.urls[toUrl(url)];
  if (status.error) throw new RealDataError(status.error, { code: 'lookup_failed' });
  return result.technologies;
}

function lookup(domainOrUrl, options = {}) {
  return new Client(options).lookup(domainOrUrl);
}

function usage(options = {}) {
  return new Client(options).usage();
}

module.exports = Wappalyzer;
module.exports.default = Wappalyzer;
module.exports.Wappalyzer = Wappalyzer;
module.exports.Site = Site;
module.exports.Client = Client;
module.exports.RealDataError = RealDataError;
module.exports.analyze = analyze;
module.exports.lookup = lookup;
module.exports.usage = usage;
module.exports.toDomain = toDomain;
module.exports.PACKS_URL = PACKS_URL;
module.exports.VERSION = VERSION;
