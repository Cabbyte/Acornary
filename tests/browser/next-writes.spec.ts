import { expect, test, type Page } from '@playwright/test';
import { fixtureCommand, fixtureRead } from './governance.js';
import { login } from './login.js';
import { choose } from './controls.js';

async function fixture(page: Page) {
  await page.goto('/items?ui=next');
  if (process.env.ACORNARY_E2E_CLOUD) {
    await login(page);
    await page.goto('/items?ui=next');
  }
  await expect(page.getByRole('button', { name: '添加物品', exact: true })).toBeVisible();
  const snapshot = await fixtureRead(page);
  const productName = `写入商品 ${crypto.randomUUID()}`;
  const product = {
    id: (
      await fixtureCommand(page, 'create_catalog_node', {
        kind: 'SKU',
        name: productName,
        profile: 'CONSUMABLE',
      })
    ).affected_objects[0].id,
    name: productName,
  };
  const name = `写入验收 ${crypto.randomUUID().slice(0, 6)}`;
  const receipt = await fixtureCommand(page, 'create_items', {
    catalog_node_id: product.id,
    count: 1,
    display_name: name,
    initial_attributes: [
      {
        template_id: 'contents',
        template_version: 1,
        values: { remaining: { value: '1000.25', unit: 'mL' }, accuracy: 'MEASURED' },
      },
    ],
  });
  const id = receipt.affected_objects[0].id;
  await page.goto(`/items/${id}?ui=next`);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  return { id, name, product, snapshot };
}

