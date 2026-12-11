import type {
  ArticleDetail,
  ArticleStageMoves,
  ArticleWorkflow,
  ArticleSummary,
  ArticleTemplate,
  ArticleType,
  CreateArticleInput,
  CreateFolderInput,
  EditArticleInput,
  EditFolderInput,
  FolderNode,
  MyWorkStageCount,
  QuickAccessList,
  UserProfile,
} from '@/types'
import {
  DEMO_SHARED_FOLDER_ID,
  demoArticleTemplates,
  demoArticleTypes,
  demoMyWork,
  demoWorkflows,
  demoQuickAccessLists,
  demoUser,
  nextId,
  seedArticles,
  seedFolders,
  seedSuggestions,
} from './demoData'

function cloneFolders(nodes: FolderNode[]): FolderNode[] {
  return nodes.map((n) => ({
    ...n,
    children: n.children ? cloneFolders(n.children) : undefined,
  }))
}

function findFolder(
  nodes: FolderNode[],
  id: string,
): { node: FolderNode; parent: FolderNode | null } | null {
  for (const node of nodes) {
    if (node.id === id) return { node, parent: null }
    if (node.children) {
      for (const child of node.children) {
        if (child.id === id) return { node: child, parent: node }
        const nested = findFolder([child], id)
        if (nested) {
          if (nested.parent === null && nested.node.id !== child.id) {
            return nested
          }
          if (nested.node.id === id) {
            return nested.parent ? nested : { node: nested.node, parent: child }
          }
        }
      }
      const deep = findInChildren(node, id)
      if (deep) return deep
    }
  }
  return null
}

function findInChildren(
  parent: FolderNode,
  id: string,
): { node: FolderNode; parent: FolderNode } | null {
  if (!parent.children) return null
  for (const child of parent.children) {
    if (child.id === id) return { node: child, parent }
    const nested = findInChildren(child, id)
    if (nested) return nested
  }
  return null
}

function flattenFolders(nodes: FolderNode[]): FolderNode[] {
  const out: FolderNode[] = []
  const walk = (list: FolderNode[]) => {
    for (const n of list) {
      out.push(n)
      if (n.children) walk(n.children)
    }
  }
  walk(nodes)
  return out
}

export class DemoStore {
  folders: FolderNode[]
  articles: ArticleDetail[]
  user: UserProfile
  articleTypes: ArticleType[]
  /** Suggestions live beside articles but never appear in folder lists. */
  suggestions: ArticleDetail[]

  constructor() {
    this.folders = cloneFolders(seedFolders())
    this.articles = seedArticles().map((a) => ({ ...a }))
    this.suggestions = seedSuggestions()
    this.user = { ...demoUser }
    this.articleTypes = [...demoArticleTypes]
  }

  getFolder(id: string): FolderNode {
    const found = findFolder(this.folders, id)
    if (!found) throw new Error('Folder not found')
    return {
      ...found.node,
      children: undefined,
      parentId: found.parent?.id ?? found.node.parentId ?? DEMO_SHARED_FOLDER_ID,
    }
  }

  getFolderTree(): FolderNode[] {
    return cloneFolders(this.folders)
  }

  createFolder(input: CreateFolderInput): FolderNode {
    const parentId = input.parentId || DEMO_SHARED_FOLDER_ID
    // Root of the demo tree is Shared's children (Shared itself is hidden)
    if (parentId === DEMO_SHARED_FOLDER_ID) {
      const node: FolderNode = {
        id: nextId('f-'),
        name: input.name,
        parentId: DEMO_SHARED_FOLDER_ID,
        path: `/Shared/${input.name}`,
        description: input.description,
        articleCount: 0,
        children: [],
        createdDate: new Date().toISOString(),
        lastModifiedDate: new Date().toISOString(),
      }
      this.folders.push(node)
      return { ...node }
    }

    const found = findFolder(this.folders, parentId)
    const parent = found?.node
    if (!parent) throw new Error('Parent folder not found')
    const node: FolderNode = {
      id: nextId('f-'),
      name: input.name,
      parentId,
      path: `${parent.path ?? ''}/${input.name}`,
      description: input.description,
      articleCount: 0,
      children: [],
      createdDate: new Date().toISOString(),
      lastModifiedDate: new Date().toISOString(),
    }
    parent.children = parent.children ?? []
    parent.children.push(node)
    return { ...node }
  }

