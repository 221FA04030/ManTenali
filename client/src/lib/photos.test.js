import { describe, it, expect } from 'vitest';
import { CATEGORY_PHOTO, FEATURE_PHOTO, MARKET_PHOTO, photo } from './photos.js';
import { FOOD_TYPES, HOME_FOOD } from '../features/food/food.js';

describe('photos for features and categories', () => {
  const maps = { FEATURE_PHOTO, CATEGORY_PHOTO, MARKET_PHOTO };

  it('every feature and category has a real photograph (never missing, never the placeholder art)', () => {
    for (const [map, entries] of Object.entries(maps)) {
      for (const [key, name] of Object.entries(entries)) {
        const p = photo(name);
        expect(p, `${map}.${key} -> ${name}`).not.toBeNull();
        expect(p.isArt ?? false, `${map}.${key} -> ${name} is placeholder art`).toBe(false);
        expect(p.src, `${map}.${key}`).toMatch(/\.webp$/);
      }
    }
  });

  it('food categories each have their own photograph', () => {
    for (const t of [...FOOD_TYPES, ...HOME_FOOD]) expect(photo(t.photo), t.key).not.toBeNull();
    expect(new Set(HOME_FOOD.map((c) => c.photo)).size).toBe(HOME_FOOD.length);
    expect(new Set(FOOD_TYPES.map((c) => c.photo)).size).toBe(FOOD_TYPES.length);
  });

  it('active marketplace categories do not share a photograph', () => {
    const active = Object.entries(MARKET_PHOTO).filter(([k]) => !['properties', 'animals', 'agriculture', 'services'].includes(k));
    const names = active.map(([, n]) => n);
    expect(new Set(names).size).toBe(names.length);
  });

  it('photographs come in phone and larger sizes (responsive srcset)', () => {
    for (const name of new Set(Object.values(FEATURE_PHOTO))) {
      expect(photo(name).srcSet, name).toMatch(/480w/);
    }
  });

  it('category photos also come as 240 px thumbnails, for the small tiles on phones', () => {
    for (const name of [...Object.values(MARKET_PHOTO), ...HOME_FOOD.map((c) => c.photo)]) {
      expect(photo(name).srcSet, name).toMatch(/ 240w, .* 480w, .* 960w$/);
    }
  });
});
