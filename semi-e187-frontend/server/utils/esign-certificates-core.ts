import type {
  CertificateEquipment,
  CertificateLaboratory,
  CertificateLocalizedText,
  CertificateRegistryRecord,
  CertificateStatus,
} from '../../shared/types/esign.ts';
import { isCertificateDate } from '../../app/utils/certificate-date.ts';

const statusMap: Record<string, CertificateStatus> = {
  PENDING: 'pending',
  VALID: 'valid',
  EXPIRED: 'expired',
  SUSPENDED: 'suspended',
  REVOKED: 'revoked',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function invalidPayload(): Error {
  return new Error('電子證書 API 回傳格式不正確。');
}

function localizedText(value: unknown): CertificateLocalizedText {
  if (
    !isRecord(value) ||
    typeof value.zh !== 'string' ||
    typeof value.en !== 'string'
  ) {
    throw invalidPayload();
  }
  return { zh: value.zh, en: value.en };
}

function equipment(value: unknown): CertificateEquipment {
  if (!isRecord(value)) throw invalidPayload();
  return { name: localizedText(value.name), model: localizedText(value.model) };
}

function laboratory(value: unknown): CertificateLaboratory {
  if (!isRecord(value)) throw invalidPayload();
  return {
    institution: localizedText(value.institution),
    name: localizedText(value.name),
  };
}

export function normalizeESignBaseUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('尚未設定 ESIGN_API_BASE_URL。');
  }

  const url = new URL(trimmed);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('電子證書 API Base URL 必須使用 HTTP 或 HTTPS。');
  }

  return url.toString().replace(/\/+$/, '');
}

export function toCertificateRegistryRecords(
  payload: unknown,
): CertificateRegistryRecord[] {
  if (
    !isRecord(payload) ||
    payload.success !== true ||
    payload.code !== 200 ||
    typeof payload.message !== 'string' ||
    !Array.isArray(payload.data)
  ) {
    throw invalidPayload();
  }

  return payload.data.map((item) => {
    if (!isRecord(item)) {
      throw invalidPayload();
    }

    // The API determines expiry and preserves suspended/revoked statuses.
    const status =
      typeof item.status === 'string' ? statusMap[item.status] : undefined;
    if (
      !isNonEmptyString(item.certificateNo) ||
      !isNonEmptyString(item.currentVersionNo) ||
      !status ||
      !isCertificateDate(item.expiresAt)
    ) {
      throw invalidPayload();
    }

    // Missing v1.1 fields are tolerated for servers still returning v1.0.
    if (
      item.seriesEquipments !== undefined &&
      !Array.isArray(item.seriesEquipments)
    ) {
      throw invalidPayload();
    }

    return {
      certificateNumber: item.certificateNo,
      currentVersion: item.currentVersionNo,
      expiresOn: item.expiresAt,
      certificateStatus: status,
      vendorName:
        item.vendorName == null ? null : localizedText(item.vendorName),
      laboratory: item.laboratory == null ? null : laboratory(item.laboratory),
      mainEquipment:
        item.mainEquipment == null ? null : equipment(item.mainEquipment),
      seriesEquipments: (item.seriesEquipments ?? []).map(equipment),
    };
  });
}

export interface ESignErrorDetails {
  statusCode: number;
  statusMessage: string;
}

export function toESignErrorDetails(_error: unknown): ESignErrorDetails {
  return {
    statusCode: 502,
    statusMessage: '目前無法連線到電子證書服務。',
  };
}
