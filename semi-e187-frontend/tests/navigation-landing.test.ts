import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getNavigationChildLinks,
  getNavigationItemPath,
  getNavigationLabels,
  getSiteMapItems,
  isNavigationChildActive,
} from '../app/utils/site-presentation.ts';

const labels = getNavigationLabels((key) => key);

test('each main menu opens its first visible child in editorial order', () => {
  for (const [slug, first, second] of [
    ['about', '/about/', '/about/?section=domains'],
    ['resources', '/resources/?tab=documents', '/resources/?tab=technical'],
    ['certification', '/certification/?tab=bodies', '/certification/?tab=labs'],
    ['ecosystem', '/ecosystem/?tab=cases', '/ecosystem/?tab=solutions'],
  ]) {
    const children = getNavigationChildLinks(slug!, labels);
    const original = JSON.stringify(children);
    assert.equal(getNavigationItemPath({ slug: slug! }, children), first);
    assert.equal(
      getNavigationItemPath(
        { slug: slug!, hidden_child_ids: [children[0]!.id] },
        children,
      ),
      second,
    );
    assert.equal(JSON.stringify(children), original);
    for (const locale of ['zh-tw', 'en']) {
      assert.equal(
        isNavigationChildActive(`/${locale}${second}`, `/${locale}${second}`),
        true,
      );
      assert.equal(
        isNavigationChildActive(`/${locale}${first}`, `/${locale}${second}`),
        false,
      );
    }
  }
});

test('navigation retains home and pages without visible children as usable destinations', () => {
  assert.equal(getNavigationItemPath({ slug: '' }), '/');
  assert.equal(getNavigationItemPath({ slug: 'custom-page' }), '/custom-page/');
  const children = getNavigationChildLinks('about', labels);
  assert.equal(
    getNavigationItemPath(
      { slug: 'about', hidden_child_ids: children.map(({ id }) => id) },
      children,
    ),
    '/about/',
  );
  assert.equal(
    getNavigationItemPath(
      {
        slug: 'about',
        hidden_child_ids: children.slice(0, 2).map(({ id }) => id),
      },
      children,
    ),
    '/certification-scheme/',
  );
});

test('site map parent destinations match the same visible children as the main menu', () => {
  for (const slug of ['about', 'resources', 'certification', 'ecosystem']) {
    const children = getNavigationChildLinks(slug, labels);
    const item = {
      id: 1,
      slug,
      title: slug,
      path: `/en/${slug}/`,
      hidden_child_ids: [children[0]!.id],
    };
    const items = getSiteMapItems(
      [item],
      'Home',
      'Contact',
      '',
      null,
      undefined,
      slug === 'about' ? children : [],
      { [slug]: children },
    );
    assert.equal(items[0]!.path, getNavigationItemPath(item, children));
    assert.deepEqual(
      items[0]!.children?.map(({ id }) => id),
      children.slice(1).map(({ id }) => id),
    );
  }
});
