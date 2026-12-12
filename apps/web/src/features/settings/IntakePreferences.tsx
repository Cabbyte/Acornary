import { useEffect, useState } from 'react';
import { Alert, Button, Card, Input, Select, Space } from 'antd';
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
          throw new Error('商品或位置发生变化。请刷新库存，再核对这条偏好。');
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
            ? '已移除偏好'
            : '已保存个人偏好'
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
  return (
    <Card title="我的补货习惯" size="small" className="card">
      <Space orientation="vertical" style={{ width: '100%' }}>
        <small>仅限你在{data.household.name}使用。本次指定的位置优先，日期与余量每次单独记。</small>
        {view?.home.available && (
          <Button disabled={locked} onClick={() => void save()}>
            {view.home.preferred ? '取消常用家庭' : '将此家庭设为常用'}
          </Button>
        )}
        {view?.preferences.map((p) => (
          <div key={p.version}>
            <strong>{p.alias}</strong> ·{' '}
            {products.find((o) => o.value === p.catalog_node_id)?.label ?? '商品不可用'}
            <div>
              {p.location_id
                ? (places.find((o) => o.value === p.location_id)?.label ?? '位置不可用')
                : '不预设位置'}
              {p.weight_unit && ' · 重量单位 ' + p.weight_unit}
            </div>
            {!p.valid && <Alert type="warning" title="关联资料有变化，核对前暂停使用" />}
            <Button
              disabled={locked}
              onClick={() => {
                setDraft(p);
                setError('');
                setNotice('');
              }}
            >
              核对与修改
            </Button>
            <Button disabled={locked} type="text" danger onClick={() => void save(p, true)}>
              移除偏好
            </Button>
          </div>
        ))}
        {view && !draft && (
          <Button
            disabled={locked}
            onClick={() => {
              setDraft(blank);
              setNotice('');
              setError('');
            }}
          >
            新增补货习惯
          </Button>
        )}
        {draft && (
          <>
            <Input
              aria-label="补货简称"
              placeholder="简称，如常买的鲜奶"
              disabled={!!draft.version || busy}
              maxLength={80}
              value={draft.alias}
              onChange={(e) => setDraft({ ...draft, alias: e.target.value })}
            />
            <Select
              style={{ width: '100%' }}
              aria-label="常用商品"
              placeholder="选择商品和规格"
              showSearch={{ optionFilterProp: 'label' }}
              options={products}
              value={draft.catalog_node_id || undefined}
              onChange={(id) => setDraft({ ...draft, catalog_node_id: id })}
            />
            <Select
              style={{ width: '100%' }}
              aria-label="常用位置"
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              options={places}
              placeholder="常用位置（可选）"
              value={draft.location_id ?? undefined}
              onChange={(id) => setDraft({ ...draft, location_id: id ?? null })}
            />
            <Select
              style={{ width: '100%' }}
              aria-label="常用重量单位"
              allowClear
              options={['g', 'kg'].map((value) => ({ value, label: value }))}
              placeholder="省略重量单位时使用（可选）"
              value={draft.weight_unit ?? undefined}
              onChange={(unit) => setDraft({ ...draft, weight_unit: unit ?? null })}
            />
            <Space>
              <Button
                type="primary"
                disabled={locked || !draft.alias.trim() || !draft.catalog_node_id}
                onClick={() => void save(draft)}
              >
                保存偏好
              </Button>
              <Button disabled={busy} onClick={() => setDraft(undefined)}>
                取消
              </Button>
            </Space>
          </>
        )}
        {notice && <Alert type="success" title={notice} />}
        {error && (
          <Alert
            type="error"
            title={error}
            action={
              <Button
                onClick={() => {
                  setError('');
                  refresh((v) => v + 1);
                }}
              >
                重新读取
              </Button>
            }
          />
        )}
      </Space>
    </Card>
  );
}
