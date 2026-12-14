#!/usr/bin/env node
// Phase 1.11.4: secret scan. Checks tracked text files for key-like patterns.
// It blocks obvious committed secrets. It does not replace a full scanner later.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PATTERNS = [
  { name: "OpenAI-style key", re: /sk-[A-Za-z0-9_-]{20,}/ },
  { name: "Anthropic-style key", re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "Google API key", re: /AIza[0-9A-Za-z_-]{20,}/ },
  { name: "GitHub token", re: /gh[pousr]_[A-Za-z0-9]{20,}/ },
  { name: "Private key block", re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  {
    name: "Hardcoded secret assignment",
    re: /(api[_-]?key|secret|password)\s*[:=]\s*['"][^'"]{12,}['"]/i,
  },
];

const SKIP =
  /(^|\/|\\)(\.env\.example|check-secrets\.mjs|pnpm-lock\.yaml)$|(^|\/|\\)test\.[mc]?[tj]sx?$|(^|\/|\\)[^\\/]*\.test\.[tj]sx?$|(^|\/|\\)tests?(\/|\\)/i;

let files = [];
try {
  files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);
} catch {
  files = [];
}
const textExt = /\.(ts|tsx|js|mjs|json|md|yml|yaml|toml|env|example|prisma)$/i;
const targets = files.filter((f) => textExt.test(f) && !SKIP.test(f));

let hits = 0;
for (const file of targets) {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  for (const pattern of PATTERNS) {
    if (pattern.re.test(text)) {
      console.log(`FOUND ${pattern.name} in ${file}`);
      hits++;
    }
  }
}
if (hits > 0) {
  console.log(`Secret scan failed: ${hits} hit(s). Remove the secret. Use env vars instead.`);
  process.exit(1);
}
console.log(`Secret scan passed. Checked ${targets.length} files. No key-like patterns found.`);
