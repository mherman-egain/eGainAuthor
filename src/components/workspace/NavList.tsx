import clsx from 'clsx'
import { Button } from '@/components/common/Button'
import { SkeletonList } from '@/components/common/Skeleton'
import treeStyles from '@/components/folders/FolderTree.module.css'
import styles from './Workspace.module.css'

export type NavItem =
  | { kind: 'section'; id: string; label: string }
  | { kind?: 'item'; id: string; label: string; count?: number; depth?: number; title?: string }

type Props = {
  title: string
  items: NavItem[]
  activeId: string | null
  onSelect: (id: string) => void
  loading?: boolean
  onRefresh?: () => void
  emptyText?: string
}

/** Left-column list used by My Work (queues/stages) and Quick Access (lists). */
export function NavList({
  title,
  items,
  activeId,
  onSelect,
  loading,
  onRefresh,
  emptyText = 'Nothing here.',
}: Props) {
  return (
    <div className={treeStyles.panel}>
      <div className={treeStyles.toolbar}>
        <span className={treeStyles.title}>{title}</span>
        {onRefresh ? (
          <Button
            variant="ghost"
            size="sm"
            icon
            title="Refresh"
            aria-label={`Refresh ${title}`}
            disabled={loading}
            onClick={onRefresh}
          >
            ↻
          </Button>
        ) : null}
      </div>
      <div className={`${treeStyles.tree} app-scroll`} role="listbox" aria-label={title}>
        {loading && items.length === 0 ? (
          <SkeletonList rows={5} />
        ) : items.length === 0 ? (
          <p className={styles.empty}>{emptyText}</p>
        ) : (
          items.map((item) =>
            item.kind === 'section' ? (
              <div key={item.id} className={styles.section}>
                {item.label}
              </div>
            ) : (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={activeId === item.id}
                title={item.title ?? item.label}
                className={clsx(
                  treeStyles.nodeBtn,
                  styles.navItem,
                  activeId === item.id && treeStyles.nodeSelected,
                )}
                style={{ paddingLeft: `${0.45 + (item.depth ?? 0) * 0.85}rem` }}
                onClick={() => onSelect(item.id)}
              >
                <span className={styles.navLabel}>{item.label}</span>
                {item.count != null ? <span className={styles.badge}>{item.count}</span> : null}
              </button>
            ),
          )
        )}
      </div>
    </div>
  )
}
