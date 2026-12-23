function clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
}

function rrToRational(rr) {
    if (!(rr > 0) || !Number.isFinite(rr)) return null;
    for (let b = 1; b <= 100; b++) {
        const scaled = rr * b;
        const a = Math.round(scaled);
        if (a > 0 && Math.abs(scaled - a) <= 1e-8 * Math.max(1, Math.abs(scaled))) {
            return { a: a, b: b };
        }
    }
    return null;
}

function diffusionPassRate(p, r, risk, target, dd) {
    const lossesToFail = 100 / risk;
    const winsToPass = lossesToFail * (target / dd);
    const variance = p * (1 - p) * Math.pow(r + 1, 2);
    const edge = p * r - (1 - p);
    if (variance <= 0) {
        return edge > 0 ? 1 : 0;
    }
    if (Math.abs(edge) < 1e-9) {
        return clamp(lossesToFail / (winsToPass + lossesToFail), 0, 1);
    }
    const theta = (2 * edge) / variance;
    let prob;
    if (theta > 0) {
        const num = 1 - Math.exp(-theta * lossesToFail);
        const den = 1 - Math.exp(-theta * (winsToPass + lossesToFail));
        prob = den === 0 ? 0 : num / den;
    } else {
        const alpha = -theta;
        const eA = Math.exp(-alpha * winsToPass);
        const eTotal = Math.exp(-alpha * (winsToPass + lossesToFail));
        const den = 1 - eTotal;
        prob = den === 0 ? 0 : (eA - eTotal) / den;
    }
    return clamp(prob, 0, 1);
}

function solveBanded(n, lower, upper, fillRow) {
    const bw = lower + upper;
    const A = new Array(n);
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        A[i] = new Float64Array(2 * bw + 1);
        fillRow(i, A[i], rhs, bw);
    }
    for (let k = 0; k < n; k++) {
        const pivot = A[k][bw];
        if (Math.abs(pivot) < 1e-18) return null;
        const maxI = Math.min(n - 1, k + lower);
        for (let i = k + 1; i <= maxI; i++) {
            const factor = A[i][bw + (k - i)] / pivot;
            if (factor === 0) continue;
            A[i][bw + (k - i)] = 0;
            const maxJ = Math.min(n - 1, k + upper);
            for (let j = k + 1; j <= maxJ; j++) {
                A[i][bw + (j - i)] -= factor * A[k][bw + (j - k)];
            }
            rhs[i] -= factor * rhs[k];
        }
    }
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
        let sum = rhs[i];
        const maxJ = Math.min(n - 1, i + upper);
        for (let j = i + 1; j <= maxJ; j++) sum -= A[i][bw + (j - i)] * x[j];
        x[i] = sum / A[i][bw];
    }
    return x;
}

function solveStaticExact(p, a, b, L, T) {
    const n = L + T - 1;
    if (n <= 0) return 0;
    const solved = solveBanded(n, b, a, function (i, row, rhs, bw) {
        const pos = i - (L - 1);
        row[bw] = 1;
        const win = pos + a;
        const loss = pos - b;
        if (win >= T) rhs[i] += p;
        else row[bw + (win - pos)] -= p;
        if (loss > -L) row[bw + (loss - pos)] -= (1 - p);
    });
    if (!solved) return null;
    return clamp(solved[L - 1], 0, 1);
}

function trailingLayout(L, T) {
    let count = 0;
    const peaks = new Array(L + 1);
    for (let peak = 0; peak <= L; peak++) {
        const floor = Math.min(peak - L, 0);
        const lo = floor + 1;
        const hi = T - 1;
        const width = Math.max(0, hi - lo + 1);
        peaks[peak] = { peak: peak, floor: floor, lo: lo, hi: hi, width: width, offset: count };
        count += width;
    }
    return { count: count, peaks: peaks };
}

