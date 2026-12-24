import assert from 'node:assert/strict';
import test from 'node:test';
import type { BakeryNewsItem } from '../shared/types/bakery.ts';
import {
  getNewsFilters,
  getNewsFilterError,
  filterNewsItems,
} from '../app/utils/news-filters.ts';
import { toNewsPage } from '../app/utils/message-lists.ts';

const item = (
  id: number,
  date: string,
  title = 'SEMI E187 bulletin',
  summary = 'Laboratory inspection details',
): BakeryNewsItem => ({
  id,
  date,
  title,
  summary,
  category: '',
  link: { kind: 'disabled', label: title, href: null, new_tab: false },
});
const items = [
  item(1, '2026-03-23'),
  item(
    2,
    '2026-04-15',
    'Official SEMI E187 announcement',
    '制度公告與工研院量測中心',
  ),
  item(3, '2026-08-30'),
  item(4, ''),
];
const defaults = getNewsFilters({});

test('date filters include both boundary dates and support either open end', () => {
  assert.deepEqual(
    filterNewsItems(items, {
      ...defaults,
      dateFrom: '2026-03-23',
      dateTo: '2026-04-15',
    }).map((row) => row.id),
    [1, 2],
  );
  assert.deepEqual(
    filterNewsItems(items, { ...defaults, dateFrom: '2026-04-15' }).map(
      (row) => row.id,
    ),
    [2, 3],
  );
  assert.deepEqual(
    filterNewsItems(items, { ...defaults, dateTo: '2026-04-15' }).map(
      (row) => row.id,
    ),
    [1, 2],
  );
  assert.deepEqual(filterNewsItems(items, defaults), items);
});

test('title and content filters search their own fields and combine with dates', () => {
  const filters = getNewsFilters({
    date_from: '2026-04-15',
    date_to: '2026-04-15',
    title: '  ｓｅｍｉ  ',
    content: '  量測中心 ',
  });
  assert.deepEqual(
    filterNewsItems(items, filters).map((row) => row.id),
    [2],
  );
  assert.deepEqual(
    filterNewsItems(items, { ...defaults, titleKeyword: 'Laboratory' }),
    [],
  );
  assert.deepEqual(
    filterNewsItems(items, { ...defaults, contentKeyword: 'Official' }),
    [],
  );
  assert.deepEqual(
    filterNewsItems(items, { ...defaults, contentKeyword: 'laboratory' }).map(
      (row) => row.id,
    ),
    [1, 3, 4],
  );
  assert.deepEqual(
    filterNewsItems(items, { ...defaults, titleKeyword: '.*' }),
    [],
  );
});

test('invalid calendar dates and reversed ranges show an error and do not widen the result set', () => {
  for (const dateFrom of [
    '2026-02-30',
    '2026-13-01',
    '2026-1-01',
    'not-a-date',
  ]) {
    const filters = { ...defaults, dateFrom };
    assert.equal(getNewsFilterError(filters), 'invalidDate');
    assert.deepEqual(filterNewsItems(items, filters), []);
  }
  assert.equal(
    getNewsFilterError({ ...defaults, dateFrom: '2024-02-29' }),
    null,
  );
  const reversed = {
    ...defaults,
    dateFrom: '2026-08-30',
    dateTo: '2026-03-23',
  };
  assert.equal(getNewsFilterError(reversed), 'invalidRange');
  assert.deepEqual(filterNewsItems(items, reversed), []);
});

test('filtering precedes pagination, preserves source order, and never changes maintained data', () => {
  const source = Array.from({ length: 32 }, (_, index) =>
    item(
      index,
      '2026-04-15',
      index % 2 === 0 ? 'Matched title' : 'Other title',
    ),
  );
  const original = structuredClone(source);
  const result = filterNewsItems(source, {
    ...defaults,
    titleKeyword: 'matched',
  });
  assert.equal(result.length, 16);
  assert.deepEqual(
    toNewsPage(result, 2).items.map((row) => row.id),
    [30],
  );
  assert.deepEqual(source, original);
  assert.deepEqual(
    filterNewsItems([item(40, '2026-04-15', '公告資訊')], {
      ...defaults,
      titleKeyword: 'matched',
    }),
    [],
  );
});

test('URL filters trim text and ignore unrelated routing and array parameters', () => {
  assert.deepEqual(
    getNewsFilters({
      list: '2',
      page: '9',
      title: '  E187  ',
      content: ['a', 'b'],
    }),
    {
      dateFrom: '',
      dateTo: '',
      titleKeyword: 'E187',
      contentKeyword: '',
    },
  );
});
