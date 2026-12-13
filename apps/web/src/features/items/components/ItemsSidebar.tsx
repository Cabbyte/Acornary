import { Link, useLocation } from '@tanstack/react-router';
import { readCoreSearch } from '../../../app/search.js';
import { useStock } from '../useStock.js';
import { Icon } from '../../../ui/icons/Icon.js';
import styles from './ItemsSidebar.module.css';

export function ItemsSidebar() {
  const location = useLocation();
  const { items, locations, attentionCount, today, stale } = useStock();
  const params = readCoreSearch(location.searchStr);
  const [, section, id, group] = location.pathname.split('/');
  const scope = section === 'places' ? id : params.location;
  const category = id === 'group' ? group : params.category;
  const scoped = { ...params, category, location: undefined };
  const filtered = Boolean(category || params.q || scope || (section === 'items' && id));
  return (
    <div className={styles.side}>
      <div className={styles.section}>
        <p className={styles.label}>{stale ? '上次更新' : '全家库存'}</p>
        <Link
          to="/items"
          search={{ ui: 'next' }}
          className={styles.view}
          data-active={!filtered && params.view !== 'attention'}
        >
          <span>全部物品</span>
          <b>{items.length}</b>
        </Link>
        <Link
          to="/items"
          search={{ ui: 'next', view: 'attention' }}
          className={styles.view}
          data-active={!filtered && params.view === 'attention'}
        >
          <span>需留意</span>
          <b>{today && !stale ? attentionCount : '—'}</b>
        </Link>
      </div>
      {locations.length > 0 && (
        <div className={styles.section}>
          <p className={styles.label}>按位置浏览</p>
          {scope && (
            <Link to="/items" search={scoped} className={styles.view}>
              全部位置
            </Link>
          )}
          {locations.map((entry) => (
            <Link
              key={entry.id}
              to={`/places/${entry.id}`}
              search={scoped}
              className={styles.view}
              data-active={scope === entry.id}
              title={entry.label}
            >
              <Icon name="map-pin" size={15} />
              <span className={styles.truncate}>{entry.label}</span>
              {!params.q && !category && params.view !== 'attention' && <b>{entry.count}</b>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
