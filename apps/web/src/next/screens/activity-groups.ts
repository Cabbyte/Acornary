import type {
  HistoryEventV2,
  HistoryResultV2,
} from '../../../../../packages/contracts/src/read-v2.js';
import { expiryLabel } from '../../features/inventory/adapters/dates.js';
import { eventNames } from '../../lib/presentation.js';

type Change = HistoryEventV2['changes'][number];
export interface ActivityOperation {
  key: string;
  events: HistoryEventV2[];
  title: string;
}

/** Keep the server's recorded order. A timestamp or a name is never batch identity. */
export function activityGroups(events: readonly HistoryEventV2[]): ActivityOperation[] {
  const groups = new Map<string, HistoryEventV2[]>();
  const seen = new Set<string>();
  for (const event of events) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    const key = event.operation_id ? 'op:' + event.operation_id : 'event:' + event.id;
    const batch = groups.get(key);
    if (batch) batch.push(event);
    else groups.set(key, [event]);
  }
  return Array.from(groups, ([key, batch]) => {
    const actions = Array.from(new Set(batch.map(actionLabel)));
    return { key, events: batch, title: actions.join('、') };
  });
}

const additionalNames: Record<string, string> = {
  ADD_DEADLINE: '新增期限',
  UPDATE_DEADLINE: '修改期限',
  REMOVE_DEADLINE: '移除期限',
  COMPLETE_DEADLINE: '完成期限事项',
  VOID: '作废',
  DISPOSE: '丢弃',
  SPLIT: '拆分',
  ATTRIBUTE_UPGRADE: '更新资料格式',
};
export function actionLabel(event: HistoryEventV2) {
  if (
    event.event_type === 'CONSUME_CONTENT' &&
    event.changes?.some(
      (change) =>
        change.path.replace(/^attributes\./, '') === 'lifecycle.state' &&
        change.after_present &&
        change.after === 'CONSUMED',
    )
  )
    return '整件用完';
  if (event.event_type === 'CREATE') return event.target_kind === 'ITEM' ? '入库' : '新建目录记录';
  if (event.event_type === 'UPDATE' && event.target_kind === 'CATALOG_NODE') return '编辑目录';
  return eventNames[event.event_type] ?? additionalNames[event.event_type] ?? '记录变化';
}

function amount(value: unknown) {
  if (!value || typeof value !== 'object' || !('value' in value) || !('unit' in value)) return;
  if (typeof value.value !== 'string' || typeof value.unit !== 'string') return;
  const unit = value.unit === 'percent' ? '%' : value.unit === 'count' ? '份' : value.unit;
  return value.value + ' ' + unit;
}

/** Render only well-understood fields. Never expose raw JSON or a hidden ID. */
function changePair(change: Change, names: ReadonlyMap<string, string>, event: HistoryEventV2) {
  const catalog = event.target_kind === 'CATALOG_NODE';
  const initial = event.event_type === 'CREATE' && !change.before_present;
  const path = change.path.replace(/^attributes\./, '');
  const pair = (label: string, format: (input: unknown) => string | undefined) => {
    const before = change.before_present ? format(change.before) : undefined;
    const after = change.after_present ? format(change.after) : undefined;
    const prefix = label ? label + ' ' : '';
    if (before && after && before !== after) return prefix + before + ' → ' + after;
    if (after && !before) return prefix + after;
  };
  if (
    initial &&
    (path === 'display_name' || path === 'name') &&
    change.after === names.get(event.target_id)
  )
    return;
  if (initial && path === 'parent_id' && !change.after) return;
  if (path === 'parent_id')
    return pair(catalog ? '分类' : '位置', (v) =>
      v === null
        ? catalog
          ? '未分类'
          : '未指定'
        : typeof v === 'string'
          ? names.get(v)
          : undefined,
    );
  if (path === 'contents.remaining') {
    const estimated =
      initial &&
      event.changes.some(
        (c) =>
          c.path.replace(/^attributes\./, '') === 'contents.accuracy' &&
          c.after_present &&
          c.after === 'ESTIMATED',
      );
    return pair(initial ? (estimated ? '约' : '') : '剩余', amount);
  }
  if (path === 'lifecycle.opening.state')
    return pair('', (v) => (v === 'OPENED' ? '已开封' : v === 'SEALED' ? '未开封' : undefined));
  if (path === 'lifecycle.expiry.date') {
    const kind = event.changes.find(
      (c) =>
        c.path.replace(/^attributes\./, '') === 'lifecycle.expiry.date_kind' && c.after_present,
    );
    return pair(initial && kind ? expiryLabel(kind.after) : '日期', (v) =>
      typeof v === 'string' ? v : undefined,
    );
  }
  if (path === 'display_name' || path === 'name')
    return pair('名称', (v) => (typeof v === 'string' ? v : undefined));
}

export function changeSummary(event: HistoryEventV2, names: ReadonlyMap<string, string>) {
  return event.changes
    ?.map((change) => changePair(change, names, event))
    .filter(Boolean)
    .join(' · ');
}

/**
 * The visible feed may stop anywhere, even inside an intake. Use only the
 * server's operation-scoped response as the authoritative list of sheets.
 */
export function intakeLabelIds(
  visible: readonly HistoryEventV2[],
  page: Pick<HistoryResultV2, 'data' | 'next_cursor' | 'stale'>,
  available: ReadonlySet<string>,
): string[] | undefined {
  const operation = visible[0]?.operation_id;
  if (!operation || page.next_cursor !== null || page.stale !== false) return;
  const records = new Map(page.data.map((event) => [event.id, event]));
  if (
    records.size !== page.data.length ||
    visible.some((event) => {
      const saved = records.get(event.id);
      return (
        event.operation_id !== operation ||
        saved?.target_id !== event.target_id ||
        saved?.target_kind !== event.target_kind ||
        saved?.event_type !== event.event_type
      );
    })
  )
    return;
  const ids = new Set<string>();
  for (const event of page.data) {
    if (
      event.operation_id !== operation ||
      event.event_type !== 'CREATE' ||
      event.before_revision !== 0 ||
      event.after_revision !== 1
    )
      return;
    if (event.target_kind === 'CATALOG_NODE') continue;
    if (event.target_kind !== 'ITEM' || !available.has(event.target_id) || ids.has(event.target_id))
      return;
    ids.add(event.target_id);
  }
  if (ids.size > 0 && ids.size <= 100) return [...ids];
}
