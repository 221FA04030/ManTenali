import { runWithContext, currentContext } from '../utils/requestContext.js';

/**
 * Adds a Server-Timing header to every response:
 *   app;dur=<ms>                       time this server spent on the request
 *   db;dur=<ms>;desc="<n> queries, <r> rounds"   database operations (r = sequential waits)
 *   <step>;dur=<ms>                    named steps a handler timed (e.g. sign-in: lookup, verify, session)
 *   cache;desc="hit|stale|miss"        whether a cached public read answered it
 * so a browser's request timing can be split into network, server and database time.
 */
export function serverTiming(req, res, next) {
  const start = process.hrtime.bigint();
  runWithContext(() => {
    const ctx = currentContext();
    const writeHead = res.writeHead;
    res.writeHead = function timedWriteHead(...args) {
      if (!res.headersSent) {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        const parts = [`app;dur=${ms.toFixed(1)}`];
        if (ctx.dbCount) parts.push(`db;dur=${ctx.dbMs.toFixed(1)};desc="${ctx.dbCount} queries, ${ctx.dbRounds} rounds"`);
        for (const m of ctx.marks ?? []) parts.push(`${m.name};dur=${m.ms.toFixed(1)}`);
        if (ctx.cache) parts.push(`cache;desc="${ctx.cache}"`);
        res.setHeader('Server-Timing', parts.join(', '));
      }
      return writeHead.apply(this, args);
    };
    next();
  });
}
