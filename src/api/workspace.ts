/**
 * My Work + Quick Access Lists (v20 Knowledge Authoring).
 *
 * - GET /kb/article/mywork          → articles in workflow stages where the user is a contributor/reviewer
 * - GET /kb/article/mywork/summary  → ReviewStages { reviewStage[]: { name, articleCount } }
 * - GET /kb/article/suggestion      → suggestions waiting in the user's review stages
 * - GET /kb/articlelists            → ArticleLists { articleList[] }
 * - GET /kb/articlelist/{id}/articles
 *
 * Empty lists come back as 204 (no body). Page size is capped at 75.
 */
import { ApiError, type ArticleSummary, type MyWorkStageCount, type QuickAccessList } from '@/types'
import { apiRequest, wsPath, type RequestAuth } from './http'
import { mapArticleSummary, unwrapList } from './mappers'

const PAGE_SIZE = 75
/** Safety cap on paging (75 × 20 = 1500 rows). */
const MAX_PAGES = 20

/** System lists the eGain KB console hides from Quick Access (kb-helper.ts). */
const HIDDEN_SYSTEM_LIST_IDS = new Set(['1007', '1071'])

function langParam(language?: string): string {
  return `$lang=${encodeURIComponent(language || 'en-us')}`
}

async function fetchAllArticlePages(
  auth: RequestAuth,
  basePath: string,
  query: string,
): Promise<ArticleSummary[]> {
  const out: ArticleSummary[] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    let data: unknown
    try {
      data = await apiRequest(
        auth,
        `${basePath}?${query}&$pagesize=${PAGE_SIZE}&$pagenum=${page}`,
      )
    } catch (err) {
      // A page past the end is usually 204/empty, but eGain returns 404 when
      // $pagenum exceeds the total item count — treat both as "no more rows".
      if (page > 1 && err instanceof ApiError && err.status === 404) break
      throw err
    }
    if (!data) break
    const rows = unwrapList(data, ['article', 'articles'])
    out.push(...rows.map((r) => mapArticleSummary(r)))
    const total = Number(
      ((data as { paginationInfo?: { count?: unknown } }).paginationInfo ?? {}).count,
    )
    if (rows.length < PAGE_SIZE || (total > 0 && out.length >= total)) break
  }
  return out
}

/** The summary's "Draft" stage is served by /mywork/draft (as in the eGain console). */
export function isDraftStage(stage?: string | null): boolean {
  return (stage ?? '').trim().toLowerCase() === 'draft'
}

/**
 * Articles waiting in the user's review stages. With `reviewStage`, the server
 * filters to that stage (the "Draft" stage comes from /mywork/draft instead).
 */
export async function listMyWork(
  auth: RequestAuth,
  language = 'en-us',
  reviewStage?: string,
): Promise<ArticleSummary[]> {
  if (isDraftStage(reviewStage)) {
    const rows = await fetchAllArticlePages(
      auth,
      wsPath('kb/article/mywork/draft'),
      `$attribute=all&${langParam(language)}`,
    )
    return rows.map((r) => ({ ...r, reviewStage: r.reviewStage ?? 'Draft' }))
  }
  const stage = reviewStage ? `&reviewStage=${encodeURIComponent(reviewStage)}` : ''
  const rows = await fetchAllArticlePages(
    auth,
    wsPath('kb/article/mywork'),
    `$attribute=all&${langParam(language)}${stage}`,
  )
  return reviewStage ? rows.map((r) => ({ ...r, reviewStage: r.reviewStage ?? reviewStage })) : rows
}

export async function getMyWorkSummary(
  auth: RequestAuth,
  language = 'en-us',
): Promise<MyWorkStageCount[]> {
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article/mywork/summary')}?${langParam(language)}`,
  )
  if (!data) return []
  return unwrapList(data, ['reviewStage', 'reviewStages'])
    .map((raw) => {
      const r = (raw ?? {}) as Record<string, unknown>
      return {
        name: typeof r.name === 'string' ? r.name : '',
        count: Number(r.articleCount ?? r.count ?? 0) || 0,
      }
    })
    .filter((s) => s.name)
}

export async function listSuggestionsToReview(
  auth: RequestAuth,
  language = 'en-us',
): Promise<ArticleSummary[]> {
  return fetchAllArticlePages(
    auth,
    wsPath('kb/article/suggestion'),
    `$attribute=all&${langParam(language)}`,
  )
}

export async function listQuickAccessLists(
  auth: RequestAuth,
  language = 'en-us',
): Promise<QuickAccessList[]> {
  // $lang is required on /kb/articlelists (ArticleListRules).
  const data = await apiRequest(auth, `${wsPath('kb/articlelists')}?${langParam(language)}`)
  if (!data) return []
  return unwrapList(data, ['articleList', 'articleLists'])
    .map((raw) => {
      const r = (raw ?? {}) as Record<string, unknown>
      return {
        id: r.id != null ? String(r.id) : '',
        name: typeof r.name === 'string' ? r.name : 'Untitled list',
        description: typeof r.description === 'string' ? r.description : undefined,
        isSystemCreated:
          r.isSystemCreated === true || String(r.isSystemCreated).toLowerCase() === 'true',
      }
    })
    .filter((l) => l.id && !HIDDEN_SYSTEM_LIST_IDS.has(l.id))
    .sort(
      (a, b) =>
        Number(Boolean(b.isSystemCreated)) - Number(Boolean(a.isSystemCreated)) ||
        a.name.localeCompare(b.name),
    )
}

export async function listQuickAccessArticles(
  auth: RequestAuth,
  listId: string,
  language = 'en-us',
): Promise<ArticleSummary[]> {
  return fetchAllArticlePages(
    auth,
    wsPath(`kb/articlelist/${encodeURIComponent(listId)}/articles`),
    langParam(language),
  )
}
