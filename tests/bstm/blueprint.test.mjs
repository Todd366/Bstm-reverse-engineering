import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scan, build } from "../../src/bstm/blueprint.ts";
test("scan, review gate, build", () => {
  const d = mkdtempSync(join(tmpdir(), "bstm-"));
  writeFileSync(join(d, "a.html"), '<form><input name="name" required><select name="service"><option>Cut</option></select><input type="password" name="pin"></form>');
  writeFileSync(join(d, "a.sql"), "create table rides (id uuid primary key, fare numeric(10,2) not null, note text, unique (id));");
  const b = scan(d);
  const form = b.entities.find((e) => e.name === "form_1");
  assert.deepEqual(form.fields.map((f) => f.name), ["name", "service"]);
  assert.deepEqual(b.entities.find((e) => e.name === "rides").fields.map((f) => f.name), ["id", "fare", "note"]);
  assert.throws(() => build(b, "rides"), /not approved/);
  const out = build({ ...b, approved: true }, "rides");
  assert.deepEqual(out.fields, ["fare", "note"]);
  assert.deepEqual(out.spec.required, ["fare"]);
});
