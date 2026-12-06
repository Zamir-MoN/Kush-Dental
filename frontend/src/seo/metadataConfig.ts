import { services, type ServiceItemData } from '../data/index.ts';
import { CLINIC_INFO } from '../data/clinic.ts';

export const CANONICAL_ORIGIN = 'https://kushdental.in';
export const DEFAULT_TITLE = 'Dentist in Marathahalli, Bengaluru | Kush Dental Clinic';
export const DEFAULT_DESCRIPTION = 'Precision dentistry, dental implants, and gentle family care at Kush Dental Clinic in Marathahalli, Bengaluru. Experienced dentists and modern diagnostics.';

export interface DocumentHeadOptions {
  title?: string;
  description?: string;
  canonicalPath?: string;
  robots?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogType?: 'website' | 'article';
  ogImage?: string;
  ogImageSecureUrl?: string;
  ogImageType?: string;
  ogImageWidth?: number | string;
  ogImageHeight?: number | string;
  ogImageAlt?: string;
  twitterCard?: 'summary' | 'summary_large_image';
  twitterTitle?: string;
  twitterDescription?: string;
  twitterImage?: string;
  twitterImageAlt?: string;
  jsonLd?: Record<string, any> | Array<Record<string, any>> | null;
  imagePreload?: ImagePreloadConfig | null;
}

export interface ImagePreloadConfig {
  href: string;
  as?: 'image';
  type?: string;
  imagesrcset?: string;
  imagesizes?: string;
  fetchpriority?: 'high' | 'auto' | 'low';
  crossOrigin?: string;
}

export interface ImageMeta {
  width: number;
  height: number;
  type: string;
  alt: string;
}

export const IMAGE_METADATA_REGISTRY: Record<string, ImageMeta> = {
  '/images/about/reception-lounge.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Modern patient reception lounge and welcome desk at Kush Dental Clinic in Marathahalli, Bengaluru'
  },
  '/images/about/operatory-suite.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'State-of-the-art dental operatory suite equipped with ergonomic dental chair and digital monitors'
  },
  '/images/doctor-amit-kumar.webp': {
    width: 1024,
    height: 1024,
    type: 'image/webp',
    alt: 'Dr. Amit Kumar, Lead Dental Surgeon at Kush Dental Clinic Marathahalli, Bengaluru'
  },
  '/images/doctor-hero.webp': {
    width: 341,
    height: 512,
    type: 'image/webp',
    alt: 'Dr. Amit Kumar, Senior Dental Surgeon at Kush Dental Clinic'
  },
  '/images/services/implantology.webp': {
    width: 1586,
    height: 992,
    type: 'image/webp',
    alt: 'Advanced computer-guided dental implantology and surgical operatory at Kush Dental Clinic'
  },
  '/images/services/dental implants.webp': {
    width: 1254,
    height: 1254,
    type: 'image/webp',
    alt: 'Precision titanium dental implant fixture and crown restoration diagram'
  },
  '/images/services/smile designing.webp': {
    width: 1254,
    height: 1254,
    type: 'image/webp',
    alt: 'Aesthetic smile designing and porcelain veneer transformation'
  },
  '/images/services/cosmetic dentistry.webp': {
    width: 1586,
    height: 992,
    type: 'image/webp',
    alt: 'Clear orthodontic aligners tray for discreet teeth straightening'
  },
  '/images/services/root canal.webp': {
    width: 1254,
    height: 1254,
    type: 'image/webp',
    alt: 'Microscopic endodontic root canal treatment preserving natural tooth'
  },
  '/images/services/restorative care.webp': {
    width: 1586,
    height: 992,
    type: 'image/webp',
    alt: 'Precision monolithic zirconia dental crowns and bridges restorative care'
  },
  '/images/services/service-whitening.webp': {
    width: 1200,
    height: 896,
    type: 'image/webp',
    alt: 'Professional laser teeth whitening and enamel shade brightening treatment'
  },
  '/images/services/service-cleaning.webp': {
    width: 1200,
    height: 896,
    type: 'image/webp',
    alt: 'Biomimetic dental cavity composite filling and tooth restoration'
  },
  '/images/gallery/suite-1.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Hospital-grade sterile surgical suite for minor oral surgery procedures'
  },
  '/images/gallery/suite-2.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Soft tissue diode laser workstation for minimally invasive dental procedures'
  },
  '/images/gallery/suite-3.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'High-resolution digital panoramic OPG and 3D CBCT imaging unit'
  },
  '/images/gallery/suite-4.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Accessible, comfortable operatory room dedicated to geriatric and family dental care'
  },
  '/images/blog/blog1.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Dental Journal: Clinical guide and evidence-based oral health insights from Kush Dental Clinic'
  },
  '/images/blog/blog2.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Dental Journal: Preventive dentistry and daily hygiene routine insights'
  },
  '/images/blog/blog3.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Dental Journal: Smile makeover options and aesthetic dental treatments'
  },
  '/images/blog/blog4.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Dental Journal: Dental implant care, recovery timeline, and maintenance tips'
  },
  '/images/blog/blog5.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Dental Journal: Recognizing early dental warning signs and managing toothaches'
  },
  '/images/blog/blog6.webp': {
    width: 1376,
    height: 768,
    type: 'image/webp',
    alt: 'Dental Journal: Clear aligners vs traditional orthodontic braces comparison'
  },
  '/images/og/og-home.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Modern patient reception lounge and welcome desk at Kush Dental Clinic in Marathahalli, Bengaluru'
  },
  '/images/og/og-about.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'State-of-the-art dental operatory suite equipped with ergonomic dental chair and digital monitors'
  },
  '/images/og/og-services.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Comprehensive dental treatments and modern clinic operatory at Kush Dental Clinic'
  },
  '/images/og/og-blog.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Dental Journal: Clinical guides and evidence-based oral health insights from Kush Dental Clinic'
  },
  '/images/og/og-urgent.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Urgent dental care and emergency dental treatment at Kush Dental Clinic Marathahalli'
  },
  '/images/og/og-dental-implants.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Precision titanium dental implant fixture and crown restoration at Kush Dental Clinic'
  },
  '/images/og/og-smile-design.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Aesthetic smile designing and porcelain veneer transformation at Kush Dental Clinic'
  },
  '/images/og/og-clear-aligners.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Discreet clear orthodontic aligners for teeth straightening at Kush Dental Clinic'
  },
  '/images/og/og-root-canal.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Gentle microscopic endodontic root canal treatment at Kush Dental Clinic'
  },
  '/images/og/og-crown-and-bridge.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Precision monolithic zirconia dental crowns and bridges restorative care'
  },
  '/images/og/og-wisdom-tooth.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Safe and gentle wisdom tooth removal extraction surgery at Kush Dental Clinic'
  },
  '/images/og/og-oral-surgery.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Hospital-grade sterile surgical suite for minor oral surgery procedures'
  },
  '/images/og/og-teeth-whitening.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Professional laser teeth whitening and enamel shade brightening treatment'
  },
  '/images/og/og-dental-cavity.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Biomimetic dental cavity composite filling and tooth restoration'
  },
  '/images/og/og-laser-treatment.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Soft tissue diode laser workstation for minimally invasive dental care'
  },
  '/images/og/og-cbct-opg.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Ultra-low-radiation 3D CBCT imaging and digital panoramic OPG scan suite'
  },
  '/images/og/og-geriatric-care.jpg': {
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: 'Accessible, comfortable operatory room dedicated to geriatric dental care'
  }
};

