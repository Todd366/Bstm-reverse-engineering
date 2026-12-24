import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { join, extname, relative, resolve } from "node:path";
const SKIP = new Set([".git", "node_modules", "dist", "bstm-reports", ".turbo"]);
const LANG = { ".ts": "TypeScript", ".tsx": "TypeScript", ".mts": "TypeScript", ".js": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript", ".py": "Python", ".java": "Java", ".kt": "Kotlin", ".swift": "Swift", ".c": "C", ".cpp": "C++", ".h": "C/C++ header", ".rs": "Rust", ".go": "Go", ".sh": "Shell", ".sql": "SQL", ".html": "HTML", ".css": "CSS" };
export function analyze(root) {
  root = resolve(root);
  if (!statSync(root).isDirectory()) throw new Error("Not a directory: " + root);
  const r = { target: root.split("/").pop(), files: 0, bytes: 0, languages: {}, modules: {}, manifests: [], tests: 0, docs: 0, unreadable: [], imports: {} };
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const p = join(dir, e.name), rel = relative(root, p);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.isFile()) continue; // symlinks are never followed
      const size = statSync(p).size, lang = LANG[extname(e.name)];
      r.files++; r.bytes += size;
      if (lang) r.languages[lang] = (r.languages[lang] || 0) + 1;
      const parts = rel.split("/");
      const mod = parts.length > 2 ? parts.slice(0, 2).join("/") : parts.length > 1 ? parts[0] : "(root)";
      r.modules[mod] = (r.modules[mod] || 0) + 1;
      if (/(^|\/)(tests?|__tests__)\/|\.(test|spec)\./.test(rel)) r.tests++;
      if (extname(e.name) === ".md") r.docs++;
      if (e.name === "package.json") {
        try { const j = JSON.parse(readFileSync(p, "utf8")); r.manifests.push({ path: rel, name: j.name ?? null, dependencies: Object.keys(j.dependencies || {}), devDependencies: Object.keys(j.devDependencies || {}), scripts: Object.keys(j.scripts || {}) }); }
        catch { r.unreadable.push(rel); }
      }
      if ((lang === "TypeScript" || lang === "JavaScript") && size < 1e6 && parts[0] === "src") {
        for (const m of readFileSync(p, "utf8").matchAll(/^(?:import|export)\b[^;'"]*?from\s+["'](\.[^"']+)["']/gm)) {
          const to = relative(root, resolve(dir, m[1])).split("/").slice(0, 2).join("/").replace(/\.[cm]?[jt]s$/, "");
          const from = parts.slice(0, 2).join("/").replace(/\.[cm]?[jt]s$/, "");
          if (to !== from) { const k = from + " -> " + to; r.imports[k] = (r.imports[k] || 0) + 1; }
        }
      }
    }
  };
  walk(root);
  return r;
}
const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
export function spec(r) {
  const list = (a) => a.map(([k, v]) => `- ${k}: ${v}`).join("\n") || "- none found";
  return `# Reconstruction specification: ${r.target}\n\n## [CONFIRMED] Inventory\n- Files: ${r.files}\n- Test files (by path): ${r.tests}\n- Markdown docs: ${r.docs}\n\n## [CONFIRMED] Languages (files)\n${list(top(r.languages, 20))}\n\n## [CONFIRMED] Declared dependencies\n${r.manifests.map((m) => `- ${m.path}: ${m.dependencies.join(", ") || "none"}`).join("\n") || "- none found"}\n\n## [INFERRED] Module relationships (relative imports under src/)\n${list(top(r.imports, 25))}\n\n## [UNKNOWN]\n- Runtime behaviour, data flows, APIs and database schema were not analysed.\n\n## [PROPOSED] Next steps\n- Review the most connected modules first, then write behaviour tests before reimplementing.\n`;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export function html(r) {
  const card = (t, rows) => `<section><h2>${t}</h2><table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("")}</table></section>`;
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BSTM-RE: ${esc(r.target)}</title><style>body{margin:0;background:#f3f7f9;color:#0d1f24;font-family:system-ui,sans-serif}header{background:linear-gradient(135deg,#0d5b3a,#00708f);color:#fff;padding:24px 20px;border-radius:0 0 28px 28px}main{padding:16px;max-width:720px;margin:auto}section{background:#fff;border:1px solid #dbe5e9;border-radius:18px;padding:16px;margin-bottom:14px}h2{color:#00708f;margin:0 0 8px}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-top:1px solid #eef3f5;overflow-wrap:anywhere}td+td{text-align:right;font-weight:700}footer{text-align:center;padding:16px;color:#566}</style><header><h1>BSTM Reverse Engineering</h1>${esc(r.target)}</header><main>${card("Overview", [["Files", r.files], ["Test files", r.tests], ["Docs", r.docs]])}${card("Languages", top(r.languages, 12))}${card("Modules", top(r.modules, 15))}${card("Links (inferred)", top(r.imports, 15))}</main><footer>A BSTM Ecosystem tool · built on REA (MIT)</footer>`;
}
if (process.argv[1]?.endsWith("analyze.mjs")) {
  const [dir = ".", out = "bstm-reports"] = process.argv.slice(2);
  const r = analyze(dir);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "report.json"), JSON.stringify(r, null, 2));
  writeFileSync(join(out, "SPEC.md"), spec(r));
  writeFileSync(join(out, "report.html"), html(r));
  console.log(`Analysed ${r.files} files -> ${out}/`);
}
