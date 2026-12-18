import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { Category } from './categories.model.js';
import { findMatching, seedCategories, seedCategoryTree, invalidateCategoryCache, RETIRED_MAIN_SLUGS } from './categories.service.js';
import { CATEGORY_SEED, BUSINESS_CATEGORY_TREE } from '../../scripts/seedData/categories.js';
import { matchFilter, tokenize } from '../../common/utils/textSearch.js';

/**
 * Search finds matching categories in the in-memory copy (no database round trip). It must give
 * exactly what the database query it replaced gave: same categories, same order, same limit.
 */
beforeAll(async () => {
  await connectTestDb();
  await clearTestDb();
  await seedCategories(CATEGORY_SEED);
  await seedCategoryTree(BUSINESS_CATEGORY_TREE);
  // Edge cases: inactive, Telugu-only match, separators inside names.
  await Category.create({ type: 'business', slug: 'hidden-bakery', name: { en: 'Hidden Bakery' }, isActive: false, sortOrder: 1 });
  await Category.create({ type: 'business', slug: 'tiffin-x', name: { en: 'Tiffin & Snacks', te: 'టిఫిన్ సెంటర్' }, sortOrder: 2 });
  invalidateCategoryCache();
});
afterAll(disconnectTestDb);

/**
 * What findMatching returned before: the database query, then the same retired filter (a business
 * category under a retired main category, such as Hospitals under Health & Medical, is left out).
 */
async function viaDatabase(type, tokens, fuzzy, limit = 20) {
  const filter = { type, isActive: true, ...matchFilter(tokens, ['name.en', 'name.te'], { fuzzy }) };
  const byId = new Map((await Category.find({}).lean()).map((c) => [String(c._id), c]));
  const retired = (c) => {
    if (c.type !== 'business') return false;
    const main = c.parentId ? byId.get(String(c.parentId)) : c;
    return Boolean(main && !main.parentId && RETIRED_MAIN_SLUGS.includes(main.slug));
  };
  const found = await Category.find(filter).sort({ sortOrder: 1, 'name.en': 1 }).limit(limit).lean();
  return found.filter((c) => !retired(c)).map((c) => String(c._id));
}

const QUERIES = ['biryani', 'bak', 'sweets', 'snacks', 'tiffin', 'టిఫిన్', 'hospital', 'repair', 'fest', 'workshop', 'news', 'xyzzy', 'a b', 'biriyani', 'bakry', 'hosptal'];

describe('findMatching in memory', () => {
  for (const type of ['business', 'event', 'news']) {
    for (const fuzzy of [false, true]) {
      it(`${type}, ${fuzzy ? 'typo-tolerant' : 'exact'}: the same categories in the same order as the database query`, async () => {
        for (const q of QUERIES) {
          const tokens = tokenize(q);
          if (!tokens.length) continue;
          const expected = await viaDatabase(type, tokens, fuzzy);
          const got = (await findMatching(type, tokens, { fuzzy })).map((c) => c.id);
          expect(got, `${type} "${q}" fuzzy=${fuzzy}`).toEqual(expected);
        }
      });
    }
  }

  it('finds something for real queries (the comparison is not vacuous)', async () => {
    expect((await findMatching('business', tokenize('biryani'))).length + (await findMatching('business', tokenize('tiffin'))).length).toBeGreaterThan(0);
    expect((await findMatching('business', tokenize('టిఫిన్'))).map((c) => c.slug)).toContain('tiffin-x');
    expect((await findMatching('business', tokenize('bakery'))).map((c) => c.slug)).not.toContain('hidden-bakery');
    // Hospitals exists but sits under a retired main category: search leaves it out, as before.
    expect((await findMatching('business', tokenize('hospital'))).map((c) => c.slug)).not.toContain('hospitals');
  });

  it('respects the limit', async () => {
    const tokens = tokenize('se');
    const unlimited = await viaDatabase('business', tokens, false, 100);
    expect(unlimited.length).toBeGreaterThan(3);
    expect((await findMatching('business', tokens, { limit: 3 })).map((c) => c.id)).toEqual(unlimited.slice(0, 3));
  });
});
