const base = process.env.API_BASE ?? "http://127.0.0.1:4000";
const concurrency = Number(process.env.LOAD_CONCURRENCY ?? 4);
const rounds = Number(process.env.LOAD_ROUNDS ?? 5);
const slug = process.env.LOAD_SHOP_SLUG ?? "phase-sixteen-shop";

async function timed(path) {
  const started = Date.now();
  const response = await fetch(`${base}${path}`);
  return { path, status: response.status, ms: Date.now() - started };
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

const paths = ["/health", "/api/v1/public/shops?limit=20", `/api/v1/public/shops/${slug}/products?limit=20`];
const results = [];

for (let round = 0; round < rounds; round += 1) {
  const batch = [];
  for (let worker = 0; worker < concurrency; worker += 1) {
    for (const path of paths) {
      batch.push(timed(path));
    }
  }
  results.push(...(await Promise.all(batch)));
}

const failures = results.filter((row) => row.status >= 500);
const limited = results.filter((row) => row.status === 429);
const byPath = {};
for (const row of results) {
  byPath[row.path] ??= { times: [], statuses: {} };
  byPath[row.path].times.push(row.ms);
  byPath[row.path].statuses[row.status] = (byPath[row.path].statuses[row.status] ?? 0) + 1;
}

console.log(
  JSON.stringify(
    {
      base,
      concurrency,
      rounds,
      requests: results.length,
      serverErrors: failures.length,
      rateLimited: limited.length,
      paths: Object.fromEntries(
        Object.entries(byPath).map(([path, row]) => [
          path,
          {
            count: row.times.length,
            statuses: row.statuses,
            p50: percentile(row.times, 50),
            p95: percentile(row.times, 95),
            max: Math.max(...row.times),
          },
        ]),
      ),
    },
    null,
    2,
  ),
);

if (failures.length > 0) {
  process.exitCode = 1;
}
