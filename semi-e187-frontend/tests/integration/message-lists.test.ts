import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';

test('home separates maintained lists and more pages keep independent data, descriptions and pagination', async () => {
  let newsRequests = 0;
  let updateCount = 16;
  let announcementCount = 17;
  let includeAnnouncementBlock = true;
  let managedEnabled = false;
  const cms = createServer((request, response) => {
    const url = new URL(request.url!, 'http://cms.test');
    response.setHeader('Content-Type', 'application/json');
    if (url.pathname.includes('site-settings')) {
      const locale = url.searchParams.get('locale');
      response.end(
        JSON.stringify({
          locale,
          home_page_id: locale === 'en' ? 2 : 1,
          site_name: 'SEMI E187',
          brand_label: '',
          title_suffix: '',
          site_tagline: '',
          footer_introduction: '',
          organisation_text: '',
          footer_logo: null,
          navigation: [],
          contact: {
            heading: '',
            name: '',
            context: '',
            phone: '',
            phone_href: '',
            email: '',
          },
          home_path: locale === 'en' ? '/en/' : '/zh-tw/',
        }),
      );
      return;
    }
    if (url.pathname.includes('/news/')) {
      newsRequests += 1;
      response.end(
        JSON.stringify({
          source: 'legacy',
          items: [],
          total_count: 0,
          page: 1,
          page_size: 15,
          total_pages: 1,
        }),
      );
      return;
    }
    const en = url.pathname.includes('/pages/2/');
    const card = (title: string, index = 0) => ({
      number: '20260830',
      date:
        title === 'ANNOUNCEMENT_16_END'
          ? '2026-12-22'
          : title.startsWith('ANNOUNCEMENT_')
            ? '2026-12-02'
            : title === 'UPDATE_15_END'
              ? '2026-12-21'
              : '2026-12-01',
      eyebrow: 'CATEGORY_MUST_STAY_HIDDEN',
      title,
      summary: `Summary ${title} ${index % 2 === 0 ? 'EVEN_CONTENT' : 'ODD_CONTENT'}`,
      link: {
        kind: 'external',
        label: 'Repeated label',
        href: `https://example.com/${index}`,
        new_tab: true,
      },
    });
    const block = (
      id: string,
      heading: string,
      mode: string,
      cards: unknown[],
    ) => ({
      id,
      type: 'card_grid',
      value: {
        heading,
        introduction: `Introduction ${id}`,
        eyebrow: '',
        display_mode: mode,
        content_source: 'local',
        layout: 'two',
        cards,
      },
    });
    response.end(
      JSON.stringify({
        id: 1,
        title: 'SEMI E187',
        meta: {},
        hero_slides: [],
        managed_messages: managedEnabled
          ? [
              {
                id: 'managed-news',
                heading: en ? 'Latest News' : '最新消息',
                introduction: '',
                items: en
                  ? []
                  : Array.from({ length: 4 }, (_, i) => ({
                      id: i + 1,
                      date: '2026-12-28',
                      title: `MANAGED_ZH_${i}`,
                      summary: '中'.repeat(1000),
                      category: '',
                      link: {
                        kind: 'disabled',
                        href: null,
                        label: '',
                        new_tab: false,
                      },
                    })),
              },
              {
                id: 'managed-announcements',
                heading: en ? 'Public Information' : '公告資訊',
                introduction: '',
                items: en
                  ? []
                  : [
                      {
                        id: 8,
                        date: '',
                        title: 'MANAGED_NOTICE',
                        summary: '公告摘要',
                        category: '',
                        link: {
                          kind: 'disabled',
                          href: null,
                          label: '',
                          new_tab: false,
                        },
                      },
                    ],
              },
            ]
          : null,
        body: [
          block('ordinary', 'Latest News', 'cards', [
            card('ORDINARY_CARD_MUST_REMAIN'),
          ]),
          block(
            'updates',
            en ? 'Renamed updates' : '重新命名的消息',
            'news_list',
            Array.from({ length: updateCount }, (_, i) =>
              card(`UPDATE_${i}_END`, i),
            ),
          ),
          ...(includeAnnouncementBlock
            ? [
                block(
                  'notices',
                  en ? 'Announcements' : '公告資訊',
                  'news_list',
                  Array.from({ length: announcementCount }, (_, i) =>
                    card(`ANNOUNCEMENT_${i}_END`, i),
                  ),
                ),
              ]
            : []),
        ],
      }),
    );
  });
  cms.listen(0, '127.0.0.1');
  await once(cms, 'listening');
  const address = cms.address();
  assert(address && typeof address !== 'string');
  let output = '',
    origin = '';
  const server = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: new URL('../..', import.meta.url),
    env: {
      ...process.env,
      NITRO_HOST: '127.0.0.1',
      NITRO_PORT: '0',
      NUXT_BAKERY_BASE_URL: `http://127.0.0.1:${address.port}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => {
    output += chunk;
    origin = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0] ?? '';
  });
  server.stderr.on('data', (chunk) => {
    output += chunk;
  });
  try {
    const deadline = Date.now() + 20_000;
    while (!origin && Date.now() < deadline && server.exitCode === null)
      await new Promise((resolve) => setTimeout(resolve, 50));
    assert(origin, output);
    for (const locale of ['zh-tw', 'en']) {
      const response = await fetch(`${origin}/${locale}/`);
      assert.equal(response.status, 200);
      const html = await response.text();
      const body = html.slice(html.indexOf('<body')).split('<script')[0];
      assert.match(body, /ORDINARY_CARD_MUST_REMAIN/);
      assert.doesNotMatch(body, /class="news-search"/);
      assert.equal((body.match(/class="news-list__items"/g) || []).length, 2);
      const updates = body.match(/id="home-news"[\s\S]*?<\/section>/)?.[0];
      const notices = body.match(/id="home-news-2"[\s\S]*?<\/section>/)?.[0];
      assert(updates && notices);
      for (const [section, prefix, other, newest] of [
        [updates, 'UPDATE_', 'ANNOUNCEMENT_', 'UPDATE_15_END'],
        [notices, 'ANNOUNCEMENT_', 'UPDATE_', 'ANNOUNCEMENT_16_END'],
      ]) {
        assert.equal(
          (section.match(/class="news-list__row"/g) || []).length,
          3,
        );
        assert.match(section, new RegExp(newest));
        assert.doesNotMatch(section, new RegExp(`${prefix}2_END`));
        assert.doesNotMatch(section, new RegExp(other));
        assert.doesNotMatch(section, /news-list__page-size/);
        assert(
          section.indexOf('<time') <
            section.indexOf('class="news-list__content"'),
        );
        assert.match(section, /role="tooltip"/);
        assert.match(section, /<p\b[^>]*\bhidden(?:\s|>)/);
        assert.match(section, new RegExp(`Summary ${prefix}`));
        assert.doesNotMatch(
          section,
          /news-pagination|news-list__category|CATEGORY_MUST_STAY_HIDDEN/,
        );
      }
      assert.match(updates, /Introduction updates/);
      assert.match(notices, /Introduction notices/);
      assert.match(updates, new RegExp(`href="/${locale}/news"`));
      assert.match(notices, new RegExp(`href="/${locale}/news\\?list=2"`));
      assert.match(notices, locale === 'en' ? /Announcements/ : /公告資訊/);
      const ids = [...body.matchAll(/\sid="([^"]+)"/g)].map(
        (match) => match[1],
      );
      assert.equal(new Set(ids).size, ids.length);
      for (const list of [1, 2]) {
        const prefix = list === 1 ? 'UPDATE_' : 'ANNOUNCEMENT_';
        const other = list === 1 ? 'ANNOUNCEMENT_' : 'UPDATE_';
        for (const page of [1, 2]) {
          const query =
            list === 1
              ? `page_size=10&page=${page}`
              : `list=2&page_size=10&page=${page}`;
          const response = await fetch(`${origin}/${locale}/news?${query}`);
          assert.equal(response.status, 200);
          const html = await response.text();
          const body = html.slice(html.indexOf('<body')).split('<script')[0];
          assert.equal((body.match(/<h1\b/g) || []).length, 1);
          assert.equal(
            (body.match(/class="news-list__row"/g) || []).length,
            page === 1 ? 10 : list === 1 ? 6 : 7,
          );
          assert.match(body, new RegExp(prefix));
          assert.doesNotMatch(body, new RegExp(other));
          assert.match(
            body,
            new RegExp(`Introduction ${list === 1 ? 'updates' : 'notices'}`),
          );
          assert.doesNotMatch(
            body,
            /ORDINARY_CARD_MUST_REMAIN|CATEGORY_MUST_STAY_HIDDEN/,
          );
          const expected =
            list === 1
              ? `href="/${locale}/news?page_size=10&amp;page=2#all-news-heading"`
              : `href="/${locale}/news?list=2&amp;page_size=10&amp;page=2#all-news-heading"`;
          assert(body.includes(expected), expected);
          if (list === 2)
            assert.match(
              html,
              /rel="canonical"[^>]*href="[^"]*news\/?\?list=2"/,
            );
        }
      }
    }

    // Search belongs to the selected full list, before its pagination.
    const readBody = async (query: string, locale = 'en') => {
      const response = await fetch(`${origin}/${locale}/news?${query}`);
      assert.equal(response.status, 200);
      const html = await response.text();
      return html.slice(html.indexOf('<body')).split('<script')[0];
    };
    const rowCount = (body: string) =>
      (body.match(/class="news-list__row"/g) || []).length;
    let filtered = await readBody('title=UPDATE_15_END');
    assert.equal(rowCount(filtered), 1);
    assert.match(filtered, /UPDATE_15_END/);
    assert.doesNotMatch(filtered, /ANNOUNCEMENT_/);
    assert.match(filtered, /class="news-search"/);
    for (const field of ['date_from', 'date_to'])
      assert.match(filtered, new RegExp(`type="date"[^>]*name="${field}"`));
    assert.match(filtered, /Title keyword/);
    assert.match(filtered, /Content keyword/);
    assert.match(filtered, /Clear filters/);
    assert.match(
      filtered,
      /<input\b(?=[^>]*name="title")(?=[^>]*value="UPDATE_15_END")/,
    );

    filtered = await readBody('date_from=2026-12-21&date_to=2026-12-21');
    assert.equal(rowCount(filtered), 1);
    assert.match(filtered, /UPDATE_15_END/);
    filtered = await readBody('date_from=2026-12-02');
    assert.equal(rowCount(filtered), 1);
    filtered = await readBody('date_to=2026-12-01');
    assert.equal(rowCount(filtered), 15);
    assert.doesNotMatch(filtered, /UPDATE_15_END/);

    filtered = await readBody(
      'list=2&title=announcement&content=ODD_CONTENT&date_from=2026-12-02&date_to=2026-12-02',
    );
    assert.equal(rowCount(filtered), 8);
    assert.doesNotMatch(filtered, /UPDATE_|EVEN_CONTENT|ANNOUNCEMENT_16_END/);
    assert.match(filtered, /Introduction notices/);
    // Title and summary are distinct search fields, not one combined field.
    filtered = await readBody('list=2&title=EVEN_CONTENT');
    assert.equal(rowCount(filtered), 0);
    assert.match(filtered, /No messages match these filters/);
    assert.match(filtered, /news-list__empty/);

    for (const [query, message] of [
      ['date_from=2026-02-30', 'Enter a valid date.'],
      [
        'date_from=2026-12-22&date_to=2026-12-01',
        'The start date must not be later than the end date.',
      ],
    ]) {
      filtered = await readBody(query);
      assert.equal(rowCount(filtered), 0);
      assert(filtered.includes(message));
      assert.match(filtered, /role="alert"/);
    }
    filtered = await readBody('content=EVEN_CONTENT', 'zh-tw');
    assert.match(filtered, /日期區間/);
    assert.match(filtered, /標題關鍵字/);
    assert.match(filtered, /內容關鍵詞/);
    assert.match(filtered, /清除條件/);

    announcementCount = 42;
    const filterQuery =
      'list=2&page_size=20&content=EVEN_CONTENT&date_from=2026-12-02&title=announcement';
    filtered = await readBody(filterQuery);
    assert.equal(rowCount(filtered), 20);
    assert(
      filtered.includes(
        `href="/en/news?list=2&amp;page_size=20&amp;content=EVEN_CONTENT&amp;date_from=2026-12-02&amp;title=announcement&amp;page=2#all-news-heading"`,
      ),
    );
    filtered = await readBody(`${filterQuery}&page=2`);
    assert.equal(rowCount(filtered), 1);
    assert.match(filtered, /ANNOUNCEMENT_40_END/);
    assert.doesNotMatch(filtered, /ODD_CONTENT|UPDATE_/);
    assert(
      filtered.includes(
        `href="/en/news?list=2&amp;page_size=20&amp;content=EVEN_CONTENT&amp;date_from=2026-12-02&amp;title=announcement#all-news-heading"`,
      ),
    );
    announcementCount = 17;

    // The default and every supported size work independently on each list.
    updateCount = 221;
    announcementCount = 221;
    for (const list of [1, 2]) {
      for (const size of [10, 20, 50, 100, 200]) {
        const query = `list=${list}&page_size=${size}`;
        for (const page of [1, 2]) {
          const body = await readBody(`${query}&page=${page}`);
          assert.equal(rowCount(body), Math.min(size, 221 - (page - 1) * size));
          const selector = body.match(
            /<select\b[^>]*name="page_size"[\s\S]*?<\/select>/,
          )?.[0];
          assert(selector);
          assert.deepEqual(
            [...selector.matchAll(/<option value="([0-9]+)"/g)].map((match) =>
              Number(match[1]),
            ),
            [10, 20, 50, 100, 200],
          );
          assert(selector.includes(`<option value="${size}" selected`));
          assert(
            body.includes(
              `href="/en/news?list=${list}&amp;page_size=${size}${page === 1 ? '&amp;page=2' : ''}#all-news-heading"`,
            ),
          );
        }
      }
    }
    for (const query of [
      '',
      'page_size=15',
      'page_size=1000',
      'page_size=10&page_size=50',
    ]) {
      const body = await readBody(query);
      assert.equal(rowCount(body), 20);
      assert.match(body, /<option value="20" selected/);
    }
    const chinese = await readBody('page_size=10', 'zh-tw');
    assert.match(chinese, /每頁筆數/);
    updateCount = 16;
    announcementCount = 17;

    updateCount = 0;
    let html = await (await fetch(`${origin}/en/news`)).text();
    let body = html.slice(html.indexOf('<body')).split('<script')[0];
    assert.match(body, /news-list__empty/);
    assert.doesNotMatch(body, /class="news-pagination"|ANNOUNCEMENT_/);
    updateCount = 16;
    announcementCount = 1;
    html = await (await fetch(`${origin}/en/news?list=2&page=999`)).text();
    body = html.slice(html.indexOf('<body')).split('<script')[0];
    let nav = body.match(
      /<nav\b[^>]*class="news-pagination"[\s\S]*?<\/nav>/,
    )?.[0];
    assert(nav, 'A nonempty one-page list still shows pagination');
    assert.equal((nav.match(/aria-disabled="true"/g) || []).length, 2);
    assert.match(nav, /aria-current="page"/);
    assert.doesNotMatch(body, /UPDATE_/);
    announcementCount = 0;
    html = await (await fetch(`${origin}/en/news?list=2`)).text();
    body = html.slice(html.indexOf('<body')).split('<script')[0];
    assert.match(body, /news-list__empty/);
    assert.doesNotMatch(body, /class="news-pagination"|UPDATE_/);
    for (const selector of ['0', '3', 'oops', '2&list=1']) {
      html = await (await fetch(`${origin}/en/news?list=${selector}`)).text();
      body = html.slice(html.indexOf('<body')).split('<script')[0];
      assert.match(body, /This list is not available/);
      assert.doesNotMatch(body, /class="news-list__row"/);
    }
    includeAnnouncementBlock = false;
    html = await (await fetch(`${origin}/en/news?list=2`)).text();
    body = html.slice(html.indexOf('<body')).split('<script')[0];
    assert.match(body, /This list is not available/);
    assert.doesNotMatch(body, /UPDATE_/);
    includeAnnouncementBlock = true;
    updateCount = 221;
    for (const [page, numbers, disabled] of [
      [1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 1],
      [11, [11, 12], 0],
      [12, [11, 12], 1],
    ] as const) {
      html = await (await fetch(`${origin}/en/news?page=${page}`)).text();
      body = html.slice(html.indexOf('<body')).split('<script')[0];
      nav = body.match(
        /<nav\b[^>]*class="news-pagination"[\s\S]*?<\/nav>/,
      )?.[0];
      assert(nav);
      assert.deepEqual(
        [...nav.matchAll(/aria-label="Go to page (\d+)"/g)].map((match) =>
          Number(match[1]),
        ),
        [...numbers],
      );
      assert.equal((nav.match(/aria-disabled="true"/g) || []).length, disabled);
      assert.match(nav, /class="news-pagination__ellipsis"/);
      const current = [...nav.matchAll(/<a\b[^>]*>/g)]
        .map((match) => match[0])
        .filter((tag) => tag.includes('aria-current="page"'));
      assert.equal(current.length, 1);
      assert.match(current[0]!, new RegExp(`aria-label="Go to page ${page}"`));
    }
    managedEnabled = true;
    for (const [path, expected, absent] of [
      [
        '/zh-tw/',
        ['MANAGED_ZH_0', 'MANAGED_ZH_2', 'MANAGED_NOTICE'],
        ['MANAGED_ZH_3', 'UPDATE_0_END'],
      ],
      ['/zh-tw/news', ['MANAGED_ZH_3'], ['MANAGED_NOTICE', 'UPDATE_0_END']],
      [
        '/zh-tw/news?list=2',
        ['MANAGED_NOTICE'],
        ['MANAGED_ZH_0', 'ANNOUNCEMENT_0_END'],
      ],
      ['/en/news', ['news-list__empty'], ['MANAGED_ZH_0', 'UPDATE_0_END']],
    ] as const) {
      const response = await fetch(`${origin}${path}`);
      assert.equal(response.status, 200);
      const html = await response.text();
      const visible = html.slice(html.indexOf('<body')).split('<script')[0]!;
      for (const text of expected)
        assert(visible.includes(text), `${path} should include ${text}`);
      for (const text of absent)
        assert(!visible.includes(text), `${path} should exclude ${text}`);
    }
    assert.equal(
      newsRequests,
      0,
      'local blocks must not fetch a separate message source',
    );
  } finally {
    server.kill();
    if (server.exitCode === null) await once(server, 'exit');
    cms.closeAllConnections();
    await new Promise<void>((resolve) => cms.close(() => resolve()));
  }
});
