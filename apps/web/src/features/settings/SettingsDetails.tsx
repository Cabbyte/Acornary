import { lazy, Suspense } from 'react';
import { Navigate } from '@tanstack/react-router';
import { AccountSettings, HouseholdSettings } from '../../accounts';
import { useSession } from '../../lib/session';
import { PageHeader } from '../../ui/primitives';
import styles from './Settings.module.css';

const PrinterSettings = lazy(() => import('../../ui/printer-settings'));

export function SettingsDetails({ section }: { section?: string }) {
  const { session } = useSession();
  if (session.host !== 'mcp') {
    if (section === 'printer')
      return (
        <Suspense fallback={<p role="status">正在打开打印设置…</p>}>
          <PrinterSettings />
        </Suspense>
      );
    if (session.mode === 'cloud' && (section === 'account' || section === 'households'))
      return (
        <div className={styles.page}>
          <PageHeader
            back={{ label: '设置', href: '/settings' }}
            title={section === 'account' ? '账号与安全' : '家庭与成员'}
          />
          {section === 'account' ? <AccountSettings /> : <HouseholdSettings />}
        </div>
      );
  }
  return <Navigate to="/settings" replace />;
}
