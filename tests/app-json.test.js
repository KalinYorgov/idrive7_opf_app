'use strict';
// node tests/app-json.test.js - the manifest: every value main.js reads has candidates, all of them read-only 0x22 DIDs
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'apps', 'idrive7_opf_app');
const app = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'));
const main = fs.readFileSync(path.join(dir, 'main.js'), 'utf8');
const keys = (name) => JSON.parse(main.match(new RegExp('const ' + name + ' = (\\[[^\\]]*\\])'))[1].replace(/'/g, '"'));

const opf = app.config.opf;
assert.strictEqual(opf.ecu, 0x12, 'the engine unit');
for (const k of keys('FAST').concat(keys('SLOW'))) {
    assert.ok(Array.isArray(opf[k]) && opf[k].length, 'candidates for ' + k);
    for (const c of opf[k]) {
        assert.ok(/^[0-9A-F]{4}$/.test(c.did), k + ': a 2-byte DID, got ' + c.did);
        assert.ok([1, 2, 3, 4].includes(c.bytes), k + ': bytes');
    }
}
// nothing in the app writes: no driving request, no routine control, no WriteDataByIdentifier
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/0x2E\b|0x31\b|driving-request|writeDid/i.test(src), f + ' must not write to the car');
}
// the settings main.js and cluster_notifications.js read exist
const settings = new Set(app.settings.map((s) => s.key));
for (const k of ['language', 'show3d', 'backgroundMonitor', 'sootMax', 'rate', 'raw', 'distanceUnit', 'tempUnit', 'accent', 'demo',
    'clusterEnabled', 'clusterRunning', 'clusterCompleted', 'clusterMode', 'clusterDuration', 'clusterTest']) {
    assert.ok(settings.has(k), 'setting ' + k);
}
assert.ok(!settings.has('clusterRequested') && !settings.has('experimentalRegen'), 'no diesel-only settings');
console.log('app.json ok');

// the engine unit check: DME8FF_R indexes (B58 / B48 / B38) are known, others are not
const { dmeInfo } = require(path.join(dir, 'dme.js'));
assert.strictEqual(dmeInfo(null), null);
assert.strictEqual(dmeInfo(0x0F26E8).known, true);
assert.strictEqual(dmeInfo(0x0F26E8).text, 'DME8FF_R (0F26E8)');
assert.strictEqual(dmeInfo(0x0F1FE8).known, false, 'a DDE 8.3 (diesel) is not');
console.log('dme.js ok');
