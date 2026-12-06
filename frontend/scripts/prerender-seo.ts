import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CANONICAL_ORIGIN,
  STATIC_CANONICAL_ROUTES,
  SITEMAP_PUBLIC_ROUTES,
  getRouteMetadata,
  getBlogArticleMetadata,
  buildCanonicalUrl,
  buildAbsoluteImageUrl,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  type DocumentHeadOptions,
  type BlogPostInput
} from '../src/seo/metadataConfig.ts';
import { services } from '../src/data/index.ts';
import { CLINIC_INFO } from '../src/data/clinic.ts';
import { privacyPolicyMarkdown } from '../src/content/privacyPolicy.ts';
import { termsOfServiceMarkdown } from '../src/content/termsOfService.ts';

// Slugs that are permanently redirected to canonical destinations and must never appear in sitemap.xml
export const REDIRECTED_BLOG_SLUGS = new Set<string>([
  'dental-implants-the-ultimate-strategic-playbook-for-2026',
  'live-test-cleaning-783483'
]);

/**
 * Safely escape characters for HTML attributes and content.
 */
export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Robust markdown to clean semantic HTML converter for prerender output.
 */
export function safeMarkdownToHtml(md: string, options?: { stripDuplicateTitle?: string }): string {
  if (!md) return '';
  const lines = md.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const out: string[] = [];
  let inList = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      continue;
    }

    if (rawLine.startsWith('# ') || /^<h1[\s>]/i.test(rawLine)) {
      if (inList) { out.push('</ul>'); inList = false; }
      const text = rawLine.startsWith('# ')
        ? escapeHtml(rawLine.slice(2)).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        : rawLine.replace(/<[^>]+>/g, '').trim();

      if (options?.stripDuplicateTitle) {
        const normH1 = text.toLowerCase().replace(/[^a-z0-9]/g, '');
        const normTitle = options.stripDuplicateTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (normH1 === normTitle || (normTitle.length > 10 && (normH1.includes(normTitle) || normTitle.includes(normH1)))) {
          continue;
        }
      }
      // Demote nested markdown H1 to H2 to guarantee a single canonical H1 per page
      out.push(`<h2>${text}</h2>`);
    } else if (rawLine.startsWith('## ') || /^<h2[\s>]/i.test(rawLine)) {
      if (inList) { out.push('</ul>'); inList = false; }
      const text = rawLine.startsWith('## ')
        ? escapeHtml(rawLine.slice(3)).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        : rawLine.replace(/<[^>]+>/g, '').trim();
      out.push(`<h2>${text}</h2>`);
    } else if (rawLine.startsWith('### ') || /^<h3[\s>]/i.test(rawLine)) {
      if (inList) { out.push('</ul>'); inList = false; }
      const text = rawLine.startsWith('### ')
        ? escapeHtml(rawLine.slice(4)).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        : rawLine.replace(/<[^>]+>/g, '').trim();
      out.push(`<h3>${text}</h3>`);
    } else if (rawLine.startsWith('- ') || rawLine.startsWith('* ')) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      const text = escapeHtml(rawLine.slice(2)).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      out.push(`<li>${text}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      const text = escapeHtml(rawLine).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      out.push(`<p>${text}</p>`);
    }
  }

  if (inList) {
    out.push('</ul>');
  }

  return out.join('\n');
}

/**
 * Universal semantic header rendered inside <div id="root">
 * Accurately reflects current Kush Dental floating pill luxury header (Header.tsx).
 */
export function renderHeader(): string {
  return `
    <header class="w-full pointer-events-none px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-3.5">
      <div class="max-w-[1440px] 2xl:max-w-[1560px] mx-auto pointer-events-auto">
        <div class="relative w-full rounded-full flex items-center justify-between border bg-[#E5DDD0] border-[#CFBFAB] shadow-[0_12px_36px_rgba(20,21,24,0.12),0_2px_8px_rgba(20,21,24,0.06)] py-2.5 sm:py-3 px-3 sm:px-6">
          <div class="flex items-center min-w-0 pr-1 sm:pr-0">
            <a href="/" class="flex items-center gap-2.5" aria-label="Kush Dental Clinic Homepage">
              <span class="font-serif text-lg sm:text-xl font-bold tracking-tight text-[#141518]">Kush Dental <span class="italic text-[#DCA51B]">Clinic</span></span>
            </a>
          </div>
          <nav aria-label="Main navigation" class="hidden lg:flex items-center bg-[#D6CBBA] border border-[#C2B5A2] rounded-full p-1 shadow-inner text-sm">
            <a href="/" class="px-4 py-1.5 rounded-full font-sans text-xs font-bold text-[#141518]">Home</a>
            <a href="/services" class="px-4 py-1.5 rounded-full font-sans text-xs font-medium text-[#423E38] hover:text-[#141518]">Services</a>
            <a href="/about" class="px-4 py-1.5 rounded-full font-sans text-xs font-medium text-[#423E38] hover:text-[#141518]">About Us</a>
            <a href="/blog" class="px-4 py-1.5 rounded-full font-sans text-xs font-medium text-[#423E38] hover:text-[#141518]">Blog</a>
          </nav>
          <div class="flex items-center gap-2.5 shrink-0">
            <a href="/?login=true" class="btn-gold-solid py-2 px-5 text-xs font-bold tracking-wider rounded-full cursor-pointer inline-flex items-center gap-2 bg-[#DCA51B] text-[#141518] shadow-[0_4px_16px_rgba(220,165,27,0.35)]">LOGIN</a>
          </div>
        </div>
      </div>
    </header>`;
}

/**
 * Universal semantic footer rendered inside <div id="root">
 * Accurately reflects current Kush Dental footer (Footer.tsx).
 */
export function renderFooter(): string {
  return `
    <footer class="w-full bg-[#121316] text-white border-t border-white/10 pt-20 pb-12 px-4 sm:px-6 lg:px-12">
      <div class="max-w-[1400px] mx-auto">
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-12 mb-16">
          <div class="lg:col-span-5 flex flex-col justify-between">
            <div>
              <p class="font-serif text-xl sm:text-2xl font-bold text-white mb-3">Kush Dental <span class="italic text-[#DCA51B]">Clinic</span></p>
              <p class="text-zinc-400 text-sm max-w-sm leading-relaxed font-sans mb-8">Gentle dental care, modern treatments, and healthy, confident smiles for the whole family in Marathahalli, Bengaluru.</p>
              <p class="text-xs text-zinc-500">Chief Dental Surgeon: Dr. Amit Kumar (BDS, MDS)</p>
            </div>
            <div class="flex items-center gap-3">
              <a href="https://www.instagram.com/kush_dentalclinic" target="_blank" rel="noopener noreferrer" class="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-zinc-300 hover:text-[#141518] hover:bg-[#DCA51B]" aria-label="Instagram">
                <svg class="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>
              </a>
              <a href="https://wa.me/919341131921" target="_blank" rel="noopener noreferrer" class="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-zinc-300 hover:text-[#141518] hover:bg-[#DCA51B]" aria-label="WhatsApp">
                <svg class="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M12.031 0C5.396 0 .012 5.385.012 12.02c0 2.122.553 4.195 1.603 6.01L0 24l6.115-1.604c1.764.954 3.756 1.458 5.916 1.458 6.635 0 12.02-5.385 12.02-12.02S18.666 0 12.031 0zm0 21.84c-1.785 0-3.535-.48-5.07-1.39l-.364-.216-3.77.99.99-3.676-.237-.378c-.997-1.59-1.524-3.427-1.524-5.312 0-5.518 4.492-10.01 10.01-10.01 5.517 0 10.009 4.492 10.009 10.01s-4.492 10.01-10.009 10.01zm5.495-7.514c-.301-.151-1.785-.882-2.062-.983-.277-.1-.478-.15-.679.151-.2.302-.779.983-.955 1.184-.176.202-.352.227-.653.076-1.566-.788-2.684-1.427-3.69-2.909-.258-.379.258-.352.846-1.53.076-.151.038-.277-.038-.428-.075-.15-.679-1.637-.93-2.241-.244-.59-.492-.51-.679-.52h-.578c-.201 0-.527.076-.804.378-.276.302-1.055 1.032-1.055 2.518 0 1.486 1.08 2.922 1.231 3.123.15.2 2.13 3.254 5.161 4.561 2.052.883 2.825.955 3.864.793 1.155-.181 2.228-.912 2.535-1.794.306-.882.306-1.637.214-1.794-.092-.151-.343-.227-.644-.378z"/></svg>
              </a>
            </div>
          </div>
          <div class="lg:col-span-2">
            <p class="text-xs font-bold uppercase tracking-[0.16em] text-[#DCA51B] mb-6 font-sans">Quick Links</p>
            <ul class="text-sm text-zinc-400 space-y-3 font-sans">
              <li><a href="/" class="hover:text-[#DCA51B]">Home</a></li>
              <li><a href="/services" class="hover:text-[#DCA51B]">Services</a></li>
              <li><a href="/about" class="hover:text-[#DCA51B]">About Us</a></li>
              <li><a href="/blog" class="hover:text-[#DCA51B]">Journal &amp; Blog</a></li>
              <li><a href="/#contact" class="hover:text-[#DCA51B]">Send an Inquiry</a></li>
              <li><a href="/urgent-visit" class="hover:text-[#DCA51B]">Emergency &amp; Urgent Care</a></li>
            </ul>
          </div>
          <div class="lg:col-span-2">
            <p class="text-xs font-bold uppercase tracking-[0.16em] text-[#DCA51B] mb-6 font-sans">Treatments</p>
            <ul class="text-sm text-zinc-400 space-y-3 font-sans">
              <li><a href="/services/dental-implants" class="hover:text-[#DCA51B]">Dental Implants</a></li>
              <li><a href="/services/smile-design" class="hover:text-[#DCA51B]">Smile Design</a></li>
              <li><a href="/services/clear-aligners" class="hover:text-[#DCA51B]">Clear Aligners</a></li>
              <li><a href="/services/root-canal-treatment" class="hover:text-[#DCA51B]">Root Canal Care</a></li>
              <li><a href="/services/crown-and-bridge" class="hover:text-[#DCA51B]">Crown &amp; Bridge</a></li>
              <li><a href="/services" class="text-xs font-semibold text-[#DCA51B] hover:underline pt-1 inline-block">View All 12 Treatments &rarr;</a></li>
            </ul>
          </div>
          <div class="lg:col-span-3">
            <p class="text-xs font-bold uppercase tracking-[0.16em] text-[#DCA51B] mb-6 font-sans">Clinic &amp; Hours</p>
            <address class="text-sm text-zinc-400 not-italic space-y-3 font-sans">
              <p>${escapeHtml(CLINIC_INFO.formattedAddress)}</p>
              <p>Phone: <a href="tel:+919341131921" class="hover:text-[#DCA51B] font-semibold text-white">+91 93411 31921</a></p>
              <p>Email: <a href="mailto:${CLINIC_INFO.email}" class="hover:text-[#DCA51B]">${CLINIC_INFO.email}</a></p>
              <p class="text-xs text-zinc-500 pt-2">Mon-Sat: 10:00 AM - 8:30 PM<br>Sun: 10:00 AM - 1:30 PM</p>
            </address>
          </div>
        </div>
        <div class="border-t border-white/10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 font-sans">
          <p>&copy; 2026 Kush Dental Clinic. All Rights Reserved.</p>
          <div class="flex items-center gap-4">
            <a href="/privacy-policy" class="hover:text-zinc-300">Privacy Policy</a>
            <a href="/terms-of-service" class="hover:text-zinc-300">Terms of Service</a>
          </div>
        </div>
      </div>
    </footer>`;
}

/**
 * Generate authentic, rich semantic HTML body for every public route.
 */
export function generateSemanticBodyHtml(route: string, blogPost?: BlogPostInput, allBlogPosts?: BlogPostInput[]): string {
  const cleanRoute = route.startsWith('/') ? route : `/${route}`;
  let mainContent = '';

  if (cleanRoute === '/') {
    // 1. Homepage (Accurate content matching modern Hero.tsx, AboutSection.tsx, and services)
    const serviceCards = services.map(s => `
      <article class="p-6 bg-white rounded-2xl border border-[#E8E2D5] shadow-xs">
        <span class="text-xs font-bold uppercase tracking-wider text-[#C49216]">${escapeHtml(s.categoryLabel)} • ${s.number}</span>
        <h3 class="font-serif text-xl font-bold text-zinc-900 mt-2 mb-3"><a href="/services/${s.slug}" class="hover:text-[#DCA51B]">${escapeHtml(s.title)}</a></h3>
        <p class="text-zinc-600 text-sm leading-relaxed mb-4">${escapeHtml(s.description)}</p>
        <ul class="text-xs text-zinc-500 space-y-1.5 mb-4">
          ${s.benefits.map(b => `<li>• ${escapeHtml(b)}</li>`).join('\n')}
        </ul>
        <a href="/services/${s.slug}" class="text-xs font-bold text-[#8C5D00] hover:underline inline-flex items-center gap-1">Explore Treatment &rarr;</a>
      </article>
    `).join('\n');

    mainContent = `
      <section class="relative w-full min-h-[560px] lg:min-h-[640px] bg-[#141518] text-white overflow-hidden flex flex-col justify-center px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div class="max-w-[1440px] 2xl:max-w-[1560px] mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center relative z-10">
          <div class="lg:col-span-7 xl:col-span-7 space-y-6 sm:space-y-8">
            <h1 class="font-serif text-4xl sm:text-5xl lg:text-6xl font-normal leading-tight text-white">
              Excellence in Every <span class="italic text-[#DCA51B]">Smile.</span>
            </h1>
            <p class="text-zinc-300 text-base sm:text-lg lg:text-xl font-light leading-relaxed max-w-xl">
              Gentle dental care, modern 3D technology, and natural smiles crafted to last at Kush Dental Clinic in Marathahalli, Bengaluru.
            </p>
            <div class="flex flex-wrap items-center gap-4">
              <a href="/#contact" class="btn-gold-solid inline-flex items-center gap-2 px-8 py-4 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCA51B] text-[#141518]">
                <span>SEND AN INQUIRY</span>
              </a>
              <a href="tel:+919341131921" class="text-xs font-bold text-[#DCA51B] hover:underline">Call +91 93411 31921</a>
            </div>
            <div class="flex items-center gap-2 text-xs text-zinc-400 font-sans">
              <span class="text-[#DCA51B]">★★★★★</span>
              <span class="font-semibold text-white">4.9/5.0</span>
              <span>(850+ Patients)</span>
            </div>
            <div class="grid grid-cols-3 gap-3 sm:gap-4 pt-4 border-t border-white/10 max-w-lg">
              <div class="p-3 sm:p-4 rounded-2xl bg-white/5 border border-white/10">
                <p class="text-lg sm:text-2xl font-bold text-white font-sans">15+</p>
                <p class="text-[11px] sm:text-xs text-zinc-400">Years Mastery</p>
              </div>
              <div class="p-3 sm:p-4 rounded-2xl bg-white/5 border border-white/10">
                <p class="text-lg sm:text-2xl font-bold text-white font-sans">12k+</p>
                <p class="text-[11px] sm:text-xs text-zinc-400">Smiles Restored</p>
              </div>
              <div class="p-3 sm:p-4 rounded-2xl bg-white/5 border border-white/10">
                <p class="text-lg sm:text-2xl font-bold text-white font-sans">100%</p>
                <p class="text-[11px] sm:text-xs text-zinc-400">Gentle Care</p>
              </div>
            </div>
          </div>
          <div class="lg:col-span-5 xl:col-span-5 relative flex justify-center lg:justify-end items-end">
            <div class="relative w-full max-w-[420px] lg:max-w-[500px]">
              <img src="/images/doctor-hero.webp" alt="Dr. Amit Kumar - Chief Dental Surgeon" width="580" height="720" class="w-full h-auto object-contain filter drop-shadow-2xl" loading="eager" fetchpriority="high">
              <div class="absolute bottom-4 left-4 bg-black/60 backdrop-blur-md border border-white/20 rounded-2xl p-3 flex items-center gap-3">
                <div>
                  <p class="text-xs font-bold text-white">Dr. Amit Kumar</p>
                  <p class="text-[10px] text-[#DCA51B]">Chief Dental Surgeon</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="py-16 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <div class="max-w-[1400px] mx-auto">
          <div class="max-w-3xl mb-12">
            <span class="text-xs font-bold uppercase tracking-widest text-[#8C5D00] block mb-2">About Kush Dental Clinic</span>
            <h2 class="font-serif text-3xl sm:text-4xl font-normal text-zinc-900 mb-4">Gentle, Comfort-First Dentistry in Marathahalli</h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-6">
              <div class="p-5 bg-white rounded-2xl border border-[#E8E2D5]">
                <h3 class="font-serif font-bold text-base text-zinc-900 mb-1">Gentle, Comfort-First Care</h3>
                <p class="text-zinc-600 text-xs leading-relaxed">Profound local numbing and whisper-quiet instruments for a calm experience.</p>
              </div>
              <div class="p-5 bg-white rounded-2xl border border-[#E8E2D5]">
                <h3 class="font-serif font-bold text-base text-zinc-900 mb-1">Natural Smile Artistry</h3>
                <p class="text-zinc-600 text-xs leading-relaxed">Preserving natural tooth enamel with custom-matched, lifelike ceramics.</p>
              </div>
              <div class="p-5 bg-white rounded-2xl border border-[#E8E2D5]">
                <h3 class="font-serif font-bold text-base text-zinc-900 mb-1">Hospital-Grade Safety</h3>
                <p class="text-zinc-600 text-xs leading-relaxed">Class-B vacuum autoclave sterilization and single-use consumables.</p>
              </div>
              <div class="p-5 bg-white rounded-2xl border border-[#E8E2D5]">
                <h3 class="font-serif font-bold text-base text-zinc-900 mb-1">Modern 3D Diagnostics</h3>
                <p class="text-zinc-600 text-xs leading-relaxed">Ultra-low radiation 3D CBCT imaging and high-resolution intraoral scanners.</p>
              </div>
            </div>
          </div>

          <div class="mb-16">
            <h2 class="font-serif text-2xl sm:text-3xl font-normal text-zinc-900 mb-6">Our Specialized Dental Treatments</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              ${serviceCards}
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-8 p-8 bg-white rounded-3xl border border-[#E8E2D5]">
            <div>
              <h2 class="font-serif text-2xl font-bold text-zinc-900 mb-3">Modern 3D Diagnostics &amp; Safety</h2>
              <p class="text-zinc-600 text-sm leading-relaxed mb-4">
                Equipped with ultra-low radiation 3D CBCT imaging, digital panoramic OPG, intraoral scanners, and Class-B autoclave sterilizers ensuring complete patient safety and sub-millimeter clinical precision.
              </p>
              <ul class="text-xs text-zinc-600 space-y-2">
                <li>• 3D Cone Beam Computed Tomography (CBCT)</li>
                <li>• Digital Panoramic OPG Radiography</li>
                <li>• Sub-millimeter Computer-Guided Implant Planning</li>
                <li>• Hospital-Grade Class-B Autoclave Sterilization</li>
              </ul>
            </div>
            <div>
              <h2 class="font-serif text-2xl font-bold text-zinc-900 mb-3">Visit Our Clinic in Marathahalli</h2>
              <address class="text-sm text-zinc-600 not-italic leading-relaxed mb-4">
                ${escapeHtml(CLINIC_INFO.formattedAddress)}<br>
                Near Ironhill Restaurant, Kaveri Layout, Marathahalli Village, Bengaluru 560037
              </address>
              <p class="text-sm text-zinc-700 mb-2"><strong>Phone:</strong> <a href="tel:+919341131921" class="text-[#8C5D00] hover:underline">+91 93411 31921</a></p>
              <p class="text-sm text-zinc-700 mb-2"><strong>Email:</strong> <a href="mailto:${CLINIC_INFO.email}" class="text-[#8C5D00] hover:underline">${CLINIC_INFO.email}</a></p>
              <p class="text-xs text-zinc-500"><strong>Hours:</strong> Mon–Sat: 10:00 AM – 8:30 PM | Sun: 10:00 AM – 1:30 PM</p>
            </div>
          </div>
        </div>
      </section>`;

  } else if (cleanRoute === '/about') {
    // 2. About Us (Accurate content matching AboutHero.tsx, AboutStandard.tsx, and AboutMilestones.tsx)
    mainContent = `
      <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <div class="max-w-[1400px] mx-auto">
          <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">
            <a href="/" class="hover:text-[#DCA51B]">Home</a>
            <span>/</span>
            <span class="text-[#8C5D00]" aria-current="page">About Our Practice</span>
          </nav>

          <div class="max-w-4xl mb-12">
            <h1 class="font-serif text-4xl sm:text-5xl lg:text-6xl font-normal text-zinc-900 leading-tight mb-6">
              Modern Dentistry, <span class="italic text-[#8C5D00]">Personalized Care</span>.
            </h1>
            <p class="text-zinc-600 text-lg leading-relaxed font-light mb-8">
              Experienced dentists, gentle care, and modern 3D technology in a welcoming clinic in Marathahalli, Bengaluru.
            </p>
            <div class="flex items-center gap-4">
              <a href="/#contact" class="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCA51B] text-[#141518]">Book a Consultation</a>
              <a href="/services" class="px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider border border-zinc-300 hover:bg-white text-zinc-800">Explore Treatments</a>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-12 pt-8 border-t border-[#E8E2D5]">
            <div class="lg:col-span-7 space-y-6">
              <h2 class="font-serif text-3xl font-bold text-zinc-900">Clinical Leadership &amp; Dr. Amit Kumar</h2>
              <p class="text-zinc-600 text-base leading-relaxed">
                Led by Chief Dental Surgeon Dr. Amit Kumar, Kush Dental Clinic provides comprehensive surgical, restorative, and aesthetic dentistry in Marathahalli, Bengaluru. With over 15 years of dedicated clinical practice, Dr. Kumar combines university academic training with advanced international fellowships.
              </p>
              
              <h3 class="font-serif text-2xl font-bold text-zinc-900 pt-2">Verified Professional Credentials</h3>
              <ul class="space-y-3 text-sm text-zinc-700">
                <li class="p-4 bg-white rounded-xl border border-[#E8E2D5]">
                  <strong>Fellowship in Oral Implantology</strong> — American Academy of Oral Implantology<br>
                  <span class="text-xs text-zinc-500">Board Certified Fellow in 3D computer-guided implantology and surgical bone regeneration.</span>
                </li>
                <li class="p-4 bg-white rounded-xl border border-[#E8E2D5]">
                  <strong>Diplomate in Cosmetic Dentistry</strong> — American Academy of Cosmetic Dentistry<br>
                  <span class="text-xs text-zinc-500">Accredited Diplomate in natural smile design, ceramic veneers, and biomimetic rehabilitation.</span>
                </li>
                <li class="p-4 bg-white rounded-xl border border-[#E8E2D5]">
                  <strong>Master of Dental Surgery (M.D.S.)</strong> — Oral and Maxillofacial Surgery<br>
                  <span class="text-xs text-zinc-500">Specialist postgraduate degree from Vydehi Institute of Dental Sciences, Bengaluru.</span>
                </li>
              </ul>
            </div>
            
            <div class="lg:col-span-5 bg-white p-8 rounded-3xl border border-[#E8E2D5] space-y-6">
              <h3 class="font-serif text-xl font-bold text-zinc-900">Professional Milestones</h3>
              <ol class="space-y-4 text-xs sm:text-sm text-zinc-600">
                <li class="border-b border-[#E8E2D5] pb-3">
                  <span class="font-bold text-[#8C5D00] block text-base">2002</span>
                  <strong>Graduation (BDS)</strong> — Completed Bachelor of Dental Surgery from KLE Dental College, Bengaluru.
                </li>
                <li class="border-b border-[#E8E2D5] pb-3">
                  <span class="font-bold text-[#8C5D00] block text-base">2003</span>
                  <strong>Active Clinical Practice</strong> — Commenced active clinical practice delivering patient-centered dental care.
                </li>
                <li class="border-b border-[#E8E2D5] pb-3">
                  <span class="font-bold text-[#8C5D00] block text-base">2015</span>
                  <strong>Post Graduate (MDS)</strong> — MDS in Oral &amp; Maxillofacial Surgery from Vydehi Dental College.
                </li>
                <li class="border-b border-[#E8E2D5] pb-3">
                  <span class="font-bold text-[#8C5D00] block text-base">2015</span>
                  <strong>Certified Implantologist</strong> — Advanced surgical and computer-guided implantology certification.
                </li>
                <li class="border-b border-[#E8E2D5] pb-3">
                  <span class="font-bold text-[#8C5D00] block text-base">2016</span>
                  <strong>Laser Surgery</strong> — Integrated minimally invasive dental laser surgical protocols.
                </li>
                <li>
                  <span class="font-bold text-[#8C5D00] block text-base">2018</span>
                  <strong>Hair Transplant &amp; Aesthetics</strong> — Advanced clinical training and surgical practice in hair transplantation.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </section>`;

  } else if (cleanRoute === '/services') {
    // 3. Services Index
    const serviceList = services.map(s => `
      <article class="p-8 bg-white rounded-3xl border border-[#E8E2D5] shadow-xs flex flex-col justify-between">
        <div>
          <span class="text-xs font-bold uppercase tracking-wider text-[#C49216] block mb-2">${escapeHtml(s.categoryLabel)} • Treatment ${s.number}</span>
          <h3 class="font-serif text-2xl font-bold text-zinc-900 mb-3"><a href="/services/${s.slug}" class="hover:text-[#DCA51B]">${escapeHtml(s.title)}</a></h3>
          <p class="text-zinc-600 text-sm leading-relaxed mb-6">${escapeHtml(s.description)}</p>
          <h4 class="text-xs font-bold uppercase tracking-wider text-zinc-700 mb-2">Key Clinical Highlights:</h4>
          <ul class="text-xs text-zinc-500 space-y-1.5 mb-6">
            ${s.benefits.map(b => `<li>• ${escapeHtml(b)}</li>`).join('\n')}
          </ul>
        </div>
        <div class="pt-4 border-t border-[#E8E2D5] flex items-center justify-between">
          <span class="text-xs text-zinc-500">Duration: <strong>${escapeHtml(s.duration)}</strong></span>
          <a href="/services/${s.slug}" class="text-xs font-bold text-[#8C5D00] hover:underline">Explore Treatment &rarr;</a>
        </div>
      </article>
    `).join('\n');

    mainContent = `
      <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <div class="max-w-[1400px] mx-auto">
          <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">
            <a href="/" class="hover:text-[#DCA51B]">Home</a>
            <span>/</span>
            <span class="text-[#8C5D00]" aria-current="page">Services</span>
          </nav>

          <div class="max-w-4xl mb-12">
            <h1 class="font-serif text-4xl sm:text-5xl lg:text-6xl font-normal text-zinc-900 leading-tight mb-6">
              Artistry in Dentistry. <span class="italic text-[#8C5D00]">Precision in Care</span>.
            </h1>
            <p class="text-zinc-600 text-lg leading-relaxed font-light">
              Gentle dental checkups, cosmetic smile makeovers, and advanced care in a calm, modern clinic in Marathahalli, Bengaluru.
            </p>
          </div>

          <div class="mb-16">
            <h2 class="font-serif text-3xl font-bold text-zinc-900 mb-8">All 12 Clinical Treatments &amp; Dental Procedures</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              ${serviceList}
            </div>
          </div>

          <div class="p-8 sm:p-12 bg-[#FCFBF8] rounded-3xl border border-[#E8E2D5] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <h2 class="font-serif text-2xl font-bold text-zinc-900 mb-2">Need Urgent Dental Care in Marathahalli?</h2>
              <p class="text-zinc-600 text-sm leading-relaxed max-w-xl">
                We offer same-day urgent care appointments for severe toothaches, broken teeth, trauma, and dental infections.
              </p>
            </div>
            <div class="flex items-center gap-4">
              <a href="/urgent-visit" class="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCA51B] text-[#141518]">Request Urgent Visit</a>
              <a href="tel:+919341131921" class="text-xs font-bold text-[#8C5D00] hover:underline">Call +91 93411 31921</a>
            </div>
          </div>
        </div>
      </section>`;

  } else if (cleanRoute.startsWith('/services/')) {
    // 4. Service Detail
    const serviceSlug = cleanRoute.replace('/services/', '').replace(/\/+$/, '');
    const service = services.find(s => s.slug === serviceSlug);

    if (service) {
      const related = services
        .filter(s => s.slug !== service.slug)
        .slice(0, 3)
        .map(s => `
          <div class="p-6 bg-white rounded-2xl border border-[#E8E2D5]">
            <span class="text-[11px] font-bold uppercase tracking-wider text-[#C49216] block mb-1">${escapeHtml(s.categoryLabel)}</span>
            <h3 class="font-serif text-lg font-bold text-zinc-900 mb-2"><a href="/services/${s.slug}" class="hover:text-[#DCA51B]">${escapeHtml(s.title)}</a></h3>
            <p class="text-zinc-600 text-xs leading-relaxed mb-4">${escapeHtml(s.description)}</p>
            <a href="/services/${s.slug}" class="text-xs font-bold text-[#8C5D00] hover:underline">View Treatment &rarr;</a>
          </div>
        `).join('\n');

      mainContent = `
        <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
          <div class="max-w-[1400px] mx-auto">
            <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">
              <a href="/" class="hover:text-[#DCA51B]">Home</a>
              <span>/</span>
              <a href="/services" class="hover:text-[#DCA51B]">Services</a>
              <span>/</span>
              <span class="text-[#8C5D00]" aria-current="page">${escapeHtml(service.title)}</span>
            </nav>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start mb-16">
              <div class="lg:col-span-8 space-y-6">
                <span class="text-xs font-bold uppercase tracking-wider text-[#C49216] block">${escapeHtml(service.categoryLabel)} • Treatment ${service.number}</span>
                <h1 class="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold text-zinc-900 leading-tight">
                  ${escapeHtml(service.title)}
                </h1>
                <p class="text-zinc-600 text-lg font-light leading-relaxed">
                  ${escapeHtml(service.description)}
                </p>

                <h2 class="font-serif text-2xl font-bold text-zinc-900 pt-6">Clinical Benefits &amp; Treatment Highlights</h2>
                <ul class="text-sm text-zinc-600 space-y-3">
                  ${service.benefits.map(b => `<li class="flex items-start gap-2"><span>✓</span> <span>${escapeHtml(b)}</span></li>`).join('\n')}
                </ul>

                <h2 class="font-serif text-2xl font-bold text-zinc-900 pt-6">Treatment Protocol &amp; Care Details</h2>
                <p class="text-zinc-600 text-sm leading-relaxed">
                  Every ${escapeHtml(service.title.toLowerCase())} procedure at Kush Dental Clinic in Marathahalli, Bengaluru is performed using computerized diagnostic planning, gentle local anesthesia, and high-magnification clinical visualization to ensure patient comfort and lasting oral health.
                </p>

                <div class="pt-6 flex flex-wrap items-center gap-4">
                  <a href="/#contact" class="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCA51B] text-[#141518]">Book Consultation</a>
                  <a href="/services" class="px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider border border-zinc-300 text-zinc-800 hover:bg-white">All Treatments</a>
                  <a href="tel:+919341131921" class="text-xs font-bold text-[#8C5D00] hover:underline">Call +91 93411 31921</a>
                </div>
              </div>

              <div class="lg:col-span-4 bg-white p-8 rounded-3xl border border-[#E8E2D5] space-y-6">
                <h3 class="font-serif text-lg font-bold text-zinc-900">Treatment Overview</h3>
                <dl class="space-y-4 text-xs sm:text-sm font-sans">
                  <div class="flex justify-between py-2 border-b border-[#E8E2D5]">
                    <dt class="text-zinc-500">Classification</dt>
                    <dd class="font-bold text-zinc-900">${escapeHtml(service.category)}</dd>
                  </div>
                  <div class="flex justify-between py-2 border-b border-[#E8E2D5]">
                    <dt class="text-zinc-500">Estimated Duration</dt>
                    <dd class="font-bold text-zinc-900">${escapeHtml(service.duration)}</dd>
                  </div>
                  <div class="py-2 border-b border-[#E8E2D5]">
                    <dt class="text-zinc-500 mb-1">Clinical Tags</dt>
                    <dd class="font-medium text-zinc-800">${escapeHtml(service.tags.join(', '))}</dd>
                  </div>
                  <div class="py-2">
                    <dt class="text-zinc-500 mb-1">Location</dt>
                    <dd class="font-medium text-zinc-800">Marathahalli Clinic, Bengaluru</dd>
                  </div>
                </dl>
              </div>
            </div>

            <div class="pt-12 border-t border-[#E8E2D5]">
              <h2 class="font-serif text-2xl font-bold text-zinc-900 mb-6">Related Clinical Treatments</h2>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
                ${related}
              </div>
            </div>
          </div>
        </section>`;
    } else {
      mainContent = `
        <section class="py-24 bg-[#FAF7F2] text-zinc-900 px-4 text-center">
          <h1 class="font-serif text-4xl font-bold mb-4">Treatment Not Found</h1>
          <p class="text-zinc-600 mb-8">The requested treatment procedure could not be located in our clinical catalog.</p>
          <a href="/services" class="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCA51B] text-[#141518]">View All Treatments</a>
        </section>`;
    }

  } else if (cleanRoute === '/blog') {
    // 5. Blog Index
    let articlesMarkup = '';
    if (allBlogPosts && allBlogPosts.length > 0) {
      articlesMarkup = allBlogPosts.map(post => `
        <article class="p-6 bg-white rounded-3xl border border-[#E8E2D5] shadow-xs">
          <span class="text-xs font-bold uppercase tracking-wider text-[#8C5D00] block mb-2">${escapeHtml(post.category || 'Article')}</span>
          <h3 class="font-serif text-xl font-bold text-zinc-900 mb-3"><a href="/blog/${escapeHtml(post.slug)}" class="hover:text-[#DCA51B]">${escapeHtml(post.title)}</a></h3>
          <p class="text-zinc-600 text-sm leading-relaxed mb-4">${escapeHtml(post.excerpt || '')}</p>
          <a href="/blog/${escapeHtml(post.slug)}" class="text-xs font-bold text-[#8C5D00] hover:underline">Read Article &rarr;</a>
        </article>
      `).join('\n');
    } else {
      articlesMarkup = `
        <article class="p-6 bg-white rounded-3xl border border-[#E8E2D5] shadow-xs">
          <span class="text-xs font-bold uppercase tracking-wider text-[#8C5D00] block mb-2">Preventive Care</span>
          <h3 class="font-serif text-xl font-bold text-zinc-900 mb-3"><a href="/blog/the-clinical-importance-of-professional-teeth-cleaning" class="hover:text-[#DCA51B]">The Clinical Importance of Professional Teeth Cleaning: Beyond the Surface</a></h3>
          <p class="text-zinc-600 text-sm leading-relaxed mb-4">Why regular clinical scaling and polishing prevents deep periodontal disease, enamel damage, and systemic inflammation.</p>
          <a href="/blog/the-clinical-importance-of-professional-teeth-cleaning" class="text-xs font-bold text-[#8C5D00] hover:underline">Read Article &rarr;</a>
        </article>
        <article class="p-6 bg-white rounded-3xl border border-[#E8E2D5] shadow-xs">
          <span class="text-xs font-bold uppercase tracking-wider text-[#8C5D00] block mb-2">Endodontics</span>
          <h3 class="font-serif text-xl font-bold text-zinc-900 mb-3"><a href="/blog/root-canal-therapy-preserving-your-natural-smile-at-kush-dental-i84f" class="hover:text-[#DCA51B]">Root Canal Therapy: Preserving Your Natural Smile at Kush Dental</a></h3>
          <p class="text-zinc-600 text-sm leading-relaxed mb-4">A gentle, comfort-first guide to modern rotary endodontics, pain relief, and natural tooth preservation.</p>
          <a href="/blog/root-canal-therapy-preserving-your-natural-smile-at-kush-dental-i84f" class="text-xs font-bold text-[#8C5D00] hover:underline">Read Article &rarr;</a>
        </article>`;
    }

    mainContent = `
      <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <div class="max-w-[1400px] mx-auto">
          <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">
            <a href="/" class="hover:text-[#DCA51B]">Home</a>
            <span>/</span>
            <span class="text-[#8C5D00]" aria-current="page">Blog</span>
          </nav>

          <div class="max-w-4xl mb-12">
            <h1 class="font-serif text-4xl sm:text-5xl lg:text-6xl font-normal text-zinc-900 leading-tight mb-6">
              Dental Health &amp; <span class="italic text-[#8C5D00]">Smile Care Guides</span>.
            </h1>
            <p class="text-zinc-600 text-lg leading-relaxed font-light mb-8">
              Clear dental advice, treatment guides, and simple oral health tips from our experienced dental team at Kush Dental Clinic in Marathahalli, Bengaluru.
            </p>
          </div>

          <div class="space-y-8">
            <h2 class="font-serif text-3xl font-bold text-zinc-900">Featured Dental Articles &amp; Clinical Guides</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              ${articlesMarkup}
            </div>
          </div>
        </div>
      </section>`;

  } else if (cleanRoute.startsWith('/blog/') && blogPost) {
    // 6. Blog Article Detail
    const dateFormatted = blogPost.publishedAt ? new Date(blogPost.publishedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
    const authorName = blogPost.authorName || blogPost.author || 'Dr. Amit Kumar';
    const contentHtml = safeMarkdownToHtml(blogPost.content || blogPost.excerpt || '', { stripDuplicateTitle: blogPost.title });

    mainContent = `
      <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <article class="max-w-4xl mx-auto">
          <div class="mb-6 sm:mb-8">
            <a href="/blog" class="inline-flex items-center gap-2 text-[#141518] hover:text-[#DCA51B] font-medium text-xs sm:text-sm transition-colors font-sans">
              &larr; Back to Blog
            </a>
          </div>

          <header class="mb-8">
            <h1 class="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold text-zinc-900 leading-tight mb-4">
              ${escapeHtml(blogPost.title)}
            </h1>
            <div class="flex items-center gap-4 text-xs sm:text-sm text-zinc-500 font-sans border-b border-[#E8E2D5] pb-4">
              ${dateFormatted ? `<span>Published on <time>${escapeHtml(dateFormatted)}</time></span><span>•</span>` : ''}
              <span>By <strong>${escapeHtml(authorName)}</strong></span>
              <span>•</span>
              <span>Kush Dental Clinic, Marathahalli</span>
            </div>
          </header>

          ${blogPost.excerpt ? `<div class="text-lg text-zinc-600 font-sans leading-relaxed mb-8 font-light italic">${escapeHtml(blogPost.excerpt)}</div>` : ''}

          <div class="prose max-w-none text-zinc-800 font-sans leading-relaxed space-y-4">
            ${contentHtml}
          </div>

          <section class="mt-12 p-8 bg-white border border-[#E8E2D5] rounded-3xl shadow-xs">
            <h2 class="font-serif text-2xl font-bold text-zinc-900 mb-3">Consult with Our Dental Specialists</h2>
            <p class="text-zinc-600 font-sans text-sm sm:text-base leading-relaxed mb-6">
              Have questions about this treatment or your oral health? Kush Dental Clinic in Marathahalli, Bengaluru provides comprehensive clinical evaluations, personalized treatment plans, and gentle family dental care.
            </p>
            <div class="flex flex-wrap items-center gap-4">
              <a href="/#contact" class="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCA51B] text-[#141518]">
                Schedule a Consultation
              </a>
              <a href="tel:+919341131921" class="px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider border border-zinc-300 text-zinc-800 hover:bg-zinc-50">
                Call +91 93411 31921
              </a>
            </div>
          </section>
        </article>
      </section>`;

  } else if (cleanRoute === '/urgent-visit') {
    // 7. Urgent Visit
    mainContent = `
      <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <div class="max-w-3xl mx-auto">
          <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">
            <a href="/" class="hover:text-[#DCA51B]">Home</a>
            <span>/</span>
            <span class="text-[#8C5D00]" aria-current="page">Urgent Dental Visit</span>
          </nav>

          <h1 class="font-serif text-4xl sm:text-5xl font-normal text-zinc-900 leading-tight mb-4">
            Urgent Dental Visit &amp; Emergency Care
          </h1>
          <p class="text-zinc-600 text-base leading-relaxed mb-8 font-light">
            If you are experiencing severe dental pain, a broken tooth, facial swelling, or dental trauma in Marathahalli, Bengaluru, our emergency care team is ready to help you.
          </p>

          <div class="p-6 bg-rose-50 border border-rose-200 rounded-2xl mb-8">
            <h2 class="text-rose-900 font-bold text-base mb-2">Immediate Emergency Hotline</h2>
            <p class="text-rose-700 text-sm mb-3">Call our clinic immediately for same-day triage and urgent relief:</p>
            <a href="tel:+919341131921" class="text-lg font-bold text-rose-800 hover:underline">+91 93411 31921</a>
          </div>

          <div class="bg-white p-8 rounded-3xl border border-[#E8E2D5] space-y-6">
            <h2 class="font-serif text-2xl font-bold text-zinc-900">Common Dental Emergencies We Treat</h2>
            <ul class="text-sm text-zinc-600 space-y-3">
              <li><strong>Severe Toothache:</strong> Intense throbbing pain, sensitivity to hot/cold, or infection.</li>
              <li><strong>Knocked-Out (Avulsed) Tooth:</strong> Immediate action within 60 minutes can save the natural tooth.</li>
              <li><strong>Broken or Chipped Tooth:</strong> Crown fracture requiring restoration or composite repair.</li>
              <li><strong>Facial Swelling or Abscess:</strong> Potential serious bacterial infection requiring immediate antibiotic and drainage care.</li>
              <li><strong>Lost Filling or Crown:</strong> Exposed dentin causing pain or sharp edges.</li>
            </ul>
            <div class="pt-4 border-t border-[#E8E2D5]">
              <p class="text-xs text-zinc-500">Clinic Address: 1st Floor, 522, near Ironhill Restaurant, Kaveri Layout, Marathahalli Village, Bengaluru 560037</p>
            </div>
          </div>
        </div>
      </section>`;

  } else if (cleanRoute === '/privacy-policy') {
    // 8. Privacy Policy
    const legalHtml = safeMarkdownToHtml(privacyPolicyMarkdown);
    mainContent = `
      <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <article class="max-w-4xl mx-auto bg-white p-8 sm:p-12 rounded-3xl border border-[#E8E2D5] shadow-xs">
          <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-sans text-zinc-500">
            <a href="/" class="hover:text-[#DCA51B]">Home</a>
            <span>/</span>
            <span class="text-zinc-800 font-medium" aria-current="page">Privacy Policy</span>
          </nav>
          <div class="prose max-w-none text-zinc-800 space-y-4">
            ${legalHtml}
          </div>
        </article>
      </section>`;

  } else if (cleanRoute === '/terms-of-service') {
    // 9. Terms of Service
    const legalHtml = safeMarkdownToHtml(termsOfServiceMarkdown);
    mainContent = `
      <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <article class="max-w-4xl mx-auto bg-white p-8 sm:p-12 rounded-3xl border border-[#E8E2D5] shadow-xs">
          <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-sans text-zinc-500">
            <a href="/" class="hover:text-[#DCA51B]">Home</a>
            <span>/</span>
            <span class="text-zinc-800 font-medium" aria-current="page">Terms of Service</span>
          </nav>
          <div class="prose max-w-none text-zinc-800 space-y-4">
            ${legalHtml}
          </div>
        </article>
      </section>`;

  } else if (cleanRoute === '/book') {
    // 10. Booking Page Shell
    mainContent = `
      <section class="py-16 sm:py-24 bg-[#FAF7F2] text-zinc-900 px-4 sm:px-8 border-b border-[#E8E2D5]">
        <div class="max-w-3xl mx-auto">
          <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">
            <a href="/" class="hover:text-[#DCA51B]">Home</a>
            <span>/</span>
            <span class="text-[#8C5D00]" aria-current="page">Book Consultation</span>
          </nav>
          <h1 class="font-serif text-3xl sm:text-4xl font-bold text-zinc-900 mb-4">Book an Appointment at Kush Dental Clinic</h1>
          <p class="text-zinc-600 text-base leading-relaxed mb-8">
            Schedule your personalized dental consultation or treatment with Dr. Amit Kumar and our specialist team in Marathahalli, Bengaluru.
          </p>
          <div class="p-8 bg-white rounded-3xl border border-[#E8E2D5] space-y-4">
            <h2 class="font-serif text-xl font-bold text-zinc-900">Patient Appointment Portal</h2>
            <p class="text-zinc-600 text-sm leading-relaxed">
              To request or confirm your appointment, please use our online consultation form or call reception directly.
            </p>
            <div class="pt-4 flex items-center gap-4">
              <a href="/#contact" class="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCA51B] text-[#141518]">Send Inquiry</a>
              <a href="tel:+919341131921" class="text-xs font-bold text-[#8C5D00] hover:underline">Call +91 93411 31921</a>
            </div>
          </div>
        </div>
      </section>`;

  } else {
    // 11. 404 Page Not Found
    mainContent = `
      <section class="py-24 bg-[#FAF7F2] text-zinc-900 px-4 text-center">
        <h1 class="font-serif text-4xl sm:text-5xl font-bold text-zinc-900 mb-4">Page Not Found | 404</h1>
        <p class="text-zinc-600 text-base mb-8 max-w-md mx-auto">The page you are looking for does not exist or has been moved.</p>
        <div class="flex items-center justify-center gap-4">
          <a href="/" class="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCA51B] text-[#141518]">Return to Home</a>
          <a href="/services" class="px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider border border-zinc-300 text-zinc-800 hover:bg-white">Browse All Treatments</a>
        </div>
      </section>`;
  }

  return `
    <a href="#main-content" class="sr-only focus:not-sr-only">Skip to content</a>
    ${renderHeader()}
    <main id="main-content" class="w-full flex-grow flex flex-col">
      ${mainContent}
    </main>
    ${renderFooter()}`;
}

/**
 * Injects or updates route-specific SEO metadata and semantic body HTML into an existing HTML template string.
 * This function is idempotent: re-running it replaces existing tags in-place without duplicating them.
 */
export function injectMetadataIntoHtml(
  templateHtml: string,
  options: DocumentHeadOptions,
  bodyHtml?: string
): string {
  let html = templateHtml;

  const title = options.title || DEFAULT_TITLE;
  const description = options.description || DEFAULT_DESCRIPTION;
  const robots = options.robots || 'index, follow';
  const canonicalUrl = buildCanonicalUrl(options.canonicalPath);
  const ogTitle = options.ogTitle || title;
  const ogDescription = options.ogDescription || description;
  const ogType = options.ogType || 'website';
  const ogUrl = canonicalUrl;
  const rawOgImage = options.ogImage || '/images/og/og-home.jpg';
  const ogImage = buildAbsoluteImageUrl(rawOgImage) || `${CANONICAL_ORIGIN}/images/og/og-home.jpg`;
  const ogImageSecureUrl = options.ogImageSecureUrl || (ogImage.startsWith('https://') ? ogImage : undefined);
  const ogImageType = options.ogImageType || 'image/jpeg';
  const ogImageWidth = options.ogImageWidth || 1200;
  const ogImageHeight = options.ogImageHeight || 630;
  const ogImageAlt = options.ogImageAlt || ogTitle || title;

  const twitterCard = options.twitterCard || 'summary_large_image';
  const twitterTitle = options.twitterTitle || ogTitle;
  const twitterDescription = options.twitterDescription || ogDescription;
  const rawTwitterImage = options.twitterImage || rawOgImage;
  const twitterImage = buildAbsoluteImageUrl(rawTwitterImage) || ogImage;
  const twitterImageAlt = options.twitterImageAlt || ogImageAlt;

  // 1. Title tag
  const titleTag = `<title>${escapeHtml(title)}</title>`;
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, titleTag);
  } else {
    html = html.replace('</head>', `  ${titleTag}\n</head>`);
  }

  // 2. Meta description
  const descTag = `<meta name="description" content="${escapeHtml(description)}" />`;
  if (/<meta\s+[^>]*name=["']description["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*name=["']description["'][^>]*\/?>/i, descTag);
  } else {
    html = html.replace('</head>', `  ${descTag}\n</head>`);
  }

  // 3. Robots directive
  const robotsTag = `<meta name="robots" content="${escapeHtml(robots)}" />`;
  if (/<meta\s+[^>]*name=["']robots["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*name=["']robots["'][^>]*\/?>/i, robotsTag);
  } else {
    if (/<meta\s+[^>]*name=["']description["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/(<meta\s+[^>]*name=["']description["'][^>]*\/?>)/i, `$1\n  ${robotsTag}`);
    } else {
      html = html.replace('</head>', `  ${robotsTag}\n</head>`);
    }
  }

  // 4. Canonical link
  const canonicalTag = `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`;
  if (/<link\s+[^>]*rel=["']canonical["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*\/?>/i, canonicalTag);
  } else {
    if (/<meta\s+[^>]*name=["']robots["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/(<meta\s+[^>]*name=["']robots["'][^>]*\/?>)/i, `$1\n  ${canonicalTag}`);
    } else if (/<meta\s+[^>]*name=["']description["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/(<meta\s+[^>]*name=["']description["'][^>]*\/?>)/i, `$1\n  ${canonicalTag}`);
    } else {
      html = html.replace('</head>', `  ${canonicalTag}\n</head>`);
    }
  }

  // 5. Open Graph Tags
  const ogTitleTag = `<meta property="og:title" content="${escapeHtml(ogTitle)}" />`;
  if (/<meta\s+[^>]*property=["']og:title["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*property=["']og:title["'][^>]*\/?>/i, ogTitleTag);
  } else {
    html = html.replace('</head>', `  ${ogTitleTag}\n</head>`);
  }

  const ogDescTag = `<meta property="og:description" content="${escapeHtml(ogDescription)}" />`;
  if (/<meta\s+[^>]*property=["']og:description["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*property=["']og:description["'][^>]*\/?>/i, ogDescTag);
  } else {
    html = html.replace('</head>', `  ${ogDescTag}\n</head>`);
  }

  const ogTypeTag = `<meta property="og:type" content="${escapeHtml(ogType)}" />`;
  if (/<meta\s+[^>]*property=["']og:type["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*property=["']og:type["'][^>]*\/?>/i, ogTypeTag);
  } else {
    html = html.replace('</head>', `  ${ogTypeTag}\n</head>`);
  }

  const ogUrlTag = `<meta property="og:url" content="${escapeHtml(ogUrl)}" />`;
  if (/<meta\s+[^>]*property=["']og:url["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*property=["']og:url["'][^>]*\/?>/i, ogUrlTag);
  } else {
    if (/<meta\s+[^>]*property=["']og:type["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/(<meta\s+[^>]*property=["']og:type["'][^>]*\/?>)/i, `$1\n  ${ogUrlTag}`);
    } else {
      html = html.replace('</head>', `  ${ogUrlTag}\n</head>`);
    }
  }

  const ogSiteTag = `<meta property="og:site_name" content="Kush Dental Clinic" />`;
  if (/<meta\s+[^>]*property=["']og:site_name["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*property=["']og:site_name["'][^>]*\/?>/i, ogSiteTag);
  } else {
    html = html.replace('</head>', `  ${ogSiteTag}\n</head>`);
  }

  const ogImgTag = `<meta property="og:image" content="${escapeHtml(ogImage)}" />`;
  if (/<meta\s+[^>]*property=["']og:image["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*property=["']og:image["'][^>]*\/?>/i, ogImgTag);
  } else {
    html = html.replace('</head>', `  ${ogImgTag}\n</head>`);
  }

  if (ogImageSecureUrl) {
    const ogImgSecTag = `<meta property="og:image:secure_url" content="${escapeHtml(ogImageSecureUrl)}" />`;
    if (/<meta\s+[^>]*property=["']og:image:secure_url["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/<meta\s+[^>]*property=["']og:image:secure_url["'][^>]*\/?>/i, ogImgSecTag);
    } else {
      html = html.replace(/(<meta\s+[^>]*property=["']og:image["'][^>]*\/?>)/i, `$1\n  ${ogImgSecTag}`);
    }
  }

  if (ogImageType) {
    const ogImgTypeTag = `<meta property="og:image:type" content="${escapeHtml(ogImageType)}" />`;
    if (/<meta\s+[^>]*property=["']og:image:type["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/<meta\s+[^>]*property=["']og:image:type["'][^>]*\/?>/i, ogImgTypeTag);
    } else {
      html = html.replace(/(<meta\s+[^>]*property=["']og:image(?::secure_url)?["'][^>]*\/?>)/i, `$1\n  ${ogImgTypeTag}`);
    }
  }

  if (ogImageWidth) {
    const ogImgWidthTag = `<meta property="og:image:width" content="${escapeHtml(String(ogImageWidth))}" />`;
    if (/<meta\s+[^>]*property=["']og:image:width["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/<meta\s+[^>]*property=["']og:image:width["'][^>]*\/?>/i, ogImgWidthTag);
    } else {
      html = html.replace(/(<meta\s+[^>]*property=["']og:image(?::type)?["'][^>]*\/?>)/i, `$1\n  ${ogImgWidthTag}`);
    }
  }

  if (ogImageHeight) {
    const ogImgHeightTag = `<meta property="og:image:height" content="${escapeHtml(String(ogImageHeight))}" />`;
    if (/<meta\s+[^>]*property=["']og:image:height["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/<meta\s+[^>]*property=["']og:image:height["'][^>]*\/?>/i, ogImgHeightTag);
    } else {
      html = html.replace(/(<meta\s+[^>]*property=["']og:image(?::width)?["'][^>]*\/?>)/i, `$1\n  ${ogImgHeightTag}`);
    }
  }

  if (ogImageAlt) {
    const ogImgAltTag = `<meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}" />`;
    if (/<meta\s+[^>]*property=["']og:image:alt["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/<meta\s+[^>]*property=["']og:image:alt["'][^>]*\/?>/i, ogImgAltTag);
    } else {
      html = html.replace(/(<meta\s+[^>]*property=["']og:image(?::height)?["'][^>]*\/?>)/i, `$1\n  ${ogImgAltTag}`);
    }
  }

  // 6. Twitter Card Tags
  const twCardTag = `<meta name="twitter:card" content="${escapeHtml(twitterCard)}" />`;
  if (/<meta\s+[^>]*name=["']twitter:card["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*name=["']twitter:card["'][^>]*\/?>/i, twCardTag);
  } else {
    html = html.replace('</head>', `  ${twCardTag}\n</head>`);
  }

  const twTitleTag = `<meta name="twitter:title" content="${escapeHtml(twitterTitle)}" />`;
  if (/<meta\s+[^>]*name=["']twitter:title["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*name=["']twitter:title["'][^>]*\/?>/i, twTitleTag);
  } else {
    html = html.replace('</head>', `  ${twTitleTag}\n</head>`);
  }

  const twDescTag = `<meta name="twitter:description" content="${escapeHtml(twitterDescription)}" />`;
  if (/<meta\s+[^>]*name=["']twitter:description["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*name=["']twitter:description["'][^>]*\/?>/i, twDescTag);
  } else {
    html = html.replace('</head>', `  ${twDescTag}\n</head>`);
  }

  const twImgTag = `<meta name="twitter:image" content="${escapeHtml(twitterImage)}" />`;
  if (/<meta\s+[^>]*name=["']twitter:image["'][^>]*\/?>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*name=["']twitter:image["'][^>]*\/?>/i, twImgTag);
  } else {
    html = html.replace('</head>', `  ${twImgTag}\n</head>`);
  }

  if (twitterImageAlt) {
    const twImgAltTag = `<meta name="twitter:image:alt" content="${escapeHtml(twitterImageAlt)}" />`;
    if (/<meta\s+[^>]*name=["']twitter:image:alt["'][^>]*\/?>/i.test(html)) {
      html = html.replace(/<meta\s+[^>]*name=["']twitter:image:alt["'][^>]*\/?>/i, twImgAltTag);
    } else {
      html = html.replace(/(<meta\s+[^>]*name=["']twitter:image["'][^>]*\/?>)/i, `$1\n  ${twImgAltTag}`);
    }
  }

  // 7. Schema.org JSON-LD Structured Data
  const hasExistingJsonLd = /<script\s+[^>]*id=["']kush-schema-jsonld["'][^>]*>[\s\S]*?<\/script>/i.test(html);
  if (options.jsonLd) {
    const safeJson = JSON.stringify(options.jsonLd, null, 2).replace(/</g, '\\u003c');
    const jsonLdScript = `  <script type="application/ld+json" id="kush-schema-jsonld">\n${safeJson}\n  </script>`;
    if (hasExistingJsonLd) {
      html = html.replace(/[ ]*<script\s+[^>]*id=["']kush-schema-jsonld["'][^>]*>[\s\S]*?<\/script>/i, jsonLdScript);
    } else {
      html = html.replace('</head>', `${jsonLdScript}\n</head>`);
    }
  } else if (hasExistingJsonLd) {
    html = html.replace(/[ ]*<script\s+[^>]*id=["']kush-schema-jsonld["'][^>]*>[\s\S]*?<\/script>\n?/i, '');
  }

  // 8. Route-Specific LCP Hero Image Preload Discovery (Phase 4B)
  const imagePreloadRegex = /(?:[ \t]*<!--[^\n]*-->\r?\n)?[ \t]*<link\b(?=[^>]*\brel=["']preload["'])(?=[^>]*\bas=["']image["'])[^>]*\/?>\r?\n?/gi;
  html = html.replace(imagePreloadRegex, '');

  if (options.imagePreload && options.imagePreload.href) {
    let preloadTag = `<link rel="preload" as="image" href="${escapeHtml(options.imagePreload.href)}"`;
    if (options.imagePreload.type) {
      preloadTag += ` type="${escapeHtml(options.imagePreload.type)}"`;
    }
    if (options.imagePreload.imagesrcset) {
      preloadTag += ` imagesrcset="${escapeHtml(options.imagePreload.imagesrcset)}"`;
    }
    if (options.imagePreload.imagesizes) {
      preloadTag += ` imagesizes="${escapeHtml(options.imagePreload.imagesizes)}"`;
    }
    if (options.imagePreload.fetchpriority) {
      preloadTag += ` fetchpriority="${escapeHtml(options.imagePreload.fetchpriority)}"`;
    }
    if (options.imagePreload.crossOrigin) {
      preloadTag += ` crossorigin="${escapeHtml(options.imagePreload.crossOrigin)}"`;
    }
    preloadTag += '>';

    const fontPreloadMatches = Array.from(html.matchAll(/<link\s+[^>]*as=["']font["'][^>]*\/?>/gi));
    if (fontPreloadMatches.length > 0) {
      const lastMatch = fontPreloadMatches[fontPreloadMatches.length - 1];
      const insertPos = lastMatch.index! + lastMatch[0].length;
      html = html.slice(0, insertPos) + `\n  ${preloadTag}` + html.slice(insertPos);
    } else {
      html = html.replace('</head>', `  ${preloadTag}\n</head>`);
    }
  }

  // 9. Semantic HTML Body injection into <div id="root">
  if (bodyHtml) {
    if (/<div id=["']root["']>[\s\S]*?<\/div>(\s*(?:<script|<\/body))/i.test(html)) {
      html = html.replace(/<div id=["']root["']>[\s\S]*?<\/div>(\s*(?:<script|<\/body))/i, `<div id="root">\n${bodyHtml}\n  </div>$1`);
    } else if (/<div id=["']root["']><\/div>/i.test(html)) {
      html = html.replace(/<div id=["']root["']><\/div>/i, `<div id="root">\n${bodyHtml}\n  </div>`);
    }
  }

  return html;
}

export interface PrerenderOptions {
  blogPosts?: BlogPostInput[];
  fetchRemoteBlog?: boolean;
  apiBaseUrl?: string;
  logger?: {
    log: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
  };
}

export interface PrerenderResult {
  generatedRoutes: string[];
  skippedRoutes: string[];
  errors: string[];
}

/**
 * Fetch published blog posts from public API with a short timeout and safe error handling.
 */
async function fetchPublishedBlogPosts(baseUrl: string, logger: NonNullable<PrerenderOptions['logger']>): Promise<BlogPostInput[]> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/v1/public/blog`;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      logger.log(`[prerender-seo] Public blog endpoint responded with status ${res.status}. No blog snapshots to generate.`);
      return [];
    }

    const data = await res.json();
    if (Array.isArray(data)) {
      return data.filter((item): item is BlogPostInput => {
        if (!item || typeof item !== 'object' || typeof item.slug !== 'string' || !item.slug.trim()) {
          return false;
        }
        const status = item.status?.toLowerCase();
        return status === 'published' || status === undefined || item.isPublished === true;
      });
    }
    return [];
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    logger.log(`[prerender-seo] Note: Blog API not accessible at ${url} (${message}). Skipping dynamic blog snapshots.`);
    return [];
  }
}

/**
 * Prerender all supported canonical routes and write route-specific index.html files.
 */
export async function prerenderRoutes(
  distDir: string,
  options: PrerenderOptions = {}
): Promise<PrerenderResult> {
  const logger = options.logger || console;
  const result: PrerenderResult = {
    generatedRoutes: [],
    skippedRoutes: [],
    errors: []
  };

  const templatePath = path.join(distDir, 'index.html');
  if (!fs.existsSync(templatePath)) {
    const errorMsg = `Prerender failed: Base build template not found at "${templatePath}". Ensure "vite build" runs first.`;
    logger.error(errorMsg);
    result.errors.push(errorMsg);
    throw new Error(errorMsg);
  }

  // Read pristine template once into memory
  const pristineTemplate = fs.readFileSync(templatePath, 'utf-8');

  // 1. Resolve published blog articles early so they can be injected into /blog index
  let blogPosts: BlogPostInput[] = [];
  if (options.blogPosts) {
    blogPosts = options.blogPosts.filter((p) => {
      const status = p.status?.toLowerCase();
      return status === 'published' || status === undefined;
    });
  } else if (options.fetchRemoteBlog) {
    const apiBase = options.apiBaseUrl || process.env.VITE_API_URL || 'http://127.0.0.1:8000';
    blogPosts = await fetchPublishedBlogPosts(apiBase, logger);
  }

  // Scan assets directory to allow route-specific chunk modulepreload
  const assetsDir = path.join(distDir, 'assets');
  let assetFiles: string[] = [];
  if (fs.existsSync(assetsDir)) {
    assetFiles = fs.readdirSync(assetsDir);
  }

  function getRouteChunkPreload(routePath: string): string | null {
    let prefix = '';
    if (routePath === '/') prefix = 'Home-';
    else if (routePath === '/about') prefix = 'About-';
    else if (routePath === '/services') prefix = 'Services-';
    else if (routePath.startsWith('/services/')) prefix = 'ServiceDetail-';
    else if (routePath === '/blog') prefix = 'Blog-';
    else if (routePath.startsWith('/blog/')) prefix = 'BlogPostDetail-';
    else if (routePath === '/urgent-visit') prefix = 'UrgentVisit-';
    else if (routePath === '/privacy-policy') prefix = 'PrivacyPolicy-';
    else if (routePath === '/terms-of-service') prefix = 'TermsOfService-';
    else if (routePath === '/book') prefix = 'Booking-';

    if (!prefix) return null;
    const match = assetFiles.find(f => f.startsWith(prefix) && f.endsWith('.js'));
    return match ? `/assets/${match}` : null;
  }

  // 2. Generate snapshots for all canonical static routes
  for (const route of STATIC_CANONICAL_ROUTES) {
    const metadata = getRouteMetadata(route);
    if (!metadata) {
      const errorMsg = `Missing metadata definition for required canonical route: "${route}"`;
      logger.error(errorMsg);
      result.errors.push(errorMsg);
      continue;
    }

    const bodyHtml = generateSemanticBodyHtml(route, undefined, blogPosts);
    let renderedHtml = injectMetadataIntoHtml(pristineTemplate, metadata, bodyHtml);

    // Inject route chunk modulepreload if present
    const chunkHref = getRouteChunkPreload(route);
    if (chunkHref && !renderedHtml.includes(`href="${chunkHref}"`)) {
      renderedHtml = renderedHtml.replace('</head>', `  <link rel="modulepreload" crossorigin href="${chunkHref}">\n</head>`);
    }

    let targetFilePath: string;
    if (route === '/') {
      targetFilePath = templatePath; // Dist root index.html receives homepage metadata
      fs.writeFileSync(targetFilePath, renderedHtml, 'utf-8');
    } else {
      const relativePath = route.startsWith('/') ? route.slice(1) : route;
      const targetDir = path.join(distDir, relativePath);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      targetFilePath = path.join(targetDir, 'index.html');
      fs.writeFileSync(targetFilePath, renderedHtml, 'utf-8');

      // Also generate clean route.html (e.g. dist/about.html) for clean-URL routing and Vite preview compatibility
      const cleanFilePath = path.join(distDir, `${relativePath}.html`);
      const cleanFileDir = path.dirname(cleanFilePath);
      if (!fs.existsSync(cleanFileDir)) {
        fs.mkdirSync(cleanFileDir, { recursive: true });
      }
      fs.writeFileSync(cleanFilePath, renderedHtml, 'utf-8');
    }

    result.generatedRoutes.push(route);
  }

  // 3. Published blog article snapshots
  for (const post of blogPosts) {
    if (!post.slug || !post.title) {
      result.skippedRoutes.push(`/blog/${post.slug || 'unknown'}`);
      continue;
    }

    if (REDIRECTED_BLOG_SLUGS.has(post.slug.trim().toLowerCase())) {
      result.skippedRoutes.push(`/blog/${post.slug}`);
      continue;
    }

    const metadata = getBlogArticleMetadata(post);
    const bodyHtml = generateSemanticBodyHtml(`/blog/${post.slug}`, post);
    let renderedHtml = injectMetadataIntoHtml(pristineTemplate, metadata, bodyHtml);

    // Inject BlogPostDetail chunk modulepreload if present
    const blogChunkHref = getRouteChunkPreload(`/blog/${post.slug}`);
    if (blogChunkHref && !renderedHtml.includes(`href="${blogChunkHref}"`)) {
      renderedHtml = renderedHtml.replace('</head>', `  <link rel="modulepreload" crossorigin href="${blogChunkHref}">\n</head>`);
    }
    const blogDir = path.join(distDir, 'blog', post.slug);
    if (!fs.existsSync(blogDir)) {
      fs.mkdirSync(blogDir, { recursive: true });
    }
    const targetFilePath = path.join(blogDir, 'index.html');
    fs.writeFileSync(targetFilePath, renderedHtml, 'utf-8');

    const cleanFilePath = path.join(distDir, 'blog', `${post.slug}.html`);
    fs.writeFileSync(cleanFilePath, renderedHtml, 'utf-8');

    result.generatedRoutes.push(`/blog/${post.slug}`);
  }

  // Prune orphaned blog snapshots in dist/blog when blogPosts list is verified
  if (blogPosts.length > 0) {
    const blogBaseDir = path.join(distDir, 'blog');
    if (fs.existsSync(blogBaseDir)) {
      const allowedEntries = new Set<string>(['index.html']);
      for (const p of blogPosts) {
        if (p.slug) {
          allowedEntries.add(p.slug);
          allowedEntries.add(`${p.slug}.html`);
        }
      }
      const existingEntries = fs.readdirSync(blogBaseDir);
      for (const entry of existingEntries) {
        if (!allowedEntries.has(entry)) {
          const entryPath = path.join(blogBaseDir, entry);
          try {
            fs.rmSync(entryPath, { recursive: true, force: true });
            logger.log(`[prerender-seo] Pruned obsolete blog snapshot: ${entry}`);
          } catch (err) {
            logger.warn(`[prerender-seo] Failed to prune obsolete snapshot ${entry}:`, err);
          }
        }
      }
    }
  }

  // 3. Generate static 404.html snapshot with strict noindex, nofollow for web server error_page 404
  const notFoundOptions: DocumentHeadOptions = {
    title: 'Page Not Found | Kush Dental Clinic',
    description: 'The page you are looking for does not exist or has been moved.',
    robots: 'noindex, nofollow',
    canonicalPath: undefined,
    jsonLd: null
  };
  const notFoundBody = generateSemanticBodyHtml('/404');
  const notFoundHtml = injectMetadataIntoHtml(pristineTemplate, notFoundOptions, notFoundBody);
  fs.writeFileSync(path.join(distDir, '404.html'), notFoundHtml, 'utf-8');
  result.generatedRoutes.push('/404');

  // 4. Generate complete, valid XML sitemap containing public canonical routes (excluding /book) and published blogs
  const sitemapXml = buildSitemapXml(blogPosts);
  const targetSitemapPath = path.join(distDir, 'sitemap.xml');
  fs.writeFileSync(targetSitemapPath, sitemapXml, 'utf-8');

  // Also synchronize frontend/public/sitemap.xml so source repo matches dist build
  try {
    const publicSitemap = path.resolve(distDir, '../public/sitemap.xml');
    if (fs.existsSync(path.dirname(publicSitemap))) {
      fs.writeFileSync(publicSitemap, sitemapXml, 'utf-8');
    }
  } catch {
    // Non-fatal if public folder is read-only
  }

  logger.log(`[prerender-seo] Prerendering complete. Generated ${result.generatedRoutes.length} route snapshot(s), 404.html, and static sitemap.xml.`);
  return result;
}

/**
 * Build valid XML sitemap containing public canonical routes (excluding /book) and published blog articles.
 */
export function buildSitemapXml(blogPosts?: BlogPostInput[]): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

  const seenUrls = new Set<string>();

  // 1. Public static canonical routes (excluding /book)
  for (const route of SITEMAP_PUBLIC_ROUTES) {
    const fullUrl = route === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${route}`;
    if (!seenUrls.has(fullUrl)) {
      seenUrls.add(fullUrl);
      xml += '  <url>\n';
      xml += `    <loc>${fullUrl}</loc>\n`;
      xml += '  </url>\n';
    }
  }

  // 2. Published blog articles
  if (blogPosts) {
    for (const post of blogPosts) {
      if (!post.slug || typeof post.slug !== 'string') continue;
      const cleanSlug = post.slug.trim().toLowerCase();
      if (!cleanSlug || cleanSlug.includes(' ') || cleanSlug.startsWith('-') || cleanSlug.endsWith('-')) continue;
      if (REDIRECTED_BLOG_SLUGS.has(cleanSlug)) continue;

      const articleUrl = `${CANONICAL_ORIGIN}/blog/${cleanSlug}`;
      if (!seenUrls.has(articleUrl)) {
        seenUrls.add(articleUrl);
        xml += '  <url>\n';
        xml += `    <loc>${articleUrl}</loc>\n`;

        const lastmod = post.updatedAt || post.publishedAt;
        if (lastmod) {
          try {
            const dt = new Date(lastmod);
            if (!isNaN(dt.getTime())) {
              xml += `    <lastmod>${dt.toISOString().replace(/\.\d{3}Z$/, 'Z')}</lastmod>\n`;
            }
          } catch {
            // ignore malformed date
          }
        }
        xml += '  </url>\n';
      }
    }
  }

  xml += '</urlset>\n';
  return xml;
}

// Direct CLI invocation
const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedFile && (currentFile === invokedFile || invokedFile.endsWith('prerender-seo.ts'))) {
  const distDir = path.resolve(process.cwd(), 'dist');
  prerenderRoutes(distDir, { fetchRemoteBlog: true })
    .then((res) => {
      if (res.errors.length > 0) {
        console.error('[prerender-seo] Build completed with errors:', res.errors);
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error('[prerender-seo] Unhandled error during prerender:', err);
      process.exit(1);
    });
}
