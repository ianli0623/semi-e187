import type {
  CertificateLocalizedText,
  CertificateRegistryRecord,
  CertificateStatus,
} from '../../shared/types/esign.ts';
import { isCertificateDate } from './certificate-date.ts';

export interface ComplianceRegistryFilters {
  query: string;
  certificateStatus: CertificateStatus | '';
  vendorQuery?: string;
  equipmentQuery?: string;
  laboratoryQuery?: string;
  expiresFrom?: string;
  expiresTo?: string;
}

export function getCertificateFilterError(
  filters: ComplianceRegistryFilters,
): 'invalidDate' | 'invalidRange' | null {
  if (
    [filters.expiresFrom, filters.expiresTo].some(
      (value) => value && !isCertificateDate(value),
    )
  )
    return 'invalidDate';
  if (
    filters.expiresFrom &&
    filters.expiresTo &&
    filters.expiresFrom > filters.expiresTo
  )
    return 'invalidRange';
  return null;
}

export function getCertificateText(
  value: CertificateLocalizedText | null | undefined,
  locale: string,
): string {
  const primary = locale === 'en' ? value?.en : value?.zh;
  const fallback = locale === 'en' ? value?.zh : value?.en;
  return primary?.trim() || fallback?.trim() || '-';
}

const normalize = (value: string) =>
  value.normalize('NFKC').trim().toLowerCase();

function matchesText(
  value: CertificateLocalizedText | null | undefined,
  query: string,
): boolean {
  return (
    !query ||
    [value?.zh ?? '', value?.en ?? ''].some((text) =>
      normalize(text).includes(query),
    )
  );
}

export function filterComplianceRegistryRecords(
  records: CertificateRegistryRecord[],
  filters: ComplianceRegistryFilters,
): CertificateRegistryRecord[] {
  if (getCertificateFilterError(filters)) return [];
  const query = normalize(filters.query);
  const vendor = normalize(filters.vendorQuery ?? '');
  const equipment = normalize(filters.equipmentQuery ?? '');
  const laboratory = normalize(filters.laboratoryQuery ?? '');

  return records.filter((record) => {
    const devices = [record.mainEquipment, ...record.seriesEquipments].filter(
      (device) => device !== null,
    );
    return (
      (!query || normalize(record.certificateNumber).includes(query)) &&
      matchesText(record.vendorName, vendor) &&
      (!equipment ||
        devices.some(
          (device) =>
            matchesText(device.name, equipment) ||
            matchesText(device.model, equipment),
        )) &&
      (!laboratory ||
        matchesText(record.laboratory?.institution, laboratory) ||
        matchesText(record.laboratory?.name, laboratory)) &&
      (!filters.expiresFrom || record.expiresOn >= filters.expiresFrom) &&
      (!filters.expiresTo || record.expiresOn <= filters.expiresTo) &&
      (!filters.certificateStatus ||
        record.certificateStatus === filters.certificateStatus)
    );
  });
}