export function getImageMetadata(imagePath?: string): ImageMeta {
  if (!imagePath) {
    return {
      width: 1376,
      height: 768,
      type: 'image/webp',
      alt: 'Kush Dental Clinic in Marathahalli, Bengaluru'
    };
  }
  const clean = imagePath.startsWith('/') ? imagePath : `/${imagePath}`;
  return (
    IMAGE_METADATA_REGISTRY[clean] || {
      width: 1376,
      height: 768,
      type: clean.endsWith('.png') ? 'image/png' : clean.endsWith('.jpg') ? 'image/jpeg' : 'image/webp',
      alt: 'Kush Dental Clinic in Marathahalli, Bengaluru'
    }
  );
}

/**
 * Format a relative path or slug into an absolute canonical HTTPS URL.
 * Never includes queries or fragments, strips trailing slashes on subroutes,
 * and strictly preserves a single trailing slash for the apex root.
 */
export const buildCanonicalUrl = (path?: string): string => {
  if (!path || path.trim() === '' || path.trim() === '/' || /^(\/+)$/.test(path.trim())) {
    return `${CANONICAL_ORIGIN}/`;
  }
  const cleanPath = path.split('?')[0].split('#')[0].trim();
  const normalized = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
  const stripped = normalized.replace(/\/+$/, '');
  return `${CANONICAL_ORIGIN}${stripped || '/'}`;
};

/**
 * Ensure image URLs are absolute HTTPS URLs pointing to public assets under the canonical domain.
 * Properly encodes spaces and symbols in path names.
 */
export const buildAbsoluteImageUrl = (imagePath?: string): string | undefined => {
  if (!imagePath) return undefined;
  if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
    return imagePath;
  }
  const clean = imagePath.startsWith('/') ? imagePath : `/${imagePath}`;
  return `${CANONICAL_ORIGIN}${encodeURI(clean)}`;
};

/**
 * Build Schema.org BreadcrumbList structured data
 */
export function buildBreadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url
    }))
  };
}

/**
 * Canonical Clinic Entity Definition (LocalBusiness / Dentist)
 * Confirmed flagship clinic location: Marathahalli, Bengaluru, Karnataka.
 */
export const CLINIC_ENTITY = {
  '@context': 'https://schema.org',
  '@type': 'Dentist',
  '@id': `${CANONICAL_ORIGIN}/#clinic`,
  name: CLINIC_INFO.name,
  url: `${CANONICAL_ORIGIN}/`,
  logo: `${CANONICAL_ORIGIN}/logo.png`,
  image: `${CANONICAL_ORIGIN}/images/doctor-hero.webp`,
  telephone: `+91${CLINIC_INFO.phone}`,
  email: CLINIC_INFO.email,
  medicalSpecialty: 'Dentistry',
  address: {
    '@type': 'PostalAddress',
    streetAddress: CLINIC_INFO.addressLine,
    addressLocality: CLINIC_INFO.city,
    addressRegion: CLINIC_INFO.state,
    postalCode: CLINIC_INFO.postalCode,
    addressCountry: CLINIC_INFO.countryCode
  },
  priceRange: '$$',
  geo: {
    '@type': 'GeoCoordinates',
    latitude: 12.951433,
    longitude: 77.695865
  },
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday'],
      opens: '08:00',
      closes: '19:00'
    },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: 'Friday',
      opens: '08:00',
      closes: '18:00'
    },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: 'Saturday',
      opens: '09:00',
      closes: '16:00'
    }
  ]
};

