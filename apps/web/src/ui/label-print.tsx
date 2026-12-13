import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Checkbox, Space } from 'antd';
import { useInventory } from '../lib/inventory';
import { useSession } from '../lib/session';
import { embeddedRuntime } from '../lib/runtime';
import { canPrintLabels, itemLabelContent, itemLabelURL, printLabelBatch } from '../lib/labels';
import { renderLabel } from '../lib/label-renderer';
import { Link, useLocation } from '@tanstack/react-router';
import { usePrinter } from '../lib/printer-context';
import { LABEL_PROFILES } from '../lib/label-profiles';
import { snapshot } from '../lib/api';
import { ActionDrawer, Notice } from './components';
import { ItemCode } from './ItemCode';
import { endLabelReview, labelReviewFor } from '../lib/label-review';
import { locationName, isTerminal } from '../../../../packages/contracts/src/web';
import styles from './label-print.module.css';

const statuses = {
  pending: '',
  printing: '正在打印',
  done: '打印机已确认',
  uncertain: '待核对出纸',
  checked: '已核对出纸',
  reprint: '待补打',
};
export default function LabelPrint({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const location = useLocation();
  const { data, stale, refresh } = useInventory();
  const { session, online, expired } = useSession();
  const { printer, connected, busy: printerBusy, size } = usePrinter();
  const profile = LABEL_PROFILES[size];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const review = labelReviewFor(printer, data.household.id, ids);
  const { chosen, byId: journal } = useSyncExternalStore(review.subscribe, review.snapshot);
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const lock = useRef(false);
  const permitted = canPrintLabels() && !embeddedRuntime();
  const available = permitted && online && !stale && !expired;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!available) {
      controller.current?.abort();
    }
  }, [available]);
  const prepared = useMemo(() => {
    if (!permitted) return { pages: [], error: '' };
    try {
      if (!ids.length || ids.length > 100 || new Set(ids).size !== ids.length)
        throw new Error('请选择 1–100 件不同的物品。');
      const pages = ids.map((id) => {
        const item = data.items.find((i) => i.id === id);
        if (!item || item.record_state === 'VOID' || isTerminal(item))
          throw new Error('部分物品已不在库或无法查看，请返回重新选择。');
        const content = itemLabelContent(item, data);
        const url = itemLabelURL(id, window.location.origin);
        const image = renderLabel(content, url, profile);
        return {
          id,
          name: content.name,
          suffix: content.suffix,
          hint: [
            content.specification,
            item.parent_id ? locationName(item, data) : '',
            content.date ? content.title + ' ' + content.date : '',
          ]
            .filter(Boolean)
            .join(' · '),
          image,
          preview: image.toDataURL(),
          url,
          revision: item.revision,
          catalogRevision: data.catalog.find((c) => c.id === item.catalog_node_id)?.revision,
        };
      });
      return { pages, error: '' };
    } catch (e) {
      return { pages: [], error: (e as Error).message };
    }
  }, [data, ids, profile, permitted]);
  const pendingIndex = prepared.pages.findIndex((page) => journal[page.id] === 'uncertain');
  const pending = prepared.pages[pendingIndex];
  const completed = (id: string) => journal[id] === 'done' || journal[id] === 'checked';
  const count = ids.filter(completed).length;
  const repeats = chosen.filter((id) => completed(id) || journal[id] === 'reprint').length;
  const printing = ids.findIndex((id) => journal[id] === 'printing');
  const canSubmit =
    available &&
    connected &&
    !printerBusy &&
    !prepared.error &&
    chosen.length > 0 &&
    !pending &&
    printing < 0;
  async function print() {
    if (lock.current || !canSubmit) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const latest = await snapshot(session.household_id, abort.signal);
      if (!alive.current || abort.signal.aborted) return;
      if (
        latest.household.id !== data.household.id ||
        prepared.pages
          .filter((page) => chosen.includes(page.id))
          .some((page) => {
            const item = latest.items.find((i) => i.id === page.id);
            return (
              !item ||
              item.record_state === 'VOID' ||
              isTerminal(item) ||
              item.revision !== page.revision ||
              latest.catalog.find((c) => c.id === item.catalog_node_id)?.revision !==
                page.catalogRevision
            );
          })
      ) {
        await refresh();
        throw new Error('物品资料有变，请核对新预览。');
      }

      await printer.run((device) =>
        printLabelBatch(
          prepared.pages.filter((p) => chosen.includes(p.id)),
          device,
          abort.signal,
          (id, status) => review.record(id, status),
        ),
      );
    } catch (e) {
      if (alive.current && !abort.signal.aborted) setError((e as Error).message);
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const confirmSheet = (id: string, printed: boolean) => {
    review.confirm(id, printed);
    setError('');
  };
  const close = () => {
    endLabelReview(printer);
    onClose();
  };
  if (!permitted)
    return (
      <ActionDrawer title="打印标签" onClose={close}>
        <Notice>请用家中终端或 Mac 版 Chrome 打印。</Notice>
        <Button onClick={close}>返回</Button>
      </ActionDrawer>
    );
  const settings = {
    to: '/settings/printer',
    search: { returnTo: location.pathname + location.searchStr },
  } as const;
  const finished = count === ids.length && !chosen.length;
  const footer = pending ? (
    <div className={styles.confirm} role="alert">
      <strong>
        第 {pendingIndex + 1} 张 · {pending.name} <ItemCode value={pending.suffix} /> 出纸了吗？
      </strong>
      <Space wrap>
        <Button onClick={() => confirmSheet(pending.id, true)} disabled={busy}>
          已出纸
        </Button>
        <Button onClick={() => confirmSheet(pending.id, false)} disabled={busy}>
          未出纸，加入补打
        </Button>
      </Space>
    </div>
  ) : (
    <div className={styles.footer}>
      <span role="status">
        {printing >= 0
          ? '正在打印第 ' + (printing + 1) + ' 张'
          : busy
            ? '正在核对标签…'
            : count > 0
              ? '已确认 ' + count + ' / ' + ids.length + ' 张'
              : !connected
                ? '已选 ' + chosen.length + ' 张'
                : '共 ' + ids.length + ' 张'}
      </span>
      {busy ? (
        <Button onClick={() => controller.current?.abort()}>停止后续打印</Button>
      ) : finished ? (
        <Button type="primary" onClick={close}>
          完成
        </Button>
      ) : !connected ? (
        <Link className={styles.connect} {...settings}>
          连接 D101
        </Link>
      ) : (
        <Button type="primary" disabled={!canSubmit} onClick={() => void print()}>
          打印 {chosen.length} 张{repeats > 0 ? '（含补打 ' + repeats + ' 张）' : ''}
        </Button>
      )}
    </div>
  );
  return (
    <ActionDrawer title="打印标签" onClose={close} busy={busy} footer={footer}>
      <div className={styles.head}>
        <strong>
          D101 · {profile.name}
          {connected && ' · 已连接'}
        </strong>
        {connected && !busy && !pending && (
          <Link className={styles.link} {...settings}>
            打印设置
          </Link>
        )}
      </div>
      {!available && (
        <Notice>
          {expired ? '请重新登录后打印' : !online ? '联网后可打印' : '更新库存后可打印'}
        </Notice>
      )}
      {printerBusy && !busy && <Notice>正在打印上一批</Notice>}
      {prepared.error && <Notice danger>{prepared.error}</Notice>}
      {error && <Notice danger>{error}</Notice>}
      {busy && printing >= 0 && <p className={styles.hint}>停止后，当前一张仍可能出纸。</p>}
      {prepared.pages.map((page, index) => (
        <section
          key={page.id}
          className={styles.row}
          data-check={pending?.id === page.id || undefined}
        >
          <Checkbox
            disabled={busy || !!pending || printerBusy}
            checked={chosen.includes(page.id)}
            onChange={(e) => review.choose(page.id, e.target.checked)}
          >
            <span className={styles.identity}>
              <strong>{page.name}</strong>
              <ItemCode value={page.suffix} />
            </span>
          </Checkbox>
          {page.hint && <p className={styles.hint}>{page.hint}</p>}
          <img
            className={styles.preview}
            src={page.preview}
            width={profile.width}
            height={profile.height}
            alt={page.name + ' · 尾号 ' + page.suffix + ' 的标签预览'}
          />
          {journal[page.id] && journal[page.id] !== 'pending' && (
            <span className={styles.status}>
              第 {index + 1} 张 · {statuses[journal[page.id]]}
            </span>
          )}
        </section>
      ))}
    </ActionDrawer>
  );
}
