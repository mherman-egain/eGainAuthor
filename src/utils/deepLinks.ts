/** Deep-link paths for console folder / article views. */

export function folderPath(folderId: string): string {
  return `/folder/${encodeURIComponent(folderId)}`
}

export function articlePath(folderId: string, articleId: string): string {
  return `/folder/${encodeURIComponent(folderId)}/article/${encodeURIComponent(articleId)}`
}

/** Decode a react-router param that was encodeURIComponent'd in builders. */
export function decodeIdParam(value: string | undefined): string | undefined {
  if (value == null || value === '') return undefined
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export type AppSection = 'articles' | 'mywork' | 'lists'

/** My Work: /mywork/:queue[/article/:articleId] (queue = articles | suggestions). */
export function myWorkPath(queue: 'articles' | 'suggestions' = 'articles', articleId?: string): string {
  const base = `/mywork/${queue}`
  return articleId ? `${base}/article/${encodeURIComponent(articleId)}` : base
}

/** Quick Access Lists: /lists[/:listId[/article/:articleId]]. */
export function quickListPath(listId?: string, articleId?: string): string {
  if (!listId) return '/lists'
  const base = `/lists/${encodeURIComponent(listId)}`
  return articleId ? `${base}/article/${encodeURIComponent(articleId)}` : base
}

export function sectionForPath(pathname: string): AppSection {
  if (pathname.startsWith('/mywork')) return 'mywork'
  if (pathname.startsWith('/lists')) return 'lists'
  return 'articles'
}
