import { useEffect, useMemo } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout'
import { NavList, type NavItem } from '@/components/workspace/NavList'
import { WorkArticleList } from '@/components/workspace/WorkArticleList'
import { useRouteArticleSync } from '@/hooks/useRouteArticleSync'
import { useSessionStore } from '@/store/sessionStore'
import { useConsoleStore } from '@/store/consoleStore'
import { useWorkspaceStore } from '@/store/workspaceStore'
import { loginRedirectForLocation } from '@/utils/authReturn'
import { decodeIdParam, myWorkPath } from '@/utils/deepLinks'
import type { MyWorkQueue } from '@/types'

const STAGE_PREFIX = 'stage:'

/**
 * My Work: articles and suggestions waiting in workflow stages where the
 * current user is a contributor (GET /kb/article/mywork, /kb/article/suggestion).
 */
export function MyWorkPage() {
  const isAuthenticated = useSessionStore((s) => s.isAuthenticated)
  const navigate = useNavigate()
  const location = useLocation()
  const params = useParams<{ queue?: string; articleId?: string }>()
  const queue: MyWorkQueue | null =
    params.queue === 'articles' || params.queue === 'suggestions' ? params.queue : null
  const routeArticleId = decodeIdParam(params.articleId)
  const selectedArticleId = useConsoleStore((s) => s.selectedArticleId)
  const setMobilePanel = useConsoleStore((s) => s.setMobilePanel)
  const {
    myWork,
    myWorkStages,
    myWorkLoading,
    suggestions,
    suggestionsLoading,
    myWorkStageFilter,
    myWorkStageRows,
    myWorkStageLoading,
    setMyWorkStageFilter,
    loadMyWorkStage,
    loadMyWork,
    loadSuggestions,
  } = useWorkspaceStore()

  useRouteArticleSync(queue ? routeArticleId : undefined)

  const authed = isAuthenticated()
  useEffect(() => {
    if (!authed) return
    void loadMyWork()
    void loadSuggestions()
  }, [authed, loadMyWork, loadSuggestions])

  const navItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      { kind: 'section', id: 'sec-review', label: 'Waiting for my review' },
      { id: 'articles', label: 'Articles', count: myWork.length },
      ...myWorkStages.map((s) => ({
        id: `${STAGE_PREFIX}${s.name}`,
        label: s.name,
        count: s.count,
        depth: 1,
      })),
      { id: 'suggestions', label: 'Suggestions', count: suggestions.length },
    ]
    return items
  }, [myWork.length, myWorkStages, suggestions.length])

  if (!authed) {
    return (
      <Navigate to={loginRedirectForLocation(location.pathname + location.search)} replace />
    )
  }
  if (!queue) return <Navigate to={myWorkPath('articles')} replace />

  const activeNavId =
    queue === 'articles' && myWorkStageFilter
      ? `${STAGE_PREFIX}${myWorkStageFilter}`
      : queue

  const onSelectNav = (id: string) => {
    if (id.startsWith(STAGE_PREFIX)) {
      setMyWorkStageFilter(id.slice(STAGE_PREFIX.length))
      navigate(myWorkPath('articles'))
    } else {
      setMyWorkStageFilter(null)
      navigate(myWorkPath(id as MyWorkQueue))
    }
    setMobilePanel('articles')
  }

  const isSuggestions = queue === 'suggestions'
  const rows = isSuggestions ? suggestions : myWorkStageFilter ? myWorkStageRows : myWork
  const rowsLoading = isSuggestions
    ? suggestionsLoading
    : myWorkStageFilter
      ? myWorkStageLoading
      : myWorkLoading
  const refreshRows = () => {
    if (isSuggestions) void loadSuggestions()
    else if (myWorkStageFilter) void loadMyWorkStage(myWorkStageFilter)
    else void loadMyWork()
  }

  return (
    <WorkspaceLayout
      navLabel="My Work"
      onBackToList={() => navigate(myWorkPath(queue))}
      nav={
        <NavList
          title="My Work"
          items={navItems}
          activeId={activeNavId}
          onSelect={onSelectNav}
          loading={myWorkLoading || suggestionsLoading}
          onRefresh={() => {
            void loadMyWork()
            void loadSuggestions()
            if (myWorkStageFilter) void loadMyWorkStage(myWorkStageFilter)
          }}
        />
      }
      list={() => (
        <WorkArticleList
          title={isSuggestions ? 'Suggestions' : myWorkStageFilter ?? 'Articles'}
          articles={rows}
          loading={rowsLoading}
          selectedId={selectedArticleId}
          showWorkflow
          onOpen={(a) => navigate(myWorkPath(queue, a.id))}
          onRefresh={refreshRows}
          emptyTitle={isSuggestions ? 'No suggestions to review' : 'Nothing waiting for you'}
          emptyBody={
            isSuggestions
              ? 'Suggestions in workflow stages where you are a contributor appear here.'
              : 'Articles in workflow stages where you are a contributor appear here.'
          }
        />
      )}
    />
  )
}
