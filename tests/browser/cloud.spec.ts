import { login } from './login.js';
import { test, expect } from './legacy.js';
test('cloud login, private records and logout', async ({ page, context }) => {
  test.skip(!process.env.ACORNARY_E2E_CLOUD, 'Cloud-only access boundary');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '欢迎回到松仓' })).toBeVisible();
  expect((await page.request.get('/api/context')).status()).toBe(401);
  await login(page);
  await expect(page.getByRole('heading', { name: '我的物品' })).toBeVisible();
  expect(
    (
      await page.request.get('/api/context', {
        headers: {
          'X-Acornary-Household': await page.evaluate(
            () => sessionStorage.getItem('acornary-household') ?? '',
          ),
        },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.post('/api/read/create_items', {
        data: {},
        headers: {
          'X-Acornary-Household': await page.evaluate(
            () => sessionStorage.getItem('acornary-household') ?? '',
          ),
        },
      })
    ).status(),
  ).toBe(403);
  const inspector = await context.newPage();
  await inspector.goto('/inspect');
  await expect(inspector.getByRole('link', { name: '返回松仓' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: '新增补货习惯' })).toBeEnabled();
  await page.screenshot({
    path: 'output/playwright/type-cloud-pages/settings-390.png',
    animations: 'disabled',
  });
  await page.getByRole('link', { name: /^家庭与成员/ }).click();
  await expect(page.getByRole('button', { name: '创建邀请链接' })).toBeVisible();
  await expect(page.getByText('browser@example.test', { exact: true })).toBeVisible();
  await page.screenshot({
    path: 'output/playwright/type-cloud-pages/family-390.png',
    animations: 'disabled',
  });
  await page.getByRole('main').getByRole('link', { name: '设置', exact: true }).click();
  const update = page.getByRole('button', { name: '更新缓存', exact: true });
  await expect(page.getByText('本机缓存', { exact: true })).toBeVisible();
  await expect(update).toBeHidden();
  await page.getByText('本机缓存', { exact: true }).click();
  await expect(update).toBeVisible();
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await expect(page.getByRole('heading', { name: '欢迎回到松仓' })).toBeVisible();
  expect((await page.request.get('/api/context')).status()).toBe(401);
  await expect(inspector.getByRole('heading', { name: '欢迎回到松仓' })).toBeVisible();
});
