import { test, expect } from './legacy.js';
import { login } from './login.js';
import { fixtureCommand, fixtureRead } from './governance.js';

test('UUID selection survives search and operation history preserves each item', async ({
  page,
}) => {
  await page.goto('/items');
  await login(page);
  await expect(page.getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  const name = `分组验收 ${crypto.randomUUID().slice(0, 6)}`;
  const sku = (await fixtureCommand(page, 'create_catalog_node', { kind: 'SKU', name }))
    .affected_objects[0].id;
  const receipt = await fixtureCommand(page, 'create_items', { catalog_node_id: sku, count: 25 });
  await page.reload();
  const search = page.getByRole('searchbox', { name: '搜索物品', exact: true });
  await search.fill(name);
  await page.getByRole('button', { name: '选择', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: `选择 ${name}`, exact: true })).toHaveCount(25);
  await page.getByRole('checkbox', { name: '选择当前已加载物品', exact: true }).check();
  await expect(page.getByText('已选 25 件', { exact: true })).toBeVisible();
  await search.fill('没有这种物品');
  await expect(page.getByRole('heading', { name: '没有匹配的物品', exact: true })).toBeVisible();
  await expect(page.getByText('已选 25 件', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '核对选择', exact: true }).click();
  const review = page.getByRole('dialog', { name: '核对已选的 25 件' });
  await expect(review.getByRole('button', { name: '移除筛选外 25 件' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(review).toBeHidden();
  await search.fill(name);
  await expect(page.locator('main input[type="checkbox"]:checked')).toHaveCount(26);
  const links = page.locator('main a[href*="/items/item_"]');
  await expect(links).toHaveCount(0);
  await page.getByRole('button', { name: '取消选择', exact: true }).click();
  await expect(links).toHaveCount(25);
  await links.first().click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '记录消耗', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '更多', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: '整件用完', exact: true })).toBeEnabled();
  await page.goto('/activity');
  await expect(page.getByRole('heading', { name: '动态', exact: true })).toBeVisible();
  const batch = page
    .locator('main article')
    .filter({ hasText: name })
    .filter({ hasText: '入库 25 件' });
  await expect(batch).toHaveCount(1);
  await expect(batch.locator('details')).not.toHaveAttribute('open');
  await batch.locator('summary').click();
  await expect(batch.getByRole('link', { name: /尾号/ })).toHaveCount(25);
  await expect(page.locator('main li').filter({ hasText: name })).toHaveCount(26);
  await batch.getByRole('link', { name: /尾号/ }).first().click();
  await page.getByRole('link', { name: '返回动态', exact: true }).click();
  await expect(batch).toBeVisible();
  const history = await fixtureRead(page, 'get_history', { limit: 100 });
  expect(
    new Set(
      history.data
        .filter((e: any) => e.operation_id === receipt.operation_id)
        .map((e: any) => e.target_id),
    ),
  ).toEqual(new Set(receipt.affected_objects.map((o: any) => o.id)));
});

