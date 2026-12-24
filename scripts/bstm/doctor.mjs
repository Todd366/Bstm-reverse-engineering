import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const run = (c, a) => { try { return execFileSync(c, a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return null; } };
export function nodeOk(v) {
  const [a, b, c] = v.replace(/^v/, "").split(".").map(Number);
  const n = a * 1e6 + b * 1e3 + c;
  return (a === 22 && n >= 22023004) || (a === 24 && n >= 24022001) || n >= 26012001;
}
if (process.argv[1]?.endsWith("doctor.mjs")) {
  const npm = run("npm", ["-v"]);
  const checks = [
    ["Node " + process.version, nodeOk(process.version), true],
    ["npm " + npm + " (pinned 11.16.0)", npm === "11.16.0", false],
    ["Git repository", run("git", ["rev-parse", "HEAD"]) !== null, false],
    ["LICENSE present", existsSync("LICENSE"), true],
    ["Third-party notices", existsSync("THIRD_PARTY_NOTICES.md"), true],
    ["Upstream identity", JSON.parse(readFileSync("package.json")).name === "rea-agents", true],
    ["BSTM metadata", existsSync("bstm/project.json"), true],
  ];
  for (const [n, ok, req] of checks) console.log(ok ? "PASS" : req ? "FAIL" : "WARN", n);
  process.exit(checks.some(([, ok, req]) => req && !ok) ? 1 : 0);
}
