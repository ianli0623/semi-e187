import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';

test('ecosystem renders one submenu destination and leaves secondary card grids in the fallback untouched', async () => {
  let fallback = false;
  let hideCases = false;
  const grid = (id: string, titles: string[]) => ({
    id,
    type: 'card_grid',
    value: {
      heading: '',
      introduction: '',
      eyebrow: 'Overview metadata',
      layout: 'two',
      cards: titles.map((title) => ({
        title,
        summary: `${title} summary`,
        number: '2026',
        date: '2026-12-14',
        eyebrow: 'Card metadata',
        link:
          title === 'Solution providers'
            ? {
                label: 'Find solutions',
                href: 'https://example.com/solutions',
                kind: 'external',
                new_tab: true,
              }
            : null,
      })),
    },
  });
  const cms = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url?.startsWith('/api/site-settings/')) {
      response.end(
        JSON.stringify({
          locale: 'en',
          home_page_id: 1,
          home_path: '/en/',
          brand_label: '',
          title_suffix: '',
          site_name: 'SEMI E187',
          site_tagline: '',
          footer_introduction: '',
          organisation_text: '',
          footer_logo: null,
          navigation: [
            {
              id: 5,
              title: 'Ecosystem',
              slug: 'ecosystem',
              path: '/en/ecosystem/',
              hidden_child_ids: hideCases ? ['ecosystem-cases'] : [],
            },
            {
              id: 6,
              title: 'About',
              slug: 'about',
              path: '/en/about/',
            },
          ],
          contact: {
            heading: '',
            name: '',
            context: '',
            phone: '',
            phone_href: '',
            email: '',
          },
        }),
      );
      return;
    }
    response.end(
      JSON.stringify({
        items: [
          {
            id: 2,
            title: 'Ecosystem',
            introduction: '',
            section_heading: 'Ecosystem',
            secondary_section_heading: 'Original case heading',
            meta: { slug: 'ecosystem', seo_title: '', search_description: '' },
            body: fallback
              ? [
                  grid('overview', ['Incomplete overview']),
                  grid('unrelated', ['Unrelated A', 'Unrelated B']),
                ]
              : [grid('overview', ['Equipment cases', 'Solution providers'])],
          },
        ],
      }),
    );
  });
  cms.listen(0, '127.0.0.1');
  await once(cms, 'listening');
  const address = cms.address();
  assert(address && typeof address !== 'string');
  let output = '';
  let origin = '';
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
    output += chunk.toString();
    origin = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0] ?? '';
  });
  server.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });
  try {
    const deadline = Date.now() + 20_000;
    while (!origin && Date.now() < deadline && server.exitCode === null) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert(origin, `Built server did not start: ${output}`);
    for (const tab of ['cases', 'solutions']) {
      const response = await fetch(`${origin}/en/ecosystem?tab=${tab}`, {
        signal: AbortSignal.timeout(5_000),
      });
      assert.equal(response.status, 200);
      const html = (await response.text()).replace(
        /<script\b[^>]*>[\s\S]*?<\/script>/g,
        '',
      );
      assert.doesNotMatch(html, /role="(?:tablist|tab|tabpanel)"/);
      assert.match(html, /href="\/en\/ecosystem\/?\?tab=cases"/);
      assert.match(html, /href="\/en\/ecosystem\/?\?tab=solutions"/);
      const submenu = html.match(
        /<ul\b[^>]*id="navigation-submenu-5"[^>]*>[\s\S]*?<\/ul>/,
      )?.[0];
      assert(submenu, 'Ecosystem submenu should be rendered');
      const navigation = html.match(
        /<nav\b[^>]*id="primary-navigation"[^>]*>[\s\S]*?<\/nav>/,
      )?.[0];
      assert(navigation);
      assert.match(
        navigation,
        /<a\b(?=[^>]*class="[^"]*\bnav-link\b)(?=[^>]*href="\/en\/ecosystem\/?\?tab=cases")(?=[^>]*aria-current="location")[^>]*>/,
      );
      const currentSubmenuLinks = (submenu.match(/<a\b[^>]*>/g) || []).filter(
        (link) =>
          /href="\/en\/ecosystem\/?\?tab=/.test(link) &&
          /aria-current="page"/.test(link),
      );
      assert.equal(currentSubmenuLinks.length, 1);
      assert.match(
        currentSubmenuLinks[0],
        new RegExp(`href="/en/ecosystem/?\\?tab=${tab}"`),
      );
      assert.equal((html.match(/id="ecosystem-panel-/g) || []).length, 1);
      assert.match(html, new RegExp(`id="ecosystem-panel-${tab}"`));
      assert.equal(
        /<section\b[^>]*id="case-studies"/.test(html),
        false,
        'Case content must not introduce a duplicate named region',
      );
      assert.doesNotMatch(html, /id="ecosystem-tab-/);
      assert.match(html, /class="section-eyebrow"[^>]*>Overview metadata/);
      assert.match(html, /class="section-eyebrow"[^>]*>\s*2026\s*<\/p>/);
      assert.match(html, /<time datetime="2026-12-14">2026-12-14<\/time>/);
      assert.doesNotMatch(html, /Card metadata/);
      assert.equal(
        (html.match(/id="case-studies"/g) || []).length,
        tab === 'cases' ? 1 : 0,
      );
      assert.equal(
        (html.match(/id="cases-heading"/g) || []).length,
        tab === 'cases' ? 1 : 0,
      );
      assert.match(
        html,
        tab === 'cases'
          ? /Equipment cases summary/
          : /Solution providers summary/,
      );
      assert.doesNotMatch(
        html,
        tab === 'cases'
          ? /Solution providers summary/
          : /Equipment cases summary/,
      );
      if (tab === 'solutions') {
        assert.match(
          html,
          /href="https:\/\/example.com\/solutions"[^>]*target="_blank"/,
        );
      }
      assert.equal((html.match(/<main\b/g) || []).length, 1);
      assert.equal((html.match(/<h1\b/g) || []).length, 1);
    }
    hideCases = true;
    for (const path of [
      '/en/ecosystem',
      '/en/ecosystem?tab=cases',
      '/en/ecosystem?tab=solutions',
      '/en/sitemap',
    ]) {
      const response = await fetch(origin + path, {
        signal: AbortSignal.timeout(5_000),
      });
      assert.equal(response.status, 200);
      const html = (await response.text()).replace(
        /<script\b[^>]*>[\s\S]*?<\/script>/g,
        '',
      );
      assert.match(html, /nav-item--ecosystem/);
      const navigation = html.match(
        /<nav\b[^>]*id="primary-navigation"[^>]*>[\s\S]*?<\/nav>/,
      )?.[0];
      assert(navigation);
      assert.match(
        navigation,
        /<a\b(?=[^>]*class="[^"]*\bnav-link\b)(?=[^>]*href="\/en\/ecosystem\/?\?tab=solutions")[^>]*>/,
      );
      const footer = html.match(
        /<nav\b[^>]*aria-label="Footer navigation"[^>]*>[\s\S]*?<\/nav>/,
      )?.[0];
      assert(footer);
      assert.match(footer, /href="\/en\/ecosystem\/?\?tab=solutions"/);
      const menu = html.match(
        /<ul\b[^>]*id="navigation-submenu-5"[^>]*>[\s\S]*?<\/ul>/,
      )?.[0];
      assert(menu);
      assert.doesNotMatch(menu, /href="\/en\/ecosystem\/?\?tab=cases"/);
      assert.match(menu, /href="\/en\/ecosystem\/?\?tab=solutions"/);
      if (path.includes('sitemap')) {
        const main = html.match(/<main\b[\s\S]*?<\/main>/)?.[0];
        assert(main);
        assert.doesNotMatch(main, /href="\/en\/ecosystem\/?\?tab=cases"/);
        assert.match(main, /href="\/en\/ecosystem\/?\?tab=solutions"/);
      }
      if (path.includes('tab=cases'))
        assert.match(html, /Equipment cases summary/);
      if (path.includes('tab=solutions'))
        assert.match(html, /Solution providers summary/);
      if (path === '/en/ecosystem') {
        const main = html.match(/<main\b[\s\S]*?<\/main>/)?.[0];
        assert(main);
        assert.match(main, /Solution providers summary/);
        assert.doesNotMatch(main, /Equipment cases summary|id="case-studies"/);
        assert.match(
          menu,
          /<a\b(?=[^>]*href="\/en\/ecosystem\/?\?tab=solutions")(?=[^>]*aria-current="page")[^>]*>/,
        );
      }
    }
    hideCases = false;
    const restored = await fetch(origin + '/en/ecosystem?tab=cases');
    assert.match(await restored.text(), /href="\/en\/ecosystem\/?\?tab=cases"/);
    const restoredParent = await fetch(origin + '/en/ecosystem');
    assert.match(await restoredParent.text(), /Equipment cases summary/);
    fallback = true;
    const response = await fetch(`${origin}/en/ecosystem`, {
      signal: AbortSignal.timeout(5_000),
    });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.doesNotMatch(html, /id="ecosystem-tab-/);
    assert.match(html, /Unrelated A/);
    assert.match(html, /Unrelated B/);
    assert.equal((html.match(/id="case-studies"/g) || []).length, 1);
    assert.equal((html.match(/id="cases-heading"/g) || []).length, 1);
  } finally {
    server.kill();
    if (server.exitCode === null) await once(server, 'exit');
    cms.closeAllConnections();
    await new Promise<void>((resolve) => cms.close(() => resolve()));
  }
});
