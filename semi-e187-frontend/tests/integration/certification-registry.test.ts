import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';

test('certification embeds registry controls without blocking any tab on the certificate API', async () => {
  let registryRequests = 0;
  let registryResponds = false;
  const cms = createServer((request, response) => {
    const url = new URL(request.url!, 'http://cms.test');
    if (url.pathname === '/api/v1/external/certificates') {
      registryRequests += 1;
      if (registryResponds) {
        assert.equal(request.headers['x-api-key'], 'local-integration-test');
        response.setHeader('Content-Type', 'application/json');
        response.end(
          JSON.stringify({
            success: true,
            code: 200,
            message: 'OK',
            data: [
              {
                certificateNo: 'INTEGRATION-001',
                currentVersionNo: 'V2',
                status: 'VALID',
                expiresAt: '2029-12-31',
                vendorName: { zh: '範例廠商', en: 'Example Vendor' },
                laboratory: {
                  institution: { zh: '範例機構', en: 'Example Institution' },
                  name: { zh: '檢測實驗室', en: 'Testing Laboratory' },
                },
                mainEquipment: {
                  name: { zh: '晶圓設備', en: 'Wafer Equipment' },
                  model: { zh: 'WF-100', en: 'WF-100' },
                },
                seriesEquipments: [],
              },
            ],
          }),
        );
      }
      return; // An unresponsive certificate service must not hold up SSR.
    }
    response.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/api/site-settings/') {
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
              id: 2,
              title: 'Resources',
              slug: 'resources',
              path: '/en/resources/',
            },
            {
              id: 3,
              title: 'Certification',
              slug: 'certification',
              path: '/en/certification/',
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
    const grid = {
      id: 'main-cards',
      type: 'card_grid',
      value: {
        heading: 'Certification lists',
        eyebrow: '',
        introduction: '',
        layout: 'three',
        cards: ['Bodies', 'Labs', 'Vendors'].map((title) => ({
          title,
          summary: `${title} introduction`,
          eyebrow: '',
          number: '',
          link: null,
        })),
      },
    };
    response.end(
      JSON.stringify({
        items: [
          {
            id: 2,
            title: 'Certification',
            introduction: '',
            section_heading: 'Certification',
            meta: {
              slug: 'certification',
              seo_title: '',
              search_description: '',
            },
            body: [
              grid,
              {
                ...grid,
                id: 'participation',
                value: {
                  ...grid.value,
                  heading: 'Scheme Participation and Application Guide',
                },
              },
              {
                id: 'process',
                type: 'process_steps',
                value: {
                  heading: 'Removed Process',
                  introduction: '',
                  steps: [],
                },
              },
              {
                id: 'bodies',
                type: 'organization_table',
                value: {
                  kind: 'bodies',
                  heading: 'Bodies table',
                  anchor_id: 'qualified-bodies',
                  rows: [],
                },
              },
              {
                id: 'labs',
                type: 'organization_table',
                value: {
                  kind: 'labs',
                  heading: 'Labs table',
                  anchor_id: 'qualified-labs',
                  rows: [],
                },
              },
            ],
          },
        ],
      }),
    );
  });
  cms.listen(0, '127.0.0.1');
  await once(cms, 'listening');
  const address = cms.address();
  assert(address && typeof address !== 'string');
  const upstream = `http://127.0.0.1:${address.port}`;
  let output = '';
  let origin = '';
  const server = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: new URL('../..', import.meta.url),
    env: {
      ...process.env,
      NITRO_HOST: '127.0.0.1',
      NITRO_PORT: '0',
      NUXT_BAKERY_BASE_URL: upstream,
      NUXT_ESIGN_API_BASE_URL: upstream,
      NUXT_ESIGN_API_KEY: 'local-integration-test',
      ESIGN_API_BASE_URL: upstream,
      ESIGN_API_KEY: 'local-integration-test',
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
    while (!origin && Date.now() < deadline && server.exitCode === null)
      await new Promise((resolve) => setTimeout(resolve, 50));
    assert(origin, `Server did not start: ${output}`);
    for (const tab of ['vendors', 'bodies', 'labs']) {
      const response = await fetch(`${origin}/en/certification?tab=${tab}`, {
        signal: AbortSignal.timeout(5_000),
      });
      assert.equal(response.status, 200);
      const html = await response.text();
      const markup = html.slice(html.indexOf('<body')).split('<script')[0];
      assert.doesNotMatch(markup, /id="certification-tab-/);
      assert.doesNotMatch(markup, /role="tabpanel"/);
      assert.match(
        markup,
        new RegExp(
          `id="${tab === 'vendors' ? 'certified-list' : `certification-panel-${tab}`}"`,
        ),
      );
      assert.match(markup, /Certified Equipment List/);
      assert.equal(markup.includes('Bodies table'), tab === 'bodies');
      assert.equal(markup.includes('Labs table'), tab === 'labs');
      assert.equal([...html.matchAll(/<main(?:\s|>)/g)].length, 1);
      assert.equal([...html.matchAll(/<h1(?:\s|>)/g)].length, 1);
      if (tab === 'vendors') {
        assert(
          html.includes('id="registry-query"'),
          'Vendor tab must embed registry search controls',
        );
        for (const field of [
          'vendor-query',
          'equipment-query',
          'laboratory-query',
          'expires-from',
          'expires-to',
        ]) {
          assert.match(markup, new RegExp(`id="registry-${field}"`));
        }
        assert.doesNotMatch(
          markup,
          /Workflow status|registry-workflow-status|Issue date/,
        );
        assert(
          html.includes('Loading certificate records…'),
          'Deferred registry must render its loading state',
        );
        assert.doesNotMatch(html, /<p>Vendors introduction<\/p>/);
      } else assert.doesNotMatch(html, /id="registry-query"/);
      assert(
        !/>Scheme Participation and Application Guide</.test(html),
        'Participation cards must not render',
      );
      assert(
        !/>Removed Process</.test(html),
        'Vendor process must not render on certification',
      );
    }
    assert.equal(
      registryRequests,
      0,
      'SSR must not request the deferred certificate service',
    );
    registryResponds = true;
    const certificateResponse = await fetch(
      `${origin}/api/esign/certificates`,
      { signal: AbortSignal.timeout(5_000) },
    );
    assert.equal(certificateResponse.status, 200);
    const certificateBody = await certificateResponse.text();
    assert.doesNotMatch(
      certificateBody,
      /local-integration-test|workflowStatus|issuedOn/,
    );
    const certificates = JSON.parse(certificateBody);
    assert.deepEqual(certificates.data[0].vendorName, {
      zh: '範例廠商',
      en: 'Example Vendor',
    });
    assert.equal(certificates.data[0].mainEquipment.model.en, 'WF-100');
    const fullPage = await fetch(`${origin}/en/compliance-registry`, {
      signal: AbortSignal.timeout(5_000),
    });
    assert.equal(fullPage.status, 200);
    const registryHtml = await fullPage.text();
    const registryMarkup = registryHtml
      .slice(registryHtml.indexOf('<body'))
      .split('<script')[0];
    for (const value of [
      'INTEGRATION-001',
      'Example Vendor',
      'Wafer Equipment',
      'WF-100',
      'Example Institution',
      'Testing Laboratory',
      '2029-12-31',
    ])
      assert.ok(
        registryMarkup.includes(value),
        `Missing certificate data: ${value}`,
      );
    assert.doesNotMatch(
      registryMarkup,
      /Workflow status|Issue date|registry-workflow-status/,
    );
  } finally {
    server.kill();
    if (server.exitCode === null) await once(server, 'exit');
    cms.closeAllConnections();
    await new Promise<void>((resolve) => cms.close(() => resolve()));
  }
});
