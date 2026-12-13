import { label } from '../../lib/presentation.js';
import type { CatalogProposal, IntakeBody } from '../../../../../packages/contracts/src/intake.js';

type CatalogOperation = Extract<CatalogProposal, { kind: 'catalog_command' }>['operation'];
export const catalogActions: Record<CatalogOperation, string> = {
  create_catalog_node: '新建目录',
  update_catalog_node: '修改目录定义',
  move_catalog_node: '移动目录',
  void_catalog_node: '作废商品',
  bind_attributes: '添加商品资料',
  update_attributes: '修改商品资料',
  remove_attributes: '移除商品资料',
  upgrade_attributes: '升级资料模板',
  correct_item: '纠正实物所属商品',
};

export function categorySummary(
  product: { catalog_node_id?: string; parent_id?: string | null; new_groups?: string[] },
  path: (id: string) => string,
) {
  if (product.catalog_node_id) return '沿用已有归类';
  const added = product.new_groups?.join(' / ');
  if (product.parent_id) {
    return path(product.parent_id) + (added ? ' / 新增 ' + added : '');
  }
  return added ? '新建顶层分类 · ' + added : '分类待核对';
}

export const profileNames: Record<string, string> = {
  CONSUMABLE: '消耗品',
  DURABLE: '耐用品',
  WEARABLE: '衣物与穿戴用品',
  SPACE: '位置与收纳容器',
  MISC: '一般物品',
};

export function describeValue(value: unknown): string {
  if (value == null || value === '') return '未记录';
  if (Array.isArray(value)) return value.map(describeValue).join('、') || '无';
  if (typeof value === 'object') {
    if ('value' in value && 'unit' in value)
      return String(value.value) + ' ' + label(String(value.unit));
    return Object.entries(value)
      .map(([key, child]) => key + ' ' + describeValue(child))
      .join('，');
  }
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

type Instance = IntakeBody['lines'][number]['instances'][number];

/** Collapse identical records, retaining any difference in initial attributes or location. */
export function groupReviewInstances(instances: Instance[]) {
  const groups = new Map<string, Instance>();
  for (const { count, ...details } of instances) {
    const key = JSON.stringify(details);
    const group = groups.get(key);
    if (group) group.count += count;
    else groups.set(key, { ...details, count });
  }
  return [...groups.values()];
}
