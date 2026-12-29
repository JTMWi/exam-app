import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STRINGS } from '../public/i18n.js';

const d = JSON.parse(readFileSync(new URL('../public/data/evere.json', import.meta.url)));

test('every point has valid coordinates, unique id and non-empty NL/EN/FR text', () => {
  const ids = new Set();
  for (const p of d.points) {
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`); ids.add(p.id);
    assert.ok(p.lat > 50 && p.lat < 51.5 && p.lon > 4 && p.lon < 5, `bad coords ${p.id}`);
    for (const l of ['nl', 'en', 'fr']) assert.ok(p.text[l]?.trim(), `point ${p.id} missing ${l}`);
    assert.ok(Array.isArray(p.photos));
  }
  assert.equal(d.points.length, 35);
  const hidden = d.points.filter(p => p.hidden).map(p => p.id);
  assert.deepEqual(hidden, [5]); // point 5 is parked (far outside Evere), see PLAN.md
});

test('all UI languages define the same string keys', () => {
  const keys = Object.keys(STRINGS.nl).sort();
  for (const l of ['en', 'fr']) assert.deepEqual(Object.keys(STRINGS[l]).sort(), keys);
});
