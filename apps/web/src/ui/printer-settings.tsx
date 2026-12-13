import { useMemo } from 'react';
import { Button, Card, Select, Space, Tag } from 'antd';
import { Link, useLocation } from '@tanstack/react-router';
import { usePrinter } from '../lib/printer-context';
import { D101Printer } from '../lib/d101-printer';
import { LABEL_PROFILES } from '../lib/label-profiles';
import { renderLabel } from '../lib/label-renderer';
import { canPrintLabels, itemLabelURL } from '../lib/labels';
import { embeddedRuntime } from '../lib/runtime';
import { useSession } from '../lib/session';
import { FormField, Notice } from './components';
import { returnRoute } from '../next/screens/return-route';
import styles from './label-print.module.css';

export default function PrinterSettings() {
  const location = useLocation();
  const origin = returnRoute(location.searchStr, true);
  const { printer, size, density, connected, connecting, busy, name, error } = usePrinter();
  const { expired } = useSession();
  const supported = canPrintLabels() && !embeddedRuntime();
  const profile = LABEL_PROFILES[size];
  const preview = useMemo(() => {
    try {
      const url = itemLabelURL('item_11111111-1111-4111-8111-000000000001', window.location.origin);
      return {
        src: renderLabel(
          {
            name: '冷萃乌龙茶',
            specification: '500 mL · 无糖',
            title: '计划吃完',
            date: '2026-10-15',
            suffix: '000001',
          },
          url,
          profile,
        ).toDataURL(),
      };
    } catch (error) {
      return { error: (error as Error).message };
    }
  }, [profile]);
  return (
    <>
      <header className="page-header">
        {origin ? (
          <Link className={styles.link} to={origin.to} search={origin.search}>
            返回标签预览
          </Link>
        ) : (
          <Link className={styles.link} to="/settings">
            返回设置
          </Link>
        )}
        <h1>打印机与标签</h1>
      </header>
      <div className="content stack">
        <Card className="card">
          <div className="stack">
            <Space wrap>
              <strong>{name || 'NIIMBOT D101'}</strong>
              <Tag color={connected ? 'green' : undefined}>
                {connecting ? '正在连接' : connected ? '已连接' : '未连接'}
              </Tag>
            </Space>
            {!supported && <Notice>当前仅可预览。请用家中终端或 Mac 版 Chrome 打印。</Notice>}
            {supported && (
              <Space wrap>
                {!connected && (
                  <Button
                    type="primary"
                    disabled={!supported || expired || connecting || busy || connected}
                    loading={connecting}
                    onClick={() =>
                      void printer.connect((disconnected) => new D101Printer(disconnected))
                    }
                  >
                    {name ? '重新连接' : '配对并连接 D101'}
                  </Button>
                )}
                {connected && (
                  <Button disabled={busy} onClick={() => void printer.disconnect()}>
                    断开连接
                  </Button>
                )}
                {name && (
                  <Button
                    disabled={!supported || expired || busy || connecting}
                    onClick={() =>
                      void printer.connect((disconnected) => new D101Printer(disconnected), true)
                    }
                  >
                    更换打印机
                  </Button>
                )}
              </Space>
            )}
            {busy && <Notice>打印完成后可更改设置</Notice>}
            {error && <Notice danger>{error}</Notice>}
          </div>
        </Card>
        <Card className="card">
          <div className="stack">
            <FormField label="标签尺寸">
              <Select
                value={size}
                disabled={busy}
                onChange={(size) => printer.configure({ size })}
                options={Object.values(LABEL_PROFILES).map((p) => ({ value: p.id, label: p.name }))}
              />
            </FormField>
            <FormField label="打印浓度">
              <Select
                value={density}
                disabled={busy}
                onChange={(density) => printer.configure({ density })}
                options={[1, 2, 3].map((v) => ({
                  value: v,
                  label: `${v}${v === 2 ? '（默认）' : ''}`,
                }))}
              />
            </FormField>
            {preview.src && (
              <>
                <span className={styles.hint}>样张</span>
                <img
                  className="label-preview"
                  width={profile.width}
                  height={profile.height}
                  src={preview.src}
                  alt={`${profile.name}标签样式示例`}
                />
              </>
            )}
            {preview.error && <Notice danger>{preview.error}</Notice>}
          </div>
        </Card>
        {!origin && <Link to="/items">返回我的物品</Link>}
      </div>
    </>
  );
}