  editFolder(input: EditFolderInput): FolderNode {
    const found = findFolder(this.folders, input.id)
    if (!found) throw new Error('Folder not found')
    found.node.name = input.name
    if (input.description !== undefined) found.node.description = input.description
    found.node.lastModifiedDate = new Date().toISOString()
    return { ...found.node, children: undefined }
  }

  deleteFolders(ids: string[]): void {
    for (const id of ids) this.deleteFolder(id)
  }

  deleteFolder(id: string): void {
    if (id === DEMO_SHARED_FOLDER_ID) throw new Error('Cannot delete the Shared folder')

    const topIndex = this.folders.findIndex((f) => f.id === id)
    if (topIndex >= 0) {
      const [removed] = this.folders.splice(topIndex, 1)
      const removeIds = new Set(flattenFolders([removed]).map((f) => f.id))
      this.articles = this.articles.filter((a) => !removeIds.has(a.folderId))
      return
    }

    const found = findFolder(this.folders, id)
    if (!found?.parent) throw new Error('Folder not found')
    found.parent.children = (found.parent.children ?? []).filter((c) => c.id !== id)
    const removeIds = new Set(flattenFolders([found.node]).map((f) => f.id))
    this.articles = this.articles.filter((a) => !removeIds.has(a.folderId))
  }

  moveFolder(folderId: string, destinationParentId: string): FolderNode {
    const destIsShared = destinationParentId === DEMO_SHARED_FOLDER_ID
    const dest = destIsShared
      ? null
      : findFolder(this.folders, destinationParentId)
    if (!destIsShared && !dest) throw new Error('Invalid move')

    const topIndex = this.folders.findIndex((f) => f.id === folderId)
    let moving: FolderNode
    if (topIndex >= 0) {
      ;[moving] = this.folders.splice(topIndex, 1)
    } else {
      const found = findFolder(this.folders, folderId)
      if (!found?.parent) throw new Error('Invalid move')
      found.parent.children = (found.parent.children ?? []).filter((c) => c.id !== folderId)
      moving = found.node
    }

    moving.parentId = destinationParentId
    if (destIsShared) {
      moving.path = `/Shared/${moving.name}`
      this.folders.push(moving)
    } else {
      moving.path = `${dest!.node.path ?? ''}/${moving.name}`
      dest!.node.children = dest!.node.children ?? []
      dest!.node.children.push(moving)
    }
    return { ...moving, children: undefined }
  }

  copyFolder(folderId: string, destinationParentId: string): FolderNode {
    const found = findFolder(this.folders, folderId)
    const dest = findFolder(this.folders, destinationParentId)
    if (!found || !dest) throw new Error('Invalid copy')
    const copy: FolderNode = {
      ...found.node,
      id: nextId('f-'),
      name: `${found.node.name} (Copy)`,
      parentId: destinationParentId,
      path: `${dest.node.path ?? ''}/${found.node.name} (Copy)`,
      children: [],
      createdDate: new Date().toISOString(),
      lastModifiedDate: new Date().toISOString(),
    }
    dest.node.children = dest.node.children ?? []
    dest.node.children.push(copy)
    return { ...copy }
  }

