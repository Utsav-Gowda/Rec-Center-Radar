# Gym Employee UI

`RegisterEquipment.jsx` (US7) and `UpdateEquipmentStatus.jsx` (US5) are the
employee tools. `App.jsx` renders them only for a signed-in account that the API
reports as an employee (US6): a username listed in `EMPLOYEE_USERNAMES`, or a
session that turned on demo employee mode while the server allows it.

Both components send the signed-in session with `authHeaders()` from
`src/auth.js`. The API checks the session on every write, so hiding the UI is
not the only protection. Writes are recorded under the signed-in Pitt username.
See [sign-in documentation](../../../../docs/sign-in.md).
