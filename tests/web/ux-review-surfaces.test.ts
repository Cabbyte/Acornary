import { describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, defaultStringifySearch } from '@tanstack/react-router';
import { labelIdentityLines } from '../../apps/web/src/lib/label-renderer.js';
import { endLabelReview, labelReviewFor } from '../../apps/web/src/lib/label-review.js';
import { itemLabelContent, printLabelBatch } from '../../apps/web/src/lib/labels.js';
import {
  activityGroups,
  changeSummary,
  intakeLabelIds,
} from '../../apps/web/src/next/screens/activity-groups.js';
import { detailLink, returnRoute } from '../../apps/web/src/next/screens/return-route.js';
import type { HistoryEventV2 } from '../../packages/contracts/src/read-v2.js';
import type { ItemRecord } from '../../packages/contracts/src/web.js';

describe('sheet review across printer settings', () => {
  it('retains the exact selection and quarantines the uncertain sheet until a manual decision', async () => {
    const owner = {};
    const ids = ['a', 'b', 'c', 'd'];
    const review = labelReviewFor(owner, 'home', ids);
    review.choose('d', false);
    const print = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('disconnect'));
    const pages = () =>
      ids.filter((id) => review.snapshot().chosen.includes(id)).map((id) => ({ id, image: id }));
    await expect(
      printLabelBatch(pages(), { print }, new AbortController().signal, (id, status) =>
        review.record(id, status),
      ),
    ).rejects.toThrow('disconnect');
    const back = labelReviewFor(owner, 'home', [...ids]);
    expect(back).toBe(review);
    back.choose('b', true);
    expect(back.snapshot()).toEqual({ chosen: ['c'], byId: { a: 'done', b: 'uncertain' } });
    endLabelReview(owner);
    expect(labelReviewFor(owner, 'home', ids)).toBe(review);
    back.confirm('b', false);
    back.confirm('b', false);
    expect(pages().map((p) => p.id)).toEqual(['b', 'c']);
    expect(print.mock.calls).toEqual([['a'], ['b']]);
    expect(back.snapshot().byId.b).toBe('reprint');
    endLabelReview(owner);
    expect(labelReviewFor(owner, 'home', ids).snapshot()).toEqual({ chosen: ids, byId: {} });
  });
  it('never auto-selects confirmed paper or crosses household and login boundaries', () => {
    const owner = {};
    const ids = ['a', 'b'];
    const review = labelReviewFor(owner, 'home', ids);
    review.record('a', 'uncertain');
    review.confirm('a', true);
    expect(review.snapshot()).toEqual({ chosen: ['b'], byId: { a: 'checked' } });
    expect(labelReviewFor({}, 'home', ids).snapshot().chosen).toEqual(ids);
    expect(labelReviewFor(owner, 'other', ids).snapshot().chosen).toEqual(ids);
    expect(labelReviewFor(owner, 'other', ['b']).snapshot().chosen).toEqual(['b']);
  });
});

describe('label identity', () => {
  it('preserves the distinguishing suffix and whole emoji within the measured width', () => {
    const measure = (s: string) =>
      [...new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(s)].length * 16;
    for (const suffix of ['原味', '椰香', '👨‍👩‍👧‍👦']) {
      const lines = labelIdentityLines(
        '松木牧场有机低温发酵高蛋白希腊式无糖酸奶·' + suffix,
        measure,
        140,
      );
      expect(lines).toHaveLength(2);
      expect(lines[1].endsWith(suffix)).toBe(true);
      expect(lines.every((line) => measure(line) <= 140)).toBe(true);
    }
    expect(labelIdentityLines('短名', measure, 140)).toEqual(['短名']);
  });
  it.each([
    ['BEST_BEFORE', '最佳食用期'],
    ['USE_BY', '使用期限'],
    ['ESTIMATED', '计划吃完'],
    [undefined, '记录日期'],
  ])('keeps %s distinct on paper', (date_kind, title) => {
    const item = {
      id: 'item_11111111-1111-4111-8111-000000a5c92e',
      display_name: '茶',
      attributes: [
        {
          template_id: 'lifecycle',
          template_version: 1,
          values: { expiry: { date: '2026-12-15', date_kind } },
        },
      ],
    } as unknown as ItemRecord;
    expect(itemLabelContent(item, { catalog: [], items: [item] })).toMatchObject({
      title,
      date: '2026-12-15',
      suffix: 'a5c92e',
    });
  });
});

