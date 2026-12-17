# SiteFlow frontend permissions integration

## Files
- `App.jsx`: wraps application routes in PermissionProvider and protects each page by its page-level `view` permission.
- `auth/PermissionContext.jsx`: loads the current role permissions from `/api/auth/my-permissions`; exports `usePermissions()` and `PermissionGate`.
- `auth/ProtectedPage.jsx`: route-level access guard.
- `api/axios.js`: attaches `sf_auth_token` from sessionStorage to every API request.
- `AuthManagement.js`: adds authenticated GET `/auth/my-permissions`.
- `pages/`: your supplied page files, included unchanged.

## Install
Copy the `pages/`, `auth/`, and `api/` folders into `src/`. Replace `src/App.jsx` and `src/api/axios.js` with the included files. Keep your existing `main.jsx`, `App.css`, and `index.css`.

Replace the backend `AuthManagement.js` with the included version. Keep your existing mount:
`app.use("/api/auth", auth.router);`

## Page-level checks
Routes are protected using the page's `view` permission. For composite pages, `anyOf` allows access if at least one underlying module is viewable.

## Action-level checks in page components
Use the exported helper in each page:
`import { PermissionGate, usePermissions } from "../auth/PermissionContext";`

Example:
`<PermissionGate page="leads" action="create"><button>Create Lead</button></PermissionGate>`

For imperative handlers:
`const { can } = usePermissions();`
then check `can("leads", "delete")` before invoking the action.

This bundle establishes the shared permission system and route protection. Existing page components are included unchanged; their individual Create/Edit/Delete/Export/Approve controls still need to be wrapped with PermissionGate (or conditionally rendered with `can`) to hide each action in the UI. Backend checks remain the security boundary.