export const STATIC_CANONICAL_ROUTES = [
  '/',
  '/about',
  '/services',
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
  '/services/geriatric-dental-care',
  '/blog',
  '/book',
  '/urgent-visit',
  '/privacy-policy',
  '/terms-of-service',
] as const;

/**
 * Public routes eligible for XML sitemap inclusion (excludes private/auth routes like /book)
 */
export const SITEMAP_PUBLIC_ROUTES = STATIC_CANONICAL_ROUTES.filter(route => route !== '/book');

export interface BlogPostInput {
  title: string;
  slug: string;
  metaTitle?: string | null;
  excerpt?: string | null;
  content?: string;
  coverImage?: string | null;
  category?: string | null;
  publishedAt?: string | null;
  updatedAt?: string | null;
  status?: string;
  author?: string | null;
  authorName?: string | null;
  authorId?: string | null;
}

/**
 * Curated SEO metadata (title under 60 chars, description 140-160 chars) for 12 treatments
 */
export const SERVICE_SEO_DATA: Record<string, { title: string; description: string }> = {
  'dental-implants': {
    title: 'Dental Implants in Marathahalli | Kush Dental Clinic',
    description: 'Restore missing teeth with computer-guided dental implants at Kush Dental Clinic in Marathahalli, Bengaluru. Natural look, durability, and specialist care.'
  },
  'smile-design': {
    title: 'Smile Design & Veneers in Bengaluru | Kush Dental Clinic',
    description: 'Transform your smile with digital smile design and custom porcelain veneers at Kush Dental Clinic in Marathahalli, Bengaluru. Personalized cosmetic dentistry.'
  },
  'clear-aligners': {
    title: 'Clear Aligners in Marathahalli | Kush Dental Clinic',
    description: 'Straighten teeth discreetly with custom clear aligners at Kush Dental Clinic in Marathahalli, Bengaluru. Comfortable, wire-free orthodontic care for all ages.'
  },
  'root-canal-treatment': {
    title: 'Root Canal Treatment in Marathahalli | Kush Dental Clinic',
    description: 'Gentle microscopic root canal therapy at Kush Dental Clinic in Marathahalli, Bengaluru. Save your natural tooth with advanced, comfort-focused endodontic care.'
  },
  'crown-and-bridge': {
    title: 'Dental Crowns & Bridges in Bengaluru | Kush Dental Clinic',
    description: 'Durable zirconia crowns and fixed bridges at Kush Dental Clinic in Marathahalli, Bengaluru. Protect damaged teeth and restore natural, full chewing function.'
  },
  'wisdom-tooth-removal': {
    title: 'Wisdom Tooth Removal in Marathahalli | Kush Dental Clinic',
    description: 'Gentle wisdom tooth extractions at Kush Dental Clinic in Marathahalli, Bengaluru. Experienced oral surgeons, comfortable care, and dedicated recovery guidance.'
  },
  'minor-oral-surgery': {
    title: 'Minor Oral Surgery in Bengaluru | Kush Dental Clinic',
    description: 'Precision oral surgical care at Kush Dental Clinic in Marathahalli, Bengaluru. Frenectomy, cyst removal, and biopsy under hospital-grade sterile protocols.'
  },
  'teeth-whitening': {
    title: 'Teeth Whitening in Marathahalli | Kush Dental Clinic',
    description: 'Professional laser teeth whitening at Kush Dental Clinic in Marathahalli, Bengaluru. Safe, dentist-supervised treatment for noticeable enamel brightening.'
  },
  'dental-cavity-restoration': {
    title: 'Dental Cavity Restoration in Bengaluru | Kush Dental Clinic',
    description: 'Tooth-colored composite fillings and restorations at Kush Dental Clinic in Marathahalli, Bengaluru. Mercury-free, biomimetic repair to protect natural teeth.'
  },
  'laser-soft-tissue-treatment': {
    title: 'Laser Soft Tissue Care in Bengaluru | Kush Dental Clinic',
    description: 'Minimally invasive diode laser gum care at Kush Dental Clinic in Marathahalli, Bengaluru. Gentle contouring, gummy smile correction, and periodontal therapy.'
  },
  'diagnostic-opg-and-cbct': {
    title: '3D CBCT & Digital OPG in Bengaluru | Kush Dental Clinic',
    description: 'Low-radiation 3D CBCT imaging and digital panoramic OPG scans at Kush Dental Clinic in Marathahalli, Bengaluru. High-precision diagnostics for safer care.'
  },
  'geriatric-dental-care': {
    title: 'Geriatric Dental Care in Bengaluru | Kush Dental Clinic',
    description: 'Compassionate senior dental care at Kush Dental Clinic in Marathahalli, Bengaluru. Comfortable dentures, dry mouth relief, and gentle, personalized treatment.'
  }
};

