import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLenis } from '../components/ui/SmoothScroll';
import { FinalCTA } from '../components/appointment/FinalCTA';
import { formatMarkdownToHtml } from '../lib/markdown';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { getRouteMetadata } from '../seo/metadataConfig';

interface LegalPageProps {
  title: string;
  markdownContent: string;
  canonicalPath?: string;
  description?: string;
}

export const LegalPage = ({ title, markdownContent, canonicalPath, description }: LegalPageProps) => {
  const { scrollTo } = useLenis();

  useEffect(() => {
    scrollTo(0, { immediate: true });
    window.scrollTo(0, 0);
  }, [scrollTo]);

  const routeMeta = canonicalPath ? getRouteMetadata(canonicalPath) : undefined;
  const pageTitle = routeMeta?.title || (title.includes('Kush Dental') ? title : `${title} | Kush Dental Clinic`);
  const pageDescription = routeMeta?.description || description || `${title} for Kush Dental Clinic in Bengaluru.`;

  useDocumentHead(
    routeMeta || {
      title: pageTitle,
      description: pageDescription,
      canonicalPath,
      ogTitle: pageTitle,
      ogDescription: pageDescription,
      ogType: 'website',
      ogImage: '/images/doctor-hero.webp',
      jsonLd: canonicalPath ? {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        '@id': `https://kushdental.in${canonicalPath}#webpage`,
        url: `https://kushdental.in${canonicalPath}`,
        name: pageTitle,
        description: pageDescription
      } : null
    }
  );

  return (
    <main className="w-full flex-grow pt-28 md:pt-36 bg-[#FAF7F2]">
      <div className="pb-16 sm:pb-24">
        <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb Navigation */}
          <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs font-sans text-zinc-500">
            <Link to="/" className="hover:text-[#DCA51B] transition-colors">Home</Link>
            <span>/</span>
            <span className="text-zinc-800 font-medium" aria-current="page">{title}</span>
          </nav>

          <div className="bg-white p-8 sm:p-12 md:p-16 rounded-3xl shadow-sm border border-[#E8E2D5]">
            <div
              className="article-content max-w-none prose-zinc"
              dangerouslySetInnerHTML={{ __html: formatMarkdownToHtml(markdownContent) }}
            />

            {/* Legal Cross-Navigation */}
            <div className="mt-12 pt-6 border-t border-[#E8E2D5] flex flex-wrap items-center justify-between gap-4 text-xs font-sans text-zinc-500">
              <span>Kush Dental Clinic Legal Policies</span>
              <div className="flex items-center gap-4">
                <Link
                  to="/privacy-policy"
                  className={`hover:text-[#DCA51B] transition-colors ${canonicalPath === '/privacy-policy' ? 'font-semibold text-[#141518]' : ''}`}
                >
                  Privacy Policy
                </Link>
                <span>•</span>
                <Link
                  to="/terms-of-service"
                  className={`hover:text-[#DCA51B] transition-colors ${canonicalPath === '/terms-of-service' ? 'font-semibold text-[#141518]' : ''}`}
                >
                  Terms of Service
                </Link>
              </div>
            </div>
          </div>
        </article>
      </div>
      <FinalCTA />
    </main>
  );
};
