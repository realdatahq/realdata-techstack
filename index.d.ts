import { EventEmitter } from 'events';

declare namespace Wappalyzer {
  interface Options {
    /** Real Data API key (rd_...). Defaults to env REALDATA_API_KEY. */
    apiKey?: string;
    baseUrl?: string;
    /** Milliseconds per request, default 30000. */
    timeout?: number;
    /** Retries on 429 and 5xx, default 3. */
    maxRetries?: number;
    [legacyOption: string]: unknown;
  }

  interface Category {
    id: number;
    slug: string;
    name: string;
  }

  interface Technology {
    slug: string;
    name: string;
    description: string | null;
    confidence: number;
    version: string | null;
    icon: string | null;
    website: string | null;
    cpe: string | null;
    categories: Category[];
  }

  interface Result {
    urls: Record<string, { status: number; error?: string }>;
    technologies: Technology[];
  }

  interface Usage {
    used: number;
    limit: number;
    remaining: number;
    createdAt?: string;
    lastUsedAt?: string;
  }

  interface WappalyzerLookupEntry {
    url: string;
    technologies?: Array<{
      slug: string;
      name: string;
      versions: string[];
      categories: Category[];
      confidence: number;
      confirmedAt?: number;
    }>;
    errors?: unknown;
  }

  class RealDataError extends Error {
    status: number;
    code: string | null;
    body: unknown;
  }

  class Client {
    constructor(options?: Options);
    apiKey: string;
    baseUrl: string;
    lookup(domainOrUrl: string): Promise<any>;
    wappalyzerLookup(urls: string | string[]): Promise<WappalyzerLookupEntry[]>;
    usage(): Promise<Usage>;
    changes(params?: Record<string, string | number | undefined>): Promise<any>;
    request(path: string, query?: Record<string, unknown>): Promise<any>;
    /** JSON POST on the same queue. Not retried. Sends the key when there is one. */
    post(path: string, body: unknown, headers?: Record<string, string>): Promise<any>;
  }

  class Site extends EventEmitter {
    url: string;
    analyze(): Promise<Result>;
    destroy(): Promise<void>;
  }

  function analyze(
    input: string | { url: string; html?: string; headers?: unknown; statusCode?: number },
    options?: Options | Client
  ): Promise<Technology[]>;
  function lookup(domainOrUrl: string, options?: Options): Promise<any>;
  function usage(options?: Options): Promise<Usage>;
  function toDomain(input: string): string;
  const PACKS_URL: string;
}

declare class Wappalyzer {
  constructor(options?: Wappalyzer.Options | Wappalyzer.Client);
  client: Wappalyzer.Client;
  init(): Promise<void>;
  open(url: string, headers?: unknown, storage?: unknown): Promise<Wappalyzer.Site>;
  destroy(): Promise<void>;
}

export = Wappalyzer;
