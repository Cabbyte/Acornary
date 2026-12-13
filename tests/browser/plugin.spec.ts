import { choose } from './controls.js';
import { catalogFixture, checkCatalog } from './catalog-checks.js';
import { test, expect, type Page } from '@playwright/test';
const origin = 'http://127.0.0.1:3212';
const view = (page: Page) => page.frameLocator('#inventory');
test('Ant Design catalog tree preserves browse state in the MCP sandbox', async ({ page }) => {
  await page.goto(origin);
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  const data = await catalogFixture((name, input) =>
    page.evaluate(
      async ({ name, input }) => {
        const host = (window as any).host;
        const args = { idempotency_key: crypto.randomUUID(), ...input };
        const result =
          name === 'create_catalog_node'
            ? await host.fixtureCatalog(args)
            : await host.call(name, args);
        if (result.isError) throw new Error(JSON.stringify(result.structuredContent));
        return result.structuredContent;
      },
      { name, input },
    ),
  );
  await restoreRoute(page, '/catalog');
  await checkCatalog(page, view(page), data, 'plugin');
});
test('v2 catalog navigation and household changes isolate the selected item', async ({ page }) => {
  const f = await fixture(page);
  await restoreRoute(page, `/catalog/${f.sku}`);
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection?.id))
    .toBe(f.sku);
  await page.evaluate(() => {
    const h = (window as any).host;
    h.family = 1;
    h.notify({ content: [] });
  });
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible({
    timeout: 10000,
  });
  await expect.poll(() => page.evaluate(() => (window as any).host.context?.selection)).toBeNull();
  await expect(view(page).getByText(f.name, { exact: true })).toHaveCount(0);
});
async function fixture(page: Page, dialog = '') {
  await page.goto(origin);
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  const f = await page.evaluate(async () => {
    const h = (window as any).host;
    const call = (name: string, args: any) =>
      name === 'create_catalog_node'
        ? h.fixtureCatalog({ idempotency_key: crypto.randomUUID(), ...args })
        : h.call(name, { idempotency_key: crypto.randomUUID(), ...args });
    const name = '插件验收 ' + crypto.randomUUID().slice(0, 6);
    const sku = (await call('create_catalog_node', { kind: 'SKU', name, profile: 'CONSUMABLE' }))
      .structuredContent.affected_objects[0].id;
    const container = h.initial._meta['acornary/view'].snapshot.container_catalog_id;
    const place = (
      await call('create_items', {
        catalog_node_id: container,
        count: 1,
        display_name: name + '书房',
        initial_attributes: [
          { template_id: 'container', template_version: 1, values: { can_contain: true } },
        ],
      })
    ).structuredContent.affected_objects[0].id;
    const id = (
      await call('create_items', {
        catalog_node_id: sku,
        count: 1,
        display_name: name,
        initial_attributes: [
          {
            template_id: 'contents',
            template_version: 1,
            values: { remaining: { value: '1000', unit: 'mL' }, accuracy: 'MEASURED' },
          },
        ],
      })
    ).structuredContent.affected_objects[0].id;
    return { id, sku, place, name };
  });
  await page.evaluate(
    async ({ f, dialog }) => {
      const h = (window as any).host;
      h.saved = {
        privateContent: {
          acornary: {
            version: 2,
            scope: h.initial._meta['acornary/view'].session.cache_key,
            records: {},
            route: `/items/${f.id}${dialog ? '?dialog=' + dialog + '&target=' + f.id : ''}`,
          },
        },
      };
      await h.mount();
    },
    { f, dialog },
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection?.id))
    .toBe(f.id);
  return f;
}
const writes = (page: Page) =>
  page.evaluate(() =>
    (window as any).host.calls
      .filter((c: any) => c.name === 'apply_inventory_command')
      .map((c: any) => ({ name: c.name, arguments: c.arguments })),
  );

async function restoreRoute(page: Page, route: string) {
  await page.evaluate(async (route) => {
    const h = (window as any).host;
    h.saved = {
      privateContent: {
        acornary: {
          version: 2,
          scope: h.initial._meta['acornary/view'].session.cache_key,
          records: {},
          route,
        },
      },
    };
    await h.mount();
  }, route);
}

async function showProposal(page: Page, id: string) {
  const ui = view(page);
  const toggle = ui.getByRole('button', { name: /^(查看|收起)待核对事项/ });
  await expect(toggle).toBeVisible();
  // A single proposal opens automatically. Other pending reviews may coexist in this household.
  if ((await toggle.getAttribute('aria-expanded')) === 'false') {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }
  if (!(await toggle.innerText()).endsWith('· 1'))
    await ui.getByRole('button', { name: new RegExp(' · ' + id.slice(-6) + '$') }).click();
}

test('v2 navigation works with denied storage in the MCP sandbox', async ({ page }) => {
  await page.goto(origin);
  const embedded = view(page);
  await expect(embedded.getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  expect(
    await embedded.locator('body').evaluate(() => {
      try {
        localStorage.getItem('test');
        return false;
      } catch {
        return true;
      }
    }),
  ).toBe(true);
  for (const name of ['商品目录', '我的物品']) {
    await embedded.getByRole('link', { name, exact: true }).first().click();
    await expect(embedded.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  expect(await writes(page)).toHaveLength(0);
});

test('a late opener notification cannot invalidate the authoritative startup fallback', async ({
  page,
}) => {
  await page.goto(origin);
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const h = (window as any).host;
    const notify = h.notify.bind(h);
    const rpc = h.rpc.bind(h);
    h.notify = (result: any) => {
      h.pendingInitial = result;
    };
    h.calls = [];
    h.rpc = async (method: string, params: any) => {
      const result = await rpc(method, params);
      if (method === 'tools/call' && params.name === 'get_inventory_view') {
        // Deliver the delayed opener while the fallback RPC is outstanding.
        notify(h.pendingInitial);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return result;
    };
    await h.mount();
  });
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  await expect(view(page).getByText(/连接失败/)).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      (window as any).host.calls.filter((c: any) => c.name === 'get_inventory_view'),
    ),
  ).toHaveLength(1);
  await page.screenshot({ path: 'output/playwright/plugin-late-opener-startup.png' });
});

