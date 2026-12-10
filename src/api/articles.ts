import type {
  ArticleDetail,
  ArticleStageMoves,
  ArticleWorkflow,
  ArticleSummary,
  ArticleTemplate,
  ArticleType,
  ArticleVersion,
  AttachmentRef,
  CreateArticleInput,
  EditArticleInput,
} from '@/types'
import { rememberArticleLastModified } from './articleStamp'
import {
  absoluteCompositeUrl,
  assertCompositeAllOk,
  chunkArray,
  executeComposite,
} from './composite'
import { ApiError } from '@/types'
import { apiRequest, wsPath, type RequestAuth } from './http'
import { kbLanguageIdForCode } from './kbLanguages'
import {
  extractVersionLastModified,
  extractWorkingVersionId,
  mapArticleDetail,
  mapArticleSummary,
  mapArticleTemplate,
  mapArticleStageMoves,
  mapArticleType,
  mapArticleWorkflow,
  unwrapList,
} from './mappers'

/**
 * GET /kb/articleworkflow/{id}?$attribute=reviewStages — every stage of the
 * workflow in order (Draft … Published). Only `$attribute` is accepted.
 */
export async function getArticleWorkflow(
  auth: RequestAuth,
  workflowId: string,
): Promise<ArticleWorkflow> {
  const data = await apiRequest(
    auth,
    `${wsPath(`kb/articleworkflow/${encodeURIComponent(workflowId)}`)}?$attribute=reviewStages`,
  )
  return mapArticleWorkflow(data)
}

/**
 * GET /kb/article/{id}/mystages — stages the caller may move the article to.
 * The Published stage appears in `forward` when the caller may publish.
 * Accepts only `$attribute` (no `$lang`).
 */
export async function getArticleStageMoves(
  auth: RequestAuth,
  articleId: string,
): Promise<ArticleStageMoves> {
  const data = await apiRequest(
    auth,
    wsPath(`kb/article/${encodeURIComponent(articleId)}/mystages`),
  )
  if (!data) return { forward: [], backward: [] }
  return mapArticleStageMoves(data)
}

/**
 * PUT /kb/article/changestage?$lang= — check in and move the checked-out article
 * to another review stage. Body is a single article (not wrapped in `article[]`):
 * `{id, versions.version[0].lastModified, reviewStage:{id}}`. The Published stage
 * is refused here; use publish instead.
 */
export async function changeArticleStage(
  auth: RequestAuth,
  articleId: string,
  reviewStageId: string,
  language = 'en-us',
): Promise<ArticleDetail> {
  const stamp = await fetchVersionConcurrencyStamp(auth, articleId, language)
  const body = {
    id: articleId,
    ...versionConcurrencyOnly(stamp),
    reviewStage: { id: Number(reviewStageId) },
  }
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article/changestage')}?$attribute=all&${langParam(language)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  )
  return detailFromResponseOrGet(auth, articleId, language, data)
}

function langParam(language?: string): string {
  return `$lang=${encodeURIComponent(language || 'en-us')}`
}

type VersionStamp = { lastModifiedDate: string; versionId?: string }

/**
 * Edit Article / Check-in request shape from docs:
 * versions.version.lastModified (+ optional name/content/description/…).
 * Do NOT send version id here (that is Edit Version API only) — it returns
 * "Unsupported parameter in request body".
 * Do NOT send includeInGenAI / articleType on this API.
 */
function versionEditPayload(
  stamp: VersionStamp,
  fields: {
    name?: string
    content?: string
    description?: string
    keywords?: string
    summary?: string
  },
) {
  const version: Record<string, unknown> = {
    lastModified: { date: stamp.lastModifiedDate },
  }
  if (fields.name !== undefined) version.name = fields.name
  if (fields.content !== undefined) version.content = fields.content
  if (fields.description !== undefined) version.description = fields.description
  if (fields.keywords !== undefined) version.keywords = fields.keywords
  if (fields.summary !== undefined) version.summary = fields.summary
  return { versions: { version: [version] } }
}

