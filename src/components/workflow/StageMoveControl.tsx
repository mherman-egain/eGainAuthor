import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import type { ArticleDetail, ArticleStageMoves, WorkflowStage } from '@/types'
import { Button } from '@/components/common/Button'
import { useSessionStore } from '@/store/sessionStore'
import { currentStageIndex, hasReviewStages, useWorkflow } from './workflowData'
import styles from './Workflow.module.css'

type Props = {
  article: ArticleDetail
  /** Article is checked out by the current user. */
  canEdit: boolean
  onPublish: () => Promise<void>
  onChangeStage: (stage: WorkflowStage) => Promise<void>
}

/**
 * Publish button for simple Draft → Published workflows; for workflows with
 * review stages, a "Move to stage" menu listing the stages the user may send
 * the article forward or back to.
 */
export function StageMoveControl({ article, canEdit, onPublish, onChangeStage }: Props) {
  const getClient = useSessionStore((s) => s.getClient)
  const { workflow } = useWorkflow(article.workflowId)
  const [moves, setMoves] = useState<ArticleStageMoves | null>(null)
  const [movesError, setMovesError] = useState(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const multiStage = hasReviewStages(workflow)

  // Allowed targets depend on the stage, the lock and the user's stage rights.
  useEffect(() => {
    setMoves(null)
    setMovesError(false)
    if (!multiStage || !canEdit) return
    let cancelled = false
    getClient()
      .getStageMoves(article.id)
      .then((m) => {
        if (!cancelled) setMoves(m)
      })
      .catch(() => {
        if (!cancelled) setMovesError(true)
      })
    return () => {
      cancelled = true
    }
  }, [article.id, article.reviewStageId, article.reviewStage, canEdit, multiStage, getClient])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const run = async (fn: () => Promise<void>) => {
    setOpen(false)
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  if (!multiStage || !workflow) {
    return (
      <Button variant="primary" size="sm" disabled={!canEdit || busy} onClick={() => void run(onPublish)}>
        Publish
      </Button>
    )
  }

  const stages = workflow.stages
  const current = currentStageIndex(stages, article.reviewStageId, article.reviewStage)
  const publishedId = stages[stages.length - 1].id
  const position = (s: WorkflowStage) => stages.findIndex((x) => x.id === s.id)

  // Prefer the server's allowed moves; if that call failed, offer every other
  // stage and let the server enforce permissions.
  let forward: WorkflowStage[]
  let backward: WorkflowStage[]
  if (moves) {
    forward = moves.forward
    backward = moves.backward
  } else {
    const others = stages.filter((_, i) => i !== current)
    forward = current < 0 ? others : others.filter((s) => position(s) > current)
    backward = current < 0 ? [] : others.filter((s) => position(s) < current)
  }
  const isPublish = (s: WorkflowStage) =>
    s.id === publishedId || s.name.trim().toLowerCase() === 'published'
  const choose = (s: WorkflowStage) => void run(() => (isPublish(s) ? onPublish() : onChangeStage(s)))
  const loadingMoves = canEdit && !moves && !movesError

  return (
    <div className={styles.move} ref={rootRef}>
      <Button
        variant="primary"
        size="sm"
        disabled={!canEdit || busy}
        aria-haspopup="menu"
        aria-expanded={open}
        title={canEdit ? 'Move this article to another workflow stage' : 'Check out the article to move it'}
        onClick={() => setOpen((v) => !v)}
      >
        Move to stage ▾
      </Button>
      {open ? (
        <div className={styles.menu} role="menu">
          {loadingMoves ? <p className={styles.menuNote}>Loading stages…</p> : null}
          {!loadingMoves && forward.length === 0 && backward.length === 0 ? (
            <p className={styles.menuNote}>You can't move this article from its current stage.</p>
          ) : null}
          {forward.length > 0 ? (
            <>
              <p className={styles.menuHeading}>Send forward</p>
              {forward.map((s) => (
                <button
                  key={`f-${s.id}`}
                  type="button"
                  role="menuitem"
                  className={clsx(isPublish(s) && styles.menuPublish)}
                  onClick={() => choose(s)}
                >
                  <span aria-hidden>→</span> {isPublish(s) ? 'Publish' : s.name}
                </button>
              ))}
            </>
          ) : null}
          {backward.length > 0 ? (
            <>
              <p className={styles.menuHeading}>Send back</p>
              {backward.map((s) => (
                <button key={`b-${s.id}`} type="button" role="menuitem" onClick={() => choose(s)}>
                  <span aria-hidden>←</span> {s.name}
                </button>
              ))}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
