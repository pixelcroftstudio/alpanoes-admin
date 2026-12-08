// Demo admin login. One username and password, set by environment variables,
// with demo defaults so the dashboard works before anything is configured.
// The session is a signed cookie, checked in proxy.ts on every request.

export const SESSION_COOKIE = "alp_admin";
const SESSION_DAYS = 7;

const DEFAULT_USER = "admin";
const DEFAULT_PASS = "alpanoes@demo";

export const adminUser = () => process.env.ADMIN_USERNAME || DEFAULT_USER;
const adminPass = () => process.env.ADMIN_PASSWORD || DEFAULT_PASS;
/** True while the demo username and password are in use. */
export const usingDemoLogin = () => !process.env.ADMIN_PASSWORD;
export const demoLogin = { username: DEFAULT_USER, password: DEFAULT_PASS };

const enc = new TextEncoder();
const secret = () => process.env.ADMIN_SESSION_SECRET || `alpanoes-admin:${adminUser()}:${adminPass()}`;

function b64url(bytes: Uint8Array) {
  let s = "";
  bytes.forEach(b => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data))));
}

function sameString(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function checkLogin(username: string, password: string) {
  return sameString(username.trim(), adminUser()) && sameString(password, adminPass());
}

export async function createSession() {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const payload = b64url(enc.encode(JSON.stringify({ u: adminUser(), exp })));
  return { token: `${payload}.${await sign(payload)}`, maxAge: SESSION_DAYS * 86400 };
}

export async function verifySession(token: string | undefined) {
  if (!token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !sameString(sig, await sign(payload))) return false;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const { u, exp } = JSON.parse(json) as { u: string; exp: number };
    return u === adminUser() && exp > Date.now();
  } catch {
    return false;
  }
}
