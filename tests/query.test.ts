import { describe, expect, it } from 'vitest';
import { parseQuery } from '../src/lib/query';
import { buildRows } from '../src/lib/model';
import { buildIndex, search } from '../src/lib/search';
import { DEMO_TEMPLATES, demoWorkouts } from '../src/lib/demo';

const now = new Date(2026, 11, 18, 12);
const lb = (s: string) => parseQuery(s, { unit: 'lb', now });
const kg = (s: string) => parseQuery(s, { unit: 'kg', now });

describe('parseQuery', () => {
  it('reads weight x reps', () => {
    const q = lb('bench 225x5');
    expect(q.words).toEqual(['bench']);
    expect(q.weight!.min!).toBeCloseTo(101.8, 0);
    expect(q.weight!.max!).toBeCloseTo(102.3, 0);
    expect(q.reps).toEqual({ min: 5, max: 5 });
  });
  it('reads spaced weight x reps and units', () => {
    const q = lb('squat 140 kg x 3');
    expect(q.weight!.min!).toBeCloseTo(139.7, 1);
    expect(q.reps).toEqual({ min: 3, max: 3 });
    expect(q.words).toEqual(['squat']);
  });
  it('reads comparisons and ranges', () => {
    expect(kg('>=100').weight).toEqual({ min: 100, max: undefined });
    expect(kg('100-120kg').weight).toEqual({ min: 100, max: 120 });
    expect(kg('x8-12').reps).toEqual({ min: 8, max: 12 });
    expect(kg('5+ reps').reps).toEqual({ min: 5 });
    expect(kg('@9').rpe).toEqual({ min: 9, max: 9 });
    expect(kg('rpe:>=8.5').rpe).toEqual({ min: 8.5 });
  });
  it('reads dates', () => {
    const y = kg('2025');
    expect(new Date(y.from!).getFullYear()).toBe(2025);
    expect(new Date(y.to!).getFullYear()).toBe(2026);
    const m = kg('last 3 months');
    expect(new Date(m.from!).getMonth()).toBe(8);
    const lm = kg('last month');
    expect(new Date(lm.from!).getMonth()).toBe(10);
    expect(new Date(lm.to!).getMonth()).toBe(11);
    const mar = kg('march 2025');
    expect(new Date(mar.from!).getMonth()).toBe(2);
    expect(kg('since:2025-06').from).toBe(+new Date(2025, 5, 1));
    expect(kg('decline bench').from).toBeUndefined();
    expect(kg('decline bench').words).toEqual(['decline', 'bench']);
  });
  it('reads phrases, flags and exclusions', () => {
    const q = kg('"left knee" pr -incline warmup sort:heaviest');
    expect(q.phrases).toEqual(['left knee']);
    expect(q.prOnly).toBe(true);
    expect(q.exclude).toEqual(['incline']);
    expect(q.types).toEqual(['warmup']);
    expect(q.sort).toBe('heaviest');
  });
});

describe('search on demo data', () => {
  const rows = buildRows(demoWorkouts(), new Map(DEMO_TEMPLATES.map((t) => [t.id, t])));
  const index = buildIndex(rows);
  const run = (s: string) => search(index, parseQuery(s, { unit: 'lb', now }));

  it('has a realistic amount of data', () => {
    expect(index.byWorkout.size).toBeGreaterThan(400);
    expect(rows.length).toBeGreaterThan(7000);
  });
  it('finds bench sets at a weight and focuses the exercise', () => {
    const r = run('bench 225x5');
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.rows.every((x) => x.exercise === 'Bench Press (Barbell)' && x.reps === 5)).toBe(true);
    expect(r.focus?.title).toBe('Bench Press (Barbell)');
  });
  it('separates incline from flat bench', () => {
    const r = run('bench -incline');
    expect(new Set(r.rows.map((x) => x.exercise))).toEqual(new Set(['Bench Press (Barbell)']));
  });
  it('finds notes when a word is not an exercise', () => {
    const r = run('knee');
    expect(r.noteFallback).toEqual(['knee']);
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.rows.every((x) => x.note.toLowerCase().includes('knee'))).toBe(true);
  });
  it('finds workouts by title and muscles by synonym', () => {
    expect(run('lower').rows.every((x) => x.workoutTitle.startsWith('Lower'))).toBe(true);
    expect(run('ohp').rows.every((x) => x.exercise.startsWith('Overhead'))).toBe(true);
    expect(run('hams').rows.every((x) => x.muscle === 'hamstrings')).toBe(true);
  });
  it('marks PRs', () => {
    const r = run('squat pr');
    expect(r.rows.length).toBeGreaterThan(5);
    const heaviest = run('squat heaviest').rows[0];
    expect(heaviest.weightKg).toBeGreaterThan(130);
  });
  it('focuses the exercise whose name was typed', () => {
    expect(run('deadlift').focus?.title).toBe('Deadlift (Barbell)');
    expect(run('bench').focus?.title).toBe('Bench Press (Barbell)');
    expect(run('ex:deadlift_(barbell)').rows.every((x) => x.exercise === 'Deadlift (Barbell)')).toBe(true);
  });
  it('is fast', () => {
    const r = run('squat 2025 >=225');
    expect(r.ms).toBeLessThan(50);
  });
});

import { detectUnit } from '../src/lib/units';
describe('detectUnit', () => {
  it('spots someone who logs in kilograms', () => {
    expect(detectUnit([80, 85, 90, 95, 80, 60, 62.5, 100, 40, 22.5, 80, 85])).toBe('kg');
  });
  it('spots someone who logs in pounds', () => {
    const lbs = [225, 185, 135, 45, 50, 315, 205, 155, 95, 25, 30, 40];
    expect(detectUnit(lbs.map((l) => l * 0.45359237))).toBe('lb');
  });
  it('stays out of it with too little to go on', () => {
    expect(detectUnit([80, 100])).toBeNull();
  });
});
