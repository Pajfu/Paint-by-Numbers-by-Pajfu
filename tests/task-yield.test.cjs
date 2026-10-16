const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { createTaskYield } = require("../src/app/task-yield.js");

test("Computation yields use the scheduler with its receiver, not timers or paints", async () => {
  let calls = 0;
  const scheduler = {
    yield() {
      assert.equal(this, scheduler);
      calls++;
      return Promise.resolve();
    },
  };
  const tick = createTaskYield({
    scheduler,
    setTimeout() {
      throw Error("Timer used");
    },
  });
  await tick();
  await tick();
  assert.equal(calls, 2);
});
test("Older task schedulers retain asynchronous continuations", async () => {
  let calls = 0;
  const tick = createTaskYield({
    scheduler: {
      postTask(fn) {
        calls++;
        return Promise.resolve().then(fn);
      },
    },
  });
  await Promise.all([tick(), tick()]);
  assert.equal(calls, 2);
});
test("MessageChannel fallback handles concurrent yields in order without busy polling", async () => {
  let instances = 0;
  class Channel {
    constructor() {
      instances++;
      this.port1 = {};
      this.port2 = {
        postMessage: () => setImmediate(() => this.port1.onmessage()),
      };
    }
  }
  const tick = createTaskYield({ MessageChannel: Channel }),
    order = [];
  const a = tick().then(() => order.push(1)),
    b = tick().then(() => order.push(2));
  assert.deepEqual(order, []);
  await Promise.all([a, b]);
  await tick();
  assert.deepEqual(order, [1, 2]);
  assert.equal(instances, 1);
});
test("Last-resort unsupported environments retain the asynchronous timer fallback", async () => {
  let calls = 0;
  await createTaskYield({
    setTimeout(fn, delay) {
      assert.equal(delay, 0);
      calls++;
      setImmediate(fn);
    },
  })();
  assert.equal(calls, 1);
});
