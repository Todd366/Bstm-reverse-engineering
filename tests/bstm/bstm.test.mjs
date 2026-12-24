import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyze, spec, html } from "../../scripts/bstm/analyze.mjs";
import { nodeOk } from "../../scripts/bstm/doctor.mjs";
test("inventory, imports, bad manifest", () => {
  const d = mkdtempSync(join(tmpdir(), "bstm-"));
  mkdirSync(join(d, "src/a"), { recursive: true }); mkdirSync(join(d, "src/b"));
  writeFileSync(join(d, "src/a/x.ts"), 'import { y } from "../b/y.js";\n');
  writeFileSync(join(d, "src/b/y.ts"), "export const y = 1;\n");
  writeFileSync(join(d, "package.json"), "{broken");
  const r = analyze(d);
  assert.equal(r.languages.TypeScript, 2);
  assert.equal(r.imports["src/a -> src/b"], 1);
  assert.deepEqual(r.unreadable, ["package.json"]);
  assert.match(spec(r), /\[UNKNOWN\]/);
  assert.match(html({ ...r, target: "<x>" }), /&#60;x/);
});
test("node range", () => {
  assert.ok(nodeOk("v24.24.0")); assert.ok(nodeOk("v22.23.4"));
  assert.ok(!nodeOk("v24.22.0")); assert.ok(!nodeOk("v25.1.0"));
});