  listArticles(folderId: string): ArticleSummary[] {
    return this.articles
      .filter((a) => a.folderId === folderId)
      .map((a) => this.withStage(stripContent(a)))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Articles and suggestions both open in the editor. */
  private findAny(id: string): ArticleDetail | undefined {
    return this.articles.find((x) => x.id === id) ?? this.suggestions.find((x) => x.id === id)
  }

  private saveAny(a: ArticleDetail): void {
    for (const list of [this.articles, this.suggestions]) {
      const idx = list.findIndex((x) => x.id === a.id)
      if (idx >= 0) list[idx] = a
    }
  }

  getArticle(id: string): ArticleDetail {
    const a = this.findAny(id)
    if (!a) throw new Error('Article not found')
    const copy = { ...a, content: a.content, attachments: [...(a.attachments ?? [])] }
    // Suggestions carry their own stage/workflow from the seed data.
    return this.articles.some((x) => x.id === id) ? this.withStage(copy) : copy
  }

  // ---- Workflows -------------------------------------------------------
  /** Article id → current review stage id (absent = derived from status). */
  private stageOf = new Map<string, string>()

  private workflowFor(id: string): ArticleWorkflow {
    const name = demoMyWork[id]?.workflow
    return demoWorkflows.find((w) => w.name === name) ?? demoWorkflows[demoWorkflows.length - 1]
  }

  private currentStageId(a: ArticleSummary): string {
    const wf = this.workflowFor(a.id)
    const set = this.stageOf.get(a.id)
    if (set) return set
    const named = demoMyWork[a.id]?.reviewStage
    const byName = named ? wf.stages.find((s) => s.name === named) : undefined
    if (byName) return byName.id
    const last = wf.stages[wf.stages.length - 1]
    return a.status === 'live' ? last.id : wf.stages[0].id
  }

  private withStage<T extends ArticleSummary>(a: T): T {
    const wf = this.workflowFor(a.id)
    const stageId = this.currentStageId(a)
    const stage = wf.stages.find((s) => s.id === stageId)
    const full = this.findAny(a.id)
    // A published version stays live while a newer one is checked out or in review.
    const publishedVersionLive =
      a.status === 'live' ||
      Boolean(full?.publishDate) ||
      Boolean(full?.versions?.some((v) => v.isPublished))
    const isLast = stageId === wf.stages[wf.stages.length - 1].id
    return {
      ...a,
      workflow: wf.name,
      workflowId: wf.id,
      reviewStage: stage?.name,
      reviewStageId: stageId,
      publishedVersionLive: publishedVersionLive || undefined,
      inReview: !isLast && stageId !== wf.stages[0].id ? true : undefined,
      latestVersionIsDraft: !isLast && stageId === wf.stages[0].id && publishedVersionLive ? true : undefined,
    }
  }

  getWorkflow(id: string): ArticleWorkflow {
    const wf = demoWorkflows.find((w) => w.id === id)
    if (!wf) throw new Error('Workflow not found')
    return { ...wf, stages: wf.stages.map((s) => ({ ...s })) }
  }

  getStageMoves(id: string): ArticleStageMoves {
    const a = this.getArticle(id)
    const wf = this.workflowFor(id)
    const i = wf.stages.findIndex((s) => s.id === a.reviewStageId)
    return { backward: wf.stages.slice(0, Math.max(i, 0)), forward: wf.stages.slice(i + 1) }
  }

  changeStage(id: string, stageId: string): ArticleDetail {
    const wf = this.workflowFor(id)
    const idx = wf.stages.findIndex((s) => s.id === stageId)
    if (idx < 0) throw new Error('Review stage is not part of this workflow.')
    if (idx === wf.stages.length - 1) throw new Error('Use Publish to move to the Published stage.')
    const a = this.findAny(id)
    if (!a) throw new Error('Article not found')
    this.stageOf.set(id, stageId)
    a.status = idx === 0 ? 'draft' : 'pending'
    this.saveAny(a)
    return this.checkin(id)
  }

  createArticle(input: CreateArticleInput): ArticleDetail {
    const templateContent = input.templateId
      ? this.getArticleTemplate(input.templateId).content
      : undefined
    const article: ArticleDetail = {
      id: nextId('a-'),
      name: input.name,
      alternateId: `KB-${nextId('')}`,
      folderId: input.folderId,
      status: 'draft',
      articleType: input.articleType ?? 'General',
      author: `${this.user.firstName} ${this.user.lastName}`,
      createdBy: `${this.user.firstName} ${this.user.lastName}`,
      createdDate: new Date().toISOString(),
      lastModifiedBy: `${this.user.firstName} ${this.user.lastName}`,
      lastModifiedDate: new Date().toISOString(),
      language: input.language ?? 'en-us',
      checkedOut: true,
      checkedOutBy: `${this.user.firstName} ${this.user.lastName}`,
      version: '1',
      includeInGenAI: false,
      content: templateContent ?? input.content ?? '<p></p>',
      summary: input.summary,
      keywords: input.keywords,
      description: input.description,
      notes: '',
      topics: [],
      attachments: [],
      versions: [
        {
          id: nextId('v-'),
          versionNumber: 1,
          createdDate: new Date().toISOString(),
          createdBy: `${this.user.firstName} ${this.user.lastName}`,
          isPublished: false,
        },
      ],
      customAttributes: [],
    }
    this.articles.push(article)
    return { ...article }
  }

  editArticle(input: EditArticleInput): ArticleDetail {
    const a = this.findAny(input.id)
    if (!a) throw new Error('Article not found')
    if (input.name !== undefined) a.name = input.name
    if (input.content !== undefined) a.content = input.content
    if (input.description !== undefined) a.description = input.description
    if (input.keywords !== undefined) a.keywords = input.keywords
    if (input.summary !== undefined) a.summary = input.summary
    if (input.notes !== undefined) a.notes = input.notes
    if (input.includeInGenAI !== undefined) a.includeInGenAI = input.includeInGenAI
    if (input.articleType !== undefined) a.articleType = input.articleType
    if (input.customAttributes) a.customAttributes = input.customAttributes
    a.lastModifiedDate = new Date().toISOString()
    a.lastModifiedBy = `${this.user.firstName} ${this.user.lastName}`
    return { ...a }
  }

  deleteArticle(id: string): void {
    this.articles = this.articles.filter((a) => a.id !== id)
  }

  moveArticle(id: string, destinationFolderId: string): ArticleDetail {
    const a = this.articles.find((x) => x.id === id)
    if (!a) throw new Error('Article not found')
    a.folderId = destinationFolderId
    a.lastModifiedDate = new Date().toISOString()
    return { ...a }
  }

  copyArticle(id: string, destinationFolderId?: string): ArticleDetail {
    const a = this.articles.find((x) => x.id === id)
    if (!a) throw new Error('Article not found')
    const copy: ArticleDetail = {
      ...a,
      id: nextId('a-'),
      name: `${a.name} (Copy)`,
      alternateId: `KB-${nextId('')}`,
      folderId: destinationFolderId ?? a.folderId,
      status: 'draft',
      checkedOut: true,
      checkedOutBy: `${this.user.firstName} ${this.user.lastName}`,
      includeInGenAI: false,
      createdDate: new Date().toISOString(),
      lastModifiedDate: new Date().toISOString(),
      versions: [],
    }
    this.articles.push(copy)
    return { ...copy }
  }

  checkout(id: string): ArticleDetail {
    const a = this.getArticle(id)
    a.checkedOut = true
    a.checkedOutBy = `${this.user.firstName} ${this.user.lastName}`
    a.checkedOutById = this.user.id
    a.lastModifiedDate = new Date().toISOString()
    this.saveAny(a)
    return a
  }

  checkin(id: string): ArticleDetail {
    const a = this.getArticle(id)
    a.checkedOut = false
    a.checkedOutBy = undefined
    a.checkedOutById = undefined
    a.lastModifiedDate = new Date().toISOString()
    this.saveAny(a)
    return a
  }

  publish(id: string): ArticleDetail {
    const wf = this.workflowFor(id)
    this.stageOf.set(id, wf.stages[wf.stages.length - 1].id)
    const a = this.getArticle(id)
    a.status = 'live'
    a.checkedOut = false
    a.checkedOutBy = undefined
    a.checkedOutById = undefined
    a.lastModifiedDate = new Date().toISOString()
    a.publishDate = new Date().toISOString()
    a.includeInGenAI = a.includeInGenAI ?? true
    a.versions = [
      {
        id: nextId('v-'),
        versionNumber: Number(a.version ?? 0) + 1,
        createdDate: new Date().toISOString(),
        createdBy: `${this.user.firstName} ${this.user.lastName}`,
        isPublished: true,
      },
      ...(a.versions ?? []),
    ]
    a.version = String(Number(a.version ?? 0) + 1)
    this.saveAny(a)
    return a
  }

  listArticleTemplates(articleTypeId: string): ArticleTemplate[] {
    const type = this.articleTypes.find((t) => t.id === articleTypeId)
    return (demoArticleTemplates[type?.name ?? ''] ?? []).map(({ content: _c, ...t }) => t)
  }

  getArticleTemplate(templateId: string): ArticleTemplate {
    for (const list of Object.values(demoArticleTemplates)) {
      const t = list.find((x) => x.id === templateId)
      if (t) return { ...t }
    }
    throw new Error('Template not found')
  }

  listMyWork(reviewStage?: string): ArticleSummary[] {
    // Articles in an intermediate (review) stage of their workflow.
    return this.articles
      .map((a) => this.withStage(stripContent(a)))
      .filter((a) => {
        const stages = this.workflowFor(a.id).stages
        const i = stages.findIndex((s) => s.id === a.reviewStageId)
        return i > 0 && i < stages.length - 1
      })
      .map((a) => ({ ...a, status: 'pending' as const }))
      .filter((a) => !reviewStage || a.reviewStage === reviewStage)
  }

  getMyWorkSummary(): MyWorkStageCount[] {
    const counts = new Map<string, number>()
    for (const a of this.listMyWork()) {
      if (a.reviewStage) counts.set(a.reviewStage, (counts.get(a.reviewStage) ?? 0) + 1)
    }
    return [...counts].map(([name, count]) => ({ name, count }))
  }

  listSuggestionsToReview(): ArticleSummary[] {
    return this.suggestions.map(stripContent)
  }

  listQuickAccessLists(): QuickAccessList[] {
    return demoQuickAccessLists.map(({ articleIds: _ids, ...l }) => ({ ...l }))
  }

  listQuickAccessArticles(listId: string): ArticleSummary[] {
    const list = demoQuickAccessLists.find((l) => l.id === listId)
    if (!list) throw new Error('Quick Access List not found')
    return list.articleIds
      .map((id) => this.articles.find((a) => a.id === id))
      .filter((a): a is ArticleDetail => Boolean(a))
      .map(stripContent)
  }

  searchArticles(query: string): ArticleSummary[] {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return this.articles
      .filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.id.includes(q) ||
          a.alternateId?.toLowerCase().includes(q) ||
          a.keywords?.toLowerCase().includes(q),
      )
      .map(stripContent)
  }
}

function stripContent(a: ArticleDetail): ArticleSummary {
  const {
    content: _c,
    attachments: _a,
    topics: _t,
    versions: _v,
    customAttributes: _ca,
    notes: _n,
    summary: _s,
    keywords: _k,
    description: _d,
    publishDate: _p,
    expiryDate: _e,
    availableDate: _ad,
    ...summary
  } = a
  return summary
}

let singleton: DemoStore | null = null

export function getDemoStore(): DemoStore {
  if (!singleton) singleton = new DemoStore()
  return singleton
}

export function resetDemoStore(): DemoStore {
  singleton = new DemoStore()
  return singleton
}
