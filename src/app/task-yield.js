// Yield computation between stages without waiting for a paint or chained timer.
// Browser freezing/sleep can still suspend every task; this is not a keep-alive.
function createTaskYield(scope = globalThis) {
  let channel;
  const pending = [];
  return () => {
    if (typeof scope.scheduler?.yield === "function")
      return scope.scheduler.yield();
    if (typeof scope.scheduler?.postTask === "function")
      return scope.scheduler.postTask(() => {});
    if (typeof scope.MessageChannel === "function") {
      if (!channel) {
        channel = new scope.MessageChannel();
        channel.port1.onmessage = () => pending.shift()?.();
      }
      return new Promise((resolve) => {
        pending.push(resolve);
        channel.port2.postMessage(null);
      });
    }
    return new Promise((resolve) => scope.setTimeout(resolve, 0));
  };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { createTaskYield };