/**
 * 1200x630 JPEG social preview images (< 300KB) optimized for WhatsApp, Facebook, LinkedIn, Twitter
 */
export const SERVICE_OG_IMAGE_MAP: Record<string, string> = {
  'dental-implants': '/images/og/og-dental-implants.jpg',
  'smile-design': '/images/og/og-smile-design.jpg',
  'clear-aligners': '/images/og/og-clear-aligners.jpg',
  'root-canal-treatment': '/images/og/og-root-canal.jpg',
  'crown-and-bridge': '/images/og/og-crown-and-bridge.jpg',
  'wisdom-tooth-removal': '/images/og/og-wisdom-tooth.jpg',
  'minor-oral-surgery': '/images/og/og-oral-surgery.jpg',
  'teeth-whitening': '/images/og/og-teeth-whitening.jpg',
  'dental-cavity-restoration': '/images/og/og-dental-cavity.jpg',
  'laser-soft-tissue-treatment': '/images/og/og-laser-treatment.jpg',
  'diagnostic-opg-and-cbct': '/images/og/og-cbct-opg.jpg',
  'geriatric-dental-care': '/images/og/og-geriatric-care.jpg'
};

/**
 * Build route-specific metadata for any static service item
 */
export function getServiceMetadata(service: ServiceItemData): DocumentHeadOptions {
  const seoData = SERVICE_SEO_DATA[service.slug];
  const title = seoData ? seoData.title : `${service.title} in Bengaluru | Kush Dental Clinic`;
  const description = seoData ? seoData.description : service.description;
  const ogImagePath = SERVICE_OG_IMAGE_MAP[service.slug] || service.image;
  const imgMeta = getImageMetadata(ogImagePath);
  const absoluteImg = buildAbsoluteImageUrl(ogImagePath);

  return {
    title,
    description,
    canonicalPath: `/services/${service.slug}`,
    robots: 'index, follow',
    ogTitle: title,
    ogDescription: description,
    ogType: 'website',
    ogImage: ogImagePath,
    ogImageSecureUrl: absoluteImg,
    ogImageType: imgMeta.type,
    ogImageWidth: imgMeta.width,
    ogImageHeight: imgMeta.height,
    ogImageAlt: imgMeta.alt || `${service.title} at Kush Dental Clinic`,
    twitterCard: 'summary_large_image',
    twitterTitle: title,
    twitterDescription: description,
    twitterImage: ogImagePath,
    twitterImageAlt: imgMeta.alt || `${service.title} at Kush Dental Clinic`,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'MedicalProcedure',
        '@id': `${CANONICAL_ORIGIN}/services/${service.slug}#procedure`,
        name: service.title,
        description,
        url: `${CANONICAL_ORIGIN}/services/${service.slug}`,
        image: buildAbsoluteImageUrl(service.image) || absoluteImg,
        howPerformed: service.categoryLabel,
        performer: {
          '@type': 'Dentist',
          '@id': `${CANONICAL_ORIGIN}/#clinic`,
          name: 'Kush Dental Clinic',
          url: `${CANONICAL_ORIGIN}/`
        }
      },
      buildBreadcrumbSchema([
        { name: 'Home', url: `${CANONICAL_ORIGIN}/` },
        { name: 'Services', url: `${CANONICAL_ORIGIN}/services` },
        { name: service.title, url: `${CANONICAL_ORIGIN}/services/${service.slug}` }
      ])
    ]
  };
}

/**
 * Build route-specific metadata for a published blog post
 */
