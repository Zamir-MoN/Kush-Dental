import { describe, it, expect } from 'vitest';
// @ts-ignore
import * as fs from 'fs';
// @ts-ignore
import * as path from 'path';

describe('Phase 3B.2A: Font Self-Hosting & Render-Blocking Optimization', () => {
  // @ts-ignore
  const rootDir = path.resolve(__dirname, '../../');
  const indexPath = path.join(rootDir, 'index.html');
  const fontsCssPath = path.join(rootDir, 'src/fonts.css');
  const indexCssPath = path.join(rootDir, 'src/index.css');
  const publicFontsDir = path.join(rootDir, 'public/fonts');

  it('eliminates external Google Fonts stylesheet requests from index.html', () => {
    const html = fs.readFileSync(indexPath, 'utf-8');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).not.toContain('fonts.gstatic.com');
    expect(html).not.toContain('family=Caveat');
    expect(html).not.toContain('family=Cormorant+Garamond');
    expect(html).not.toContain('family=Plus+Jakarta+Sans');
  });

  it('preloads critical above-the-fold fonts with correct attributes in index.html', () => {
    const html = fs.readFileSync(indexPath, 'utf-8');
    
    // Check Outfit Latin Core preload
    expect(html).toMatch(
      /<link\s+rel="preload"\s+href="\/fonts\/outfit-latin-variable\.woff2"\s+as="font"\s+type="font\/woff2"\s+crossorigin/
    );

    // Check Playfair Display Latin Core preload
    expect(html).toMatch(
      /<link\s+rel="preload"\s+href="\/fonts\/playfair-latin-variable\.woff2"\s+as="font"\s+type="font\/woff2"\s+crossorigin/
    );

    // Ensure secondary non-above-the-fold fonts (Caveat, italics, ext) are NOT preloaded on the homepage
    expect(html).not.toContain('href="/fonts/caveat-bold-latin.woff2" as="font"');
    expect(html).not.toContain('href="/fonts/playfair-italic-variable.woff2" as="font"');
    expect(html).not.toContain('href="/fonts/outfit-latin-ext-variable.woff2" as="font"');
  });

  it('preserves Phase 3B.1 Hero LCP responsive image preload and attributes', () => {
    const html = fs.readFileSync(indexPath, 'utf-8');
    expect(html).toContain('rel="preload" as="image" type="image/webp" href="/images/hero-clinic-bg.webp"');
    expect(html).toContain('imagesrcset="/images/hero-clinic-bg-mobile.webp 640w, /images/hero-clinic-bg.webp 1200w"');
    expect(html).toContain('fetchpriority="high"');
  });

  it('contains all required local WOFF2 font assets in public/fonts', () => {
    const expectedFonts = [
      'outfit-latin-variable.woff2',
      'outfit-latin-ext-variable.woff2',
      'playfair-latin-variable.woff2',
      'playfair-latin-ext-variable.woff2',
      'playfair-italic-variable.woff2',
      'caveat-bold-latin.woff2',
    ];

    for (const fontFile of expectedFonts) {
      const filePath = path.join(publicFontsDir, fontFile);
      expect(fs.existsSync(filePath), `Missing font file: ${fontFile}`).toBe(true);
      const stats = fs.statSync(filePath);
      expect(stats.size).toBeGreaterThan(10000); // Verify non-empty, valid font file
    }
  });

  it('declares correct @font-face rules with font-display: swap in fonts.css', () => {
    const css = fs.readFileSync(fontsCssPath, 'utf-8');

    // All @font-face declarations must have font-display: swap
    const fontFaceCount = (css.match(/@font-face/g) || []).length;
    const fontDisplaySwapCount = (css.match(/font-display:\s*swap;/g) || []).length;
    expect(fontFaceCount).toBeGreaterThanOrEqual(6);
    expect(fontDisplaySwapCount).toBe(fontFaceCount);

    // Font families must be defined
    expect(css).toContain("font-family: 'Outfit';");
    expect(css).toContain("font-family: 'Playfair Display';");
    expect(css).toContain("font-family: 'Caveat';");

    // WOFF2 format must be specified
    expect(css).toContain("format('woff2')");
  });

  it('imports fonts.css at the top of index.css', () => {
    const indexCss = fs.readFileSync(indexCssPath, 'utf-8');
    expect(indexCss.trim().startsWith("@import './fonts.css';")).toBe(true);
  });

  it('explicitly declares Indian Rupee glyph U+20B9 in unicode-range for Latin-Ext fonts', () => {
    const css = fs.readFileSync(fontsCssPath, 'utf-8');
    
    // Check Outfit Latin-Ext includes U+20B9 and currency range
    const outfitExtMatch = css.match(/font-family:\s*'Outfit';[\s\S]*?src:\s*url\('\/fonts\/outfit-latin-ext-variable\.woff2'\)[\s\S]*?unicode-range:\s*([^;]+);/);
    expect(outfitExtMatch).not.toBeNull();
    const outfitExtRange = outfitExtMatch![1];
    expect(outfitExtRange).toContain('U+20B9');
    expect(outfitExtRange).toContain('U+20AD-20C4');

    // Check Playfair Display Latin-Ext includes U+20B9 and currency range
    const playfairExtMatch = css.match(/font-family:\s*'Playfair Display';[\s\S]*?src:\s*url\('\/fonts\/playfair-latin-ext-variable\.woff2'\)[\s\S]*?unicode-range:\s*([^;]+);/);
    expect(playfairExtMatch).not.toBeNull();
    const playfairExtRange = playfairExtMatch![1];
    expect(playfairExtRange).toContain('U+20B9');
    expect(playfairExtRange).toContain('U+20AD-20C4');
  });

  it('verifies binary assets exist and have expected non-zero bytecode size', () => {
    const outfitExtFile = path.join(publicFontsDir, 'outfit-latin-ext-variable.woff2');
    const playfairExtFile = path.join(publicFontsDir, 'playfair-latin-ext-variable.woff2');
    
    expect(fs.existsSync(outfitExtFile)).toBe(true);
    expect(fs.existsSync(playfairExtFile)).toBe(true);

    const outfitStat = fs.statSync(outfitExtFile);
    const playfairStat = fs.statSync(playfairExtFile);

    expect(outfitStat.size).toBeGreaterThan(14000);
    expect(playfairStat.size).toBeGreaterThan(20000);
  });
});
