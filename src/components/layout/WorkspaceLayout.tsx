import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import clsx from 'clsx'
import { Header } from '@/components/layout/Header'
import { ArticleEditor } from '@/components/editor/ArticleEditor'
import { PropertiesPanel } from '@/components/properties/PropertiesPanel'
import { NewArticleDialog } from '@/components/articles/NewArticleDialog'
import { Modal } from '@/components/common/Modal'
import { Button } from '@/components/common/Button'
import { useResizablePanel } from '@/hooks/useResizablePanel'
import { useConsoleStore } from '@/store/consoleStore'
import styles from './WorkspaceLayout.module.css'

const NARROW_MQ = '(max-width: 1100px)'

function PinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden fill="none">
      <path
        d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function UnpinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden fill="none">
      <path
        d="M12 17v5M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0-1.68.91M2 2l20 20M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

type Props = {
  /** Left column (folder tree / My Work queues / Quick Access Lists). */
  nav: ReactNode
  /** Mobile tab label for the left column. */
  navLabel: string
  /** Middle column; receives an opener for the New Article dialog. */
  list: (openCreate: () => void) => ReactNode
  /** Back target for the editor's "Back to list" action. */
  onBackToList?: () => void
}

/**
 * Shared shell for every section: header, nav | list | editor | properties,
 * resizable columns, mobile tabs and the New Article dialog. Loads folders and
 * article types once per session.
 */
export function WorkspaceLayout({ nav, navLabel, list, onBackToList }: Props) {
  const {
    bootWorkspace,
    workspaceReady,
    propertiesOpen,
    setPropertiesOpen,
    propertiesAnchored,
    setPropertiesAnchored,
    mobilePanel,
    setMobilePanel,
  } = useConsoleStore()

  const [createOpen, setCreateOpen] = useState(false)
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(NARROW_MQ).matches : false,
  )
  const { width: folderWidth, resizeHandlers: folderResize } = useResizablePanel(
    'folderWidth',
    { initial: 280, min: 180, max: 480 },
  )
  const { width: articleWidth, resizeHandlers: articleResize } = useResizablePanel(
    'articleWidth',
    { initial: 300, min: 200, max: 520 },
  )

  useEffect(() => {
    void bootWorkspace()
  }, [bootWorkspace])

  useEffect(() => {
    const mq = window.matchMedia(NARROW_MQ)
    const onChange = () => setNarrow(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Narrow viewports can't host the docked panel — drop the anchor and close
  // so properties only appear after an explicit Properties button press.
  useEffect(() => {
    if (!narrow) return
    setPropertiesAnchored(false)
    setPropertiesOpen(false)
  }, [narrow, setPropertiesAnchored, setPropertiesOpen])

  const booting = !workspaceReady
  const docked = propertiesAnchored && !narrow
  const showDockedProps = docked && propertiesOpen
  const showModalProps = propertiesOpen && !docked
  const openCreate = () => setCreateOpen(true)

  return (
    <div className={styles.shell}>
      <Header onCreateArticle={openCreate} />

      <div className={styles.mobileTabs}>
        <Button
          size="sm"
          variant={mobilePanel === 'folders' ? 'primary' : 'ghost'}
          onClick={() => setMobilePanel('folders')}
        >
          {navLabel}
        </Button>
        <Button
          size="sm"
          variant={mobilePanel === 'articles' ? 'primary' : 'ghost'}
          onClick={() => setMobilePanel('articles')}
        >
          Articles
        </Button>
        <Button
          size="sm"
          variant={mobilePanel === 'editor' ? 'primary' : 'ghost'}
          onClick={() => setMobilePanel('editor')}
        >
          Editor
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setPropertiesOpen(true)}>
          Properties
        </Button>
      </div>

      <div
        className={clsx(styles.body, showDockedProps && styles.bodyWithProps)}
        style={
          {
            '--eg-folder-w': `${folderWidth}px`,
            '--eg-article-w': `${articleWidth}px`,
          } as CSSProperties
        }
      >
        <div className={clsx(styles.folderCol, mobilePanel === 'folders' && styles.show)}>
          {nav}
          {!narrow ? (
            <div
              className={styles.resizeHandle}
              role="separator"
              aria-orientation="vertical"
              aria-label={`Resize ${navLabel.toLowerCase()} panel`}
              aria-valuenow={folderWidth}
              aria-valuemin={180}
              aria-valuemax={480}
              {...folderResize}
            />
          ) : null}
        </div>

        <div className={clsx(styles.articleCol, mobilePanel === 'articles' && styles.show)}>
          {list(openCreate)}
          {!narrow ? (
            <div
              className={styles.resizeHandle}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize articles panel"
              aria-valuenow={articleWidth}
              aria-valuemin={200}
              aria-valuemax={520}
              {...articleResize}
            />
          ) : null}
        </div>

        <main className={clsx(styles.main, mobilePanel === 'editor' && styles.show)}>
          {booting ? (
            <div className={styles.booting}>Loading…</div>
          ) : (
            <ArticleEditor onBackToList={onBackToList} />
          )}
        </main>

        {showDockedProps ? (
          <aside className={styles.propsCol} aria-label="Article properties">
            <div className={styles.propsHeader}>
              <h2 className={styles.propsTitle}>Properties</h2>
              <Button
                variant="ghost"
                size="sm"
                icon
                title="Unanchor properties"
                aria-label="Unanchor properties"
                onClick={() => {
                  setPropertiesAnchored(false)
                  setPropertiesOpen(true)
                }}
              >
                <UnpinIcon />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon
                aria-label="Close properties"
                onClick={() => setPropertiesOpen(false)}
              >
                ✕
              </Button>
            </div>
            <div className={`${styles.propsBody} app-scroll`}>
              <PropertiesPanel />
            </div>
          </aside>
        ) : null}
      </div>

      <Modal
        open={showModalProps}
        title="Article properties"
        size="lg"
        onClose={() => setPropertiesOpen(false)}
        headerActions={
          narrow ? null : (
            <Button
              variant="ghost"
              size="sm"
              icon
              title="Anchor properties to the right"
              aria-label="Anchor properties to the right"
              onClick={() => {
                setPropertiesAnchored(true)
                setPropertiesOpen(true)
              }}
            >
              <PinIcon />
            </Button>
          )
        }
      >
        <PropertiesPanel />
      </Modal>

      <NewArticleDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  )
}
