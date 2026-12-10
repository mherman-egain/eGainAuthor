/** HTML5 DnD payload for article move onto folders. */
export const ARTICLE_DND_MIME = 'application/x-egain-article-ids'

export function setArticleDragData(
  dt: DataTransfer,
  articleIds: string[],
): void {
  const payload = JSON.stringify({ articleIds })
  dt.setData(ARTICLE_DND_MIME, payload)
  // Fallback for environments that strip custom MIME types
  dt.setData('text/plain', articleIds.join(','))
  dt.effectAllowed = 'move'
}

export function readArticleDragIds(dt: DataTransfer): string[] {
  const custom = dt.getData(ARTICLE_DND_MIME)
  if (custom) {
    try {
      const parsed = JSON.parse(custom) as { articleIds?: string[] }
      if (Array.isArray(parsed.articleIds)) {
        return parsed.articleIds.map(String).filter(Boolean)
      }
    } catch {
      // fall through
    }
  }
  const plain = dt.getData('text/plain')
  if (!plain) return []
  return plain
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** HTML5 DnD payload for moving folders within the tree. */
export const FOLDER_DND_MIME = 'application/x-egain-folder-ids'

/** Folder drags carry only the custom MIME (no text/plain) so they never read as article ids. */
export function setFolderDragData(dt: DataTransfer, folderIds: string[]): void {
  dt.setData(FOLDER_DND_MIME, JSON.stringify({ folderIds }))
  dt.effectAllowed = 'move'
}

export function readFolderDragIds(dt: DataTransfer): string[] {
  const raw = dt.getData(FOLDER_DND_MIME)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as { folderIds?: string[] }
    return Array.isArray(parsed.folderIds) ? parsed.folderIds.map(String).filter(Boolean) : []
  } catch {
    return []
  }
}

export function isFolderDrag(dt: DataTransfer): boolean {
  return dt.types.includes(FOLDER_DND_MIME)
}

export function isArticleDrag(dt: DataTransfer): boolean {
  return dt.types.includes(ARTICLE_DND_MIME)
}
