import { adaptItem, nextDateFact } from '../../apps/web/src/features/inventory/adapters/index.js';
import { describe, expect, it } from 'vitest';
import type { CatalogView, ItemView } from '../../apps/web/src/features/inventory/model/types.js';
import {
  attentionFor,
  dueText,
  categoryPath,
  enrichItem,
  groupByCategory,
  groupByProduct,
  itemCodes,
  type EnrichedItem,
  physicalItems,
  sortEnriched,
  todayFor,
} from '../../apps/web/src/features/items/selectors/items.js';
import { categoryIcon } from '../../apps/web/src/ui/icons/category.js';

function item(overrides: Partial<ItemView> = {}): ItemView {
  return {
    id: 'item_1',
    skuId: 'sku_1',
    name: '牛奶 · 第 1 瓶',
    location: { id: 'space_fridge', path: ['厨房', '冰箱冷藏层'], label: '厨房 / 冰箱冷藏层' },
    profile: null,
    status: { label: '在库', tone: 'success' },
    facts: [
      { kind: 'expiry', label: '到期', value: '2026-10-02', priority: 10 },
      { kind: 'remaining', label: '剩余', value: '1000 mL', priority: 20 },
    ],
    attention: [],
    revision: 1,
    updatedAt: '2026-10-31T12:00:00+08:00',
    recordState: 'VALID',
    voidedAt: null,
    redactedPaths: [],
    noteCount: 0,
    attachmentCount: 0,
    ...overrides,
  };
}

const catalog = new Map<string, CatalogView>([
  [
    'group_food',
    {
      id: 'group_food',
      parentId: null,
      kind: 'GROUP',
      name: '食品与饮品',
      revision: 1,
      profile: null,
      capabilities: null,
      effectiveCapabilities: [],
      oneOff: false,
      recordState: 'VALID',
      voidedAt: null,
      redactedPaths: [],
      attributes: [],
    },
  ],
  [
    'sku_1',
    {
      id: 'sku_1',
      parentId: 'group_food',
      kind: 'SKU',
      name: '蒙牛鲜牛奶',
      revision: 1,
      profile: null,
      capabilities: null,
      effectiveCapabilities: [],
      oneOff: false,
      recordState: 'VALID',
      voidedAt: null,
      redactedPaths: [],
      attributes: [],
    },
  ],
]);

