import { useEffect } from 'react'
import { useConsoleStore } from '@/store/consoleStore'

/**
 * Non-folder sections (My Work, Quick Access): the URL's article id drives the
 * editor. No article in the URL closes the editor.
 */
export function useRouteArticleSync(routeArticleId: string | undefined) {
  const selectArticle = useConsoleStore((s) => s.selectArticle)
  const setMobilePanel = useConsoleStore((s) => s.setMobilePanel)

  useEffect(() => {
    const current = useConsoleStore.getState().selectedArticleId
    if (routeArticleId) {
      if (current !== routeArticleId) void selectArticle(routeArticleId)
      setMobilePanel('editor')
    } else if (current) {
      void selectArticle(null)
    }
  }, [routeArticleId, selectArticle, setMobilePanel])
}
