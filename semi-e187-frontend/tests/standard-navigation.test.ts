import assert from 'node:assert/strict';
import test from 'node:test';
import * as presentation from '../app/utils/site-presentation.ts';
import type { BakeryStandardPage } from '../shared/types/bakery.ts';

const page: BakeryStandardPage = {
  id: 1,
  meta: { type: 'base.StandardPage', slug: 'about' },
  title: '認識標準',
  introduction: '',
  section_kicker: 'ABOUT SEMI E187',
  section_heading: '關於標準與背景介紹',
  secondary_section_kicker: '',
  secondary_section_heading: '',
  secondary_section_introduction: '',
  image_hero: null,
  body: [
    { id: 'intro', type: 'paragraph_block', value: '<p>背景介紹內文</p>' },
    {
      id: 'domains',
      type: 'card_grid',
      value: {
        eyebrow: '',
        heading: 'SEMI E187 標準涵蓋四大面向',
        introduction: '四個資安面向',
        layout: 'four',
        cards: [
          {
            number: '01',
            eyebrow: '',
            title: '作業系統規範',
            summary: '作業系統',
            link: null,
          },
          {
            number: '02',
            eyebrow: '',
            title: '網路安全',
            summary: '網路',
            link: null,
          },
          {
            number: '03',
            eyebrow: '',
            title: '端點保護',
            summary: '端點',
            link: null,
          },
          {
            number: '04',
            eyebrow: '',
            title: '安全監控',
            summary: '監控',
            link: null,
          },
        ],
      },
    },
  ],
};

test('about submenu separates background, domains and scheme destinations', () => {
  const getLinks = Reflect.get(presentation, 'getNavigationChildLinks');
  assert.equal(typeof getLinks, 'function');
  const labels = {
    background: '標準與背景介紹',
    domains: 'SEMI E187 四大面向',
    scheme: '驗證制度說明',
  };
  assert.deepEqual(
    getLinks('about', labels).map(
      ({ label, path }: { label: string; path: string }) => ({ label, path }),
    ),
    [
      { label: labels.background, path: '/about/' },
      { label: labels.domains, path: '/about/?section=domains' },
      { label: labels.scheme, path: '/certification-scheme/' },
    ],
  );
  assert.deepEqual(getLinks('resources', labels), []);
});

test('about navigation highlights only the displayed background or domains page in either language', () => {
  for (const locale of ['zh-tw', 'en']) {
    for (const [query, selected] of [
      ['', 'background'],
      ['?section=background', 'background'],
      ['?section=domains', 'domains'],
      ['?section=unknown', 'background'],
      ['?section=domains&section=background', 'background'],
    ]) {
      for (const view of ['background', 'domains']) {
        const destination = `/${locale}/about/${view === 'domains' ? '?section=domains' : ''}`;
        assert.equal(
          presentation.isNavigationChildActive(
            destination,
            `/${locale}/about${query}`,
          ),
          view === selected,
        );
      }
    }
  }
  assert.equal(
    presentation.getNavigationLabels((key) => `translated:${key}`).background,
    'translated:navigation.standardBackground',
  );
});

test('site map exposes the background page separately from the domains section', () => {
  const links = presentation.getNavigationChildLinks('about', {
    background: '標準與背景介紹',
    domains: 'SEMI E187 四大面向',
    scheme: '驗證制度說明',
  });
  const items = presentation.getSiteMapItems(
    [{ id: 1, title: '認識標準', slug: 'about', path: '/about/' }],
    '首頁',
    '聯絡我們',
    '',
    null,
    (label, destination) => `${destination}:${label}`,
    links,
  );
  assert.deepEqual(
    items[0]?.children?.map(({ description }) => description),
    ['page:標準與背景介紹', 'section:SEMI E187 四大面向', 'page:驗證制度說明'],
  );
});

test('background view contains only its introduction and preserves the CMS body', () => {
  const getView = Reflect.get(presentation, 'getAboutPagePresentation');
  assert.equal(typeof getView, 'function');
  const before = JSON.stringify(page);
  const { sections } = getView(page, 'background');
  assert.equal(sections.length, 1);
  assert.equal(sections[0].title, '關於標準與背景介紹');
  assert.equal(sections[0].introductionHtml, '<p>背景介紹內文</p>');
  assert.deepEqual(sections[0].body, []);
  assert.equal(sections[0].layout, 'stacked');
  assert.equal(JSON.stringify(page), before);
});

test('domains view contains only four cards with one page heading', () => {
  const getView = Reflect.get(presentation, 'getAboutPagePresentation');
  assert.equal(typeof getView, 'function');
  const before = JSON.stringify(page);
  const { sections } = getView(page, 'domains');
  assert.equal(sections[0].title, 'SEMI E187 標準涵蓋四大面向');
  assert.equal(sections[0].introductionHtml, '');
  assert.equal(sections[0].introduction, '四個資安面向');
  assert.equal(sections[0].body.length, 1);
  assert.equal(sections[0].body[0].value.cards.length, 4);
  assert.equal(sections[0].body[0].value.heading, '');
  assert.equal(JSON.stringify(page), before);
});

test('default and invalid section values display only the background content', () => {
  const getView = Reflect.get(presentation, 'getAboutPagePresentation');
  assert.equal(typeof getView, 'function');
  for (const value of [undefined, '', 'other', ['domains']]) {
    assert.deepEqual(getView(page, value), getView(page, 'background'));
    assert.equal(getView(page, value).sections[0].title, '關於標準與背景介紹');
    assert.deepEqual(getView(page, value).sections[0].body, []);
  }
});

test('missing domain cards never cause background text to leak into the domains view', () => {
  const getView = Reflect.get(presentation, 'getAboutPagePresentation');
  assert.equal(typeof getView, 'function');
  assert.deepEqual(
    getView({ ...page, body: page.body.slice(0, 1) }, 'domains').sections,
    [],
  );
});
