import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Modal } from '@/components/common/Modal'
import { Button } from '@/components/common/Button'
import { useConsoleStore } from '@/store/consoleStore'
import { useSessionStore } from '@/store/sessionStore'
import { useToastStore } from '@/store/toastStore'
import { articlePath } from '@/utils/deepLinks'
import { loadUiPrefs, saveUiPrefs } from '@/utils/storage'
import type { ArticleTemplate, FolderNode } from '@/types'
import styles from './NewArticleDialog.module.css'

const FALLBACK_TYPE = 'General'

function flattenFolders(nodes: FolderNode[], acc: FolderNode[] = []): FolderNode[] {
  for (const n of nodes) {
    acc.push(n)
    if (n.children) flattenFolders(n.children, acc)
  }
  return acc
}

type Props = {
  open: boolean
  onClose: () => void
}

/**
 * New Article: title, folder, Article Type and Template.
 * Defaults to the user's saved default, else "General" with no template.
 */
export function NewArticleDialog({ open, onClose }: Props) {
  const navigate = useNavigate()
  const getClient = useSessionStore((s) => s.getClient)
  const user = useSessionStore((s) => s.user)
  const pushToast = useToastStore((s) => s.push)
  const { folders, selectedFolderId, articleTypes, language, loadArticles, setMobilePanel } =
    useConsoleStore()

  const folderOptions = useMemo(() => flattenFolders(folders), [folders])

  const [title, setTitle] = useState('Untitled article')
  const [folderId, setFolderId] = useState('')
  const [typeName, setTypeName] = useState(FALLBACK_TYPE)
  const [templateId, setTemplateId] = useState('')
  const [templates, setTemplates] = useState<ArticleTemplate[]>([])
  const [templatesLoading, setTemplatesLoading] = useState(false)
  const [rememberDefault, setRememberDefault] = useState(false)
  const [creating, setCreating] = useState(false)

  const typeNames = useMemo(() => {
    const names = articleTypes.map((t) => t.name)
    return names.includes(FALLBACK_TYPE) ? names : [FALLBACK_TYPE, ...names]
  }, [articleTypes])

  // Reset the form each time the dialog opens.
  useEffect(() => {
    if (!open) return
    const prefs = loadUiPrefs()
    const savedType = prefs.defaultArticleType
    setTitle('Untitled article')
    setFolderId(selectedFolderId ?? '')
    setTypeName(savedType && typeNames.includes(savedType) ? savedType : FALLBACK_TYPE)
    setRememberDefault(false)
    // Template default is applied once templates for the type load.
    setTemplateId('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Load templates for the chosen type; preselect the saved default if it still exists.
  useEffect(() => {
    if (!open) return
    const type = articleTypes.find((t) => t.name === typeName)
    if (!type) {
      setTemplates([])
      setTemplateId('')
      return
    }
    let cancelled = false
    setTemplatesLoading(true)
    getClient()
      .listArticleTemplates(type.id, language)
      .then((list) => {
        if (cancelled) return
        setTemplates(list)
        const saved = loadUiPrefs().defaultTemplateByType?.[typeName] ?? ''
        setTemplateId(list.some((t) => t.id === saved) ? saved : '')
      })
      .catch(() => {
        // No template access / none defined → "None" only.
        if (!cancelled) {
          setTemplates([])
          setTemplateId('')
        }
      })
      .finally(() => {
        if (!cancelled) setTemplatesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, typeName, articleTypes, getClient, language])

  const create = async () => {
    if (!folderId || !title.trim()) {
      pushToast({ type: 'error', message: 'Choose a folder and enter a title.' })
      return
    }
    setCreating(true)
    try {
      const languageId = user?.languages?.find(
        (l) => l.code.toLowerCase() === language.toLowerCase(),
      )?.id
      const article = await getClient().createArticle({
        name: title.trim(),
        folderId,
        content: '<p></p>',
        articleType: typeName,
        templateId: templateId || undefined,
        language,
        languageId,
        departmentName: user?.department,
      })
      if (rememberDefault) {
        const prefs = loadUiPrefs()
        saveUiPrefs({
          defaultArticleType: typeName,
          defaultTemplateByType: { ...prefs.defaultTemplateByType, [typeName]: templateId },
        })
      }
      pushToast({ type: 'success', message: 'Article created' })
      onClose()
      await loadArticles(folderId)
      navigate(articlePath(folderId, article.id))
      setMobilePanel('editor')
    } catch (err) {
      pushToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not create article',
      })
    } finally {
      setCreating(false)
    }
  }

  return (
    <Modal
      open={open}
      title="New article"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={creating} onClick={() => void create()}>
            {creating ? 'Creating…' : 'Create'}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <label className={styles.field}>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </label>

        <label className={styles.field}>
          Folder
          <select value={folderId} onChange={(e) => setFolderId(e.target.value)}>
            <option value="" disabled>
              Select a folder…
            </option>
            {folderOptions.map((f) => (
              <option key={f.id} value={f.id}>
                {f.path || f.name}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          Article type
          <select value={typeName} onChange={(e) => setTypeName(e.target.value)}>
            {typeNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          Template
          <select
            value={templateId}
            disabled={templatesLoading}
            onChange={(e) => setTemplateId(e.target.value)}
          >
            <option value="">None</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <span className={styles.hint}>
            {templatesLoading
              ? 'Loading templates…'
              : templates.length === 0
                ? 'No templates for this article type.'
                : 'The template’s content becomes the article’s starting content.'}
          </span>
        </label>

        <label className={styles.check}>
          <input
            type="checkbox"
            checked={rememberDefault}
            onChange={(e) => setRememberDefault(e.target.checked)}
          />
          Remember this type and template as my default
        </label>

        {!folderId ? <p className={styles.error}>Select a folder first.</p> : null}
      </div>
    </Modal>
  )
}