function solveTrailingExact(p, a, b, L, T) {
    const layout = trailingLayout(L, T);
    if (layout.count > 20000) return { prob: null, capped: true };
    const peaks = layout.peaks;
    const n = layout.count;
    const val = new Float64Array(n);
    const lock = L;
    let updates = 0;
    const t0 = Date.now();

    function indexOf(peak, bal) {
        const info = peaks[peak];
        if (!info || bal < info.lo || bal > info.hi) return -1;
        return info.offset + (bal - info.lo);
    }

    for (let peak = lock; peak >= 0; peak--) {
        if (Date.now() - t0 > 50 || updates > 2000000) return { prob: null, capped: true };
        const info = peaks[peak];
        if (info.width <= 0) continue;
        const m = info.width;
        const bw = a + b;
        const A = new Array(m);
        const rhs = new Float64Array(m);
        for (let i = 0; i < m; i++) {
            A[i] = new Float64Array(2 * bw + 1);
            const bal = info.lo + i;
            A[i][bw] = 1;
            const steps = [{ d: a, pr: p }, { d: -b, pr: 1 - p }];
            for (let s = 0; s < 2; s++) {
                updates++;
                const nb = bal + steps[s].d;
                let np = Math.max(peak, nb);
                if (np > lock) np = lock;
                const floor = Math.min(np - L, 0);
                if (nb >= T) {
                    rhs[i] += steps[s].pr;
                } else if (nb <= floor) {
                    // fail
                } else if (np === peak) {
                    const j = nb - info.lo;
                    A[i][bw + (j - i)] -= steps[s].pr;
                } else {
                    const idx = indexOf(np, nb);
                    rhs[i] += steps[s].pr * (idx >= 0 ? val[idx] : 0);
                }
            }
        }
        for (let k = 0; k < m; k++) {
            const pivot = A[k][bw];
            if (Math.abs(pivot) < 1e-18) return { prob: null, capped: true };
            const maxI = Math.min(m - 1, k + bw);
            for (let i = k + 1; i <= maxI; i++) {
                const factor = A[i][bw + (k - i)] / pivot;
                if (factor === 0) continue;
                const maxJ = Math.min(m - 1, k + bw);
                for (let j = k; j <= maxJ; j++) {
                    A[i][bw + (j - i)] -= factor * A[k][bw + (j - k)];
                }
                rhs[i] -= factor * rhs[k];
            }
        }
        const x = new Float64Array(m);
        for (let i = m - 1; i >= 0; i--) {
            let sum = rhs[i];
            const maxJ = Math.min(m - 1, i + bw);
            for (let j = i + 1; j <= maxJ; j++) sum -= A[i][bw + (j - i)] * x[j];
            x[i] = sum / A[i][bw];
        }
        for (let i = 0; i < m; i++) val[info.offset + i] = x[i];
    }
    const startIdx = indexOf(0, 0);
    if (startIdx < 0) return { prob: null, capped: true };
    return { prob: clamp(val[startIdx], 0, 1), capped: false };
}

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

function monteCarloTrailing(p, a, b, L, T, seed) {
    const rand = mulberry32(seed);
    const maxPaths = 20000;
    const maxSteps = 5000;
    const t0 = Date.now();
    let passes = 0;
    let done = 0;
    for (let i = 0; i < maxPaths; i++) {
        if (Date.now() - t0 > 80) break;
        let bal = 0;
        let peak = 0;
        let passed = false;
        for (let s = 0; s < maxSteps; s++) {
            bal += rand() < p ? a : -b;
            if (bal > peak) peak = bal;
            if (peak > L) peak = L;
            const floor = Math.min(peak - L, 0);
            if (bal >= T) {
                passed = true;
                break;
            }
            if (bal <= floor) break;
        }
        done++;
        if (passed) passes++;
    }
    return done > 0 ? passes / done : 0;
}

/**
 * Exact discrete pass-rate solver for a 1-step evaluation.
 * Static uses a banded linear solve; trailing uses 2-D DP over (balance, peak).
 * Falls back to the diffusion formula or seeded Monte Carlo and sets approx.
 */
function estimatePassRate(winRatePct, rr, riskPctOfDD, targetPct, drawdownPct, ddType) {
    if (
        winRatePct === null || rr === null || riskPctOfDD === null ||
        targetPct === null || drawdownPct === null
    ) {
        return { prob: null, edge: null, approx: false };
    }

    const p = clamp(winRatePct / 100, 0, 1);
    const r = Math.max(rr, 0);
    const risk = Math.max(riskPctOfDD, 0);
    const target = Math.max(targetPct, 0);
    const dd = Math.max(drawdownPct, 0);
    const trailing = ddType === 'trailing';

    const edge = p * r - (1 - p);

    if (risk <= 0 || target <= 0 || dd <= 0) {
        return { prob: null, edge: edge, approx: false };
    }
    if (p === 0 || r === 0) {
        return { prob: 0, edge: edge, approx: false };
    }
    if (p === 1) {
        return { prob: 1, edge: edge, approx: false };
    }

    const rat = rrToRational(r);
    if (!rat) {
        return { prob: diffusionPassRate(p, r, risk, target, dd), edge: edge, approx: true };
    }

    const L = Math.ceil(100 / risk * rat.b - 1e-9);
    const T = Math.ceil(100 / risk * target / dd * rat.b - 1e-9);

    if (!trailing) {
        if (L + T > 4000) {
            return { prob: diffusionPassRate(p, r, risk, target, dd), edge: edge, approx: true };
        }
        const exact = solveStaticExact(p, rat.a, rat.b, L, T);
        if (exact === null) {
            return { prob: diffusionPassRate(p, r, risk, target, dd), edge: edge, approx: true };
        }
        return { prob: exact, edge: edge, approx: false };
    }

    const trail = solveTrailingExact(p, rat.a, rat.b, L, T);
    if (!trail.capped && trail.prob !== null) {
        return { prob: trail.prob, edge: edge, approx: false };
    }

    const seed = ((Math.round(p * 1e6) * 73856093) ^ (rat.a * 19349663) ^ (rat.b * 83492791) ^ (L * 39916801) ^ (T * 479001599)) >>> 0;
    const mc = monteCarloTrailing(p, rat.a, rat.b, L, T, seed || 1);
    return { prob: clamp(mc, 0, 1), edge: edge, approx: true };
}

export { estimatePassRate, clamp };
