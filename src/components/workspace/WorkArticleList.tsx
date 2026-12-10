import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Button } from '@/components/common/Button'
import { EmptyState } from '@/components/common/EmptyState'
import { SearchInput } from '@/components/common/SearchInput'
import { SkeletonList } from '@/components/common/Skeleton'
import listStyles from '@/components/articles/ArticleList.module.css'
import treeStyles from '@/components/folders/FolderTree.module.css'
import styles from './Workspace.module.css'
import { formatRelative, statusLabel } from '@/utils/format'
import type { ArticleStatus, ArticleSummary } from '@/types'

function statusClass(status: ArticleStatus) {
  switch (status) {
    case 'live':
      return listStyles.live
    case 'draft':
      return listStyles.draft
    case 'pending':
      return listStyles.pending
    case 'retired':
      return listStyles.retired
    default:
      return undefined
  }
}

function LockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden fill="none">
      <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2.2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

type Props = {
  title: string
  articles: ArticleSummary[]
  loading: boolean
  selectedId: string | null
  onOpen: (article: ArticleSummary) => void
  onRefresh?: () => void
  onCreateArticle?: () => void
  /** My Work: badge = workflow stage (not Draft/Live), plus the workflow name. */
  showWorkflow?: boolean
  emptyTitle: string
  emptyBody?: string
}

/** Read-only article list for My Work and Quick Access Lists. */
export function WorkArticleList({
  title,
  articles,
  loading,
  selectedId,
  onOpen,
  onRefresh,
  onCreateArticle,
  showWorkflow,
  emptyTitle,
  emptyBody,
}: Props) {
  const [filter, setFilter] = useState('')
  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return articles
    return articles.filter((a) =>
      [a.name, a.id, a.alternateId, a.reviewStage, a.workflow, a.author]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    )
  }, [articles, filter])

  return (
    <div className={listStyles.panel}>
      <div className={listStyles.toolbar}>
        <span className={listStyles.title}>
          {title} <span className={listStyles.count}>{articles.length}</span>
        </span>
        {onRefresh ? (
          <Button variant="ghost" size="sm" icon title="Refresh" disabled={loading} onClick={onRefresh}>
            ↻
          </Button>
        ) : null}
        {onCreateArticle ? (
          <Button variant="ghost" size="sm" icon title="New article" onClick={onCreateArticle}>
            +
          </Button>
        ) : null}
      </div>
      <div className={treeStyles.search}>
        <SearchInput
          placeholder="Filter…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label={`Filter ${title}`}
        />
      </div>
      <div className={`${listStyles.list} app-scroll`} role="listbox" aria-label={title}>
        {loading && articles.length === 0 ? (
          <SkeletonList rows={6} />
        ) : visible.length === 0 ? (
          <EmptyState
            title={articles.length === 0 ? emptyTitle : 'No matches'}
            body={articles.length === 0 ? emptyBody : 'Try a different filter.'}
          />
        ) : (
          visible.map((article) => (
            <button
              key={article.id}
              type="button"
              role="option"
              aria-selected={selectedId === article.id}
              className={clsx(listStyles.item, selectedId === article.id && listStyles.itemSelected)}
              onClick={() => onOpen(article)}
            >
              <div className={listStyles.itemBody}>
                <p className={listStyles.itemName}>{article.name}</p>
                <div className={listStyles.meta}>
                  {showWorkflow ? (
                    // The workflow stage is the meaningful state in My Work.
                    <span
                      className={clsx(listStyles.pill, styles.stagePill)}
                      title={article.reviewStage ? `Workflow stage: ${article.reviewStage}` : undefined}
                    >
                      {article.reviewStage || statusLabel(article.status)}
                    </span>
                  ) : (
                    <span className={clsx(listStyles.pill, statusClass(article.status))}>
                      {statusLabel(article.status)}
                    </span>
                  )}
                  {article.checkedOut ? (
                    <span
                      className={styles.lock}
                      title={
                        article.checkedOutBy
                          ? `Checked out by ${article.checkedOutBy}`
                          : 'Checked out'
                      }
                      aria-label={
                        article.checkedOutBy
                          ? `Checked out by ${article.checkedOutBy}`
                          : 'Checked out'
                      }
                    >
                      <LockIcon />
                    </span>
                  ) : null}
                  {showWorkflow && article.workflow ? <span>{article.workflow}</span> : null}
                  <span>ID {article.alternateId || article.id}</span>
                  {article.articleType ? <span>{article.articleType}</span> : null}
                  <span>{formatRelative(article.lastModifiedDate)}</span>
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  )
}
