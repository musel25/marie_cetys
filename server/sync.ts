import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { open, readFile, rename, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import { parseBackup } from "../src/study";
import type { StudyState } from "../src/types";

const syncHost = "piensa.musel.dev";
const syncOrigin = `https://${syncHost}`;
const progressPath = "/api/progress";
const sessionPath = progressPath + "/session";
const cookieName = "piensa_sync";
const sessionSeconds = 30 * 24 * 60 * 60;
// Renew once a day at most, so a device in regular use stays signed in.
const renewAfterSeconds = 24 * 60 * 60;
const maxSessions = 64;
const maxProgressBytes = 12_000_100;
const hexKey = /^[0-9a-f]{64}$/i;
const accountName = "marie";
const maxCredentialBytes = 4096;
const attemptWindow = 10 * 60 * 1000;
const attemptLimit = 10;
const maxAttemptBuckets = 1024;

type Snapshot = { revision: number; state: StudyState | null };
type Session = { expires: number };
type PasswordHash = { version: 1; salt: string; hash: string };
type AttemptBucket = { used: number; expires: number };

interface SyncOptions {
  keyHashFile: string;
  dataFile: string;
}

class RequestError extends Error {
  constructor(readonly status: number, readonly retryAfter?: number) { super(); }
}

function keyDigest(key: string) {
  return createHash("sha256").update(key).digest();
}

function passwordHash(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    const parameters = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
    scrypt(password, Buffer.from(salt, "hex"), 32, parameters, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

function clientIp(request: IncomingMessage) {
  const peer = request.socket.remoteAddress ?? "unknown";
  const forwarded = request.headers["x-real-ip"];
  // The local reverse proxy replaces X-Real-IP with the verified client address.
  if ((peer === "127.0.0.1" || peer === "::1") && typeof forwarded === "string" && isIP(forwarded)) {
    return forwarded;
  }
  return peer;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function revisionIsValid(revision: unknown): revision is number {
  return typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 0;
}

function cookieValue(header: string | undefined) {
  if (!header) return undefined;
  let found: string | undefined;
  for (const entry of header.split(";")) {
    const pair = entry.trim();
    if (!pair.startsWith(cookieName + "=")) continue;
    if (found !== undefined) return undefined;
    found = pair.slice(cookieName.length + 1);
  }
  return found && hexKey.test(found) ? found : undefined;
}

function sessionCookie(value: string, maxAge: number) {
  return `${cookieName}=${value}; Path=${progressPath}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

function reply(response: ServerResponse, status: number, snapshot?: Snapshot) {
  if (snapshot) response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.writeHead(status).end(snapshot ? JSON.stringify(snapshot) : undefined);
}

async function readJson(request: IncomingMessage, limit: number): Promise<unknown> {
  if (request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415);
  }
  if (Number(request.headers["content-length"]) > limit) throw new RequestError(413);

  const chunks: Buffer[] = [];
  let length = 0;
  // Leaving the iterator early must preserve the socket long enough to send a 413.
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) throw new RequestError(413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks, length).toString("utf8"));
  } catch {
    throw new RequestError(400);
  }
}

async function loadSnapshot(dataFile: string): Promise<Snapshot> {
  let contents: string;
  try {
    contents = await readFile(dataFile, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { revision: 0, state: null };
    throw error;
  }
  const record: unknown = JSON.parse(contents);
  if (!object(record) || !revisionIsValid(record.revision) || record.revision === 0 || !object(record.state)) {
    throw Error("Invalid sync data file");
  }
  return { revision: record.revision, state: parseBackup(JSON.stringify(record.state)) };
}

async function loadPasswordHash(path: string): Promise<PasswordHash | undefined> {
  let contents: string;
  try {
    contents = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const record: unknown = JSON.parse(contents);
  if (!object(record) || record.version !== 1 || typeof record.salt !== "string" || !/^[0-9a-f]{32}$/.test(record.salt) ||
      typeof record.hash !== "string" || !hexKey.test(record.hash)) throw Error("Invalid sync password file");
  return { version: 1, salt: record.salt, hash: record.hash };
}

type StoredSession = { id: string; expires: number };

function sessionId(token: string) {
  return keyDigest(token).toString("hex");
}

async function loadSessions(path: string): Promise<Map<string, Session>> {
  try {
    const records: unknown = JSON.parse(await readFile(path, "utf8"));
    if (!Array.isArray(records)) return new Map();
    return new Map(records.filter((record): record is StoredSession =>
      object(record) && typeof record.id === "string" && hexKey.test(record.id) &&
      typeof record.expires === "number" && Number.isSafeInteger(record.expires) && record.expires > Date.now(),
    ).slice(-maxSessions).map(record => [record.id, { expires: record.expires }]));
  } catch {
    // A missing or damaged file only means that people must sign in again.
    return new Map();
  }
}

async function savePrivateJson(dataFile: string, record: Snapshot | PasswordHash | StoredSession[]) {
  const temporary = dataFile + "." + randomBytes(12).toString("hex") + ".tmp";
  const file = await open(temporary, "wx", 0o600);
  try {
    try {
      await file.writeFile(JSON.stringify(record) + "\n");
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, dataFile);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

export async function createSyncServer({ keyHashFile, dataFile }: SyncOptions) {
  const digest = (await readFile(keyHashFile, "utf8")).trim();
  if (!hexKey.test(digest)) throw Error("Invalid sync key hash file");
  const expectedDigest = Buffer.from(digest, "hex");
  const sessionFile = dataFile + ".sessions";
  // Keys are token digests. A copy of the file cannot open a session.
  const sessions = await loadSessions(sessionFile);
  let sessionQueue: Promise<void> = Promise.resolve();
  const attempts = new Map<string, AttemptBucket>();
  const passwordFile = dataFile + ".password";
  let password = await loadPasswordHash(passwordFile);
  let passwordChangePending = false;
  let runningDerivations = 0;
  let snapshot = await loadSnapshot(dataFile);
  let writeQueue: Promise<void> = Promise.resolve();

  function saveSessions() {
    sessionQueue = sessionQueue.then(() =>
      savePrivateJson(sessionFile, [...sessions].map(([id, { expires }]) => ({ id, expires }))),
    ).catch(() => console.error("Could not save the sync sessions."));
    return sessionQueue;
  }

  async function derivePassword(value: string, salt: string) {
    if (runningDerivations >= 2) throw new RequestError(429, 2);
    runningDerivations++;
    try {
      return await passwordHash(value, salt);
    } finally {
      runningDerivations--;
    }
  }

  async function matchesCredential(value: unknown, activationOnly = false): Promise<boolean> {
    if (typeof value !== "string" || value.length === 0 || value.length > 256) return false;
    if (value.length === 64 && hexKey.test(value) && timingSafeEqual(keyDigest(value.toLowerCase()), expectedDigest)) {
      return true;
    }
    const current = password;
    if (activationOnly || !current) return false;
    const candidate = await derivePassword(value, current.salt);
    return current === password && timingSafeEqual(candidate, Buffer.from(current.hash, "hex"));
  }

  async function checkCredentials(request: IncomingMessage, verify: () => Promise<boolean>) {
    const address = clientIp(request);
    const now = Date.now();
    let bucket = attempts.get(address);
    if (!bucket || bucket.expires <= now) {
      if (attempts.size >= maxAttemptBuckets) {
        for (const [ip, current] of attempts) if (current.expires <= now) attempts.delete(ip);
        if (attempts.size >= maxAttemptBuckets) throw new RequestError(429, 600);
      }
      bucket = { used: 0, expires: now + attemptWindow };
      attempts.set(address, bucket);
    }
    if (bucket.used >= attemptLimit) {
      throw new RequestError(429, Math.ceil((bucket.expires - now) / 1000));
    }
    bucket.used++;
    let verified: boolean | undefined;
    try {
      verified = await verify();
      return verified;
    } finally {
      if (verified !== false) {
        bucket.used--;
        if (bucket.used === 0 && attempts.get(address) === bucket) attempts.delete(address);
      }
    }
  }

  async function newSession() {
    const now = Date.now();
    for (const [token, session] of sessions) {
      if (session.expires <= now) sessions.delete(token);
    }
    if (sessions.size >= maxSessions) {
      const oldest = sessions.keys().next();
      if (!oldest.done) sessions.delete(oldest.value);
    }
    const token = randomBytes(32).toString("hex");
    sessions.set(sessionId(token), { expires: now + sessionSeconds * 1000 });
    await saveSessions();
    return token;
  }

  function saveAtRevision(revision: number, state: StudyState, id: string, session: Session) {
    // Compare the revision inside the same serialized operation as the rename.
    const operation = writeQueue.then(async () => {
      if (sessions.get(id) !== session || session.expires <= Date.now()) return { status: 401 };
      if (revision !== snapshot.revision || revision === Number.MAX_SAFE_INTEGER) return { status: 409, snapshot };
      const updated = { revision: revision + 1, state };
      await savePrivateJson(dataFile, updated);
      snapshot = updated;
      return { status: 200, snapshot: updated };
    });
    writeQueue = operation.then(() => {}, () => {});
    return operation;
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const target = request.url?.split("?", 1)[0] ?? "";
    const isSession = target === sessionPath;
    // Nginx sets Host to the matched public hostname before proxying to loopback.
    if (request.headers.host !== syncHost || (!isSession && target !== progressPath)) return reply(response, 404);

    const method = request.method;
    const allowedMethods = isSession ? ["POST", "PUT", "DELETE"] : ["GET", "PUT"];
    if (!method || !allowedMethods.includes(method)) {
      response.setHeader("Allow", allowedMethods.join(", "));
      return reply(response, 405);
    }
    if (method !== "GET" && request.headers.origin !== syncOrigin) return reply(response, 403);

    const token = cookieValue(request.headers.cookie);
    const id = token && sessionId(token);
    const session = id && sessions.get(id);
    const authenticated = session && session.expires > Date.now();
    if (isSession && method === "DELETE") {
      if (authenticated) {
        sessions.delete(id);
        await saveSessions();
      }
      response.setHeader("Set-Cookie", sessionCookie("", 0));
      return reply(response, 204);
    }

    if (isSession && method === "POST") {
      const payload = await readJson(request, maxCredentialBytes);
      const accepted = await checkCredentials(request, async () => {
        if (!object(payload)) return false;
        if ("username" in payload || "password" in payload) {
          return payload.username === accountName && matchesCredential(payload.password);
        }
        return matchesCredential(payload.key, true);
      });
      if (!accepted) {
        return reply(response, 401);
      }
      if (authenticated) sessions.delete(id);
      response.setHeader("Set-Cookie", sessionCookie(await newSession(), sessionSeconds));
      return reply(response, 204);
    }

    if (!authenticated) return reply(response, 401);
    if (isSession && method === "PUT") {
      const payload = await readJson(request, maxCredentialBytes);
      if (!object(payload) || typeof payload.password !== "string" || payload.password.length < 12 ||
          payload.password.length > 256) return reply(response, 400);
      if (passwordChangePending) return reply(response, 409);

      passwordChangePending = true;
      try {
        if (!await checkCredentials(request, () => matchesCredential(payload.currentPassword))) return reply(response, 401);
        const salt = randomBytes(16).toString("hex");
        const hash = (await derivePassword(payload.password, salt)).toString("hex");
        if (sessions.get(id) !== session || session.expires <= Date.now()) return reply(response, 401);
        const nextPassword: PasswordHash = { version: 1, salt, hash };
        await savePrivateJson(passwordFile, nextPassword);
        password = nextPassword;
        for (const other of sessions.keys()) if (other !== id) sessions.delete(other);
        await saveSessions();
        return reply(response, 204);
      } finally {
        passwordChangePending = false;
      }
    }
    if (method === "GET") {
      const now = Date.now();
      if (session.expires - now < (sessionSeconds - renewAfterSeconds) * 1000) {
        session.expires = now + sessionSeconds * 1000;
        await saveSessions();
        response.setHeader("Set-Cookie", sessionCookie(token, sessionSeconds));
      }
      return reply(response, 200, snapshot);
    }
    const payload = await readJson(request, maxProgressBytes);
    if (!object(payload) || !revisionIsValid(payload.revision) || !object(payload.state)) {
      return reply(response, 400);
    }

    let state: StudyState;
    try {
      state = parseBackup(JSON.stringify(payload.state));
    } catch {
      return reply(response, 400);
    }

    const result = await saveAtRevision(payload.revision, state, id, session);
    return reply(response, result.status, result.snapshot);
  }

  return createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    void handle(request, response).catch(error => {
      request.resume();
      if (response.headersSent) return;
      if (error instanceof RequestError && error.retryAfter) response.setHeader("Retry-After", String(error.retryAfter));
      reply(response, error instanceof RequestError ? error.status : 500);
    });
  });
}

if (import.meta.main) {
  const keyHashFile = process.env.PIENSA_SYNC_KEY_HASH_FILE;
  const dataFile = process.env.PIENSA_SYNC_DATA_FILE;
  const port = Number(process.env.PIENSA_SYNC_PORT ?? 8417);
  if (!keyHashFile || !dataFile || !Number.isInteger(port) || port < 1 || port > 65_535) {
    console.error("Invalid sync server configuration.");
    process.exitCode = 1;
  } else {
    try {
      const server = await createSyncServer({ keyHashFile, dataFile });
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", resolve);
      });
    } catch {
      console.error("Could not start sync server.");
      process.exitCode = 1;
    }
  }
}