describe('return links', () => {
  const search = (returnTo: string) => '?' + new URLSearchParams({ returnTo });
  it('keeps the original search when repeatedly following product and item links in memory history', () => {
    const filters = { q: '奶 + 茶', sort: 'name', location: 'item_shelf' };
    const source = '/search' + defaultStringifySearch(filters);
    const router = createMemoryHistory({ initialEntries: [source] });
    const visit = (to: string) => {
      const link = detailLink(to, router.location.href);
      router.push(link.to + defaultStringifySearch(link.search));
      return router.location.href;
    };
    const item = visit('/items/item_a');
    const product = visit('/catalog/catalog_node_p');
    for (let n = 0; n < 20; n++) {
      expect(visit('/items/item_a')).toBe(item);
      expect(visit('/catalog/catalog_node_p')).toBe(product);
    }
    visit('/items/item_b');
    expect(returnRoute(router.location.search)?.label).toBe('返回商品详情');
    expect(visit('/catalog/catalog_node_p')).toBe(product);
    expect(visit('/items/item_a')).toBe(item);
    expect(returnRoute(router.location.search)).toEqual({
      label: '返回搜索结果',
      to: '/search',
      search: filters,
    });
  });

  it('names the product group and preserves its filters when returning through all instances', () => {
    const product = '/catalog/catalog_node_p' + search('/catalog?q=milk');
    const group =
      '/items/group/catalog_node_p' +
      defaultStringifySearch({
        q: 'milk',
        sort: 'created',
        returnTo: product,
      });
    const item = detailLink('/items/item_a', group);
    const back = returnRoute(defaultStringifySearch(item.search));
    expect(back).toEqual({
      label: '返回同款实物',
      to: '/items/group/catalog_node_p',
      search: { q: 'milk', sort: 'created', returnTo: product },
    });
    expect(
      detailLink('/catalog/catalog_node_p', item.to + defaultStringifySearch(item.search)),
    ).toEqual({ to: '/catalog/catalog_node_p', search: { returnTo: '/catalog?q=milk' } });
    expect(returnRoute(search('/items/group/catalog_node_p'))?.label).toBe('返回同款实物');
  });

  it('never restores a write dialog or a non-inventory parent as an ancestor', () => {
    for (const unsafe of ['/items/item_a?dialog=edit', '//example.org/items/item_a', '/settings']) {
      expect(detailLink('/catalog/catalog_node_p', unsafe).search).toEqual({ ui: 'next' });
      const parent = '/catalog/catalog_node_p' + search(unsafe);
      expect(detailLink('/items/item_a', parent).search).toEqual({ ui: 'next', returnTo: parent });
    }
  });

  it('recovers the source and its filters, reserving printer continuations for settings', () => {
    const url = '/search?q=' + encodeURIComponent('奶 + 茶');
    expect(returnRoute(search(url))).toEqual({
      to: '/search',
      label: '返回搜索结果',
      search: { q: '奶 + 茶' },
    });
    expect(returnRoute(search('/places/item_a?q=milk'))?.label).toBe('返回当前位置');
    const preview = search(url + '&dialog=print&ids=a%2Cb');
    expect(returnRoute(preview)).toBeUndefined();
    expect(returnRoute(preview, true)?.search).toEqual({
      q: '奶 + 茶',
      dialog: 'print',
      ids: 'a,b',
    });
    expect(returnRoute(search('/items?dialog=print&dialog=edit'), true)).toBeUndefined();
  });
  it.each([
    '//elsewhere.example/items',
    '/items/../settings',
    '/items?dialog=move',
    '/settings',
    'https://elsewhere.example',
    '/toString',
  ])('ignores unexpected targets such as %s', (path) => {
    expect(returnRoute(search(path))).toBeUndefined();
  });
});