export function getBlogArticleMetadata(post: BlogPostInput): DocumentHeadOptions {
  const rawMetaTitle = post.metaTitle?.trim();
  const title = rawMetaTitle
    ? (rawMetaTitle.toLowerCase().includes('kush dental')
        ? rawMetaTitle
        : `${rawMetaTitle} | Kush Dental Clinic`)
    : `${post.title} | Kush Dental Clinic`;
  const description = post.excerpt || post.title;
  const coverImage = post.coverImage || '/images/og/og-blog.jpg';
  const imgMeta = getImageMetadata(coverImage);
  const absoluteImg = buildAbsoluteImageUrl(coverImage);
  const heroCover = post.coverImage || 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=800&auto=format&fit=crop';
  const heroCoverType = heroCover.endsWith('.webp') ? 'image/webp' : (heroCover.endsWith('.jpg') || heroCover.endsWith('.jpeg')) ? 'image/jpeg' : undefined;

  const authorSchema = post.author?.trim()
    ? {
        '@type': 'Person',
        name: post.author.trim(),
        url: `${CANONICAL_ORIGIN}/about`
      }
    : post.authorName?.trim()
      ? {
          '@type': 'Person',
          name: post.authorName.trim(),
          url: `${CANONICAL_ORIGIN}/about`
        }
      : post.authorId === '43a922eb-9bfb-42c4-96dd-78fda83f72c4'
        ? {
            '@type': 'Person',
            name: 'Dr. Amit Kumar',
            url: `${CANONICAL_ORIGIN}/about`
          }
        : post.authorId === '718bb0b7-39d2-4626-976c-f4a8aa13e3bc'
          ? {
              '@type': 'Organization',
              name: 'Kush Dental Editorial Team',
              url: `${CANONICAL_ORIGIN}/`
            }
          : undefined;

  return {
    title,
    description,
    canonicalPath: `/blog/${post.slug}`,
    robots: 'index, follow',
    ogTitle: title,
    ogDescription: description,
    ogType: 'article',
    ogImage: coverImage,
    ogImageSecureUrl: absoluteImg,
    ogImageType: imgMeta.type,
    ogImageWidth: imgMeta.width,
    ogImageHeight: imgMeta.height,
    ogImageAlt: imgMeta.alt || `${post.title} | Kush Dental Journal`,
    twitterCard: 'summary_large_image',
    twitterTitle: title,
    twitterDescription: description,
    twitterImage: coverImage,
    twitterImageAlt: imgMeta.alt || `${post.title} | Kush Dental Journal`,
    imagePreload: {
      href: heroCover,
      ...(heroCoverType ? { type: heroCoverType } : {}),
      fetchpriority: 'high'
    },
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        '@id': `${CANONICAL_ORIGIN}/blog/${post.slug}#article`,
        headline: post.title,
        description,
        url: `${CANONICAL_ORIGIN}/blog/${post.slug}`,
        image: absoluteImg,
        ...(post.publishedAt ? { datePublished: post.publishedAt } : {}),
        ...(post.updatedAt ? { dateModified: post.updatedAt } : {}),
        ...(authorSchema ? { author: authorSchema } : {}),
        publisher: {
          '@type': 'Dentist',
          '@id': `${CANONICAL_ORIGIN}/#clinic`,
          name: 'Kush Dental Clinic',
          url: `${CANONICAL_ORIGIN}/`
        },
        mainEntityOfPage: `${CANONICAL_ORIGIN}/blog/${post.slug}`
      },
      buildBreadcrumbSchema([
        { name: 'Home', url: `${CANONICAL_ORIGIN}/` },
        { name: 'Dental Journal', url: `${CANONICAL_ORIGIN}/blog` },
        { name: post.title, url: `${CANONICAL_ORIGIN}/blog/${post.slug}` }
      ])
    ]
  };
}

/**
 * Retrieve metadata for any of the canonical static public routes
 */
