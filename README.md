# Rec-Center Radar

**Repository:** https://github.com/Utsav-Gowda/Rec-Center-Radar
**Live frontend:** https://utsav-gowda.github.io/Rec-Center-Radar/
**Live API health check:** https://rec-center-radar-api.onrender.com/api/health

Team **Gooogle**, CS 1530. Rec-Center Radar is a zero-install web app that helps
Pitt students and staff find gym equipment in the Pitt Rec Center. Users search
for a machine, see where it is on the floor map, and check whether it is
mechanically working. Gym employees register equipment and update its condition.

This README describes what is on `main`. Older sprint notes in issues and closed
PRs may no longer match the code.

- [What works](#what-works)
- [Technology stack](#technology-stack)
- [Folder structure](#folder-structure)
- [Prerequisites](#prerequisites)
- [Option A: frontend only, against the shared Render API](#option-a-frontend-only-against-the-shared-render-api)
- [Option B: run the API locally against your own Atlas database](#option-b-run-the-api-locally-against-your-own-atlas-database)
- [Environment variables](#environment-variables)
- [Data scripts and what they change](#data-scripts-and-what-they-change)
- [Commands](#commands)
- [Testing and CI](#testing-and-ci)
- [API routes](#api-routes)
- [Hosting](#hosting)
- [Known limitations](#known-limitations)
- [Further documentation](#further-documentation)
- [Team and contributions](#team-and-contributions)
- [GenAI use](#genai-use)

## What works

| Feature | Story | Where to read more |
|---------|-------|--------------------|
| Search by machine name, workout type, or muscle group | US1 | [equipment-search.md](docs/equipment-search.md) |
| Filter by floor, room, category, and operational condition, with removable chips and **Clear All** | US3 | [Filter equipment](#filter-equipment-us3) below |
| Floor 4 map: **Show on map** opens the machine's floor, outlines its footprint, and supports zoom | US2 | [floor-map.md](docs/floor-map.md) |
| Condition badges, with staff verification time and notes for machines that are not operational | US4 | [Condition and status updates](#condition-and-status-updates-us4-us5) below |
| Employees update a machine's condition and maintenance note | US5 | [Condition and status updates](#condition-and-status-updates-us4-us5) below |
| Employees register new equipment with a floor, room, and map position | US7 | [equipment-registration.md](docs/equipment-registration.md) |
| Simulated Pitt Passport sign-in, sign-out, and employee-only tools | US6 | [sign-in.md](docs/sign-in.md) |

### Sign-in (US6, simulated)

Every visitor signs in before using the app. **Sign in with Pitt Passport** opens
a page that imitates Pitt Passport and is labeled **Simulated**. It accepts any
Pitt-style username (letters then digits, such as `abc123`) with the shared demo
password shown on the page. It is not connected to Pitt's real single sign-on
service, and nobody should type a real Pitt password into it.

After signing in, employee tools appear only for usernames listed in
`EMPLOYEE_USERNAMES`, or for a user who turns on **Demo employee mode** while the
server has `DEMO_EMPLOYEE_MODE=true`. Because the simulated page lets anyone sign
in as any username, this is demo access, not real employee authorization. The
server checks the session on every employee request and records the signed-in
username on registrations and status changes. **Sign out** deletes the session
on the server.

### Filter equipment (US3)

Under **Filter equipment**, choose any combination of **Floor**, **Room**,
**Category**, and **Operational condition**. Filters combine with each other and
with the search box. Choosing a floor limits the room list to that floor. The
API accepts the same values as `floor`, `room`, `category`, and `status` query
parameters on `GET /api/equipment` and returns HTTP 400 for invalid values.

### Condition and status updates (US4, US5)

Each machine shows `Operational`, `Under Maintenance`, or `Out of Order`. This is
the mechanical condition last verified by staff, not live occupancy. Machines that
are not operational also show when staff last verified them and any staff note.

Employees use **Update equipment mechanical condition** to change a machine's
condition and note. The API updates the machine, sets `lastVerifiedAt`, and
writes a `StatusUpdate` audit record with the employee's username.

Other users see the change by polling, not by a live push. While the browser tab
is visible, the equipment list re-requests the current search and filter results
every 4 seconds, so a change usually appears within about 5 seconds. Polling
pauses while the tab is hidden. The floor map shows the latest data for machines
the list has loaded; **Refresh map** reloads the whole floor catalog. There are no
WebSockets.

## Technology stack

Rec-Center Radar uses the **MERN** stack: MongoDB, Express, React, and Node.js.

| Layer | Technology | Version (from `package.json`) |
|-------|------------|-------------------------------|
| Frontend | React + Vite | React 18.3, Vite 5.4 |
| Backend | Node.js + Express | Express 5.3 |
| Database | MongoDB Atlas + Mongoose | Mongoose 9.12 |
| Configuration | dotenv | dotenv 18.0 |
| Tests | Node test runner, Vitest, Testing Library, mongodb-memory-server | |

### Design justifications

- **One language end to end.** React, Express, and Node.js all use JavaScript, so
  any team member can work on any subsystem, and the JSON the API returns matches
  the objects the client renders.
- **MongoDB instead of PostgreSQL.** Our original plan named PostgreSQL. We
  switched because our data is document shaped: a floor owns its rooms, so rooms
  are embedded in each `Floor` document, and equipment records vary by machine.
- **Mongoose.** Adds validation MongoDB lacks on its own: required fields, allowed
  status values, and a check that a machine's room belongs to its floor.
- **Express.** Each subsystem has its own router file, so the code layout matches
  our subsystem decomposition and teammates can work in parallel.
- **React and Vite.** Component-based UI with a fast dev server. Vite's proxy lets
  local development reach any API without CORS setup.
- **Separate history collections.** Current status lives on the `Equipment`
  document for fast reads. Every change is also written to `StatusUpdate` or
  `Relocation`, so history is kept without slowing down search.

## Folder structure

```text
Rec-Center-Radar/
├── .github/workflows/ci.yml   # Tests every PR and main push; deploys Pages from main
├── client/                    # React frontend (Vite)
│   ├── .env.example           # Template for client/.env.local
│   ├── public/floorplans/     # floor-4.svg, the Floor 4 plan
│   ├── src/
│   │   ├── App.jsx            # Sign-in gate, employee tools, portal, and map
│   │   ├── api.js             # Builds API URLs from VITE_API_BASE_URL
│   │   ├── auth.js            # Session token and sign-in API calls
│   │   ├── index.css, styles/tokens.css
│   │   └── components/
│   │       ├── SignIn/                    # Landing page and simulated Pitt Passport page (US6)
│   │       ├── PittCommunityMemberUI/
│   │       │   ├── EquipmentPortal/       # Search, filters, results, status badges, floor map
│   │       │   └── ReportPortal/          # Placeholder only
│   │       └── GymEmployeeUI/             # Register equipment (US7), update status (US5)
│   ├── test/                  # Proxy tests and full-stack integration test
│   └── vite.config.js         # Dev proxy and Pages base path
├── server/                    # Express API
│   ├── .env.example           # Template for server/.env
│   ├── server.js              # Entry point: loads .env, connects to MongoDB, mounts routers
│   ├── src/
│   │   ├── auth/              # Simulated Pitt Passport checks and sessions (US6)
│   │   ├── config/db.js       # MongoDB connection
│   │   ├── data/              # Seed data and data scripts (see below)
│   │   ├── middleware/        # requireSession, requireEmployee
│   │   ├── models/            # Floor, Equipment, StatusUpdate, Relocation, Session
│   │   ├── routes/            # equipment, floors, auth, reports, announcements
│   │   └── utils/
│   └── test/                  # API tests against a disposable MongoDB
├── docs/                      # Topic documentation and diagram drafts
└── user-stories.md            # User stories and epics
```

## Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| [Node.js](https://nodejs.org/) | **24.x recommended** (CI uses 24); minimum 20.19.0 | Mongoose 9 needs Node 20.19.0 or newer. Node 18 does not work. |
| npm | 10 or newer (bundled with Node) | The lockfiles are version 3 |
| Git | Any recent version | |
| MongoDB Atlas account | Only for Option B | Frontend-only work needs no database access |

```bash
node -v   # v24.x recommended
npm -v
```

## Option A: frontend only, against the shared Render API

Use this when you are working on the React app. You need no database
credentials and no Atlas IP access.

```bash
git clone https://github.com/Utsav-Gowda/Rec-Center-Radar.git
cd Rec-Center-Radar
npm ci --prefix client
cp client/.env.example client/.env.local
```

In `client/.env.local`, set:

```bash
API_PROXY_TARGET=https://rec-center-radar-api.onrender.com
```

Use the origin only; don't add `/api`. Then start the client:

```bash
npm run dev --prefix client
```

Open http://localhost:5173 and sign in with any username like `abc123` and the
password shown on the sign-in page.

Things to know:

- You are reading and writing the **shared** demo database. Anything you register
  or change is visible to the whole team.
- The Render free tier sleeps when idle. The first request can take about a
  minute.
- If sign-in fails with a "not found" error, Render may be running an older
  commit than `main`. Check https://rec-center-radar-api.onrender.com/api/auth/config;
  it should return JSON. See [shared-backend.md](docs/shared-backend.md).
- Your laptop doesn't call Render directly. Vite forwards `/api` requests to
  `API_PROXY_TARGET`, so you don't need any CORS configuration.

## Option B: run the API locally against your own Atlas database

Use this when you are changing the server. Point it at a **dedicated development
database**, never at the shared demo database the live site uses.

### 1. Install

```bash
git clone https://github.com/Utsav-Gowda/Rec-Center-Radar.git
cd Rec-Center-Radar
npm ci --prefix server
npm ci --prefix client
```

### 2. Prepare Atlas

1. In MongoDB Atlas, use a cluster you can manage (the free tier works) and
   create a database user under **Database Access**.
2. Under **Network Access**, add your current IP address. Without this, the server
   times out after 10 seconds with a connection error. Your IP can change when
   you switch networks, so re-add it if the server stops connecting.
3. Under **Connect → Drivers**, copy the connection string.

### 3. Create `server/.env`

```bash
cp server/.env.example server/.env
```

Set `MONGODB_URI` to your connection string **with an explicit database name**
after the host and before the `?`:

```text
mongodb+srv://<user>:<password>@<cluster-host>/rec-center-radar-dev?retryWrites=true&w=majority
```

The server reads the database name only from this path. If you leave it out,
MongoDB silently uses a database called `test`. Pick a name that is yours alone,
like `rec-center-radar-dev-<yourname>`. On startup the server prints the database
it connected to; check it before seeding.

The other values in the template work as they are for local development. See
[Environment variables](#environment-variables).

### 4. Load the Floor 4 data

```bash
npm run seed --prefix server
```

This adds Floor 4 and its 78 machines to your empty database. See
[Data scripts](#data-scripts-and-what-they-change) before running it against any
database other people use.

### 5. Start the API and the client

In one terminal, from the repository root:

```bash
npm start --prefix server
```

You should see:

```text
MongoDB Atlas connected: <host> / database "rec-center-radar-dev"
Rec Center Radar API listening on port 5000
```

In a second terminal:

```bash
npm run dev --prefix client
```

Open http://localhost:5173. With no `client/.env.local`, Vite forwards `/api` to
`http://localhost:5000`. Sign in as `emp100` (listed in `EMPLOYEE_USERNAMES` in
the template) to see employee tools, or as `abc123` to see the community member
view. The password is `pittdemo` unless you changed `MOCK_PASSPORT_PASSWORD`.

If you see `MONGODB_URI is not set`, `server/.env` is missing. If port 5000 is
taken, set `PORT=5001` in `server/.env` and `API_PROXY_TARGET=http://localhost:5001`
in `client/.env.local`.

## Environment variables

Each package has a template. Copy it and never commit the copy; `.gitignore`
ignores every `.env` file except the templates.

### `server/.env` (from `server/.env.example`)

| Variable | Required | Template value | Purpose |
|----------|----------|----------------|---------|
| `MONGODB_URI` | Yes | empty | Atlas connection string, including the database name. **Secret.** |
| `PORT` | No | `5000` | Local port. Render supplies its own. |
| `CLIENT_ORIGIN` | No | `http://localhost:5173` | Comma-separated browser origins allowed by CORS. Render adds `https://utsav-gowda.github.io`. |
| `MOCK_PASSPORT_PASSWORD` | No | `pittdemo` | Shared password for the simulated Pitt Passport. Shown on the sign-in page, so it isn't a secret. |
| `EMPLOYEE_USERNAMES` | No | `emp100` | Comma-separated usernames that always get employee tools. |
| `DEMO_EMPLOYEE_MODE` | No | `false` | When `true`, any signed-in user can turn on employee tools for their own session. |

### `client/.env.local` (from `client/.env.example`)

| Variable | Template value | Purpose |
|----------|----------------|---------|
| `API_PROXY_TARGET` | `http://localhost:5000` | Where the **Vite dev server** forwards `/api` during `npm run dev` and `npm run preview`. |
| `VITE_API_BASE_URL` | empty | API origin **built into the JavaScript bundle**. Leave empty locally. |
| `PAGES_BASE_PATH` | `/` | Base path of the built site. CI sets `/Rec-Center-Radar/` for Pages. |

**`API_PROXY_TARGET` versus `VITE_API_BASE_URL`.** `API_PROXY_TARGET` stays inside
Vite on your machine: the browser calls `localhost:5173/api`, and Vite forwards
the request. It never reaches the browser and has no effect on a deployed site.
`VITE_API_BASE_URL` is compiled into the public bundle, so the browser calls that
origin directly and the API must allow the page's origin in `CLIENT_ORIGIN`. CI
sets it to the Render origin when building for GitHub Pages, because a static site
has no proxy. Anything in a `VITE_` variable is public: never put a connection
string, password, or key in one. Both values are origins only, without `/api`.

The repository contains no real secrets. Get the shared demo `MONGODB_URI` from
the Render service's **Environment** page if you have access, not from Git or chat.

## Data scripts and what they change

All scripts run from `server/` and use `MONGODB_URI` from `server/.env`. Check
which database it points at first.

| Command | What it does |
|---------|--------------|
| `npm run seed` | Creates Floor 4 if missing and adds any of the 78 seeded Floor 4 machines that are missing. Does not delete anything. |
| `npm run seed:floor4` | Runs the same Floor 4 step as `npm run seed`. |
| `node src/data/archiveSampleFloors.js` | One-time migration preview: reports what it would archive. Add `--apply` to run it. |

**Use `npm run seed` for an initial data load, not as a migration.** It decides
what is missing by matching machine names among the seeded (`registeredBy: 'seed'`)
Floor 4 records. Existing machines keep their IDs, conditions, notes, and history.
Re-running it is not neutral on a database staff have edited, though:

- A seeded machine that staff deleted comes back.
- A seeded machine that staff renamed comes back under its original name, next to
  the renamed one.
- Floor 4's name and floor-plan path are reset to the seed values, and any seed
  rooms that are missing are added back.

So run it once on a new database, and don't re-run it on the shared demo database
without checking with the team. It does not version itself, so it can't replace a
proper migration when the seed data changes.

Before PR #47, `npm run seed` cleared the whole catalog and `seed:floor4` deleted
and recreated seeded Floor 4 machines, which reset staff edits and broke audit
references. Notes written before #47 merged on December 1, 2026 may still
describe that behavior.

`archiveSampleFloors.js` moved the original sample Floors 1 and 2, their machines,
and their history into backup collections prefixed `floor4-directory-v1_`, in one
transaction. It records completion, so a second run does nothing. The shared Atlas
database has already had this migration, and a new database never needs it.
`seedEquipment.js` (the 8-machine sample catalog) is now only a test fixture.

## Commands

Run from the repository root.

| Command | What it does |
|---------|--------------|
| `npm ci --prefix server` | Install server dependencies from the lockfile |
| `npm ci --prefix client` | Install client dependencies from the lockfile |
| `npm start --prefix server` | Start the API |
| `npm run dev --prefix server` | Start the API and restart on file changes |
| `npm run seed --prefix server` | Load Floor 4 data (see above) |
| `npm test --prefix server` | API tests on a disposable in-memory MongoDB |
| `npm run dev --prefix client` | Start the Vite dev server on port 5173 |
| `npm test --prefix client` | Client unit tests |
| `npm run test:integration --prefix client` | React → HTTP API → MongoDB tests (needs both packages installed) |
| `npm run build --prefix client` | Build the production bundle into `client/dist/` |
| `npm run preview --prefix client` | Serve the built bundle locally |

## Testing and CI

Tests never touch Atlas. Server and integration tests start their own disposable
MongoDB through `mongodb-memory-server`, which downloads a MongoDB binary the first
time. Run all three suites and the build before opening a PR:

```bash
npm test --prefix server
npm test --prefix client
npm run test:integration --prefix client
npm run build --prefix client
```

[`ci.yml`](.github/workflows/ci.yml) runs the same steps on Node 24 for every PR
to `main` and every push to `main`. A push to `main` that passes also deploys the
frontend to GitHub Pages.

Fresh-clone verification: TODO: link the evidence from
[#44](https://github.com/Utsav-Gowda/Rec-Center-Radar/issues/44) once it exists.

## API routes

| Route | Access | Behavior |
|-------|--------|----------|
| `GET /api/health` | Public | API and database status |
| `GET /api/equipment` | Public | Equipment with resolved floor and room. Optional `q`, `floor`, `room`, `category`, `status`. |
| `POST /api/equipment` | Employee | Register equipment (US7) |
| `PATCH /api/equipment/:id/status` | Employee | Update condition and note (US5) |
| `GET /api/floors` | Public | Floors and their rooms |
| `GET /api/auth/config` | Public | Sign-in page settings: provider, demo password, whether demo employee mode is on |
| `POST /api/auth/passport` | Public | Simulated Pitt Passport sign-in. Returns a session token, or 401. |
| `GET /api/auth/session` | Signed in | The current user |
| `PUT /api/auth/session/employee-mode` | Signed in | Turn demo employee mode on or off for this session |
| `POST /api/auth/logout` | Public | End the session |
| `GET /api/auth/demo` | Public | Whether demo employee mode is enabled |
| `/api/reports`, `/api/announcements` | | Placeholders that return HTTP 501 |

"Employee" means a valid `Authorization: Bearer <token>` session that the server
treats as an employee. No session returns 401; a non-employee returns 403. The
equipment and floor reads stay public on the API, but the client shows them only
after sign-in.

## Hosting

```text
Browser → GitHub Pages (React build) → Render (Express API) → MongoDB Atlas
```

- **Frontend:** GitHub Pages, deployed by CI after each passing push to `main`.
- **API:** the Render web service `Rec-Center-Radar-api`, built from `server/` on
  `main`. Render deploys separately from Pages, so check both have finished before
  testing a new feature on the live site.
- **Database:** MongoDB Atlas. Render's outbound IP ranges must be on the Atlas
  access list.

Render settings, environment, and Atlas networking: [shared-backend.md](docs/shared-backend.md).
Pages settings and troubleshooting: [github-pages.md](docs/github-pages.md).

## Known limitations

- **No real Pitt Passport.** Sign-in is simulated. Anyone can sign in as any
  username with the shared demo password, including a designated employee
  username. See [Moving to real Pitt Passport](docs/sign-in.md#moving-to-real-pitt-passport).
- **Polling, not live push.** Status changes appear within about 5 seconds while
  the tab is visible. There are no WebSockets.
- **Only Floor 4 is mapped.** It is the only floor with a floor plan and machine
  footprints.
- **Not implemented:** the Report Portal, reports and announcements APIs, and
  equipment relocation. The `Relocation` model exists but nothing writes to it yet.
- **Render free tier.** The API sleeps when idle, so the first request after a
  pause can take about a minute and misses the 1.5-second search target.

## Further documentation

| Document | Covers |
|----------|--------|
| [docs/equipment-search.md](docs/equipment-search.md) | US1 search API, tests, and performance checks |
| [docs/floor-map.md](docs/floor-map.md) | US2 floor map and Floor 4 data |
| [docs/equipment-registration.md](docs/equipment-registration.md) | US7 registration and validation |
| [docs/sign-in.md](docs/sign-in.md) | US6 simulated Pitt Passport and sessions |
| [docs/shared-backend.md](docs/shared-backend.md) | Render API, Atlas networking, shared-API frontend |
| [docs/github-pages.md](docs/github-pages.md) | Pages deployment and troubleshooting |
| [docs/README.md](docs/README.md) | Diagram files and their status |
| [user-stories.md](user-stories.md) | User stories and epics |

## Team and contributions

TODO (team): each member confirms or corrects their row. The second column lists
only work merged to `main`, taken from git history; add reviews, testing, design,
diagrams, and other work that doesn't show up as commits.

| Name | GitHub | Merged work on `main` (from git history) | Contributions (confirmed by member) |
|------|--------|-------------------------------------------|-------------------------------------|
| Utsav Gowda | [@Utsav-Gowda](https://github.com/Utsav-Gowda) | Repository and subsystem skeleton; user stories; GitHub Actions CI; US4 condition disclaimer and verification details; US5 status updates; legacy cleanup (#48) | TODO |
| Joshua Sakolsky-Madaras | [@JSakMad](https://github.com/JSakMad) | MongoDB Atlas connection and initial schemas; US1 search; US7 registration and Pages deployment; client restructure and deliverable docs; Floor 4 directory redesign (#47) | TODO |
| Brian Simon | [@Br1anSimon](https://github.com/Br1anSimon) | US2 floor map (#37); README revisions | TODO |
| Ishay Wirthiem | [@IshayWir](https://github.com/IshayWir) | React client skeleton; equipment list, status badges, responsive CSS; US3 filters (#38); CI MongoDB download fix (#39); story import script | TODO |
| Devin Gilson | [@dggilson](https://github.com/dggilson) | Initial Express server, routers, and seed script; US6 simulated Pitt Passport sign-in (#41); user stories | TODO |

## GenAI use

TODO (team): each member writes their own disclosure, covering which tools they
used and for what.

| Name | GenAI disclosure |
|------|------------------|
| Utsav Gowda | TODO |
| Joshua Sakolsky-Madaras | TODO |
| Brian Simon | TODO |
| Ishay Wirthiem | TODO |
| Devin Gilson | TODO: for example, "Used Claude (Anthropic) to draft the US6 sign-in implementation and tests, which I reviewed, ran, and fixed; and to draft this README revision." |
