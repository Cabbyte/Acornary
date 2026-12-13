import { ItemCode } from '../../../ui/ItemCode.js';
import { Dropdown } from 'antd';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { detailLink } from '../../../next/screens/return-route.js';
import type { Action } from '../../../ui/forms.js';
import { Button } from '../../../ui/primitives/index.js';
import { Icon } from '../../../ui/icons/Icon.js';
import { dueText, type EnrichedItem } from '../selectors/items.js';
import styles from './ItemsScreen.module.css';

export function ProductRow({
  entries,
  expandedNow,
  toggle,
  restock,
  total,
  renderItem,
}: {
  entries: EnrichedItem[];
  expandedNow: boolean;
  toggle: () => void;
  restock?: () => void;
  total?: number;
  renderItem: (entry: EnrichedItem) => ReactNode;
}) {
  const { item, product: name, icon, tone } = entries[0];

  const id = item.skuId;

  const opened = entries.filter((e) => e.opening === '已开封').length;
  const unknown = entries.filter((e) => !e.opening).length;
  const showOpening = entries.some(
    (e) => e.opening || e.item.profile === 'CONSUMABLE' || e.remaining,
  );
  const places = [...new Map(entries.map((e) => [e.item.location.id, e.item.location])).values()];
  const unplaced = entries.filter(({ item }) => !item.location.id).length;
  const known = places.filter((place) => place.id);
  const distinctNames = new Set(known.map((p) => p.path.at(-1))).size === known.length;
  const locationSummary = unplaced
    ? known.length
      ? `${known.length} 处 · ${unplaced} 件未指定位置`
      : '未指定位置'
    : known.length === 1
      ? known[0].label
      : known.length > 2
        ? `${known.length} 处`
        : known.map((p) => (distinctNames ? (p.path.at(-1) ?? p.label) : p.label)).join('、');
  const alerts = entries.filter((e) => e.attention);
  const severe = alerts.filter((e) => e.attention?.tone === 'danger').length;

  const openingText = [
    opened ? `已开封 ${opened} 件` : '',
    unknown ? `${unknown} 件开封未知` : '',
    !opened && !unknown ? '均未开封' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section key={id} className={styles.group} data-expanded={expandedNow}>
      <div className={styles.row}>
        <button
          type="button"
          className={styles.cover}
          aria-expanded={expandedNow}
          aria-label={`${expandedNow ? '收起' : '展开'} ${name} · ${entries.length} 件`}
          onClick={toggle}
        />
        <span className={styles.glyph} data-tone={tone}>
          <Icon name={icon} size={21} />
        </span>
        <span className={styles.name}>
          <strong>{name}</strong>
          <small>{entries[0].category}</small>
        </span>
        <span className={styles.place}>{locationSummary}</span>
        <span className={styles.quantity}>
          <strong>{entries.length} 件</strong>
          {total && total > entries.length && (
            <small className={styles.total}>全家 {total} 件</small>
          )}
        </span>
        <span className={styles.status}>
          {alerts.length > 0 && (
            <span
              className={styles.badge}
              data-tone={
                severe
                  ? 'danger'
                  : alerts.some((e) => e.attention?.tone === 'warning')
                    ? 'warning'
                    : 'neutral'
              }
            >
              {alerts.length} 件需留意
            </span>
          )}
        </span>
        <span className={styles.chevron}>
          <Icon name="chevron-right" size={20} />
        </span>
        {expandedNow && (showOpening || restock) && (
          <div className={styles.groupActions}>
            {showOpening && <span>{openingText}</span>}
            {restock && (
              <Button size="sm" variant="quiet" onClick={restock}>
                补货
              </Button>
            )}
          </div>
        )}
      </div>
      {expandedNow && <div className={styles.children}>{entries.map(renderItem)}</div>}
    </section>
  );
}

export function ItemRow({
  entry,
  code,
  today,
  returnTo,
  selecting,
  selected,
  onSelect,
  open,
  writable,
  printable,
  consume,
  canOpen,
}: {
  entry: EnrichedItem;
  code: string;
  today: string;
  returnTo: string;
  selecting: boolean;
  selected: boolean;
  onSelect: () => void;
  open: (action: Action) => void;
  writable: boolean;
  printable: boolean;
  consume: boolean;
  canOpen: boolean;
}) {
  const { item, product, remaining, expiry, dateLabel, attention, opening } = entry;
  const state = opening ?? (item.profile === 'CONSUMABLE' || remaining ? '开封未知' : undefined);
  const label = [
    item.name,
    '尾号 ' + code,
    item.location.label,
    remaining,
    state,
    expiry && dateLabel + ' ' + expiry,
    attention?.label,
  ]
    .filter(Boolean)
    .join('，');
  const actions = [
    ...(writable && consume ? [{ key: 'consume', label: '记录消耗' }] : []),
    ...(writable && canOpen ? [{ key: 'open', label: '记录开封' }] : []),
    ...(writable
      ? [
          { key: 'move', label: '移动位置' },
          { key: 'edit', label: '编辑物品' },
        ]
      : []),
    ...(printable ? [{ key: 'print', label: '打印标签' }] : []),
  ];
  return (
    <div className={styles.row} data-item="" data-selected={selected}>
      {selecting ? (
        <input
          type="checkbox"
          className={styles.cover}
          checked={selected}
          onChange={onSelect}
          aria-label={'选择 ' + item.name}
          aria-description={label}
        />
      ) : (
        <Link
          {...detailLink('/items/' + item.id, returnTo)}
          className={styles.cover}
          aria-label={label}
        />
      )}
      {selecting ? (
        <span className={styles.check} aria-hidden="true">
          {selected ? '✓' : ''}
        </span>
      ) : (
        <span className={styles.glyph} data-tone={entry.tone}>
          <Icon name={entry.icon} size={21} />
        </span>
      )}
      <span className={styles.name}>
        <strong>{item.name}</strong>
        <span className={styles.metrics}>
          <ItemCode value={code} />
          {remaining ? (
            <strong>{remaining}</strong>
          ) : (
            item.profile === 'CONSUMABLE' && <small>余量未知</small>
          )}
        </span>
        {product !== item.name && <small>{product}</small>}
      </span>
      <span className={styles.place}>{item.location.label}</span>
      {state && <span className={styles.state}>{state}</span>}
      <span className={styles.status}>
        {attention && attention.days === undefined && (
          <span className={styles.badge} data-tone={attention.tone}>
            {attention.label}
          </span>
        )}
        {expiry && (
          <small data-tone={attention?.days !== undefined ? attention.tone : undefined}>
            {dateLabel} · <time dateTime={expiry}>{dueText(expiry, today, attention?.days)}</time>
          </small>
        )}
      </span>
      {!selecting && actions.length > 0 && (
        <Dropdown
          trigger={['click']}
          autoFocus
          placement="bottomRight"
          menu={{ items: actions, onClick: ({ key }) => open({ kind: key, target: item.id }) }}
        >
          <button
            className={styles.more}
            type="button"
            aria-haspopup="menu"
            aria-label={item.name + ' 的更多操作'}
          >
            <Icon name="more" size={20} strokeWidth={2} />
          </button>
        </Dropdown>
      )}
    </div>
  );
}
