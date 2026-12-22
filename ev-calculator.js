        (function () {
            'use strict';

            const DEFAULTS = {
                fee: 500,
                payout: 4000,
                passRate: 25,
                payoutProb: 60,
                winRate: 40,
                rr: 1.5,
                riskPct: 50,
                target: 6,
                drawdown: 4,
                dd: 'static'
            };

            const TRAILING_LABEL = 'Trailing (follows your peak balance after each trade, stops at the starting balance)';
            const STATIC_LABEL = 'Static (drawdown stays below the starting balance)';
            const ASSUMPTIONS_BASE = 'Assumes fixed risk per trade, independent trades, no fees or slippage, and no daily-loss, consistency or minimum-day rules. Those rules usually lower the real pass rate.';

            const els = {
                estimatorDetails: document.getElementById('estimator-details'),
                calcPassRate: document.getElementById('calc-pass-rate'),
                applyPassRate: document.getElementById('apply-pass-rate'),
                btnDdStatic: document.getElementById('btn-dd-static'),
                btnDdTrailing: document.getElementById('btn-dd-trailing'),
                ddTypeHint: document.getElementById('dd-type-hint'),
                edgePerTrade: document.getElementById('edge-per-trade'),
                fee: document.getElementById('eval-fee'),
                payout: document.getElementById('expected-payout'),
                passRate: document.getElementById('pass-rate'),
                passRateHint: document.getElementById('pass-rate-hint'),
                payoutProb: document.getElementById('payout-prob'),
                winRate: document.getElementById('win-rate'),
                rr: document.getElementById('rr-ratio'),
                riskPct: document.getElementById('risk-pct'),
                target: document.getElementById('profit-target'),
                drawdown: document.getElementById('max-drawdown'),
                evHero: document.getElementById('ev-hero'),
                evVerdict: document.getElementById('ev-verdict'),
                outEv: document.getElementById('out-ev'),
                outEvSub: document.getElementById('out-ev-sub'),
                evFormulaLive: document.getElementById('ev-formula-live'),
                outCombined: document.getElementById('out-combined'),
                outBreakeven: document.getElementById('out-breakeven'),
                outCostFunded: document.getElementById('out-cost-funded'),
                outRoi: document.getElementById('out-roi'),
                copyLinkBtn: document.getElementById('copy-link-btn'),
                resetBtn: document.getElementById('reset-btn'),
                assumptionsBox: document.getElementById('assumptions-box')
            };

            let drawdownType = DEFAULTS.dd;
            let usingEstimator = false;
            let lastApprox = false;
            let lastCalculatedPctStr = null;

            function parseNum(input) {
                const raw = input.value.trim();
                if (raw === '') return null;
                const n = Number(raw);
                return Number.isFinite(n) ? n : null;
            }

            function formatCurrency(val, signed) {
                const abs = Math.abs(val);
                const formatted = abs.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                });
                if (signed) {
                    if (val > 0) return '+$' + formatted;
                    if (val < 0) return '-$' + formatted;
                    return '$0.00';
                }
                return (val < 0 ? '-$' : '$') + formatted;
            }

            function formatMoneyPlain(val) {
                const abs = Math.abs(val);
                const formatted = abs.toLocaleString('en-US', {
                    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
                    maximumFractionDigits: 2
                });
                return (val < 0 ? '-$' : '$') + formatted;
            }

            function formatPercent(decimalVal, signed) {
                const pct = decimalVal * 100;
                const formatted = Math.abs(pct).toLocaleString('en-US', {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 2
                });
                if (signed) {
                    if (pct > 0) return '+' + formatted + '%';
                    if (pct < 0) return '-' + formatted + '%';
                    return '0.0%';
                }
                return (pct < 0 ? '-' : '') + formatted + '%';
            }

            function formatPctInput(decimalVal) {
                return (decimalVal * 100).toLocaleString('en-US', {
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 2
                }) + '%';
            }

            // EV-SOLVER-BEGIN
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
            // EV-SOLVER-END

            function setDrawdownType(nextType) {
                drawdownType = nextType === 'trailing' ? 'trailing' : 'static';
                syncDrawdownUI();
                updateEstimator(true);
                calculate();
            }

            function syncDrawdownUI() {
                const trailing = drawdownType === 'trailing';
                els.btnDdStatic.setAttribute('aria-pressed', String(!trailing));
                els.btnDdTrailing.setAttribute('aria-pressed', String(trailing));
                els.ddTypeHint.textContent = trailing ? TRAILING_LABEL : STATIC_LABEL;
                els.assumptionsBox.innerHTML = '<strong>Assumptions:</strong> ' + ASSUMPTIONS_BASE +
                    (trailing && usingEstimator ? ' ' + TRAILING_LABEL + '.' : '');
            }

            function syncApplyButton() {
                if (lastCalculatedPctStr === null) {
                    els.applyPassRate.hidden = true;
                    return;
                }
                const current = parseNum(els.passRate);
                const calcNum = Number(lastCalculatedPctStr);
                const matches = current !== null && Math.abs(current - calcNum) < 0.005;
                els.applyPassRate.hidden = matches;
            }

            function updateEstimator(applyToInput) {
                const est = estimatePassRate(
                    parseNum(els.winRate),
                    parseNum(els.rr),
                    parseNum(els.riskPct),
                    parseNum(els.target),
                    parseNum(els.drawdown),
                    drawdownType
                );

                if (est.edge === null) {
                    els.edgePerTrade.textContent = '—';
                } else if (Math.abs(est.edge) < 1e-9) {
                    els.edgePerTrade.textContent = '0.00R';
                } else {
                    const sign = est.edge > 0 ? '+' : '';
                    els.edgePerTrade.textContent = sign + est.edge.toFixed(2) + 'R';
                }

                if (est.prob === null) {
                    lastCalculatedPctStr = null;
                    els.calcPassRate.textContent = '—';
                    if (applyToInput) {
                        els.passRate.value = '';
                        usingEstimator = true;
                        lastApprox = false;
                    }
                } else {
                    const rounded = Math.round(est.prob * 10000) / 10000;
                    const pctStr = (rounded * 100).toFixed(2);
                    lastCalculatedPctStr = pctStr;
                    els.calcPassRate.textContent = (est.approx ? '≈' : '') + pctStr + '%';
                    if (applyToInput) {
                        els.passRate.value = pctStr;
                        usingEstimator = true;
                        lastApprox = !!est.approx;
                    }
                }

                els.passRateHint.textContent = usingEstimator
                    ? (lastApprox ? 'Approximate (≈) from calculator below' : 'Calculated from inputs below')
                    : 'Chance of passing the 1-step eval';
                syncDrawdownUI();
                syncApplyButton();
            }

            function renderLiveFormula(passRateDec, payoutProbDec, payout, fee, ev, approx) {
                if (passRateDec === null || payoutProbDec === null || payout === null || fee === null || ev === null) {
                    els.evFormulaLive.textContent = '—';
                    return;
                }
                const passTxt = (approx ? '≈' : '') + (passRateDec * 100).toFixed(2) + '%';
                els.evFormulaLive.textContent =
                    'EV = ' + passTxt +
                    ' × ' + formatPctInput(payoutProbDec) +
                    ' × ' + formatMoneyPlain(payout) +
                    ' − ' + formatMoneyPlain(fee) +
                    ' = ' + formatCurrency(ev, true);
            }

            function calculate() {
                const feeRaw = parseNum(els.fee);
                const payoutRaw = parseNum(els.payout);
                const passRaw = parseNum(els.passRate);
                const payoutProbRaw = parseNum(els.payoutProb);

                const fee = feeRaw === null ? null : Math.max(feeRaw, 0);
                const payout = payoutRaw === null ? null : Math.max(payoutRaw, 0);
                const passRateDec = passRaw === null ? null : clamp(passRaw, 0, 100) / 100;
                const payoutProbDec = payoutProbRaw === null ? null : clamp(payoutProbRaw, 0, 100) / 100;

                const combined = (passRateDec !== null && payoutProbDec !== null)
                    ? passRateDec * payoutProbDec
                    : null;

                const ev = (combined !== null && payout !== null && fee !== null)
                    ? (combined * payout) - fee
                    : null;

                const denomBreakeven = (payoutProbDec !== null && payout !== null)
                    ? payoutProbDec * payout
                    : 0;
                const breakeven = (fee !== null && denomBreakeven > 0)
                    ? fee / denomBreakeven
                    : null;

                const costPerFunded = (fee !== null && passRateDec !== null && passRateDec > 0)
                    ? fee / passRateDec
                    : null;

                const roi = (ev !== null && fee !== null && fee > 0)
                    ? ev / fee
                    : null;

                els.evHero.classList.remove('is-positive', 'is-negative');
                if (ev === null) {
                    els.outEv.textContent = '—';
                    els.evVerdict.textContent = 'Enter inputs';
                    els.outEvSub.textContent = 'Fill in fee, expected payout, pass rate, and payout probability';
                } else {
                    els.outEv.textContent = formatCurrency(ev, true);
                    if (ev > 0.004) {
                        els.evHero.classList.add('is-positive');
                        els.evVerdict.textContent = 'Positive EV';
                    } else if (ev < -0.004) {
                        els.evHero.classList.add('is-negative');
                        els.evVerdict.textContent = 'Negative EV';
                    } else {
                        els.evVerdict.textContent = 'Break-even';
                    }
                    const expectedGross = combined * payout;
                    els.outEvSub.textContent =
                        'Expected payout ' + formatCurrency(expectedGross, false) +
                        ' − Fee ' + formatCurrency(fee, false);
                }

                renderLiveFormula(passRateDec, payoutProbDec, payout, fee, ev, lastApprox && usingEstimator);

                els.outCombined.textContent = combined === null ? '—' : formatPercent(combined, false);

                els.outBreakeven.classList.remove('is-warn');
                if (breakeven === null) {
                    els.outBreakeven.textContent = '—';
                } else if (breakeven > 1) {
                    els.outBreakeven.textContent = formatPercent(breakeven, false) + ' (>100%)';
                    els.outBreakeven.classList.add('is-warn');
                } else {
                    els.outBreakeven.textContent = formatPercent(breakeven, false);
                }

                els.outCostFunded.textContent = costPerFunded === null
                    ? '—'
                    : formatCurrency(costPerFunded, false);

                els.outRoi.classList.remove('is-positive', 'is-negative');
                if (roi === null) {
                    els.outRoi.textContent = '—';
                } else {
                    els.outRoi.textContent = formatPercent(roi, true);
                    if (roi > 0.0001) els.outRoi.classList.add('is-positive');
                    else if (roi < -0.0001) els.outRoi.classList.add('is-negative');
                }
            }

            function loadFromQueryParams() {
                const params = new URLSearchParams(window.location.search);
                const map = [
                    ['fee', els.fee],
                    ['payout', els.payout],
                    ['passRate', els.passRate],
                    ['payoutProb', els.payoutProb],
                    ['winRate', els.winRate],
                    ['rr', els.rr],
                    ['riskPct', els.riskPct],
                    ['target', els.target],
                    ['drawdown', els.drawdown]
                ];

                for (const [key, input] of map) {
                    if (params.has(key)) {
                        const val = Number(params.get(key));
                        if (Number.isFinite(val) && val >= 0) {
                            input.value = String(val);
                        }
                    }
                }

                // Missing or unknown dd stays static so existing share links keep the static model.
                drawdownType = params.get('dd') === 'trailing' ? 'trailing' : 'static';
                const hasEstimatorParams = params.get('mode') === 'estimate' ||
                    ['winRate', 'rr', 'riskPct', 'target', 'drawdown', 'dd'].some(function (k) {
                        return params.has(k);
                    });

                if (hasEstimatorParams) {
                    els.estimatorDetails.open = true;
                }
                updateEstimator(hasEstimatorParams && !params.has('passRate'));
            }

            function buildShareUrl() {
                const url = new URL(window.location.href);
                const p = url.searchParams;
                p.delete('mode');
                if (els.fee.value !== '') p.set('fee', els.fee.value); else p.delete('fee');
                if (els.payout.value !== '') p.set('payout', els.payout.value); else p.delete('payout');
                if (els.payoutProb.value !== '') p.set('payoutProb', els.payoutProb.value); else p.delete('payoutProb');

                if (usingEstimator || els.estimatorDetails.open) {
                    if (usingEstimator) p.delete('passRate');
                    else if (els.passRate.value !== '') p.set('passRate', els.passRate.value);
                    else p.delete('passRate');
                    if (els.winRate.value !== '') p.set('winRate', els.winRate.value);
                    if (els.rr.value !== '') p.set('rr', els.rr.value);
                    if (els.riskPct.value !== '') p.set('riskPct', els.riskPct.value);
                    if (els.target.value !== '') p.set('target', els.target.value);
                    if (els.drawdown.value !== '') p.set('drawdown', els.drawdown.value);
                    if (drawdownType === 'trailing') p.set('dd', 'trailing');
                    else p.delete('dd');
                } else {
                    if (els.passRate.value !== '') p.set('passRate', els.passRate.value); else p.delete('passRate');
                    p.delete('winRate');
                    p.delete('rr');
                    p.delete('riskPct');
                    p.delete('target');
                    p.delete('drawdown');
                    p.delete('dd');
                }
                return url.toString();
            }

            function resetDefaults() {
                els.fee.value = String(DEFAULTS.fee);
                els.payout.value = String(DEFAULTS.payout);
                els.passRate.value = String(DEFAULTS.passRate);
                els.payoutProb.value = String(DEFAULTS.payoutProb);
                els.winRate.value = String(DEFAULTS.winRate);
                els.rr.value = String(DEFAULTS.rr);
                els.riskPct.value = String(DEFAULTS.riskPct);
                els.target.value = String(DEFAULTS.target);
                els.drawdown.value = String(DEFAULTS.drawdown);
                drawdownType = DEFAULTS.dd;
                usingEstimator = false;
                lastApprox = false;
                els.estimatorDetails.open = false;
                updateEstimator(false);
                calculate();
            }

            els.btnDdStatic.addEventListener('click', function () { setDrawdownType('static'); });
            els.btnDdTrailing.addEventListener('click', function () { setDrawdownType('trailing'); });
            els.applyPassRate.addEventListener('click', function () {
                updateEstimator(true);
                calculate();
            });

            els.passRate.addEventListener('input', function () {
                usingEstimator = false;
                lastApprox = false;
                els.passRateHint.textContent = 'Chance of passing the 1-step eval';
                syncDrawdownUI();
                syncApplyButton();
                calculate();
            });

            [els.fee, els.payout, els.payoutProb].forEach(function (input) {
                input.addEventListener('input', calculate);
            });

            [els.winRate, els.rr, els.riskPct, els.target, els.drawdown].forEach(function (input) {
                input.addEventListener('input', function () {
                    updateEstimator(true);
                    calculate();
                });
            });

            els.copyLinkBtn.addEventListener('click', function () {
                const shareUrl = buildShareUrl();
                const original = els.copyLinkBtn.textContent;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(shareUrl).then(function () {
                        els.copyLinkBtn.textContent = 'Link copied!';
                        setTimeout(function () { els.copyLinkBtn.textContent = original; }, 1600);
                    }).catch(function () {
                        window.prompt('Copy this link:', shareUrl);
                    });
                } else {
                    window.prompt('Copy this link:', shareUrl);
                }
            });

            els.resetBtn.addEventListener('click', resetDefaults);

            loadFromQueryParams();
            calculate();
        })();
