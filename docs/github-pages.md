# GitHub Pages frontend

Related task: [#33](https://github.com/Utsav-Gowda/Rec-Center-Radar/issues/33).

```text
https://utsav-gowda.github.io/Rec-Center-Radar/
    → https://rec-center-radar-api.onrender.com/api/…
    → MongoDB Atlas (credentials stored only on Render)
```

Pages serves the built React bundle. Render runs the Express API, which connects
to Atlas; see [shared-backend.md](shared-backend.md).

The app changes views with React state, not URL routes, so Pages needs no route
fallback. If future work adds URL routing, use a hash router or a tested
deep-link fallback, because Pages has no Express-style rewrites.

## What CI does

[ci.yml](../.github/workflows/ci.yml) runs on every PR to `main` and every push to
`main`, on Node 24:

1. `npm ci` for both packages, then server tests, client unit tests, and the
   full-stack integration test. Tests use a disposable MongoDB, so CI needs no
   Atlas connection string or Render secret.
2. A production build with `PAGES_BASE_PATH=/Rec-Center-Radar/` and
   `VITE_API_BASE_URL` set to the Render origin. It uses the repository Actions
   variable `VITE_API_BASE_URL` if one is set, and
   `https://rec-center-radar-api.onrender.com` otherwise.
3. On a `main` push only, uploads `client/dist` and deploys it to Pages through
   the `github-pages` environment. PRs run the same build without publishing.

All frontend API calls go through `client/src/api.js`, which prefixes
`VITE_API_BASE_URL`. `API_PROXY_TARGET` only affects local Vite servers and has no
effect on the published site.

## One-time settings

Check these when setting up a new copy of the repository, or if deployment fails.

1. **Settings → Pages → Build and deployment → Source** is **GitHub Actions**. Don't
   pick a branch folder or add a starter workflow; `ci.yml` is the workflow.
2. If the repository restricts Actions, allow `actions/checkout`,
   `actions/setup-node`, `actions/configure-pages`,
   `actions/upload-pages-artifact`, and `actions/deploy-pages`. If the
   `github-pages` environment restricts branches, allow `main`.
3. On Render, `CLIENT_ORIGIN` includes `https://utsav-gowda.github.io`, with no
   `/Rec-Center-Radar/` path and no trailing slash. The browser calls Render
   directly from Pages, so without this every API request fails CORS, including
   the `Authorization` preflight for signed-in requests. A local Vite proxy hides
   this problem, so test it on the deployed site.

No GitHub secrets are needed. If the API moves, set the repository **Actions
variable** `VITE_API_BASE_URL` to the new HTTPS origin, without `/api`, and re-run
the workflow. The value is public in the bundle: never put a connection string,
password, or key in any `VITE_` variable.

## Check a deployment

Pages and Render deploy independently. After a merge, wait for the CI run's
deploy job and for Render to show the same commit live.

1. Open [/api/health](https://rec-center-radar-api.onrender.com/api/health):
   `status: ok`, `database: connected`.
2. Open the [frontend](https://utsav-gowda.github.io/Rec-Center-Radar/), reload, and
   confirm the page and the Floor 4 plan load.
3. Sign in through the simulated Pitt Passport, search by name, workout type, and
   muscle group, and open a machine on the map.
4. As an employee, change a machine's condition. In a second browser, watch the
   change appear within about 5 seconds; the equipment list polls every 4 seconds
   while visible.
5. Sign out and confirm you're back at the sign-in page.

| Symptom | Check |
|---------|-------|
| Requests go to `github.io/api` | The build lacked `VITE_API_BASE_URL`. Re-run CI; a static site has no proxy. |
| Browser reports a CORS error | Render `CLIENT_ORIGIN` must include `https://utsav-gowda.github.io`, and that environment change must be deployed. |
| Sign-in returns 404 | Render is running a commit from before US6 (#41). Check its live commit. |
| No employee tools after sign-in | Render needs `DEMO_EMPLOYEE_MODE=true`, or sign in as a username in `EMPLOYEE_USERNAMES`. |
| First request is slow | Render free services sleep when idle and take about a minute to wake. |

## Preview the production build locally

From the repository root (macOS/Linux):

```bash
VITE_API_BASE_URL=https://rec-center-radar-api.onrender.com PAGES_BASE_PATH=/Rec-Center-Radar/ npm run build --prefix client
PAGES_BASE_PATH=/Rec-Center-Radar/ npm run preview --prefix client -- --host 127.0.0.1 --port 5174 --strictPort
```

Open `http://127.0.0.1:5174/Rec-Center-Radar/`. This build calls Render directly,
so it exercises CORS; `http://127.0.0.1:5174` is in the Render `CLIENT_ORIGIN`
list. For everyday development, leave `VITE_API_BASE_URL` empty and use
`API_PROXY_TARGET`.

Floor plans live in `client/public/floorplans/` and are stored as paths such as
`/floorplans/floor-4.svg`; the frontend adds the Pages base path. Fully qualified
image URLs keep their own host.

References: [Vite static deployment](https://vite.dev/guide/static-deploy.html),
[Vite environment variables](https://vite.dev/guide/env-and-mode.html),
[GitHub Pages custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
