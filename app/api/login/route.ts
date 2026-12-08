import { cookies } from "next/headers";
import { SESSION_COOKIE, checkLogin, createSession } from "@/lib/session";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  if (!checkLogin(String(body.username ?? ""), String(body.password ?? ""))) {
    return Response.json({ error: "Wrong username or password." }, { status: 401 });
  }
  const { token, maxAge } = await createSession();
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge,
  });
  return Response.json({ ok: true });
}
