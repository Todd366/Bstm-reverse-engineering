import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { join, extname, relative, resolve } from "node:path";
const SKIP = /^(\.git|node_modules|dist|build|\.next|bstm-reports|tests?|__tests__|fixtures|examples)$/;
const CODE = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".sql", ".prisma"]);
export function surface(root) {
  root = resolve(root);
  const routes = [], tables = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP.test(e.name)) walk(join(dir, e.name)); continue; }
      const p = join(dir, e.name), ext = extname(e.name);
      if (!e.isFile() || !CODE.has(ext) || /\.(test|spec)\./.test(e.name) || statSync(p).size > 1e6) continue;
      const file = relative(root, p), text = readFileSync(p, "utf8");
      const line = (i) => text.slice(0, i).split("\n").length;
      const route = (method, path, i) => routes.push({ method, path, file, line: line(i) });
      for (const m of text.matchAll(/\b(?:app|router|server|fastify)\.(get|post|put|patch|delete)\(\s*["'`](\/[^"'`]*)/g)) route(m[1].toUpperCase(), m[2], m.index);
      for (const m of text.matchAll(/@(?:app|router|bp)\.(get|post|put|patch|delete|route)\(\s*["'](\/[^"']*)/g)) route(m[1] === "route" ? "ANY" : m[1].toUpperCase(), m[2], m.index);
      const next = file.match(/(?:^|\/)app\/(?:(.*)\/)?route\.[jt]s$/);
      if (next) for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) route(m[1], "/" + (next[1] || ""), m.index);
      const pages = file.match(/(?:^|\/)pages\/(api\/.*)\.[jt]s$/);
      if (pages) route("ANY", "/" + pages[1].replace(/\/index$/, ""), 0);
      if (ext === ".sql") for (const m of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/gi)) tables.push({ name: m[1].replaceAll('"', ""), file, line: line(m.index) });
      if (ext === ".prisma") for (const m of text.matchAll(/^model\s+(\w+)/gm)) tables.push({ name: m[1], file, line: line(m.index) });
    }
  };
  walk(root);
  return { routes, tables };
}
export function markdown({ routes, tables }) {
  const list = (a, f) => a.map(f).join("\n") || "- none detected (does not prove there are none)";
  return `# API and database surface\n\nPattern-based findings [INFERRED]. Not runtime-verified.\n\n## Routes (${routes.length})\n${list(routes, (r) => `- ${r.method} ${r.path} (${r.file}:${r.line})`)}\n\n## Tables (${tables.length})\n${list(tables, (t) => `- ${t.name} (${t.file}:${t.line})`)}\n`;
}
if (process.argv[1]?.endsWith("surface.mjs")) {
  const [dir = ".", out = "bstm-reports"] = process.argv.slice(2);
  const r = surface(dir);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "surface.json"), JSON.stringify(r, null, 2));
  writeFileSync(join(out, "SURFACE.md"), markdown(r));
  console.log(`Found ${r.routes.length} routes, ${r.tables.length} tables -> ${out}/SURFACE.md`);
}
