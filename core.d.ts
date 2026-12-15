import Wappalyzer = require('./index');

declare namespace WappalyzerCore {
  interface Detection {
    technology: unknown;
    lastUrl: string;
  }

  interface Technology {
    name: string;
    description: null;
    slug: string;
    categories: Wappalyzer.Category[];
    confidence: number;
    version: string;
    icon: null;
    website: null;
    pricing: string[];
    cpe: null;
    rootPath: undefined;
    lastUrl: string;
  }
}

declare const WappalyzerCore: {
  technologies: unknown[];
  categories: unknown[];
  configure(options?: Wappalyzer.Options): void;
  setTechnologies(data?: unknown): void;
  setCategories(data?: unknown): void;
  analyze(
    items: string | { url: string; [field: string]: unknown },
    options?: Wappalyzer.Options | Wappalyzer.Client | unknown[]
  ): Promise<WappalyzerCore.Detection[]>;
  resolve(detections?: WappalyzerCore.Detection[]): WappalyzerCore.Technology[];
};

export = WappalyzerCore;
