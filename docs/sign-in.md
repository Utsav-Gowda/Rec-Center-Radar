# Sign in with Pitt credentials (US6)

Issue #8, FR5. Users sign in through a simulated Pitt Passport page. The app has
no accounts or passwords of its own.

## Flow

1. A signed-out visitor sees only **Sign in with Pitt Passport**.
2. The button opens the simulated Pitt Passport page
   (`client/src/components/SignIn/MockPittPassport.jsx`). It is labeled
   **Simulated** and tells people not to enter their real Pitt password.
3. The page sends the username and password to `POST /api/auth/passport`.
   The server (`server/src/auth/mockPassport.js`) accepts a Pitt-style username
   (`abc123`: 2 to 4 letters, then 1 to 4 digits) with the shared demo password.
4. On success the server creates a `Session` and returns a random bearer token.
   The client keeps it in `sessionStorage` and sends `Authorization: Bearer …`.
5. **Sign out** calls `POST /api/auth/logout`, which deletes the session, then
   forgets the token. The old token gets 401 everywhere afterward.

## Acceptance criteria

| Criterion | Where it's handled | Tests |
|-----------|--------------------|-------|
| Sign-in goes to Pitt Passport; no separate username or password | `SignInLanding.jsx`, `MockPittPassport.jsx`; the `Session` model has no password field | `auth.test.js`, `App.test.jsx` |
| Valid credentials return signed in | `POST /api/auth/passport`, `App.jsx` | `auth.test.js`, `App.test.jsx`, integration test |
| Invalid or cancelled sign-in gets no access and a message | 401 with "Sign-in did not complete…"; Cancel shows a notice on the landing page | `auth.test.js`, `App.test.jsx` |
| Only employees can see or use employee features | `requireEmployee` in `server/src/middleware/requireAuth.js`; `App.jsx` renders tools only when `user.isEmployee` | `auth.test.js`, `equipment-registration.test.js`, `equipment-status.test.js`, `App.test.jsx` |
| After sign-out, a new sign-in is required | `POST /api/auth/logout` deletes the session | `auth.test.js`, `App.test.jsx`, integration test |

## Who counts as an employee

The server decides on every request, from current settings:

- Usernames in `EMPLOYEE_USERNAMES` are always employees.
- When `DEMO_EMPLOYEE_MODE=true`, any signed-in user can turn on **Demo employee
  mode** (`PUT /api/auth/session/employee-mode`). It applies to that session only,
  and turning the server setting off removes access immediately.

Employee writes record the signed-in username (`registeredBy`, `updatedBy`)
instead of the old shared `demo-employee` ID. The `X-Demo-Role` header no longer
grants anything.

## Sessions

- Tokens are 32 random bytes. MongoDB stores only their SHA-256 hash.
- Sessions last 8 hours. A TTL index removes them, and every lookup also checks
  the expiry time, so an expired token is rejected right away.
- Only `GET` routes for equipment and floors stay public on the API. The client
  shows them only after sign-in.

## Local demo

```bash
# server/.env
MOCK_PASSPORT_PASSWORD=pittdemo
EMPLOYEE_USERNAMES=emp100
DEMO_EMPLOYEE_MODE=true
```

Sign in as `emp100` to get employee tools straight away, or as `abc123` and
turn on **Demo employee mode**. Sign in as `abc123` with demo mode off to check
that a community member sees no employee tools.

## Moving to real Pitt Passport

The real Pitt Passport is a university single sign-on service. Replacing the
simulation means registering Rec-Center Radar with Pitt IT as a service
provider, then swapping `POST /api/auth/passport` for a redirect to Pitt
Passport and a callback route that verifies the signed response. Everything after
that, the `Session` model, `requireSession`, `requireEmployee`, and the client,
can stay as it is. Employee designation would then come from a university
attribute or a staff list instead of `EMPLOYEE_USERNAMES`.

## Limits

- The simulated page accepts one shared password, so anyone can sign in as any
  Pitt-style username. That's fine for a class demo and wrong for real use.
- There is no sign-in rate limit.