test('sandbox resource, shared UI, selection, actual conversational move and missing/duplicate notifications', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const f = await fixture(page);
  expect(await page.evaluate(() => (window as any).host.mode)).toBe('fullscreen');
  const frame = page.frames().find((f) => f.parentFrame());
  expect(
    await frame!.evaluate(() => {
      try {
        localStorage.getItem('a');
        return false;
      } catch {
        return true;
      }
    }),
  ).toBe(true);
  await page.screenshot({ path: 'output/playwright/plugin-selected-1440.png' });
  await page.evaluate(async (f) => {
    const h = (window as any).host,
      selection = h.context.selection;
    h.moved = await h.call('move_item', {
      item_id: selection.id,
      parent_id: f.place,
      expected_revisions: { [selection.id]: selection.revision },
      idempotency_key: crypto.randomUUID(),
    });
    h.notify(h.moved);
    h.notify(h.initial);
    h.notify(h.moved);
  }, f);
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection?.revision))
    .toBe(2);
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection?.location))
    .toContain('书房');
  // Deliberately drop the next notification: visible polling must still see the committed state.
  await page.evaluate(async (f) => {
    const h = (window as any).host;
    await h.call('update_item', {
      item_id: f.id,
      display_name: '没有通知也会刷新',
      expected_revisions: { [f.id]: 2 },
      idempotency_key: crypto.randomUUID(),
    });
  }, f);
  await expect(
    view(page).getByRole('heading', { name: '没有通知也会刷新', exact: true }),
  ).toBeVisible({ timeout: 12000 });
  await view(page).getByRole('link', { name: '我的物品', exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => (window as any).host.context?.selection)).toBeNull();
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as any).host.sizes.length)).toBeGreaterThan(0);
});

test('v2 search and atomic editing share the sandbox model context', async ({ page }) => {
  const f = await fixture(page);
  await view(page).getByRole('link', { name: '我的物品', exact: true }).first().click();
  const search = view(page).getByRole('searchbox', { name: '搜索物品' });
  await search.fill(f.name);
  await search.press('Enter');
  await view(page)
    .getByRole('main')
    .getByRole('link', { name: new RegExp(f.name) })
    .click();
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection?.id))
    .toBe(f.id);
  await view(page).getByRole('button', { name: '编辑', exact: true }).click();
  await view(page)
    .getByRole('dialog', { name: '编辑物品', exact: true })
    .getByLabel('名称', { exact: true })
    .fill(f.name + '已核对');
  await view(page)
    .getByRole('dialog', { name: '编辑物品', exact: true })
    .getByLabel('备注', { exact: true })
    .fill('工作台原子保存的备注');
  await view(page).getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(view(page).getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  await expect(
    view(page).getByRole('heading', { name: f.name + '已核对', exact: true }),
  ).toBeVisible();
  await expect(view(page).getByText('工作台原子保存的备注', { exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection?.revision))
    .toBe(2);
  const commands = await writes(page);
  expect(commands).toHaveLength(1);
  expect(commands[0].arguments.operation).toBe('edit_item');
  expect(
    await view(page)
      .locator('img')
      .evaluateAll((images) =>
        (images as HTMLImageElement[]).every(
          (image) => image.complete && image.naturalWidth > 0 && image.src.startsWith('data:'),
        ),
      ),
  ).toBe(true);
});

