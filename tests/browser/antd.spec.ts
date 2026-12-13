import { fixtureCommand } from './governance.js';
import { test, expect, type Page } from './legacy.js';
import { createHash } from 'node:crypto';
import { login } from './login.js';
import { choose } from './controls.js';
const widths = [360, 390, 768, 1024, 1440];
async function fixture(page: Page) {
  const headers = {
    Origin: new URL(page.url()).origin,
    'X-Acornary-Request': 'web',
    'X-Acornary-Household': await page.evaluate(
      () => sessionStorage.getItem('acornary-household') ?? '',
    ),
  };
  const write = async (operation: string, input: object) => {
    return fixtureCommand(page, operation, input);
  };
  const name = '统一界面验收 ' + crypto.randomUUID().slice(0, 6);
  const sku = (await write('create_catalog_node', { kind: 'SKU', name })).affected_objects[0].id;
  const ids = (
    await write('create_items', {
      catalog_node_id: sku,
      count: 60,
      initial_attributes: [
        {
          template_id: 'contents',
          template_version: 1,
          values: { remaining: { value: '1000.25', unit: 'mL' }, accuracy: 'MEASURED' },
        },
      ],
    })
  ).affected_objects.map((i: any) => i.id) as string[];
  return { name, sku, ids };
}
test('Ant Design cross-page UUID selection, responsive draft, date and keyboard focus', async ({
  page,
}) => {
  await page.goto('/items');
  await login(page);
  await expect(page.getByRole('heading', { name: '我的物品' })).toBeVisible();
  const f = await fixture(page);
  await page.reload();
  await page.getByRole('searchbox', { name: '搜索物品', exact: true }).fill(f.name);
  await page.getByRole('button', { name: '选择', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: `选择 ${f.name}`, exact: true })).toHaveCount(50);
  await page.getByRole('checkbox', { name: '选择当前已加载物品', exact: true }).check();
  await expect(page.getByText('已选 50 件', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '加载更多', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: `选择 ${f.name}`, exact: true })).toHaveCount(60);
  await page.getByRole('checkbox', { name: '选择当前已加载物品', exact: true }).check();
  await expect(page.getByText('已选 60 件', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: `选择 ${f.name}`, exact: true })).toHaveCount(60);
  await page
    .getByRole('checkbox', { name: `选择 ${f.name}`, exact: true })
    .last()
    .uncheck();
  await expect(page.getByText('已选 59 件', { exact: true })).toBeVisible();
  await expect(page.locator('main a[href*="/items/item_"]')).toHaveCount(0);
  await page.getByRole('button', { name: '取消选择' }).click();
  await page.locator('main a[href*="/items/item_"]').first().click();
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '编辑物品', exact: true });
  const name = drawer.getByLabel('名称', { exact: true });
  await name.fill('调整窗口后仍保留的草稿');
  let writes = 0;
  page.on('request', (r) => {
    if (r.url().includes('/api/write/')) writes++;
  });
  await drawer.getByLabel('购入日期', { exact: true }).fill('2026-10-07');
  await drawer.getByLabel('购入日期', { exact: true }).press('Enter');
  await expect(drawer.getByLabel('状态', { exact: true })).toHaveCount(0);
  await name.dispatchEvent('keydown', {
    key: 'Enter',
    code: 'Enter',
    isComposing: true,
    keyCode: 229,
  });
  expect(writes).toBe(0);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect(name).toHaveValue('调整窗口后仍保留的草稿');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({
      animations: 'disabled',
      path: `output/playwright/antd-editor-${width}-${test.info().project.name || process.env.ACORNARY_E2E_BROWSER || 'chromium'}.png`,
    });
  }
  await drawer.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '继续编辑', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '编辑', exact: true })).toBeFocused();
  await page.locator('main').getByRole('link', { name: '返回筛选结果', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: '搜索物品', exact: true })).toHaveValue(f.name);
  await expect(page.locator('main a[href*="/items/item_"]')).toHaveCount(60);
  await expect(page.getByRole('region', { name: '批量操作' })).toHaveCount(0);
});
test('Ant Design visual matrix covers lists, details, long forms, account, authorization and inspector', async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  await page.goto('/items');
  await login(page);
  await expect(page.getByRole('heading', { name: '我的物品' })).toBeVisible();
  const f = await fixture(page);
  const routes = [
    ['items', '/items'],
    ['catalog', '/catalog'],
    ['detail', `/items/${f.ids[0]}`],
    ['long-form', `/items/${f.ids[0]}?dialog=edit&target=${f.ids[0]}`],
    ['account', '/settings/account'],
    ['inspector', '/inspect'],
  ];
  const engine = process.env.ACORNARY_E2E_BROWSER ?? 'chromium';
  for (const [name, url] of routes) {
    await page.goto(url);
    await expect(page.getByRole('heading').first()).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${name} at ${width}`,
      ).toBe(true);
      await page.screenshot({
        animations: 'disabled',
        path: `output/playwright/antd-${name}-${width}-${engine}.png`,
        fullPage: name !== 'long-form',
      });
    }
  }
  const params = new URLSearchParams({
    client_id: 'browser-client',
    response_type: 'code',
    redirect_uri: 'http://127.0.0.1:45219/callback',
    scope: 'openid inventory:read',
    resource: 'https://localhost:3210/mcp',
    state: 'visual-' + crypto.randomUUID(),
    prompt: 'consent',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256')
      .update('visual-acceptance-verifier-with-at-least-forty-three-characters')
      .digest('base64url'),
  });
  const cloud = !!process.env.ACORNARY_E2E_CLOUD;
  const authorize = '/api/auth/oauth2/authorize?' + params;
  if (cloud) {
    await page.goto(authorize);
  } else {
    // The local server has a built-in session and does not expose an OAuth provider.
    // Exercise both UI layouts without granting access or submitting credentials.
    expect((await page.request.get(authorize)).status()).toBe(404);
    await page.goto('/consent?' + params);
    await expect(page.getByRole('button', { name: '允许', exact: true })).toBeDisabled();
  }
  await expect(page.getByRole('heading', { name: '授权访问松仓' })).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({
      animations: 'disabled',
      path: `output/playwright/antd-consent-${width}-${engine}.png`,
      fullPage: true,
    });
  }
  const clean = await browser.newContext({ ignoreHTTPSErrors: true });
  const loginPage = await clean.newPage();
  const loginUrl = new URL('/login', page.url());
  if (!cloud) {
    loginUrl.searchParams.set('client_id', 'browser-client');
    loginUrl.searchParams.set('prompt', 'login');
  }
  await loginPage.goto(loginUrl.href);
  await expect(loginPage.getByRole('heading', { name: '欢迎回到松仓' })).toBeVisible();
  for (const width of widths) {
    await loginPage.setViewportSize({ width, height: 900 });
    expect(await loginPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await loginPage.screenshot({
      animations: 'disabled',
      path: `output/playwright/antd-login-${width}-${engine}.png`,
      fullPage: true,
    });
  }
  await clean.close();
});
