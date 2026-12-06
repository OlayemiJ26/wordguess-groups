import { cookies } from "next/headers";
import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { store } from "./store";
import { layout, sendEmail } from "./email";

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
const resetKey = (t: string) => `reset:${t}`;
const RESET_TTL = 60 * 60; // reset links last 1 hour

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

export async function signup(input: { fullName: string; email: string; phone: string; password: string }, origin?: string) {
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
  if (origin)
    await sendEmail(
      email,
      "Welcome to WordRush",
      layout({
        heading: `Welcome, ${fullName.split(" ")[0]}!`,
        lines: [
          "Your WordRush account is ready. You can now create and join head-to-head leagues, and your results are saved across devices.",
          `You signed up with ${email}. If you ever forget your password, use “Forgot password?” on the sign-in page.`,
        ],
        button: { label: "Go to leagues", url: `${origin}/league` },
      })
    );
  return user;
}

/** Emails a one-hour reset link if the account exists. Says nothing either way, so emails can't be probed. */
export async function requestReset(emailRaw: string, origin: string) {
  const email = emailRaw.trim().toLowerCase();
  const id = await store.get(emailKey(email));
  const user = id ? await getUser(id) : null;
  if (!user) return;
  const token = randomBytes(32).toString("hex");
  await store.set(resetKey(token), user.id, RESET_TTL);
  await sendEmail(
    user.email,
    "Reset your WordRush password",
    layout({
      heading: "Reset your password",
      lines: [
        `Hi ${user.fullName.split(" ")[0]}, someone (hopefully you) asked to reset the password for your WordRush account.`,
        "This link works once and expires in 1 hour. If you didn’t ask for this, you can ignore this email and your password won’t change.",
      ],
      button: { label: "Choose a new password", url: `${origin}/reset?token=${token}` },
    })
  );
}

export async function resetPassword(token: string, password: string) {
  if (password.length < 8) throw new Error("Password must be at least 8 characters");
  const id = /^[a-f0-9]{64}$/.test(token) ? await store.get(resetKey(token)) : null;
  const user = id ? await getUser(id) : null;
  if (!user) throw new Error("This reset link is invalid or has expired. Please request a new one.");
  user.salt = randomBytes(16).toString("hex");
  user.passHash = hash(password, user.salt);
  await saveUser(user);
  await store.del(resetKey(token));
  await startSession(user.id);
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
