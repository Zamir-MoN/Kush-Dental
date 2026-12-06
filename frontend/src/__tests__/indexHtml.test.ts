import { describe, it, expect } from 'vitest';
// @ts-ignore
import * as fs from 'fs';
// @ts-ignore
import * as path from 'path';

describe('index.html Security Regression', () => {
  it('does not contain inline event handlers for font loading', () => {
    // @ts-ignore
    const indexPath = path.resolve(__dirname, '../../index.html');
    const content = fs.readFileSync(indexPath, 'utf-8');
    
    // Check that we no longer use onload="this.media='all'"
    expect(content).not.toContain('onload=');
    expect(content).not.toContain('this.media');
    
    // Self-hosted fonts: verify no render-blocking external Google Fonts stylesheet
    expect(content).not.toContain('fonts.googleapis.com');
    expect(content).not.toContain('fonts.gstatic.com');
    // Verify critical local font preloads are present
    expect(content).toContain('/fonts/outfit-latin-variable.woff2');
    expect(content).toContain('/fonts/playfair-latin-variable.woff2');
  });
});
