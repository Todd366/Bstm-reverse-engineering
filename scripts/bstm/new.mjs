import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";

const SERVER = `import http from "node:http";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
const dir = new URL(".", import.meta.url);
const cfg = JSON.parse(readFileSync(new URL("app.json", dir)));
export function createServer(db = new URL("data.json", dir)) {
  const load = () => (existsSync(db) ? JSON.parse(readFileSync(db)) : []);
  const save = (rows) => { const tmp = new URL(db.href + ".tmp"); writeFileSync(tmp, JSON.stringify(rows)); renameSync(tmp, db); };
  return http.createServer((req, res) => {
    const send = (code, body, type = "application/json") => { res.writeHead(code, { "content-type": type + "; charset=utf-8" }); res.end(type === "application/json" ? JSON.stringify(body) : body); };
    if (!/^(localhost|127\\.0\\.0\\.1)(:\\d+)?$/.test(req.headers.host || "")) return send(403, { error: "forbidden" });
    if (req.method === "GET" && req.url === "/") return send(200, readFileSync(new URL("index.html", dir)), "text/html");
    if (req.method === "GET" && req.url === "/api/config") return send(200, cfg);
    if (req.method === "GET" && req.url === "/api/items") return send(200, load());
    if (req.method === "DELETE" && req.url.startsWith("/api/items/")) { save(load().filter((r) => r.id !== req.url.slice(11))); return send(200, { ok: true }); }
    if (req.method === "POST" && req.url === "/api/items") {
      if (!(req.headers["content-type"] || "").startsWith("application/json")) return send(415, { error: "json only" });
      let body = "";
      req.on("data", (c) => { body += c; if (body.length > 10000) req.destroy(); });
      req.on("end", () => {
        try {
          const input = JSON.parse(body);
          const item = { id: randomUUID() };
          for (const f of cfg.fields) item[f] = String(input[f] ?? "").trim().slice(0, 500);
          if (!cfg.fields.some((f) => item[f])) return send(400, { error: "empty" });
          save([...load(), item]);
          send(201, item);
        } catch { send(400, { error: "bad request" }); }
      });
      return;
    }
    send(404, { error: "not found" });
  });
}
if (process.argv[1]?.endsWith("server.mjs")) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, "127.0.0.1", () => console.log(cfg.name + " running: http://localhost:" + port));
}
`;

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>App</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f3f7f9;color:#0d1f24;font-family:system-ui,sans-serif}header{background:linear-gradient(135deg,#0d5b3a,#00708f);color:#fff;padding:20px;border-radius:0 0 28px 28px;display:flex;justify-content:space-between;align-items:center}h1{margin:0;font-size:1.4rem}main{padding:16px;max-width:560px;margin:auto}form,article{background:#fff;border:1px solid #dbe5e9;border-radius:18px;padding:16px;margin-bottom:12px;overflow-wrap:anywhere}input{width:100%;padding:12px;margin:4px 0 12px;border:1px solid #cfdde2;border-radius:12px;font-size:16px}button{background:#00708f;color:#fff;border:0;border-radius:14px;padding:12px 18px;font-weight:700;font-size:16px}header button{background:#fff;color:#00708f}form button{width:100%}article button{background:#fff;color:#00708f;border:2px solid #00708f}footer{text-align:center;padding:16px;color:#566}</style>
<header><h1 id="title"></h1><button id="lang">Setswana</button></header><main><form id="form"></form><div id="list"></div></main><footer>A BSTM Ecosystem app</footer>
<script>
const T={en:{save:"Save",del:"Delete",other:"Setswana",fail:"Could not save"},tn:{save:"Boloka",del:"Phimola",other:"English",fail:"Ga e a bolokega"}};
let lang="en",cfg;
const $=(id)=>document.getElementById(id),el=(t,x)=>{const e=document.createElement(t);if(x)e.textContent=x;return e};
const kind=(n)=>/date|day/.test(n)&&!/days/.test(n)?"date":/time/.test(n)?"time":/phone|cell/.test(n)?"tel":/email/.test(n)?"email":/price|amount|qty|quantity|total/.test(n)?"number":"text";
function build(){const f=$("form");f.textContent="";for(const n of cfg.fields){const l=el("label",n),i=el("input");i.name=n;i.type=kind(n);if(i.type==="number")i.step="any";l.append(i);f.append(l)}f.append(el("button",T[lang].save));$("lang").textContent=T[lang].other}
async function list(){const rows=await (await fetch("/api/items")).json(),box=$("list");box.textContent="";for(const r of rows.reverse()){const a=el("article");for(const n of cfg.fields)a.append(el("div",n+": "+r[n]));const b=el("button",T[lang].del);b.onclick=async()=>{await fetch("/api/items/"+r.id,{method:"DELETE"});list()};a.append(b);box.append(a)}}
$("form").onsubmit=async(e)=>{e.preventDefault();const res=await fetch("/api/items",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});if(!res.ok)return alert(T[lang].fail);e.target.reset();list()};
$("lang").onclick=()=>{lang=lang==="en"?"tn":"en";build();list()};
fetch("/api/config").then(r=>r.json()).then(c=>{cfg=c;document.title=$("title").textContent=c.name;build();list()});
</script></html>
`;

export function create(name, fields, base = join(homedir(), "bstm-apps")) {
  const slug = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw new Error('Give a name: bstm-new "Salon Booking" name phone date');
  const clean = [...new Set((fields.length ? fields : ["name", "phone", "notes"]).map((f) => f.toLowerCase().replace(/[^a-z0-9_]/g, "")).filter((f) => f && f !== "id"))];
  if (!clean.length) throw new Error("No usable field names");
  const dir = join(resolve(base), slug);
  if (existsSync(dir)) throw new Error("Already exists, not overwriting: " + dir);
  mkdirSync(dir, { recursive: true });
  const files = { "app.json": JSON.stringify({ name, fields: clean }, null, 2), "server.mjs": SERVER, "index.html": PAGE, "package.json": JSON.stringify({ name: slug, private: true, type: "module", scripts: { start: "node server.mjs" } }, null, 2), ".gitignore": "data.json\ndata.json.tmp\n", "README.md": `# ${name}\nRun: npm start (http://localhost:3000). Local only: no login, not deployed.\n` };
  for (const [f, c] of Object.entries(files)) writeFileSync(join(dir, f), c);
  return dir;
}
if (process.argv[1]?.endsWith("new.mjs")) {
  try { const [name, ...fields] = process.argv.slice(2); console.log(create(name, fields)); }
  catch (e) { console.error(e.message); process.exit(1); }
}
