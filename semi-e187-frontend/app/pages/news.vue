<script setup lang="ts">
import type { BakeryHomeViewModel } from '#shared/types/bakery';
import { normalizeBakeryLocale } from '#shared/utils/locale';
import { getLocalizedSeoLinks } from '#shared/utils/localized-seo';
import {
  getHomeNewsPresentation,
  getHomeMessageSection,
} from '~/utils/message-lists';

const { locale, t } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const {
  data: home,
  status,
  error,
  refresh,
} = await useFetch<BakeryHomeViewModel>('/api/bakery/home', {
  query: computed(() => ({ locale: locale.value })),
});
const sections = computed(
  () =>
    getHomeNewsPresentation(
      home.value?.body ?? [],
      home.value?.managed_messages,
    ).sections,
);
const section = computed(() =>
  getHomeMessageSection(sections.value, route.query.list),
);
const title = computed(() => section.value?.heading || t('news.allTitle'));
const listIndex = computed(() => sections.value.indexOf(section.value!));
const requestOrigin = useRequestURL().origin;
const seoLinks = computed(() => {
  const links = getLocalizedSeoLinks(
    requestOrigin,
    normalizeBakeryLocale(locale.value),
    'news',
  );
  if (listIndex.value < 1) return links;
  const withList = (href: string) => {
    const url = new URL(href);
    url.searchParams.set('list', String(listIndex.value + 1));
    return url.toString();
  };
  return {
    canonical: withList(links.canonical),
    alternatives: links.alternatives.map((link) => ({
      ...link,
      href: withList(link.href),
    })),
  };
});
useSeoMeta({
  title: () => `${title.value} | SEMI E187`,
  description: () => section.value?.introduction || t('news.description'),
  robots: () =>
    status.value === 'success' && !section.value
      ? 'noindex,follow'
      : 'index,follow',
});
useHead(() => ({
  link: [
    { rel: 'canonical', href: seoLinks.value.canonical },
    ...seoLinks.value.alternatives.map((alternative) => ({
      rel: 'alternate' as const,
      hreflang: alternative.hreflang,
      href: alternative.href,
    })),
  ],
}));
</script>

<template>
  <main id="main-content" class="page-container news-page">
    <NuxtLink class="news-back-link" :to="localePath('/')"
      >← {{ t('news.backHome') }}</NuxtLink
    >
    <div v-if="status === 'pending'" class="state-panel" role="status">
      {{ t('status.homeLoading') }}
    </div>
    <div
      v-else-if="error || !home"
      class="state-panel state-error"
      role="alert"
    >
      <div>
        <h1>{{ title }}</h1>
        <p>{{ t('news.loadError') }}</p>
      </div>
      <button class="button button-secondary" type="button" @click="refresh()">
        {{ t('status.retry') }}
      </button>
    </div>
    <div v-else-if="!section" class="state-panel">
      <div>
        <h1>{{ t('news.listUnavailableTitle') }}</h1>
        <p>{{ t('news.listUnavailable') }}</p>
      </div>
    </div>
    <HomeNews
      v-else
      :items="section.items"
      :title="title"
      :introduction="section.introduction"
    />
  </main>
</template>
