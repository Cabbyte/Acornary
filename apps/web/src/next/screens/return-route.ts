const labels = {
  activity: '返回动态',
  items: '我的物品',
  places: '返回当前位置',
  search: '返回搜索结果',
  catalog: '返回商品目录',
};
type Section = keyof typeof labels;

// Only permit local inventory pages, and never resume a write via a back link.
function inventoryURL(value: string | null, print = false) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\t\r\n]/.test(value))
    return;
  const url = new URL(value, 'https://local.invalid');
  const section = url.pathname.split('/')[1] as Section;
  if (!Object.hasOwn(labels, section) || url.origin !== 'https://local.invalid') return;
  const dialog = url.searchParams.get('dialog');
  if (
    print ? dialog !== 'print' || url.searchParams.getAll('dialog').length !== 1 : dialog !== null
  )
    return;
  return url;
}

// Use the router's URL for both browser and embedded memory histories. A link
// back to an ancestor reuses its filters and original source, cutting the loop.
export function detailLink(to: string, from: string) {
  let cursor = inventoryURL(from);
  if (!cursor) return { to, search: { ui: 'next' } };
  let previous: URL | undefined;
  while (cursor) {
    if (cursor.pathname === to) previous = cursor;
    cursor = inventoryURL(cursor.searchParams.get('returnTo'));
  }
  return {
    to,
    search: previous ? Object.fromEntries(previous.searchParams) : { ui: 'next', returnTo: from },
  };
}

export function returnRoute(search: string, print = false) {
  const url = inventoryURL(new URLSearchParams(search).get('returnTo'), print);
  if (!url) return;
  const section = url.pathname.split('/')[1] as Section;
  const label = url.pathname.startsWith('/items/group/')
    ? '返回同款实物'
    : section === 'items' &&
        (url.searchParams.get('q') || url.searchParams.get('view') === 'attention')
      ? '返回筛选结果'
      : section === 'items' && url.pathname.startsWith('/items/item_')
        ? '返回物品档案'
        : section === 'catalog' && url.pathname.startsWith('/catalog/catalog_node_')
          ? '返回商品详情'
          : labels[section];
  return { label, to: url.pathname, search: Object.fromEntries(url.searchParams) };
}
