# US7: Register equipment

Issue: [#9](https://github.com/Utsav-Gowda/Rec-Center-Radar/issues/9).
Merged in PR #34. Related work:
[US2 floor map (#3)](https://github.com/Utsav-Gowda/Rec-Center-Radar/issues/3),
[Render setup (#32)](https://github.com/Utsav-Gowda/Rec-Center-Radar/issues/32),
[Pages hosting (#33)](https://github.com/Utsav-Gowda/Rec-Center-Radar/issues/33),
and the unnamed-floor label follow-up from PR #29.

## Implementation

- Since US6, `POST /api/equipment` requires a signed-in employee session
  (`Authorization: Bearer …`). No session returns 401; a community member
  returns 403. See [sign-in documentation](sign-in.md).
- The API validates name, category, workout type, floor, assigned room, and X/Y
  position. Muscle groups are optional. Name/category/workout type have maximum
  lengths of 120/80/100 characters; muscle groups are limited to 12 entries of
  64 characters each. It rejects malformed IDs and verifies that the room belongs
  to the selected floor through the existing Mongoose validation hook.
- The form takes percentages from the left/top; the API stores normalized X/Y
  fractions between 0 and 1. Missing or invalid fields return HTTP 400 with an
  `errors` object keyed by field, and the UI displays those messages.
- The server sets `registeredBy` to the signed-in username; Mongoose sets `createdAt`.
  Caller-supplied employee IDs, timestamps, and status values are not accepted.
  A valid registration returns HTTP 201 and the saved equipment, including its
  resolved floor, room, and coordinates.
- Successful registration refreshes the current search and map, selects the
  saved floor, and highlights the new equipment marker. Separate clients see
  the same persisted record when they refresh or perform another search.
- Unnamed floors display `Floor 2`, including `Floor 0`, instead of a bare number.

## Permissions

US6 replaced the original role switch and `requireDemoEmployee`. Registration
now uses `requireEmployee`, which reads the signed-in session. With
`DEMO_EMPLOYEE_MODE=true`, any signed-in user can still turn on demo employee
mode for their own session, so keep using a dedicated demo database.

## Map placement

The X/Y percentages place the machine on its floor's plan. On Floor 4 the saved
position appears on the [floor map](floor-map.md) as soon as registration
succeeds. Registration stores a center point only; seeded Floor 4 machines also
have a footprint (`mapSize`) and label. Choosing a position by clicking the map
is not implemented.

## Local demo instructions

Run these from the repository root after confirming `server/.env` points to the
intended development/demo database:

```bash
npm ci --prefix server
npm ci --prefix client
DEMO_EMPLOYEE_MODE=true npm start --prefix server
```

In a second terminal:

```bash
API_PROXY_TARGET=http://localhost:5000 npm run dev --prefix client
```

If port 5000 is occupied, use `PORT=5001 DEMO_EMPLOYEE_MODE=true npm start
--prefix server` in the first terminal and target `http://localhost:5001` in the
second. The command-line flag avoids editing the existing `.env` file.

Open `http://localhost:5173`:

1. Sign in as `abc123` and verify registration is hidden.
2. Turn on **Demo employee mode** (or sign in as a username in `EMPLOYEE_USERNAMES`).
3. Submit the blank form and verify missing name/category/floor/location errors.
4. Fill all required fields, choose an existing floor and room, and enter X/Y
   percentages such as 25 and 50. Set muscle groups if the machine should match
   searches for them.
5. Register the machine. Check its success message, search result, selected
   map floor, and highlighted marker. Search for its name to confirm retrieval.
6. Turn demo employee mode off and confirm registration controls disappear.

If no floors exist, run `npm run seed` in `server/` to load Floor 4 and its machines. Read [what the data scripts change](../README.md#data-scripts-and-what-they-change) before running it on a database other people use.

## Automated verification

```bash
npm test --prefix server
npm test --prefix client
npm run test:integration --prefix client
npm run build --prefix client
```

Tests use disposable local MongoDB, never the shared Atlas database. Coverage
includes rejected demo writes, required fields, floor/room validation, persisted
coordinates and server audit fields, floor labels, proxy configuration, and a
combined UI → direct HTTP API → MongoDB → refreshed search/map flow. Pages API
URLs, repository-relative floor-plan paths, and browser CORS preflight are also
covered. See [Pages setup](github-pages.md) for deployment checks. The combined test
also verifies a second HTTP client sees the saved record. DOM tests do not
verify browser paint timing or production/Atlas latency.
