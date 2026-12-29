'use strict';

const fs = require('fs');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isNum = (v) => isFiniteNum(v) && v >= 0;
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isIso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

const num = (v, what) => {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    if (what !== undefined) {
        if (!isNum(n)) throw new Error(`missing or invalid ${what}`);
        return n;
    }
    return Number.isFinite(n) ? n : null;
};

const fetchJson = async (url, {
    method = 'GET',
    headers = { Accept: 'application/json' },
    body,
    retries = 3,
    timeoutMs = 30000,
    baseDelayMs = 1000,
    paceMs = 0,
    includeErrBody = false
} = {}) => {
    // Named in errors because one feed can call several addresses. No query string, it can hold a key
    const { host, pathname } = new URL(url);
    let lastErr;
    for (let attempt = 1; attempt <= retries; attempt++) {
        if (paceMs) await sleep(paceMs);
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
            const res = await fetch(url, { method, headers, body, signal: ctrl.signal });
            if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
            if (!res.ok) {
                const detail = includeErrBody ? `: ${(await res.text()).slice(0, 200)}` : '';
                throw new Error(`HTTP ${res.status}${detail}`);
            }
            return await res.json();
        } catch (e) {
            lastErr = e.name === 'AbortError' ? new Error('timed out') : e;
            if (/HTTP 4(?!29)/.test(lastErr.message)) break;
            if (attempt < retries) await sleep(baseDelayMs * attempt);
        } finally {
            clearTimeout(timer);
        }
    }
    throw new Error(`${lastErr.message} from ${host}${pathname}`);
};

// A failed feed keeps its last good file and the job stays green, so warn on the run page (GitHub reads ::warning::)
const runFeed = async ({ name, outFile, load, select, summary }) => {
    let raw, out;
    try { raw = await load(); }
    catch (e) { console.error(`::warning::${name}: fetch failed (${e.message}). Keeping the existing ${outFile}.`); return; }
    try { out = select(raw); }
    catch (e) { console.error(`::warning::${name}: unexpected response (${e.message}). Keeping the existing ${outFile}.`); return; }
    fs.writeFileSync(path.join(__dirname, outFile), JSON.stringify(out, null, 2) + '\n');
    console.log(`${outFile}: ${summary(out)}`);
};

module.exports = { sleep, isFiniteNum, isNum, isDate, isIso, num, fetchJson, runFeed };
