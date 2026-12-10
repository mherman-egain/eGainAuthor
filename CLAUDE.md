# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

eGain Author is a Vite + React 19 + TypeScript SPA for authoring eGain Knowledge Base content (folder tree, TinyMCE article editor, checkout/check-in/publish, properties) against the eGain Knowledge Authoring REST APIs (v20) using password-session auth (`X-egain-session`). `README.md` is the detailed reference (architecture, auth flows, API details, deploy); `docs/` holds the endpoint catalog (`API_BRIEF.md`, `AUTHORING_ENDPOINTS.md`, `api-endpoints.json`).

## Commands

```bash
npm install        # postinstall copies TinyMCE into public/tinymce (gitignored) — required for the editor
npm run dev        # Vite dev server on :5173, includes the /api-proxy middleware
npm run build      # tsc -b && vite build → dist/ (this is the type check)
npm run lint       # oxlint (config: .oxlintrc.json)
npm run preview    # serve the production build (also has /api-proxy)
npx tsx scripts/assert-user-payload.mts   # ad-hoc assertion for user-profile → departmentId mapping
```

There is no test framework. Verify changes with `npm run build` + `npm run lint`, and exercise UI via **Enter Demo Mode** on the login screen (in-memory data, no network) or `VITE_FORCE_DEMO=true`.

Path alias: `@/*` → `src/*`.

## Architecture

Request flow: `UI action → navigate(deep link) → ConsolePage URL-sync effect → consoleStore.selectFolder/selectArticle → ApiClient → http.ts → eGain → mappers.ts → consoleStore → React`.

- **`src/api/client.ts`** — `ApiClient` interface is the single API surface used by stores/components. Two implementations: live (`createLiveClient` wrapping `auth.ts`, `folders.ts`, `articles.ts`, `composite.ts`) and demo (`createDemoClient` in `src/api/demo/`). Obtain it via `sessionStore.getClient()`.
- **`src/api/http.ts`** — URL resolution (`/api-proxy` in dev vs direct tenant/`VITE_API_PROXY_BASE` in prod), headers, error mapping, `normalizeWsVersion` (rewrites documented `/ws/v12/` paths to the configured version; leave `/ws/v19/` alone), and session-expiry detection → `notifySessionExpired`.
- **`src/api/mappers.ts`** — normalizes eGain's polymorphic JSON (nested wrappers, pagination hints) into types in `src/types/index.ts`.
- **`src/api/articleStamp.ts`** — caches `lastModified` for optimistic concurrency on checkout/check-in/publish/edit.
- **Stores (Zustand)** — `sessionStore` (auth, department, client, hydrate/login/logout), `consoleStore` (folders, articles, selection, clipboard, drafts/dirty, autosave, prefs), `toastStore`.
- **`vite.config.ts` `egainProxyPlugin`** — dev/preview-only proxy: forwards `/api-proxy/...` to the tenant named in the `X-Target-Server` header, prepends context root, exposes `X-egain-session`. Does not exist in production.
- **Routing** (`src/App.tsx`, builders in `src/utils/deepLinks.ts`): `/login`, `/`, `/folder/:folderId`, `/folder/:folderId/article/:articleId`, `/mywork/:queue[/article/:articleId]`, `/lists[/:listId[/article/:articleId]]`. All three sections share `WorkspaceLayout` (header section menu, editor, properties). `main.tsx` uses HashRouter when `BASE_URL !== '/'` (S3 subdirectory deploy), else BrowserRouter.
- **Auth return paths** (`src/utils/authReturn.ts`): logged-out deep links and session expiry (`SessionExpiryBridge` in `App.tsx`) redirect to `/login?next=…`; manual logout uses `beginSuppressReturnPath()` so no `next` is attached.

## Invariants to preserve

1. **URL is the source of truth for selection.** Opening a folder/article must `navigate(folderPath(...) | articlePath(...))`; don't call `selectFolder`/`selectArticle` alone for navigation.
2. **Extend `ApiClient` in both live and demo implementations** so Demo Mode keeps working.
3. **Folders:** Shared tree only (Personal never shown; Shared's children are the roots). Lazy-load with `$level=1&$pagesize=75` paging — never `$level=-1` (504s on large trees).
4. **Department id** always comes from the user profile (`departments.department[]` where `home=yes`), never env.
5. **Checkout gate:** no content/property mutation unless the article is checked out by the current user.
6. **Editor:** TinyMCE is self-hosted (`licenseKey="gpl"`) and uncontrolled after mount; `acceptEditorBaseline` adopts TinyMCE-normalized HTML so freshly opened articles aren't falsely dirty. Autosave fires after 5s idle when dirty + editable.
7. **Bulk ops:** use native multi-id APIs for move/delete; use Composite (`POST /ws/v20/composite`, chunks of 25) only for multi-article copy / independent calls.
8. **Production has no `/api-proxy`.** CI builds with `VITE_API_DIRECT=true` (browser calls tenant directly; tenant must allow CORS) unless `VITE_API_PROXY_BASE` is set. Don't add features that depend on the Vite middleware.
9. **Persistence** goes through `src/utils/storage.ts` (`egain-author:` localStorage prefix; `loadUiPrefs`/`saveUiPrefs` for UI prefs).
10. Keep `README.md` in sync when routes, auth, or deploy paths change.

## Deployment

Push to `main` triggers `.github/workflows/deploy-s3.yml` (Node 22, base path `/demo/mherman/author/`, S3 + optional CloudFront invalidation). Only commit/push when the user asks.