test('stash visual inventory, expanded instances and mobile dossier remain usable', async ({
  page,
}) => {
  await page.goto('/items');
  await login(page);
  await expect(page.getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  const household = await page.evaluate(() => sessionStorage.getItem('acornary-household') ?? '');
  const snapshot = await (
    await page.request.get('/api/ui/snapshot', { headers: { 'X-Acornary-Household': household } })
  ).json();
  const write = async (op: string, input: object) =>
    (await fixtureCommand(page, op, input)).affected_objects;
  const root = (
    await write('create_items', {
      catalog_node_id: snapshot.container_catalog_id,
      count: 1,
      display_name: '日常收纳',
      initial_attributes: [
        { template_id: 'container', template_version: 1, values: { can_contain: true } },
      ],
    })
  )[0].id;
  const shelf = (
    await write('create_items', {
      catalog_node_id: snapshot.container_catalog_id,
      count: 1,
      parent_id: root,
      display_name: '厨房 · 冷藏上层',
      initial_attributes: [
        { template_id: 'container', template_version: 1, values: { can_contain: true } },
      ],
    })
  )[0].id;
  const names = [
    '光明全脂牛奶 1L',
    'Makita 充电式电钻 DDF484 · 18V',
    '亚麻衬衫 · 雾蓝色 M',
    '燕麦片 500g',
    '挂耳咖啡 · 哥伦比亚水洗',
    'USB-C 编织线 2m',
  ];
  let milk = '';
  for (const [index, name] of names.entries()) {
    const sku = (await write('create_catalog_node', { kind: 'SKU', name }))[0].id;
    const created = await write('create_items', {
      catalog_node_id: sku,
      count: index === 0 ? 6 : index === 1 ? 1 : 2,
      parent_id: index === 0 ? shelf : root,
    });
    if (index === 0) milk = created[0].id;
  }
  await page.goto(`/places/${root}`);
  const rows = page.locator('main a[href*="/items/item_"]');
  await expect(
    page.getByRole('button', { name: `展开 ${names[0]} · 6 件`, exact: true }),
  ).toBeVisible();
  await expect(rows).toHaveCount(1);
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({
      path: `output/playwright/stash-overview-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  for (const [index, name] of names.entries()) {
    if (index === 1) continue;
    await page
      .getByRole('button', { name: `展开 ${name} · ${index === 0 ? 6 : 2} 件`, exact: true })
      .click();
  }
  await expect(rows).toHaveCount(15);
  const row = page.locator(`main a[href^="/items/${milk}?"]`);
  for (const width of [390, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await row.focus();
    await row.press('Enter');
    await expect(page.getByRole('heading', { name: names[0], exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: `output/playwright/stash-detail-${width}.png` });
    await page.locator('main').getByRole('link', { name: '返回当前位置', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/places/${root}`));
    await expect(rows).toHaveCount(15);
  }
});

test('a partial activity page cannot silently reprint a partial intake and settings keep the selection', async ({
  page,
}) => {
  // Advertise a secure desktop capability while making device access impossible.
  await page.addInitScript(() => Object.defineProperty(navigator, 'bluetooth', { value: {} }));
  await page.goto('/items');
  await login(page);
  await expect(page.getByRole('heading', { name: '我的物品', exact: true })).toBeVisible();
  const name = '补打验收 ' + crypto.randomUUID().slice(0, 6);
  const sku = (await fixtureCommand(page, 'create_catalog_node', { kind: 'SKU', name }))
    .affected_objects[0].id;
  const receipt = await fixtureCommand(page, 'create_items', { catalog_node_id: sku, count: 3 });
  const full = await fixtureRead(page, 'get_history', {
    operation_id: receipt.operation_id,
    limit: 200,
  });
  expect(full.data).toHaveLength(3);
  const partial = { ...full, data: full.data.slice(0, 1), next_cursor: 'more' };
  let complete = false;
  await page.route('**/api/read/get_history', async (route) => {
    const { operation_id } = route.request().postDataJSON();
    if (operation_id) expect(operation_id).toBe(receipt.operation_id);
    await route.fulfill({ json: operation_id && complete ? full : partial });
  });
  await page.goto('/activity');
  const intake = page.locator('main article').filter({ hasText: name });
  const review = intake.getByRole('button', { name: '补打本次入库标签' });
  await review.click();
  await expect(intake.getByRole('alert')).toContainText('无法完整核对');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  complete = true;
  await review.click();
  const dialog = page.getByRole('dialog', { name: '打印标签', exact: true });
  const sheets = dialog.getByRole('checkbox');
  await expect(sheets).toHaveCount(3);
  await sheets.nth(1).uncheck();
  await dialog.getByRole('link', { name: '连接 D101' }).click();
  await page.getByRole('link', { name: '返回标签预览' }).click();
  await expect(sheets).toHaveCount(3);
  await expect(sheets.nth(0)).toBeChecked();
  await expect(sheets.nth(1)).not.toBeChecked();
  await expect(sheets.nth(2)).toBeChecked();
  await expect(dialog.getByRole('status')).toContainText('已选 2 张');
  await expect(dialog.getByRole('link', { name: '连接 D101' })).toBeVisible();
});