test('lost write response restores the exact request after sandbox remount and commits only once', async ({
  page,
}) => {
  const f = await fixture(page, 'rename');
  await view(page).getByLabel('名称', { exact: true }).fill('恢复同一次请求');
  await page.evaluate(() => {
    (window as any).host.loseWrite = true;
  });
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(view(page).getByRole('button', { name: '核对结果', exact: true })).toBeVisible();
  const first = (await writes(page))[0];
  await page.evaluate(() => (window as any).host.mount());
  await expect(view(page).getByRole('button', { name: '核对结果', exact: true })).toBeVisible();
  await view(page).getByRole('button', { name: '核对结果', exact: true }).click();
  await expect(view(page).getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  expect((await writes(page))[1]).toEqual(first);
  const item: any = await page.evaluate(
    async (id) => (await (window as any).host.call('get_item', { item_id: id })).structuredContent,
    f.id,
  );
  expect(item.revision).toBe(2);
  await page.screenshot({ path: 'output/playwright/plugin-recovered-write.png' });
});

test('committed result survives refresh failure and remount without replaying the write', async ({
  page,
}) => {
  await fixture(page, 'rename');
  await view(page).getByLabel('名称', { exact: true }).fill('已提交结果恢复');
  await page.evaluate(() => {
    (window as any).host.failReadsAfterWrite = 20;
  });
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(view(page).getByRole('button', { name: '刷新查看结果' })).toBeVisible();
  await page.evaluate(async () => {
    const h = (window as any).host;
    h.failReads = 0;
    await h.mount();
  });
  await expect(view(page).getByRole('button', { name: '刷新查看结果' })).toBeVisible();
  await view(page).getByRole('button', { name: '刷新查看结果' }).click();
  await expect(view(page).getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  expect(await writes(page)).toHaveLength(1);
});

test('unconfirmed host persistence blocks dispatch in an opaque sandbox', async ({ page }) => {
  await fixture(page, 'rename');
  await page.evaluate(async () => {
    const h = (window as any).host;
    h.storage = 'drop';
    await h.mount();
  });
  await view(page).getByLabel('名称', { exact: true }).fill('这笔不能发送');
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(view(page).getByText('宿主尚未确认草稿保存，本次修改尚未发送。')).toBeVisible();
  expect(await writes(page)).toHaveLength(0);
  await page.screenshot({ path: 'output/playwright/plugin-storage-unavailable.png' });
});

test('authoritative refresh preserves an open draft and detects a real revision conflict', async ({
  page,
}) => {
  const f = await fixture(page, 'rename');
  await view(page).getByLabel('名称', { exact: true }).fill('保留我的草稿');
  await page.evaluate(async (f) => {
    const h = (window as any).host;
    h.notify(
      await h.call('update_item', {
        item_id: f.id,
        display_name: '外部新名称',
        expected_revisions: { [f.id]: 1 },
        idempotency_key: crypto.randomUUID(),
      }),
    );
  }, f);
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection?.revision))
    .toBe(2);
  await expect(view(page).getByLabel('名称', { exact: true })).toHaveValue('保留我的草稿');
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(view(page).getByText('记录已发生变化。请核对最新内容后重新提交。')).toBeVisible();
  await expect(view(page).getByRole('button', { name: '已核对，保留我的输入' })).toBeVisible();
  expect(await writes(page)).toHaveLength(1);
  await page.screenshot({ path: 'output/playwright/plugin-revision-conflict.png' });
});

test('read-only UI and revoked authorization do not dispatch changes and clear selection', async ({
  page,
}) => {
  await fixture(page, 'rename');
  await page.evaluate(async () => {
    const h = (window as any).host;
    h.readonly = true;
    await h.mount();
  });
  await expect(view(page).getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  expect(await writes(page)).toHaveLength(0);
  await page.evaluate(() => {
    const h = (window as any).host;
    h.expired = true;
    h.notify({ content: [] });
  });
  // An invalidation during a read can be coalesced into the 5 s poll plus 150 ms debounce.
  await expect(view(page).getByText(/连接授权已失效/)).toBeVisible({ timeout: 10000 });
  await expect.poll(() => page.evaluate(() => (window as any).host.context?.selection)).toBeNull();
});

test('switching the backend household clears old inventory, selection and private draft scope', async ({
  page,
}) => {
  const f = await fixture(page, 'rename');
  await view(page).getByLabel('名称', { exact: true }).fill('第一家庭的私有草稿');
  await page.evaluate(() => {
    const h = (window as any).host;
    h.family = 1;
    h.notify({ content: [] });
  });
  // A household invalidation that overlaps a read is handled by the next 5 s poll.
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible({
    timeout: 10000,
  });
  await expect(view(page).getByText(f.name, { exact: true })).toHaveCount(0);
  await expect(view(page).getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).host.context?.selection)).toBeNull();
  expect(await writes(page)).toHaveLength(0);
});

test('v1 widget drafts are cleared instead of sending legacy note payloads', async ({ page }) => {
  const f = await fixture(page);
  await page.evaluate(async (id) => {
    const h = (window as any).host;
    const scope = h.initial._meta['acornary/view'].session.cache_key;
    h.saved = {
      privateContent: {
        acornary: {
          version: 1,
          scope,
          route: `/items/${id}?dialog=note&target=${id}`,
          records: {
            [`${scope}:draft:note:${id}::::`]: {
              attempt: { operation: 'add_note', payload: { item_id: id, body: 'old payload' } },
            },
          },
        },
      },
    };
    await h.mount();
  }, f.id);
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  await expect(view(page).getByRole('dialog')).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as any).host.saved.privateContent.acornary.version))
    .toBe(2);
  expect(
    await page.evaluate(() => (window as any).host.saved.privateContent.acornary.records),
  ).toEqual({});
  expect(await writes(page)).toHaveLength(0);
});

test('narrow shared UI has no overflow and untrusted sibling messages cannot replace host data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const f = await fixture(page);
  await page.evaluate(() => {
    const h = (window as any).host;
    const sibling = document.createElement('iframe');
    document.body.append(sibling);
    (sibling.contentWindow as any).eval(
      `parent.host.frame.contentWindow.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{_meta:{'acornary/view':{version:1}}}},'*')`,
    );
  });
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection?.id))
    .toBe(f.id);
  expect(
    await view(page)
      .locator('html')
      .evaluate((html) => html.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.screenshot({ path: 'output/playwright/plugin-selected-390.png' });
});

test('failed context clearing retries after authorization loss without further user input', async ({
  page,
}) => {
  await fixture(page);
  await page.evaluate(() => {
    const h = (window as any).host;
    h.failContext = 2;
    h.expired = true;
    h.notify({ content: [] });
  });
  // An invalidation during a read can be coalesced into the 5 s poll plus 150 ms debounce.
  await expect(view(page).getByText(/连接授权已失效/)).toBeVisible({ timeout: 10000 });
  await expect
    .poll(() => page.evaluate(() => (window as any).host.context?.selection), { timeout: 10000 })
    .toBeNull();
  expect(await page.evaluate(() => (window as any).host.failContext)).toBe(0);
});

