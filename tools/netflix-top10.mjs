// Builds small per-country files from Netflix's official weekly Top 10 (top10.netflix.com).
// The source file has every week since 2021 (~30 MB); the app only needs the latest week per country.
// Output: charts/netflix/<ISO2>.json  { country, week, films: [{rank,title}], tv: [{rank,title,season}] }
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { Readable } from 'node:stream';

const SOURCE = 'https://www.netflix.com/tudum/top10/data/all-weeks-countries.tsv';
const OUT = path.join(process.cwd(), 'charts', 'netflix');

const res = await fetch(SOURCE, { headers: { 'User-Agent': 'nox-player-downloads chart job' } });
if (!res.ok) throw new Error(`Netflix Top 10 download failed: HTTP ${res.status}`);

const latest = new Map(); // iso2 -> { country, week, films, tv }
const rl = readline.createInterface({ input: Readable.fromWeb(res.body), crlfDelay: Infinity });
let header = null;
for await (const line of rl) {
  const cols = line.split('\t');
  if (!header) {
    header = Object.fromEntries(cols.map((c, i) => [c.trim(), i]));
    for (const k of ['country_name', 'country_iso2', 'week', 'category', 'weekly_rank', 'show_title', 'season_title'])
      if (!(k in header)) throw new Error(`Unexpected file format, column missing: ${k}`);
    continue;
  }
  const iso = (cols[header.country_iso2] || '').trim().toUpperCase();
  const week = (cols[header.week] || '').trim();
  if (!/^[A-Z]{2}$/.test(iso) || !/^\d{4}-\d{2}-\d{2}$/.test(week)) continue;
  let entry = latest.get(iso);
  if (!entry || week > entry.week) {
    entry = { country: cols[header.country_name].trim(), week, films: [], tv: [] };
    latest.set(iso, entry);
  }
  if (week !== entry.week) continue;
  const rank = Number(cols[header.weekly_rank]);
  const title = (cols[header.show_title] || '').trim();
  const season = (cols[header.season_title] || '').trim();
  const isFilm = /^films/i.test(cols[header.category] || '');
  if (!title || !rank) continue;
  if (isFilm) entry.films.push({ rank, title });
  else entry.tv.push({ rank, title, season: season && season !== 'N/A' ? season : undefined });
}

if (latest.size < 20) throw new Error(`Only ${latest.size} countries found – not overwriting the published files`);

fs.mkdirSync(OUT, { recursive: true });
const index = [];
for (const [iso, e] of [...latest.entries()].sort()) {
  e.films.sort((a, b) => a.rank - b.rank);
  e.tv.sort((a, b) => a.rank - b.rank);
  fs.writeFileSync(path.join(OUT, `${iso}.json`), JSON.stringify(e));
  index.push({ iso, country: e.country, week: e.week });
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ source: 'top10.netflix.com', countries: index }));
console.log(`Wrote ${latest.size} countries, latest week ${index.map((i) => i.week).sort().pop()}`);
