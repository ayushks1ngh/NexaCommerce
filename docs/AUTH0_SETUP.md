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

For the shop in containers, the same values go into `infrastructure/local/.env` instead
(`infrastructure/README.md`), and nothing has to be started or set in step 5 of the next part.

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

   To let staff find customers by email in the User Service, add this inside the same
   function. It is optional, and puts the address in the access token:

   ```js
   if (event.user.email_verified) {
     api.accessToken.setCustomClaim("https://nexacommerce.example/email", event.user.email);
   }
   ```

## 4. Check it

| As | Do | Expect |
|---|---|---|
| Visitor | Open `/account` | Auth0's login page, then back to `/account` |
| Customer | Open `/admin` | "You don't have access to this page" |
| Admin | Open `/admin` | The admin page, and **Admin** in the header |
| Anyone | **Sign out**, then open `/account` | The login page again |

## 5. API for the services

Skip this to run the storefront without saved profiles, addresses, cart, orders and admin pages.
The public catalog needs only `API_URL`.

1. **Applications → APIs → Create API**. Identifier:
   `https://api.nexacommerce.example`. It is a name, not an address, and can't be
   changed later. Signing algorithm: RS256.
2. In the API's **Settings**: set the access token lifetime to 3600 seconds or less,
   turn on **Allow Offline Access**, **Enable RBAC** and **Add Permissions in the
   Access Token**.
3. Under **Permissions**, add `users:read`, `users:write`,
   `products:write`, `products:publish`, `orders:read`, `orders:write`,
   `inventory:read` and `inventory:write`, and give them to the
   `admin` role (**User Management → Roles → admin → Permissions**).
4. In the application from step 1: under **Settings**, turn on **Refresh Token
   Rotation**, and check that the **Refresh Token** grant is on under **Advanced
   Settings → Grant Types**.
5. Start the services ([users](../services/user/README.md),
   [products](../services/product/README.md), [cart](../services/cart/README.md),
   [orders](../services/order/README.md), [stock](../services/inventory/README.md),
   [messages](../services/notification/README.md)) and the
   [gateway](../services/gateway/README.md), and add to
   `apps/web/.env.local`:

   ```bash
   AUTH0_AUDIENCE=https://api.nexacommerce.example
   API_URL=http://127.0.0.1:4000
   ```

Then sign out and in again. **Account** shows a profile and addresses: save a name,
add two addresses, make the second the default, and reload. On a product page, add something to
the cart, look at it under **Cart** and order it. A moment
later, **Account → Messages** says that the order is confirmed. As an admin, **Admin →
Products** lists the catalog: add a product, publish it, give it
stock, and open it in the shop.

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
| The account page asks to sign in again and again | **Allow Offline Access** or the **Refresh Token** grant is off |
| "Your saved details can't be shown right now" | The User Service or the gateway isn't running, or an `AUTH0_AUDIENCE` differs. Their logs have the reason |
| "…not the permission to manage the catalog" | The `admin` role has no `products:write`, or they haven't signed in again since |
| An admin gets the 403 page | The Action isn't deployed or isn't in the flow, or they haven't signed in again |
