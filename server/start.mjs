import next from "next";
import express from "express";
import { existsSync } from "node:fs";
import { openDatabase } from "./db.mjs";
import { api } from "./api.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const dev = !process.argv.includes("--production");
const port = Number(process.env.PORT || 3000);
const web = next({ dev, port, webpack: true });
await web.prepare();
const { db, close } = await openDatabase({
  url: process.env.DATABASE_URL,
  directory: process.env.DATA_DIR || ".data",
});
const app = express();
app.use("/api", api(db));
const handlePage = web.getRequestHandler();
app.use((req, res) => handlePage(req, res));
const server = app.listen(port, () =>
  console.log("Request board listening on port " + port),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () =>
    server.close(async () => {
      await close();
      process.exit(0);
    }),
  );
