import { dateParts, todayIn } from '../../inventory/adapters/dates.js';
import type { CatalogView, FactView, ItemView } from '../../inventory/model/types.js';
import { categoryIcon, categoryTone, type CategoryTone } from '../../../ui/icons/category.js';
import type { IconName } from '../../../ui/icons/names.js';

export type AttentionTone = 'danger' | 'warning' | 'neutral';

export type Attention = {
  kind: 'expired' | 'today' | 'soon' | 'void' | 'other';
  label: string;
  tone: AttentionTone;
  days?: number;
};

export type EnrichedItem = {
  item: ItemView;
  product: string;
  category: string;
  tone: CategoryTone;
  icon: IconName;
  remaining?: string;
  expiry?: string;
  dateLabel?: string;
  opening?: string;
  attention: Attention | null;
};

const DAY = 86_400_000;

export function todayFor(timezone?: string | null, now = new Date()): string {
  return timezone ? (todayIn(timezone, now) ?? '') : '';
}

function dateValue(value: string): number | null {
  const parts = dateParts(value);
  return parts ? Date.UTC(parts[0], parts[1] - 1, parts[2]) : null;
}

function attentionDate(fact: FactView, today: string): Attention | null {
  const due = dateValue(fact.value);
  const now = dateValue(today);
  if (due === null || now === null || fact.dateKind === 'UNKNOWN') return null;
  const days = Math.round((due - now) / DAY);
  if (days > 7) return null;
  const kind = days < 0 ? 'expired' : days === 0 ? 'today' : 'soon';
  const past = days < 0;
  const relative = past ? `已过 ${-days} 天` : days ? `${days} 天后` : '今天';
  if (fact.dateKind === 'ESTIMATED') {
    return { kind: 'other', days, tone: 'neutral', label: `计划日${relative}` };
  }
  if (fact.dateKind === 'BEST_BEFORE' || fact.dateKind === 'DEADLINE') {
    return { kind: 'other', days, tone: 'warning', label: `${fact.label}${relative}` };
  }
  if (fact.dateKind === 'OPENING') {
    return { kind, days, tone: past ? 'danger' : 'warning', label: `开封后期限${relative}` };
  }
  if (fact.dateKind !== 'USE_BY' && fact.label !== '到期') return null;
  return {
    kind,
    days,
    tone: past ? 'danger' : 'warning',
    label: past ? `已过期 ${-days} 天` : days === 0 ? '今天到期' : `临期 ${days} 天`,
  };
}

function urgency(a: Attention | null, b: Attention | null) {
  const rank = (entry: Attention | null) =>
    !entry ? 3 : entry.tone === 'danger' ? 0 : entry.tone === 'warning' ? 1 : 2;
  return rank(a) - rank(b) || (a?.days ?? Infinity) - (b?.days ?? Infinity) || 0;
}

function primaryDate(item: ItemView, today: string) {
  return item.facts
    .filter((f) => f.kind === 'expiry' || f.kind === 'deadline')
    .map((fact) => ({ fact, alert: attentionDate(fact, today) }))
    .sort((a, b) => urgency(a.alert, b.alert) || a.fact.value.localeCompare(b.fact.value))[0];
}

export function attentionFor(
  item: ItemView,
  today: string,
  date = primaryDate(item, today),
): Attention | null {
  if (item.recordState === 'VOID') return { kind: 'void', label: '已作废', tone: 'danger' };
  if (item.terminal) return null;
  if (date?.alert) return date.alert;
  if (item.status.tone === 'danger' || item.status.tone === 'warning') {
    return { kind: 'other', label: item.status.label, tone: item.status.tone };
  }
  return null;
}

export function categoryPath(item: ItemView, catalog: ReadonlyMap<string, CatalogView>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let cursor = catalog.get(item.skuId)?.parentId ?? null;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const node = catalog.get(cursor);
    if (!node) break;
    names.unshift(node.name);
    cursor = node.parentId;
  }
  return names.length ? names : ['其他'];
}

export function enrichItem(
  item: ItemView,
  catalog: ReadonlyMap<string, CatalogView>,
  today: string,
): EnrichedItem {
  const date = primaryDate(item, today);
  const path = categoryPath(item, catalog);
  const category = path[0] ?? '其他';
  const product = catalog.get(item.skuId)?.name ?? item.name;
  return {
    item,
    product,
    category,
    tone: categoryTone(category),
    icon: categoryIcon(item.name, product, category),
    remaining: item.facts.find((fact) => fact.kind === 'remaining')?.value,
    expiry: date?.fact.value,
    dateLabel: date?.fact.label,
    opening: item.facts.find((fact) => fact.kind === 'opening')?.value,
    attention: attentionFor(item, today, date),
  };
}

export function physicalItems(items: readonly ItemView[], containerIds: ReadonlySet<string>) {
  return items.filter(
    (item) => item.recordState !== 'VOID' && !item.terminal && !containerIds.has(item.id),
  );
}

export function isAttention(item: EnrichedItem): boolean {
  return item.attention !== null;
}

export function sortEnriched(
  entries: readonly EnrichedItem[],
  sort: 'attention' | 'name',
): EnrichedItem[] {
  return [...entries].sort((a, b) => {
    if (sort === 'attention') {
      const comparison = urgency(a.attention, b.attention);
      if (comparison) return comparison;
    }
    return a.item.name.localeCompare(b.item.name, 'zh-CN');
  });
}

export function groupByCategory(entries: readonly EnrichedItem[]) {
  const groups = new Map<string, EnrichedItem[]>();
  for (const entry of entries)
    groups.set(entry.category, [...(groups.get(entry.category) ?? []), entry]);
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
}

export function groupByProduct(entries: readonly EnrichedItem[]) {
  const groups = new Map<string, EnrichedItem[]>();
  for (const entry of entries) {
    const id = entry.item.skuId;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(entry);
  }
  return [...groups.values()];
}

export function itemCodes(items: readonly { id: string }[]) {
  const counts = new Map<string, number>();
  for (const { id } of items) counts.set(id.slice(-6), (counts.get(id.slice(-6)) ?? 0) + 1);
  return new Map(
    items.map(({ id }) => {
      const tail = id.slice(-6);
      if (counts.get(tail) === 1) return [id, tail];
      let length = 7;
      while (
        length < id.length &&
        items.some((other) => other.id !== id && other.id.slice(-length) === id.slice(-length))
      )
        length++;
      return [id, id.slice(-length).replaceAll('-', '')];
    }),
  );
}

/** A relative cue belongs with the date that triggered it, never another deadline. */
export function dueText(value: string, today: string, days?: number) {
  const date = dateParts(value);
  if (!date) return value;
  const text =
    today && today.slice(0, 4) === value.slice(0, 4) ? `${date[1]} 月 ${date[2]} 日` : value;
  if (days === undefined) return text;
  if (days < 0) return text + ' 已过';
  return (days === 0 ? '今天' : days === 1 ? '明天' : `${days} 天后`) + ' · ' + text;
}
