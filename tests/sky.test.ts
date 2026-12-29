import test from 'node:test';
import assert from 'node:assert/strict';
import { moonPhase, moonPhasePath, skyState, townWeather } from '../src/presentation/sky.js';

const newMoon = new Date(Date.UTC(2000, 0, 6, 18, 14));
const synodicMonthDays = 29.530588853;

test('moon phase follows the synodic cycle from a known new moon', () => {
  assert.ok(moonPhase(newMoon) < 1e-9);
  const quarter = new Date(newMoon.getTime() + (synodicMonthDays / 4) * 86400000);
  const full = new Date(newMoon.getTime() + (synodicMonthDays / 2) * 86400000);
  const lastQuarter = new Date(newMoon.getTime() + synodicMonthDays * 0.75 * 86400000);
  assert.ok(Math.abs(moonPhase(quarter) - 0.25) < 1e-6);
  assert.ok(Math.abs(moonPhase(full) - 0.5) < 1e-6);
  assert.ok(Math.abs(moonPhase(lastQuarter) - 0.75) < 1e-6);
});

test('moon phase paths describe right-lit waxing and left-lit waning halves', () => {
  assert.equal(moonPhasePath(0.25), 'M 0 -10 A 10 10 0 0 1 0 10 L 0 -10');
  assert.equal(moonPhasePath(0.75), 'M 0 -10 A 10 10 0 0 0 0 10 L 0 -10');
  assert.match(moonPhasePath(0.125), /^M 0 -10 A 10 10 0 0 1 0 10 A 7\.071 10 0 0 0 0 -10$/);
  assert.match(moonPhasePath(0.875), /^M 0 -10 A 10 10 0 0 0 0 10 A 7\.071 10 0 0 1 0 -10$/);
});

test('sky state follows the nine-to-five daylight window and twilight', () => {
  const local = (hour: number, minute = 0) => new Date(2026, 11, 5, hour, minute, 0);
  const sunrise = skyState(local(9));
  assert.equal(sunrise.sunVisible, 1);
  assert.equal(sunrise.sunX, 12);
  assert.equal(sunrise.sunY, 42);
  assert.equal(sunrise.moonVisible, 0);

  const noon = skyState(local(13));
  assert.equal(noon.sunVisible, 1);
  assert.ok(Math.abs(noon.sunX - 50) < 1e-9);
  assert.ok(Math.abs(noon.sunY - 76) < 1e-9);
  assert.ok(noon.day > 0.6);
  assert.equal(noon.stars, 0);

  const beforeSunset = skyState(local(16, 59));
  assert.equal(beforeSunset.sunVisible, 1);
  assert.ok(beforeSunset.sunX > 87);

  const sunset = skyState(local(17));
  assert.equal(sunset.sunVisible, 0);
  assert.equal(sunset.moonVisible, 1);
  assert.ok(sunset.day > 0);
  assert.ok(sunset.dusk > 0.7);

  const dawn = skyState(local(8));
  assert.equal(dawn.sunVisible, 0);
  assert.equal(dawn.moonVisible, 1);
  assert.equal(dawn.day, 0);
  assert.ok(dawn.dusk > 0);
  assert.ok(dawn.stars > 0.8);

  const night = skyState(local(23));
  assert.equal(night.day, 0);
  assert.equal(night.dusk, 0);
  assert.equal(night.stars, 1);
  assert.equal(night.moonVisible, 1);
});

test('local weather is stable all day, varies across workspaces and needs no live service', () => {
  const days = Array.from({ length: 31 }, (_, i) => new Date(2026, 11, i + 1));
  const forecast = days.map((d) => townWeather(d, 'forest'));
  assert.deepEqual(
    forecast,
    days.map((d) => townWeather(new Date(2026, 11, d.getDate(), 23, 59), 'forest')),
  );
  assert.equal(new Set(forecast).size, 3);
  assert.notDeepEqual(
    forecast,
    days.map((d) => townWeather(d, 'island')),
  );
});
