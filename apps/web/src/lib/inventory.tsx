import { Button, Skeleton } from 'antd';
import { embeddedRuntime } from './runtime';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SnapshotV2 } from '../../../../packages/contracts/src/read-v2';
import { ApiError, snapshot } from './api';
import { persist, stored } from './storage';
import { useSession } from './session';
import { Notice } from '../ui/components';
const Context = createContext<{
  data: SnapshotV2;
  refresh: () => Promise<void>;
  stale: boolean;
  cacheWarning: string;
}>(null!);
export const useInventory = () => useContext(Context);
export function InventoryProvider({ children }: { children: ReactNode }) {
  const { session, online } = useSession();
  const key = session.cache_key!;
  const [cached, setCached] = useState<{
    key: string;
    data: SnapshotV2;
  }>();
  const [cacheWarning, setCacheWarning] = useState('');
  const q = useQuery({
    queryKey: ['inventory', key],
    queryFn: ({ signal }) => snapshot(session.household_id, signal),
    enabled: online,
    retry: false,
    staleTime: 30000,
  });
  useEffect(() => {
    let cancelled = false;
    void stored<SnapshotV2>(`${key}:snapshot`)
      .then((data) => {
        if (!cancelled) setCached(data?.protocol === 2 ? { key, data } : undefined);
      })
      .catch(() => setCacheWarning('本机缓存不可用'));
    return () => {
      cancelled = true;
    };
  }, [key]);
  useEffect(() => {
    if (
      !q.data ||
      (!embeddedRuntime() && localStorage.getItem('acornary-account') !== (session.user_id ?? key))
    )
      return;
    setCached({ key, data: q.data });
    void persist(`${key}:snapshot`, q.data).catch(() => setCacheWarning('未能更新本机缓存'));
  }, [q.data, key]);
  const data = q.data ?? (cached?.key === key ? cached.data : undefined);
  if (!data)
    return (
      <main className="loading">
        <h1>我的物品</h1>
        {q.error || !online ? (
          <>
            <Notice danger>
              {q.error instanceof ApiError
                ? q.error.message
                : online
                  ? '库存读取失败'
                  : '离线，暂无缓存'}
            </Notice>
            <Button onClick={() => void q.refetch()} htmlType="button" type="primary">
              重试
            </Button>
          </>
        ) : (
          <div role="status" aria-label="正在读取库存">
            <Skeleton active paragraph={{ rows: 4 }} />
          </div>
        )}
      </main>
    );
  return (
    <Context.Provider
      value={{
        data,
        stale: !online || !!q.error,
        cacheWarning,
        refresh: async () => {
          const result = await q.refetch();
          if (result.error) throw result.error;
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
