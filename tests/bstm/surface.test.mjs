import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { surface } from "../../scripts/bstm/surface.mjs";
test("finds routes and tables", () => {
  const d = mkdtempSync(join(tmpdir(), "bstm-"));
  mkdirSync(join(d, "app/api/rides"), { recursive: true });
  writeFileSync(join(d, "server.js"), 'app.get("/health", h);\n');
  writeFileSync(join(d, "app/api/rides/route.ts"), "export async function POST() {}\n");
  writeFileSync(join(d, "schema.sql"), "create table if not exists public.rides (id int);\n");
  const r = surface(d);
  assert.deepEqual(r.routes.map((x) => x.method + " " + x.path).sort(), ["GET /health", "POST /api/rides"]);
  assert.equal(r.tables[0].name, "public.rides");
});
