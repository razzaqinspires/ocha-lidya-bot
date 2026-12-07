/**
 * Lazily starts an optional runtime service and forwards lifecycle operations.
 * Calls made before startup are retained where safe (pause/resume); service
 * startup is never performed by importing the module or constructing the proxy.
 */
export function createDeferredRuntime(startRuntime) {
  if (typeof startRuntime !== 'function') throw new TypeError('startRuntime must be a function');

  let startPromise = null;
  let runtime = null;
  let paused = false;
  let pauseArgs = null;
  let closed = false;

  const start = () => {
    if (closed) return Promise.resolve(null);
    if (!startPromise) {
      startPromise = Promise.resolve()
        .then(() => startRuntime())
        .then(async service => {
          runtime = service || null;
          if (closed) {
            await runtime?.close?.();
            runtime = null;
            return null;
          }
          if (paused) runtime?.pause?.(...pauseArgs);
          return runtime;
        });
    }
    return startPromise;
  };

  return Object.freeze({
    start,
    pause(...args) {
      paused = true;
      pauseArgs = args;
      runtime?.pause?.(...args);
    },
    resume(...args) {
      paused = false;
      pauseArgs = null;
      runtime?.resume?.(...args);
    },
    async flush(...args) {
      const service = await start();
      if (!service || typeof service.flush !== 'function') return { ok: false, reason: 'runtime_unavailable' };
      return service.flush(...args);
    },
    async close() {
      if (closed) return;
      closed = true;
      if (startPromise) await startPromise.catch(() => {});
      await runtime?.close?.();
      runtime = null;
    },
    get status() {
      return Object.freeze({ started: Boolean(startPromise), ready: Boolean(runtime), paused, closed });
    },
  });
}
