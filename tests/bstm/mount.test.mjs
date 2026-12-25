import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { surface } from "../../scripts/bstm/surface.mjs";
test("mount prefixes and referenced tables", () => {
  const d = mkdtempSync(join(tmpdir(), "bstm-"));
  mkdirSync(join(d, "routes"));
  writeFileSync(join(d, "server.js"), "const rides = require('./routes/rides');\napp.use('/api/rides', auth, rides);\n");
  writeFileSync(join(d, "routes/rides.js"), "router.post('/', h);\ndb.from('rides'); Buffer.from('abc'); q('SELECT * FROM drivers');\n");
  const r = surface(d);
  assert.equal(r.routes[0].path, "/api/rides");
  assert.deepEqual(r.referenced.map((t) => t.name), ["drivers", "rides"]);
});