test('failure to persist a committed result still restores the original idempotent request', async ({
  page,
}) => {
  const f = await fixture(page, 'rename');
  await page.evaluate(async () => {
    const h = (window as any).host;
    h.storage = 'commit-fail';
    await h.mount();
  });
  await view(page).getByLabel('名称', { exact: true }).fill('结果保存失败仍不重复');
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(view(page).getByRole('button', { name: '刷新查看结果' })).toBeVisible();
  const first = (await writes(page))[0];
  await page.evaluate(async () => {
    const h = (window as any).host;
    h.storage = 'ok';
    await h.mount();
  });
  await expect(view(page).getByRole('button', { name: '核对结果', exact: true })).toBeVisible();
  await view(page).getByRole('button', { name: '核对结果', exact: true }).click();
  await expect(view(page).getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  expect((await writes(page))[1]).toEqual(first);
  expect(
    await page.evaluate(
      async (id) =>
        (await (window as any).host.call('get_item', { item_id: id })).structuredContent.revision,
      f.id,
    ),
  ).toBe(2);
});

test('Chinese composition Enter does not submit, while ordinary Enter preserves keyboard saving', async ({
  page,
}) => {
  const f = await fixture(page, 'rename');
  const input = view(page).getByLabel('名称', { exact: true });
  await input.fill('输入法确认后的名称');
  await input.dispatchEvent('keydown', {
    key: 'Enter',
    code: 'Enter',
    isComposing: true,
    keyCode: 13,
  });
  await input.dispatchEvent('keydown', {
    key: 'Enter',
    code: 'Enter',
    isComposing: false,
    keyCode: 229,
  });
  await expect(input).toHaveValue('输入法确认后的名称');
  expect(await writes(page)).toHaveLength(0);
  await input.press('Enter');
  // Wide layouts use an editor page, so no dialog exists even before the write completes.
  await expect(input).toHaveCount(0);
  expect(await writes(page)).toHaveLength(1);
  expect(
    await page.evaluate(
      async (id) =>
        (await (window as any).host.call('get_item', { item_id: id })).structuredContent.revision,
      f.id,
    ),
  ).toBe(2);
});

test('a definite barcode rejection remains editable after remount and a corrected request succeeds', async ({
  page,
}) => {
  const f = await fixture(page);
  const barcode = 'PLUGIN-REJECTION-' + f.sku;
  const owner = await page.evaluate(async (barcode) => {
    const result = await (window as any).host.fixtureCatalog({
      kind: 'SKU',
      name: '条码已有归属',
      initial_attributes: [
        { template_id: 'product', template_version: 1, values: { barcodes: [barcode] } },
      ],
      idempotency_key: crypto.randomUUID(),
    });
    return result.structuredContent.affected_objects[0].id;
  }, barcode);
  await restoreRoute(page, `/catalog/${f.sku}?dialog=attributes&template=product&target=${f.sku}`);
  await view(page).getByLabel('商品条码', { exact: true }).fill(barcode);
  await view(page).getByRole('button', { name: '申请批准', exact: true }).click();
  await view(page).getByRole('button', { name: '仅批准本次', exact: true }).click();
  await expect(view(page).getByText('已批准，尚未执行')).toBeVisible();
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(view(page).getByText('该条码已被其他商品使用。')).toBeVisible();
  await expect(view(page).getByLabel('商品条码', { exact: true })).toBeEnabled();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.values((window as any).host.saved.privateContent.acornary.records).some(
          (d: any) => d.attempt,
        ),
      ),
    )
    .toBe(false);
  const rejected = await page.evaluate(
    async (id) =>
      (await (window as any).host.call('get_catalog_node', { catalog_node_id: id }))
        .structuredContent,
    f.sku,
  );
  expect(rejected.revision).toBe(1);
  expect(rejected.attributes).toEqual([]);
  await page.screenshot({ path: 'output/playwright/plugin-business-rejection-editable.png' });
  await page.evaluate(() => (window as any).host.mount());
  await expect(view(page).getByLabel('商品条码', { exact: true })).toBeEnabled();
  await expect(view(page).getByLabel('商品条码', { exact: true })).toHaveValue(barcode);
  await view(page)
    .getByLabel('商品条码', { exact: true })
    .fill(barcode + '-CORRECTED');
  await view(page).getByRole('button', { name: '申请批准', exact: true }).click();
  await view(page).getByRole('button', { name: '仅批准本次', exact: true }).click();
  await expect(view(page).getByText('已批准，尚未执行')).toBeVisible();
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(view(page).getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  const attempts = (await writes(page)).filter(
    (a: any) => a.arguments.operation !== 'propose_catalog_change',
  );
  expect(attempts).toHaveLength(2);
  expect(attempts[0].arguments.expected_scope).toBe(attempts[1].arguments.expected_scope);
  expect(attempts[0].arguments.input.idempotency_key).not.toBe(
    attempts[1].arguments.input.idempotency_key,
  );
  expect(attempts[1].arguments.input.values.barcodes).toEqual([barcode + '-CORRECTED']);
  const final = await page.evaluate(
    async ({ id, owner }) => {
      const h = (window as any).host;
      return {
        edited: (await h.call('get_catalog_node', { catalog_node_id: id })).structuredContent,
        owner: (await h.call('get_catalog_node', { catalog_node_id: owner })).structuredContent,
        history: (await h.call('get_history', { target: { kind: 'CATALOG_NODE', id } }))
          .structuredContent,
      };
    },
    { id: f.sku, owner },
  );
  expect(final.edited.revision).toBe(2);
  expect(
    final.edited.attributes.find((a: any) => a.template_id === 'product').values.barcodes,
  ).toEqual([barcode + '-CORRECTED']);
  expect(final.owner.revision).toBe(1);
  expect(final.history.data.filter((e: any) => e.event_type === 'ATTRIBUTE_BIND')).toHaveLength(1);
});

