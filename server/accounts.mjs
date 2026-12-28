import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";

const derive = promisify(scrypt);
const digest = (token) => createHash("sha256").update(token).digest("hex");
const random = () => randomBytes(32).toString("hex");
const key = (password, salt) =>
  derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 67108864 });

export function installAccounts(router, db) {
  router.use(async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (req.method !== "GET" && req.get("sec-fetch-site") === "cross-site")
      return res
        .status(403)
        .json({ message: "Open the board to make changes." });
    const token = req.headers.cookie?.match(
      /(?:^|;\s*)desk=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    if (token) {
      req.tokenHash = digest(token);
      const result =
        await db.execute(sql`SELECT a.id,a.email,a.role FROM accounts a
        JOIN sessions s ON s.account_id=a.id WHERE s.token_hash=${req.tokenHash} AND s.expires_at>now()`);
      req.account = result.rows[0];
    }
    next();
  });
  router.get("/session", (req, res) => res.json(req.account ?? null));
  router.post("/logout", async (req, res) => {
    if (req.tokenHash)
      await db.execute(
        sql`DELETE FROM sessions WHERE token_hash=${req.tokenHash}`,
      );
    res.clearCookie("desk", { path: "/" }).sendStatus(204);
  });
  const attempts = new Map();
  router.post(["/login", "/register"], async (req, res) => {
    const now = Date.now();
    for (const [ip, entry] of attempts)
      if (entry.until <= now) attempts.delete(ip);
    if (!attempts.has(req.ip))
      attempts.set(req.ip, { until: now + 60000, count: 0 });
    if (++attempts.get(req.ip).count > 20)
      return res.status(429).json({ message: "Try again in a minute." });
    const { email: raw, password, role } = req.body ?? {};
    const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 128
    )
      return res
        .status(422)
        .json({
          message: "Enter an email and a password of 10 to 128 characters.",
        });
    let account;
    if (req.path === "/register") {
      if (!["customer", "worker"].includes(role))
        return res.status(422).json({ message: "Choose an account type." });
      const salt = random();
      const hash = salt + ":" + (await key(password, salt)).toString("hex");
      const result =
        await db.execute(sql`INSERT INTO accounts(email,password_hash,role) VALUES(${email},${hash},${role})
        ON CONFLICT(email) DO NOTHING RETURNING id,email,role`);
      account = result.rows[0];
      if (!account)
        return res
          .status(409)
          .json({ message: "That email is registered. Sign in instead." });
    } else {
      const result = await db.execute(
        sql`SELECT * FROM accounts WHERE email=${email}`,
      );
      account = result.rows[0];
      const [salt, hash] = account?.password_hash.split(":") ?? [random(), ""];
      const actual = await key(password, salt);
      if (!account || !timingSafeEqual(actual, Buffer.from(hash, "hex")))
        return res
          .status(401)
          .json({ message: "Check your email and password." });
    }
    const token = random();
    await db.execute(sql`DELETE FROM sessions WHERE expires_at<=now()`);
    await db.execute(
      sql`INSERT INTO sessions VALUES(${digest(token)},${account.id},now()+interval '7 days')`,
    );
    res.cookie("desk", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure || process.env.SECURE_COOKIES === "true",
      maxAge: 604800000,
      path: "/",
    });
    res.json({ id: account.id, role: account.role, email });
  });
  router.use((req, res, next) => {
    if (req.method === "GET") return next();
    if (!req.account)
      return res.status(401).json({ message: "Sign in to continue." });
    const workerAction =
      /^\/requests\/\d+\/quotes\/?$/i.test(req.path) ||
      /^\/quotes\//i.test(req.path);
    if (req.account.role !== (workerAction ? "worker" : "customer"))
      return res
        .status(403)
        .json({ message: "This action belongs to the other account type." });
    next();
  });
}
