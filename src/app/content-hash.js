// Synchronous SHA-256 for small recipe identities; not an authorization token.
// Large files continue to use native WebCrypto. No mutable digest cache is public.
const contentHash = (() => {
  const primes = [];
  for (let n = 2; primes.length < 64; n++)
    if (!primes.some((p) => p * p <= n && n % p === 0)) primes.push(n);
  const fraction = (x) => Math.floor((x - Math.floor(x)) * 4294967296) >>> 0,
    constants = primes.map((p) => fraction(Math.cbrt(p))),
    initial = primes.slice(0, 8).map((p) => fraction(Math.sqrt(p))),
    rotate = (x, n) => (x >>> n) | (x << (32 - n));
  return (text) => {
    const input = new TextEncoder().encode(text),
      bytes = new Uint8Array(Math.ceil((input.length + 9) / 64) * 64),
      view = new DataView(bytes.buffer),
      state = initial.slice(),
      words = new Int32Array(64);
    bytes.set(input);
    bytes[input.length] = 128;
    view.setUint32(bytes.length - 8, Math.floor(input.length / 536870912));
    view.setUint32(bytes.length - 4, (input.length * 8) >>> 0);
    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let i = 0; i < 16; i++) words[i] = view.getInt32(offset + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = words[i - 15],
          b = words[i - 2];
        words[i] =
          words[i - 16] +
          (rotate(a, 7) ^ rotate(a, 18) ^ (a >>> 3)) +
          words[i - 7] +
          (rotate(b, 17) ^ rotate(b, 19) ^ (b >>> 10));
      }
      let [a, b, c, d, e, f, g, h] = state;
      for (let i = 0; i < 64; i++) {
        const first =
            (h +
              (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) +
              ((e & f) ^ (~e & g)) +
              constants[i] +
              words[i]) |
            0,
          second =
            ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) +
              ((a & b) ^ (a & c) ^ (b & c))) |
            0;
        h = g;
        g = f;
        f = e;
        e = (d + first) | 0;
        d = c;
        c = b;
        b = a;
        a = (first + second) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach(
        (v, i) => (state[i] = (state[i] + v) | 0),
      );
    }
    return state.map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
  };
})();
if (typeof module !== "undefined" && module.exports)
  module.exports = contentHash;
