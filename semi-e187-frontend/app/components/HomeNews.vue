<script setup lang="ts">
import type { BakeryNewsItem } from '#shared/types/bakery';
import { toNewsPage } from '~/utils/message-lists';
import {
  getNewsPage,
  getNewsPageSize,
  NEWS_PAGE_SIZE_OPTIONS,
} from '~/utils/news';
import {
  getNewsFilters,
  getNewsFilterError,
  filterNewsItems,
  type NewsFilters as MessageFilters,
} from '~/utils/news-filters';

const props = defineProps<{
  items: BakeryNewsItem[];
  preview?: boolean;
  blockIds?: string[];
  title?: string;
  introduction?: string;
  listIndex?: number;
}>();
const { t } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const filters = computed(() =>
  getNewsFilters(props.preview ? {} : route.query),
);
const filterError = computed(() => getNewsFilterError(filters.value));
const emptyMessage = computed(() =>
  !props.preview &&
  Object.values(filters.value).some(Boolean) &&
  !filterError.value
    ? t('news.filters.noResults')
    : undefined,
);
const filteredItems = computed(() =>
  props.preview ? props.items : filterNewsItems(props.items, filters.value),
);
async function applyFilters(value: MessageFilters) {
  await navigateTo({
    path: route.path,
    query: {
      ...route.query,
      date_from: value.dateFrom || undefined,
      date_to: value.dateTo || undefined,
      title: value.titleKeyword || undefined,
      content: value.contentKeyword || undefined,
      page: undefined,
    },
    hash: '#all-news-heading',
  });
}
function clearFilters() {
  return applyFilters(getNewsFilters({}));
}
async function changePageSize(size: number) {
  await navigateTo({
    path: route.path,
    query: { ...route.query, page_size: String(size), page: undefined },
    hash: '#all-news-heading',
  });
}
const news = computed(() =>
  toNewsPage(
    filteredItems.value,
    props.preview ? 1 : getNewsPage(route.query.page),
    props.preview ? 3 : getNewsPageSize(route.query.page_size),
  ),
);
const sectionId = computed(() =>
  props.preview
    ? (props.listIndex ?? 0) === 0
      ? 'home-news'
      : `home-news-${props.listIndex! + 1}`
    : 'all-news',
);
const headingId = computed(() => `${sectionId.value}-heading`);
const moreTo = computed(() =>
  localePath({
    path: '/news',
    query:
      (props.listIndex ?? 0) > 0 ? { list: String(props.listIndex! + 1) } : {},
  }),
);
</script>

<template>
  <section
    :id="sectionId"
    class="content-section home-news home-news-below"
    :aria-labelledby="headingId"
  >
    <template v-for="id in blockIds" :key="id">
      <span :id="`message-list-${id}`" class="news-anchor" aria-hidden="true" />
      <span
        :id="`message-list-${id}-heading`"
        class="news-anchor"
        aria-hidden="true"
      />
    </template>
    <NewsList
      :news="news"
      :title="title || (preview ? t('news.title') : t('news.allTitle'))"
      :introduction="introduction"
      :empty-message="emptyMessage"
      :heading-id="headingId"
      :heading-level="preview ? 2 : 1"
      :more-to="preview ? moreTo : undefined"
      :show-pagination="!preview"
      :page-size-options="preview ? undefined : NEWS_PAGE_SIZE_OPTIONS"
      @page-size-change="changePageSize"
      page-query-key="page"
    >
      <template v-if="!preview" #filters>
        <NewsFilters
          :filters="filters"
          :error="filterError"
          :label="`${title || t('news.title')}：${t('news.filters.heading')}`"
          @search="applyFilters"
          @clear="clearFilters"
        />
      </template>
    </NewsList>
  </section>
</template>
