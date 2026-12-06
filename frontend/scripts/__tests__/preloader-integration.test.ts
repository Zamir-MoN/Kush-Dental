import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { prerenderRoutes } from '../prerender-seo.ts';

describe('Immediate Pre-React Loading Screen & Prerender Modernization', () => {
  let tempDir: string;
  let indexHtmlContent: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'preloader-test-'));
    // Read the actual frontend/index.html to test against real source
    const actualIndexHtmlPath = path.resolve(__dirname, '../../index.html');
    indexHtmlContent = fs.readFileSync(actualIndexHtmlPath, 'utf-8');
    fs.writeFileSync(path.join(tempDir, 'index.html'), indexHtmlContent, 'utf-8');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('1. Verifies #kush-preloader is present in the initial HTML document outside #root', () => {
    expect(indexHtmlContent).toContain('id="kush-preloader"');
    expect(indexHtmlContent).toContain('id="root"');

    // Confirm #kush-preloader appears BEFORE #root in DOM order
    const preloaderIndex = indexHtmlContent.indexOf('id="kush-preloader"');
    const rootIndex = indexHtmlContent.indexOf('id="root"');
    expect(preloaderIndex).toBeGreaterThan(-1);
    expect(rootIndex).toBeGreaterThan(-1);
    expect(preloaderIndex).toBeLessThan(rootIndex);
  });

  it('2. Verifies critical preloader inline CSS is inlined in <head> without external bundle latency', () => {
    expect(indexHtmlContent).toContain('<style id="kush-preloader-css">');
    expect(indexHtmlContent).toContain('#kush-preloader');
    expect(indexHtmlContent).toContain('z-index: 999999');
    expect(indexHtmlContent).toContain('background-color: #FAF7F2');
  });

  it('3. Verifies <noscript> fail-safe tag exists to immediately reveal semantic content when JS is disabled', () => {
    expect(indexHtmlContent).toContain('<noscript>');
    expect(indexHtmlContent).toContain('#kush-preloader { display: none !important; }');
  });

  it('4. Verifies Startup Watchdog script is present with failsafe timer and dismissal hook', () => {
    expect(indexHtmlContent).toContain('window.__dismissKushPreloader');
    expect(indexHtmlContent).toContain('window.__kushWatchdogTimer');
    expect(indexHtmlContent).toContain('window.__kushPreloaderStart');
  });

  it('5. Verifies all generated prerender route snapshots retain the preloader outside #root', async () => {
    const result = await prerenderRoutes(tempDir, { fetchRemoteBlog: false });
    expect(result.errors).toEqual([]);

    for (const route of ['/', '/about', '/services', '/urgent-visit', '/blog']) {
      const filePath = route === '/' 
        ? path.join(tempDir, 'index.html') 
        : path.join(tempDir, route.slice(1), 'index.html');
      
      expect(fs.existsSync(filePath), `Route snapshot for ${route} must exist`).toBe(true);
      const html = fs.readFileSync(filePath, 'utf-8');

      // Preloader must exist outside #root
      expect(html).toContain('id="kush-preloader"');
      expect(html).toContain('<style id="kush-preloader-css">');

      // Old obsolete dark header markup must NEVER exist
      expect(html).not.toContain('bg-[#141518] text-white border-b border-white/10 py-4 px-4 sm:px-8');
      expect(html).not.toContain('text-rose-400">Emergency Care');

      // Modern floating header must exist
      expect(html).toContain('bg-[#E5DDD0]');
      expect(html).toContain('LOGIN');
    }
  });

  it('6. Verifies homepage snapshot contains modern split-hero with Dr. Amit Kumar photo & badges', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });
    const homeHtml = fs.readFileSync(path.join(tempDir, 'index.html'), 'utf-8');

    // Modern split hero elements
    expect(homeHtml).toContain('Excellence in Every');
    expect(homeHtml).toContain('/images/doctor-hero.webp');
    expect(homeHtml).toContain('Dr. Amit Kumar');
    expect(homeHtml).toContain('SEND AN INQUIRY');
    expect(homeHtml).toContain('15+');
    expect(homeHtml).toContain('Years Mastery');
    expect(homeHtml).toContain('12k+');
    expect(homeHtml).toContain('Smiles Restored');
    expect(homeHtml).toContain('100%');
    expect(homeHtml).toContain('Gentle Care');

    // Obsolete homepage buttons must NOT exist
    expect(homeHtml).not.toContain('Book a Consultation');
    expect(homeHtml).not.toContain('Explore Treatments');
  });

  it('7. Verifies runtime error listener and startup failure recovery handler are present', () => {
    expect(indexHtmlContent).toContain('window.__handleKushStartupFailure');
    expect(indexHtmlContent).toContain('kush-recovery-banner');
    expect(indexHtmlContent).toContain('onerror="window.__handleKushStartupFailure');
  });

  it('8. Injects route chunk modulepreload tag when chunk exists in assets directory', async () => {
    // Create dummy assets dir with a chunk
    const assetsDir = path.join(tempDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.writeFileSync(path.join(assetsDir, 'Home-test1234.js'), 'console.log("home");');

    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });
    const homeHtml = fs.readFileSync(path.join(tempDir, 'index.html'), 'utf-8');

    expect(homeHtml).toContain('<link rel="modulepreload" crossorigin href="/assets/Home-test1234.js">');
  });
});
