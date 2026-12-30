export type CertificateStatus =
  | 'pending'
  | 'valid'
  | 'expired'
  | 'suspended'
  | 'revoked';

export interface CertificateLocalizedText {
  zh: string;
  en: string;
}

export interface CertificateEquipment {
  name: CertificateLocalizedText;
  model: CertificateLocalizedText;
}

export interface CertificateLaboratory {
  institution: CertificateLocalizedText;
  name: CertificateLocalizedText;
}

export interface CertificateRegistryRecord {
  certificateNumber: string;
  currentVersion: string;
  expiresOn: string;
  certificateStatus: CertificateStatus;
  vendorName: CertificateLocalizedText | null;
  laboratory: CertificateLaboratory | null;
  mainEquipment: CertificateEquipment | null;
  seriesEquipments: CertificateEquipment[];
}

export interface CertificateListResponse {
  success: true;
  code: number;
  message: string;
  data: CertificateRegistryRecord[];
}
