import { App } from 'antd';
import { canPrintLabels } from '../../lib/labels';
import { embeddedRuntime } from '../../lib/runtime';
import { hasUnfinishedDrafts } from '../../lib/storage';
import { IntakePreferences } from '../../features/settings/IntakePreferences';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useInventory } from '../../lib/inventory.js';
import { useSession } from '../../lib/session.js';
import { time } from '../../lib/presentation.js';
import { isContainer } from '../../../../../packages/contracts/src/web.js';
import { Icon } from '../../ui/icons/Icon';
import styles from '../../features/settings/Settings.module.css';
import { Button, PageHeader } from '../../ui/primitives/index.js';
import local from './SettingsScreen.module.css';

export function SettingsScreen() {
  const { session, online, logout } = useSession();
  const { data, refresh } = useInventory();
  const embedded = session.host === 'mcp';
  const cloud = !embedded && session.mode === 'cloud';
  const showInstall =
    !embedded &&
    (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
    !window.matchMedia('(display-mode: standalone)').matches;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { modal } = App.useApp();
  const canPrint = canPrintLabels() && !embeddedRuntime();
  const physicalCount = data.items.filter((item) => !isContainer(item)).length;

  async function requestLogout() {
    setBusy(true);
    setError('');
    const exit = async () => {
      try {
        await logout();
      } catch {
        setError('退出失败，请联网后重试。');
        setBusy(false);
      }
    };
    const unfinished = await hasUnfinishedDrafts().catch(() => undefined);
    if (unfinished === false) return exit();
    modal.confirm({
      title: '退出并清除本机草稿？',
      content: unfinished
        ? '还有未完成的操作。退出会清除所有家庭的本机草稿。'
        : '无法核对本机草稿。退出会清除所有家庭的本机草稿。',
      okText: '清除并退出',
      okButtonProps: { danger: true },
      cancelText: '暂不退出',
      onOk: exit,
      onCancel: () => setBusy(false),
    });
  }

  async function updateCache() {
    setBusy(true);
    setError('');
    try {
      await refresh();
    } catch {
      setError('更新失败，请检查连接后重试。');
    } finally {
      setBusy(false);
    }
  }

  const chevron = <Icon name="chevron-right" />;
  const updated = (
    <time className={styles.value} dateTime={data.cached_at}>
      {time(data.cached_at)}
    </time>
  );
  const update = (
    <Button
      variant="secondary"
      disabled={!online}
      onClick={() => void updateCache()}
      loading={busy}
    >
      {embedded ? '刷新库存' : '更新缓存'}
    </Button>
  );
  return (
    <div className={styles.page}>
      <PageHeader title="设置" />
      <div className={styles.panel}>
        {cloud ? (
          <>
            <Link to="/settings/households" search={{ ui: 'next' }} className={styles.row}>
              <strong>家庭与成员</strong>
              <span className={styles.value}>{data.household.name}</span>
              {chevron}
            </Link>
            <Link to="/settings/account" search={{ ui: 'next' }} className={styles.row}>
              <strong>账号与安全</strong>
              <span className={styles.value}>{session.email}</span>
              {chevron}
            </Link>
          </>
        ) : (
          <div className={styles.row}>
            <strong>{data.household.name}</strong>
            {!embedded && <span className={styles.value}>本地所有者</span>}
          </div>
        )}
        {data.household.timezone && (
          <div className={styles.row}>
            <strong>家庭时区</strong>
            <span className={styles.value}>{data.household.timezone}</span>
          </div>
        )}
        <IntakePreferences key={session.cache_key} />
      </div>
      <div className={styles.panel}>
        {embedded ? (
          <div className={styles.row}>
            <strong>上次更新</strong>
            {updated}
            {update}
          </div>
        ) : (
          <>
            {canPrint ? (
              <Link to="/settings/printer" search={{ ui: 'next' }} className={styles.row}>
                <strong>打印机与标签</strong>
                <span className={styles.value}>D101</span>
                {chevron}
              </Link>
            ) : (
              <div className={styles.row}>
                <strong>打印机与标签</strong>
                <span className={styles.value}>需桌面网页蓝牙</span>
              </div>
            )}
            <details>
              <summary className={styles.row}>
                <strong>本机缓存</strong>
                {updated}
                {chevron}
              </summary>
              <div className={local.cache}>
                <span>
                  {data.catalog.length} 条目录 · {physicalCount} 件物品
                </span>
                {update}
              </div>
            </details>
            {showInstall && (
              <details>
                <summary className={styles.row}>
                  <strong>添加到主屏幕</strong>
                  {chevron}
                </summary>
                <ol className={local.instructions}>
                  <li>在 Safari 中打开松仓，轻点“分享”。</li>
                  <li>选择“添加到主屏幕”。</li>
                  <li>打开“作为 Web App 打开”，轻点“添加”。</li>
                </ol>
              </details>
            )}
            <details>
              <summary className={styles.row}>
                <h2>开发者工具</h2>
                {chevron}
              </summary>
              <a className={styles.row} href="/inspect">
                <span>数据库检查器</span>
                <span className={styles.value}>只读</span>
                {chevron}
              </a>
            </details>
          </>
        )}
      </div>
      {cloud && (
        <Button variant="secondary" disabled={!online || busy} onClick={() => void requestLogout()}>
          退出登录
        </Button>
      )}
      {error && (
        <p className={local.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
