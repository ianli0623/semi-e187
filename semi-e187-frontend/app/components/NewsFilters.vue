<script setup lang="ts">
import {
  getNewsFilters,
  getNewsFilterError,
  type NewsFilters,
  type NewsFilterError,
} from '~/utils/news-filters';

const props = defineProps<{
  filters: NewsFilters;
  error?: NewsFilterError;
  label: string;
}>();
const emit = defineEmits<{ search: [filters: NewsFilters]; clear: [] }>();
const { t } = useI18n();
const prefix = useId();
const draft = reactive({ ...props.filters });
const localError = ref<NewsFilterError>(null);
const error = computed(() => localError.value || props.error || null);
const errorId = `${prefix}-filter-error`;
watch(
  () => props.filters,
  (filters) => {
    Object.assign(draft, filters);
    localError.value = null;
  },
);
watch(
  () => [draft.dateFrom, draft.dateTo],
  () => {
    localError.value = null;
  },
);

function search() {
  const filters = getNewsFilters({
    date_from: draft.dateFrom,
    date_to: draft.dateTo,
    title: draft.titleKeyword,
    content: draft.contentKeyword,
  });
  localError.value = getNewsFilterError(filters);
  if (!localError.value) emit('search', filters);
}
function clear() {
  Object.assign(draft, getNewsFilters({}));
  localError.value = null;
  emit('clear');
}
</script>

<template>
  <form
    class="news-search"
    role="search"
    :aria-label="label"
    novalidate
    @submit.prevent="search"
  >
    <fieldset class="news-search__dates">
      <legend>{{ t('news.filters.dateRange') }}</legend>
      <div class="news-search__range">
        <label class="visually-hidden" :for="`${prefix}-date-from`">{{
          t('news.filters.dateFrom')
        }}</label>
        <input
          :id="`${prefix}-date-from`"
          v-model="draft.dateFrom"
          type="date"
          name="date_from"
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? errorId : undefined"
        />
        <span aria-hidden="true">—</span>
        <label class="visually-hidden" :for="`${prefix}-date-to`">{{
          t('news.filters.dateTo')
        }}</label>
        <input
          :id="`${prefix}-date-to`"
          v-model="draft.dateTo"
          type="date"
          name="date_to"
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? errorId : undefined"
        />
      </div>
    </fieldset>
    <div class="news-search__field">
      <label :for="`${prefix}-title`">{{ t('news.filters.title') }}</label>
      <input
        :id="`${prefix}-title`"
        v-model="draft.titleKeyword"
        type="search"
        name="title"
      />
    </div>
    <div class="news-search__field">
      <label :for="`${prefix}-content`">{{ t('news.filters.content') }}</label>
      <input
        :id="`${prefix}-content`"
        v-model="draft.contentKeyword"
        type="search"
        name="content"
        :aria-describedby="`${prefix}-content-help`"
      />
      <small :id="`${prefix}-content-help`">{{
        t('news.filters.contentHelp')
      }}</small>
    </div>
    <p v-if="error" :id="errorId" class="news-search__error" role="alert">
      {{ t(`news.filters.${error}`) }}
    </p>
    <div class="news-search__actions">
      <button class="button button-dark" type="submit">
        {{ t('news.filters.search') }}
      </button>
      <button class="button button-secondary" type="button" @click="clear">
        {{ t('news.filters.clear') }}
      </button>
    </div>
  </form>
</template>