describe('history operation identity', () => {
  const event = (
    id: string,
    operation_id: string,
    changes: HistoryEventV2['changes'] = [],
  ): HistoryEventV2 => ({
    id,
    operation_id,
    changes,
    event_type: 'CREATE',
    target_kind: 'ITEM',
    target_id: 'item_' + id,
    before_revision: 0,
    after_revision: 1,
    reason: null,
    actor_id: 'actor',
    source: 'web',
    recorded_at: '2026-12-12T12:00:00Z',
    occurred_at: '2026-12-12T12:00:00Z',
  });
  it('groups only shared operations, deduplicates page overlap and preserves order', () => {
    const groups = activityGroups([
      event('a', 'A'),
      event('b', 'B'),
      event('c', 'A'),
      event('c', 'A'),
      event('d', ''),
      event('e', ''),
    ]);
    expect(groups.map((group) => group.events.map((e) => e.id))).toEqual([
      ['a', 'c'],
      ['b'],
      ['d'],
      ['e'],
    ]);
    expect(groups[0].title).toBe('入库');
  });
  it('resolves known places and amounts without exposing missing references or raw payloads', () => {
    const move = event('a', 'A', [
      {
        path: 'parent_id',
        before_present: true,
        after_present: true,
        before: 'item_hidden',
        after: 'item_shelf',
      },
      {
        path: 'attributes.contents.remaining',
        before_present: true,
        after_present: true,
        before: { value: '500', unit: 'mL' },
        after: { value: '350', unit: 'mL' },
      },
      {
        path: 'quantity_input',
        before_present: false,
        after_present: true,
        after: { private: 'hidden' },
      },
    ]);
    expect(changeSummary(move, new Map([['item_shelf', '冷藏室']]))).toBe(
      '位置 冷藏室 · 剩余 500 mL → 350 mL',
    );
  });

  it('resolves all sheets from operation history when the feed includes only the first event', () => {
    const visible = [event('a', 'A')];
    const page = {
      data: [
        ...visible,
        event('b', 'A'),
        { ...event('c', 'A'), target_kind: 'CATALOG_NODE' as const },
      ],
      next_cursor: null,
      stale: false,
    };
    const live = new Set(['item_a', 'item_b']);
    expect(intakeLabelIds(visible, page, live)).toEqual(['item_a', 'item_b']);
    for (const invalid of [
      { ...page, next_cursor: 'incomplete' },
      { ...page, stale: true },
      { ...page, data: [event('b', 'A')] },
      { ...page, data: [...visible, event('b', 'B')] },
      { ...page, data: [...visible, { ...event('b', 'A'), event_type: 'MOVE' }] },
      { ...page, data: [...visible, { ...event('b', 'A'), target_id: 'item_a' }] },
    ])
      expect(intakeLabelIds(visible, invalid, live)).toBeUndefined();
    expect(intakeLabelIds(visible, page, new Set(['item_a']))).toBeUndefined();
  });
  it('does not silently trim larger operations to the label limit', () => {
    const data = Array.from({ length: 101 }, (_, i) => event(String(i), 'A'));
    const live = new Set(data.map((event) => event.target_id));
    const page = { data, next_cursor: null, stale: false };
    expect(intakeLabelIds([data[0]], page, live)).toBeUndefined();
    expect(intakeLabelIds([data[0]], { ...page, data: data.slice(0, 100) }, live)).toHaveLength(
      100,
    );
  });
});

describe('compact display text', () => {
  it('keeps historical names after a rename and keeps estimates in initial amounts', () => {
    const event = {
      target_id: 'milk',
      target_kind: 'ITEM',
      event_type: 'CREATE',
      changes: [
        { path: 'display_name', after: '第一瓶' },
        { path: 'contents.remaining', after: { value: '2', unit: 'count' } },
        { path: 'contents.accuracy', after: 'ESTIMATED' },
        { path: 'lifecycle.opening.state', after: 'OPENED' },
      ].map((change) => ({ ...change, before_present: false, after_present: true })),
    } as HistoryEventV2;
    expect(changeSummary(event, new Map([['milk', '第一瓶']]))).toBe('约 2 份 · 已开封');
    expect(changeSummary(event, new Map([['milk', '早餐牛奶']]))).toBe(
      '名称 第一瓶 · 约 2 份 · 已开封',
    );
  });
});