/** Check-in / publish: only id + version lastModified (docs). */
function versionConcurrencyOnly(stamp: VersionStamp) {
  return {
    versions: {
      version: [{ lastModified: { date: stamp.lastModifiedDate } }],
    },
  }
}

/**
 * lastModified for edit/checkin/publish must be the *version* being edited.
 * Use Get Latest Version — when the caller holds the checkout lock, this is the
 * transient working copy (not the article-level lastModified).
 */
async function fetchVersionConcurrencyStamp(
  auth: RequestAuth,
  articleId: string,
  language: string,
): Promise<VersionStamp> {
  const encoded = encodeURIComponent(articleId)
  const data = await apiRequest(
    auth,
    `${wsPath(`kb/article/${encoded}/latest`)}?$attribute=all&${langParam(language)}`,
  )

  // Response is Articles schema: article[] with nested versions.version[]
  const articles = unwrapList(data, ['article', 'articles'])
  const raw = articles[0] ?? data
  let lastModifiedDate = extractVersionLastModified(raw)
  let versionId = extractWorkingVersionId(raw)

  // Fallback: list versions for this article
  if (!lastModifiedDate) {
    const versionsData = await apiRequest(
      auth,
      `${wsPath(`kb/article/${encoded}/version`)}?$attribute=all&${langParam(language)}`,
    )
    // May be { version: [...] } or { article: [{ versions: ... }] }
    const asArticle = {
      versions: versionsData,
      version: unwrapList(versionsData, ['version', 'versions']),
    }
    lastModifiedDate = extractVersionLastModified(asArticle)
    versionId = extractWorkingVersionId(asArticle) ?? versionId

    if (!lastModifiedDate) {
      // Last resort: wrap version list
      const versions = unwrapList(versionsData, ['version', 'versions'])
      for (const v of versions) {
        const d = extractVersionLastModified({ versions: { version: [v] } })
        if (d) {
          lastModifiedDate = d
          versionId = extractWorkingVersionId({ versions: { version: [v] } }) ?? versionId
          break
        }
      }
      // Prefer highest versionNumber entry if still scanning
      if (!lastModifiedDate && versions.length > 0) {
        lastModifiedDate = extractVersionLastModified({
          versions: { version: versions },
        })
        versionId =
          extractWorkingVersionId({ versions: { version: versions } }) ?? versionId
      }
    }
  }

  if (!lastModifiedDate) {
    throw new Error(
      `Could not read versions.version.lastModified for article ${articleId}. Reload and try again.`,
    )
  }

  rememberArticleLastModified(articleId, lastModifiedDate)
  return { lastModifiedDate, versionId }
}

function rememberMapped(article: ArticleDetail | ArticleSummary): void {
  rememberArticleLastModified(article.id, article.lastModifiedDate)
}

/** Map article payload and persist lastModified from version or article root. */
function mapDetailAndRemember(
  raw: unknown,
  folderIdFallback?: string,
): ArticleDetail {
  const detail = mapArticleDetail(raw, folderIdFallback)
  const fromRaw = extractVersionLastModified(raw)
  if (fromRaw) detail.lastModifiedDate = fromRaw
  const versionId = extractWorkingVersionId(raw)
  if (versionId) detail.versionId = versionId
  rememberMapped(detail)
  return detail
}

/** List/search rows — map only; do not overwrite the concurrency stamp. */
function mapSummaryOnly(
  raw: unknown,
  folderIdFallback?: string,
): ArticleSummary {
  return mapArticleSummary(raw, folderIdFallback)
}

/**
 * After a mutating call: use response body when present, otherwise GET the
 * article so the concurrency stamp always advances.
 */
async function detailFromResponseOrGet(
  auth: RequestAuth,
  articleId: string,
  language: string,
  data: unknown,
  folderIdFallback?: string,
): Promise<ArticleDetail> {
  if (data !== undefined && data !== null && data !== '') {
    const list = unwrapList(data, ['article'])
    const raw = list[0] ?? data
    // Empty `{}` / non-article payloads — fall through to GET
    if (raw && typeof raw === 'object' && ('id' in (raw as object) || 'article' in (raw as object) || 'versions' in (raw as object))) {
      return mapDetailAndRemember(raw, folderIdFallback)
    }
    if (list.length > 0) {
      return mapDetailAndRemember(list[0], folderIdFallback)
    }
  }
  return getArticle(auth, articleId, language)
}