test('direct restock, consume, edit, move and notes preserve real command behavior', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const f = await fixture(page);
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  await expect(page.getByLabel('消耗量', { exact: true })).toBeFocused();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByLabel('消耗量', { exact: true })).toHaveAccessibleDescription('mL');
  await expect(drawer.getByText('预计剩余')).toHaveCount(0);
  await expect(drawer.getByRole('alert')).toHaveCount(0);
  await drawer.getByLabel('消耗量', { exact: true }).fill('1000.26');
  await expect(drawer.getByRole('alert')).toHaveText('最多 1000.25 mL');
  await expect(drawer.getByText('预计剩余')).toHaveCount(0);
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }),
  ).toBeDisabled();
  await page.getByLabel('消耗量', { exact: true }).fill('1000.25');
  await expect(page.getByText(/将移出在库清单/)).toBeVisible();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '确认整件用完', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('消耗量', { exact: true }).fill('200.15');
  await expect(page.getByText(/将移出在库清单/)).toHaveCount(0);
  await expect(drawer.getByRole('alert')).toHaveCount(0);
  await expect(drawer.getByText('预计剩余')).toBeVisible();
  await expect(drawer).toContainText('800.1 mL');
  await expect(page.getByRole('dialog')).not.toContainText('精度未记录');
  await choose(page, '数量依据', '估计值');
  await expect(page.getByRole('dialog')).toContainText('约 800.1 mL');
  await choose(page, '数量依据', '实测值');
  await expect(page.getByRole('dialog')).not.toContainText('约 800.1 mL');
  await page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('800.1 mL', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(drawer.getByLabel('名称', { exact: true })).toHaveValue(f.name);
  await expect(drawer.getByText(f.name, { exact: true })).toHaveCount(0);
  await expect(drawer.locator('bdi.item-code')).toContainText(f.id.slice(-6));
  await drawer.getByText('同款资料').click();
  await expect(drawer.getByText(f.product.name, { exact: true })).toBeVisible();
  await page.getByLabel('名称', { exact: true }).fill(f.name + ' 已编辑');
  await expect(page.getByLabel('状态', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: f.name + ' 已编辑', exact: true, level: 1 }),
  ).toBeVisible();

  await page.getByRole('button', { name: '移动', exact: true }).click();
  await expect(drawer.getByText(f.name + ' 已编辑', { exact: true })).toHaveCount(1);
  await expect(drawer).not.toContainText('800.1 mL');
  await page.getByRole('combobox', { name: '移至' }).click();
  const destination = f.snapshot.items.find(
    (i: any) => !i.parent_id && i.attributes.some((a: any) => a.template_id === 'container'),
  );
  await page.getByRole('tree').getByText(destination.display_name, { exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '移动', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: '添加笔记', exact: true }).click();
  await expect(drawer.getByLabel('内容', { exact: true })).toBeFocused();
  await page.getByLabel('标题', { exact: true }).fill('使用记录');
  await page.getByLabel('内容', { exact: true }).fill('先使用这一件。');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText('先使用这一件。', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '编辑笔记', exact: true }).click();
  await expect(page.getByLabel('内容', { exact: true })).toHaveValue('先使用这一件。');
  await page.getByLabel('内容', { exact: true }).fill('更新后的使用记录。');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText('更新后的使用记录。', { exact: true })).toBeVisible();

  await page.goto('/items?ui=next');
  await page.getByRole('button', { name: '添加物品', exact: true }).click();
  const writes: unknown[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/write/restock_items')) writes.push(r.postDataJSON());
  });
  const picker = drawer.getByRole('combobox', { name: '选择商品', exact: true });
  await picker.fill(f.product.name);
  await expect(page.getByRole('option').filter({ hasText: f.product.name })).toBeVisible();
  await picker.press('Enter');
  await expect(drawer.getByLabel('件数', { exact: true })).toBeFocused();
  await drawer.getByRole('button', { name: '更换', exact: true }).click();
  await expect(picker).toHaveAttribute('aria-expanded', 'true');
  await picker.press('Escape');
  await expect(drawer.getByText(f.product.name, { exact: true })).toBeVisible();
  await expect(drawer.getByLabel('件数', { exact: true })).toBeFocused();
  await expect(drawer.getByRole('button', { name: '核对入库信息' })).toHaveCount(0);
  expect(writes).toHaveLength(0);
  await drawer.getByRole('button', { name: '入库 1 件', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/items\/item_/);
  expect(writes).toHaveLength(1);
  const snapshot = await fixtureRead(page);
  const updated = snapshot.items.find((i: any) => i.id === f.id);
  expect(updated.display_name).toBe(f.name + ' 已编辑');
  expect(updated.parent_id).toBe(destination.id);
  expect(
    updated.attributes.find((a: any) => a.template_id === 'contents').values.remaining.value,
  ).toBe('800.1');
  const detail = await fixtureRead(page, 'get_item', { item_id: f.id });
  const note = await fixtureRead(page, 'get_note', { note_id: detail.notes[0].id });
  expect(note.body).toBe('更新后的使用记录。');
  expect(errors).toEqual([]);
});

test('network retry preserves the exact payload, blocks busy close, and restores drafts', async ({
  page,
}) => {
  await fixture(page);
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  await page.getByLabel('消耗量', { exact: true }).fill('100.25');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/草稿已存到此浏览器/)).toBeVisible();
  await page.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(page.getByLabel('消耗量', { exact: true })).toHaveValue('100.25');
  const attempts: unknown[] = [];
  let release: () => void = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/write/consume_item_content', async (route) => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1) {
      await pending;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'NETWORK', request_id: 'retry-test' } }),
      });
    } else await route.continue();
  });
  await page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }).click();
  await expect(page.getByRole('button', { name: '正在保存…', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  release();
  await page.getByRole('button', { name: '核对结果', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
  await expect(page.getByText('900 mL', { exact: true }).first()).toBeVisible();
});

test('revision conflict keeps input and requires reread/review before a new attempt', async ({
  page,
}) => {
  await fixture(page);
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  await page.getByLabel('消耗量', { exact: true }).fill('100');
  const attempts: any[] = [];
  await page.route('**/api/write/consume_item_content', async (route) => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1)
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'REVISION_CONFLICT',
            request_id: 'conflict-test',
            recovery: 'REREAD_AND_REVIEW',
          },
        }),
      });
    else await route.continue();
  });
  await page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }).click();
  await expect(page.getByRole('heading', { name: '核对最新记录', exact: true })).toBeVisible();
  await expect(page.getByLabel('消耗量', { exact: true })).toHaveValue('100');
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: '已核对，保留我的输入', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(attempts[1].idempotency_key).not.toBe(attempts[0].idempotency_key);
  expect(attempts[1].amount).toEqual(attempts[0].amount);
});

