import { ItemCode } from '../../ui/ItemCode';
import { itemCodes } from '../../features/items/selectors/items.js';
import { Link, useNavigate } from '@tanstack/react-router';
import { useMemo, useState, useEffect, useRef } from 'react';
import { isTerminal, isContainer } from '../../../../../packages/contracts/src/web.js';
import { useInventory } from '../../lib/inventory.js';
import { useSession } from '../../lib/session.js';
import { canPrintLabels } from '../../lib/labels.js';
import { embeddedRuntime } from '../../lib/runtime.js';
import { read } from '../../lib/api.js';
import type {
  HistoryEventV2,
  HistoryResultV2,
} from '../../../../../packages/contracts/src/read-v2.js';
import { useHistoryQuery } from '../../features/api/query.js';
import { useInventoryView } from '../../features/inventory/view.js';
import {
  activityGroups,
  actionLabel,
  changeSummary,
  intakeLabelIds,
  type ActivityOperation,
} from './activity-groups';
import { Icon, type IconName } from '../../ui/icons/Icon.js';
import { Button, EmptyState, PageHeader } from '../../ui/primitives/index.js';
import styles from './ActivityScreen.module.css';

const DAY = 86_400_000;

/** Household-local calendar day. Invalid timestamps fall back to an explicit unknown group. */
function dateKey(date: Date, timeZone: string): string | null {
  if (!timeZone || Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '';
    const key = `${part('year')}-${part('month')}-${part('day')}`;
    return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
  } catch {
    return null;
  }
}

function previousDayKey(key: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) - DAY).toISOString().slice(0, 10);
}

function dayLabel(key: string, today: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '日期未知';
  if (key === today) return '今天';
  if (key === previousDayKey(today)) return '昨天';
  const [year, month, day] = key.split('-').map(Number);
  const weekday = new Intl.DateTimeFormat('zh-CN', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
  const prefix = key.slice(0, 4) === today.slice(0, 4) ? '' : `${year} 年 `;
  return `${prefix}${month} 月 ${day} 日 · ${weekday}`;
}

function clock(occurredAt: string, timeZone: string): string | null {
  const date = new Date(occurredAt);
  if (!timeZone || Number.isNaN(date.getTime())) return null;
  const options: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  };
  try {
    return new Intl.DateTimeFormat('zh-CN', { ...options, timeZone }).format(date);
  } catch {
    return null;
  }
}

type GlyphTone = 'neutral' | 'info' | 'warning' | 'danger';

const EVENT_GLYPHS: Record<string, { icon: IconName; tone: GlyphTone }> = {
  CREATE: { icon: 'plus', tone: 'neutral' },
  UPDATE: { icon: 'file', tone: 'neutral' },
  EDIT: { icon: 'file', tone: 'neutral' },
  MOVE: { icon: 'map-pin', tone: 'info' },
  OPEN: { icon: 'package', tone: 'neutral' },
  CONSUME_ITEMS: { icon: 'archive', tone: 'warning' },
  CONSUME_CONTENT: { icon: 'soup', tone: 'warning' },
  CORRECT: { icon: 'circle-alert', tone: 'danger' },
  NOTE_CREATE: { icon: 'file', tone: 'neutral' },
  NOTE_UPDATE: { icon: 'file', tone: 'neutral' },
  ATTRIBUTE_BIND: { icon: 'settings', tone: 'neutral' },
  ATTRIBUTE_UPDATE: { icon: 'settings', tone: 'neutral' },
  ATTRIBUTE_REMOVE: { icon: 'settings', tone: 'neutral' },
};

const FALLBACK_GLYPH: { icon: IconName; tone: GlyphTone } = {
  icon: 'activity',
  tone: 'neutral',
};

