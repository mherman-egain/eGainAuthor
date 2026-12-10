import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { Modal } from '@/components/common/Modal'
import { currentStageIndex, useWorkflow } from './workflowData'
import styles from './Workflow.module.css'

type DialogProps = {
  open: boolean
  onClose: () => void
  workflowId?: string
  workflowName?: string
  stageId?: string
  stageName?: string
  articleName?: string
}

/** Pop-up listing every stage of the workflow, with the article's current stage marked. */
export function WorkflowStagesDialog({
  open,
  onClose,
  workflowId,
  workflowName,
  stageId,
  stageName,
  articleName,
}: DialogProps) {
  const { workflow, loading, error } = useWorkflow(workflowId, open)
  const stages = workflow?.stages ?? []
  const current = currentStageIndex(stages, stageId, stageName)

  return (
    <Modal open={open} title={workflow?.name || workflowName || 'Workflow'} onClose={onClose}>
      {articleName ? <p className={styles.dialogArticle}>{articleName}</p> : null}
      {!workflowId ? (
        <p className={styles.dialogNote}>
          This article isn't in a workflow{stageName ? ` (stage: ${stageName})` : ''}.
        </p>
      ) : loading && !workflow ? (
        <p className={styles.dialogNote}>Loading stages…</p>
      ) : error ? (
        <p className={styles.dialogError}>{error}</p>
      ) : stages.length === 0 ? (
        <p className={styles.dialogNote}>This workflow has no stages.</p>
      ) : (
        <>
          <ol className={styles.stageList}>
            {stages.map((s, i) => {
              const state = current < 0 ? 'todo' : i < current ? 'done' : i === current ? 'current' : 'todo'
              return (
                <li
                  key={s.id}
                  className={clsx(styles.stageItem, styles[`stage_${state}`])}
                  aria-current={state === 'current' ? 'step' : undefined}
                >
                  <span className={styles.stageMarker} aria-hidden>
                    {state === 'done' ? '✓' : i + 1}
                  </span>
                  <span className={styles.stageName}>{s.name}</span>
                  {state === 'current' ? <span className={styles.stageHere}>Current stage</span> : null}
                </li>
              )
            })}
          </ol>
          {current < 0 && stageName ? (
            <p className={styles.dialogNote}>Current stage: {stageName}</p>
          ) : null}
        </>
      )}
    </Modal>
  )
}

type BadgeProps = {
  stageName?: string
  stageId?: string
  workflowId?: string
  workflowName?: string
  articleName?: string
  /** Text when the stage is unknown (e.g. "Draft"). */
  fallbackLabel?: string
  className?: string
}

/**
 * Clickable workflow-stage pill that opens the stages pop-up. Rendered as a
 * span with role="button" so it can sit inside list rows that are buttons.
 */
export function StageBadge({
  stageName,
  stageId,
  workflowId,
  workflowName,
  articleName,
  fallbackLabel,
  className,
}: BadgeProps) {
  const [open, setOpen] = useState(false)
  const label = stageName || fallbackLabel || 'Draft'

  const show = (e: MouseEvent | KeyboardEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setOpen(true)
  }

  return (
    <>
      <span
        role="button"
        tabIndex={0}
        className={clsx(styles.badge, className)}
        title={`Workflow stage: ${label}${workflowName ? ` (${workflowName})` : ''} — click to see all stages`}
        onClick={show}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') show(e)
        }}
      >
        {label}
      </span>
      {open
        ? createPortal(
        // Portal keeps the dialog out of the row's <button> in the DOM; React
        // events still bubble through the tree, so stop them here.
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <WorkflowStagesDialog
            open
            onClose={() => setOpen(false)}
            workflowId={workflowId}
            workflowName={workflowName}
            stageId={stageId}
            stageName={stageName}
            articleName={articleName}
          />
        </span>,
          document.body,
        )
        : null}
    </>
  )
}