test('offline keeps editable drafts and disables submit until inventory is reread', async ({
  page,
  context,
}) => {
  await fixture(page);
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  await page.getByLabel('消耗量', { exact: true }).fill('10');
  await context.setOffline(true);
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel('消耗量', { exact: true })).toHaveValue('10');
  await context.setOffline(false);
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }),
  ).toBeEnabled();
});

test('read-only sessions cannot edit fields or submit a directly linked write sheet', async ({
  page,
}) => {
  const f = await fixture(page);
  await page.route('**/api/session', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), can_write: false } });
  });
  await page.goto(`/items/${f.id}?ui=next&dialog=consume&target=${f.id}`);
  await expect(page.getByLabel('消耗量', { exact: true })).toBeDisabled();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }),
  ).toBeDisabled();
});

test('a new top-level category and product stay in one draft until one-time approval', async ({
  page,
}) => {
  const fixtureData = await fixture(page);
  await page.goto('/items?ui=next');
  await page.getByRole('button', { name: '添加物品', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '入库', exact: true });
  const suffix = crypto.randomUUID().slice(0, 8);
  const name = '酸奶 ' + suffix;
  const category = '验收乳制品 ' + suffix;
  await choose(page, '选择商品', '创建新商品');
  await drawer.getByLabel('商品名称', { exact: true }).fill(name);
  if (fixtureData.snapshot.catalog.some((node: any) => node.kind === 'GROUP'))
    await drawer.getByRole('button', { name: '新建顶层分类', exact: true }).click();
  await drawer.getByLabel('新建顶层分类', { exact: true }).fill(category);
  await drawer.getByLabel('归类理由', { exact: true }).fill('酸奶由牛奶发酵制成');
  await drawer.getByLabel('件数', { exact: true }).fill('2');
  await drawer.getByRole('button', { name: '核对入库信息' }).click();
  const review = drawer.getByRole('region', { name: '核对本次入库' });
  await expect(review).toBeFocused();
  await expect(review).toContainText('新建顶层分类');
  await expect(review).toContainText(category);
  await drawer.getByRole('button', { name: '返回修改' }).click();
  await expect(drawer.getByLabel('新建顶层分类', { exact: true })).toHaveValue(category);
  await expect(drawer.getByLabel('件数', { exact: true })).toHaveValue('2');
  await drawer.getByRole('button', { name: '核对入库信息' }).click();
  await drawer.getByRole('button', { name: '申请批准' }).click();
  await expect(drawer.getByRole('button', { name: '批准并入库' })).toBeEnabled();
  const approval = drawer.getByRole('region', { name: '核对待批准的内容' });
  await expect(approval.getByText('仅本次')).toBeVisible();
  await expect(approval.getByText(/2 件/)).toHaveCount(1);
  await expect(approval.getByText(/酸奶由牛奶发酵制成/).filter({ visible: true })).toHaveCount(1);
  const before = await fixtureRead(page);
  expect(before.catalog.some((node: any) => node.name === category || node.name === name)).toBe(
    false,
  );
  await drawer.getByRole('button', { name: '批准并入库' }).click();
  await expect(drawer).toHaveCount(0);
  const after = await fixtureRead(page);
  const group = after.catalog.find((node: any) => node.name === category);
  expect(group).toMatchObject({ kind: 'GROUP', parent_id: null });
  const product = after.catalog.find((node: any) => node.name === name);
  expect(product).toMatchObject({ kind: 'SKU', parent_id: group.id });
  expect(after.items.filter((item: any) => item.catalog_node_id === product.id)).toHaveLength(2);
});

