// A tiny OpenID Connect provider for tests. It checks what a real one would
// (client, redirect address, PKCE) and signs in whoever `login_hint` names.
import { createHash, createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { createServer } from "node:https";

const ROLES = "https://nexacommerce.example/roles";
const EMAIL = "https://nexacommerce.example/email";
export const people = {
  casey: { sub: "auth0|casey", name: "Casey Customer", email: "casey@example.com", email_verified: true },
  avery: { sub: "auth0|avery", name: "Avery Admin", email: "avery@example.com", email_verified: true, [ROLES]: ["admin"],
    permissions: ["products:write", "products:publish"] },
  // An admin of the site whose permissions for the API were forgotten.
  parker: { sub: "auth0|parker", name: "Parker Partial", email: "parker@example.com", email_verified: true, [ROLES]: ["admin"], permissions: [] },
  mallory: { sub: "auth0|mallory", name: "<script>alert(1)</script>", email_verified: false, [ROLES]: ["superuser"] },
};

export function startIdentityProvider({ key, cert, host, port, address = "127.0.0.1", clientId, clientSecret, callback }) {
  const issuer = `https://${host}/`;
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const codes = new Map();
  const renewals = new Map(); // refresh token -> the sign-in it belongs to
  /** Tests set these to make the provider misbehave, and read what it issued. */
  const control = { claims: {}, issued: [], accessTokenSeconds: 3600, renewed: 0 };
  const b64 = (value) => Buffer.from(value).toString("base64url");

  function sign(claims) {
    const body = `${b64(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" }))}.${b64(JSON.stringify(claims))}`;
    return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey, "base64url")}`;
  }

  /** A token for an API, as somebody else's client would get it. */
  const apiToken = (audience, sub, claims) => {
    const now = Math.floor(Date.now() / 1000);
    return sign({ iss: issuer, aud: audience, sub, iat: now, exp: now + 600, ...claims });
  };

  const server = createServer({ key, cert }, async (req, res) => {
    const url = new URL(req.url, issuer);
    const json = (status, value) =>
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));

    if (url.pathname === "/.well-known/openid-configuration") {
      return json(200, {
        issuer,
        authorization_endpoint: `${issuer}authorize`,
        token_endpoint: `${issuer}oauth/token`,
        jwks_uri: `${issuer}.well-known/jwks.json`,
        end_session_endpoint: `${issuer}oidc/logout`,
        id_token_signing_alg_values_supported: ["RS256"],
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url.pathname === "/.well-known/jwks.json") {
      return json(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" }] });
    }
    if (url.pathname === "/authorize") {
      const q = Object.fromEntries(url.searchParams);
      if (q.client_id !== clientId || q.redirect_uri !== callback || q.code_challenge_method !== "S256") {
        return json(400, { error: "invalid_request" });
      }
      const back = new URL(callback);
      back.searchParams.set("state", q.state);
      if (q.login_hint === "cancel") {
        back.searchParams.set("error", "access_denied");
      } else {
        const code = randomUUID();
        codes.set(code, q);
        back.searchParams.set("code", code);
      }
      return res.writeHead(302, { location: back.href }).end();
    }
    if (url.pathname === "/oauth/token") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      const basic = Buffer.from((req.headers.authorization ?? "").replace("Basic ", ""), "base64").toString();
      const secretOk = form.get("client_secret") === clientSecret || basic === `${clientId}:${clientSecret}`;
      const renewing = form.get("grant_type") === "refresh_token";
      // Codes and refresh tokens both work once.
      const [store, name] = renewing ? [renewals, "refresh_token"] : [codes, "code"];
      const asked = store.get(form.get(name));
      store.delete(form.get(name));
      const challenge = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
      if (!secretOk || !asked || (!renewing && challenge !== asked.code_challenge)) {
        return json(403, { error: "invalid_grant" });
      }
      if (renewing) control.renewed++;
      const now = Math.floor(Date.now() / 1000);
      const { sub, email, permissions } = people[asked.login_hint];
      // Permissions are in access tokens only.
      const person = { ...people[asked.login_hint], permissions: undefined };
      const seconds = control.accessTokenSeconds;
      const tokens = {
        // For an API the access token is a signed one that names the API.
        access_token: asked.audience
          ? sign({ iss: issuer, aud: asked.audience, sub, [EMAIL]: email, permissions, iat: now, exp: now + seconds, jti: randomUUID() })
          : `access-${randomUUID()}`,
        id_token: sign({
          ...person, iss: issuer, aud: clientId, iat: now, exp: now + 3600,
          ...(!renewing && { nonce: asked.nonce }), sid: randomUUID(), phone_number: "+15550100", ...control.claims,
        }),
        ...(asked.scope.includes("offline_access") && { refresh_token: `refresh-${randomUUID()}` }),
      };
      if (tokens.refresh_token) renewals.set(tokens.refresh_token, asked);
      control.issued.push(tokens.access_token, tokens.id_token, ...(tokens.refresh_token ? [tokens.refresh_token] : []));
      return json(200, { ...tokens, token_type: "Bearer", expires_in: seconds, scope: asked.scope });
    }
    return json(404, {});
  });

  return new Promise((resolve) => server.listen(port, address, () => resolve({ server, issuer, control, renewals, apiToken })));
}
