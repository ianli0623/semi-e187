import assert from 'node:assert/strict';
import test from 'node:test';
import { toCertificateRegistryRecords } from '../server/utils/esign-certificates-core.ts';
import {
  filterComplianceRegistryRecords,
  getCertificateText,
  getCertificateFilterError,
} from '../app/utils/compliance-registry.ts';

const details = {
  vendorName: {
    zh: '範例工業股份有限公司',
    en: 'Example Industrial Co., Ltd.',
  },
  laboratory: {
    institution: { zh: '範例檢測機構', en: 'Example Testing Institution' },
    name: { zh: '資訊安全實驗室', en: 'Cybersecurity Laboratory' },
  },
  mainEquipment: {
    name: { zh: '12吋晶圓壓模機', en: '12-inch Wafer Laminator' },
    model: { zh: 'ABC-12D', en: 'ABC-12D' },
  },
  seriesEquipments: [
    {
      name: { zh: '8吋晶圓壓模機', en: '8-inch Wafer Laminator' },
      model: { zh: 'ABC-08D', en: 'ABC-08D' },
    },
  ],
};

function records() {
  return toCertificateRegistryRecords({
    success: true,
    code: 200,
    message: 'OK',
    data: [
      {
        certificateNo: 'CERT-A',
        currentVersionNo: 'V2',
        status: 'VALID',
        expiresAt: '2027-12-31',
        ...details,
      },
      {
        certificateNo: 'CERT-B',
        currentVersionNo: 'V1',
        status: 'SUSPENDED',
        expiresAt: '2027-06-30',
        vendorName: null,
        laboratory: null,
        mainEquipment: null,
        seriesEquipments: [],
      },
      {
        certificateNo: 'CERT-C',
        currentVersionNo: 'V1',
        status: 'EXPIRED',
        expiresAt: '2026-12-31',
        ...details,
        vendorName: { zh: '另一家廠商', en: 'Another Vendor' },
      },
    ],
  });
}

const empty = {
  query: '',
  vendorQuery: '',
  equipmentQuery: '',
  laboratoryQuery: '',
  certificateStatus: '' as const,
  expiresFrom: '',
  expiresTo: '',
};

test('v1.1 adapter preserves bilingual organizations and all equipment without invented columns', () => {
  assert.deepEqual(records()[0], {
    certificateNumber: 'CERT-A',
    currentVersion: 'V2',
    expiresOn: '2027-12-31',
    certificateStatus: 'valid',
    ...details,
  });
  assert.equal(records()[1]?.vendorName, null);
  assert.deepEqual(records()[1]?.seriesEquipments, []);
});

test('new nullable fields remain compatible with the previous API response', () => {
  const [record] = toCertificateRegistryRecords({
    success: true,
    code: 200,
    message: 'OK',
    data: [
      {
        certificateNo: 'OLD',
        currentVersionNo: 'V1',
        status: 'PENDING',
        expiresAt: '2027-12-31',
      },
    ],
  });
  assert.equal(record?.vendorName, null);
  assert.equal(record?.laboratory, null);
  assert.equal(record?.mainEquipment, null);
  assert.deepEqual(record?.seriesEquipments, []);
  assert.equal(record?.certificateStatus, 'pending');
});

test('vendor searches match either language, case and full-width text', () => {
  for (const vendorQuery of ['範例工業', '  EXAMPLE  ', 'Ｅｘａｍｐｌｅ']) {
    assert.deepEqual(
      filterComplianceRegistryRecords(records(), { ...empty, vendorQuery }).map(
        (r) => r.certificateNumber,
      ),
      ['CERT-A'],
    );
  }
});

test('equipment searches cover main and series equipment names and models', () => {
  for (const equipmentQuery of [
    '12吋',
    '12-INCH',
    'ABC-12D',
    '8吋',
    '8-inch',
    'abc-08d',
  ]) {
    assert.deepEqual(
      filterComplianceRegistryRecords(records(), {
        ...empty,
        equipmentQuery,
      }).map((r) => r.certificateNumber),
      ['CERT-A', 'CERT-C'],
    );
  }
});

