import { Alert, Button, Card, Descriptions, Space } from 'antd';
import { useEffect, useState } from 'react';
import {
  ancestors,
  itemName,
  attr,
  type WriteResult,
} from '../../../../packages/contracts/src/web';
import { ApiError, governance, read, write } from '../lib/api';
import { useSession } from '../lib/session';
import { useInventory } from '../lib/inventory';

export function CatalogReview({
  proposalId,
  onApproved,
}: {
  proposalId: string;
  onApproved: (id: string, result?: WriteResult) => void | Promise<void>;
}) {
  const { session } = useSession();
  const { data } = useInventory();
  const [review, setReview] = useState<any>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const title = (id: string) =>
    data.catalog.find((n) => n.id === id)?.name ??
    data.items.find((n) => n.id === id)?.display_name ??
    id;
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
  };
  const proposal = review?.proposal;
  const rule = proposal?.rule;
  const intake = proposal?.kind === 'intake_exception' ? proposal.intake : null;
  const count = intake?.lines
    .flatMap((line: any) => line.instances)
    .reduce((n: number, i: any) => n + i.count, 0);
  const describe = (line: any, instance: any) => {
    const values = (id: string, attrs: any[] = []) =>
      attrs.find((a) => a.template_id === id)?.values ?? {};
    const defaults = intake.defaults ?? {};
    const location = instance.parent_id === undefined ? defaults.parent_id : instance.parent_id;
    const place = location
      ? ancestors(location, data.items)
          .map((a) => itemName(a, data))
          .join(' / ') || '位置待核对'
      : '未指定位置';
    const fact = (type: string, key: string) =>
      values(type, instance.initial_attributes)[key] ??
      values(type, defaults.initial_attributes)[key];
    const amount = fact('contents', 'remaining');
    const expiry = {
      ...values('lifecycle', defaults.initial_attributes).expiry,
      ...values('lifecycle', instance.initial_attributes).expiry,
    };
    const kinds: Record<string, string> = {
      USE_BY: '保质期',
      BEST_BEFORE: '最佳食用期',
      ESTIMATED: '计划吃完',
    };
    const opening = fact('lifecycle', 'opening')?.state;
    const sku = data.catalog.find((n) => n.id === line.product.catalog_node_id);
    const product = sku ? attr(sku, 'product') : values('product', line.product.initial_attributes);
    return [
      instance.display_name,
      product?.brand,
      product?.specification,
      instance.count + ' 件',
      place,
      amount && '每件 ' + amount.value + ' ' + amount.unit,
      expiry.date && (kinds[expiry.date_kind] ?? '日期') + ' ' + expiry.date,
      opening === 'SEALED' ? '未开封' : opening === 'OPENED' ? '已开封' : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const previous = review?.policy?.rules?.find((r: any) => r.branch_id === rule?.branch_id);
  const approve = async () => {
    setBusy(true);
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
    }
  };
  return (
    <Card
      title={intake ? '本次入库 · ' + count + ' 件' : rule ? '长期分类规则' : '分类变更确认'}
      size="small"
      style={{ margin: '12px 0' }}
    >
      {error && (
        <Alert
          type="error"
          title={error}
          action={<Button onClick={() => void load()}>重新核对</Button>}
        />
      )}
      {proposal && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <p>{proposal.reason}</p>
          <strong>
            {intake
              ? review.status === 'APPROVED'
                ? '已批准，按原请求核对或继续入库。'
                : '只适用于这批实物，不改变长期规则。'
              : review.effect}
          </strong>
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
          ) : proposal.kind === 'intake_exception' ? (
            <ul>
              {proposal.intake.lines.map((line: any, i: number) => (
                <li key={i}>
                  {line.product.name ?? title(line.product.catalog_node_id)} ·{' '}
                  {line.instances.reduce((n: number, instance: any) => n + instance.count, 0)} 件 ·{' '}
                  {line.product.parent_id ? title(line.product.parent_id) : '沿用已有归类'}
                  {line.instances.map((instance: any, index: number) => (
                    <p key={index}>{describe(line, instance)}</p>
                  ))}
                  {line.product.new_groups?.length
                    ? ` / ${line.product.new_groups.join(' / ')}`
                    : ''}
                </li>
              ))}
            </ul>
          ) : (
            <Descriptions
              column={1}
              size="small"
              items={[
                {
                  key: 'operation',
                  label: '操作',
                  children: (
                    {
                      create_catalog_node: '独立创建目录',
                      update_catalog_node: '修改目录名称',
                      move_catalog_node: '移动目录',
                      bind_attributes: '绑定商品资料',
                      update_attributes: '修改商品资料',
                      remove_attributes: '移除商品资料',
                      correct_item: '纠正实物所属商品',
                    } as Record<string, string>
                  )[proposal.operation],
                },
                {
                  key: 'target',
                  label: '对象',
                  children:
                    proposal.input.name ??
                    title(
                      proposal.input.catalog_node_id ??
                        proposal.input.target?.id ??
                        proposal.input.item_id ??
                        '',
                    ),
                },
                {
                  key: 'parent',
                  label: '目标分类',
                  children: proposal.input.parent_id
                    ? title(proposal.input.parent_id)
                    : '未指定或根目录',
                },
              ]}
            />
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
            <summary>查看原始请求与版本</summary>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(proposal, null, 2)}
            </pre>
          </details>
          <p>
            {rule
              ? '规则只约束今后的操作，不移动或修正旧记录。'
              : intake
                ? '确认后将按上述明细整批入库。遇到中断可用同一笔请求恢复。'
                : '授权只适用于上述内容。确认后仍需提交原操作。'}
          </p>
          <Button
            type="primary"
            loading={busy}
            disabled={session.can_write === false}
            onClick={() => void approve()}
          >
            {rule
              ? '保存为长期规则'
              : intake
                ? review.status === 'APPROVED'
                  ? '继续入库 ' + count + ' 件'
                  : '仅本次批准并入库 ' + count + ' 件'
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
  return (
    <>
      {message && <Alert type="success" closable onClose={() => notify('')} title={message} />}
      {pending.map((p) => (
        <CatalogReview
          key={p.id}
          proposalId={p.id}
          onApproved={(_, saved) => {
            setPending((rows) => rows.filter((r) => r.id !== p.id));
            if (saved) {
              const total = saved.affected_objects.filter(
                (o) => o.kind === 'ITEM' && o.before_revision === 0,
              ).length;
              notify('已入库 ' + total + ' 件，手机可按本次入库打印。');
              void refresh().catch(() => notify('已入库 ' + total + ' 件，请刷新库存。'));
            } else notify(p.kind === 'policy' ? '长期规则已保存。' : '已批准本次变更，尚未执行。');
          }}
        />
      ))}
    </>
  );
}
