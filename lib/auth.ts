import { cookies } from "next/headers";
import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { store } from "./store";

export interface User {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  salt: string;
  passHash: string;
  createdAt: number;
  leagues: string[];
}
export type PublicUser = Pick<User, "id" | "fullName" | "email" | "phone">;

const COOKIE = "wr_session";
const SESSION_TTL = 60 * 60 * 24 * 30; // 30 days

const userKey = (id: string) => `user:${id}`;
const emailKey = (email: string) => `user:email:${email}`;
const sessionKey = (t: string) => `session:${t}`;

const hash = (pw: string, salt: string) => scryptSync(pw, salt, 64).toString("hex");

export const publicUser = (u: User): PublicUser => ({ id: u.id, fullName: u.fullName, email: u.email, phone: u.phone });

export async function getUser(id: string): Promise<User | null> {
  const raw = await store.get(userKey(id));
  return raw ? (JSON.parse(raw) as User) : null;
}
export const saveUser = (u: User) => store.set(userKey(u.id), JSON.stringify(u));

async function startSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  await store.set(sessionKey(token), userId, SESSION_TTL);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL,
  });
}

export async function signup(input: { fullName: string; email: string; phone: string; password: string }) {
  const fullName = input.fullName.trim().slice(0, 60);
  const email = input.email.trim().toLowerCase();
  const phone = input.phone.trim().replace(/[^\d+]/g, "");
  if (fullName.split(/\s+/).length < 2) throw new Error("Please enter your full name (first and last)");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Please enter a valid email address");
  if (!/^\+?\d{7,15}$/.test(phone)) throw new Error("Please enter a valid phone number, e.g. +2348012345678");
  if (input.password.length < 8) throw new Error("Password must be at least 8 characters");

  const id = randomBytes(8).toString("hex");
  if (!(await store.setNX(emailKey(email), id, 60 * 60 * 24 * 365 * 20)))
    throw new Error("An account with that email already exists — sign in instead");
  const salt = randomBytes(16).toString("hex");
  const user: User = { id, fullName, email, phone, salt, passHash: hash(input.password, salt), createdAt: Date.now(), leagues: [] };
  await saveUser(user);
  await startSession(id);
  return user;
}

export async function login(emailRaw: string, password: string) {
  const email = emailRaw.trim().toLowerCase();
  const id = await store.get(emailKey(email));
  const user = id ? await getUser(id) : null;
  const ok =
    !!user && timingSafeEqual(Buffer.from(hash(password, user.salt), "hex"), Buffer.from(user.passHash, "hex"));
  if (!ok || !user) throw new Error("Email or password is incorrect");
  await startSession(user.id);
  return user;
}

export async function logout() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await store.del(sessionKey(t));
  jar.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const id = await store.get(sessionKey(t));
  return id ? getUser(id) : null;
}

export async function requireUser() {
  const u = await currentUser();
  if (!u) throw Object.assign(new Error("Please sign in first"), { status: 401 });
  return u;
}
