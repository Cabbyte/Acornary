import { Alert, Button, Card, Descriptions, Space } from 'antd';
import { useEffect, useState } from 'react';
import {
  ancestors,
  itemName,
  attr,
  type WriteResult,
} from '../../../../packages/contracts/src/web';
import { ApiError, governance, read, write } from '../lib/api';
import {
  catalogActions,
  groupReviewInstances,
  categorySummary,
  describeValue,
  profileNames,
} from '../features/writes/catalog-changes';
import { intakeDateLabel } from '../features/writes/intake-entry';
import { definitions, templateLabels, valueAt } from './fields';
import type { TemplateId } from '../../../../packages/contracts/src/index';
import { useSession } from '../lib/session';
import { useInventory } from '../lib/inventory';
import { label } from '../lib/presentation';
import { fullPath } from '../lib/browse';
import styles from '../features/writes/WriteSheet.module.css';

export function CatalogReview({
  proposalId,
  onApproved,
  onBusyChange,
}: {
  proposalId: string;
  onBusyChange?: (busy: boolean) => void;
  onApproved: (id: string, result?: WriteResult) => void | Promise<void>;
}) {
  const { session, online } = useSession();
  const { data, stale } = useInventory();
  const [review, setReview] = useState<any>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const title = (id: string) =>
    data.catalog.find((n) => n.id === id)?.name ??
    (() => {
      const item = data.items.find((n) => n.id === id);
      return item ? itemName(item, data) + ' · ' + id.slice(-6) : '未找到对象 · ' + id.slice(-6);
    })();
  const path = (id: string) =>
    ancestors(id, data.catalog)
      .map((node) => node.name)
      .join(' / ') || title(id);
  const load = () => {
    setReview(undefined);
    setError('');
    return governance<any>('review', { proposal_id: proposalId })
      .then(setReview)
      .catch((e) => setError(e.message));
  };
  useEffect(() => {
    let active = true;
    setReview(undefined);
    setError('');
    void governance<any>('review', { proposal_id: proposalId })
      .then((v) => {
        if (active) setReview(v);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [proposalId, session.cache_key]);
  const identityLabels: Record<string, string> = {
    'product.brand': '品牌',
    'product.model': '型号',
    'product.specification': '固定规格',
    'product.net_content': '标称净含量',
    'clothing.material': '材质',
    'clothing.color': '颜色',
    'clothing.size': '尺码',
    'device.connector': '接口',
    'device.rated_power_w': '额定功率',
    'device.electrical': '电气参数',
  };
  const proposal = review?.proposal;
  const rule = proposal?.rule;
  const intake = proposal?.kind === 'intake_exception' ? proposal.intake : null;
  const batchTotal =
    intake?.lines.length > 1
      ? intake.lines
          .flatMap((line: any) => line.instances)
          .reduce((total: number, row: any) => total + row.count, 0)
      : undefined;
  const describe = (line: any, instance: any) => {
    const values = (id: string, attrs: any[] = []) =>
      attrs.find((a) => a.template_id === id)?.values ?? {};
    const defaults = intake.defaults ?? {};
    const location = instance.parent_id === undefined ? defaults.parent_id : instance.parent_id;
    const place = location ? fullPath(location, data) : '';
    const fact = (type: string, key: string) =>
      values(type, instance.initial_attributes)[key] ??
      values(type, defaults.initial_attributes)[key];
    const amount = fact('contents', 'remaining');
    const accuracy = fact('contents', 'accuracy');
    const expiry = {
      ...values('lifecycle', defaults.initial_attributes).expiry,
      ...values('lifecycle', instance.initial_attributes).expiry,
    };
    const opening = fact('lifecycle', 'opening')?.state;
    const sku = data.catalog.find((n) => n.id === line.product.catalog_node_id);
    const product = sku ? attr(sku, 'product') : values('product', line.product.initial_attributes);
    return [
      instance.display_name,
      product?.brand,
      product?.specification,
      place,
      amount &&
        '每件剩余 ' +
          (accuracy === 'ESTIMATED' ? '约 ' : '') +
          amount.value +
          ' ' +
          label(amount.unit) +
          (accuracy === 'MEASURED' ? '（实测）' : ''),
      expiry.date && intakeDateLabel(expiry.date_kind) + ' ' + expiry.date,
      opening === 'SEALED' ? '未开封' : opening === 'OPENED' ? '已开封' : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const command = proposal?.kind === 'catalog_command' ? proposal : null;
  const actionName =
    command && Object.hasOwn(catalogActions, command.operation)
      ? catalogActions[command.operation as keyof typeof catalogActions]
      : undefined;
  function commandChanges() {
    const input = command.input;
    const id = input.catalog_node_id ?? input.target?.id ?? input.item_id;
    const node = data.catalog.find((record) => record.id === id);
    const item = data.items.find((record) => record.id === id);
    const rows = [
      { label: '操作', children: actionName ?? '当前版本无法识别，请更新后重新核对。' },
    ];
    if (id) rows.push({ label: '对象', children: title(id) });
    const changes = (label: string, before: unknown, after: unknown) => {
      rows.push({ label, children: describeValue(before) + ' → ' + describeValue(after) });
    };
    if (command.operation === 'create_catalog_node') {
      rows.push({ label: input.kind === 'GROUP' ? '新分类' : '新商品', children: input.name });
    } else if (input.name) changes('名称', node?.name, input.name);
    if ('parent_id' in input) {
      const destination = input.parent_id ? path(input.parent_id) : '顶层目录';
      if (node)
        changes('所属分类', node.parent_id ? path(node.parent_id) : '顶层目录', destination);
      else rows.push({ label: '所属分类', children: destination });
    }
    if ('profile' in input)
      changes('商品类型', node?.profile && profileNames[node.profile], profileNames[input.profile]);
    if ('capabilities' in input) changes('自定义功能', node?.capabilities, input.capabilities);
    if ('one_off' in input) changes('仅使用一次', node?.one_off, input.one_off);
    if (input.core?.catalog_node_id) {
      changes('所属商品', item && title(item.catalog_node_id), title(input.core.catalog_node_id));
    }
    if (input.reason && input.reason !== proposal.reason)
      rows.push({ label: '原因', children: input.reason });
    if (command.operation === 'void_catalog_node')
      rows.push({ label: '执行后', children: '商品将作废，不再用于入库。' });
    const attributes = [
      ...(input.initial_attributes ?? []),
      ...(input.attributes ?? []),
      ...(input.template_id ? [input] : []),
    ];
    for (const patch of attributes) {
      const template = patch.template_id as TemplateId;
      const old = (node ?? item)?.attributes.find((a) => a.template_id === template);
      rows.push({ label: '资料', children: templateLabels[template] ?? template });
      if (command.operation === 'upgrade_attributes')
        changes(
          '模板版本',
          patch.from_version ?? old?.template_version,
          patch.to_version ?? patch.template_version,
        );
      const fields = definitions[template] ?? [];
      const updates = new Set<string>([...Object.keys(patch.set ?? {}), ...(patch.unset ?? [])]);
      if (patch.values || command.operation === 'remove_attributes') {
        // Include fields dropped by full template replacement as well as supplied values.
        for (const key of [...Object.keys(old?.values ?? {}), ...Object.keys(patch.values ?? {})]) {
          const nested = fields.filter((field) => field.path.startsWith(key + '.'));
          if (!nested.length) updates.add(key);
          for (const field of nested) updates.add(field.path);
        }
      }
      for (const key of updates) {
        const before = valueAt(old?.values, key);
        const after = patch.values ? valueAt(patch.values, key) : patch.set?.[key];
        if (before === undefined && after === undefined && !patch.unset?.includes(key)) continue;
        changes(fields.find((field) => field.path === key)?.label ?? key, before, after);
      }
    }
    return rows.map((row, index) => ({ key: String(index), ...row }));
  }
  const previous = review?.policy?.rules?.find((r: any) => r.branch_id === rule?.branch_id);
  const approve = async () => {
    if (busy || !online || stale || (command && !actionName)) return;
    setBusy(true);
    onBusyChange?.(true);
    setError('');
    try {
      const result =
        review.status === 'APPROVED'
          ? { approval_id: proposalId }
          : await governance<any>('confirm', {
              proposal_id: proposalId,
              challenge: review.challenge,
            });
      if (intake) {
        setReview({ ...review, status: 'APPROVED' });
        const idempotency_key = 'intake:' + proposalId;
        const saved = await write(
          'commit_intake',
          { ...intake, approval_id: result.approval_id, idempotency_key },
          session.household_id,
          session.user_id,
          session.cache_key,
        ).catch(async (error) => {
          if (!(error instanceof ApiError) || error.code !== 'NETWORK') throw error;
          const recovered = await read<WriteResult & { receipt: { approval_id?: string } }>(
            'get_intake_receipt',
            { idempotency_key },
          ).catch(() => null);
          if (recovered?.receipt?.approval_id !== proposalId) throw error;
          return recovered;
        });
        await onApproved(result.approval_id, saved);
      } else await onApproved(result.approval_id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };
  return (
    <Card
      className={styles.approval}
      title={
        proposal && (
          <div className={styles.title}>
            <strong>{data.household.name}</strong>
            <span>
              {rule ? '长期分类规则' : review.status === 'APPROVED' ? '已批准 · 仅本次' : '仅本次'}
            </span>
          </div>
        )
      }
      size="small"
      style={{ margin: '12px 0' }}
    >
      {!proposal && !error && <p role="status">正在核对变更…</p>}
      {error && (
        <Alert
          type="error"
          title={error}
          action={<Button onClick={() => void load()}>重新核对</Button>}
        />
      )}
      {proposal && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          {(!intake ||
            !intake.lines.some(
              (line: any) => line.product.classification_reason?.trim() === proposal.reason.trim(),
            )) &&
            proposal.reason !== '核对本次明确的目录修改' && <p>{proposal.reason}</p>}
          {command && <p>批准后还需提交原操作</p>}
          {batchTotal && <strong>共 {batchTotal} 件</strong>}
          {rule ? (
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: 'branch', label: '适用分类', children: title(rule.branch_id) },
                {
                  key: 'standard',
                  label: '确认时标准名称',
                  children: rule.standard_name ?? title(rule.branch_id),
                },
                { key: 'meaning', label: '含义', children: rule.meaning },
                { key: 'boundary', label: '边界', children: rule.boundaries },
                { key: 'basis', label: '划分依据', children: rule.subdivision_basis },
                {
                  key: 'direct',
                  label: '直接挂商品',
                  children: rule.allow_direct_products ? '允许，优先沿用' : '不允许',
                },
                {
                  key: 'extend',
                  label: '分类扩展',
                  children: rule.allow_new_groups
                    ? `允许在分支内扩展，最多 ${rule.max_new_depth} 层`
                    : '不允许自动新增分类',
                },
                {
                  key: 'names',
                  label: '命名约束',
                  children: `${rule.naming_guidance}；禁止名称：${rule.forbidden_names.join('、') || '无'}`,
                },
                {
                  key: 'aliases',
                  label: '已确认别名',
                  children:
                    rule.aliases
                      .map((a: any) => `${a.name} → ${title(a.catalog_node_id)}`)
                      .join('；') || '无',
                },
                {
                  key: 'identity',
                  label: '区分同款的属性',
                  children:
                    rule.identity_fields.map((f: string) => identityLabels[f] ?? f).join('、') ||
                    '仅名称；同名有歧义时澄清',
                },
                {
                  key: 'legacy',
                  label: '历史例外',
                  children: rule.legacy_exceptions.map(title).join('、') || '无',
                },
              ]}
            />
          ) : intake ? (
            intake.lines.map((line: any, i: number) => {
              const groups = groupReviewInstances(line.instances);
              const total = groups.reduce((n, row) => n + row.count, 0);
              return (
                <section key={i} className={styles.approvalLine}>
                  <h3 className={styles.product}>
                    <span>{line.product.name ?? title(line.product.catalog_node_id)}</span>
                    <span>× {total} 件</span>
                  </h3>
                  <p>{categorySummary(line.product, path)}</p>
                  {line.product.classification_reason && (
                    <p>归类理由 · {line.product.classification_reason}</p>
                  )}
                  {groups.map((instance, index) => {
                    const details = describe(line, instance);
                    if (groups.length === 1) return details && <p key={index}>{details}</p>;
                    return (
                      <p key={index}>
                        {instance.count} 件 · {details || '未指定位置'}
                      </p>
                    );
                  })}
                </section>
              );
            })
          ) : (
            command && <Descriptions column={1} size="small" items={commandChanges()} />
          )}
          {previous && (
            <details>
              <summary>查看原有规则</summary>
              <p>
                {previous.meaning} · {previous.boundaries} · {previous.subdivision_basis}
              </p>
              <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(previous, null, 2)}</pre>
            </details>
          )}
          <details>
            <summary>原始请求与版本</summary>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(proposal, null, 2)}
            </pre>
          </details>
          {(stale || !online) && (
            <Alert type="warning" title="请恢复连接并刷新库存，再核对变更。" />
          )}
          {rule && <p>仅影响今后的操作</p>}
          <Button
            type="primary"
            loading={busy}
            danger={
              command?.operation === 'void_catalog_node' ||
              command?.operation === 'remove_attributes'
            }
            disabled={
              !online || stale || session.can_write === false || (!intake && !rule && !actionName)
            }
            onClick={() => void approve()}
          >
            {rule
              ? '保存为长期规则'
              : intake
                ? review.status === 'APPROVED'
                  ? '继续入库'
                  : '批准并入库'
                : '仅批准本次'}
          </Button>
        </Space>
      )}
    </Card>
  );
}
export function PendingCatalogReviews() {
  const { session } = useSession();
  const { data, refresh } = useInventory();
  const [message, notify] = useState('');
  const [expanded, setExpanded] = useState<string>();
  const [reviewing, setReviewing] = useState(false);
  const [pending, setPending] = useState<Array<{ id: string; kind: string }>>([]);
  useEffect(() => {
    if (session.can_write === false) return;
    if (data.pending_reviews) {
      setPending(data.pending_reviews);
      return;
    }
    let active = true;
    void read<any>('get_catalog_policy', {})
      .then((p) => {
        if (active)
          setPending(
            [...(p.ready_intakes ?? []), ...p.pending_proposals].map((r) => ({
              id: r.id,
              kind: r.proposal.kind,
            })),
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session.cache_key, session.can_write, data.pending_reviews, data.cached_at]);
  if (session.can_write === false) return null;
  const current =
    expanded && !pending.some((p) => p.id === expanded)
      ? ''
      : (expanded ?? (pending.length === 1 && session.host === 'mcp' ? pending[0].id : ''));
  const labels: Record<string, string> = {
    policy: '长期规则',
    intake_exception: '本次入库',
    catalog_command: '目录变更',
  };
  return (
    <>
      {message && <Alert type="success" closable onClose={() => notify('')} title={message} />}
      {pending.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <Button
            disabled={reviewing}
            aria-expanded={!!current}
            onClick={() => setExpanded(current ? '' : pending[0].id)}
          >
            {current ? '收起待核对事项' : '查看待核对事项'} · {pending.length}
          </Button>
          {current && pending.length > 1 && (
            <Space wrap style={{ marginTop: 8 }}>
              {pending.map((p) => (
                <Button
                  key={p.id}
                  disabled={reviewing}
                  aria-pressed={p.id === current}
                  type={p.id === current ? 'primary' : 'default'}
                  onClick={() => setExpanded(p.id)}
                >
                  {labels[p.kind] ?? '其他变更'} · {p.id.slice(-6)}
                </Button>
              ))}
            </Space>
          )}
        </div>
      )}
      {pending
        .filter((p) => p.id === current)
        .map((p) => (
          <CatalogReview
            onBusyChange={setReviewing}
            key={p.id}
            proposalId={p.id}
            onApproved={(_, saved) => {
              setExpanded('');
              setPending((rows) => rows.filter((r) => r.id !== p.id));
              if (saved) {
                const total = saved.affected_objects.filter(
                  (o) => o.kind === 'ITEM' && o.before_revision === 0,
                ).length;
                notify('已入库 ' + total + ' 件');
                void refresh().catch(() => notify('已入库 ' + total + ' 件，请刷新库存。'));
              } else notify(p.kind === 'policy' ? '长期规则已保存' : '已批准，尚未执行');
            }}
          />
        ))}
    </>
  );
}
