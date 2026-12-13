import { useEffect, useState } from 'react';
import { Alert, Button, Input, Select, Switch } from 'antd';
import { FormField } from '../../ui/components';
import { Icon } from '../../ui/icons/Icon';
import { Sheet } from '../../ui/primitives';
import styles from './Settings.module.css';
import {
  attr,
  ancestors,
  isContainer,
  isTerminal,
  itemName,
} from '../../../../../packages/contracts/src/web';
import { useInventory } from '../../lib/inventory';
import { useSession } from '../../lib/session';
import { read, write } from '../../lib/api';

type Preference = {
  alias: string;
  version: string;
  catalog_node_id: string;
  location_id: string | null;
  weight_unit: 'g' | 'kg' | null;
  valid: boolean;
};
type View = { preferences: Preference[]; home: { available: boolean; preferred: boolean } };
const blank = {
  alias: '',
  catalog_node_id: '',
  location_id: null,
  weight_unit: null,
  version: null,
};
type Draft = Omit<Preference, 'valid' | 'version'> & { version: string | null };
export function IntakePreferences() {
  const { session, online } = useSession();
  const { data } = useInventory();
  const [view, setView] = useState<View>();
  const [draft, setDraft] = useState<Draft>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    if (online)
      void read<View>('list_intake_preferences', {})
        .then((result) => {
          if (active) setView(result);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [online, session.cache_key, revision]);
  const products = data.catalog
    .filter(
      (n) =>
        n.kind === 'SKU' &&
        !n.one_off &&
        n.id !== data.container_catalog_id &&
        (!n.record_state || n.record_state === 'VALID'),
    )
    .map((n) => {
      const p = attr(n, 'product');
      return {
        value: n.id,
        label: [n.name, p?.brand, p?.model, p?.specification].filter(Boolean).join(' · '),
      };
    });
  const places = data.items
    .filter(
      (i) => isContainer(i) && !isTerminal(i) && (!i.record_state || i.record_state === 'VALID'),
    )
    .map((i) => ({
      value: i.id,
      label: ancestors(i.id, data.items)
        .map((a) => itemName(a, data))
        .join(' / '),
    }));
  const locked = !online || busy || session.can_write === false;
  async function save(pref?: Draft, remove = false) {
    if (!view || locked) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let target = null;
      if (pref && !remove) {
        const ids = [pref.catalog_node_id, ...(pref.location_id ? [pref.location_id] : [])];
        const context = await read<{ expected_revisions: Record<string, number> }>(
          'get_intake_context',
          { catalog_node_ids: [pref.catalog_node_id], location_ids: ids.slice(1) },
        );
        const seen = [...data.catalog, ...data.items];
        if (
          ids.some((id) => !context.expected_revisions[id]) ||
          Object.entries(context.expected_revisions).some(
            ([id, rev]) => seen.find((x) => x.id === id)?.revision !== rev,
          )
        )
          throw new Error('商品或位置已变化，请刷新库存后核对。');
        target = {
          catalog_node_id: pref.catalog_node_id,
          location_id: pref.location_id,
          weight_unit: pref.weight_unit,
          expected_revisions: context.expected_revisions,
        };
      }
      await write(
        pref ? 'set_intake_preference' : 'set_intake_home',
        {
          idempotency_key: crypto.randomUUID(),
          ...(pref
            ? { alias: pref.alias, expected_version: pref.version, target }
            : { preferred: !view.home.preferred }),
        },
        session.household_id,
        session.user_id,
        session.cache_key,
      );
      if (pref) setDraft(undefined);
      setNotice(
        pref
          ? remove
            ? '已移除'
            : '已保存'
          : view.home.preferred
            ? '已取消常用家庭'
            : '已设为常用家庭',
      );
      refresh((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
      refresh((v) => v + 1);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function edit(next?: Draft) {
    setDraft(next);
    setNotice('');
    setError('');
  }

  const readOnly = session.can_write === false;
  if (readOnly && !view?.preferences.length && !error) return null;

  const failure = error && (
    <Alert
      type="error"
      title={error}
      action={
        <Button
          disabled={!online || busy}
          onClick={() => {
            setError('');
            refresh((v) => v + 1);
          }}
        >
          重新读取
        </Button>
      }
    />
  );
  return (
    <>
      {view?.home.available && !readOnly && (
        <div className={styles.row}>
          <strong>常用补货家庭</strong>
          <Switch
            aria-label="常用补货家庭"
            checked={view.home.preferred}
            disabled={locked}
            onChange={() => void save()}
          />
        </div>
      )}
      <section>
        <div className={styles.row}>
          <h2>我的补货习惯</h2>
          {!readOnly && (
            <Button
              type="link"
              className={styles.add}
              aria-label="新增补货习惯"
              title="新增补货习惯"
              icon={<Icon name="plus" size={22} strokeWidth={2} />}
              disabled={locked || !view}
              onClick={() => edit(blank)}
            />
          )}
        </div>
        {!!view?.preferences.length && (
          <ul className={styles.preferences}>
            {view.preferences.map((p) => {
              const product =
                products.find((o) => o.value === p.catalog_node_id)?.label ?? '商品不可用';
              const place = p.location_id
                ? (places.find((o) => o.value === p.location_id)?.label ?? '位置不可用')
                : null;
              return (
                <li className={styles.row} key={p.version}>
                  <div>
                    <strong>{p.alias}</strong>
                    {!p.valid && <span className={styles.warning}>待核对 · 已停用</span>}
                    <div className={styles.meta}>
                      {[product, place, p.weight_unit].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {!readOnly && (
                    <>
                      <Button type="link" disabled={locked} onClick={() => edit(p)}>
                        {p.valid ? '编辑' : '核对'}
                      </Button>
                      <Button
                        disabled={locked}
                        type="text"
                        danger
                        onClick={() => void save(p, true)}
                      >
                        移除
                      </Button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {draft && (
          <Sheet
            title={draft.version ? '编辑补货习惯' : '新增补货习惯'}
            busy={busy}
            onClose={() => edit()}
            footer={
              <div className={styles.actions}>
                <Button
                  type="primary"
                  loading={busy}
                  disabled={locked || !draft.alias.trim() || !draft.catalog_node_id}
                  onClick={() => void save(draft)}
                >
                  保存
                </Button>
                <Button disabled={busy} onClick={() => edit()}>
                  取消
                </Button>
              </div>
            }
          >
            <p className={styles.meta}>仅自己 · {data.household.name}</p>
            <div className={styles.form}>
              <FormField label="补货简称">
                <Input
                  placeholder="如鲜奶"
                  disabled={!!draft.version || busy}
                  maxLength={80}
                  value={draft.alias}
                  onChange={(e) => setDraft({ ...draft, alias: e.target.value })}
                />
              </FormField>
              <FormField label="常用商品">
                <Select
                  disabled={busy}
                  placeholder="搜索商品或规格"
                  showSearch={{ optionFilterProp: 'label' }}
                  options={products}
                  value={draft.catalog_node_id || undefined}
                  onChange={(id) => setDraft({ ...draft, catalog_node_id: id })}
                />
              </FormField>
              <FormField label="常用位置">
                <Select
                  disabled={busy}
                  allowClear
                  showSearch={{ optionFilterProp: 'label' }}
                  options={places}
                  placeholder="可选"
                  value={draft.location_id ?? undefined}
                  onChange={(id) => setDraft({ ...draft, location_id: id ?? null })}
                />
              </FormField>
              <FormField label="默认重量单位">
                <Select
                  disabled={busy}
                  allowClear
                  options={['g', 'kg'].map((value) => ({ value, label: value }))}
                  placeholder="可选"
                  value={draft.weight_unit ?? undefined}
                  onChange={(unit) => setDraft({ ...draft, weight_unit: unit ?? null })}
                />
              </FormField>
            </div>
            {failure}
          </Sheet>
        )}
        {notice && (
          <p role="status" className={styles.status}>
            {notice}
          </p>
        )}
        {!draft && failure}
      </section>
    </>
  );
}
