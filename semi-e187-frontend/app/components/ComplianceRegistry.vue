<script setup lang="ts">
import type {
  CertificateListResponse,
  CertificateRegistryRecord,
  CertificateStatus,
} from '#shared/types/esign';
import type { ComplianceRegistryFilters } from '~/utils/compliance-registry';
import {
  filterComplianceRegistryRecords,
  getCertificateFilterError,
  getCertificateText,
} from '~/utils/compliance-registry';

const props = withDefaults(defineProps<{ deferred?: boolean }>(), {
  deferred: false,
});
const { t, locale } = useI18n();
const blankFilters: ComplianceRegistryFilters = {
  query: '',
  vendorQuery: '',
  equipmentQuery: '',
  laboratoryQuery: '',
  certificateStatus: '',
  expiresFrom: '',
  expiresTo: '',
};
const form = reactive({ ...blankFilters });
const filters = ref({ ...blankFilters });
const filterError = ref<ReturnType<typeof getCertificateFilterError>>(null);
const selectedRecord = ref<CertificateRegistryRecord | null>(null);
const detailPanel = ref<HTMLElement | null>(null);
const {
  data: certificateResponse,
  status: certificateLoadStatus,
  error: certificateLoadError,
  refresh: refreshCertificates,
} = await useFetch<CertificateListResponse>('/api/esign/certificates', {
  server: !props.deferred,
  lazy: props.deferred,
  timeout: 12_000,
  retry: 0,
});
const isLoading = computed(
  () =>
    certificateLoadStatus.value === 'idle' ||
    certificateLoadStatus.value === 'pending',
);
const certificateRecords = computed(
  () => certificateResponse.value?.data ?? [],
);
const statusOptions = computed<CertificateStatus[]>(() => [
  ...(certificateRecords.value.some(
    (record) => record.certificateStatus === 'pending',
  )
    ? ['pending' as const]
    : []),
  'valid',
  'expired',
  'suspended',
  'revoked',
]);
const filteredRecords = computed(() =>
  filterComplianceRegistryRecords(certificateRecords.value, filters.value),
);
const loadErrorMessage = computed(() =>
  certificateLoadError.value?.statusCode === 500
    ? t('complianceRegistry.configurationError')
    : t('complianceRegistry.serviceUnavailable'),
);

function applyFilters() {
  filterError.value = getCertificateFilterError(form);
  if (filterError.value) return;
  filters.value = { ...form };
  selectedRecord.value = null;
}
function resetFilters() {
  Object.assign(form, blankFilters);
  filters.value = { ...blankFilters };
  filterError.value = null;
  selectedRecord.value = null;
}
async function retryLoad() {
  selectedRecord.value = null;
  await refreshCertificates();
}
async function showDetails(record: CertificateRegistryRecord) {
  selectedRecord.value = record;
  await nextTick();
  detailPanel.value?.focus();
}
</script>

