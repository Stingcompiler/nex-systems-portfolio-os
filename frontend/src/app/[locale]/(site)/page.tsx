import { setRequestLocale } from 'next-intl/server';

import {
  CtaSection,
  FaqSection,
  HeroSection,
  NewsletterSection,
  PostsSection,
  ProcessSection,
  ProductsSection,
  ProjectsSection,
  SectorsSection,
  ServicesSection,
  TechnologiesSection,
  TestimonialsSection,
} from '@/components/sections/home';
import { JsonLd } from '@/components/ui/misc';
import {
  getFaqs,
  getFeaturedProjects,
  getLatestPosts,
  getProcessSteps,
  getProjects,
  getSections,
  getServices,
  getSiteSettings,
  getSolutions,
  getTechnologies,
  getTestimonials,
} from '@/lib/api/queries';
import type { PageSection } from '@/lib/api/types';
import { focusOnly } from '@/lib/constants/focus';
import type { Locale } from '@/lib/i18n/routing';
import { organizationJsonLd, professionalServiceJsonLd, websiteJsonLd } from '@/lib/seo/json-ld';

const MIN_POSTS_ON_HOME = 3;

/**
 * ترتيب احتياطي حين لا تصل أقسام الرئيسية من اللوحة (انقطاع API أو قاعدة
 * جديدة). بدونه تُرسم صفحة فارغة بلا تفسير. العناوين فارغة فتعود كل
 * الأقسام إلى نصوص الترجمة، والأقسام التي لا تجد محتوى تختفي كعادتها —
 * فيبقى على الأقل البطل والدعوة للتواصل.
 */
const FALLBACK_SECTION_KEYS: PageSection['key'][] = [
  'hero',
  'products',
  'projects',
  'services',
  'solutions',
  'testimonials',
  'process',
  'faq',
  'cta',
];

function fallbackSections(): PageSection[] {
  return FALLBACK_SECTION_KEYS.map((key, index) => ({
    id: -(index + 1),
    page: 'home',
    key,
    title: '',
    subtitle: '',
    cta_label: '',
    cta_url: '',
    image: null,
    is_visible: true,
    display_order: index,
    config: {},
  }));
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as Locale;

  const [
    settings,
    loadedSections,
    services,
    solutions,
    projects,
    products,
    processSteps,
    technologies,
    testimonials,
    posts,
    faqs,
  ] = await Promise.all([
    getSiteSettings(locale),
    getSections(locale, 'home'),
    getServices(locale, { page_size: 6 }),
    getSolutions(locale, { page_size: 50 }),
    getFeaturedProjects(locale),
    getProjects(locale, { is_product: true, page_size: 24 }),
    getProcessSteps(locale),
    getTechnologies(locale),
    getTestimonials(locale),
    getLatestPosts(locale),
    getFaqs(locale),
  ]);

  const sections = loadedSections.length ? loadedSections : fallbackSections();
  // المنتجات لها قسمها: «مشاريع مختارة» لا يكرر منتجنا ما دام قسم المنتجات ظاهرًا.
  // مشروع العميل الذي نقدّمه منتجًا يبقى في الاثنين — هو عمل لعميل ومنتج معًا
  // الرئيسية للتركيز: التعليمية ثم التجارية — البقية في صفحة المنتجات
  const focusProducts = focusOnly(products.results);
  const productsShown =
    focusProducts.length > 0 &&
    sections.some((section) => section.key === 'products' && section.is_visible);
  const workProjects = productsShown
    ? projects.filter((project) => project.offering !== 'product')
    : projects;
  const featuredTechnologies = technologies.results.filter((item) => item.is_featured);
  // الأسئلة العامة كلها (عام، تكلفة، تنفيذ) — أسئلة خدمة بعينها تبقى في صفحتها
  const homeFaqs = faqs.filter((faq) => !faq.service);
  // معاينة البطل: منتجنا أولًا (لا إذن عميل يقيّد عرضه)، وإلا أول مشروع بغلاف
  const withCover = projects.filter((project) => project.cover_image);
  const heroPreview = withCover.find((project) => project.is_product) ?? withCover[0] ?? null;

  /**
   * كل قسم يقرر بنفسه أن يختفي عندما لا يوجد محتوى، فلا يظهر
   * عنوان قسم فوق فراغ. الترتيب والإظهار يأتيان من قاعدة البيانات.
   *
   * ثلاثة مفاتيح لا تُرسم على الرئيسية مهما كانت قيمتها في اللوحة:
   * - intro: جملة واحدة عن المالك لا تستحق قسمًا — صفحة «نبذة» تحملها.
   * - stats: أرقام تعدّ محتوى الموقع لا تثبت خبرة — لا تُعرض حتى تتوفر أرقام عمل حقيقية.
   * - case_studies: تكرّر مشروعًا معروضًا في القسم السابق مباشرة؛
   *   بطاقة المشروع تحمل شارة «دراسة حالة» بدلًا من ذلك.
   */
  function renderSection(section: PageSection) {
    if (!section.is_visible) return null;

    switch (section.key) {
      case 'hero':
        return (
          <HeroSection
            section={section}
            settings={settings}
            preview={heroPreview}
            locale={locale}
          />
        );
      case 'services':
        return (
          <ServicesSection
            section={section}
            services={services.results}
            basePath="/services"
            locale={locale}
          />
        );
      case 'solutions':
        return (
          <SectorsSection
            section={section}
            solutions={focusOnly(solutions.results)}
            locale={locale}
          />
        );
      case 'products':
        return <ProductsSection section={section} products={focusProducts} locale={locale} />;
      case 'projects':
        return <ProjectsSection section={section} projects={workProjects} locale={locale} />;
      case 'process':
        return <ProcessSection section={section} steps={processSteps} locale={locale} />;
      case 'technologies':
        return (
          <TechnologiesSection
            section={section}
            technologies={featuredTechnologies}
            locale={locale}
          />
        );
      case 'testimonials':
        return (
          <TestimonialsSection
            section={section}
            testimonials={testimonials.results}
            locale={locale}
          />
        );
      case 'cta':
        return <CtaSection section={section} settings={settings} locale={locale} />;
      case 'posts':
        // مقال واحد أو اثنان تحت عنوان «أحدث المقالات» يعلنان أن المدونة مهجورة —
        // القسم يظهر حين يوجد ما يكفي ليبدو مدونةً فعلًا
        return posts.length >= MIN_POSTS_ON_HOME ? (
          <PostsSection section={section} posts={posts} locale={locale} />
        ) : null;
      case 'newsletter':
        return <NewsletterSection section={section} locale={locale} />;
      case 'faq':
        return <FaqSection section={section} faqs={homeFaqs} locale={locale} />;
      case 'intro':
      case 'stats':
      case 'case_studies':
      default:
        return null;
    }
  }

  return (
    <>
      <JsonLd data={websiteJsonLd(settings, locale)} />
      <JsonLd data={organizationJsonLd(settings, locale)} />
      <JsonLd data={professionalServiceJsonLd(settings, locale)} />

      {sections.map((section) => (
        <div key={section.id}>{renderSection(section)}</div>
      ))}
    </>
  );
}
