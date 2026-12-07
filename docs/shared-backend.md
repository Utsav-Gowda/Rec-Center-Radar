# Shared Render API and Atlas database

The live API is the Render web service **Rec-Center-Radar-api** at
`https://rec-center-radar-api.onrender.com`. It reads and writes the shared
MongoDB Atlas demo database. The live frontend on GitHub Pages and any teammate
running the client with `API_PROXY_TARGET` pointed at Render all use this API.

```text
Pages site, or local Vite proxy → Render (Express API) → Atlas (shared demo database)
```

Related tasks: [#32](https://github.com/Utsav-Gowda/Rec-Center-Radar/issues/32)
(Render) and [#33](https://github.com/Utsav-Gowda/Rec-Center-Radar/issues/33) (Pages).

## Check what Render is running

Render deploys `main`, separately from Pages. After a merge, wait for both. Then:

| URL | Expect |
|-----|--------|
| `/api/health` | HTTP 200, `"status": "ok"`, `"database": "connected"` |
| `/api/auth/config` | JSON with `"provider": "mock-pitt-passport"`. A 404 means Render is running code from before US6 (#41). |
| `/api/equipment` | The shared catalog |

If a route that exists on `main` returns 404 or 501, open the service's **Events**
page in Render and check which commit is live.

## Render service settings

Use these values for the existing service, or for a replacement created with
**New → Web Service**:

| Setting | Value |
|---------|-------|
| Repository | `Utsav-Gowda/Rec-Center-Radar` |
| Branch | `main` |
| Language | Node |
| Root directory | `server` |
| Build command | `npm ci --omit=dev` |
| Start command | `npm start` |
| Health check path | `/api/health` |
| Region | Close to the Atlas cluster |
| Auto-deploy | **On Commit**, or **After CI Checks Pass** (CI runs on `main` pushes) |

Render's build and start commands never run a data script.

## Environment

On the service's **Environment** page:

| Variable | Value |
|----------|-------|
| `MONGODB_URI` | Atlas connection string with the explicit shared demo database name in the path. **Secret.** |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `24` |
| `CLIENT_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,https://utsav-gowda.github.io` |
| `MOCK_PASSPORT_PASSWORD` | The demo password the sign-in page shows, e.g. `pittdemo` |
| `EMPLOYEE_USERNAMES` | Usernames that always get employee tools, e.g. `emp100` |
| `DEMO_EMPLOYEE_MODE` | `true` to let any signed-in visitor turn on employee tools for the class demo |

Keep `MONGODB_URI` in Render's environment only, never in Git, chat, client files,
or any `VITE_` variable. Render supplies `PORT`.

Both `EMPLOYEE_USERNAMES` and `DEMO_EMPLOYEE_MODE` give demo access, not real
employee authorization: the simulated Pitt Passport lets anyone sign in as any
username. See [sign-in.md](sign-in.md).

## Atlas network access

Render connects from its own outbound IP ranges, not from your laptop. Open the
service's **Connect → Outbound** tab, copy **all** the ranges, and add them to the
Atlas project's **Network Access** list. Then redeploy and check `/api/health`.

References: [Render outbound IPs](https://render.com/docs/outbound-ip-addresses),
[Render environment variables](https://render.com/docs/configure-environment-variables),
[Render monorepo support](https://render.com/docs/monorepo-support).

## Run a local frontend against Render

```bash
npm ci --prefix client
API_PROXY_TARGET=https://rec-center-radar-api.onrender.com npm run dev --prefix client
```

Or set `API_PROXY_TARGET` in `client/.env.local` (copied from
`client/.env.example`) and run `npm run dev --prefix client`. Use the origin
without `/api`, and restart Vite after changing it. Frontend-only work needs no
Atlas credentials or IP allowlisting, because Vite forwards `/api` to Render
from your machine.

To run it next to another frontend already on port 5173:

```bash
API_PROXY_TARGET=https://rec-center-radar-api.onrender.com npm run dev --prefix client -- --host 127.0.0.1 --port 5174 --strictPort
```

Changes you make this way go to the shared demo database.

## Check that data is shared

On one machine, register a uniquely named machine as an employee. On a second
machine, search for it. It appears without a manual refresh, because the equipment
list polls the API every 4 seconds while the tab is visible; **Refresh equipment**
fetches immediately. This confirms both clients share the API and database. It is
polling, not a live push.

## Render free tier

Free services sleep when idle and take about a minute to wake. Requests during a
cold start miss the 1.5-second search target. See
[Render free instances](https://render.com/docs/free#spinning-down-on-idle).
