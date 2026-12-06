import { describe, it, expect } from 'vitest';
// @ts-ignore
import * as fs from 'fs';
// @ts-ignore
import * as path from 'path';
import { SITEMAP_PUBLIC_ROUTES } from '../seo/metadataConfig';

// Standard RFC 9309 matcher
function matchRule(urlPath: string, pattern: string): boolean {
  let regexPattern = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') regexPattern += '.*';
    else if (c === '$' && i === pattern.length - 1) regexPattern += '$';
    else if (['.', '+', '?', '^', '$', '{', '}', '(', ')', '|', '[', ']', '/', '\\'].includes(c)) regexPattern += '\\' + c;
    else regexPattern += c;
  }
  if (!pattern.endsWith('$')) {
    regexPattern += '.*';
  }
  return new RegExp('^' + regexPattern).test(urlPath);
}

function parseRobots(content: string) {
  const lines = content.split('\n');
  const rules: { type: 'allow' | 'disallow'; pattern: string }[] = [];
  const sitemaps: string[] = [];

  for (let raw of lines) {
    let line = raw.trim();
    const commentIdx = line.indexOf('#');
    if (commentIdx !== -1) line = line.substring(0, commentIdx).trim();
    if (!line) continue;

    const [key, ...rest] = line.split(':');
    const directive = key.trim().toLowerCase();
    const val = rest.join(':').trim();

    if (directive === 'allow' || directive === 'disallow') {
      rules.push({ type: directive, pattern: val });
    } else if (directive === 'sitemap') {
      sitemaps.push(val);
    }
  }

  return { rules, sitemaps };
}

function isPathAllowed(urlPath: string, rules: { type: 'allow' | 'disallow'; pattern: string }[]): boolean {
  const matches = rules.filter(r => matchRule(urlPath, r.pattern));
  if (matches.length === 0) return true;

  matches.sort((a, b) => {
    if (b.pattern.length !== a.pattern.length) {
      return b.pattern.length - a.pattern.length;
    }
    if (a.type === 'allow' && b.type === 'disallow') return -1;
    if (b.type === 'allow' && a.type === 'disallow') return 1;
    return 0;
  });

  return matches[0].type === 'allow';
}

describe('robots.txt Technical SEO & Crawl Governance Suite', () => {
  // @ts-ignore
  const robotsPath = path.resolve(__dirname, '../../public/robots.txt');
  const content = fs.readFileSync(robotsPath, 'utf-8');
  const { rules, sitemaps } = parseRobots(content);

  it('1. Declares standard User-agent: * and valid canonical sitemap', () => {
    expect(content).toContain('User-agent: *');
    expect(sitemaps).toHaveLength(1);
    expect(sitemaps[0]).toBe('https://kushdental.in/sitemap.xml');
  });

  it('2. Explicitly allows all public sitemap canonical routes', () => {
    SITEMAP_PUBLIC_ROUTES.forEach((route) => {
      const allowed = isPathAllowed(route, rules);
      expect(allowed).toBe(true);
    });
  });

  it('3. Ensures all 12 dental treatment pages are crawlable', () => {
    const treatments = [
      '/services/dental-implants',
      '/services/smile-design',
      '/services/clear-aligners',
      '/services/root-canal-treatment',
      '/services/crown-and-bridge',
      '/services/wisdom-tooth-removal',
      '/services/minor-oral-surgery',
      '/services/teeth-whitening',
      '/services/dental-cavity-restoration',
      '/services/laser-soft-tissue-treatment',
      '/services/diagnostic-opg-and-cbct',
      '/services/geriatric-dental-care'
    ];

    treatments.forEach(t => {
      expect(isPathAllowed(t, rules)).toBe(true);
    });
  });

  it('4. Ensures search rendering assets (/assets/, /images/) are crawlable', () => {
    expect(isPathAllowed('/assets/index-DxCKcK-N.js', rules)).toBe(true);
    expect(isPathAllowed('/assets/index-d9me5OdY.css', rules)).toBe(true);
    expect(isPathAllowed('/images/doctor-hero.webp', rules)).toBe(true);
    expect(isPathAllowed('/images/services/dental implants.webp', rules)).toBe(true);
    expect(isPathAllowed('/favicon.svg', rules)).toBe(true);
    expect(isPathAllowed('/llms.txt', rules)).toBe(true);
  });

  it('5. Properly disallows backend API endpoints and diagnostic probes', () => {
    const apiAndHealthPaths = [
      '/api',
      '/api/',
      '/api/v1/auth/login',
      '/health',
      '/health/',
      '/health/live',
      '/health/ready'
    ];

    apiAndHealthPaths.forEach(p => {
      expect(isPathAllowed(p, rules)).toBe(false);
    });
  });

  it('6. Ensures routes needing noindex or redirects (/book, /staff, /portal) are crawlable for directive discovery', () => {
    // Per Google Search Central guidelines: disallow rules prevent crawling but do not guarantee deindexing.
    // For URLs that need a noindex directive or 301 redirect, crawlers must be able to access the response to read it.
    const directiveDiscoveryPaths = [
      '/book',
      '/book/',
      '/staff',
      '/staff/',
      '/staff/login',
      '/portal',
      '/portal/',
      '/portal/login'
    ];

    directiveDiscoveryPaths.forEach(p => {
      expect(isPathAllowed(p, rules)).toBe(true);
    });
  });
});
