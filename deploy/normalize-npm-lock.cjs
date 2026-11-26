const fs = require('node:fs');

const [lockPath, registry] = process.argv.slice(2);
if (!lockPath || !registry) {
  throw new Error('Usage: node normalize-npm-lock.cjs <lockfile> <registry>');
}
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
const base = registry.replace(/\/+$/, '');
for (const item of Object.values(lock.packages || {})) {
  if (typeof item.resolved !== 'string') continue;
  item.resolved = item.resolved.replace(
    /^https?:\/\/(?:bnpm\.byted\.org|registry\.npmjs\.org)\//,
    `${base}/`,
  );
}
fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
