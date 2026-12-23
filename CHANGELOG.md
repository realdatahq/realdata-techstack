# Changelog

## 0.2.3 (2026-12-23)

* README opens with the price, how to get a key, one request and a real answer. No code changes.

## 0.2.2 (2026-12-15)

* Docs: package description and keywords name website technology detection, so npm search finds the package for those words. No code changes.

## 0.2.1 (2026-12-15)

* New: `require('realdata-techstack/core')` takes `wappalyzer-core` calls: `setTechnologies()`, `setCategories()`, `analyze({ url })` (returns a Promise) and `resolve(detections)` with the same item shape. Types in `core.d.ts`.
* Docs: README and package description lead with the switch table for `wappalyzer`, `simple-wappalyzer`, `wappalyzer-core` and `builtwith`. More search keywords.

## 0.2.0 (2026-12-15)

* New: `realdata-techstack mcp` runs a local MCP server over stdio with the tools `tech_stack_lookup`, `stack_changes`, `companies_using`, `key_balance` and `buy_lookups`, the same names and input schemas as the hosted server at `https://realdatahq.com/mcp`. Start it with `npx -y realdata-techstack mcp` and `REALDATA_API_KEY` in its env. Still no runtime dependencies.
* Fix: API errors of the shape `{ error: { code, message } }` now give their message and code on `RealDataError` (before, the message read `[object Object]`).
* Fix: `quota_exhausted` and `too_many_checkouts` answers are no longer retried, since waiting does not clear them.
* New: `Client#post(path, body)` for JSON POST requests on the same one at a time queue.

## 0.1.0 (2026-12-14)

* First release: drop in for the deprecated `wappalyzer` package (`new Wappalyzer()`, `init()`, `open(url)`, `site.analyze()`, `destroy()`), `analyze()` like `simple-wappalyzer`, `Client` for Real Data's own answer, and the `realdata-techstack` command.
