function maj(cm, W, H, skip) {
  const o = cm.slice(),
    c = new Uint8Array(256),
    O = [-W - 1, -W, -W + 1, -1, 0, 1, W - 1, W, W + 1];
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (skip && skip[i]) continue;
      for (const q of O) c[cm[i + q]]++;
      let b = cm[i],
        m = c[b];
      for (const q of O) {
        const v = cm[i + q];
        if (c[v] > m) {
          m = c[v];
          b = v;
        }
      }
      for (const q of O) c[cm[i + q]] = 0;
      o[i] = b;
    }
  cm.set(o);
}
function an(cm, W, H) {
  const N = W * H,
    id = new Int32Array(N).fill(-1),
    od = new Int32Array(N),
    off = [0];
  let n = 0,
    t = 0;
  for (let s = 0; s < N; s++) {
    if (id[s] >= 0) continue;
    let h = t;
    od[t++] = s;
    id[s] = n;
    const c = cm[s];
    while (h < t) {
      const p = od[h++],
        x = p % W;
      if (x > 0 && id[p - 1] < 0 && cm[p - 1] === c) {
        id[p - 1] = n;
        od[t++] = p - 1;
      }
      if (x < W - 1 && id[p + 1] < 0 && cm[p + 1] === c) {
        id[p + 1] = n;
        od[t++] = p + 1;
      }
      if (p >= W && id[p - W] < 0 && cm[p - W] === c) {
        id[p - W] = n;
        od[t++] = p - W;
      }
      if (p < N - W && id[p + W] < 0 && cm[p + W] === c) {
        id[p + W] = n;
        od[t++] = p + W;
      }
    }
    off.push(t);
    n++;
  }
  const D = new Float32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      D[i] =
        x === 0 ||
        y === 0 ||
        x === W - 1 ||
        y === H - 1 ||
        cm[i - 1] !== cm[i] ||
        cm[i + 1] !== cm[i] ||
        cm[i - W] !== cm[i] ||
        cm[i + W] !== cm[i]
          ? 1
          : 1e3;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = D[i];
      if (x > 0) v = Math.min(v, D[i - 1] + 1);
      if (y > 0) {
        v = Math.min(v, D[i - W] + 1);
        if (x > 0) v = Math.min(v, D[i - W - 1] + 1.4);
        if (x < W - 1) v = Math.min(v, D[i - W + 1] + 1.4);
      }
      D[i] = v;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = D[i];
      if (x < W - 1) v = Math.min(v, D[i + 1] + 1);
      if (y < H - 1) {
        v = Math.min(v, D[i + W] + 1);
        if (x < W - 1) v = Math.min(v, D[i + W + 1] + 1.4);
        if (x > 0) v = Math.min(v, D[i + W - 1] + 1.4);
      }
      D[i] = v;
    }
  const best = new Float32Array(n),
    pos = new Int32Array(n);
  for (let i = 0; i < N; i++) {
    const r = id[i];
    if (D[i] > best[r]) {
      best[r] = D[i];
      pos[r] = i;
    }
  }
  return { id, od, off, n, best, pos };
}
