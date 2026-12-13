import { Decimal } from 'decimal.js';
import type { IntakeBody } from '../../../../../packages/contracts/src/intake.js';

type Values = Record<string, string>;

export function intakeDateLabel(kind?: string) {
  switch (kind) {
    case 'ESTIMATED':
      return '计划吃完日期';
    case 'BEST_BEFORE':
      return '最佳食用期';
    case 'USE_BY':
      return '使用期限';
    default:
      return '日期（类型未记录）';
  }
}

export function intakeProduct(values: Values): IntakeBody['lines'][number]['product'] {
  if (values.newProduct !== 'true') {
    if (!values.sku) throw new Error('请选择已有商品，或点“创建新商品”。');
    return { catalog_node_id: values.sku };
  }
  const name = values.productName?.trim();
  if (!name) throw new Error('请填写新商品名称。');
  const newCategory = values.newCategory === 'true';
  const category = values.categoryName?.trim();
  if (newCategory && !category) throw new Error('请填写新分类名称。');
  if (!newCategory && !values.productParent) throw new Error('请选择商品分类，或新建顶层分类。');
  const classification_reason = values.classificationReason?.trim();
  if (!classification_reason) throw new Error('请说明这款商品为什么属于这个分类。');
  return {
    name,
    parent_id: newCategory ? null : values.productParent,
    new_groups: newCategory ? [category] : [],
    classification_reason,
  };
}

export function reachesZero(remaining: string | undefined, value: string) {
  return (
    !!remaining &&
    /^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(value) &&
    new Decimal(value).gt(0) &&
    new Decimal(value).eq(remaining)
  );
}

export function validIntakeCount(count: string) {
  return /^([1-9][0-9]?|100)$/.test(count);
}

/** Simple restocks have nothing to resolve beyond the selected product, count and location. */
export function needsIntakeReview(values: Values) {
  return (
    values.newProduct === 'true' ||
    !!(values.opening || values.expiry || values.expiry_kind || values.quantity)
  );
}
