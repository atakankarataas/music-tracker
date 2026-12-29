// Opt-in, read-only: NODE_ENV=production node --env-file=.env scripts/test-song-identity.cjs
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const assert = require('node:assert/strict');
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
  try {
    const title = async (value) => (await sql`SELECT public.music_song_title(${value}) AS t`)[0].t;
    for (const [a, b, same] of [
      ['rockstar (feat. 21 Savage)', 'rockstar', true],
      ['Timeless (feat Playboi Carti)', 'Timeless (with Playboi Carti)', true],
      ['The Show Must Go On - Remastered 2011', 'The Show Must Go On', true],
      ['Still Loving You - 2015 - Remaster', 'Still Loving You', true],
      ['All The Stars (with SZA) - From "Black Panther: The Album"', 'All The Stars (with SZA)', true],
      ['Reminder (feat. A$AP Rocky & Young Thug) - Remix', 'Reminder - Remix', true],
      ['Reminder - Remix', 'Reminder', false],
      ['Fade - Live', 'Fade', false],
      ['Fade - From Live in Paris', 'Fade', false],
      ['Feels Like Home - Radio Edit', 'Feels Like Home', false],
      ['sex money feelings die - slowed version', 'sex money feelings die', false],
      ['Exit Music (For a Film)', 'Exit Music', false],
      ['From the Inside', '', false],
    ]) assert.equal(await title(a) === await title(b), same, `${a} / ${b}`);

    // Every version of a song must open the same page with the same total.
    const { getTrackDetail } = load('lib/data.ts');
    const { getDetailPageFeatures } = load('lib/detail-features.ts');
    const { getLegacyLibraryData } = load('lib/legacy-features.ts');
    const library = await getLegacyLibraryData({ mode: 'tracks', period: 'all', pageSize: 10 });
    const [split] = await sql`SELECT song_key, array_agg(DISTINCT spotify_id) AS ids, count(*)::int AS plays
      FROM music_read.scrobbles WHERE spotify_id IS NOT NULL GROUP BY song_key
      HAVING count(DISTINCT spotify_id) > 1 ORDER BY plays DESC LIMIT 1`;
    if (split) {
      for (const id of split.ids) {
        const [detail, features] = await Promise.all([getTrackDetail(id, true), getDetailPageFeatures('track', id, true, 'all')]);
        assert.equal(detail.totalPlays, split.plays);
        assert.equal(features.lifetimePlays, split.plays);
        assert.equal(features.legacy.totalPlays, split.plays);
      }
    }
    for (const item of library.items.slice(0, 3)) {
      assert.equal((await getTrackDetail(item.id, true)).totalPlays, item.count, item.title);
    }
    const [totals] = await sql`SELECT (SELECT sum(plays)::int FROM music_read.mv_music_track_totals) AS grouped,
      (SELECT count(*)::int FROM music_read.scrobbles) AS plays`;
    assert.equal(totals.grouped, totals.plays, 'grouping must neither lose nor invent plays');
    console.log('Song titles, version pages and play totals agree.');
  } finally { await sql.end(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
