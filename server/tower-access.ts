import { randomBytes, createHash, X509Certificate } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  unlinkSync,
  chmodSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { WebSocket } from "ws";
import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
export function invitation(directory: string, origin: string) {
  const code = token();
  const expires = Date.now() + 600000;
  const id = token();
  const file = join(directory, "ticket");
  const temp = file + "." + token();
  writeFileSync(temp, JSON.stringify({ id, expires, digest: digest(code) }), {
    mode: 0o600,
  });
  renameSync(temp, file);
  return { id, expires, url: origin + "/signin#" + code };
}

export function towerAccess(
  directory: string,
  host: string,
  lanAddress?: string,
  plain = false,
  advertiseIp = false,
) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const cookie = plain ? "quarter-lan" : "__Host-quarter";
  const setCookie = (value: string) =>
    cookie +
    "=" +
    value +
    "; Path=/;" +
    (plain ? "" : " Secure;") +
    " HttpOnly; SameSite=Strict; Max-Age=" +
    (value ? 400 * 86400 : 0);

  const cert = plain ? undefined : readFileSync(join(directory, "cert.pem"));
  const scheme = plain ? "http://" : "https://";
  const origin = scheme + host;
  const rpID = new URL(origin).hostname;
  let certificate = cert && new X509Certificate(cert);
  let lanHost: string | undefined;
  function updateAddress(address?: string, renewed?: Buffer) {
    if (renewed) certificate = new X509Certificate(renewed);
    lanHost =
      address && (plain || certificate?.checkIP(address))
        ? address + host.slice(rpID.length)
        : undefined;
  }
  updateAddress(lanAddress);
  const file = join(directory, "access.sqlite");
  const db = new Database(file);
  chmodSync(file, 0o600);
  db.exec(`CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, host TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS credentials (id TEXT PRIMARY KEY, rp TEXT NOT NULL, publicKey BLOB NOT NULL, counter INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS owner (id INTEGER PRIMARY KEY CHECK(id=1), handle BLOB NOT NULL);
 INSERT OR IGNORE INTO owner VALUES (1,randomblob(32));`);
  const userID = new Uint8Array(
    (db.prepare("SELECT handle FROM owner").get() as { handle: Buffer }).handle,
  );
  const sessions = new Map<string, Set<WebSocket>>();
  for (const row of db
    .prepare("SELECT id FROM sessions WHERE host=?")
    .all(host) as { id: string }[])
    sessions.set(row.id, new Set());
  const ticket = join(directory, "ticket");
  let redeemed: string | undefined;
  function ticketStatus(id: string, cancel = false) {
    if (redeemed === id) return "paired";
    try {
      const current = JSON.parse(readFileSync(ticket, "utf8"));
      if (current.id !== id) return "replaced";
      if (current.expires <= Date.now()) return "expired";
      if (!cancel) return "waiting";
      unlinkSync(ticket);
      return "cancelled";
    } catch {
      return "unavailable";
    }
  }
  const key = (cookies = "") =>
    cookies
      .split(/;\s*/)
      .find((s) => s.startsWith(cookie + "="))
      ?.slice(cookie.length + 1) ?? "";
  function revoke(cookies?: string) {
    const id = digest(key(cookies));
    db.prepare("DELETE FROM sessions WHERE id=? AND host=?").run(id, host);
    const sockets = sessions.get(id);
    sessions.delete(id);
    for (const ws of sockets ?? []) ws.terminate();
  }
  function issue() {
    const secret = token();
    const id = digest(secret);
    db.prepare("INSERT INTO sessions VALUES(?,?)").run(id, host);
    sessions.set(id, new Set());
    return setCookie(secret);
  }
  const pending = new Map<
    string,
    { challenge: string; expires: number; owner?: string }
  >();
  return {
    tls: cert && {
      key: readFileSync(join(directory, "key.pem")),
      cert,
    },
    close: () => db.close(),
    validHost(headers: { host?: string; origin?: string }) {
      return (
        ((!advertiseIp && headers.host === host) ||
          (!!lanHost && headers.host === lanHost)) &&
        (headers.origin === undefined ||
          headers.origin === scheme + headers.host)
      );
    },
    session(cookies?: string) {
      return sessions.get(digest(key(cookies)));
    },
    renew(cookies?: string) {
      return setCookie(key(cookies));
    },
    ticketStatus,
    passkeyHost: plain ? undefined : host,
    updateAddress,
    invite() {
      if (advertiseIp && !lanHost) throw Error("No LAN address");
      const invite = invitation(
        directory,
        advertiseIp ? scheme + lanHost : origin,
      );
      const fallback =
        !advertiseIp && lanHost && lanHost !== host
          ? invite.url.replace(origin, scheme + lanHost)
          : undefined;
      return { ...invite, fallback };
    },
    signIn(code: unknown) {
      if (typeof code !== "string" || !/^[\w-]{43}$/.test(code)) return;
      try {
        const data = JSON.parse(readFileSync(ticket, "utf8"));
        if (!(data.expires > Date.now()) || data.digest !== digest(code))
          return;
        unlinkSync(ticket);
        const value = issue();
        redeemed = data.id;
        return value;
      } catch {
        return;
      }
    },
    logout(cookies?: string) {
      revoke(cookies);
      return setCookie("");
    },
    async options(register: boolean, cookies?: string) {
      const owner = register ? digest(key(cookies)) : undefined;
      if (owner && !sessions.has(owner)) throw Error("Sign in required");
      const options = register
        ? await generateRegistrationOptions({
            rpID,
            rpName: "Agents Quarter",
            userID,
            userName: "Tower owner",
            authenticatorSelection: {
              residentKey: "required",
              userVerification: "required",
            },
            excludeCredentials: db
              .prepare("SELECT id FROM credentials WHERE rp=?")
              .all(rpID) as { id: string }[],
          })
        : await generateAuthenticationOptions({
            rpID,
            userVerification: "required",
          });
      const flow = token();
      for (const [id, p] of pending)
        if (p.expires < Date.now()) pending.delete(id);
      if (pending.size >= 256) pending.delete(pending.keys().next().value!);
      pending.set(flow, {
        challenge: options.challenge,
        expires: Date.now() + 120000,
        owner,
      });
      return { flow, options };
    },
    async verify(
      register: boolean,
      flow: string,
      response: unknown,
      cookies?: string,
    ) {
      const entry = pending.get(flow);
      pending.delete(flow);
      if (!entry || entry.expires < Date.now() || !!entry.owner !== register)
        throw Error("Invalid challenge");
      const checks = {
        expectedOrigin: origin,
        expectedRPID: rpID,
        expectedChallenge: entry.challenge,
        requireUserVerification: true,
      };
      if (register) {
        if (entry.owner !== digest(key(cookies)))
          throw Error("Session changed");
        const result = await verifyRegistrationResponse({
          ...checks,
          response: response as RegistrationResponseJSON,
        });
        if (!result.verified || !sessions.has(entry.owner!))
          throw Error("Registration failed");
        const { id, publicKey, counter } = result.registrationInfo.credential;
        db.prepare("INSERT INTO credentials VALUES (?,?,?,?)").run(
          id,
          rpID,
          Buffer.from(publicKey),
          counter,
        );
        return;
      }
      const assertion = response as AuthenticationResponseJSON;
      const row = db
        .prepare(
          "SELECT publicKey,counter FROM credentials WHERE id=? AND rp=?",
        )
        .get(assertion.id, rpID) as
        { publicKey: Buffer; counter: number } | undefined;
      if (
        !row ||
        assertion.response.userHandle !==
          Buffer.from(userID).toString("base64url")
      )
        throw Error("Unknown passkey");
      const result = await verifyAuthenticationResponse({
        ...checks,
        response: assertion,
        credential: {
          id: assertion.id,
          publicKey: new Uint8Array(row.publicKey),
          counter: row.counter,
        },
      });
      if (!result.verified) throw Error("Sign-in failed");
      if (
        !db
          .prepare("UPDATE credentials SET counter=? WHERE id=? AND counter=?")
          .run(result.authenticationInfo.newCounter, assertion.id, row.counter)
          .changes
      )
        throw Error("Credential changed");
      return issue();
    },
  };
}
