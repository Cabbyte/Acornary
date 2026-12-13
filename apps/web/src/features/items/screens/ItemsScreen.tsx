import { ItemCode } from '../../../ui/ItemCode.js';
import { ItemRow, ProductRow } from './InventoryRows.js';
import { Dropdown, Modal } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFeature } from '../../api/connection.js';
import { writeCapabilities } from '../../writes/selectors.js';
import { readCoreSearch, type CoreSearch } from '../../../app/search.js';
import { ScreenBack } from '../../../next/screens/ScreenBack.js';
import { returnRoute } from '../../../next/screens/return-route.js';
import { useSession } from '../../../lib/session.js';
import { useInventory } from '../../../lib/inventory.js';
import { canPrintLabels } from '../../../lib/labels.js';
import { embeddedRuntime } from '../../../lib/runtime.js';
import { Button, EmptyState } from '../../../ui/primitives/index.js';
import { Icon } from '../../../ui/icons/Icon.js';
import type { Action } from '../../../ui/forms.js';
import { groupByProduct, type EnrichedItem } from '../selectors/items.js';
import { useBrowseItems } from '../useBrowseItems.js';
import styles from './ItemsScreen.module.css';

type Open = (action: Action) => void;
const sortLabels = { attention: '按关注度', name: '按名称', created: '按创建时间' };

