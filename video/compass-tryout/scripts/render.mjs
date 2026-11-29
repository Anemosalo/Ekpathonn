// Renders the video. OneDrive marks files in public/ as cloud files, which
// Remotion mistakes for symlinks (EPERM on Windows). So public/ is first
// copied to a local temp folder outside OneDrive and rendered from there.
// Usage: node scripts/render.mjs [composition-id] [output]
import { execFileSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [comp = "CompassTryOut", output = "out/compass-tryout-final.mp4"] =
  process.argv.slice(2);
const publicDir = join(tmpdir(), "compass-tryout-public");
rmSync(publicDir, { recursive: true, force: true });
cpSync("public", publicDir, { recursive: true, dereference: true });

execFileSync(
  "npx",
  ["remotion", "render", comp, output, "--license-key=free-license", `--public-dir=${publicDir}`],
  { stdio: "inherit", shell: true },
);
