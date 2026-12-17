'use strict';
// node tests/regeneration-status.test.js - the OPF regeneration watch (apps/idrive7_opf_app/regeneration-status.js)
const assert = require('assert');
const path = require('path');
const { BurnWatch, regenerationState, HOT_C, QUIET_MS } = require(path.join(__dirname, '..', 'apps', 'idrive7_opf_app', 'regeneration-status.js'));

/** Feed one sample a second from `from` (s) for `secs` seconds; f(i) -> partial sample. Returns finished events. */
function drive(w, from, secs, f) {
    const out = [];
    for (let i = 0; i < secs; i++) {
        const t = (from + i) * 1000;
        const e = w.push(Object.assign({ t, date: 1.7e12 + t, soot: null, temp: null, fuelCut: null, since: null }, f(i)));
        if (e) out.push(e);
    }
    return out;
}
const quiet = Math.ceil(QUIET_MS / 1000) + 5;
let n = 0;
function test(name, fn) { fn(); n++; console.log('ok - ' + name); }

test('town driving: no event', () => {
    const w = new BurnWatch();
    const ev = drive(w, 0, 600, (i) => ({ soot: 2 + i * 0.001, temp: 450, fuelCut: i % 30 < 5 ? 1 : 0, since: 1000 + i }));
    assert.deepStrictEqual(ev, []);
    assert.strictEqual(w.event, null);
});

test('hot overrun burning soot: one partial event, reported after the quiet time', () => {
    const w = new BurnWatch();
    drive(w, 0, 60, () => ({ soot: 3.0, temp: 520, fuelCut: 0, since: 5000 }));
    let soot = 3.0;
    const during = drive(w, 60, 60, () => { soot -= 0.01; return { soot, temp: 680, fuelCut: 1, since: 5060 }; });
    assert.deepStrictEqual(during, []);
    assert.ok(w.current(120000), 'running while burning');
    assert.ok(w.current(120000).burning);
    const after = drive(w, 120, quiet, () => ({ soot: 2.4, temp: 480, fuelCut: 0, since: 5120 }));
    assert.strictEqual(after.length, 1);
    const e = after[0];
    assert.strictEqual(e.result, 'partial');
    assert.ok(Math.abs(e.sootStart - 3.0) < 1e-9);
    assert.ok(Math.abs(e.sootEnd - 2.4) < 1e-9, 'lowest soot reached');
    assert.ok(Math.abs(e.burnt - 0.6) < 1e-9);
    assert.ok(e.peakT >= 680);
    assert.ok(e.cutS >= 55 && e.burnS >= 55);
    assert.strictEqual(w.event, null);
});

test('burning down to almost nothing: completed', () => {
    const w = new BurnWatch();
    let soot = 2.0;
    drive(w, 0, 100, () => { soot = Math.max(0.1, soot - 0.02); return { soot, temp: 700, fuelCut: 1 }; });
    const ev = drive(w, 100, quiet, () => ({ soot: 0.12, temp: 450, fuelCut: 0 }));
    assert.strictEqual(ev.length, 1);
    assert.strictEqual(ev[0].result, 'completed');
});

test('hot overrun with nothing to burn: not reported', () => {
    const w = new BurnWatch();
    drive(w, 0, 60, () => ({ soot: 0.5, temp: 690, fuelCut: 1 }));
    assert.ok(w.event, 'counts as burning while it lasts');
    const ev = drive(w, 60, quiet, () => ({ soot: 0.5, temp: 450, fuelCut: 0 }));
    assert.deepStrictEqual(ev, []);
    assert.strictEqual(w.event, null);
});

test('hot, no fuel cut, but soot going down: burning', () => {
    const w = new BurnWatch();
    let soot = 4;
    drive(w, 0, 40, () => { soot -= 0.004; return { soot, temp: HOT_C + 20, fuelCut: 0 }; });
    assert.ok(w.event && w.burning);
});

test('hot, no fuel cut, soot steady: not burning', () => {
    const w = new BurnWatch();
    drive(w, 0, 120, () => ({ soot: 4, temp: 750, fuelCut: 0 }));
    assert.strictEqual(w.event, null);
});

test('the DME restarting 5784 while idle: a regeneration the app did not watch', () => {
    const w = new BurnWatch();
    drive(w, 0, 10, (i) => ({ soot: 1, temp: 400, since: 90000 + i }));
    const ev = drive(w, 10, 5, (i) => ({ soot: 0.3, temp: 400, since: 20 + i }));
    assert.strictEqual(ev.length, 1);
    assert.strictEqual(ev[0].result, 'not watched');
});

test('the DME restarting 5784 during an event: completed even if soot remains', () => {
    const w = new BurnWatch();
    let soot = 3;
    drive(w, 0, 30, () => { soot -= 0.01; return { soot, temp: 680, fuelCut: 1, since: 70000 }; });
    drive(w, 30, 5, () => { soot -= 0.01; return { soot, temp: 680, fuelCut: 1, since: 10 }; });
    const ev = drive(w, 35, quiet, () => ({ soot: 2.6, temp: 450, fuelCut: 0, since: 40 }));
    assert.strictEqual(ev.length, 1);
    assert.strictEqual(ev[0].result, 'completed');
});

test('missing readings never start an event', () => {
    const w = new BurnWatch();
    const ev = drive(w, 0, 300, () => ({}));
    assert.deepStrictEqual(ev, []);
    assert.strictEqual(w.event, null);
});

test('regenerationState for the KOMBI notifications', () => {
    assert.strictEqual(regenerationState(0), 'idle');
    assert.strictEqual(regenerationState(4), 'running');
    assert.strictEqual(regenerationState(null), null);
});

console.log(n + ' passed');