<template>
  <div class="registry-content">
    <form class="registry-filters" @submit.prevent="applyFilters">
      <div class="registry-filter registry-filter--search">
        <label for="registry-query">{{
          t('complianceRegistry.searchLabel')
        }}</label>
        <input
          id="registry-query"
          v-model="form.query"
          type="search"
          :placeholder="t('complianceRegistry.searchPlaceholder')"
          autocomplete="off"
        />
      </div>
      <div class="registry-filter">
        <label for="registry-vendor-query">{{
          t('complianceRegistry.columns.vendor')
        }}</label>
        <input
          id="registry-vendor-query"
          v-model="form.vendorQuery"
          type="search"
          :placeholder="t('complianceRegistry.vendorPlaceholder')"
          autocomplete="off"
        />
      </div>
      <div class="registry-filter">
        <label for="registry-equipment-query">{{
          t('complianceRegistry.columns.equipment')
        }}</label>
        <input
          id="registry-equipment-query"
          v-model="form.equipmentQuery"
          type="search"
          :placeholder="t('complianceRegistry.equipmentPlaceholder')"
          autocomplete="off"
        />
      </div>
      <div class="registry-filter">
        <label for="registry-laboratory-query">{{
          t('complianceRegistry.columns.laboratory')
        }}</label>
        <input
          id="registry-laboratory-query"
          v-model="form.laboratoryQuery"
          type="search"
          :placeholder="t('complianceRegistry.laboratoryPlaceholder')"
          autocomplete="off"
        />
      </div>
      <div class="registry-filter">
        <label for="registry-certificate-status">{{
          t('complianceRegistry.certificateStatusLabel')
        }}</label>
        <select
          id="registry-certificate-status"
          v-model="form.certificateStatus"
        >
          <option value="">{{ t('complianceRegistry.allStatuses') }}</option>
          <option v-for="status in statusOptions" :key="status" :value="status">
            {{ t(`complianceRegistry.certificateStatuses.${status}`) }}
          </option>
        </select>
      </div>
      <fieldset class="registry-date-range">
        <legend>{{ t('complianceRegistry.expiryRange') }}</legend>
        <div class="registry-date-fields">
          <label class="visually-hidden" for="registry-expires-from">{{
            t('complianceRegistry.expiresFrom')
          }}</label>
          <input
            id="registry-expires-from"
            v-model="form.expiresFrom"
            type="date"
            :aria-invalid="filterError ? true : undefined"
            :aria-describedby="filterError ? 'registry-date-error' : undefined"
          />
          <span aria-hidden="true">{{ t('complianceRegistry.rangeTo') }}</span>
          <label class="visually-hidden" for="registry-expires-to">{{
            t('complianceRegistry.expiresTo')
          }}</label>
          <input
            id="registry-expires-to"
            v-model="form.expiresTo"
            type="date"
            :aria-invalid="filterError ? true : undefined"
            :aria-describedby="filterError ? 'registry-date-error' : undefined"
          />
        </div>
      </fieldset>
      <div class="registry-filter-actions">
        <button class="button button-dark" type="submit">
          {{ t('complianceRegistry.query') }}
        </button>
        <button
          class="button button-secondary"
          type="button"
          @click="resetFilters"
        >
          {{ t('complianceRegistry.reset') }}
        </button>
        <button
          class="button button-secondary registry-refresh"
          type="button"
          :disabled="isLoading"
          @click="retryLoad"
        >
          {{ t('complianceRegistry.refresh') }}
        </button>
      </div>
      <p
        v-if="filterError"
        id="registry-date-error"
        class="registry-filter-error"
        role="alert"
      >
        {{ t(`complianceRegistry.filterErrors.${filterError}`) }}
      </p>
    </form>

    <div v-if="isLoading" class="state-panel" role="status" aria-live="polite">
      <strong>{{ t('complianceRegistry.loading') }}</strong>
    </div>
    <div
      v-else-if="certificateLoadError"
      class="state-panel state-error"
      role="alert"
    >
      <div>
        <strong>{{ t('complianceRegistry.loadError') }}</strong>
        <p>{{ loadErrorMessage }}</p>
      </div>
      <button class="button button-secondary" type="button" @click="retryLoad">
        {{ t('status.retry') }}
      </button>
    </div>
    <p v-else class="registry-result-count" role="status" aria-live="polite">
      {{ t('complianceRegistry.results', { count: filteredRecords.length }) }}
    </p>

    <div
      v-if="!isLoading && !certificateLoadError && filteredRecords.length"
      class="registry-table-wrap"
    >
      <table class="registry-table">
        <caption>
          {{
            t('complianceRegistry.tableCaption')
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col">{{ t('complianceRegistry.columns.number') }}</th>
            <th scope="col">{{ t('complianceRegistry.columns.vendor') }}</th>
            <th scope="col">{{ t('complianceRegistry.columns.equipment') }}</th>
            <th scope="col">
              {{ t('complianceRegistry.columns.laboratory') }}
            </th>
            <th scope="col">{{ t('complianceRegistry.columns.version') }}</th>
            <th scope="col">{{ t('complianceRegistry.columns.expiresOn') }}</th>
            <th scope="col">
              {{ t('complianceRegistry.columns.certificateStatus') }}
            </th>
            <th scope="col">{{ t('complianceRegistry.columns.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="record in filteredRecords" :key="record.certificateNumber">
            <th
              scope="row"
              :data-label="t('complianceRegistry.columns.number')"
            >
              {{ record.certificateNumber }}
            </th>
            <td :data-label="t('complianceRegistry.columns.vendor')">
              {{ getCertificateText(record.vendorName, locale) }}
            </td>
            <td :data-label="t('complianceRegistry.columns.equipment')">
              {{ getCertificateText(record.mainEquipment?.name, locale) }}
              <small
                v-if="
                  getCertificateText(record.mainEquipment?.model, locale) !==
                  '-'
                "
                class="registry-secondary"
                >{{
                  getCertificateText(record.mainEquipment?.model, locale)
                }}</small
              >
              <small
                v-if="record.seriesEquipments.length"
                class="registry-secondary"
                >{{
                  t('complianceRegistry.seriesEquipmentCount', {
                    count: record.seriesEquipments.length,
                  })
                }}</small
              >
            </td>
            <td :data-label="t('complianceRegistry.columns.laboratory')">
              {{ getCertificateText(record.laboratory?.institution, locale) }}
              <small
                v-if="
                  getCertificateText(record.laboratory?.name, locale) !== '-'
                "
                class="registry-secondary"
                >{{
                  getCertificateText(record.laboratory?.name, locale)
                }}</small
              >
            </td>
            <td :data-label="t('complianceRegistry.columns.version')">
              {{ record.currentVersion }}
            </td>
            <td :data-label="t('complianceRegistry.columns.expiresOn')">
              {{ record.expiresOn }}
            </td>
            <td :data-label="t('complianceRegistry.columns.certificateStatus')">
              <span
                class="registry-status registry-status--certificate"
                :class="`registry-status--${record.certificateStatus}`"
                :title="
                  t(
                    `complianceRegistry.certificateStatusDescriptions.${record.certificateStatus}`,
                  )
                "
                >{{
                  t(
                    `complianceRegistry.certificateStatuses.${record.certificateStatus}`,
                  )
                }}</span
              >
            </td>
            <td :data-label="t('complianceRegistry.columns.actions')">
              <button
                class="registry-view-button"
                type="button"
                aria-controls="registry-record-detail"
                :aria-expanded="
                  selectedRecord?.certificateNumber === record.certificateNumber
                "
                @click="showDetails(record)"
              >
                {{ t('complianceRegistry.view') }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p
      v-else-if="!isLoading && !certificateLoadError"
      class="registry-empty"
      role="status"
    >
      {{ t('complianceRegistry.noResults') }}
    </p>

    <section
      v-if="selectedRecord && !isLoading && !certificateLoadError"
      id="registry-record-detail"
      ref="detailPanel"
      class="registry-detail"
      tabindex="-1"
      aria-labelledby="registry-record-detail-heading"
    >
      <div class="registry-detail__header">
        <div>
          <p class="section-kicker">
            {{ t('complianceRegistry.detailEyebrow') }}
          </p>
          <h2 id="registry-record-detail-heading">
            {{ selectedRecord.certificateNumber }}
          </h2>
        </div>
        <button
          class="registry-view-button"
          type="button"
          @click="selectedRecord = null"
        >
          {{ t('complianceRegistry.close') }}
        </button>
      </div>
      <dl class="registry-detail__grid">
        <div>
          <dt>{{ t('complianceRegistry.columns.vendor') }}</dt>
          <dd>{{ getCertificateText(selectedRecord.vendorName, locale) }}</dd>
        </div>
        <div>
          <dt>{{ t('complianceRegistry.columns.version') }}</dt>
          <dd>{{ selectedRecord.currentVersion }}</dd>
        </div>
        <div>
          <dt>{{ t('complianceRegistry.columns.expiresOn') }}</dt>
          <dd>{{ selectedRecord.expiresOn }}</dd>
        </div>
        <div>
          <dt>{{ t('complianceRegistry.columns.certificateStatus') }}</dt>
          <dd>
            {{
              t(
                `complianceRegistry.certificateStatusDescriptions.${selectedRecord.certificateStatus}`,
              )
            }}
          </dd>
        </div>
        <div>
          <dt>{{ t('complianceRegistry.columns.laboratory') }}</dt>
          <dd>
            {{
              getCertificateText(
                selectedRecord.laboratory?.institution,
                locale,
              )
            }}<span
              v-if="
                getCertificateText(selectedRecord.laboratory?.name, locale) !==
                '-'
              "
              class="registry-secondary"
              >{{
                getCertificateText(selectedRecord.laboratory?.name, locale)
              }}</span
            >
          </dd>
        </div>
        <div>
          <dt>{{ t('complianceRegistry.mainEquipment') }}</dt>
          <dd>
            {{ getCertificateText(selectedRecord.mainEquipment?.name, locale)
            }}<span
              v-if="
                getCertificateText(
                  selectedRecord.mainEquipment?.model,
                  locale,
                ) !== '-'
              "
              class="registry-secondary"
              >{{
                getCertificateText(selectedRecord.mainEquipment?.model, locale)
              }}</span
            >
          </dd>
        </div>
        <div class="registry-detail__series">
          <dt>{{ t('complianceRegistry.seriesEquipments') }}</dt>
          <dd>
            <ul
              v-if="selectedRecord.seriesEquipments.length"
              class="registry-device-list"
            >
              <li
                v-for="(device, index) in selectedRecord.seriesEquipments"
                :key="index"
              >
                {{ getCertificateText(device.name, locale)
                }}<span class="registry-secondary">{{
                  getCertificateText(device.model, locale)
                }}</span>
              </li>
            </ul>
            <span v-else>-</span>
          </dd>
        </div>
      </dl>
    </section>
  </div>
</template>