export function getRouteMetadata(routePath: string): DocumentHeadOptions | undefined {
  const normalized = routePath === '/' ? '/' : routePath.replace(/\/+$/, '');

  switch (normalized) {
    case '/': {
      const imgPath = '/images/og/og-home.jpg';
      const imgMeta = getImageMetadata(imgPath);
      const absoluteImg = buildAbsoluteImageUrl(imgPath);
      return {
        title: 'Dentist in Marathahalli, Bengaluru | Kush Dental Clinic',
        description: 'Precision dentistry, dental implants, and gentle family care at Kush Dental Clinic in Marathahalli, Bengaluru. Experienced dentists and modern diagnostics.',
        canonicalPath: '/',
        robots: 'index, follow',
        ogTitle: 'Dentist in Marathahalli, Bengaluru | Kush Dental Clinic',
        ogDescription: 'Precision dentistry, dental implants, and gentle family care at Kush Dental Clinic in Marathahalli, Bengaluru. Experienced dentists and modern diagnostics.',
        ogType: 'website',
        ogImage: imgPath,
        ogImageSecureUrl: absoluteImg,
        ogImageType: imgMeta.type,
        ogImageWidth: imgMeta.width,
        ogImageHeight: imgMeta.height,
        ogImageAlt: imgMeta.alt,
        twitterCard: 'summary_large_image',
        twitterTitle: 'Dentist in Marathahalli, Bengaluru | Kush Dental Clinic',
        twitterDescription: 'Precision dentistry, dental implants, and gentle family care at Kush Dental Clinic in Marathahalli, Bengaluru. Experienced dentists and modern diagnostics.',
        twitterImage: imgPath,
        twitterImageAlt: imgMeta.alt,
        imagePreload: {
          href: '/images/hero-clinic-bg.webp',
          type: 'image/webp',
          imagesrcset: '/images/hero-clinic-bg-mobile.webp 640w, /images/hero-clinic-bg.webp 1200w',
          imagesizes: '(max-width: 768px) 100vw, 60vw',
          fetchpriority: 'high'
        },
        jsonLd: CLINIC_ENTITY
      };
    }

    case '/about': {
      const imgPath = '/images/og/og-about.jpg';
      const imgMeta = getImageMetadata(imgPath);
      const absoluteImg = buildAbsoluteImageUrl(imgPath);
      return {
        title: 'About Us | Kush Dental Clinic Marathahalli, Bengaluru',
        description: 'Meet the experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru, led by Dr. Amit Kumar. Patient-first care and modern diagnostic technology.',
        canonicalPath: '/about',
        robots: 'index, follow',
        ogTitle: 'About Us | Kush Dental Clinic Marathahalli, Bengaluru',
        ogDescription: 'Meet the experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru, led by Dr. Amit Kumar. Patient-first care and modern diagnostic technology.',
        ogType: 'website',
        ogImage: imgPath,
        ogImageSecureUrl: absoluteImg,
        ogImageType: imgMeta.type,
        ogImageWidth: imgMeta.width,
        ogImageHeight: imgMeta.height,
        ogImageAlt: imgMeta.alt,
        twitterCard: 'summary_large_image',
        twitterTitle: 'About Us | Kush Dental Clinic Marathahalli, Bengaluru',
        twitterDescription: 'Meet the experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru, led by Dr. Amit Kumar. Patient-first care and modern diagnostic technology.',
        twitterImage: imgPath,
        twitterImageAlt: imgMeta.alt,
        imagePreload: {
          href: '/images/doctor-amit-kumar.webp',
          type: 'image/webp',
          fetchpriority: 'high'
        },
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'AboutPage',
            '@id': `${CANONICAL_ORIGIN}/about#webpage`,
            url: `${CANONICAL_ORIGIN}/about`,
            name: 'About Kush Dental Clinic',
            description: 'Meet the experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru, led by Dr. Amit Kumar. Patient-first care and modern diagnostic technology.',
            mainEntity: {
              '@type': 'Dentist',
              '@id': `${CANONICAL_ORIGIN}/#clinic`,
              name: 'Kush Dental Clinic',
              url: `${CANONICAL_ORIGIN}/`
            }
          },
          buildBreadcrumbSchema([
            { name: 'Home', url: `${CANONICAL_ORIGIN}/` },
            { name: 'About Us', url: `${CANONICAL_ORIGIN}/about` }
          ])
        ]
      };
    }

    case '/services': {
      const imgPath = '/images/og/og-services.jpg';
      const imgMeta = getImageMetadata(imgPath);
      const absoluteImg = buildAbsoluteImageUrl(imgPath);
      return {
        title: 'Dental Services & Treatments in Bengaluru | Kush Dental Clinic',
        description: 'Comprehensive dental care at Kush Dental Clinic in Marathahalli, Bengaluru: implants, smile design, clear aligners, root canal therapy, and oral surgery.',
        canonicalPath: '/services',
        robots: 'index, follow',
        ogTitle: 'Dental Services & Treatments in Bengaluru | Kush Dental Clinic',
        ogDescription: 'Comprehensive dental care at Kush Dental Clinic in Marathahalli, Bengaluru: implants, smile design, clear aligners, root canal therapy, and oral surgery.',
        ogType: 'website',
        ogImage: imgPath,
        ogImageSecureUrl: absoluteImg,
        ogImageType: imgMeta.type,
        ogImageWidth: imgMeta.width,
        ogImageHeight: imgMeta.height,
        ogImageAlt: imgMeta.alt,
        twitterCard: 'summary_large_image',
        twitterTitle: 'Dental Services & Treatments in Bengaluru | Kush Dental Clinic',
        twitterDescription: 'Comprehensive dental care at Kush Dental Clinic in Marathahalli, Bengaluru: implants, smile design, clear aligners, root canal therapy, and oral surgery.',
        twitterImage: imgPath,
        twitterImageAlt: imgMeta.alt,
        imagePreload: {
          href: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?q=80&w=1400&auto=format&fit=crop',
          fetchpriority: 'high'
        },
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'MedicalWebPage',
            '@id': `${CANONICAL_ORIGIN}/services#webpage`,
            url: `${CANONICAL_ORIGIN}/services`,
            name: 'Dental Services & Treatments | Kush Dental Clinic',
            description: 'Comprehensive dental care at Kush Dental Clinic in Marathahalli, Bengaluru: implants, smile design, clear aligners, root canal therapy, and oral surgery.',
            about: {
              '@type': 'Dentist',
              '@id': `${CANONICAL_ORIGIN}/#clinic`,
              name: 'Kush Dental Clinic',
              url: `${CANONICAL_ORIGIN}/`
            }
          },
          buildBreadcrumbSchema([
            { name: 'Home', url: `${CANONICAL_ORIGIN}/` },
            { name: 'Services', url: `${CANONICAL_ORIGIN}/services` }
          ])
        ]
      };
    }

    case '/blog': {
      const imgPath = '/images/og/og-blog.jpg';
      const imgMeta = getImageMetadata(imgPath);
      const absoluteImg = buildAbsoluteImageUrl(imgPath);
      return {
        title: 'Dental Journal & Oral Health Insights | Kush Dental Clinic',
        description: 'Read clinical insights, treatment guides, and oral health tips from the experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru.',
        canonicalPath: '/blog',
        robots: 'index, follow',
        ogTitle: 'Dental Journal & Oral Health Insights | Kush Dental Clinic',
        ogDescription: 'Read clinical insights, treatment guides, and oral health tips from the experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru.',
        ogType: 'website',
        ogImage: imgPath,
        ogImageSecureUrl: absoluteImg,
        ogImageType: imgMeta.type,
        ogImageWidth: imgMeta.width,
        ogImageHeight: imgMeta.height,
        ogImageAlt: imgMeta.alt,
        twitterCard: 'summary_large_image',
        twitterTitle: 'Dental Journal & Oral Health Insights | Kush Dental Clinic',
        twitterDescription: 'Read clinical insights, treatment guides, and oral health tips from the experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru.',
        twitterImage: imgPath,
        twitterImageAlt: imgMeta.alt,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            '@id': `${CANONICAL_ORIGIN}/blog#webpage`,
            url: `${CANONICAL_ORIGIN}/blog`,
            name: 'Dental Journal & Oral Health Insights',
            description: 'Read clinical insights, treatment guides, and oral health tips from the experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru.',
            publisher: {
              '@type': 'Dentist',
              '@id': `${CANONICAL_ORIGIN}/#clinic`,
              name: 'Kush Dental Clinic',
              url: `${CANONICAL_ORIGIN}/`
            }
          },
          buildBreadcrumbSchema([
            { name: 'Home', url: `${CANONICAL_ORIGIN}/` },
            { name: 'Dental Journal', url: `${CANONICAL_ORIGIN}/blog` }
          ])
        ]
      };
    }

    case '/book': {
      const imgPath = '/images/og/og-home.jpg';
      const imgMeta = getImageMetadata(imgPath);
      const absoluteImg = buildAbsoluteImageUrl(imgPath);
      return {
        title: 'Book an Appointment | Kush Dental Clinic',
        description: 'Sign in to book an appointment with Dr. Amit Kumar at Kush Dental Clinic in Marathahalli, Bengaluru. Comprehensive dental consultations and gentle patient care.',
        canonicalPath: '/book',
        robots: 'noindex, nofollow',
        ogTitle: 'Book an Appointment | Kush Dental Clinic',
        ogDescription: 'Sign in to book an appointment with Dr. Amit Kumar at Kush Dental Clinic in Marathahalli, Bengaluru. Comprehensive dental consultations and gentle patient care.',
        ogType: 'website',
        ogImage: imgPath,
        ogImageSecureUrl: absoluteImg,
        ogImageType: imgMeta.type,
        ogImageWidth: imgMeta.width,
        ogImageHeight: imgMeta.height,
        ogImageAlt: imgMeta.alt,
        twitterCard: 'summary_large_image',
        twitterTitle: 'Book an Appointment | Kush Dental Clinic',
        twitterDescription: 'Sign in to book an appointment with Dr. Amit Kumar at Kush Dental Clinic in Marathahalli, Bengaluru. Comprehensive dental consultations and gentle patient care.',
        twitterImage: imgPath,
        twitterImageAlt: imgMeta.alt,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'ContactPage',
          '@id': `${CANONICAL_ORIGIN}/book#webpage`,
          url: `${CANONICAL_ORIGIN}/book`,
          name: 'Book an Appointment | Kush Dental Clinic',
          description: 'Sign in to book an appointment with Dr. Amit Kumar at Kush Dental Clinic in Marathahalli, Bengaluru.',
          mainEntity: {
            '@type': 'Dentist',
            '@id': `${CANONICAL_ORIGIN}/#clinic`,
            name: 'Kush Dental Clinic',
            telephone: `+91${CLINIC_INFO.phone}`,
            url: `${CANONICAL_ORIGIN}/`
          }
        }
      };
    }

    case '/urgent-visit': {
      const imgPath = '/images/og/og-urgent.jpg';
      const imgMeta = getImageMetadata(imgPath);
      const absoluteImg = buildAbsoluteImageUrl(imgPath);
      return {
        title: 'Emergency Dentist in Marathahalli | Kush Dental Clinic',
        description: 'Prompt emergency dental care for severe toothache, broken teeth, and trauma at Kush Dental Clinic in Marathahalli, Bengaluru. Same-day urgent relief available.',
        canonicalPath: '/urgent-visit',
        robots: 'index, follow',
        ogTitle: 'Emergency Dentist in Marathahalli | Kush Dental Clinic',
        ogDescription: 'Prompt emergency dental care for severe toothache, broken teeth, and trauma at Kush Dental Clinic in Marathahalli, Bengaluru. Same-day urgent relief available.',
        ogType: 'website',
        ogImage: imgPath,
        ogImageSecureUrl: absoluteImg,
        ogImageType: imgMeta.type,
        ogImageWidth: imgMeta.width,
        ogImageHeight: imgMeta.height,
        ogImageAlt: imgMeta.alt,
        twitterCard: 'summary_large_image',
        twitterTitle: 'Emergency Dentist in Marathahalli | Kush Dental Clinic',
        twitterDescription: 'Prompt emergency dental care for severe toothache, broken teeth, and trauma at Kush Dental Clinic in Marathahalli, Bengaluru. Same-day urgent relief available.',
        twitterImage: imgPath,
        twitterImageAlt: imgMeta.alt,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'ContactPage',
            '@id': `${CANONICAL_ORIGIN}/urgent-visit#webpage`,
            url: `${CANONICAL_ORIGIN}/urgent-visit`,
            name: 'Emergency Dentist in Marathahalli | Kush Dental Clinic',
            description: 'Prompt emergency dental care for severe toothache, broken teeth, and trauma at Kush Dental Clinic in Marathahalli, Bengaluru.',
            mainEntity: {
              '@type': 'Dentist',
              '@id': `${CANONICAL_ORIGIN}/#clinic`,
              name: 'Kush Dental Clinic',
              telephone: `+91${CLINIC_INFO.phone}`,
              url: `${CANONICAL_ORIGIN}/`
            }
          },
          buildBreadcrumbSchema([
            { name: 'Home', url: `${CANONICAL_ORIGIN}/` },
            { name: 'Urgent Visit', url: `${CANONICAL_ORIGIN}/urgent-visit` }
          ])
        ]
      };
    }

    case '/privacy-policy': {
      const imgPath = '/images/og/og-home.jpg';
      const imgMeta = getImageMetadata(imgPath);
      const absoluteImg = buildAbsoluteImageUrl(imgPath);
      return {
        title: 'Patient Privacy Policy | Kush Dental Clinic Bengaluru',
        description: 'Privacy Policy for Kush Dental Clinic in Bengaluru. Learn how we handle your personal data, inquiries, and patient privacy under applicable Indian regulations.',
        canonicalPath: '/privacy-policy',
        robots: 'index, follow',
        ogTitle: 'Patient Privacy Policy | Kush Dental Clinic Bengaluru',
        ogDescription: 'Privacy Policy for Kush Dental Clinic in Bengaluru. Learn how we handle your personal data, inquiries, and patient privacy under applicable Indian regulations.',
        ogType: 'website',
        ogImage: imgPath,
        ogImageSecureUrl: absoluteImg,
        ogImageType: imgMeta.type,
        ogImageWidth: imgMeta.width,
        ogImageHeight: imgMeta.height,
        ogImageAlt: imgMeta.alt,
        twitterCard: 'summary_large_image',
        twitterTitle: 'Patient Privacy Policy | Kush Dental Clinic Bengaluru',
        twitterDescription: 'Privacy Policy for Kush Dental Clinic in Bengaluru. Learn how we handle your personal data, inquiries, and patient privacy under applicable Indian regulations.',
        twitterImage: imgPath,
        twitterImageAlt: imgMeta.alt,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            '@id': `${CANONICAL_ORIGIN}/privacy-policy#webpage`,
            url: `${CANONICAL_ORIGIN}/privacy-policy`,
            name: 'Patient Privacy Policy | Kush Dental Clinic Bengaluru',
            description: 'Privacy Policy for Kush Dental Clinic in Bengaluru.'
          },
          buildBreadcrumbSchema([
            { name: 'Home', url: `${CANONICAL_ORIGIN}/` },
            { name: 'Privacy Policy', url: `${CANONICAL_ORIGIN}/privacy-policy` }
          ])
        ]
      };
    }

    case '/terms-of-service': {
      const imgPath = '/images/og/og-home.jpg';
      const imgMeta = getImageMetadata(imgPath);
      const absoluteImg = buildAbsoluteImageUrl(imgPath);
      return {
        title: 'Website Terms of Service | Kush Dental Clinic Bengaluru',
        description: 'Terms of Service governing the use of the Kush Dental Clinic website, digital services, and treatment inquiry submissions in Bengaluru, Karnataka.',
        canonicalPath: '/terms-of-service',
        robots: 'index, follow',
        ogTitle: 'Website Terms of Service | Kush Dental Clinic Bengaluru',
        ogDescription: 'Terms of Service governing the use of the Kush Dental Clinic website, digital services, and treatment inquiry submissions in Bengaluru, Karnataka.',
        ogType: 'website',
        ogImage: imgPath,
        ogImageSecureUrl: absoluteImg,
        ogImageType: imgMeta.type,
        ogImageWidth: imgMeta.width,
        ogImageHeight: imgMeta.height,
        ogImageAlt: imgMeta.alt,
        twitterCard: 'summary_large_image',
        twitterTitle: 'Website Terms of Service | Kush Dental Clinic Bengaluru',
        twitterDescription: 'Terms of Service governing the use of the Kush Dental Clinic website, digital services, and treatment inquiry submissions in Bengaluru, Karnataka.',
        twitterImage: imgPath,
        twitterImageAlt: imgMeta.alt,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            '@id': `${CANONICAL_ORIGIN}/terms-of-service#webpage`,
            url: `${CANONICAL_ORIGIN}/terms-of-service`,
            name: 'Website Terms of Service | Kush Dental Clinic Bengaluru',
            description: 'Terms of Service governing the use of the Kush Dental Clinic website and digital services in Bengaluru, Karnataka.'
          },
          buildBreadcrumbSchema([
            { name: 'Home', url: `${CANONICAL_ORIGIN}/` },
            { name: 'Terms of Service', url: `${CANONICAL_ORIGIN}/terms-of-service` }
          ])
        ]
      };
    }

    default:
      if (normalized.startsWith('/services/')) {
        const slug = normalized.replace('/services/', '');
        const matchedService = services.find((s) => s.slug === slug);
        if (matchedService) {
          return getServiceMetadata(matchedService);
        }
      }
      return undefined;
  }
}

/**
 * Return a map of all canonical static public routes with their metadata
 */
export function getAllStaticRoutesMetadata(): Map<string, DocumentHeadOptions> {
  const map = new Map<string, DocumentHeadOptions>();
  for (const route of STATIC_CANONICAL_ROUTES) {
    const meta = getRouteMetadata(route);
    if (meta) {
      map.set(route, meta);
    }
  }
  return map;
}
