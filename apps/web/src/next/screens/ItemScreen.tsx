import { Dropdown } from 'antd';
import { ItemCode } from '../../ui/ItemCode.js';
import { canExpandNote } from '../../features/inventory/adapters/notes.js';
import { itemCodes } from '../../features/items/selectors/items.js';
import { Link, useLocation } from '@tanstack/react-router';
import { ScreenBack } from './ScreenBack';
import { detailLink } from './return-route.js';
import { canPrintLabels } from '../../lib/labels';
import { embeddedRuntime } from '../../lib/runtime';
import { keySpec } from '../../features/items/selectors/catalog';
import type { NoteView } from '../../features/inventory/model/types';
import type { NoteV2 } from '../../../../../packages/contracts/src/read-v2';
import { useFeature } from '../../features/api/connection.js';
import { useSession } from '../../lib/session.js';
import { writeCapabilities, supportsCapability } from '../../features/writes/selectors.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useHistoryQuery } from '../../features/api/query.js';
import { adaptItemDetail } from '../../features/inventory/adapters/detail.js';
import type { ItemDetailView } from '../../features/inventory/model/types.js';
import { useInventoryView } from '../../features/inventory/view.js';
import { useInventory } from '../../lib/inventory.js';
import {
  enrichItem,
  dueText,
  categoryPath,
  todayFor,
} from '../../features/items/selectors/items.js';
import { categoryIcon, categoryTone } from '../../ui/icons/category.js';
import { Icon } from '../../ui/icons/Icon.js';
import { ApiError, read } from '../../lib/api.js';
import { actionLabel, changeSummary } from './activity-groups.js';
import type { Action } from '../../ui/forms';
import { Button, EmptyState, PageHeader, Section, StatusTag } from '../../ui/primitives/index.js';
import styles from './ItemScreen.module.css';

const isNotFound = (error: unknown): boolean =>
  error instanceof ApiError && error.code === 'NOT_FOUND';