export async function listArticlesInFolder(
  auth: RequestAuth,
  folderId: string,
  language = 'en-us',
): Promise<ArticleSummary[]> {
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article')}?folder=${encodeURIComponent(folderId)}&$attribute=all&${langParam(language)}`,
  )
  return unwrapList(data, ['article', 'articles']).map((a) =>
    mapSummaryOnly(a, folderId),
  )
}

export async function getArticle(
  auth: RequestAuth,
  articleId: string,
  language = 'en-us',
): Promise<ArticleDetail> {
  // GET /kb/article/{id} returns only published + available articles (404 for a
  // new or never-published draft). Fall back to the latest version, which
  // includes drafts and versions in review.
  let data: unknown
  try {
    data = await apiRequest(
      auth,
      `${wsPath(`kb/article/${articleId}`)}?$attribute=all&${langParam(language)}`,
    )
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 404) throw err
    return getLatestArticleVersion(auth, articleId, language)
  }
  const list = unwrapList(data, ['article'])
  return mapDetailAndRemember(list[0] ?? data)
}

/** GET /kb/article/{id}/latest — newest version, published or not. */
export async function getLatestArticleVersion(
  auth: RequestAuth,
  articleId: string,
  language = 'en-us',
): Promise<ArticleDetail> {
  const data = await apiRequest(
    auth,
    `${wsPath(`kb/article/${encodeURIComponent(articleId)}/latest`)}?$attribute=all&${langParam(language)}`,
  )
  const list = unwrapList(data, ['article', 'articles'])
  return mapDetailAndRemember(list[0] ?? data)
}

/** Code → numeric KB language id, cached per department (or 'global'). */
const kbLanguageIdCache = new Map<string, Map<string, string>>()

function languageIdMap(raws: unknown[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const raw of raws) {
    const r = (raw ?? {}) as Record<string, unknown>
    const id = r.id
    const code = typeof r.code === 'string' ? r.code : undefined
    if (code && (typeof id === 'number' || (typeof id === 'string' && id))) {
      map.set(code.toLowerCase(), String(id))
    }
  }
  return map
}

/**
 * Create Article requires a numeric `language.id` (code is rejected). Sources, in order:
 * 1. eGain's fixed code → id table (what the eGain KB console uses);
 * 2. the id from the user profile (`knownId`), for codes not in the table;
 * 3. for codes not in the table: GET /administration/helper/language/kblanguage, which
 *    requires exactly one of `department` (department NAME) or `space=global`.
 */
export async function resolveKbLanguageId(
  auth: RequestAuth,
  code: string,
  options: { knownId?: string; departmentName?: string } = {},
): Promise<string> {
  const fixed = kbLanguageIdForCode(code)
  if (fixed) return fixed
  if (options.knownId) return options.knownId

  const key = code.toLowerCase()
  const scope = options.departmentName
    ? `department=${encodeURIComponent(options.departmentName)}`
    : 'space=global'
  let map = kbLanguageIdCache.get(scope)
  if (!map) {
    try {
      const data = await apiRequest(
        auth,
        `${wsPath('administration/helper/language/kblanguage')}?${scope}`,
      )
      map = languageIdMap(unwrapList(data, ['kbLanguage', 'language', 'languages']))
      if (map.size > 0) kbLanguageIdCache.set(scope, map)
    } catch {
      map = new Map()
    }
  }
  const fromHelper = map.get(key)
  if (fromHelper) return fromHelper

  throw new Error(`Cannot create article: unknown KB language "${code}".`)
}

