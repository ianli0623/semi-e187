<script setup lang="ts">
import type {
  BakeryHomeViewModel,
  BakerySiteSettings,
} from '#shared/types/bakery';
import { normalizeBakeryLocale } from '#shared/utils/locale';
import {
  getLocalizedSeoLinks,
  getPageSeoPresentation,
} from '#shared/utils/localized-seo';
import { toHomeSlides } from '~/utils/home-carousel';
import { getHomeNewsPresentation } from '~/utils/message-lists';

const { locale, t } = useI18n();
const localeQuery = computed(() => ({ locale: locale.value }));
const {
  data: home,
  status,
  error,
  refresh,
} = await useFetch<BakeryHomeViewModel>('/api/bakery/home', {
  query: localeQuery,
});
const { data: settings } = await useFetch<BakerySiteSettings>(
  '/api/bakery/site-settings',
  {
    query: localeQuery,
  },
);

const heroSlides = computed(() => toHomeSlides(home.value?.hero_slides));
const homeContent = computed(() =>
  getHomeNewsPresentation(home.value?.body ?? [], home.value?.managed_messages),
);

const errorMessage = computed(() =>
  error.value?.statusCode === 500
    ? t('status.configurationError')
    : t('status.cmsUnavailable'),
);

const seoPresentation = computed(() =>
  getPageSeoPresentation(
    {
      title: home.value?.title || settings.value?.site_name || 'SEMI E187',
      seoTitle: home.value?.meta.seo_title || '',
      searchDescription: home.value?.meta.search_description || '',
      introduction: home.value?.hero_text || '',
    },
    settings.value?.title_suffix || '',
  ),
);
const requestOrigin = useRequestURL().origin;
const seoLinks = computed(() =>
  getLocalizedSeoLinks(requestOrigin, normalizeBakeryLocale(locale.value)),
);

useSeoMeta({
  title: () => seoPresentation.value.title,
  description: () => seoPresentation.value.description,
});
useHead(() => ({
  link: [
    { rel: 'canonical', href: seoLinks.value.canonical },
    ...seoLinks.value.alternatives.map((alternative) => ({
      rel: 'alternate' as const,
      type: 'text/html',
      hreflang: alternative.hreflang,
      href: alternative.href,
    })),
  ],
}));
</script>

<template>
  <main id="main-content" class="page-container home-page">
    <div
      v-if="status === 'pending'"
      class="home-loading"
      :aria-label="t('status.homeLoading')"
    >
      <div class="skeleton skeleton-hero" />
      <div class="skeleton skeleton-line skeleton-line-short" />
      <div class="skeleton skeleton-line" />
    </div>

    <div v-else-if="error" class="state-panel state-error" role="alert">
      <div>
        <strong>{{ t('status.homeLoadError') }}</strong>
        <p>{{ errorMessage }}</p>
      </div>
      <button class="button button-secondary" type="button" @click="refresh()">
        {{ t('status.retry') }}
      </button>
    </div>

    <div v-else-if="!home" class="state-panel">
      <div>
        <strong>{{ t('status.homeMissingTitle') }}</strong>
        <p>{{ t('status.homeMissing') }}</p>
      </div>
    </div>

    <template v-else>
      <section class="home-showcase" aria-labelledby="home-title">
        <h1 id="home-title" :class="{ 'visually-hidden': heroSlides.length }">
          {{ home.title }}
        </h1>
        <HomeCarousel :slides="heroSlides" />
      </section>

      <div
        v-if="home.body?.length || homeContent.sections.length"
        class="home-body"
      >
        <StreamField
          v-if="homeContent.before.length"
          :blocks="homeContent.before"
        />
        <HomeNews
          v-for="(section, index) in homeContent.sections"
          :key="section.id"
          :items="section.items"
          :title="section.heading"
          :introduction="section.introduction"
          :list-index="index"
          :block-ids="[section.id]"
          preview
        />
        <StreamField
          v-if="homeContent.after.length"
          :blocks="homeContent.after"
        />
      </div>
    </template>
  </main>
</template>