export function ActivityScreen() {
  const view = useInventoryView();
  const codes = useMemo(() => itemCodes(view.items), [view.items]);
  const history = useHistoryQuery({ limit: 50 });
  const timeZone = view.household.timezone;
  const { data, stale } = useInventory();
  const { online, expired } = useSession();
  const supported =
    canPrintLabels() &&
    !embeddedRuntime() &&
    online &&
    !expired &&
    !stale &&
    !history.stale &&
    !history.isError;
  const available = useMemo(
    () =>
      new Set(
        data.items
          .filter(
            (item) =>
              item.record_state !== 'VOID' &&
              !isTerminal(item) &&
              !isContainer(item) &&
              item.catalog_node_id !== data.container_catalog_id,
          )
          .map((item) => item.id),
      ),
    [data],
  );

  const itemNames = useMemo(
    () => new Map(view.items.map((item) => [item.id, item.name])),
    [view.items],
  );
  const catalogNames = useMemo(() => {
    const names = new Map(view.catalog.map((node) => [node.id, node.name]));
    for (const group of view.groups) if (!names.has(group.id)) names.set(group.id, group.name);
    return names;
  }, [view.catalog, view.groups]);

  const operations = useMemo(() => activityGroups(history.events), [history.events]);
  const days = useMemo(() => {
    const grouped = new Map<string, ActivityOperation[]>();
    for (const operation of operations) {
      const key = dateKey(new Date(operation.events[0].occurred_at), timeZone) ?? 'unknown';
      const sameDay = grouped.get(key);
      if (sameDay) sameDay.push(operation);
      else grouped.set(key, [operation]);
    }
    return [...grouped.entries()];
  }, [operations, timeZone]);

  const today = dateKey(new Date(), timeZone) ?? 'unknown';
  const targetName = (event: HistoryEventV2): string | undefined =>
    event.target_kind === 'ITEM'
      ? itemNames.get(event.target_id)
      : catalogNames.get(event.target_id);
  const empty = !history.isLoading && !history.isError && history.events.length === 0;
  return (
    <div className={styles.page}>
      <PageHeader title="动态" />

      {history.stale && !history.isError && (
        <div className={styles.banner} role="status">
          <span>有新变化，刷新查看最新</span>
          <Button variant="secondary" size="sm" onClick={() => void history.refetch()}>
            刷新
          </Button>
        </div>
      )}

      {history.isLoading && (
        <div className={styles.skeletonList} role="status" aria-label="正在读取动态">
          {[0, 1, 2, 3].map((row) => (
            <div className={styles.skeletonRow} key={row} aria-hidden="true">
              <span className={styles.skeletonGlyph} />
              <span className={styles.skeletonLines}>
                <span className={styles.skeletonLine} />
                <span className={styles.skeletonLine} />
              </span>
              <span className={styles.skeletonTime} />
            </div>
          ))}
        </div>
      )}

      {history.isError && !operations.length && (
        <EmptyState
          icon={<Icon name="circle-alert" size={20} />}
          title="动态暂时无法读取"
          description="请检查连接后重试。"
          action={
            <Button variant="secondary" onClick={() => void history.refetch()}>
              重试
            </Button>
          }
        />
      )}

      {empty && (
        <EmptyState
          icon={<Icon name="activity" size={20} />}
          title="还没有动态"
          action={
            <Link to="/items" search={{ ui: 'next' }} className={styles.emptyLink}>
              查看我的物品
            </Link>
          }
        />
      )}

      {days.map(([key, batches]) => (
        <section className={styles.day} key={key}>
          <h2 className={styles.dayTitle}>
            <span>{dayLabel(key, today)}</span>
          </h2>
          <div className={styles.events}>
            {batches.map((batch) => {
              const first = batch.events[0];
              const stamp = clock(first.occurred_at, timeZone);
              const glyph = EVENT_GLYPHS[first.event_type] ?? FALLBACK_GLYPH;
              const items = new Set(
                batch.events.filter((e) => e.target_kind === 'ITEM').map((e) => e.target_id),
              );
              const grouped = batch.events.length > 1;
              const summary = [...new Set(batch.events.map(targetName).filter(Boolean))];
              const incomplete = history.hasNextPage && batch.key === operations.at(-1)?.key;
              const entries = (
                <ul className={styles.entries}>
                  {batch.events.map((event) => {
                    const name = targetName(event);
                    const item = event.target_kind === 'ITEM';
                    const intake = event.event_type === 'CREATE' && item;
                    const changes = event.changes ?? [];
                    const isDetail = (change: HistoryEventV2['changes'][number]) =>
                      intake &&
                      /^(?:attributes\.)?(?:lifecycle\.expiry\.|parent_id$)/.test(change.path);
                    const change = changeSummary(
                      { ...event, changes: changes.filter((c) => !isDetail(c)) },
                      item ? itemNames : catalogNames,
                    );
                    const details = changeSummary(
                      { ...event, changes: changes.filter(isDetail) },
                      itemNames,
                    );
                    return (
                      <li key={event.id}>
                        {grouped && batch.title !== actionLabel(event) && (
                          <span className={styles.reason}>{actionLabel(event)}</span>
                        )}
                        {name ? (
                          <Link
                            className={styles.target}
                            to={(item ? '/items/' : '/catalog/') + event.target_id}
                            search={{ ui: 'next', returnTo: '/activity' }}
                          >
                            {name}
                            {item && (
                              <ItemCode
                                value={codes.get(event.target_id) ?? event.target_id.slice(-6)}
                              />
                            )}
                            <Icon name="chevron-right" size={15} />
                          </Link>
                        ) : (
                          <p className={styles.reason}>
                            {item ? '该实物当前不可用' : '该目录记录当前不可用'}
                          </p>
                        )}
                        {(!grouped || change) && (
                          <p className={styles.reason}>
                            {!grouped && <span>{batch.title}</span>}
                            {!grouped && change && ' · '}
                            {change}
                          </p>
                        )}
                        {details && <p className={styles.reason}>{details}</p>}
                        {event.reason && <p className={styles.reason}>原因 · {event.reason}</p>}
                      </li>
                    );
                  })}
                </ul>
              );
              const reprint =
                supported &&
                !!first.operation_id &&
                items.size > 0 &&
                items.size <= 100 &&
                [...items].every((id) => available.has(id)) &&
                batch.events.every((event) => event.event_type === 'CREATE') ? (
                  <IntakeLabels batch={batch} available={available} />
                ) : null;
              return (
                <article className={styles.event} key={batch.key}>
                  <span className={styles.eventGlyph} data-tone={glyph.tone} aria-hidden="true">
                    <Icon name={glyph.icon} size={16} />
                  </span>
                  <div className={styles.eventBody}>
                    {grouped ? (
                      <details className={styles.batch}>
                        <summary>
                          <strong>
                            {summary.slice(0, 2).join('、') || '操作明细'}
                            {summary.length > 2 && ' 等'}
                          </strong>
                          <span>
                            {batch.title} {incomplete && '已加载 '}
                            {items.size ? items.size + ' 件' : batch.events.length + ' 条'}
                          </span>
                          <Icon name="chevron-right" size={16} />
                        </summary>
                        {entries}
                        {reprint}
                      </details>
                    ) : (
                      <>
                        {entries}
                        {reprint}
                      </>
                    )}
                    {incomplete && <p className={styles.reason}>更早的明细尚未加载</p>}
                  </div>
                  {stamp && (
                    <time className={styles.time} dateTime={first.occurred_at}>
                      {stamp}
                    </time>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {history.isError && operations.length > 0 && (
        <div className={styles.banner} role="alert">
          读取更新失败，保留已加载记录。
          <Button
            variant="secondary"
            onClick={() =>
              void (history.isFetchNextPageError ? history.fetchNextPage() : history.refetch())
            }
          >
            重试
          </Button>
        </div>
      )}
      {!history.isError && history.hasNextPage && (
        <div className={styles.more}>
          <Button
            variant="secondary"
            loading={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            加载更早
          </Button>
        </div>
      )}
    </div>
  );
}

function IntakeLabels({
  batch,
  available,
}: {
  batch: ActivityOperation;
  available: ReadonlySet<string>;
}) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function verify() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setMessage('');
    try {
      const page = await read<HistoryResultV2>(
        'get_history',
        { operation_id: batch.events[0].operation_id, limit: 200 },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const ids = intakeLabelIds(batch.events, page, available);
      if (!ids) {
        setMessage('本次入库无法完整核对，未开始打印。请从仍在库的实物档案逐件补打。');
        return;
      }
      await navigate({
        to: '/activity',
        search: { ui: 'next', dialog: 'print', ids: ids.join(',') },
      });
    } catch {
      if (!controller.signal.aborted) setMessage('本次入库暂时无法核对，请重试。');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  return (
    <div className={styles.reprint}>
      <Button
        variant="quiet"
        size="sm"
        aria-label="补打本次入库标签"
        aria-haspopup="dialog"
        loading={loading}
        onClick={() => void verify()}
      >
        <Icon name="printer" size={16} />
        {batch.events.length > 1 && '补打标签'}
      </Button>
      {message && (
        <p role="alert" className={styles.reason}>
          {message}
        </p>
      )}
    </div>
  );
}