export async function createArticle(
  auth: RequestAuth,
  input: CreateArticleInput & { languageId?: string; departmentName?: string },
): Promise<ArticleDetail> {
  const language = input.language || 'en-us'
  const languageId = await resolveKbLanguageId(auth, language, {
    knownId: input.languageId,
    departmentName: input.departmentName,
  })

  let content = input.content
  if (input.templateId) {
    const template = await getArticleTemplate(auth, input.templateId, language)
    if (template.content) content = template.content
  }

  // POST /kb/article: folder.id + numeric language.id at the root; every
  // version field (name, content, articleType) under versions.version[0].
  // Omitting articleType makes the server default to "General".
  const version: Record<string, unknown> = {
    name: input.name,
    articleType: { name: input.articleType || 'General' },
  }
  if (content !== undefined) version.content = content
  if (input.description) version.description = input.description
  if (input.keywords) version.keywords = input.keywords
  if (input.summary) version.summary = input.summary

  const body = {
    folder: { id: input.folderId },
    language: { id: Number(languageId) },
    versions: { version: [version] },
  }
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article')}?$attribute=all`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  )
  const list = unwrapList(data, ['article'])
  const created = list[0] ?? data
  const detail = created ? mapDetailAndRemember(created, input.folderId) : undefined
  if (!detail?.id) {
    throw new Error('Article was created but the response had no article id.')
  }
  // The create response carries only summary attributes. A new article is an
  // unpublished draft, so read it via /latest (plain GET /kb/article/{id} 404s).
  return getLatestArticleVersion(auth, detail.id, language)
}

/** GET /kb/articleTemplate?articleType={id}&$lang= (both required). */
export async function listArticleTemplates(
  auth: RequestAuth,
  articleTypeId: string,
  language = 'en-us',
): Promise<ArticleTemplate[]> {
  const data = await apiRequest(
    auth,
    `${wsPath('kb/articleTemplate')}?articleType=${encodeURIComponent(articleTypeId)}&${langParam(language)}`,
  )
  if (!data) return []
  return unwrapList(data, ['articleTemplate', 'articleTemplates', 'template'])
    .map(mapArticleTemplate)
    .filter((t) => t.id)
}

export async function getArticleTemplate(
  auth: RequestAuth,
  templateId: string,
  language = 'en-us',
): Promise<ArticleTemplate> {
  const data = await apiRequest(
    auth,
    `${wsPath(`kb/articleTemplate/${encodeURIComponent(templateId)}`)}?$attribute=all&${langParam(language)}`,
  )
  const list = unwrapList(data, ['articleTemplate', 'articleTemplates', 'template'])
  return mapArticleTemplate(list[0] ?? data)
}

export async function editArticle(
  auth: RequestAuth,
  input: EditArticleInput,
): Promise<ArticleDetail> {
  const language = input.language || 'en-us'
  // Version being edited (checkout working copy when we hold the lock).
  const stamp = await fetchVersionConcurrencyStamp(auth, input.id, language)
  // Docs: PUT /ws/v20/kb/article — only documented optional fields under version.
  const body = {
    article: [
      {
        id: input.id,
        ...versionEditPayload(stamp, {
          name: input.name,
          content: input.content,
          description: input.description,
          keywords: input.keywords,
          summary: input.summary,
        }),
      },
    ],
  }
  if (import.meta.env.DEV) {
    console.info(
      '[editArticle] body=',
      JSON.stringify(body),
    )
  }
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article')}?$attribute=all&${langParam(language)}`,
    {
      method: 'PUT',
      body: JSON.stringify(body),
    },
  )
  return detailFromResponseOrGet(auth, input.id, language, data)
}

export async function deleteArticle(
  auth: RequestAuth,
  articleId: string,
  language = 'en-us',
): Promise<void> {
  await deleteArticles(auth, [articleId], language)
}

export async function deleteArticles(
  auth: RequestAuth,
  articleIds: string[],
  language = 'en-us',
): Promise<void> {
  if (articleIds.length === 0) return
  const ids = articleIds.map((id) => encodeURIComponent(id)).join(',')
  await apiRequest(
    auth,
    `${wsPath(`kb/article/${ids}`)}?${langParam(language)}`,
    { method: 'DELETE' },
  )
}

