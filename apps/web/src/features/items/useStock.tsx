import { createContext, useContext, type ReactNode, useEffect, useMemo, useState } from 'react';
import { isContainer } from '../../../../../packages/contracts/src/web.js';
import { useInventory } from '../../lib/inventory.js';
import { useInventoryView } from '../inventory/view.js';
import { attentionFor, itemCodes, physicalItems, todayFor } from './selectors/items.js';

// Lists, sidebar and offline browsing start from the same household and lifecycle rules.
function useStockValue() {
  const { data, stale } = useInventory();
  const view = useInventoryView();
  const zone = data.household.timezone;
  const [today, setToday] = useState(() => todayFor(zone));
  useEffect(() => {
    const update = () => setToday(todayFor(zone));
    update();
    const timer = window.setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [zone]);
  return useMemo(() => {
    const containers = new Set(
      data.items
        .filter((item) => isContainer(item) || item.catalog_node_id === data.container_catalog_id)
        .map((i) => i.id),
    );
    const items = physicalItems(view.items, containers);
    const byId = new Map(view.items.map((item) => [item.id, item]));
    const catalog = new Map(view.catalog.map((node) => [node.id, node]));
    const counts = new Map<string, number>();
    const totals = new Map<string, number>();
    let attentionCount = 0;
    for (const item of items) {
      if (attentionFor(item, today)) attentionCount++;
      totals.set(item.skuId, (totals.get(item.skuId) ?? 0) + 1);
      let parent = item.location.id;
      const visited = new Set<string>();
      while (parent && !visited.has(parent)) {
        visited.add(parent);
        counts.set(parent, (counts.get(parent) ?? 0) + 1);
        parent = byId.get(parent)?.location.id ?? null;
      }
    }
    const locations = view.items
      .filter((i) => containers.has(i.id) && !i.terminal && i.recordState === 'VALID')
      .map((item) => ({
        id: item.id,
        name: item.name,
        label: [...item.location.path, item.name].join(' / '),
        count: counts.get(item.id) ?? 0,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
    return {
      items,
      byId,
      catalog,
      containers,
      locations,
      totals,
      attentionCount,
      codes: itemCodes(view.items),
      today,
      stale,
    };
  }, [data, view, today, stale]);
}

const StockContext = createContext<ReturnType<typeof useStockValue> | null>(null);

export function StockProvider({ children }: { children: ReactNode }) {
  const stock = useStockValue();
  return <StockContext.Provider value={stock}>{children}</StockContext.Provider>;
}

export function useStock() {
  const stock = useContext(StockContext);
  if (!stock) throw new Error('StockProvider required');
  return stock;
}
