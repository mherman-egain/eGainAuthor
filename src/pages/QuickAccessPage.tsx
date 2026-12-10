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
import { decodeIdParam, quickListPath } from '@/utils/deepLinks'

/** Quick Access Lists: lists on the left, the selected list's articles in the middle. */
export function QuickAccessPage() {
  const isAuthenticated = useSessionStore((s) => s.isAuthenticated)
  const navigate = useNavigate()
  const location = useLocation()
  const params = useParams<{ listId?: string; articleId?: string }>()
  const routeListId = decodeIdParam(params.listId)
  const routeArticleId = decodeIdParam(params.articleId)
  const selectedArticleId = useConsoleStore((s) => s.selectedArticleId)
  const setMobilePanel = useConsoleStore((s) => s.setMobilePanel)
  const {
    quickLists,
    quickListsLoading,
    quickListArticles,
    quickListArticlesLoading,
    quickListArticlesFor,
    loadQuickLists,
    loadQuickListArticles,
  } = useWorkspaceStore()

  useRouteArticleSync(routeArticleId)

  const authed = isAuthenticated()
  useEffect(() => {
    if (authed) void loadQuickLists()
  }, [authed, loadQuickLists])

  // Load the selected list's articles when the list in the URL changes.
  useEffect(() => {
    if (!authed || !routeListId) return
    if (useWorkspaceStore.getState().quickListArticlesFor !== routeListId) {
      void loadQuickListArticles(routeListId)
    }
  }, [authed, routeListId, loadQuickListArticles])

  const navItems = useMemo<NavItem[]>(
    () =>
      quickLists.map((l) => ({
        id: l.id,
        label: l.name,
        title: l.description ? `${l.name} — ${l.description}` : l.name,
      })),
    [quickLists],
  )

  if (!authed) {
    return (
      <Navigate to={loginRedirectForLocation(location.pathname + location.search)} replace />
    )
  }

  const activeList = quickLists.find((l) => l.id === routeListId)
  const showingArticles = Boolean(routeListId) && quickListArticlesFor === routeListId

  return (
    <WorkspaceLayout
      navLabel="Lists"
      onBackToList={() => navigate(quickListPath(routeListId))}
      nav={
        <NavList
          title="Quick Access Lists"
          items={navItems}
          activeId={routeListId ?? null}
          onSelect={(id) => {
            navigate(quickListPath(id))
            setMobilePanel('articles')
          }}
          loading={quickListsLoading}
          onRefresh={() => void loadQuickLists()}
          emptyText="No Quick Access Lists are available."
        />
      }
      list={() => (
        <WorkArticleList
          title={activeList?.name ?? 'Articles'}
          articles={showingArticles ? quickListArticles : []}
          loading={quickListArticlesLoading}
          selectedId={selectedArticleId}
          onOpen={(a) => routeListId && navigate(quickListPath(routeListId, a.id))}
          onRefresh={routeListId ? () => void loadQuickListArticles(routeListId) : undefined}
          emptyTitle={routeListId ? 'This list is empty' : 'Select a list'}
          emptyBody={
            routeListId
              ? 'No articles are in this Quick Access List.'
              : 'Choose a Quick Access List on the left to see its articles.'
          }
        />
      )}
    />
  )
}
