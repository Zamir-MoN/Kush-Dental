import { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { getRouteMetadata } from '../seo/metadataConfig';
import { BlogHero } from '../components/journal/BlogHero';
import { BlogList, type BlogListHandle } from '../components/journal/BlogList';
import { apiClient } from '../lib/apiClient';
import {
  deriveBlogCategories,
  filterBlogPosts,
  resolveActiveBlogCategory,
} from '../lib/blogSearch';

export const Blog = () => {
  useDocumentHead(getRouteMetadata('/blog')!);

  const [searchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [blogPosts, setBlogPosts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const blogListRef = useRef<BlogListHandle>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchPosts = async () => {
      try {
        setIsLoading(true);
        const data = await apiClient<any[]>('/api/v1/public/blog', { method: 'GET' });
        if (isMounted) {
          setBlogPosts(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        if (isMounted) {
          console.error('Failed to load blog posts', err);
          setBlogPosts([]);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };
    fetchPosts();
    return () => {
      isMounted = false;
    };
  }, []);

  // Compute matched total articles respecting active category and search query
  const totalArticles = useMemo(() => {
    const categories = deriveBlogCategories(blogPosts);
    const activeCategory = resolveActiveBlogCategory(searchParams.get('category'), categories);
    return filterBlogPosts(blogPosts, searchQuery, activeCategory).length;
  }, [searchQuery, blogPosts, searchParams]);

  return (
    <main className="w-full flex-grow">
      {/* Luxury Obsidian Hero Section */}
      <BlogHero
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        totalArticles={totalArticles}
        onSearchSubmit={() => blogListRef.current?.scrollToFirstMatch()}
      />

      {/* Dynamic Journal Listing with Filters, Spotlight, Closing CTA & Standards */}
      <BlogList
        ref={blogListRef}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        blogPosts={blogPosts}
        isLoading={isLoading}
      />
    </main>
  );
};
