// A browser without JavaScript, for tests: it keeps cookies, reads pages, sends forms.
import assert from "node:assert/strict";
import { request } from "node:https";

/** What the form on this page would send: its hidden fields, and `fields`. */
export function formBody(html, button, fields = {}, nth = 0) {
  const forms = html.split("<form").slice(1).map((f) => f.split("</form>")[0]);
  const form = forms.filter((f) => f.includes(button))[nth];
  assert.ok(form, `no form "${button}"`);
  const body = new FormData();
  for (const [input] of form.matchAll(/<input type="hidden"[^>]*>/g)) {
    const attribute = (name) => new RegExp(` ${name}="([^"]*)"`).exec(input)?.[1] ?? "";
    const plain = attribute("value").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
    body.append(attribute("name"), plain);
  }
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return body;
}

/**
 * `base` is where the app runs. `provider` says how to reach the test identity
 * provider: the name in its certificate, its port on this computer, its authority.
 */
export function openBrowser({ base, provider }) {
  const jar = new Map();
  /** Follows redirects only when asked. */
  const visit = async (path, { headers, ...options } = {}) => {
    const res = await fetch(new URL(path, base), {
      redirect: "manual", ...options, headers: { ...headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") },
    });
    for (const line of res.headers.getSetCookie()) {
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/);
      if (value === "" || /max-age=0/i.test(line)) jar.delete(name);
      else jar.set(name, value);
    }
    return res;
  };
  /** Follow the link to the provider, which signs in and links back. */
  const authorize = (url) =>
    new Promise((resolve, reject) => {
      const { hostname, pathname, search } = new URL(url);
      assert.equal(hostname, provider.host);
      request({ host: "127.0.0.1", port: provider.port, path: pathname + search, servername: provider.host,
        ca: provider.ca }, (res) => { res.resume(); resolve(res.headers.location); }).on("error", reject).end();
    });
  const signIn = async (who, returnTo) => {
    const query = new URLSearchParams({ login_hint: who, ...(returnTo && { returnTo }) });
    const toProvider = (await visit(`/auth/login?${query}`)).headers.get("location");
    return visit(await authorize(toProvider));
  };
  const read = async (path) => (await visit(path)).text();
  /** Send the form on `path` whose button says `button`. */
  const submit = async (path, button, fields = {}, nth = 0) => {
    const body = formBody(await read(path), button, fields, nth);
    const res = await visit(path, { method: "POST", body });
    return { status: res.status, location: res.headers.get("location"), html: await res.text() };
  };
  return { jar, visit, authorize, signIn, read, submit };
}
