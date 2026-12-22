"""Lernt die Netze aus skat-five-eval.ts (nur numpy). Daten: five-data.ts.

  five-train.py <Ordner mit geber-*.txt, alle-*.txt, partner-*.txt> <skat-five-net.ts>
"""
import base64, glob, importlib.util, os, sys
import numpy as np

spec = importlib.util.spec_from_file_location('eval_train', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'eval-train.py'))
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

SUITS = ['voll', 'kreuz', 'pik', 'herz', 'karo', 'leer']  # Reihenfolge von SUITS6, cardKey: Farbe * 8 + Rang
EYES, PLAIN = base.EYES, base.PLAIN
EDGES = [46, 61, 76, 91, 106, 121, 135]


def encode(group, rows):
    n = len(rows)
    null = group == 'null'
    S = np.zeros((n, 5 if group == 'suit' else 6, 16 if null else 15), np.float32)
    G = np.zeros((n, 5 if null else 19), np.float32)
    y = np.zeros(n, int)
    for i, (kind, pos, ruf, kept, away, eyes, tricks) in enumerate(rows):
        kept, away, pos = base.cards(kept), base.cards(away), int(pos)
        if null:
            for s, r in kept: S[i, s, r] = 1
            for s, r in away: S[i, s, 8 + r] = 1
            G[i, pos] = 1
            y[i] = int(tricks) == 0
            continue
        trump = SUITS.index(kind) if kind in SUITS else -1
        index = {s: j for j, s in enumerate(s for s in range(6) if s != trump)}
        for held, off in ((kept, 0), (away, 7)):
            for s, r in held:
                if r == 4:
                    if off == 0: G[i, s] = 1
                elif s in index: S[i, index[s], off + PLAIN.index(r)] = 1
                elif off == 0: G[i, 6 + PLAIN.index(r)] = 1
        if ruf != '0': S[i, index[SUITS.index(ruf)], 14] = 1
        G[i, 13 + pos] = 1
        G[i, 18] = sum(EYES[r] for _, r in away) / 20
        y[i] = np.searchsorted(EDGES, int(eyes), 'right')
    return S, G, y


def train(name, S, G, y, epochs=40):
    n = len(y)
    order = base.rng.permutation(n)
    cut = n * 9 // 10
    tr, te = order[:cut], order[cut:]
    out = 2 if name.endswith('null') else 8
    net = base.Net(S.shape[2], G.shape[1], 16 if out == 2 else 24, 16 if out == 2 else 32, out)
    for ep in range(epochs):
        lr = 1.5e-3 * (1 + np.cos(np.pi * ep / epochs)) + 2e-5
        mix = base.rng.permutation(tr)
        for i in range(0, cut, 256):
            b = mix[i:i + 256]
            net.step(S[b], G[b], y[b], lr, 2e-2, True)
    p = base.softmax(net.forward(S[te], G[te])[-1])
    for goal in ([1] if out == 2 else [2, 4]):
        w, won = p[:, goal:].sum(1), y[te] >= goal
        print(name, n, 'ab Klasse', goal, 'Brier %.4f (ohne Netz %.4f)' % (((w - won) ** 2).mean(), won.mean() * (1 - won.mean())),
              [(round(float(w[m].mean()), 2), round(float(won[m].mean()), 2)) for m in ((w >= q / 10) & (w < (q + 1) / 10) for q in range(10)) if m.sum() > 20])
    return net.p


def text(p):
    v = np.concatenate([x.flatten() for x in p])
    assert abs(v).max() < 32
    return base64.b64encode(np.round(v * 1000).astype('<i2').tobytes()).decode()


if __name__ == '__main__':
    folder, target = sys.argv[1:]
    out = ['/**', ' * Gewichte der Netze aus `skat-five-eval.ts`, erzeugt von `bench/five-train.py`. Nicht von Hand ändern.',
           ' * Je Zahl zwei Bytes (Ganzzahl / 1000), als Base64.', ' */', "import type { FiveNet } from './skat-five-eval.js';", '',
           "function unpack(dims: FiveNet['dims'], text: string): FiveNet {", '  const bytes = atob(text);',
           '  const weights = new Float32Array(bytes.length / 2);',
           '  for (let i = 0; i < weights.length; i++) weights[i] = (((bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8)) << 16) >> 16) / 1000;',
           '  return { dims, weights };', '}', '', 'export const FIVE_NET = {']
    for mode in ('geber', 'alle', 'partner'):
        rows = [l.split() for f in glob.glob(f'{folder}/{mode}-*.txt') for l in open(f) if l.count(' ') == 6]
        out.append(f'  {mode}: {{')
        for group in ('suit', 'grand') if mode == 'partner' else ('suit', 'grand', 'null'):
            sel = [r for r in rows if (r[0] if r[0] in ('grand', 'null') else 'suit') == group and (mode != 'partner' or r[2] != '0')]
            S, G, y = encode(group, sel)
            p = train(f'{mode} {group}', S, G, y)
            (si, h1), (gh, h2), (o,) = p[0].shape, p[2].shape, p[5].shape
            out.append(f"    {group}: unpack([{si}, {gh - h1}, {h1}, {h2}, {o}], '{text(p)}'),")
        out.append('  },')
    open(target, 'w').write('\n'.join(out + ['};']) + '\n')
