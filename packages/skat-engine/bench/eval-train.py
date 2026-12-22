"""Lernt die kleinen Netze aus skat-eval.ts (nur numpy). Daten und Aufrufe: siehe eval-data.ts.

  eval-train.py netz     <Dateien> <netz.json> <skat-net.ts>   Augen des Alleinspielers bzw. Null gewonnen
  eval-train.py reiznetz <Dateien> <netz.json> <skat-net.ts>   erwartete Punkte je Reizwert, nur aus der Hand
"""
import base64, glob, json, os, sys
import numpy as np

rng = np.random.default_rng(1)
SUIT = {'kreuz': 1, 'pik': 2, 'herz': 3, 'karo': 4}  # cardKey: Farbe * 8 + Rang (A 10 K D B 9 8 7)
EYES = [11, 10, 4, 3, 2, 0, 0, 0]
PLAIN = [0, 1, 2, 3, 5, 6, 7]  # Raenge ohne Bube
KINDS = ('suit', 'grand', 'null', 'bid')


def rows_of(pattern):
    return [l.split() for f in glob.glob(pattern) for l in open(f) if l.count(' ') >= 5]


def cards(text):
    return [divmod(int(x), 8) for x in text.split(',')]


def encode(kind, rows):
    """Eingaben je Farbe (Hand, Skat), weitere Eingaben, Ziel."""
    n = len(rows)
    farben = 3 if kind == 'suit' else 4
    S = np.zeros((n, farben, 16 if kind == 'null' else 14), np.float32)
    G = np.zeros((n, {'suit': 15, 'grand': 8, 'null': 3}[kind]), np.float32)
    y = np.zeros(n, int)
    for i, (kd, pos, kept, skat, eyes, tricks) in enumerate(rows):
        kept, skat = cards(kept), cards(skat)
        if kind == 'null':
            for s, r in kept: S[i, s - 1, r] = 1
            for s, r in skat: S[i, s - 1, 8 + r] = 1
            G[i, int(pos)] = 1
            y[i] = int(tricks) == 0
            continue
        index = {s: j for j, s in enumerate(s for s in (1, 2, 3, 4) if s != SUIT.get(kd))}
        for held, off in ((kept, 0), (skat, 7)):
            for s, r in held:
                if r == 4:
                    if off == 0: G[i, s - 1] = 1
                elif s in index: S[i, index[s], off + PLAIN.index(r)] = 1
                elif off == 0: G[i, 4 + PLAIN.index(r)] = 1
        G[i, -4 + int(pos)] = 1
        G[i, -1] = sum(EYES[r] for _, r in skat) / 20
        e = int(eyes)
        y[i] = 0 if e <= 30 else 1 if e <= 60 else 2 if e < 90 else 3
    return S, G, y


def encode_bid(rows):
    n = len(rows)
    S, G, Y = np.zeros((n, 4, 14), np.float32), np.zeros((n, 7), np.float32), np.zeros((n, 4), np.float32)
    for i, a in enumerate(rows):
        for s, r in cards(a[1]):
            if r == 4: G[i, s - 1] = 1
            else: S[i, s - 1, PLAIN.index(r)] = 1
        G[i, 4 + int(a[0])] = 1
        Y[i] = [max(-3, float(x) / 50) for x in a[2:6]]
    return S, G, Y


class Net:
    """Erste Schicht je Farbe gleich, dann addiert, dann zwei weitere Schichten. Adam mit Gewichtsschwund."""

    def __init__(self, si, gi, h1, h2, out):
        init = lambda a, b: (rng.normal(size=(a, b)) * np.sqrt(2 / a)).astype(np.float32)
        zero = lambda a: np.zeros(a, np.float32)
        self.p = [init(si, h1), zero(h1), init(h1 + gi, h2) * .7, zero(h2), init(h2, out) * .3, zero(out)]
        self.m = [np.zeros_like(x) for x in self.p]
        self.v = [np.zeros_like(x) for x in self.p]
        self.t = 0

    def forward(self, S, G):
        W1, b1, W2, b2, W3, b3 = self.p
        a = S @ W1 + b1
        h = np.maximum(a, 0)
        H = np.concatenate([h.sum(1), G], 1)
        a2 = H @ W2 + b2
        h2 = np.maximum(a2, 0)
        return a, H, a2, h2, h2 @ W3 + b3

    def step(self, S, G, y, lr, decay, classes):
        _, _, W2, _, W3, _ = self.p
        a, H, a2, h2, o = self.forward(S, G)
        if classes:
            d = softmax(o)
            d[np.arange(len(y)), y] -= 1
        else: d = 2 * (o - y)
        d /= len(y)
        d2 = (d @ W3.T) * (a2 > 0)
        d1 = (d2 @ W2.T)[:, None, :a.shape[2]] * (a > 0)
        grads = (np.tensordot(S, d1, ((0, 1), (0, 1))), d1.sum((0, 1)), H.T @ d2, d2.sum(0), h2.T @ d, d.sum(0))
        self.t += 1
        for i, g in enumerate(grads):
            self.m[i] = .9 * self.m[i] + .1 * g
            self.v[i] = .999 * self.v[i] + .001 * g * g
            step = (self.m[i] / (1 - .9 ** self.t)) / (np.sqrt(self.v[i] / (1 - .999 ** self.t)) + 1e-7)
            self.p[i] -= lr * (step + (decay * self.p[i] if i % 2 == 0 else 0))


