import { describe, expect, it } from 'vitest';
import { consumptionError, fullPath } from '../apps/web/src/lib/browse.js';
import { schemas } from '../packages/contracts/src/index.js';
import {
  intakeDateLabel,
  intakeProduct,
  reachesZero,
  needsIntakeReview,
  validIntakeCount,
} from '../apps/web/src/features/writes/intake-entry.js';
import {
  catalogActions,
  categorySummary,
  describeValue,
  groupReviewInstances,
} from '../apps/web/src/features/writes/catalog-changes.js';
import { writeCapabilities } from '../apps/web/src/features/writes/selectors.js';

const newProduct = {
  newProduct: 'true',
  productName: ' 鲜奶 ',
  newCategory: 'true',
  categoryName: ' 乳制品 ',
  classificationReason: ' 鲜奶属于乳制品 ',
  productParent: 'catalog_node_11111111-1111-4111-8111-111111111111',
  sku: 'catalog_node_22222222-2222-4222-8222-222222222222',
};

describe('intake review and approval', () => {
  it('creates a first product with a new root only through a valid exception request', () => {
    const product = intakeProduct(newProduct);
    expect(product).toEqual({
      name: '鲜奶',
      parent_id: null,
      new_groups: ['乳制品'],
      classification_reason: '鲜奶属于乳制品',
    });
    const intake = {
      policy_revision: 0,
      expected_revisions: {},
      lines: [{ product, instances: [{ count: 1, parent_id: null, initial_attributes: [] }] }],
    };
    expect(
      schemas.commit_intake.parse({ ...intake, idempotency_key: 'test-intake-first' }),
    ).toMatchObject(intake);
    const proposal = { kind: 'intake_exception', intake, reason: '鲜奶属于乳制品' };
    expect(
      schemas.propose_catalog_change.parse({
        idempotency_key: 'proposal:test-intake-first',
        proposal,
      }),
    ).toMatchObject({ proposal });
  });

  it('keeps unsent branches out of a switched product or classification', () => {
    expect(intakeProduct({ ...newProduct, newProduct: 'false' })).toEqual({
      catalog_node_id: newProduct.sku,
    });
    expect(intakeProduct({ ...newProduct, newCategory: 'false' })).toEqual({
      name: '鲜奶',
      parent_id: newProduct.productParent,
      new_groups: [],
      classification_reason: '鲜奶属于乳制品',
    });
    expect(() => intakeProduct({ ...newProduct, categoryName: ' ' })).toThrow('新分类名称');
    expect(() => intakeProduct({ ...newProduct, newCategory: 'false', productParent: '' })).toThrow(
      '商品分类',
    );
    expect(() => intakeProduct({ ...newProduct, classificationReason: ' ' })).toThrow('为什么');
  });

  it('names new and existing branches explicitly', () => {
    const path = () => '食品 / 冷藏';
    expect(categorySummary({ catalog_node_id: 'sku' }, path)).toBe('沿用已有归类');
    expect(categorySummary({ parent_id: 'group' }, path)).toBe('食品 / 冷藏');
    expect(categorySummary({ parent_id: 'group', new_groups: ['乳制品'] }, path)).toBe(
      '食品 / 冷藏 / 新增 乳制品',
    );
    expect(categorySummary({ parent_id: null, new_groups: ['乳制品'] }, path)).toBe(
      '新建顶层分类 · 乳制品',
    );
    expect(categorySummary({ parent_id: null }, path)).toBe('分类待核对');
  });
  it('distinguishes catalog operations and structured quantities', () => {
    expect(new Set(Object.values(catalogActions)).size).toBe(9);
    expect(catalogActions.move_catalog_node).toBe('移动目录');
    expect(catalogActions.remove_attributes).toBe('移除商品资料');
    expect(describeValue({ value: '0', unit: 'g' })).toBe('0 g');
    expect(describeValue(undefined)).toBe('未记录');
  });
  it.each([
    ['USE_BY', '使用期限'],
    ['ESTIMATED', '计划吃完日期'],
    ['BEST_BEFORE', '最佳食用期'],
    ['', '日期（类型未记录）'],
  ])('preserves date meaning for %s', (kind, label) => expect(intakeDateLabel(kind)).toBe(label));
});
describe('empty contents', () => {
  it('flags the final deduction only at exact decimal equality', () => {
    expect(reachesZero('100.10', '100.1')).toBe(true);
    for (const value of ['0', '100.09', '100.1000000000001', '-1', '1e2', '.', '']) {
      expect(reachesZero('100.10', value)).toBe(false);
    }
    expect(reachesZero(undefined, '100')).toBe(false);
    expect(reachesZero('0', '0')).toBe(false);
  });
  it('prevents another decrement even when a zero-quantity record lacks lifecycle data', () => {
    const record = (value: string) => ({
      id: 'item_11111111-1111-4111-8111-111111111111',
      catalog_node_id: newProduct.sku,
      display_name: null,
      parent_id: null,
      revision: 1,
      created_at: '2026-12-12T00:00:00Z',
      attributes: [
        {
          template_id: 'contents',
          template_version: 1,
          values: { remaining: { value, unit: 'g' } },
        },
      ],
    });
    expect(writeCapabilities(record('0.000'), false)).toMatchObject({
      active: true,
      consume: false,
    });
    expect(writeCapabilities(record('0.001'), false).consume).toBe(true);
  });
});

describe('compact write summaries', () => {
  it('only skips review when the same product is restocked without extra facts', () => {
    const base = { newProduct: 'false', sku: 'sku', parent: 'fridge', count: '2', unit: 'mL' };
    expect(needsIntakeReview(base)).toBe(false);
    expect(needsIntakeReview({ ...base, newProduct: 'true' })).toBe(true);
    for (const key of ['opening', 'expiry', 'expiry_kind', 'quantity']) {
      expect(needsIntakeReview({ ...base, [key]: '0' })).toBe(true);
    }
    for (const count of ['0', '', '-2', '100.1', '01', '101'])
      expect(validIntakeCount(count)).toBe(false);
    for (const count of ['1', '99', '100']) expect(validIntakeCount(count)).toBe(true);
  });

  it('groups identical instances without mutating the approved request', () => {
    const first = { count: 1, parent_id: 'place', initial_attributes: [] };
    const original = [
      first,
      { ...first, count: 2 },
      { ...first, parent_id: null },
      { ...first, display_name: 'A' },
    ];
    expect(groupReviewInstances(original)).toEqual([
      { ...first, count: 3 },
      original[2],
      original[3],
    ]);
    expect(first.count).toBe(1);
  });

  it('keeps original units and gives the actionable upper bound', () => {
    for (const [unit, display] of [
      ['mL', 'mL'],
      ['count', '份'],
      ['percent', '%'],
      ['g', 'g'],
    ]) {
      const remaining = { value: '1000.25', unit };
      expect(consumptionError('1000.26', remaining)).toBe('最多 1000.25 ' + display);
      expect(consumptionError('1000.25', remaining)).toBe('');
      expect(consumptionError('0', remaining)).toBe('请输入大于 0 的数');
      expect(consumptionError('-1', remaining)).toBe('请输入大于 0 的数');
    }
    expect(consumptionError('10')).toContain('补充余量和单位');
  });

  it('distinguishes absent and unresolved locations', () => {
    const data = { items: [], catalog: [] };
    expect(fullPath(null, data)).toBe('未指定位置');
    expect(fullPath('unresolved', data)).toBe('位置待核对');
  });
});
