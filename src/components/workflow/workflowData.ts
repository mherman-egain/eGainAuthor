import { useEffect, useState } from 'react'
import type { ApiClient } from '@/api/client'
import type { ArticleWorkflow, WorkflowStage } from '@/types'
import { useSessionStore } from '@/store/sessionStore'

/** Workflow definitions rarely change: cache per client (live tenant or demo). */
const workflowCache = new WeakMap<ApiClient, Map<string, Promise<ArticleWorkflow>>>()

export function loadWorkflow(client: ApiClient, workflowId: string): Promise<ArticleWorkflow> {
  let byId = workflowCache.get(client)
  if (!byId) {
    byId = new Map()
    workflowCache.set(client, byId)
  }
  let p = byId.get(workflowId)
  if (!p) {
    p = client.getArticleWorkflow(workflowId)
    // Don't cache failures, so a later open can retry.
    p.catch(() => byId!.delete(workflowId))
    byId.set(workflowId, p)
  }
  return p
}

type WorkflowState = {
  workflow: ArticleWorkflow | null
  loading: boolean
  error: string | null
}

export function useWorkflow(workflowId: string | undefined, enabled = true): WorkflowState {
  const getClient = useSessionStore((s) => s.getClient)
  const [state, setState] = useState<WorkflowState>({ workflow: null, loading: false, error: null })

  useEffect(() => {
    if (!workflowId || !enabled) {
      setState({ workflow: null, loading: false, error: null })
      return
    }
    let cancelled = false
    setState((s) => ({ workflow: s.workflow?.id === workflowId ? s.workflow : null, loading: true, error: null }))
    loadWorkflow(getClient(), workflowId)
      .then((workflow) => {
        if (!cancelled) setState({ workflow, loading: false, error: null })
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setState({
            workflow: null,
            loading: false,
            error: err instanceof Error ? err.message : 'Could not load the workflow.',
          })
      })
    return () => {
      cancelled = true
    }
  }, [workflowId, enabled, getClient])

  return state
}

/** Index of the article's stage in the workflow: by id, else by name; -1 if unknown. */
export function currentStageIndex(
  stages: WorkflowStage[],
  stageId?: string,
  stageName?: string,
): number {
  if (stageId) {
    const i = stages.findIndex((s) => s.id === stageId)
    if (i >= 0) return i
  }
  if (stageName) {
    const name = stageName.trim().toLowerCase()
    return stages.findIndex((s) => s.name.trim().toLowerCase() === name)
  }
  return -1
}

/** True when the workflow has review stages between Draft and Published. */
export function hasReviewStages(workflow: ArticleWorkflow | null): boolean {
  return Boolean(workflow && workflow.stages.length > 2)
}
