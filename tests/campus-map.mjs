import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PLACES, routeZones, walk } from '../lib/campus-map.ts';

const file = new URL('../public/campus/map.json', import.meta.url);
const bytes = readFileSync(file);
const map = JSON.parse(bytes);
assert.deepEqual(gunzipSync(readFileSync(new URL(file.href + '.gzip.bin'))), bytes);
const source = readFileSync(new URL('../lib/campus.ts', import.meta.url), 'utf8');
const zones = new Set([...source.split('] as const;')[0].matchAll(/id: "([^"]+)"/g)].map(match => match[1]));
let checks = 0;
for (const from of PLACES) {
  assert.ok(zones.has(from.zone), from.label);
  assert.ok(routeZones(map, [from.id], []).has(from.zone));
  for (const to of PLACES) {
    if (from === to) continue;
    const { points, metres } = walk(map, from.id, to.id);
    assert.ok(metres > 0 && points.length > 1, from.id + ' to ' + to.id);
    assert.equal(points[0], map.nodes[map.places[from.id].door]);
    assert.equal(points.at(-1), map.nodes[map.places[to.id].door]);
    checks++;
  }
}
assert.ok(walk(map, 'lt1', 'west-south').metres < 130);
assert.ok(walk(map, 'lt2', 'east-north').metres < 30);
const drive = walk(map, 'ivh', 'ivh-gate');
assert.ok(Math.abs(drive.metres - 44) < 1);
assert.ok(walk(map, 'ivh', 'sports').points.includes(drive.points.at(-1)));
const trip = ['gate', 'library'];
const along = routeZones(map, trip, walk(map, ...trip).points);
assert.ok(along.has('admin'));
assert.ok(!along.has('ivh'));
console.log('PASS', checks, 'routes, all report zones, intermediate matches and IVH gates');