describe('item selectors', () => {
  it('uses the household timezone for today', () => {
    expect(todayFor('Asia/Shanghai')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('labels overdue, today and soon dates with days', () => {
    expect(attentionFor(item(), '2026-10-31')).toMatchObject({
      kind: 'expired',
      label: '已过期 29 天',
      tone: 'danger',
      days: -29,
    });
    expect(
      attentionFor(
        item({ facts: [{ kind: 'expiry', label: '到期', value: '2026-10-31', priority: 10 }] }),
        '2026-10-31',
      ),
    ).toMatchObject({ kind: 'today', label: '今天到期', tone: 'warning' });
    expect(
      attentionFor(
        item({ facts: [{ kind: 'expiry', label: '到期', value: '2026-11-03', priority: 10 }] }),
        '2026-10-31',
      ),
    ).toMatchObject({ kind: 'soon', label: '临期 3 天', tone: 'warning' });
  });

  it('keeps void records dangerous and normal records quiet', () => {
    expect(attentionFor(item({ recordState: 'VOID' }), '2026-10-31')).toMatchObject({
      kind: 'void',
      label: '已作废',
      tone: 'danger',
    });
    expect(attentionFor(item({ facts: [] }), '2026-10-31')).toBeNull();
  });

  it('derives the category path from catalog ancestors', () => {
    expect(categoryPath(item(), catalog)).toEqual(['食品与饮品']);
    expect(enrichItem(item(), catalog, '2026-10-31')).toMatchObject({
      category: '食品与饮品',
      product: '蒙牛鲜牛奶',
      tone: 'food',
    });
  });

  it('picks the cleaning icon before the clothing icon', () => {
    expect(categoryIcon('洗衣液', '洗衣液', '日用与清洁')).toBe('spray');
    expect(categoryIcon('棉质短袖 T 恤', '棉质短袖 T 恤', '衣物')).toBe('shirt');
    expect(categoryIcon('牛奶 · 第 1 瓶', '蒙牛鲜牛奶', '食品与饮品')).toBe('milk');
  });

  it('excludes containers and groups/sorts attention first', () => {
    const entries: EnrichedItem[] = [
      enrichItem(item({ id: 'a', name: 'B 物品', facts: [] }), catalog, '2026-10-31'),
      enrichItem(item({ id: 'b', name: 'A 物品' }), catalog, '2026-10-31'),
    ];
    expect(
      physicalItems([item({ id: 'a' }), item({ id: 'container' })], new Set(['container'])),
    ).toHaveLength(1);
    expect(groupByCategory(entries)).toHaveLength(1);
    expect(sortEnriched(entries, 'attention')[0]?.item.id).toBe('b');
    expect(sortEnriched(entries, 'name')[0]?.item.name).toBe('A 物品');
  });
});

describe('stock scope and date meaning', () => {
  const day = '2026-12-12';
  it('does not promote an unknown state or date to an alert', () => {
    expect(todayFor(null)).toBe('');
    expect(todayFor('bad/timezone')).toBe('');
    expect(attentionFor(item(), '')).toBeNull();
    const unknown = item({
      status: { label: '未记录', tone: 'neutral' },
      facts: [
        {
          kind: 'expiry',
          dateKind: 'UNKNOWN',
          label: '记录日期',
          value: '2026-12-01',
          priority: 0,
        },
      ],
    });
    expect(attentionFor(unknown, day)).toBeNull();
    expect(
      attentionFor(
        item({
          facts: [
            {
              kind: 'expiry',
              dateKind: 'USE_BY',
              label: '使用期限',
              value: '2026-02-30',
              priority: 0,
            },
          ],
        }),
        day,
      ),
    ).toBeNull();
  });

  it('distinguishes plans and quality from use-by deadlines, including in the dossier', () => {
    const base = {
      id: 'one',
      parent_id: null,
      catalog_node_id: 'milk',
      display_name: '牛奶',
      revision: 1,
      created_at: '',
    };
    for (const [date_kind, label, tone] of [
      ['USE_BY', '使用期限', 'danger'],
      ['ESTIMATED', '计划吃完', 'neutral'],
      ['BEST_BEFORE', '最佳食用期', 'warning'],
      [undefined, '记录日期', undefined],
    ] as const) {
      const raw = {
        ...base,
        attributes: [
          {
            template_id: 'lifecycle' as const,
            template_version: 2,
            values: {
              state: 'ACTIVE',
              expiry: { date: '2026-12-11', date_kind },
              opening: { state: 'SEALED' },
            },
          },
        ],
      };
      const adapted = adaptItem(raw, []);
      expect(adapted.facts).toContainEqual(
        expect.objectContaining({ kind: 'opening', value: '未开封' }),
      );
      expect(adapted.facts).toContainEqual(expect.objectContaining({ kind: 'expiry', label }));
      const alert = attentionFor(adapted, day);
      expect(alert?.tone).toBe(tone);
      if (date_kind !== 'USE_BY') expect(alert?.label ?? '').not.toContain('过期');
      expect(
        nextDateFact({
          key: 'lifecycle.expiry',
          source: 'LIFECYCLE',
          kind: 'EXPIRY',
          date_kind,
          label: '保质期',
          basis: null,
          completed_on: null,
          due_on: '2026-12-11',
          state: 'OVERDUE',
        })?.label,
      ).toBe(label);
    }
  });

  it('keeps a shorter after-opening window without replacing the recorded date', () => {
    const raw = {
      id: 'one',
      parent_id: null,
      catalog_node_id: 'milk',
      display_name: '牛奶',
      revision: 1,
      created_at: '',
      attributes: [
        {
          template_id: 'lifecycle' as const,
          template_version: 2,
          values: {
            state: 'ACTIVE',
            expiry: { date: '2026-12-22', date_kind: 'USE_BY', after_opening_days: 2 },
            opening: { state: 'OPENED', opened_at: '2026-12-09T16:15:00Z' },
          },
        },
      ],
    };
    const opened = adaptItem(raw, [], { timezone: 'Asia/Shanghai' });
    expect(opened.facts.find((f) => f.kind === 'expiry')?.value).toBe('2026-12-22');
    expect(enrichItem(opened, catalog, day)).toMatchObject({
      expiry: day,
      dateLabel: '开封后期限',
      attention: { kind: 'today' },
    });
    expect(attentionFor(adaptItem(raw, [], { timezone: 'invalid' }), day)).toBeNull();
  });
  it('excludes terminal and voided records even when their former dates have passed', () => {
    const ended = item({ id: 'finished', terminal: true });
    expect(attentionFor(ended, day)).toBeNull();
    const current = physicalItems(
      [ended, item({ id: 'void', recordState: 'VOID' }), item()],
      new Set(),
    );
    expect(current.map((i) => i.id)).toEqual(['item_1']);
  });
  it('groups by SKU rather than display names, and expands conflicting tails only', () => {
    const records = [
      item({ id: 'item_111abcdef' }),
      item({ id: 'item_112abcdef' }),
      item({ id: 'item_123456789', skuId: 'other' }),
    ];
    expect(
      groupByProduct(records.map((i) => enrichItem(i, catalog, day))).map((g) => g.length),
    ).toEqual([2, 1]);
    expect([...itemCodes(records).values()]).toEqual(['1abcdef', '2abcdef', '456789']);
  });
});

it('pairs a single cue with its household-local date and keeps the year across New Year', () => {
  expect(dueText('2026-12-13', '2026-12-12', 1)).toBe('明天 · 12 月 13 日');
  expect(dueText('2027-01-01', '2026-12-31', 1)).toBe('明天 · 2027-01-01');
  expect(dueText('2026-12-11', '2026-12-12', -1)).toBe('12 月 11 日 已过');
  expect(dueText('2026-12-11', '')).toBe('2026-12-11');
  expect(dueText('2026-02-31', '2026-02-27')).toBe('2026-02-31');
});