export function ItemScreen({ id, open }: { id: string; open: (action: Action) => void }) {
  const view = useInventoryView();
  const codes = useMemo(() => itemCodes(view.items), [view.items]);
  const { session, online, expired } = useSession();
  const location = useLocation();
  const attachmentsEnabled = useFeature('attachments');
  const redactionEnabled = useFeature('redaction_v2');
  const profileEnabled = useFeature('profile_capabilities');
  const { data: inventory, stale, refresh } = useInventory();
  const capabilities = writeCapabilities(
    inventory.items.find((item) => item.id === id),
    profileEnabled,
  );
  const writable = online && !stale && !expired && session.can_write !== false;

  const detailQuery = useQuery({
    queryKey: ['item-detail', session.cache_key, id, view.asOfChangeId, view.cachedAt],
    queryFn: ({ signal }) => read<unknown>('get_item', { item_id: id, include_path: true }, signal),
    enabled: !stale && !expired,
    retry: false,
  });
  const detail = useMemo<ItemDetailView | null>(() => {
    if (detailQuery.data !== undefined) return adaptItemDetail(detailQuery.data, view);
    const cached = stale && view.items.find((item) => item.id === id);
    return cached
      ? { item: cached, pathIds: [], dates: [], notes: [], attachments: [], split: null }
      : null;
  }, [detailQuery.data, view, stale, id]);
  const history = useHistoryQuery(
    { target: { kind: 'ITEM', id }, limit: 20 },
    { enabled: !stale && !expired },
  );
  const inventoryKey = `${view.asOfChangeId}:${view.cachedAt}`;
  const seenInventoryKey = useRef(inventoryKey);
  const refetchHistory = history.refetch;
  useEffect(() => {
    if (seenInventoryKey.current === inventoryKey) return;
    seenInventoryKey.current = inventoryKey;
    if (!stale && !expired) void refetchHistory();
  }, [inventoryKey, refetchHistory, stale, expired]);
  const catalog = useMemo(
    () => new Map(view.catalog.map((node) => [node.id, node])),
    [view.catalog],
  );
  const today = todayFor(inventory.household.timezone);
  const placeNames = useMemo(() => new Map(view.items.map((i) => [i.id, i.name])), [view.items]);
  const time = useMemo(() => {
    try {
      const format = new Intl.DateTimeFormat('zh-CN', {
        timeZone: inventory.household.timezone,
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
      return (value: string) =>
        Number.isNaN(Date.parse(value)) ? '时间未知' : format.format(new Date(value));
    } catch {
      return () => '时间未知';
    }
  }, [inventory.household.timezone]);

  if (!detail || detail.item.id !== id) {
    const failed = detailQuery.isError || stale || expired || !!detail;
    const notFound = isNotFound(detailQuery.error);
    return (
      <div className={styles.screen}>
        <ScreenBack />
        <PageHeader title="物品档案" subtitle={failed ? undefined : '正在读取这件物品'} />
        {failed ? (
          <EmptyState
            title={notFound ? '这件物品已不可用' : '物品档案读取失败'}
            description={
              notFound
                ? '这件物品可能已被删除，或属于其他家庭。'
                : (detailQuery.error?.message ?? '请检查连接后重试。')
            }
            action={
              <div className={styles.errorActions}>
                {!notFound && (
                  <Button variant="secondary" onClick={() => void detailQuery.refetch()}>
                    重试
                  </Button>
                )}
                {notFound && session.host !== 'mcp' && session.mode === 'cloud' && (
                  <Link className={styles.backLink} to="/settings/households">
                    查看家庭
                  </Link>
                )}
              </div>
            }
          />
        ) : (
          <div className={styles.skeleton} role="status" aria-label="正在读取物品档案">
            <span className={styles.skeletonBar} />
            <span className={styles.skeletonShort} />
            <span className={styles.skeletonBlock} />
          </div>
        )}
      </div>
    );
  }

  const item = detail.item;
  const sku = catalog.get(item.skuId);
  const product = sku?.name ?? item.name;
  const category = categoryPath(item, catalog)[0] ?? '其他';
  const { attention, expiry, dateLabel } = enrichItem(item, catalog, today);
  const record = inventory.items.find((record) => record.id === item.id);
  const valid = !!record && item.recordState !== 'VOID' && record.revision === item.revision;
  const active = valid && capabilities.active;
  const canWrite = writable && valid;
  const canPrint = active && online && !stale && !expired && canPrintLabels() && !embeddedRuntime();
  const canOpen = active && capabilities.open;
  const hasAmount = item.facts.some((f) => f.kind === 'remaining');
  const hasOpening = item.facts.some((f) => f.kind === 'opening');
  const extraDates = detail.dates.filter(
    (date) => !item.facts.some((f) => f.value === date.dueOn && f.label === date.label),
  );
  const fields = [
    ...item.facts.filter((f) => f.kind === 'remaining'),
    ...item.facts.filter((f) => f.kind === 'opening'),
    ...item.facts.filter((f) => f.kind !== 'remaining' && f.kind !== 'opening'),
    ...(!hasAmount && supportsCapability(record, 'contents', profileEnabled)
      ? [{ label: '剩余', value: '未记录' }]
      : []),
    ...(!hasOpening && supportsCapability(record, 'lifecycle.opening', profileEnabled)
      ? [{ label: '开封状态', value: '未记录' }]
      : []),
    ...extraDates.map((date) => ({ label: date.label, value: date.dueOn })),
  ];
  const returnTo = location.pathname + location.searchStr;
  const showNotes = detail.notes.length > 0 || canWrite;
  const edit = () => open({ kind: 'edit', target: id });

  return (
    <div className={styles.screen}>
      <ScreenBack>
        {canWrite && (
          <Button variant="secondary" onClick={edit}>
            编辑
          </Button>
        )}
      </ScreenBack>
      <header className={styles.hero}>
        <div className={styles.identity}>
          <span className={styles.glyph} data-tone={categoryTone(category)}>
            <Icon name={categoryIcon(item.name, product, category)} size={24} />
          </span>
          <div className={styles.identityCopy}>
            <div className={styles.nameLine}>
              <h1>{item.name}</h1>
              <ItemCode value={codes.get(item.id) ?? item.id.slice(-6)} />
            </div>
            <div className={styles.byline}>
              {item.status.label !== '在库' && item.status.label !== '未记录' && (
                <StatusTag tone={item.status.tone}>{item.status.label}</StatusTag>
              )}
              {redactionEnabled && item.redactedPaths.length > 0 && (
                <StatusTag tone="neutral">部分资料已隐藏</StatusTag>
              )}
            </div>
          </div>
        </div>
        <p className={styles.where}>
          <Icon name="map-pin" size={16} />
          {item.location.id && item.location.path.length ? (
            <Link to={'/places/' + item.location.id} search={{ ui: 'next' }}>
              {item.location.label}
            </Link>
          ) : (
            item.location.label
          )}
        </p>
        {attention && attention.days === undefined && attention.label !== item.status.label && (
          <strong className={styles.notice} data-tone={attention.tone}>
            {attention.label}
          </strong>
        )}
      </header>

      {!valid && item.recordState !== 'VOID' && !stale && (
        <div role="status" className={styles.historyError}>
          <span>这件物品的资料已变化，刷新后再操作。</span>
          <Button variant="secondary" onClick={() => void refresh().catch(() => {})}>
            刷新库存
          </Button>
        </div>
      )}
      <section className={styles.summary} aria-label="物品资料">
        {fields.length > 0 && (
          <dl className={styles.facts}>
            {fields.map((field, i) => {
              const due = field.label === dateLabel && field.value === expiry;
              const opening = field.label === '开封状态';
              return (
                <div
                  key={field.label + i}
                  className={styles.fact}
                  data-primary={field.label === '剩余' && hasAmount}
                  data-opening={opening}
                  data-tone={due && attention?.days !== undefined ? attention.tone : undefined}
                >
                  <dt className={opening ? 'ac-visually-hidden' : undefined}>{field.label}</dt>
                  <dd>
                    {due ? (
                      <time dateTime={field.value}>
                        {dueText(field.value, today, attention?.days)}
                      </time>
                    ) : opening && field.value === '未记录' ? (
                      '开封未知'
                    ) : (
                      field.value
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
        {sku &&
        !sku.oneOff &&
        sku.recordState !== 'VOID' &&
        sku.id !== inventory.container_catalog_id ? (
          <Link className={styles.product} {...detailLink('/catalog/' + item.skuId, returnTo)}>
            <span className="ac-visually-hidden">所属商品</span>
            <strong>
              {[
                product,
                ...keySpec(sku)
                  .split(' · ')
                  .filter((text) => text && !product.includes(text)),
              ].join(' · ')}
            </strong>
            <Icon name="chevron-right" size={16} />
          </Link>
        ) : item.subtitle ? (
          <p className={styles.identityText}>{item.subtitle}</p>
        ) : null}
      </section>
      {active && canWrite && (
        <div className={styles.actionBar}>
          {capabilities.consume && (
            <Button variant="primary" onClick={() => open({ kind: 'consume', target: id })}>
              <Icon name="minus" size={16} />
              记录消耗
            </Button>
          )}
          {canOpen && (
            <Button
              variant={capabilities.consume ? 'secondary' : 'primary'}
              onClick={() => open({ kind: 'open', target: id })}
            >
              记录开封
            </Button>
          )}
          <Button
            variant={capabilities.consume || canOpen ? 'secondary' : 'primary'}
            onClick={() => open({ kind: 'move', target: id })}
          >
            <Icon name="map-pin" size={16} />
            移动
          </Button>
          <Dropdown
            trigger={['click']}
            autoFocus
            placement="bottomRight"
            menu={{
              items: [
                ...(canPrint ? [{ key: 'print', label: '打印标签' }] : []),
                { key: 'finish', label: '整件用完', danger: true },
              ],
              onClick: ({ key }) => open({ kind: key, target: id }),
            }}
          >
            <button type="button" className={styles.more} aria-label="更多" aria-haspopup="menu">
              <Icon name="more" size={21} />
            </button>
          </Dropdown>
        </div>
      )}
      {!canWrite && canPrint && (
        <Button variant="secondary" onClick={() => open({ kind: 'print', target: id })}>
          打印标签
        </Button>
      )}

      {showNotes && (
        <Section
          title="笔记"
          action={
            canWrite && (
              <Button
                aria-label="添加笔记"
                variant="quiet"
                onClick={() => open({ kind: 'note', target: id })}
              >
                <Icon name="plus" size={20} />
              </Button>
            )
          }
        >
          {detail.notes.length > 0 ? (
            <ul className={styles.notes}>
              {detail.notes.map((note) => (
                <li key={note.id} className={styles.note}>
                  {note.sensitivity === 'NORMAL' ? (
                    <>
                      {note.title && <p className={styles.noteTitle}>{note.title}</p>}
                      <NoteText note={note} online={!stale && online && !expired} />
                    </>
                  ) : (
                    <p className={styles.noteText}>敏感笔记 · 内容已隐藏</p>
                  )}
                  <time className={styles.noteMeta} dateTime={note.updatedAt}>
                    {time(note.updatedAt)}
                  </time>
                  {canWrite && note.sensitivity === 'NORMAL' && (
                    <Button
                      variant="quiet"
                      onClick={() => open({ kind: 'note', target: id, note: note.id })}
                    >
                      编辑笔记
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </Section>
      )}

      {attachmentsEnabled && detail.attachments.length > 0 && (
        <Section title="附件" description={`${detail.attachments.length} 个`}>
          <ul className={styles.attachments}>
            {detail.attachments.map((attachment) => (
              <li key={attachment.id} className={styles.attachment}>
                <span className={styles.attachmentName}>{attachment.caption ?? '未命名附件'}</span>
                <span className={styles.attachmentMeta}>{attachment.mimeType}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="最近变化">
        {history.error && (
          <div className={styles.historyError} role="alert">
            <span>{history.error.message}</span>
            <Button variant="quiet" onClick={() => void history.refetch()}>
              重试
            </Button>
          </div>
        )}
        {stale && !history.events.length ? (
          <p className={styles.muted}>联网后可查看变化记录。</p>
        ) : history.isPending || history.isPlaceholderData ? (
          <p className={styles.muted} role="status">
            正在读取最近变化…
          </p>
        ) : history.events.length > 0 ? (
          <ul className={styles.history}>
            {history.events.map((event) => {
              const change = changeSummary(event, placeNames);
              return (
                <li key={event.id} className={styles.event}>
                  <div className={styles.eventHead}>
                    <span className={styles.eventName}>{actionLabel(event)}</span>
                    <time className={styles.noteMeta} dateTime={event.occurred_at}>
                      {time(event.occurred_at)}
                    </time>
                  </div>
                  {change && <p className={styles.reason}>{change}</p>}
                  {event.reason && <p className={styles.reason}>原因 · {event.reason}</p>}
                </li>
              );
            })}
          </ul>
        ) : (
          !history.error && <p className={styles.muted}>还没有变化记录。</p>
        )}
        {history.hasNextPage && !stale && (
          <Button
            variant="quiet"
            loading={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            加载更早
          </Button>
        )}
      </Section>

      <details className={styles.technical}>
        <summary>技术信息</summary>
        <dl>
          <div>
            <dt>物品 ID</dt>
            <dd>{item.id}</dd>
          </div>
          <div>
            <dt>版本</dt>
            <dd>{item.revision}</dd>
          </div>
        </dl>
      </details>
    </div>
  );
}

function NoteText({ note, online }: { note: NoteView; online: boolean }) {
  const { session } = useSession();
  const [expanded, setExpanded] = useState(false);
  const body = useQuery({
    queryKey: ['note-body', session.cache_key, note.itemId, note.id, note.updatedAt],
    queryFn: async ({ signal }) => {
      const value = await read<NoteV2>('get_note', { note_id: note.id }, signal);
      if (
        value.target.kind !== 'ITEM' ||
        value.target.id !== note.itemId ||
        value.id !== note.id ||
        typeof value.body !== 'string'
      )
        throw new Error('笔记暂时无法读取');
      return value.body;
    },
    enabled: online && expanded && note.body === undefined,
    retry: false,
  });
  return (
    <>
      <p className={styles.noteText}>
        {(expanded ? (note.body ?? body.data) : undefined) ?? note.excerpt}
      </p>
      {online && canExpandNote(note) && (
        <Button
          variant="quiet"
          aria-expanded={expanded}
          loading={body.isFetching}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? '收起全文' : '查看全文'}
        </Button>
      )}
      {online && expanded && body.error && (
        <div role="alert">
          无法读取全文{' '}
          <Button variant="quiet" onClick={() => void body.refetch()}>
            重试
          </Button>
        </div>
      )}
    </>
  );
}
