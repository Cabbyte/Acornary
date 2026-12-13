import { Link, useLocation } from '@tanstack/react-router';
import { returnRoute } from './return-route';
import { Icon } from '../../ui/icons/Icon';
import styles from './ScreenBack.module.css';
import type { ReactNode } from 'react';

export function ScreenBack({ catalog, children }: { catalog?: boolean; children?: ReactNode }) {
  const location = useLocation();
  const target = returnRoute(location.searchStr) ?? {
    to: catalog ? '/catalog' : '/items',
    search: { ui: 'next' },
    label: catalog ? '返回商品目录' : '我的物品',
  };
  return (
    <div className={styles.nav}>
      <Link to={target.to} search={target.search}>
        <Icon name="chevron-right" size={17} />
        {target.label}
      </Link>
      {children}
    </div>
  );
}
