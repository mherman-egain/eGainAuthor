import { create } from 'zustand'
import type { ArticleSummary, MyWorkStageCount, QuickAccessList } from '@/types'
import { useSessionStore } from './sessionStore'
import { useConsoleStore } from './consoleStore'
import { useToastStore } from './toastStore'

/** My Work + Quick Access Lists data (folder/article editing stays in consoleStore). */
type WorkspaceStore = {
  myWork: ArticleSummary[]
  myWorkStages: MyWorkStageCount[]
  myWorkLoading: boolean
  suggestions: ArticleSummary[]
  suggestionsLoading: boolean
  /** Review-stage filter for the My Work articles queue (null = all). */
  myWorkStageFilter: string | null
  /** Rows for myWorkStageFilter, fetched from the server per stage. */
  myWorkStageRows: ArticleSummary[]
  myWorkStageLoading: boolean

  quickLists: QuickAccessList[]
  quickListsLoading: boolean
  quickListArticles: ArticleSummary[]
  quickListArticlesLoading: boolean
  /** List id whose articles are in quickListArticles. */
  quickListArticlesFor: string | null

  loadMyWork: () => Promise<void>
  loadSuggestions: () => Promise<void>
  setMyWorkStageFilter: (stage: string | null) => void
  loadMyWorkStage: (stage: string) => Promise<void>
  loadQuickLists: () => Promise<void>
  loadQuickListArticles: (listId: string) => Promise<void>
  resetWorkspace: () => void
}

function toastError(err: unknown, fallback: string) {
  useToastStore.getState().push({
    type: 'error',
    message: err instanceof Error ? err.message : fallback,
  })
}

const client = () => useSessionStore.getState().getClient()
const language = () => useConsoleStore.getState().language

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  myWork: [],
  myWorkStages: [],
  myWorkLoading: false,
  suggestions: [],
  suggestionsLoading: false,
  myWorkStageFilter: null,
  myWorkStageRows: [],
  myWorkStageLoading: false,

  quickLists: [],
  quickListsLoading: false,
  quickListArticles: [],
  quickListArticlesLoading: false,
  quickListArticlesFor: null,

  loadMyWork: async () => {
    set({ myWorkLoading: true })
    try {
      const [myWork, myWorkStages] = await Promise.all([
        client().listMyWork(language()),
        // Summary is a nicety for the stage list; fall back to counting rows.
        client()
          .getMyWorkSummary(language())
          .catch(() => [] as MyWorkStageCount[]),
      ])
      // The summary has one row per stage per department; merge same-named stages
      // (filtering is by stage name, so they are one queue in this UI).
      const stages =
        myWorkStages.length > 0 ? mergeStagesByName(myWorkStages) : countStages(myWork)
      set({ myWork, myWorkStages: stages })
    } catch (err) {
      toastError(err, 'Failed to load My Work')
      set({ myWork: [], myWorkStages: [] })
    } finally {
      set({ myWorkLoading: false })
    }
  },

  loadSuggestions: async () => {
    set({ suggestionsLoading: true })
    try {
      set({ suggestions: await client().listSuggestionsToReview(language()) })
    } catch (err) {
      toastError(err, 'Failed to load suggestions')
      set({ suggestions: [] })
    } finally {
      set({ suggestionsLoading: false })
    }
  },

  setMyWorkStageFilter: (stage) => {
    set({ myWorkStageFilter: stage, myWorkStageRows: [] })
    if (stage) void get().loadMyWorkStage(stage)
  },

  loadMyWorkStage: async (stage) => {
    set({ myWorkStageLoading: true })
    try {
      const rows = await client().listMyWork(language(), stage)
      // Ignore a late response for a stage the user has already left.
      if (get().myWorkStageFilter === stage) set({ myWorkStageRows: rows })
    } catch (err) {
      toastError(err, `Failed to load "${stage}"`)
      if (get().myWorkStageFilter === stage) set({ myWorkStageRows: [] })
    } finally {
      if (get().myWorkStageFilter === stage) set({ myWorkStageLoading: false })
    }
  },

  loadQuickLists: async () => {
    set({ quickListsLoading: true })
    try {
      set({ quickLists: await client().listQuickAccessLists(language()) })
    } catch (err) {
      toastError(err, 'Failed to load Quick Access Lists')
      set({ quickLists: [] })
    } finally {
      set({ quickListsLoading: false })
    }
  },

  loadQuickListArticles: async (listId) => {
    set({ quickListArticlesLoading: true, quickListArticlesFor: listId })
    try {
      const rows = await client().listQuickAccessArticles(listId, language())
      set({ quickListArticles: rows })
    } catch (err) {
      toastError(err, 'Failed to load list articles')
      set({ quickListArticles: [] })
    } finally {
      set({ quickListArticlesLoading: false })
    }
  },

  resetWorkspace: () =>
    set({
      myWork: [],
      myWorkStages: [],
      suggestions: [],
      myWorkStageFilter: null,
      myWorkStageRows: [],
      myWorkStageLoading: false,
      quickLists: [],
      quickListArticles: [],
      quickListArticlesFor: null,
    }),
}))

function countStages(rows: ArticleSummary[]): MyWorkStageCount[] {
  const counts = new Map<string, number>()
  for (const r of rows) {
    if (r.reviewStage) counts.set(r.reviewStage, (counts.get(r.reviewStage) ?? 0) + 1)
  }
  return [...counts].map(([name, count]) => ({ name, count }))
}

function mergeStagesByName(stages: MyWorkStageCount[]): MyWorkStageCount[] {
  const merged = new Map<string, number>()
  for (const s of stages) merged.set(s.name, (merged.get(s.name) ?? 0) + s.count)
  return [...merged].map(([name, count]) => ({ name, count }))
}
