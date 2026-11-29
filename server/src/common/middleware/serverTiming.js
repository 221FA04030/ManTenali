/**
 * Adds `Server-Timing: app;dur=<ms>` to every response: the time this server
 * spent on the request (including database calls), so a browser's request
 * timing can be split into network/hosting time and server time.
 */
export function serverTiming(req, res, next) {
  const start = process.hrtime.bigint();
  const writeHead = res.writeHead;
  res.writeHead = function timedWriteHead(...args) {
    if (!res.headersSent) {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      res.setHeader('Server-Timing', `app;dur=${ms.toFixed(1)}`);
    }
    return writeHead.apply(this, args);
  };
  next();
}
