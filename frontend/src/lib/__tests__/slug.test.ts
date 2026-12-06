import { describe, it, expect, vi } from 'vitest';
import {
  generateSlug,
  withSlugSuffix,
  createBlogPostWithAutoSlug,
  RESERVED_BLOG_SLUGS,
  SLUG_REGEX
} from '../slug';

describe('generateSlug', () => {
  it('converts titles to lowercase and replaces spaces with single hyphens', () => {
    expect(generateSlug('How to Take Care of Your Teeth')).toBe('how-to-take-care-of-your-teeth');
    expect(generateSlug('Dental Implants in Bangalore')).toBe('dental-implants-in-bangalore');
  });

  it('normalizes Unicode characters and removes diacritics', () => {
    expect(generateSlug('Café & Crème Dental Care')).toBe('cafe-and-creme-dental-care');
    expect(generateSlug('Über Smiling Teeth')).toBe('uber-smiling-teeth');
  });

  it('converts ampersands to and', () => {
    expect(generateSlug('Teeth Cleaning & Whitening')).toBe('teeth-cleaning-and-whitening');
  });

  it('removes unsupported punctuation and symbols', () => {
    expect(generateSlug('Top 10 Dental Tips! (Must Read???)')).toBe('top-10-dental-tips-must-read');
    expect(generateSlug('Root Canal Cost @ Kush Dental: $500 #1')).toBe('root-canal-cost-kush-dental-500-1');
  });

  it('collapses multiple hyphens and trims leading/trailing hyphens', () => {
    expect(generateSlug('---Hello---World---')).toBe('hello-world');
    expect(generateSlug('Dental   Care   Guide')).toBe('dental-care-guide');
  });

  it('returns empty string for invalid or empty titles', () => {
    expect(generateSlug('')).toBe('');
    expect(generateSlug('   ')).toBe('');
    expect(generateSlug('???!!!')).toBe('');
    expect(generateSlug(null as unknown as string)).toBe('');
  });

  it('protects reserved routing keywords by appending -article', () => {
    expect(RESERVED_BLOG_SLUGS.has('new')).toBe(true);
    expect(generateSlug('New')).toBe('new-article');
    expect(generateSlug('Admin')).toBe('admin-article');
    expect(generateSlug('Staff')).toBe('staff-article');
  });

  it('always produces slugs matching the SLUG_REGEX format', () => {
    const titles = [
      'Gentle Root Canal Treatment Bangalore 2026',
      'Invisalign vs Traditional Braces: Which is Better?',
      'Pediatric Dentistry FAQ'
    ];
    for (const title of titles) {
      const slug = generateSlug(title);
      expect(SLUG_REGEX.test(slug)).toBe(true);
    }
  });
});

describe('withSlugSuffix', () => {
  it('appends numeric suffix correctly', () => {
    expect(withSlugSuffix('dental-care-guide', 2)).toBe('dental-care-guide-2');
    expect(withSlugSuffix('dental-care-guide', 10)).toBe('dental-care-guide-10');
  });
});

describe('createBlogPostWithAutoSlug', () => {
  it('rejects an empty or invalid title before making any API call', async () => {
    const mockApiClient = vi.fn();
    await expect(
      createBlogPostWithAutoSlug({ title: '   ', content: 'test content' }, mockApiClient)
    ).rejects.toThrow('Please enter a valid title containing letters or numbers to generate a blog URL.');
    expect(mockApiClient).not.toHaveBeenCalled();
  });

  it('successfully creates a post on the first attempt using the generated slug', async () => {
    const mockApiClient = vi.fn().mockResolvedValue({ id: 'blog-1', slug: 'healthy-gums' });
    const payload = {
      title: 'Healthy Gums',
      content: '<p>Content</p>',
      excerpt: 'Short excerpt'
    };

    const result = await createBlogPostWithAutoSlug(payload, mockApiClient);
    expect(result).toEqual({ id: 'blog-1', slug: 'healthy-gums' });
    expect(mockApiClient).toHaveBeenCalledTimes(1);
    expect(mockApiClient).toHaveBeenCalledWith('/api/v1/blog', {
      method: 'POST',
      data: {
        title: 'Healthy Gums',
        content: '<p>Content</p>',
        excerpt: 'Short excerpt',
        slug: 'healthy-gums'
      }
    });
  });

  it('retries with bounded numeric suffixes when encountering a duplicate slug conflict', async () => {
    const mockApiClient = vi.fn()
      // First attempt with 'healthy-gums' fails with 400 Slug already exists
      .mockRejectedValueOnce({
        status: 400,
        message: 'Slug already exists',
        details: { detail: 'Slug already exists' }
      })
      // Second attempt with 'healthy-gums-2' fails with 400 Slug already exists
      .mockRejectedValueOnce({
        status: 400,
        message: 'Slug already exists',
        details: { detail: 'Slug already exists' }
      })
      // Third attempt with 'healthy-gums-3' succeeds
      .mockResolvedValueOnce({ id: 'blog-3', slug: 'healthy-gums-3' });

    const payload = {
      title: 'Healthy Gums',
      content: '<p>Content</p>'
    };

    const result = await createBlogPostWithAutoSlug(payload, mockApiClient);
    expect(result).toEqual({ id: 'blog-3', slug: 'healthy-gums-3' });
    expect(mockApiClient).toHaveBeenCalledTimes(3);
    expect(mockApiClient).toHaveBeenNthCalledWith(1, '/api/v1/blog', {
      method: 'POST',
      data: { ...payload, slug: 'healthy-gums' }
    });
    expect(mockApiClient).toHaveBeenNthCalledWith(2, '/api/v1/blog', {
      method: 'POST',
      data: { ...payload, slug: 'healthy-gums-2' }
    });
    expect(mockApiClient).toHaveBeenNthCalledWith(3, '/api/v1/blog', {
      method: 'POST',
      data: { ...payload, slug: 'healthy-gums-3' }
    });
  });

  it('fails immediately without retrying on unrelated API errors (e.g., 401, 403, 422, 500)', async () => {
    const mockApiClient = vi.fn().mockRejectedValue({
      status: 401,
      message: 'Unauthorized'
    });

    const payload = { title: 'Dental Tips', content: 'Tips' };
    await expect(createBlogPostWithAutoSlug(payload, mockApiClient)).rejects.toMatchObject({
      status: 401,
      message: 'Unauthorized'
    });
    expect(mockApiClient).toHaveBeenCalledTimes(1);
  });

  it('fails immediately without retrying on validation error (422)', async () => {
    const mockApiClient = vi.fn().mockRejectedValue({
      status: 422,
      message: 'Validation Error',
      details: { detail: [{ loc: ['body', 'content'], msg: 'field required' }] }
    });

    const payload = { title: 'Dental Tips', content: '' };
    await expect(createBlogPostWithAutoSlug(payload, mockApiClient)).rejects.toMatchObject({
      status: 422
    });
    expect(mockApiClient).toHaveBeenCalledTimes(1);
  });

  it('throws an informative error if all candidate slugs are exhausted', async () => {
    const mockApiClient = vi.fn().mockRejectedValue({
      status: 400,
      message: 'Slug already exists'
    });

    const payload = { title: 'Common Title', content: 'Some text' };
    await expect(createBlogPostWithAutoSlug(payload, mockApiClient)).rejects.toThrow(
      'A blog post with a similar title already exists. Please choose a more specific title.'
    );
    // 1 base slug + 9 suffixed (-2 through -10) = 10 attempts
    expect(mockApiClient).toHaveBeenCalledTimes(10);
  });
});
