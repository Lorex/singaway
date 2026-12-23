// node scripts/check-baggage.mjs <file.json>...  Each file is one carrier or an array of carriers.
import { readFileSync } from 'node:fs';
import { carrier, conflicts } from './baggage-schema.mjs';

let failed = false;
for (const file of process.argv.slice(2)) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(file + ': ' + err.message);
    failed = true;
    continue;
  }
  for (const raw of Array.isArray(data) ? data : [data]) {
    const result = carrier.safeParse(raw);
    const issues = result.success
      ? conflicts(result.data)
      : result.error.issues.map((i) => i.path.join('.') + ': ' + i.message);
    if (issues.length) {
      failed = true;
      console.error(`${file} ${raw?.iata}: ${issues.length} 個問題\n  ` + issues.slice(0, 30).join('\n  '));
    } else {
      const { checked, carry, special, status } = result.data;
      console.log(`OK ${raw.iata} ${status} checked=${checked.length} carry=${carry.length} special=${special.length}`);
    }
  }
}
if (failed) process.exitCode = 1;