test('an exact deduction explicitly finishes one item and leaves an accurate history', async ({
  page,
}) => {
  const f = await fixture(page);
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  const field = page.getByLabel('消耗量', { exact: true });
  await field.fill('1000.250');
  await field.press('Enter');
  const confirm = page
    .getByRole('dialog')
    .getByRole('button', { name: '确认整件用完', exact: true });
  await expect(confirm).toBeFocused();
  await expect(page.getByText(/将移出在库清单/)).toBeVisible();
  await confirm.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const item = (await fixtureRead(page)).items.find((i: any) => i.id === f.id);
  expect(item.attributes.find((a: any) => a.template_id === 'lifecycle').values.state).toBe(
    'CONSUMED',
  );
  expect(
    item.attributes.find((a: any) => a.template_id === 'contents').values.remaining.value,
  ).toBe('0');
  await expect(page.getByText('已用完', { exact: true }).first()).toBeVisible();
  await page.goto('/items?q=' + encodeURIComponent(f.name));
  await expect(page.getByRole('heading', { name: '没有匹配的物品' })).toBeVisible();
});

test('draft recovery keeps the saved request through a failed read, malformed 4xx and key conflict', async ({
  page,
}) => {
  await fixture(page);
  const requests: unknown[] = [];
  await page.route('**/api/write/consume_item_content', async (route) => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) {
      await route.fulfill({ status: 408, contentType: 'text/plain', body: 'Timeout' });
    } else {
      await route.fulfill({
        status: 409,
        json: {
          error: {
            code: 'IDEMPOTENCY_CONFLICT',
            recovery: 'RECOVER_ORIGINAL_REQUEST',
            request_id: 'conflicting-request',
          },
        },
      });
    }
  });
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  const amount = page.getByLabel('消耗量', { exact: true });
  await amount.fill('130.25');
  await page.getByRole('dialog').getByRole('button', { name: '记录消耗', exact: true }).click();
  const retry = page.getByRole('dialog').getByRole('button', { name: '核对结果', exact: true });
  await expect(retry).toBeEnabled();
  await expect(amount).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Fail one read, while leaving writes usable. An empty fallback would destroy the checkpoint.
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (String(key).includes(':draft:consume:')) {
        IDBObjectStore.prototype.get = get;
        throw new DOMException('Draft temporarily unavailable', 'UnknownError');
      }
      return get.call(this, key);
    };
  });
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  await expect(page.getByText(/暂时无法读取草稿/)).toBeVisible();
  await expect(amount).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  await page.getByRole('button', { name: '重新读取草稿', exact: true }).click();
  await expect(amount).toHaveValue('130.25');
  await expect(amount).toBeDisabled();
  expect(requests).toHaveLength(1);

  await retry.click();
  await expect(page.getByText(/原请求已保留。请在动态核对结果/)).toBeVisible();
  await expect(amount).toBeDisabled();
  await expect(page.getByRole('button', { name: '放弃草稿' })).toHaveCount(0);
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  await page.reload();
  await expect(amount).toHaveValue('130.25');
  await expect(amount).toBeDisabled();
  await expect(retry).toBeEnabled();
  expect(requests).toHaveLength(2);
});

