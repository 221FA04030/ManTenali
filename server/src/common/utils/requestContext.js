import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose from 'mongoose';

/**
 * Per-request measurements, carried through async calls with AsyncLocalStorage:
 * how many database operations a request made and how long they took in total
 * (overlapping parallel calls count each one), in how many sequential rounds
 * (the database waits on the critical path), plus whether a cached response
 * was used. `serverTiming` reports them in the Server-Timing header, so the
 * cost of each endpoint can be read in production without any profiler.
 */
const storage = new AsyncLocalStorage();

export function runWithContext(fn) {
  return storage.run({ dbCount: 0, dbMs: 0, dbRounds: 0, inFlight: 0, cache: null, marks: [] }, fn);
}

/**
 * Record how long one named step of this request took (for example the password check), so
 * Server-Timing shows it next to app and db. Names are fixed labels, never user data.
 */
export function noteTiming(name, ms) {
  const ctx = storage.getStore();
  if (ctx) ctx.marks.push({ name, ms });
}

/** Run fn and record its duration under name; returns what fn returns (or throws what it throws). */
export async function timed(name, fn) {
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    noteTiming(name, performance.now() - t0);
  }
}

export function currentContext() {
  return storage.getStore() ?? null;
}

/** Mark how this request was answered from the read cache ('hit', 'stale' or 'miss'). */
export function noteCache(state) {
  const ctx = storage.getStore();
  if (ctx && !ctx.cache) ctx.cache = state;
}

const started = new WeakMap();
function begin() {
  const ctx = storage.getStore();
  if (!ctx) return;
  // A "round" starts when nothing else is in flight: rounds = database waits on the critical path.
  if (ctx.inFlight === 0) ctx.dbRounds += 1;
  ctx.inFlight += 1;
  started.set(this, performance.now());
}
function end() {
  const ctx = storage.getStore();
  const t0 = started.get(this);
  if (!ctx || t0 === undefined) return;
  started.delete(this);
  ctx.inFlight = Math.max(0, ctx.inFlight - 1);
  ctx.dbCount += 1;
  ctx.dbMs += performance.now() - t0;
}

const QUERY_OPS = [
  'find', 'findOne', 'countDocuments', 'estimatedDocumentCount', 'distinct',
  'findOneAndUpdate', 'findOneAndDelete', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'replaceOne',
];

/** Global Mongoose plugin: time every query, aggregate and save. Must run before models compile. */
function timingPlugin(schema) {
  schema.pre(QUERY_OPS, begin);
  schema.post(QUERY_OPS, end);
  schema.pre('aggregate', begin);
  schema.post('aggregate', end);
  schema.pre('save', begin);
  schema.post('save', end);
}

mongoose.plugin(timingPlugin);
