import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  BakeryCardGridBlock,
  BakeryStreamBlock,
} from '../shared/types/bakery.ts';
import {
  getHomeNewsPresentation,
  getHomeMessageSection,
  toNewsPage,
} from '../app/utils/message-lists.ts';

function grid(id: string, dates: Array<string | null>): BakeryCardGridBlock {
  return {
    id,
    type: 'card_grid',
    value: {
      heading: id,
      introduction: `Introduction ${id}`,
      eyebrow: '',
      display_mode: 'news_list',
      content_source: 'local',
      layout: 'two',
      cards: dates.map((date, index) => ({
        number: '20260101',
        date,
        title: `${id}-${index}`,
        summary: `Summary ${id}-${index}`,
        eyebrow: 'Hidden category',
        link: {
          kind: 'internal',
          label: 'Open document',
          href: '/zh-tw/resources/#documents-table',
          new_tab: false,
        },
      })),
    },
  };
}

test('home keeps each maintained list separate with its own title, introduction, latest three and pagination', () => {
  const first = grid('Renamed updates', [
    ...Array.from({ length: 15 }, () => '2026-03-01'),
    '2026-12-21',
  ]);
  const second = grid('announcements', ['2026-12-20', '2026-12-22']);
  const input = [first, second];
  const original = structuredClone(input);
  const result = getHomeNewsPresentation(input);
  assert.equal(result.sections.length, 2);
  const updates = result.sections[0]!;
  const notices = result.sections[1]!;
  assert.equal(updates.heading, 'Renamed updates');
  assert.equal(notices.introduction, 'Introduction announcements');
  assert.deepEqual(
    toNewsPage(updates.items, 1, 3).items.map((item) => item.id),
    ['Renamed updates-15', 'Renamed updates-0', 'Renamed updates-1'],
  );
  assert.deepEqual(
    notices.items.map((item) => item.id),
    ['announcements-1', 'announcements-0'],
  );
  assert.equal(updates.items[0]!.summary, 'Summary Renamed updates-15');
  assert.equal(
    updates.items[0]!.link.href,
    '/zh-tw/resources/#documents-table',
  );
  assert.deepEqual(
    toNewsPage(updates.items, 2).items.map((item) => item.id),
    ['Renamed updates-14'],
  );
  assert.equal(toNewsPage(notices.items, 999).page, 1);
  assert.deepEqual(input, original);
});

test('home preserves ordinary content and opt-in website lists without classifying lists by editable titles', () => {
  const ordinary = grid('ordinary', ['2026-12-01']);
  ordinary.value.display_mode = 'cards';
  const website = grid('website', ['2026-12-01']);
  website.value.content_source = 'site_news';
  const paragraph: BakeryStreamBlock = {
    id: 'paragraph',
    type: 'paragraph_block',
    value: '<p>Keep this text</p>',
  };
  const first = grid('公告資訊', ['2026-12-03']);
  const second = grid('Custom updates', ['2026-12-02']);
  const result = getHomeNewsPresentation([
    ordinary,
    first,
    paragraph,
    second,
    website,
  ]);
  assert.deepEqual(result.before, [ordinary]);
  assert.deepEqual(result.after, [paragraph, website]);
  assert.deepEqual(
    result.sections.map((item) => item.heading),
    ['公告資訊', 'Custom updates'],
  );
  assert.deepEqual(getHomeNewsPresentation([ordinary, website]), {
    before: [ordinary, website],
    after: [],
    sections: [],
  });
});

test('list selection never falls back to another category for an unavailable or malformed selector', () => {
  const sections = getHomeNewsPresentation([
    grid('latest', ['2026-12-01']),
    grid('公告資訊', []),
  ]).sections;
  assert.equal(getHomeMessageSection(sections, undefined), sections[0]);
  assert.equal(getHomeMessageSection(sections, '1'), sections[0]);
  assert.equal(getHomeMessageSection(sections, '2'), sections[1]);
  assert.deepEqual(getHomeMessageSection(sections, '2')?.items, []);
  for (const value of ['0', '3', '-1', '1.5', 'oops', '99999999999', ['2']]) {
    assert.equal(getHomeMessageSection(sections, value), undefined);
  }
  assert.equal(getHomeMessageSection(sections.slice(0, 1), '2'), undefined);
});

test('each list keeps undated items last and does not deduplicate matching titles', () => {
  const block = grid('news', [null, '2026-02-30', '2026-12-01', '2026-12-01']);
  block.value.cards[2]!.title = 'Same title';
  block.value.cards[3]!.title = 'Same title';
  const section = getHomeNewsPresentation([block]).sections[0]!;
  assert.deepEqual(
    section.items.map((item) => item.id),
    ['news-2', 'news-3', 'news-0', 'news-1'],
  );
  assert.equal(section.items[2]!.date, '');
  assert.equal(section.items[3]!.date, '');
  assert.equal(new Set(section.items.map((item) => item.id)).size, 4);
  assert.deepEqual(toNewsPage([], 2), {
    source: 'local',
    items: [],
    total_count: 0,
    page: 1,
    page_size: 15,
    total_pages: 1,
  });
});
