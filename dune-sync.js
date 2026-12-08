#!/usr/bin/env node
/**
 * Pushes dune/queries/<id>-<name>.sql to the matching saved query on Dune when the SQL differs.
 * The repo is the source of truth: never edit these queries in Dune's web editor.
 * Needs DUNE_API_KEY (blockchain_explorators team key). `--check` only reports drift.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { fetchJson } = require('./fetch-util');

const API = 'https://api.dune.com/api/v1';
const DIR = path.join(__dirname, 'dune', 'queries');

/** "9266599-name.sql" → 9266599, otherwise null. */
const queryId = (file) => {
    const m = /^(\d+)-[a-z0-9-]+\.sql$/.exec(file);
    return m ? Number(m[1]) : null;
};
const norm = (sql) => String(sql ?? '').replace(/\r\n/g, '\n').trim();

const main = async () => {
    const key = process.env.DUNE_API_KEY;
    if (!key) throw new Error('DUNE_API_KEY is not set');
    const check = process.argv.includes('--check');
    const headers = { 'X-Dune-API-Key': key, 'Content-Type': 'application/json' };
    const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
    const bad = files.filter((f) => queryId(f) === null);
    if (bad.length) throw new Error(`file names must be <id>-<name>.sql: ${bad.join(', ')}`);

    let changed = 0;
    for (const file of files) {
        const id = queryId(file), local = norm(fs.readFileSync(path.join(DIR, file), 'utf8'));
        const remote = await fetchJson(`${API}/query/${id}`, { headers, includeErrBody: true, baseDelayMs: 5000 });
        if (norm(remote.query_sql) === local) continue;
        changed++;
        if (check) { console.log(`drift: ${file} differs from Dune query ${id}`); continue; }
        await fetchJson(`${API}/query/${id}`, { method: 'PATCH', headers, body: JSON.stringify({ query_sql: local + '\n' }), includeErrBody: true, baseDelayMs: 5000 });
        console.log(`updated Dune query ${id} from ${file}`);
    }
    console.log(`${files.length} queries checked, ${changed} ${check ? 'drifted' : 'updated'}.`);
    if (check && changed) process.exitCode = 1;
};

if (require.main === module) main().catch((e) => { console.error(`dune-sync.js failed: ${e.message}`); process.exit(1); });

module.exports = { queryId, norm };
