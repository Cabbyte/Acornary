import { Link } from '@tanstack/react-router';
import { Icon } from '../../../ui/icons/Icon';
import { ItemCode } from '../../../ui/ItemCode';
import { useMemo, useState } from 'react';
import { useInventory } from '../../../lib/inventory';
import { useSession } from '../../../lib/session';
import { LabelButton } from '../../../ui/label-button';
import { Button } from '../../../ui/primitives';
import type { Action } from '../../../ui/forms';
import { useInventoryView } from '../../inventory/view';
import { itemCodes } from '../selectors/items';
import styles from './IntakeReceipt.module.css';

export function IntakeReceipt({
  ids,
  open,
  close,
}: {
  ids: string[];
  open: (action: Action) => void;
  close: () => void;
}) {
  const { stale } = useInventory();
  const { session, online } = useSession();
  const [expanded, setExpanded] = useState(false);
  const { items, catalog } = useInventoryView();
  const codes = useMemo(() => itemCodes(items), [items]);
  const records = new Map(items.map((item) => [item.id, item]));
  const batch = ids.map((id) => records.get(id));
  const first = batch[0];
  const singleSku = first && batch.every((item) => item?.skuId === first.skuId);
  const name = singleSku ? catalog.find((node) => node.id === first.skuId)?.name : undefined;
  const canPrint = batch.every((i) => i && i.recordState !== 'VOID' && !i.terminal);
  const sameLocation = first && batch.every((item) => item?.location.id === first.location.id);
  return (
    <section className={styles.receipt} aria-label="本次入库">
      <div className={styles.title}>
        <span className={styles.done} aria-hidden="true">
          ✓
        </span>
        <strong role="status">
          {name && name + ' · '}已入库 {ids.length} 件
        </strong>
        {ids.length > 1 && (
          <Button
            variant="quiet"
            aria-label="本次入库明细"
            aria-expanded={expanded}
            aria-controls="intake-batch"
            onClick={() => setExpanded(!expanded)}
          >
            <Icon name="chevron-right" size={17} />
          </Button>
        )}
        <Button variant="quiet" aria-label="关闭入库回执" onClick={close}>
          <Icon name="x" size={18} />
        </Button>
      </div>
      {ids.length > 1 && (
        <div id="intake-batch" className={styles.batch} hidden={!expanded}>
          <ol>
            {ids.map((id, i) => {
              const item = batch[i];
              return (
                <li key={id}>
                  {item ? (
                    <Link to={`/items/${id}`} search={{ returnTo: '/items' }}>
                      <span>
                        {item.name} <ItemCode value={codes.get(id) ?? id.slice(-6)} />
                      </span>
                      <small>{item.location.label}</small>
                    </Link>
                  ) : (
                    '物品暂不可见'
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <div className={styles.actions}>
        <Button
          variant="primary"
          disabled={!online || stale || session.can_write === false}
          onClick={() =>
            open({
              kind: 'intake',
              parent: sameLocation ? (first.location.id ?? undefined) : undefined,
            })
          }
        >
          继续添加
        </Button>
        <LabelButton
          disabled={!online || stale || !canPrint}
          onClick={() => open({ kind: 'print', ids: ids.join(',') })}
        >
          打印标签
        </LabelButton>
        <Link to="/activity">动态</Link>
      </div>
    </section>
  );
}
