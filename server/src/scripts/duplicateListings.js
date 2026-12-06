/**
 * Existing duplicate listings: `npm run listings:duplicates [-- --apply] [--confirm-production]`
 *
 * New listings get duplicate keys when saved (see businesses.model.js), and
 * unique indexes stop new duplicates. Listings saved before that have no keys.
 * This script:
 *  - without --apply (default): READ ONLY. Lists every group of active listings
 *    that share a key (same owner + name + subcategory, or same name + area +
 *    phone), so a person can decide which one to keep;
 *  - with --apply: writes the keys ONLY on listings that are not in any such
 *    group. Listings in a group are left exactly as they are: nothing is ever
 *    deleted, merged, hidden or re-pointed. Resolve them in the admin console
 *    (archive the copy), then run --apply again.
 * Phone numbers are printed masked; the database address is never printed.
 */
import mongoose from 'mongoose';
import { loadEnv } from '../config/env.js';
import { redactUri } from '../config/db.js';
import { Business, NON_BLOCKING_STATUSES, dupKeys, normaliseName } from '../modules/businesses/businesses.model.js';

const out = (msg) => process.stdout.write(`${msg}\n`);
const fail = (msg) => {
  process.stderr.write(`listings:duplicates - ${msg}\n`);
  process.exit(1);
};
const mask = (phone) => (phone ? String(phone).replace(/\d(?=\d{2})/g, '•') : '-');

/** Group active listings by each duplicate key; returns { groups, keysById }. */
export async function findDuplicateGroups() {
  const docs = await Business.find({ status: { $nin: NON_BLOCKING_STATUSES } })
    .select('name nameKey slug status ownerId categoryId subcategoryId address.area contact.phone createdAt ownerDupKey placeDupKey')
    .sort({ createdAt: 1 })
    .lean();
  const byKey = new Map();
  const keysById = new Map();
  for (const d of docs) {
    const keys = dupKeys({ ...d, nameKey: d.nameKey ?? normaliseName(d.name) });
    keysById.set(String(d._id), keys);
    for (const [field, key] of Object.entries(keys)) {
      if (!key) continue;
      const k = `${field}:${key}`;
      if (!byKey.has(k)) byKey.set(k, { field, docs: [] });
      byKey.get(k).docs.push(d);
    }
  }
  const groups = [...byKey.values()].filter((g) => g.docs.length > 1);
  return { groups, keysById, examined: docs.length };
}

/** Write keys on listings outside every duplicate group. Returns how many were updated. */
export async function backfillKeys({ groups, keysById }) {
  const inGroup = new Set(groups.flatMap((g) => g.docs.map((d) => String(d._id))));
  let updated = 0;
  for (const [id, keys] of keysById) {
    if (inGroup.has(id)) continue;
    const set = {};
    if (keys.ownerDupKey) set.ownerDupKey = keys.ownerDupKey;
    if (keys.placeDupKey) set.placeDupKey = keys.placeDupKey;
    if (!Object.keys(set).length) continue;
    const res = await Business.updateOne({ _id: id }, { $set: set }, { timestamps: false });
    updated += res.modifiedCount;
  }
  return updated;
}

async function main() {
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    fail(err.message);
  }
  const apply = process.argv.includes('--apply');
  if (apply && env.isProduction && !process.argv.includes('--confirm-production')) {
    fail('NODE_ENV=production. Re-run with --confirm-production to write keys to production (nothing is deleted either way).');
  }
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  } catch (err) {
    fail(`database connection failed (${redactUri(err?.message)})`);
  }
  const found = await findDuplicateGroups();
  out(`Checked ${found.examined} active listings. Duplicate groups: ${found.groups.length}.`);
  for (const [i, g] of found.groups.entries()) {
    out(`\n#${i + 1} ${g.field === 'ownerDupKey' ? 'same owner, name and subcategory' : 'same name, area and phone'}:`);
    for (const d of g.docs) {
      out(`  - ${d._id}  "${d.name}"  ${d.status}  area: ${d.address?.area ?? '-'}  phone: ${mask(d.contact?.phone)}  added: ${d.createdAt?.toISOString?.().slice(0, 10) ?? '-'}  /businesses/${d.slug}`);
    }
  }
  if (apply) {
    const updated = await backfillKeys(found);
    out(`\nKeys written on ${updated} listings. Listings in the groups above were not changed.`);
  } else {
    out('\nRead only: nothing was changed. Use --apply to protect the listings that are not in a group.');
  }
  await mongoose.disconnect();
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/duplicateListings.js')) {
  main().catch(async (err) => {
    process.stderr.write(`listings:duplicates failed: ${redactUri(err?.message)}\n`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
}
