// Renders check stills of a composition, using the same OneDrive workaround as render.mjs.
// Usage: node scripts/stills.mjs <composition-id> <out-dir> <frame> [frame ...]
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [comp, outDir, ...frames] = process.argv.slice(2);
const publicDir = join(tmpdir(), "compass-tryout-public");
if (!existsSync(join(publicDir, "compass-tryout.mp4"))) {
  rmSync(publicDir, { recursive: true, force: true });
  cpSync("public", publicDir, { recursive: true, dereference: true });
}
mkdirSync(outDir, { recursive: true });
for (const f of frames) {
  execFileSync(
    "npx",
    ["remotion", "still", comp, join(outDir, `f${String(f).padStart(4, "0")}.png`), `--frame=${f}`, "--gl=angle", "--license-key=free-license", `--public-dir=${publicDir}`, "--log=error"],
    { stdio: "inherit", shell: true },
  );
}