test('host credential switching at dispatch rejects the old UI command before any write', async ({
  page,
}) => {
  await page.goto(origin);
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  await view(page).getByRole('link', { name: '商品目录', exact: true }).first().click();
  await view(page).getByRole('button', { name: '新增商品', exact: true }).first().click();
  const name = '禁止跨家庭误写-' + Date.now();
  await view(page).getByLabel('名称', { exact: true }).fill(name);
  await expect(view(page).getByRole('button', { name: '申请批准', exact: true })).toBeEnabled();
  await page.evaluate(() => {
    const h = (window as any).host;
    const rpc = h.rpc.bind(h);
    h.uiWriteResults = [];
    h.rpc = async (method: string, params: any) => {
      if (method === 'tools/call' && params.name === 'apply_inventory_command') h.family = 1;
      const result = await rpc(method, params);
      if (params.name === 'apply_inventory_command') h.uiWriteResults.push(result);
      return result;
    };
  });
  await view(page).getByRole('button', { name: '申请批准', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).host.uiWriteResults.length)).toBe(1);
  expect(await page.evaluate(() => (window as any).host.uiWriteResults[0])).toMatchObject({
    isError: true,
    structuredContent: { error: { code: 'SESSION_CHANGED' } },
  });
  const attempted = await writes(page);
  expect(attempted).toHaveLength(1);
  expect(attempted[0].arguments.expected_scope).toBe(
    await page.evaluate(
      () => (window as any).host.initial._meta['acornary/view'].session.cache_key,
    ),
  );
  const counts = await page.evaluate(async (name) => {
    const h = (window as any).host;
    // Explicit RPC family arguments avoid changing the UI's host connection during verification.
    const catalog = async (family: number) => {
      const response = await fetch('/rpc', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          family,
          method: 'tools/call',
          params: { name: 'get_inventory_view', arguments: {} },
        }),
      });
      return (await response.json())._meta['acornary/view'].snapshot.catalog.filter(
        (c: any) => c.name === name,
      );
    };
    return { a: await catalog(0), b: await catalog(1) };
  }, name);
  expect(counts).toEqual({ a: [], b: [] });
  // An in-flight old-scope read can coalesce invalidation; allow the next 5 s poll and render.
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible({
    timeout: 10000,
  });
  expect(await writes(page)).toHaveLength(1);
  await page.screenshot({ path: 'output/playwright/plugin-cross-family-write-blocked.png' });
});

test('late authorization errors from cancelled history cannot expire the new household', async ({
  page,
}) => {
  const f = await fixture(page);
  await page.evaluate(() => {
    const h = (window as any).host;
    const rpc = h.rpc.bind(h);
    h.rpc = (method: string, params: any) => {
      if (method === 'tools/call' && params.name === 'get_history' && !h.historyBlocked) {
        h.historyBlocked = true;
        return new Promise((resolve) => {
          h.releaseOld = () =>
            resolve({
              isError: true,
              content: [{ type: 'text', text: 'UNAUTHORIZED' }],
              structuredContent: {
                error: { code: 'UNAUTHORIZED', message: 'Old credential expired' },
              },
            });
        });
      }
      return rpc(method, params);
    };
  });
  await restoreRoute(page, `/items/${f.id}`);
  await expect.poll(() => page.evaluate(() => !!(window as any).host.releaseOld)).toBe(true);
  await page.evaluate(() => {
    const h = (window as any).host;
    h.family = 1;
    h.notify({ content: [] });
  });
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  const readsBefore = await page.evaluate(
    () => (window as any).host.calls.filter((c: any) => c.name === 'get_inventory_view').length,
  );
  await page.evaluate(() => {
    const h = (window as any).host;
    h.releaseOld();
    h.notify({ content: [] });
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as any).host.calls.filter((c: any) => c.name === 'get_inventory_view').length,
      ),
    )
    .toBeGreaterThan(readsBefore);
  await expect(view(page).getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  await expect(view(page).getByText(/连接授权已失效/)).toHaveCount(0);
  expect(await writes(page)).toHaveLength(0);
  expect(
    await page.evaluate(
      async () => !(await (window as any).host.call('get_inventory_view')).isError,
    ),
  ).toBe(true);
  await page.screenshot({ path: 'output/playwright/plugin-late-auth-new-session-active.png' });
});

