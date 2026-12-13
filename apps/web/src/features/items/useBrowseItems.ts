import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { isContainer } from '../../../../../packages/contracts/src/web.js';
import type { ItemQueryV2 } from '../../../../../packages/contracts/src/read-v2.js';
import type { CoreSearch } from '../../app/search.js';
import { useInventory } from '../../lib/inventory.js';
import { useItemQuery } from '../api/query.js';
import { adaptItem } from '../inventory/adapters/index.js';
import { enrichItem, physicalItems, sortEnriched } from './selectors/items.js';
import { useStock } from './useStock.js';

function within<T extends { id: string }>(
  id: string | null,
  scope: string | undefined,
  byId: ReadonlyMap<string, T>,
  parent: (node: T) => string | null,
) {
  if (!scope) return true;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    if (id === scope) return true;
    seen.add(id);
    const node = byId.get(id);
    id = node ? parent(node) : null;
  }
  return false;
}

export function useBrowseItems(params: CoreSearch) {
  const { data, refresh } = useInventory();
  const stock = useStock();
  const { byId, catalog, today, containers, stale: offline } = stock;
  const client = useQueryClient();
  const { location, category, sort = 'attention' } = params;
  const search = params.q?.trim();
  const attention = params.view === 'attention';
  const group = category && catalog.get(category)?.kind === 'GROUP';
  const input: Omit<ItemQueryV2, 'cursor'> = {
    ...(category
      ? group
        ? { catalog_subtree_id: category }
        : { catalog_node_ids: [category] }
      : {}),
    ...(location ? { within_item_id: location } : {}),
    ...(search ? { search } : {}),
    limit: 50,
    sort:
      sort === 'name'
        ? { field: 'name', direction: 'asc' }
        : { field: 'created_at', direction: 'desc' },
  };
  const query = useItemQuery(input, {
    enabled: !offline,
    scopeKey: (attention ? 'attention:' : 'all:') + data.as_of_change_id,
  });
  const {
    isPending,
    isPlaceholderData,
    isError,
    hasNextPage,
    isFetching,
    invalidCursor,
    fetchNextPage,
  } = query;
  const pending = !offline && (isPending || isPlaceholderData);
  const failed = !offline && isError;
  const more = !offline && !pending && hasNextPage;
  const pages = query.data?.pages;
  const lastCursor = pages?.at(-1)?.next_cursor;
  const repeatedCursor = lastCursor && query.data?.pageParams.includes(lastCursor);
  const stale =
    !offline &&
    !pending &&
    (!!repeatedCursor ||
      query.stale ||
      !!pages?.some((page) => page.as_of_change_id !== pages[0].as_of_change_id));
  const reset = useRef(false);
  useEffect(() => {
    if (!invalidCursor) {
      reset.current = false;
      return;
    }
    if (reset.current) return;
    reset.current = true;
    void client.resetQueries({ queryKey: ['items'] });
  }, [client, invalidCursor]);

  // A date filter is local. A page with no matches says nothing about the following pages.
  useEffect(() => {
    if (attention && more && !isFetching && !failed && !stale)
      void fetchNextPage({ cancelRefetch: false });
  }, [attention, more, isFetching, failed, stale, fetchNextPage, pages]);

  const entries = useMemo(() => {
    if (pending || failed) return [];
    if (offline) {
      const keyword = search?.toLocaleLowerCase();
      const cached = stock.items.filter(
        (item) =>
          within(item.location.id, location, byId, (node) => node.location.id) &&
          within(item.skuId, category, catalog, (node) => node.parentId) &&
          (!keyword ||
            [item.name, catalog.get(item.skuId)?.name].some((s) =>
              s?.toLocaleLowerCase().includes(keyword),
            )),
      );
      if (sort === 'created') {
        const created = new Map(data.items.map((i) => [i.id, i.created_at]));
        cached.sort((a, b) => (created.get(b.id) ?? '').localeCompare(created.get(a.id) ?? ''));
      }
      return cached.map((item) => enrichItem(item, catalog, today));
    }
    // Keep full-text matches (notes and barcodes included) and revisions from the scoped query.
    const records = new Map(pages?.flatMap((page) => page.data).map((item) => [item.id, item]));
    const items = [...records.values()]
      .filter((raw) => !isContainer(raw) && raw.catalog_node_id !== data.container_catalog_id)
      .map((raw) => {
        const node = catalog.get(raw.catalog_node_id);
        const parent = raw.parent_id && byId.get(raw.parent_id);
        const path = parent ? [...parent.location.path, parent.name] : [];
        return adaptItem(raw, [], {
          catalogName: node?.name,
          profile: node?.profile,
          timezone: data.household.timezone,
          location: {
            id: raw.parent_id,
            path,
            label: path.join(' / ') || (raw.parent_id ? '位置待更新' : '未指定位置'),
          },
        });
      });
    return physicalItems(items, containers).map((item) => enrichItem(item, catalog, today));
  }, [
    pages,
    pending,
    failed,
    offline,
    stock,
    search,
    location,
    category,
    byId,
    catalog,
    sort,
    data,
    containers,
    today,
  ]);
  const alerts = entries.filter((e) => e.attention);
  const visible = attention ? alerts : entries;
  const sorted = sort === 'created' ? visible : sortEnriched(visible, sort);
  const localScope = !search && !location && !category;
  const alertCount = localScope && more ? stock.attentionCount : alerts.length;
  return {
    stock,
    sorted,
    more,
    pending,
    failed,
    stale,
    invalidCursor,
    alertCount,
    partialCount: more && !localScope,
    loadingMore: query.isFetchingNextPage,
    loadMore: () => void fetchNextPage(),
    retry: () => {
      void refresh().catch(() => {});
      void client.resetQueries({ queryKey: ['items'] });
    },
  };
}
