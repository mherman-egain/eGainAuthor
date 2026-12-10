import { useEffect } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { FolderTree } from '@/components/folders/FolderTree'
import { ArticleList } from '@/components/articles/ArticleList'
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout'
import { useSessionStore } from '@/store/sessionStore'
import { useConsoleStore } from '@/store/consoleStore'
import { loginRedirectForLocation } from '@/utils/authReturn'
import { decodeIdParam, folderPath } from '@/utils/deepLinks'

/** Articles section: folder tree → folder articles → editor. */
export function ConsolePage() {
  const isAuthenticated = useSessionStore((s) => s.isAuthenticated)
  const navigate = useNavigate()
  const location = useLocation()
  const params = useParams<{ folderId?: string; articleId?: string }>()
  const routeFolderId = decodeIdParam(params.folderId)
  const routeArticleId = decodeIdParam(params.articleId)
  const {
    workspaceReady,
    folders,
    foldersLoading,
    selectedFolderId,
    selectFolder,
    selectArticle,
    setMobilePanel,
  } = useConsoleStore()

  const firstFolderId = folders[0]?.id

  // Keep console selection in sync with the deep-link URL.
  useEffect(() => {
    if (!isAuthenticated() || !workspaceReady || foldersLoading) return

    if (!routeFolderId) {
      // Return to the last open folder when switching back from another section.
      const target = selectedFolderId ?? firstFolderId
      if (target) navigate(folderPath(target), { replace: true })
      return
    }

    let cancelled = false
    ;(async () => {
      try {
        if (selectedFolderId !== routeFolderId) {
          await selectFolder(routeFolderId)
        }
        if (cancelled) return
        if (routeArticleId) {
          if (useConsoleStore.getState().selectedArticleId !== routeArticleId) {
            await selectArticle(routeArticleId)
          }
          setMobilePanel('editor')
        } else if (useConsoleStore.getState().selectedArticleId) {
          await selectArticle(null)
          setMobilePanel('articles')
        }
      } catch {
        // selection errors surface via store/toasts
      }
    })()

    return () => {
      cancelled = true
    }
  }, [
    isAuthenticated,
    workspaceReady,
    foldersLoading,
    firstFolderId,
    routeFolderId,
    routeArticleId,
    selectedFolderId,
    selectFolder,
    selectArticle,
    navigate,
    setMobilePanel,
  ])

  if (!isAuthenticated()) {
    return (
      <Navigate to={loginRedirectForLocation(location.pathname + location.search)} replace />
    )
  }

  return (
    <WorkspaceLayout
      nav={<FolderTree />}
      navLabel="Folders"
      list={(openCreate) => <ArticleList onCreateArticle={openCreate} />}
    />
  )
}
