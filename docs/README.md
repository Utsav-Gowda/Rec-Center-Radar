# Diagrams

## Files in this folder

| File | What it is | Status |
|------|------------|--------|
| [deployment-diagram.png](deployment-diagram.png), [deployment-diagram.svg](deployment-diagram.svg) | Early deployment diagram, drawn when the React client was a skeleton | **Outdated draft. Doesn't match the current system.** |
| [deployment.dot](deployment.dot) | Graphviz source for that draft | **Outdated draft** |

The draft is kept for the project history. Don't use it as a description of the
current system. It shows:

- Node.js 18+. The server now needs Node 20.19 or newer, and CI uses Node 24.
- The API routes as still to be added, and `GymEmployeeUI` as a placeholder. Search,
  filters, the Floor 4 map, registration, status updates, and simulated sign-in are
  now implemented.
- Vercel and Render as planned and not deployed. The frontend is on GitHub Pages
  and the API is on Render.
- Pitt Passport SSO as a planned external system. The app now uses a **simulated**
  Pitt Passport inside the app; it is still not connected to Pitt's real service.

For the current architecture, use the [README](../README.md#hosting) and the code.

## Final diagrams

TODO (team): add the final diagram exports and their editable sources here, then
update this table. If the final deployment diagram replaces the draft, update or
delete `deployment-diagram.svg` and `deployment.dot` too, so the folder doesn't
show two conflicting architectures.

| File | Purpose | Status |
|------|---------|--------|
| Final deployment diagram (export and editable source) | Pages → Render → Atlas, as three separate hosts | TODO |
| Final component diagram (export and editable source) | `EquipmentPortal` and `ReportPortal` inside `PittCommunityMemberUI`, with `GymEmployeeUI` and `SignIn` beside it; the equipment, floors, auth, reports, and announcements routers; MongoDB Atlas through Mongoose | TODO |

Show the simulated Pitt Passport as part of the app, and real Pitt Passport SSO
as planned and not connected. Mark the Report Portal, reports and announcements
APIs, and relocation as not implemented.
