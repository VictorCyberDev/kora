import { readFileSync } from "node:fs";

const register = JSON.parse(
  readFileSync(
    new URL("../third_party/runtime-adoption.json", import.meta.url),
    "utf8",
  ),
);
const lock = readFileSync(
  new URL("../pnpm-lock.yaml", import.meta.url),
  "utf8",
);
const allowed = new Set(register.allowedLicenses);
const failures = [];

for (const entry of register.adopted) {
  const manifest = JSON.parse(readFileSync(entry.declaredIn, "utf8"));
  const declared = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
  }[entry.package];
  if (declared !== entry.range)
    failures.push(
      `${entry.package}: register range ${entry.range} != ${String(declared)} in ${entry.declaredIn}`,
    );
  if (!lock.includes(`${entry.package}@${entry.resolved}`))
    failures.push(
      `${entry.package}: resolved version ${entry.resolved} is absent from pnpm-lock.yaml`,
    );
  if (!allowed.has(entry.license))
    failures.push(`${entry.package}: license ${entry.license} is not approved`);
  if (!entry.use || !entry.decision)
    failures.push(`${entry.package}: use and decision are required`);
}

if (
  new Set(register.adopted.map((entry) => entry.package)).size !==
  register.adopted.length
)
  failures.push("adopted package entries must be unique");
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(
  `Open-source adoption register verified (${register.adopted.length} adopted components).`,
);
