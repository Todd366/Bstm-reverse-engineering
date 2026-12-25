import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { join, extname, relative, resolve } from "node:path";
const SKIP = /^(\.git|node_modules|dist|build|\.next|bstm-reports|tests?|__tests__|fixtures|examples)$/;
const CODE = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".sql", ".prisma"]);
export function surface(root) {
  root = resolve(root);
  const routes = [], tables = [], used = new Map(), mounts = new Map();
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP.test(e.name)) walk(join(dir, e.name)); continue; }
      const p = join(dir, e.name), ext = extname(e.name);
      if (!e.isFile() || !CODE.has(ext) || /\.(test|spec)\./.test(e.name) || statSync(p).size > 1e6) continue;
      const file = relative(root, p), text = readFileSync(p, "utf8");
      const line = (i) => text.slice(0, i).split("\n").length;
      const names = new Map();
      for (const m of text.matchAll(/(?:\b(?:const|let|var)\s+(\w+)\s*=\s*require\(\s*|\bimport\s+(\w+)\s+from\s+)["'](\.[^"']+)["']/g)) names.set(m[1] || m[2], m[3]);
      for (const m of text.matchAll(/\b(?:app|router|server)\.use\(\s*["'`](\/[^"'`]*)["'`]\s*,([^;\n]+)/g)) {
        const inline = [...m[2].matchAll(/require\(\s*["'](\.[^"']+)["']/g)].map((x) => x[1]);
        const named = (m[2].match(/\b\w+\b/g) || []).map((n) => names.get(n)).filter(Boolean);
        for (const spec of [...inline, ...named]) {
          const base = resolve(dir, spec);
          for (const c of [base, base + ".js", base + ".ts", base + ".mjs", join(base, "index.js"), join(base, "index.ts")]) {
            const key = relative(root, c);
            const list = mounts.get(key) || [];
            list.push({ prefix: m[1], from: file });
            mounts.set(key, list);
          }
        }
      }
      for (const m of text.matchAll(/(\w+)?\s*\.from\(\s*["'`]([a-z_]\w*)["'`]/g)) if (!/^(Buffer|Array|Uint8Array|storage)$/.test(m[1] || "")) used.set(m[2], used.get(m[2]) || file + ":" + line(m.index));
      for (const m of text.matchAll(/\b(?:FROM|INTO|UPDATE|JOIN)\s+([a-z_][a-z0-9_]*)/g)) used.set(m[1], used.get(m[1]) || file + ":" + line(m.index));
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
  const prefixes = (file, seen = new Set()) => {
    if (!mounts.has(file) || seen.has(file)) return [""];
    seen.add(file);
    return [...new Set(mounts.get(file).flatMap((m) => prefixes(m.from, new Set(seen)).map((p) => (p + m.prefix).replace(/\/+/g, "/"))))];
  };
  const full = routes.flatMap((r) => prefixes(r.file).map((p) => ({ ...r, path: (p + r.path).replace(/\/+/g, "/").replace(/(.)\/$/, "$1") })));
  return { routes: full, tables, referenced: [...used].sort().map(([name, at]) => ({ name, at })) };
}
export function markdown({ routes, tables, referenced = [] }) {
  const list = (a, f) => a.map(f).join("\n") || "- none detected (does not prove there are none)";
  return `# API and database surface\n\nPattern-based findings [INFERRED]. Not runtime-verified.\n\n## Tables referenced in code (${referenced.length})\n${list(referenced, (t) => `- ${t.name} (${t.at})`)}\n\n## Routes (${routes.length})\n${list(routes, (r) => `- ${r.method} ${r.path} (${r.file}:${r.line})`)}\n\n## Tables defined in schema files (${tables.length})\n${list(tables, (t) => `- ${t.name} (${t.file}:${t.line})`)}\n`;
}
if (process.argv[1]?.endsWith("surface.mjs")) {
  const [dir = ".", out = "bstm-reports"] = process.argv.slice(2);
  const r = surface(dir);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "surface.json"), JSON.stringify(r, null, 2));
  writeFileSync(join(out, "SURFACE.md"), markdown(r));
  console.log(`Found ${r.routes.length} routes, ${r.tables.length} defined tables, ${r.referenced.length} referenced -> ${out}/SURFACE.md`);
}
