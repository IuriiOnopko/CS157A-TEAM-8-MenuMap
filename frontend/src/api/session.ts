/**
 * Who is signed in (SessionServlet). The backend keeps the signed-in user in its
 * session on the server; the browser's JSESSIONID cookie only says which session
 * is its own, so these calls need no token.
 */
import { apiFetch } from "./http";

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  accountType: "CUSTOMER" | "BUSINESS_OWNER" | "ADMINISTRATOR";
};

export async function getSession(): Promise<SessionUser | null> {
  const body = await apiFetch<{ user: SessionUser | null }>("/session");
  return body.user;
}

export function endSession(): Promise<void> {
  return apiFetch<void>("/session", { method: "DELETE" });
}
