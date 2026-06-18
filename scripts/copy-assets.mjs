// Post-build: guarantee "use client" is the first line in the compiled React
// entry files (Next.js requires the directive to be first in the module).
import { readFile, writeFile, readdir } from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const reactDir = resolve(root, "dist/react");

try {
  const files = (await readdir(reactDir)).filter((f) => f.endsWith(".js"));
  for (const f of files) {
    const p = join(reactDir, f);
    let code = await readFile(p, "utf8");
    code = code.replace(/^["']use strict["'];?\s*/m, "");
    code = code.replace(/^["']use client["'];?\s*/m, "");
    if (!code.startsWith('"use client"')) {
      code = '"use client";\n' + code;
    }
    await writeFile(p, code, "utf8");
  }
  console.log(`[theme-forge] normalized "use client" in ${files.length} react file(s)`);
} catch {
  /* react entry not built */
}
