// Opt-in, read-only: WEB_DB_URI must point at the pooled database.
// More page queries than connections once left a page loading forever.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const modules = new Map();
const originalLoad = Module._load;
function load(file) {
  const filename = path.resolve(file);
  if (modules.has(filename)) return modules.get(filename).exports;
  const mod = new Module(filename, module);
  modules.set(filename, mod);
  mod.paths = module.paths;
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
  return mod.exports;
}
Module._load = (request, ...rest) => {
  if (request === 'server-only') return {};
  if (request.startsWith('@/')) return load(`${request.slice(2)}.ts`);
  return originalLoad(request, ...rest);
};
(async () => {
  const { sql } = load('lib/db.ts');
  const { getInsightsData } = load('lib/data.ts');
  const { getGenreMood, getLegacyInsightsFeatures } = load('lib/legacy-features.ts');
  const { getListeningPatterns } = load('lib/listening-patterns.ts');
  const { getListeningEras } = load('lib/listening-eras.ts');
  const page = () => [getInsightsData(), getLegacyInsightsFeatures(), getGenreMood(6),
    getListeningPatterns('2026-01-01', '2026-01-30'), getListeningEras()];
  for (let round = 0; round < 4; round++) {
    let timer;
    const stalled = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Round ${round + 1} stalled`)), 14_000); });
    await Promise.race([Promise.all([...page(), ...page()]), stalled]);
    clearTimeout(timer);
  }
  console.log('Two pages at once finish.');
  await sql.end();
})().catch((error) => { console.error(error.message); process.exit(1); });
