import assert from 'node:assert/strict';
import test from 'node:test';
import { getHomeNewsPresentation } from '../app/utils/message-lists.ts';
import type { BakeryStreamBlock } from '../shared/types/bakery.ts';

const legacy: BakeryStreamBlock[] = [
  {
    id: 'legacy-news',
    type: 'card_grid',
    value: {
      heading: '最新消息',
      introduction: '',
      eyebrow: '',
      display_mode: 'news_list',
      layout: 'three',
      cards: [
        {
          number: '',
          date: null,
          title: 'OLD_HOME_CONTENT',
          summary: 'Old summary',
          eyebrow: '',
          link: null,
        },
      ],
    },
  },
];
const sections = [
  {
    id: 'managed-news',
    heading: '最新消息',
    introduction: 'Managed introduction',
    items: [
      {
        id: 7,
        date: '2026-12-28',
        title: 'PUBLISHED_CHINESE_ONLY',
        summary: '中'.repeat(1000),
        category: '',
        link: {
          kind: 'disabled' as const,
          href: null,
          label: '',
          new_tab: false,
        },
      },
    ],
  },
  {
    id: 'managed-announcements',
    heading: '公告資訊',
    introduction: '',
    items: [],
  },
];

test('managed publications replace legacy home messages and preserve long summaries', () => {
  const result = getHomeNewsPresentation(legacy, sections);
  assert.equal(result.sections[0]?.items[0]?.title, 'PUBLISHED_CHINESE_ONLY');
  assert.equal(result.sections[0]?.items[0]?.summary?.length, 1000);
  assert.equal(result.sections.length, 2);
  assert.equal(result.after.length, 0);
});

test('an empty published language never resurrects old homepage messages', () => {
  const result = getHomeNewsPresentation(legacy, [
    { ...sections[0]!, items: [] },
    sections[1]!,
  ]);
  assert.equal(result.sections[0]?.items.length, 0);
  assert.equal(result.sections[1]?.items.length, 0);
});

test('sites that have not switched to management retain local home messages', () => {
  const result = getHomeNewsPresentation(legacy, null);
  assert.equal(result.sections[0]?.items[0]?.title, 'OLD_HOME_CONTENT');
});
