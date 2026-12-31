import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";

export interface Field { name: string; type: string; required: boolean; choices: string[] }
export interface Entity { name: string; evidence: string; fields: Field[] }
export interface Blueprint { version: 1; source: string; approved: boolean; entities: Entity[] }

const SKIP = /^(\.git|node_modules|dist|build|bstm-reports|tests?|__tests__)$/;
const attr = (tag: string, name: string): string =>
  new RegExp(`\\s${name}\\s*=\\s*["']([^"'{}$]*)["']`, "i").exec(tag)?.[1] ?? "";

function fromHtml(text: string, file: string): Entity[] {
  return [...text.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gi)].flatMap((form, i) => {
    const fields: Field[] = [];
    for (const m of (form[1] ?? "").matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>|<(input|textarea)\b([^>]*)>/gi)) {
      const kind = (m[3] ?? "select").toLowerCase();
      const tag = m[1] ?? m[4] ?? "";
      const name = attr(tag, "name") || attr(tag, "id");
      const type = kind === "input" ? attr(tag, "type") || "text" : kind;
      if (!name || ["submit", "button", "hidden", "password"].includes(type)) continue;
      const choices = [...(m[2] ?? "").matchAll(/<option\b[^>]*>([^<]+)/gi)].map((o) => (o[1] ?? "").trim());
      fields.push({ name, type, required: /\srequired\b/i.test(tag), choices });
    }
    return fields.length ? [{ name: `form_${i + 1}`, evidence: file, fields }] : [];
  });
}

function fromSql(text: string, file: string): Entity[] {
  return [...text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)\s*\(([\s\S]*?)\)\s*;/gi)].map((t) => {
    const columns = (t[2] ?? "").replace(/--.*$/gm, "").split(/,(?![^(]*\))/);
    const fields = columns.flatMap((column) => {
      const m = /^\s*"?(\w+)"?\s+(\w+)/.exec(column);
      if (!m || /^(primary|foreign|unique|check|constraint|exclude)$/i.test(m[1] ?? "")) return [];
      const required = /not\s+null/i.test(column) && !/default/i.test(column);
      return [{ name: m[1] ?? "", type: (m[2] ?? "").toLowerCase(), required, choices: [] }];
    });
    return { name: (t[1] ?? "").replaceAll('"', ""), evidence: file, fields };
  });
}

export function scan(root: string): Blueprint {
  if (!statSync(root).isDirectory()) throw new Error(`Not a directory: ${root}`);
  const entities: Entity[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { if (!SKIP.test(entry.name)) walk(path); continue; }
      const ext = extname(entry.name).toLowerCase();
      if (!entry.isFile() || ![".html", ".sql"].includes(ext) || statSync(path).size > 1e6) continue;
      const parse = ext === ".sql" ? fromSql : fromHtml;
      entities.push(...parse(readFileSync(path, "utf8"), relative(root, path)));
    }
  };
  walk(root);
  return { version: 1, source: root, approved: false, entities };
}

export function build(blueprint: Blueprint, entity: string) {
  if (!blueprint.approved) throw new Error("Blueprint is not approved. Review it, then approve it.");
  const found = blueprint.entities.find((e) => e.name === entity);
  if (!found) throw new Error(`No entity named ${entity}`);
  const fields = found.fields.filter((f) => !["id", "created_at", "updated_at"].includes(f.name)).slice(0, 20);
  return {
    name: entity,
    fields: fields.map((f) => f.name.toLowerCase().replace(/[^a-z0-9_]/g, "")),
    spec: {
      required: fields.filter((f) => f.required).map((f) => f.name.toLowerCase()),
      choices: Object.fromEntries(fields.filter((f) => f.choices.length).map((f) => [f.name.toLowerCase(), f.choices])),
    },
  };
}

if (process.argv[1]?.endsWith("blueprint.ts")) {
  const [command, target, extra] = process.argv.slice(2);
  const load = (): Blueprint => JSON.parse(readFileSync(target ?? "", "utf8")) as Blueprint;
  if (command === "scan" && target) {
    const result = scan(target);
    writeFileSync(extra ?? "blueprint.json", JSON.stringify(result, null, 2), { flag: "wx" });
    console.log(`Wrote ${extra ?? "blueprint.json"}`);
    for (const e of result.entities) console.log(`  ${e.name}: ${e.fields.map((f) => f.name).join(", ")}`);
  } else if (command === "approve" && target) {
    writeFileSync(target, JSON.stringify({ ...load(), approved: true }, null, 2));
    console.log("Approved");
  } else if (command === "build" && target && extra) {
    console.log(JSON.stringify(build(load(), extra), null, 2));
  } else console.log("Usage: scan <dir> [out.json] | approve <file> | build <file> <entity>");
}