export function ItemsScreen({
  open,
  locationId,
  catalogId,
  searchMode = false,
}: {
  open: Open;
  locationId?: string;
  catalogId?: string;
  searchMode?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const params = readCoreSearch(location.searchStr);
  locationId ??= params.location;
  catalogId ??= params.category;
  const source = returnRoute(location.searchStr)
    ? (new URLSearchParams(location.searchStr).get('returnTo') ?? undefined)
    : undefined;
  const search = params.q ?? '';
  const sort = params.sort ?? 'attention';
  const attentionOnly = params.view === 'attention';
  const { session, online } = useSession();
  const { data: inventory } = useInventory();
  const {
    stock,
    sorted,
    more,
    pending,
    failed,
    stale,
    invalidCursor,
    alertCount,
    partialCount,
    loadingMore,
    loadMore,
    retry,
  } = useBrowseItems({ ...params, location: locationId, category: catalogId });
  const { byId, catalog, locations, totals, codes, today } = stock;
  const currentLocation = locations.find((l) => l.id === locationId);
  const product = catalogId ? catalog.get(catalogId) : undefined;
  const profile = useFeature('profile_capabilities');
  const printable = !embeddedRuntime() && canPrintLabels();
  const records = useMemo(() => new Map(inventory.items.map((i) => [i.id, i])), [inventory.items]);
  const current = online && !stock.stale && !stale && !pending && !failed;
  const writable = current && session.can_write !== false;
  const scope = { ...params, category: catalogId, location: undefined, returnTo: source };
  const searchRef = useRef<HTMLInputElement>(null);
  function update(patch: Partial<CoreSearch>) {
    void navigate({
      to: location.pathname,
      search: { ...params, returnTo: source, ...patch },
      replace: 'q' in patch,
      resetScroll: false,
    });
  }
  function setLocation(id?: string) {
    void navigate({ to: id ? '/places/' + id : '/items', search: scope });
  }
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        document.querySelector('[role="dialog"]') ||
        (event.target as HTMLElement)?.closest('input, textarea, [contenteditable="true"]')
      )
        return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
  const expandedKey = ['expanded-products', session.cache_key, inventory.household.id];
  const [expanded, setExpanded] = useState(
    () => new Set(client.getQueryData<string[]>(expandedKey)),
  );
  function toggleExpanded(id: string) {
    const next = new Set(expanded);
    if (!next.delete(id)) next.add(id);
    setExpanded(next);
    client.setQueryData(expandedKey, [...next]);
  }
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState(new Map<string, number>());
  const [review, setReview] = useState(false);
  const selectedIds = [...selected.keys()];
  const visibleIds = new Set(sorted.map((e) => e.item.id));
  const hidden = selectedIds.filter((id) => !visibleIds.has(id));
  const tooMany = selectedIds.length > 100;
  const changed =
    sorted.some(({ item }) => selected.has(item.id) && selected.get(item.id) !== item.revision) ||
    selectedIds.some((id) => {
      const record = byId.get(id);
      return (
        !record ||
        record.terminal ||
        record.recordState === 'VOID' ||
        record.revision !== selected.get(id)
      );
    });
  function toggle(entry: EnrichedItem) {
    const next = new Map(selected);
    if (!next.delete(entry.item.id)) next.set(entry.item.id, entry.item.revision);
    setSelected(next);
  }
  function remove(ids: string[]) {
    const next = new Map(selected);
    for (const id of ids) next.delete(id);
    setSelected(next);
    if (!next.size) setReview(false);
  }
  const groups = groupByProduct(sorted);
  const individual =
    selecting ||
    attentionOnly ||
    product?.kind === 'SKU' ||
    (groups.length === 1 && !!search && groups[0][0].product === search.trim());
  const scoped = !!(locationId || catalogId || search || attentionOnly);
  const empty =
    !pending &&
    !failed &&
    !more &&
    !stale &&
    !stock.stale &&
    !scoped &&
    !sorted.length &&
    !stock.items.length;
  const firstRun = empty && writable && !searchMode && !selecting;
  const add = () =>
    open({
      kind: 'intake',
      parent: locationId,
      target:
        product?.kind === 'SKU' && !product.oneOff && product.recordState === 'VALID'
          ? product.id
          : undefined,
    });
  const clear = () => void navigate({ to: '/items', search: { ui: params.ui } });
  const title = searchMode
    ? '搜索'
    : (product?.name ??
      (catalogId ? '商品实物' : (currentLocation?.name ?? (locationId ? '当前位置' : '我的物品'))));
  const summary = pending
    ? '正在读取…'
    : failed
      ? '读取失败'
      : `${more ? '已加载 ' : ''}${sorted.length} 件 · ${groups.length} 种`;
  const returnTo = location.pathname + location.searchStr;
  const renderItem = (entry: EnrichedItem) => {
    const { item } = entry;
    const record = records.get(item.id);
    const synced = record?.revision === item.revision;
    const capabilities = writeCapabilities(record, profile);
    return (
      <ItemRow
        key={item.id}
        entry={entry}
        today={today}
        code={codes.get(item.id) ?? item.id.slice(-6)}
        returnTo={returnTo}
        selecting={selecting}
        selected={selected.has(item.id)}
        onSelect={() => toggle(entry)}
        open={open}
        writable={writable && synced && capabilities.active}
        printable={printable && current && synced}
        consume={capabilities.consume}
        canOpen={capabilities.open}
      />
    );
  };
  const batch = (kind: string) => {
    setReview(false);
    open({ kind, ids: selectedIds.join(',') });
  };
  const batchActions = (
    <>
      <Button size="sm" disabled={!writable || changed || tooMany} onClick={() => batch('move')}>
        移动
      </Button>
      {printable && (
        <Button
          size="sm"
          variant="secondary"
          disabled={!current || changed || tooMany}
          onClick={() => batch('print')}
        >
          打印
        </Button>
      )}
    </>
  );
  return (
    <div className={styles.page} data-batch={selecting && selected.size > 0}>
      {source && <ScreenBack />}
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1>{title}</h1>
          <p>
            <span className={styles.household} title={inventory.household.name}>
              {inventory.household.name}
            </span>
            {!firstRun && <span role="status">{summary}</span>}
          </p>
        </div>
        <div className={styles.headerActions}>
          {(!empty || selecting) && (
            <Button
              variant="quiet"
              onClick={() => {
                setSelecting(!selecting);
                setSelected(new Map());
              }}
            >
              {selecting ? '取消选择' : '选择'}
            </Button>
          )}
          {!selecting && !firstRun && (
            <Button aria-label="添加物品" disabled={!writable} onClick={add}>
              <Icon name="plus" size={17} />
              添加
            </Button>
          )}
        </div>
      </header>

      {!firstRun && (
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Icon name="search" size={19} />
            <input
              ref={searchRef}
              type="search"
              value={search}
              autoFocus={searchMode}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !event.nativeEvent.isComposing)
                  update({ q: undefined });
              }}
              onChange={(event) => update({ q: event.target.value || undefined })}
              placeholder={stock.stale ? '搜索缓存中的物品' : '搜索物品或条码'}
              aria-label="搜索物品"
            />
            {!search && <kbd>/</kbd>}
          </label>
          <button
            type="button"
            className={styles.filter}
            aria-pressed={attentionOnly}
            onClick={() => update({ view: attentionOnly ? undefined : 'attention' })}
          >
            <Icon name="calendar-clock" size={16} />
            需留意
            {!pending && !failed && !stale && !stock.stale && today && alertCount > 0 && (
              <b>
                {alertCount}
                {partialCount ? '+' : ''}
              </b>
            )}
          </button>
          <Dropdown
            trigger={['click']}
            autoFocus
            placement="bottomRight"
            menu={{
              selectable: true,
              selectedKeys: [locationId ?? 'all'],
              className: styles.locationMenu,
              items: [
                { key: 'all', label: '全部位置' },
                ...locations.map((l) => ({ key: l.id, label: l.label })),
                { type: 'divider' },
                {
                  key: 'new',
                  disabled: !writable,
                  label: locationId ? '新建下级位置' : '新建位置',
                },
              ],
              onClick: ({ key }) =>
                key === 'new'
                  ? open({ kind: 'place', parent: locationId })
                  : setLocation(key === 'all' ? undefined : key),
            }}
          >
            <button
              type="button"
              className={styles.filter}
              aria-haspopup="menu"
              data-active={!!locationId}
            >
              <Icon name="map-pin" size={16} />
              位置
            </button>
          </Dropdown>
          <button
            type="button"
            className={styles.filter}
            title="切换排序"
            onClick={() =>
              update({
                sort: sort === 'attention' ? 'name' : sort === 'name' ? 'created' : 'attention',
              })
            }
          >
            <Icon name="arrow-up-down" size={15} />
            {sortLabels[sort]}
          </button>
        </div>
      )}
      {(locationId || catalogId) && (
        <div className={styles.scopes}>
          {locationId && (
            <button
              type="button"
              onClick={() => setLocation()}
              aria-label={'取消位置筛选 ' + (currentLocation?.label ?? '')}
            >
              {currentLocation?.label ?? '位置不可用'}
              <Icon name="x" size={16} />
            </button>
          )}
          {catalogId && (
            <button
              type="button"
              onClick={() =>
                void navigate({
                  to: locationId ? '/places/' + locationId : '/items',
                  search: { ...params, category: undefined, location: undefined },
                })
              }
              aria-label={'取消商品筛选 ' + (product?.name ?? '')}
            >
              {product?.name ?? '商品不可用'}
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
      )}
      {stale && (
        <div className={styles.banner} role="status">
          库存有新变化，请刷新后核对。
          <Button size="sm" onClick={retry}>
            刷新
          </Button>
        </div>
      )}
      {!today && <p className={styles.banner}>家庭时区未确认，暂不判断日期是否已过。</p>}
      {pending ? (
        <div className={styles.ledger} aria-label="正在读取物品" role="status">
          {[0, 1, 2].map((i) => (
            <div className={styles.skeletonRow} key={i} />
          ))}
        </div>
      ) : failed ? (
        <div className={styles.banner} role="alert">
          {invalidCursor ? '列表已更新，正在重新读取。' : '物品列表读取失败，请检查连接。'}
          <Button size="sm" onClick={retry}>
            重试
          </Button>
        </div>
      ) : firstRun ? (
        <div className={styles.firstRun}>
          <Icon name="package" size={48} />
          <Button onClick={add}>
            <Icon name="plus" size={18} />
            添加第一件
          </Button>
          <Button variant="quiet" onClick={() => open({ kind: 'place' })}>
            设置位置
          </Button>
        </div>
      ) : !sorted.length ? (
        <EmptyState
          className={styles.empty}
          icon={<Icon name={empty ? 'package' : 'search'} />}
          title={
            empty
              ? '家里还没记下物品'
              : more
                ? attentionOnly && !stale
                  ? '正在核对更多物品'
                  : '已加载的记录里没有在库物品'
                : attentionOnly
                  ? '当前范围没有可显示的提醒'
                  : '没有匹配的物品'
          }
          description={more ? '已加载部分库存，结果还不完整。' : undefined}
          action={
            scoped && !more ? (
              <Button variant="secondary" onClick={clear}>
                清除筛选
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className={styles.ledger}>
          {selecting && (
            <label className={styles.selectAll}>
              <input
                type="checkbox"
                aria-label="选择当前已加载物品"
                checked={sorted.every(({ item }) => selected.has(item.id))}
                ref={(node) => {
                  if (node)
                    node.indeterminate =
                      sorted.some(({ item }) => selected.has(item.id)) && !node.checked;
                }}
                onChange={(event) => {
                  const next = new Map(selected);
                  for (const { item } of sorted)
                    event.target.checked ? next.set(item.id, item.revision) : next.delete(item.id);
                  setSelected(next);
                }}
              />
              选择当前已加载的 {sorted.length} 件
            </label>
          )}
          <div className={styles.columns} aria-hidden="true">
            <span /> <span>{individual ? '实物' : '物品'}</span>
            <span>存放位置</span>
            <span>数量与状态</span>
            <span>提醒与日期</span>
          </div>
          {individual
            ? sorted.map(renderItem)
            : groups.map((entries) => {
                if (entries.length === 1) return renderItem(entries[0]);
                const id = entries[0].item.skuId;
                const sku = catalog.get(id);
                return (
                  <ProductRow
                    key={id}
                    entries={entries}
                    expandedNow={expanded.has(id)}
                    toggle={() => toggleExpanded(id)}
                    restock={
                      writable && sku?.recordState === 'VALID' && !sku.oneOff
                        ? () => open({ kind: 'intake', target: id, parent: locationId })
                        : undefined
                    }
                    total={locationId || more || search ? totals.get(id) : undefined}
                    renderItem={renderItem}
                  />
                );
              })}
        </div>
      )}
      {more && (
        <div className={styles.loadMore} role="status">
          {attentionOnly && !stale ? (
            '正在核对其余库存…'
          ) : (
            <Button variant="secondary" loading={loadingMore} onClick={loadMore}>
              加载更多
            </Button>
          )}
        </div>
      )}
      {selecting && selected.size > 0 && (
        <div className={styles.batchBar} role="region" aria-label="批量操作">
          <button
            className={styles.review}
            type="button"
            onClick={() => setReview(true)}
            aria-haspopup="dialog"
          >
            <strong>已选 {selected.size} 件</strong>
            <small>
              {tooMany
                ? '每次最多 100 件'
                : changed
                  ? '有记录已变化'
                  : pending || failed
                    ? '范围待核对'
                    : hidden.length
                      ? `筛选外 ${hidden.length} 件`
                      : '查看明细'}
            </small>
          </button>
          {hidden.length || changed || tooMany ? (
            <Button size="sm" onClick={() => setReview(true)}>
              核对选择
            </Button>
          ) : (
            batchActions
          )}
        </div>
      )}
      <Modal
        open={review}
        title={`核对已选的 ${selected.size} 件`}
        onCancel={() => setReview(false)}
        footer={
          <div className={styles.reviewActions}>
            {!!hidden.length && (
              <Button variant="quiet" disabled={pending || failed} onClick={() => remove(hidden)}>
                移除筛选外 {hidden.length} 件
              </Button>
            )}
            {batchActions}
          </div>
        }
      >
        {tooMany && <p role="alert">一次最多操作 100 件。请移除部分物品，分批处理。</p>}
        {changed && <p role="alert">部分物品已变化，请移除后重新选择。</p>}
        <div className={styles.reviewList}>
          {selectedIds.map((id) => {
            const item = byId.get(id);
            return (
              <div key={id}>
                <span>
                  <strong>{item?.name ?? '物品不可用'}</strong>{' '}
                  <ItemCode value={codes.get(id) ?? id.slice(-6)} />
                  <small>
                    {item?.location.label}
                    {!visibleIds.has(id) && ' · 筛选外'}
                    {item?.revision !== selected.get(id) && ' · 已变化'}
                  </small>
                </span>
                <Button variant="quiet" onClick={() => remove([id])}>
                  移除
                </Button>
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
