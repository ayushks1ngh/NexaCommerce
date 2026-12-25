# Auth0 setup

What to create in Auth0 so that sign-in works. It takes about ten minutes, and
the free plan is enough. Use a **separate tenant for each environment**
(development, production), so test users and settings never mix with real ones.

## 1. Application

1. Create a tenant at <https://auth0.com>.
2. **Applications → Create Application → Regular Web Application**.
3. Under **Settings**, for local development:

   | Setting | Value |
   |---|---|
   | Allowed Callback URLs | `http://localhost:3000/auth/callback` |
   | Allowed Logout URLs | `http://localhost:3000` |

   List exact addresses. A wildcard here lets someone else's page receive
   sign-ins.

## 2. Environment

```bash
cd apps/web
cp .env.example .env.local
```

Fill in the domain, client ID and client secret from the same Settings page,
`APP_BASE_URL=http://localhost:3000`, and a secret from `openssl rand -hex 32`.
Never commit `.env.local` or paste its values anywhere.

Run `npm run dev`. **Sign in** now appears in the header. If only some values are
set, the app stops with the names of the missing ones.

## 3. Roles

Everyone who signs in is a customer. Admins need a role, and an Action that
passes it to the app.

1. **User Management → Roles → Create Role**: name it exactly `admin`.
2. **Actions → Library → Create Action → Build from scratch**, trigger
   **Login / Post Login**:

   ```js
   exports.onExecutePostLogin = async (event, api) => {
     api.idToken.setCustomClaim(
       "https://nexacommerce.example/roles",
       event.authorization?.roles ?? []
     );
   };
   ```

3. **Deploy** it, then add it to the flow under **Actions → Triggers →
   post-login**.
4. Assign the role to a test user under **User Management → Users → Roles**.

Roles are read at sign-in. After changing one, sign out and in again.

## 4. Check it

| As | Do | Expect |
|---|---|---|
| Visitor | Open `/account` | Auth0's login page, then back to `/account` |
| Customer | Open `/admin` | "You don't have access to this page" |
| Admin | Open `/admin` | The admin page, and **Admin** in the header |
| Anyone | **Sign out**, then open `/account` | The login page again |

## Production

- Use an `https` `APP_BASE_URL`; the session cookie is then marked `Secure`.
- Create your own keys for social logins. Auth0's shared development keys are
  only for testing.
- Give the client secret and `AUTH0_SECRET` to the host's secret store.

## If something fails

| You see | Cause |
|---|---|
| "Callback URL mismatch" at Auth0 | The callback URL isn't listed exactly, including the port |
| "We couldn't sign you in" | The server log has the error code. Often a wrong client secret or a login left open too long |
| An admin gets the 403 page | The Action isn't deployed or isn't in the flow, or they haven't signed in again |