test('laboratory search covers institution and laboratory names in both languages', () => {
  for (const laboratoryQuery of [
    '檢測機構',
    '資訊安全',
    'Testing Institution',
    'CYBERSECURITY',
  ]) {
    assert.deepEqual(
      filterComplianceRegistryRecords(records(), {
        ...empty,
        laboratoryQuery,
      }).map((r) => r.certificateNumber),
      ['CERT-A', 'CERT-C'],
    );
  }
});

test('expiry filters include both boundaries and allow an open-ended range', () => {
  assert.deepEqual(
    filterComplianceRegistryRecords(records(), {
      ...empty,
      expiresFrom: '2027-06-30',
      expiresTo: '2027-12-31',
    }).map((r) => r.certificateNumber),
    ['CERT-A', 'CERT-B'],
  );
  assert.deepEqual(
    filterComplianceRegistryRecords(records(), {
      ...empty,
      expiresTo: '2026-12-31',
    }).map((r) => r.certificateNumber),
    ['CERT-C'],
  );
  assert.deepEqual(
    filterComplianceRegistryRecords(records(), {
      ...empty,
      expiresFrom: '2027-12-31',
    }).map((r) => r.certificateNumber),
    ['CERT-A'],
  );
});

test('all criteria combine with AND and reset criteria retain all records', () => {
  assert.deepEqual(
    filterComplianceRegistryRecords(records(), {
      ...empty,
      query: ' cert-a ',
      vendorQuery: 'example',
      equipmentQuery: 'abc-08d',
      laboratoryQuery: '資訊安全',
      certificateStatus: 'valid',
      expiresFrom: '2027-12-31',
      expiresTo: '2027-12-31',
    }).map((r) => r.certificateNumber),
    ['CERT-A'],
  );
  assert.deepEqual(
    filterComplianceRegistryRecords(records(), {
      ...empty,
      vendorQuery: 'example',
      certificateStatus: 'suspended',
    }),
    [],
  );
  assert.deepEqual(
    filterComplianceRegistryRecords(records(), empty),
    records(),
  );
});

test('invalid dates and reversed ranges cannot return unfiltered certificates', () => {
  for (const dates of [
    { expiresFrom: '2027-02-29' },
    { expiresTo: 'not-a-date' },
    { expiresFrom: '2028-01-01', expiresTo: '2027-01-01' },
  ]) {
    assert.deepEqual(
      filterComplianceRegistryRecords(records(), { ...empty, ...dates }),
      [],
    );
  }
});

test('v1.1 adapter rejects malformed nested values instead of displaying objects', () => {
  for (const bad of [
    { vendorName: 'Company' },
    { laboratory: { institution: null, name: {} } },
    {
      mainEquipment: { name: { zh: '設備', en: 1 }, model: { zh: '', en: '' } },
    },
    { seriesEquipments: [null] },
    { expiresAt: '2027-02-30' },
  ]) {
    assert.throws(
      () =>
        toCertificateRegistryRecords({
          success: true,
          code: 200,
          message: 'OK',
          data: [
            {
              certificateNo: 'BAD',
              currentVersionNo: 'V1',
              status: 'VALID',
              expiresAt: '2027-12-31',
              ...details,
              ...bad,
            },
          ],
        }),
      /格式不正確/,
    );
  }
});

test('localized certificate labels prefer the current language and fall back for missing translations', () => {
  assert.equal(
    getCertificateText(details.vendorName, 'zh-tw'),
    '範例工業股份有限公司',
  );
  assert.equal(
    getCertificateText(details.vendorName, 'en'),
    'Example Industrial Co., Ltd.',
  );
  assert.equal(getCertificateText({ zh: '設備', en: '  ' }, 'en'), '設備');
  assert.equal(
    getCertificateText({ zh: '', en: 'Equipment' }, 'zh-tw'),
    'Equipment',
  );
  assert.equal(getCertificateText(null, 'en'), '-');
  assert.equal(getCertificateText({ zh: '', en: '' }, 'en'), '-');
});

test('date validation distinguishes invalid input from a reversed interval', () => {
  assert.equal(
    getCertificateFilterError({ ...empty, expiresFrom: '2027-02-29' }),
    'invalidDate',
  );
  assert.equal(
    getCertificateFilterError({
      ...empty,
      expiresFrom: '2028-01-01',
      expiresTo: '2027-01-01',
    }),
    'invalidRange',
  );
  assert.equal(
    getCertificateFilterError({ ...empty, expiresFrom: '2028-02-29' }),
    null,
  );
});
