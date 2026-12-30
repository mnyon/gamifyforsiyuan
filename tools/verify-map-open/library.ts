import type { Page } from 'playwright-core';
export async function serveLibrary(page: Page) {
  const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');
  const notebooks = [id(101), id(102)];
  const surveyTitle = '山地 北部航路踏勘與沿岸關口修訂記錄';
  const pages = Array.from({ length: 6 }, (_, index) => {
    const pageId = id(index + 1);
    return {
      id: pageId,
      box: notebooks[index < 3 ? 0 : 1],
      title:
        index === 1
          ? surveyTitle
          : ['港口', '山地', '农田', '书库', '市场', '森林'][index] + ' ' + (index + 1),
      path: '/Page ' + (index + 1),
      updated: '20260201000000',
    };
  });
  const firstNotebookParent = pages[2];
  let pageCount = pages.length;
  const sizes = pages.map((page) => ({
    id: page.id,
    chars: 200 + Number(page.id.slice(-1)) * 30,
    body_blocks: 4,
    block_counts: JSON.stringify({ p: 4 }),
  }));
  const tags = pages.map((page) => ({
    id: page.id,
    tags: JSON.stringify([page.title.split(' ')[0]]),
  }));
  const assets = pages.map((page) => ({ id: page.id, assets: '[]' }));
  const incoming = pages.map((page, index) => ({ id: page.id, total: index }));
  const regionReferences = [
    { source: notebooks[0], target: notebooks[1], total: 5 },
    { source: notebooks[1], target: notebooks[0], total: 2 },
    { source: notebooks[0], target: notebooks[0], total: 1 },
    { source: notebooks[1], target: notebooks[1], total: 1 },
  ];
  const links = [
    { source: pages[0].id, target: pages[3].id, weight: 3, direct: 1 },
    { source: pages[3].id, target: pages[0].id, weight: 2, direct: 1 },
    { source: pages[1].id, target: pages[4].id, weight: 1, direct: 0 },
  ];

  const sql = (stmt: string) => {
    const visiblePages = pages.slice(0, pageCount);
    const fullLibrary = pageCount === pages.length;
    if (stmt.includes('COUNT(*) AS pages')) {
      const updated = visiblePages.map((page) => page.updated).sort();
      return [
        {
          pages: visiblePages.length,
          updated_total: String(
            visiblePages.reduce((sum, page) => sum + Number(page.updated || 0), 0),
          ),
          updated_min: updated[0] ?? '',
          updated_max: updated.at(-1) ?? '',
          title_chars: 24,
          path_chars: 36,
          min_id: visiblePages[0]?.id ?? '',
          max_id: visiblePages.at(-1)?.id ?? '',
        },
      ];
    }
    if (stmt.includes('COUNT(*) AS total FROM spans') && !stmt.includes('json_group_array'))
      return [{ total: 6 }];
    if (stmt.includes('COUNT(*) AS total FROM assets') && !stmt.includes('json_group_array'))
      return [{ total: 0 }];
    if (stmt.includes('pairs.source_box')) return fullLibrary ? regionReferences : [];
    if (stmt.includes('SELECT id,box,content AS title')) {
      const cursor = /AND id>'([^']+)'/.exec(stmt)?.[1];
      const limit = Number(/LIMIT (\d+)/.exec(stmt)?.[1] ?? visiblePages.length);
      return visiblePages
        .filter((page) => !cursor || page.id > cursor)
        .slice(0, limit)
        .map((page) => ({
          id: page.id,
          box: page.box,
          title: page.title,
          hpath: page.path,
          storage_path:
            (page.path.startsWith('/港口 1/')
              ? '/' + pages[0].id
              : fullLibrary &&
                  page.box === firstNotebookParent.box &&
                  page.id !== firstNotebookParent.id
                ? '/' + firstNotebookParent.id
                : '') +
            '/' +
            page.id +
            '.sy',
          created: '20260101000000',
          updated: page.updated,
        }));
    }
    if (stmt.includes('SUM(chars)')) return sizes.slice(0, pageCount);
    if (stmt.includes('json_group_array(content) AS tags')) return tags.slice(0, pageCount);
    if (stmt.includes('SELECT DISTINCT root_id AS id,content AS tag'))
      return tags
        .filter(({ id }) => stmt.includes(`'${id}'`))
        .map(({ id, tags }) => ({ id, tag: JSON.parse(tags)[0] }));
    if (stmt.includes('json_group_array(json_object')) return assets.slice(0, pageCount);
    if (stmt.includes('SELECT t.root_id AS id,COUNT(*) AS total'))
      return fullLibrary ? incoming : [];
    if (stmt.includes('SELECT r.root_id AS source,t.root_id AS target')) {
      const scoped = new Set(
        [...stmt.matchAll(/'([\d]{14}-[a-z0-9]{7})'/g)].map((match) => match[1]),
      );
      return fullLibrary
        ? links.filter(({ source, target }) => scoped.has(source) && scoped.has(target))
        : [];
    }
    throw new Error('Unhandled fake SQL: ' + stmt);
  };

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.isNavigationRequest()) {
      return route.fulfill({
        body: '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body></body></html>',
        contentType: 'text/html; charset=utf-8',
      });
    }
    if (url.pathname === '/api/notebook/lsNotebooks') {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          code: 0,
          data: {
            notebooks: notebooks.map((notebook, index) => ({
              id: notebook,
              name: 'Book ' + (index + 1),
              closed: false,
            })),
          },
        }),
      });
    }
    if (url.pathname === '/api/query/sql') {
      const body = request.postDataJSON() as { stmt: string };
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data: sql(body.stmt) }),
      });
    }
    if (url.pathname === '/api/file/getFile') {
      return route.fulfill({ status: 202, body: '' });
    }
    if (url.pathname === '/api/file/putFile') {
      return route.fulfill({ contentType: 'application/json', body: '{"code":0}' });
    }
    return route.abort();
  });

  return {
    id,
    notebooks,
    pages,
    tags,
    links,
    sizes,
    incoming,
    setPageCount(count: number) {
      pageCount = count;
    },
  };
}