test('Ant Design iframe calendar preserves local dates and explicit submission', async ({
  page,
}) => {
  const f = await fixture(page, 'edit');
  const embedded = view(page);
  const date = embedded.getByLabel('购入日期', { exact: true });
  await date.click();
  await expect(embedded.locator('.ant-picker-dropdown')).toBeVisible();
  await date.fill('2026-10-07');
  await date.press('Enter');
  await expect(embedded.getByRole('combobox', { name: '状态', exact: true })).toHaveCount(0);
  expect(await writes(page)).toHaveLength(0);
  await page.screenshot({
    path: `output/playwright/antd-mcp-${process.env.ACORNARY_E2E_BROWSER ?? 'chromium'}.png`,
    animations: 'disabled',
  });
  await embedded.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(embedded.getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  const commands = await writes(page);
  expect(commands).toHaveLength(1);
  expect(commands[0].arguments.operation).toBe('edit_item');
  expect(commands[0].arguments.input).toMatchObject({
    item_id: f.id,
    acquired_on: '2026-10-07',
  });
});

test('plugin hides unsupported actions and rejects attachment transport tools', async ({
  page,
}) => {
  await fixture(page);
  for (const name of ['上传附件', '下载附件', '拆分', '处置', '作废', '库存阈值', '引用']) {
    await expect(view(page).getByRole('button', { name, exact: true })).toHaveCount(0);
  }
  const result = await page.evaluate(async () => {
    const h = (window as any).host;
    return h.call('apply_inventory_command', {
      expected_scope: h.initial._meta['acornary/view'].session.cache_key,
      operation: 'create_attachment_upload',
      input: {},
    });
  });
  expect(result.isError).toBe(true);
  expect(result.structuredContent.error.code).toBe('ATTACHMENT_TRANSPORT_UNSUPPORTED');
});

test('Ant Design policy card confirms only the rule and intake keeps a new product draft until the atomic commit', async ({
  page,
}) => {
  const f = await fixture(page);
  const branchName = '卡片食品 ' + f.sku.slice(-6);
  const proposal = await page.evaluate(async (branchName) => {
    const h = (window as any).host;
    const created = await h.fixtureCatalog({
      kind: 'GROUP',
      name: branchName,
      idempotency_key: crypto.randomUUID(),
    });
    const branch = created.structuredContent.affected_objects[0].id;
    const context = (await h.call('get_intake_context', { catalog_node_ids: [branch] }))
      .structuredContent;
    const result = await h.call('propose_catalog_change', {
      idempotency_key: crypto.randomUUID(),
      proposal: {
        kind: 'policy',
        policy_revision: context.policy_revision,
        expected_revisions: context.expected_revisions,
        rule: {
          branch_id: branch,
          meaning: '本次验收的食品',
          boundaries: '不含容器和位置',
          subdivision_basis: '食品类型',
          allow_direct_products: true,
          allow_new_groups: true,
          max_new_depth: 1,
          naming_guidance: '使用具体食物名称',
        },
        reason: '确认这个食品分支，保留历史目录',
      },
    });
    return { branch, id: result.structuredContent.proposal_id };
  }, branchName);
  await restoreRoute(page, '/items');
  await showProposal(page, proposal.id);
  await expect(view(page).getByText('长期分类规则', { exact: true })).toBeVisible();
  await expect(view(page).getByText('本次验收的食品', { exact: true })).toBeVisible();
  await view(page).getByRole('button', { name: '保存为长期规则', exact: true }).click();
  await expect(view(page).getByText('长期分类规则', { exact: true })).toHaveCount(0);
  const productName = '原子新商品 ' + f.sku.slice(-6);
  await restoreRoute(page, '/items?dialog=intake');
  await choose(view(page), '选择商品', '创建新商品');
  await view(page).getByLabel('商品名称', { exact: true }).fill(productName);
  await choose(view(page), '商品分类', branchName);
  await view(page).getByLabel('归类理由', { exact: true }).fill('食品分支允许直接挂商品');
  await view(page).getByLabel('件数', { exact: true }).fill('2');
  const count = () =>
    page.evaluate(
      async (name) =>
        (await (window as any).host.call('query_catalog_nodes', { name })).structuredContent
          .matching_count,
      productName,
    );
  expect(await count()).toBe(0);
  await view(page).getByRole('button', { name: '核对入库信息', exact: true }).click();
  expect(await count()).toBe(0);
  await page.screenshot({ path: 'output/playwright/intake-draft-before-commit.png' });
  await view(page).getByRole('button', { name: '确认入库', exact: true }).click();
  await expect.poll(count).toBe(1);
  await expect(view(page).getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  const committed = (await writes(page)).filter(
    (r: any) => r.arguments.operation === 'commit_intake',
  );
  expect(committed).toHaveLength(1);
  const receipt = await page.evaluate(
    async (key) =>
      (await (window as any).host.call('get_intake_receipt', { idempotency_key: key }))
        .structuredContent,
    committed[0].arguments.input.idempotency_key,
  );
  expect(receipt.receipt.item_count).toBe(2);
  expect(receipt.receipt.created_catalog).toHaveLength(1);
  expect(receipt.receipt.items.every((i: any) => i.attributes.length === 0)).toBe(true);
  expect(receipt.receipt.items[0].catalog_node_id).not.toBe(proposal.branch);
  await page.screenshot({ path: 'output/playwright/intake-atomic-result.png' });
});

test('product v2 shelf life remains versioned when edited in the plugin', async ({ page }) => {
  const f = await fixture(page);
  await page.evaluate(async (sku) => {
    await (window as any).host.fixtureGoverned('bind_attributes', {
      target: { kind: 'CATALOG_NODE', id: sku },
      template_id: 'product',
      template_version: 2,
      values: { brand: '盒马', shelf_life_days: 15, storage: { requirement: 'REFRIGERATED' } },
      expected_revisions: { [sku]: 1 },
      idempotency_key: crypto.randomUUID(),
    });
  }, f.sku);
  await restoreRoute(page, `/catalog/${f.sku}?dialog=attributes&template=product&target=${f.sku}`);
  await expect(view(page).getByLabel('未开封保质天数', { exact: true })).toHaveValue('15');
  await view(page).getByLabel('未开封保质天数', { exact: true }).fill('16');
  await view(page).getByRole('button', { name: '申请批准', exact: true }).click();
  await view(page).getByRole('button', { name: '仅批准本次', exact: true }).click();
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect
    .poll(async () =>
      page.evaluate(
        async (sku) =>
          (await (window as any).host.call('get_catalog_node', { catalog_node_id: sku }))
            .structuredContent.attributes[0],
        f.sku,
      ),
    )
    .toMatchObject({
      template_id: 'product',
      template_version: 2,
      values: { brand: '盒马', shelf_life_days: 16, storage: { requirement: 'REFRIGERATED' } },
    });
  const last = (await writes(page)).at(-1)!;
  expect(last.arguments.input.template_version).toBe(2);
  expect(last.arguments.input.expected_revisions).toEqual({ [f.sku]: 2 });
});

test('v2 note editing fetches the full body and writes a target after remount', async ({
  page,
}) => {
  const f = await fixture(page);
  const body = '完整笔记正文'.repeat(50);
  const note = await page.evaluate(
    async ({ id, body }) => {
      const h = (window as any).host;
      const result = await h.call('add_note', {
        target: { kind: 'ITEM', id },
        body,
        expected_revisions: { [id]: 1 },
        idempotency_key: crypto.randomUUID(),
      });
      return result.structuredContent.note;
    },
    { id: f.id, body },
  );
  expect(note).not.toHaveProperty('body');
  await restoreRoute(page, `/items/${f.id}`);
  await view(page).getByRole('button', { name: '编辑笔记', exact: true }).click();
  const input = view(page).getByRole('dialog').getByLabel('内容', { exact: true });
  await expect(input).toHaveValue(body);
  expect(
    await page.evaluate(() => (window as any).host.calls.some((c: any) => c.name === 'get_note')),
  ).toBe(true);
  await input.fill(body + '已修改');
  await view(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(input).toHaveCount(0);
  const command = (await writes(page)).at(-1)!.arguments;
  expect(command.operation).toBe('update_note');
  expect(command.input.target).toEqual({ kind: 'ITEM', id: f.id });
  expect(command.input).not.toHaveProperty('item_id');
  const saved = await page.evaluate(
    async (note_id) => (await (window as any).host.call('get_note', { note_id })).structuredContent,
    note.id,
  );
  expect(saved.body).toBe(body + '已修改');
});

test('personal restock defaults are visible, reversible and scoped to this widget account', async ({
  page,
}) => {
  const f = await fixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await restoreRoute(page, '/settings');
  const ui = view(page);
  await expect(ui.getByRole('button', { name: '新增补货习惯' })).toBeEnabled();
  await expect(ui.getByRole('button', { name: /待核对事项/ })).toHaveCount(0);
  await page.screenshot({
    path: 'output/playwright/type-cloud-pages/plugin-settings-390.png',
    animations: 'disabled',
  });
  await ui.getByRole('button', { name: '新增补货习惯' }).click();
  const alias = '老地方' + f.sku.slice(-6);
  await ui.getByLabel('补货简称').fill(alias);
  await ui.getByRole('combobox', { name: '常用商品', exact: true }).fill(f.name);
  await ui.getByRole('option', { name: f.name, exact: true }).click();
  await ui.getByRole('combobox', { name: '常用位置', exact: true }).fill(f.name);
  await ui.getByRole('option', { name: f.name + '书房', exact: true }).click();
  await expect(ui.getByRole('dialog', { name: '新增补货习惯' })).toBeVisible();
  await page.screenshot({
    path: 'output/playwright/type-cloud-pages/plugin-habit-390.png',
    animations: 'disabled',
  });
  await ui.getByRole('button', { name: '保存', exact: true }).click();
  await expect(ui.getByRole('status').filter({ hasText: '已保存' })).toBeVisible();
  const prefs = () =>
    page.evaluate(
      async (alias) =>
        (await (window as any).host.call('get_intake_context', { names: [alias] }))
          .structuredContent.preferences,
      alias,
    );
  expect(await prefs()).toMatchObject([
    { alias, valid: true, location_id: f.place, catalog_node_id: f.sku },
  ]);
  await page.screenshot({ path: 'output/fix-verification/personal-settings.png' });
  await ui
    .getByRole('listitem')
    .filter({ hasText: alias })
    .getByRole('button', { name: '移除', exact: true })
    .click();
  await expect.poll(prefs).toEqual([]);
  await expect(ui.getByRole('listitem').filter({ hasText: alias })).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).host.readonly = true;
  });
  await restoreRoute(page, '/settings');
  await expect(ui.getByRole('heading', { name: '设置', exact: true })).toBeVisible();
  await expect(ui.getByText('只读', { exact: true })).toBeVisible();
  await expect(ui.getByRole('button', { name: '新增补货习惯' })).toHaveCount(0);
  await expect(ui.getByRole('button', { name: '刷新库存' })).toBeEnabled();
});
test('one-time approval shows individual quantities and submits one exact batch', async ({
  page,
}) => {
  const f = await fixture(page);
  const id = await page.evaluate(async (f) => {
    const h = (window as any).host;
    const c = (
      await h.call('get_intake_context', { catalog_node_ids: [f.sku], location_ids: [f.place] })
    ).structuredContent;
    const proposal = {
      kind: 'intake_exception',
      reason: '本次核对 ' + f.name,
      intake: {
        policy_revision: c.policy_revision,
        expected_revisions: c.expected_revisions,
        defaults: { parent_id: f.place },
        lines: [
          {
            product: { catalog_node_id: f.sku },
            instances: ['200', '300'].map((value, index) => ({
              count: 1,
              initial_attributes: [
                {
                  template_id: 'lifecycle',
                  template_version: 2,
                  values: {
                    expiry: {
                      date: '2026-12-' + (16 + 2 * index),
                      date_kind: index ? 'ESTIMATED' : 'USE_BY',
                    },
                  },
                },
                {
                  template_id: 'contents',
                  template_version: 1,
                  values: { remaining: { value, unit: 'mL' } },
                },
              ],
            })),
          },
        ],
      },
    };
    return (
      await h.call('propose_catalog_change', { idempotency_key: crypto.randomUUID(), proposal })
    ).structuredContent.proposal_id;
  }, f);
  expect(id).toBeTruthy();
  await restoreRoute(page, '/');
  await showProposal(page, id);
  const ui = view(page);
  await expect(ui.getByText('仅本次', { exact: true })).toBeVisible();
  await expect(ui.getByText(/每件剩余 200 mL/).last()).toBeVisible();
  await expect(ui.getByText(/每件剩余 300 mL/).last()).toBeVisible();
  await expect(ui.getByText(/使用期限 2026-12-16/).last()).toBeVisible();
  await expect(ui.getByText(/计划吃完日期 2026-12-18/).last()).toBeVisible();
  await page.screenshot({ path: 'output/fix-verification/approval-card.png' });
  await page.evaluate(() => {
    (window as any).host.loseWrite = true;
  });
  await expect(ui.getByText('× 2 件', { exact: true })).toBeVisible();
  await ui.getByRole('button', { name: '批准并入库', exact: true }).click();
  await expect(ui.getByText('已入库 2 件', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() =>
      (window as any).host.calls.some((c: any) => c.name === 'get_catalog_policy'),
    ),
  ).toBe(false);
  const receipt = await page.evaluate(
    async (id) =>
      (await (window as any).host.call('get_intake_receipt', { idempotency_key: 'intake:' + id }))
        .structuredContent.receipt,
    id,
  );
  expect(receipt.items.map((item: any) => item.parent_id)).toEqual([f.place, f.place]);
  expect(
    (await writes(page)).filter((r: any) => r.arguments.operation === 'commit_intake'),
  ).toHaveLength(1);
});
test('new product with no applicable rule can be approved and stocked directly from the form', async ({
  page,
}) => {
  const f = await fixture(page);
  const branchName = '本次食品 ' + f.sku.slice(-6);
  await page.evaluate(async (name) => {
    await (window as any).host.fixtureCatalog({
      kind: 'GROUP',
      name,
      idempotency_key: crypto.randomUUID(),
    });
  }, branchName);
  await restoreRoute(page, '/items?dialog=intake');
  const ui = view(page);
  await choose(ui, '选择商品', '创建新商品');
  await ui.getByLabel('商品名称', { exact: true }).fill('本次试用酸奶 ' + f.sku.slice(-6));
  await choose(ui, '商品分类', branchName);
  await ui.getByLabel('归类理由', { exact: true }).fill('本次食品下新增酸奶');
  await ui.getByLabel('件数', { exact: true }).fill('2');
  await ui.getByRole('button', { name: '核对入库信息', exact: true }).click();
  await ui.getByRole('button', { name: '申请批准', exact: true }).click();
  const approval = ui.getByRole('region', { name: '核对待批准的内容' });
  await expect(approval.getByText('仅本次', { exact: true })).toBeVisible();
  await expect(approval.getByText('× 2 件', { exact: true })).toBeVisible();
  await approval.getByRole('button', { name: '批准并入库', exact: true }).click();
  await expect(ui.getByRole('dialog', { name: /^(?!物品详情$)/ })).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).host.contextUpdates.some(
          (v: any) => v.structuredContent?.committed_intake?.item_count === 2,
        ),
      ),
    )
    .toBe(true);
  expect(
    (await writes(page)).filter((r: any) => r.arguments.operation === 'commit_intake'),
  ).toHaveLength(1);
});

