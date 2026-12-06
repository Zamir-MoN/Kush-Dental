import { apiClient } from './apiClient';

export const RESERVED_BLOG_SLUGS = new Set([
  'new',
  'edit',
  'create',
  'delete',
  'admin',
  'staff',
  'login',
  'public',
  'api',
  'health',
  'sitemap',
  'rss',
  'feed',
  'archive',
  'category',
  'categories',
  'tag',
  'tags',
  'author',
  'authors',
  'draft',
  'preview'
]);

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Derives an SEO-friendly URL slug from an article title.
 * 
 * Requirements:
 * - Lowercase characters
 * - Normalize Unicode consistently (NFKD) and remove diacritics
 * - Convert spaces and underscores to single hyphens
 * - Remove unsupported punctuation
 * - Remove leading and trailing hyphens
 * - Reject empty or invalid results
 * - Avoid reserved keywords by appending '-article'
 */
export function generateSlug(title: string): string {
  if (!title || typeof title !== 'string') {
    return '';
  }

  // 1. Normalize Unicode (decompose accented characters)
  let s = title.normalize('NFKD');

  // 2. Remove combining diacritical marks
  s = s.replace(/[\u0300-\u036f]/g, '');

  // 3. Lowercase & trim
  s = s.toLowerCase().trim();

  // 4. Convert ampersands to 'and'
  s = s.replace(/&/g, ' and ');

  // 5. Remove any character that is not a lowercase ascii letter, digit, or whitespace/hyphen
  s = s.replace(/[^a-z0-9\s-]/g, '');

  // 6. Convert whitespace and multiple hyphens to single hyphen
  s = s.replace(/[\s_]+/g, '-').replace(/-+/g, '-');

  // 7. Strip leading and trailing hyphens
  s = s.replace(/^-+|-+$/g, '');

  // 8. Validate against regex
  if (!s || !SLUG_REGEX.test(s)) {
    return '';
  }

  // 9. Avoid reserved route collisions
  if (RESERVED_BLOG_SLUGS.has(s)) {
    return `${s}-article`;
  }

  return s;
}

/**
 * Appends a numeric suffix to a slug (e.g. 'dental-care' -> 'dental-care-2').
 */
export function withSlugSuffix(baseSlug: string, suffix: number): string {
  return `${baseSlug}-${suffix}`;
}

export interface BlogPostPayload {
  title: string;
  excerpt?: string;
  content: string;
  coverImage?: string;
  [key: string]: any;
}

/**
 * Automatically generates a slug from title and submits blog creation to the API.
 * Confirmed duplicate-slug conflicts (400 "Slug already exists") are handled by
 * retrying with a bounded numeric suffix (-2 through -10).
 * Any other API errors fail immediately without retrying.
 */
export async function createBlogPostWithAutoSlug(
  payload: BlogPostPayload,
  apiClientFn = apiClient
): Promise<any> {
  const baseSlug = generateSlug(payload.title);
  if (!baseSlug) {
    throw new Error('Please enter a valid title containing letters or numbers to generate a blog URL.');
  }

  const candidateSlugs = [
    baseSlug,
    ...Array.from({ length: 9 }, (_, i) => withSlugSuffix(baseSlug, i + 2))
  ];

  for (const slug of candidateSlugs) {
    try {
      const response = await apiClientFn('/api/v1/blog', {
        method: 'POST',
        data: {
          ...payload,
          slug
        }
      });
      return response;
    } catch (err: any) {
      const errorMsg = String(err?.message || err?.details?.detail || '');
      const isSlugConflict = err?.status === 400 && /slug already exists/i.test(errorMsg);

      if (!isSlugConflict) {
        // Unrelated failure (e.g. 401, 403, 422, 500, network error) -> fail immediately
        throw err;
      }
      // If it was a duplicate slug conflict, proceed to next candidate slug in loop
    }
  }

  throw new Error('A blog post with a similar title already exists. Please choose a more specific title.');
}