test('failed autosave keeps the form open until storage recovers', async ({ page }) => {
  await fixture(page);
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  const drawer = page.getByRole('dialog');
  const field = drawer.getByLabel('消耗量', { exact: true });
  await expect(field).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (String(key).includes(':draft:consume:') && value?.values.amount) {
        throw new DOMException('Draft temporarily unavailable', 'QuotaExceededError');
      }
      return put.call(this, value, key);
    };
    window.addEventListener(
      'enable-writes',
      () => {
        IDBObjectStore.prototype.put = put;
      },
      { once: true },
    );
  });
  await field.fill('5.25');
  await expect(drawer.getByText(/草稿未保存/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer.getByRole('button', { name: '重试保存' })).toBeEnabled();
  await expect(field).toHaveValue('5.25');
  await page.evaluate(() => window.dispatchEvent(new Event('enable-writes')));
  await drawer.getByRole('button', { name: '重试保存' }).click();
  await expect(drawer.getByText(/草稿未保存/)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await page.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(field).toHaveValue('5.25');
  await drawer.getByRole('button', { name: '更多操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '放弃草稿' }).click();
  await page.getByRole('button', { name: '放弃草稿', exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await page.getByRole('button', { name: '记录消耗', exact: true }).click();
  await expect(field).toHaveValue('');
});

test('narrow restock validates count, keeps the SKU and sends the whole batch once', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const { product } = await fixture(page);
  await page.goto('/items?ui=next&dialog=intake&target=' + product.id);
  const drawer = page.getByRole('dialog', { name: '入库', exact: true });
  const count = drawer.getByLabel('件数', { exact: true });
  await expect(count).toBeFocused();
  await expect(drawer.getByText(product.name, { exact: true })).toHaveCount(1);
  await expect(drawer.getByRole('alert')).toHaveCount(0);
  await count.fill('101');
  await expect(drawer.getByRole('alert')).toHaveText('请输入 1 至 100 的整数');
  await expect(drawer.getByRole('button', { name: '入库', exact: true })).toBeDisabled();
  await count.fill('2');
  await expect(drawer.getByRole('alert')).toHaveCount(0);
  const commit = drawer.getByRole('button', { name: '入库 2 件', exact: true });
  await expect(commit).toBeInViewport();
  expect(await drawer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const writes: unknown[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/write/restock_items')) writes.push(req.postDataJSON());
  });
  await commit.click();
  await expect(drawer).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    lines: [
      { product: { catalog_node_id: product.id }, instances: [{ count: 2, parent_id: null }] },
    ],
  });
  const snapshot = await fixtureRead(page);
  expect(snapshot.items.filter((item: any) => item.catalog_node_id === product.id)).toHaveLength(3);
});

test.describe('local session simulation', () => {
  test.use({ serviceWorkers: 'block' });
  for (const dirty of [true, false]) {
    test(`sign out ${dirty ? 'checks for' : 'skips confirmation without'} unfinished drafts`, async ({
      page,
    }) => {
      const { snapshot } = await fixture(page);
      let exits = 0;
      await page.route('**/api/auth/sign-out', async (route) => {
        exits++;
        await route.fulfill({ json: { ok: true } });
      });
      await page.route('**/login', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<p>Signed out</p>' }),
      );
      await page.route('**/api/session', async (route) => {
        const response = await route.fetch();
        const session = await response.json();
        await route.fulfill({
          response,
          json: {
            ...session,
            mode: 'cloud',
            household_id: session.household_id ?? snapshot.household.id,
          },
        });
      });
      await page.getByRole('button', { name: '记录消耗', exact: true }).click();
      const amount = page.getByLabel('消耗量', { exact: true });
      await expect(amount).toBeVisible();
      if (dirty) await amount.fill('12.5');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.goto('/settings?ui=next');
      const exit = page.getByRole('button', { name: '退出登录', exact: true });
      await exit.click();
      if (dirty) {
        await expect(page.getByRole('dialog', { name: '退出并清除本机草稿？' })).toBeVisible();
        await page.getByRole('button', { name: '暂不退出' }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        expect(exits).toBe(0);
        await exit.click();
        await page.getByRole('button', { name: '清除并退出' }).click();
      }
      await expect(page.getByText('Signed out')).toBeVisible();
      expect(exits).toBe(1);
      expect(await page.evaluate(() => localStorage.getItem('acornary-account'))).toBeNull();
      const rows = await page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const open = indexedDB.open('acornary-web-v1');
            open.onsuccess = () => {
              const count = open.result.transaction('records').objectStore('records').count();
              count.onsuccess = () => {
                open.result.close();
                resolve(count.result);
              };
              count.onerror = () => reject(count.error);
            };
            open.onerror = () => reject(open.error);
          }),
      );
      expect(rows).toBe(0);
    });
  }
});