def softmax(o):
    e = np.exp(o - o.max(1, keepdims=True))
    return e / e.sum(1, keepdims=True)


def train(kind, S, G, y, epochs=40):
    n = len(y)
    order = rng.permutation(n)
    cut = n * 9 // 10
    tr, te = order[:cut], order[cut:]
    classes = kind != 'bid'
    net = Net(S.shape[2], G.shape[1], 24, 24 if kind == 'null' else 32, 2 if kind == 'null' else 4)
    for ep in range(epochs):
        lr = 1.5e-3 * (1 + np.cos(np.pi * ep / epochs)) + 2e-5
        mix = rng.permutation(tr)
        for i in range(0, cut, 256):
            b = mix[i:i + 256]
            net.step(S[b], G[b], y[b], lr, {'suit': 2e-2, 'grand': 2e-2, 'null': 5e-3, 'bid': 1e-4}[kind], classes)
    o = net.forward(S[te], G[te])[-1]
    if not classes:
        print(kind, n, 'Fehler in Punkten', np.sqrt(((o - y[te]) ** 2).mean(0)) * 50)
        return net
    p = softmax(o)
    w = p[:, 1] if kind == 'null' else p[:, 2:].sum(1)
    won = y[te] == 1 if kind == 'null' else y[te] >= 2
    print(kind, n, 'Brier %.4f (ohne Netz %.4f)' % (((w - won) ** 2).mean(), won.mean() * (1 - won.mean())))
    bins = [(w >= q / 10) & (w < (q + 1) / 10) for q in range(10)]
    print('  geschaetzt/gewonnen', [(round(float(w[m].mean()), 2), round(float(won[m].mean()), 2)) for m in bins if m.sum() > 20])
    return net


def write_ts(nets, path):
    out = ['/**', ' * Gewichte der Netze aus `skat-eval.ts`, erzeugt von `bench/eval-train.py`. Nicht von Hand ändern.',
           ' * Je Zahl zwei Bytes (Ganzzahl / 1000), als Base64.', ' */', "import type { NetData } from './skat-eval.js';", '',
           "function unpack(dims: NetData['dims'], text: string): NetData {", '  const bytes = atob(text);',
           '  const weights = new Float32Array(bytes.length / 2);',
           '  for (let i = 0; i < weights.length; i++) weights[i] = (((bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8)) << 16) >> 16) / 1000;',
           '  return { dims, weights };', '}', '', 'export const SKAT_NET = {']
    for k in KINDS:
        if k not in nets: continue
        W = nets[k]
        (si, h1), (gh, h2), (o,) = W[0][0], W[2][0], W[5][0]
        v = np.array([x for _, p in W for x in p])
        assert abs(v).max() < 32
        text = base64.b64encode(np.round(v * 1000).astype('<i2').tobytes()).decode()
        out.append(f"  {k}: unpack([{si}, {3 if k == 'suit' else 4}, {gh - h1}, {h1}, {h2}, {o}], '{text}'),")
    open(path, 'w').write('\n'.join(out + ['};']) + '\n')


if __name__ == '__main__':
    what, pattern, store, target = sys.argv[1:]
    nets = json.load(open(store)) if os.path.exists(store) else {}
    rows = rows_of(pattern)
    if what == 'reiznetz': data = {'bid': encode_bid(rows)}
    else:
        group = lambda kd: kd if kd in ('grand', 'null') else 'suit'
        data = {k: encode(k, [r for r in rows if group(r[0]) == k]) for k in ('suit', 'grand', 'null') if any(group(r[0]) == k for r in rows)}
    for k, (S, G, y) in data.items():
        nets[k] = [[list(p.shape), [round(float(x), 3) for x in p.flatten()]] for p in train(k, S, G, y).p]
    json.dump(nets, open(store, 'w'))
    write_ts(nets, target)