export async function moveArticles(
  auth: RequestAuth,
  articleIds: string[],
  destinationFolderId: string,
): Promise<void> {
  // Docs: POST /ws/v20/kb/article/{IDs}/move — IDs in path; destination folder in body only.
  if (articleIds.length === 0) return
  const ids = articleIds.map((id) => encodeURIComponent(id)).join(',')
  const body = {
    folder: { id: destinationFolderId },
  }
  await apiRequest(auth, wsPath(`kb/article/${ids}/move`), {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function copyArticle(
  auth: RequestAuth,
  articleId: string,
  destinationFolderId: string,
  language = 'en-us',
): Promise<ArticleDetail | void> {
  const body = {
    article: { id: articleId },
    folder: { id: destinationFolderId },
  }
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article/copy')}?$attribute=all&${langParam(language)}`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  )
  if (!data) return
  const list = unwrapList(data, ['article'])
  return mapDetailAndRemember(list[0] ?? data, destinationFolderId)
}

/**
 * Copy many articles into a folder.
 * `POST …/article/copy` is one-id-only, so N>1 uses the Composite API
 * (one round-trip per chunk) instead of serial browser calls.
 */
export async function copyArticles(
  auth: RequestAuth,
  articleIds: string[],
  destinationFolderId: string,
  language = 'en-us',
): Promise<ArticleDetail[]> {
  if (articleIds.length === 0) return []
  if (articleIds.length === 1) {
    const one = await copyArticle(
      auth,
      articleIds[0]!,
      destinationFolderId,
      language,
    )
    return one ? [one] : []
  }

  const results: ArticleDetail[] = []
  const copyUrl = absoluteCompositeUrl(
    auth,
    `kb/article/copy?$attribute=all&${langParam(language)}`,
  )

  for (const chunk of chunkArray(articleIds)) {
    const nested = chunk.map((id) => ({
      method: 'POST' as const,
      url: copyUrl,
      requestBodyText: JSON.stringify({
        article: { id },
        folder: { id: destinationFolderId },
      }),
    }))
    const compositeResults = await executeComposite(auth, nested)
    assertCompositeAllOk(compositeResults, 'Copy articles')
    for (const r of compositeResults) {
      if (!r.body) continue
      const list = unwrapList(r.body, ['article'])
      const detail = mapDetailAndRemember(list[0] ?? r.body, destinationFolderId)
      results.push(detail)
    }
  }
  return results
}

export async function checkoutArticle(
  auth: RequestAuth,
  articleId: string,
  _lastModifiedDate?: string,
  language = 'en-us',
): Promise<ArticleDetail> {
  // Docs: PUT /ws/v20/kb/article/{IDs}/checkout — empty body; $lang required.
  void _lastModifiedDate
  const data = await apiRequest(
    auth,
    `${wsPath(`kb/article/${encodeURIComponent(articleId)}/checkout`)}?$attribute=all&${langParam(language)}`,
    {
      method: 'PUT',
      skipJsonContentType: true,
    },
  )
  return detailFromResponseOrGet(auth, articleId, language, data)
}

export async function checkinArticle(
  auth: RequestAuth,
  articleId: string,
  _lastModifiedDate?: string,
  language = 'en-us',
): Promise<ArticleDetail> {
  void _lastModifiedDate
  const stamp = await fetchVersionConcurrencyStamp(auth, articleId, language)
  // Docs: PUT /ws/v20/kb/article/checkin — id + versions.version.lastModified only.
  const body = {
    article: [
      {
        id: articleId,
        ...versionConcurrencyOnly(stamp),
      },
    ],
  }
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article/checkin')}?$attribute=all&${langParam(language)}`,
    {
      method: 'PUT',
      body: JSON.stringify(body),
    },
  )
  return detailFromResponseOrGet(auth, articleId, language, data)
}

export async function publishArticle(
  auth: RequestAuth,
  articleId: string,
  _lastModifiedDate?: string,
  language = 'en-us',
): Promise<ArticleDetail> {
  void _lastModifiedDate
  const stamp = await fetchVersionConcurrencyStamp(auth, articleId, language)
  // Docs: PUT /ws/v20/kb/article/publish — id + versions.version.lastModified only.
  const body = {
    article: [
      {
        id: articleId,
        ...versionConcurrencyOnly(stamp),
      },
    ],
  }
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article/publish')}?$attribute=all&${langParam(language)}`,
    {
      method: 'PUT',
      body: JSON.stringify(body),
    },
  )
  return detailFromResponseOrGet(auth, articleId, language, data)
}

export async function getArticleVersions(
  auth: RequestAuth,
  articleId: string,
  language = 'en-us',
): Promise<ArticleVersion[]> {
  const data = await apiRequest(
    auth,
    `${wsPath(`kb/article/${articleId}/version`)}?$attribute=all&${langParam(language)}`,
  )
  const rawVersions = unwrapList(data, ['version', 'versions'])
  const date = extractVersionLastModified({ versions: { version: rawVersions } })
  if (date) rememberArticleLastModified(articleId, date)

  return rawVersions.map((v) => {
    const o = v as Record<string, unknown>
    const lastModifiedDate = extractVersionLastModified({
      versions: { version: [v] },
    })
    return {
      id: String(o.id ?? ''),
      versionNumber: (o.versionNumber as string | number) ?? o.id,
      createdDate:
        typeof o.created === 'object' && o.created
          ? String((o.created as { date?: string }).date ?? '')
          : (o.createdDate as string | undefined),
      createdBy:
        typeof o.createdBy === 'object' && o.createdBy
          ? String((o.createdBy as { name?: string }).name ?? '')
          : (o.createdBy as string | undefined),
      lastModifiedDate,
      isPublished: Boolean(o.isPublished ?? o.published),
      label: o.label as string | undefined,
    }
  })
}

export async function listArticleTypes(
  auth: RequestAuth,
  language = 'en-us',
): Promise<ArticleType[]> {
  // GET /kb/articleType?department={id}[&$lang] — `department` (numeric id) is
  // required; only `$lang` is optional. `$attribute` is rejected with a 400.
  const dept = auth.departmentId
  if (!dept) {
    throw new Error(
      'Cannot load article types: logged-in user has no home department id.',
    )
  }
  const data = await apiRequest(
    auth,
    `${wsPath('kb/articleType')}?department=${encodeURIComponent(dept)}&${langParam(language)}`,
  )
  return unwrapList(data, ['articleType', 'articleTypes']).map(mapArticleType)
}

export async function getArticleAttachments(
  auth: RequestAuth,
  articleId: string,
  language = 'en-us',
): Promise<AttachmentRef[]> {
  try {
    const data = await apiRequest(
      auth,
      `${wsPath('kb/attachment')}?article=${encodeURIComponent(articleId)}&$attribute=all&${langParam(language)}`,
    )
    return unwrapList(data, ['attachment', 'attachments']).map((a) => {
      const o = a as Record<string, unknown>
      return {
        id: String(o.id ?? ''),
        name: String(o.name ?? o.fileName ?? 'attachment'),
        size: Number(o.size) || undefined,
        contentType: (o.contentType as string) || undefined,
        createdDate:
          typeof o.created === 'object' && o.created
            ? String((o.created as { date?: string }).date ?? '')
            : (o.createdDate as string | undefined),
      }
    })
  } catch {
    // Attachments may be embedded on the article resource
    const article = await getArticle(auth, articleId, language)
    return article.attachments ?? []
  }
}

export async function getArticleNotes(
  auth: RequestAuth,
  articleId: string,
  language = 'en-us',
): Promise<string> {
  const article = await getArticle(auth, articleId, language)
  return article.notes ?? ''
}

export async function searchArticles(
  auth: RequestAuth,
  query: string,
  language = 'en-us',
): Promise<ArticleSummary[]> {
  const data = await apiRequest(
    auth,
    `${wsPath('kb/article')}?$attribute=all&${langParam(language)}&name=*${encodeURIComponent(query)}*`,
  )
  return unwrapList(data, ['article', 'articles']).map((a) => mapSummaryOnly(a))
}