test('a location and a batch never become the single item quoted to the host', async ({ page }) => {
  const f = await fixture(page);
  await page.evaluate(async ({ id, place }) => {
    const h = (window as any).host;
    const result = await h.call('move_item', {
      item_id: id,
      parent_id: place,
      expected_revisions: { [id]: 1 },
      idempotency_key: crypto.randomUUID(),
    });
    if (result.isError) throw new Error('Unable to move the fixture item');
  }, f);
  await restoreRoute(page, '/places/' + f.place);
  const ui = view(page);
  const selection = () => page.evaluate(() => (window as any).host.context?.selection ?? null);
  await expect(ui.getByRole('heading', { name: f.name + '书房' })).toBeVisible();
  await expect.poll(selection).toBeNull();
  await ui.getByRole('button', { name: '选择', exact: true }).click();
  await ui.getByRole('checkbox', { name: '选择 ' + f.name, exact: true }).check();
  await expect(ui.getByText('已选 1 件', { exact: true })).toBeVisible();
  await expect(ui.getByRole('button', { name: '打印', exact: true })).toHaveCount(0);
  await expect.poll(selection).toBeNull();
  await ui.getByRole('button', { name: '取消选择' }).click();
  await ui
    .getByRole('main')
    .getByRole('link', { name: new RegExp(f.name) })
    .click();
  await expect.poll(selection).toMatchObject({ kind: 'ITEM', id: f.id });
  await ui.getByRole('link', { name: '返回当前位置' }).click();
  await expect(ui.getByRole('heading', { name: f.name + '书房' })).toBeVisible();
  await expect.poll(selection).toBeNull();
});
