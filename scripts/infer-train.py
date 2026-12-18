"""
Trainiert den gelernten Rückschluss (siehe packages/engine/src/infer-model.ts): Softmax-Regression je
Kartenbild über die drei Mitspieler, mit log(Handgröße) als festem Versatz und unmöglichen Haltern
(Fehlfarbe) ausgeblendet. Aufruf: python3 scripts/infer-train.py daten1.jsonl [daten2.jsonl ...]
Gibt Gewichte als JSON aus und meldet die mittlere Log-Likelihood gegenüber der Gleichverteilung.
"""
import json
import sys

import numpy as np

rows = []
for path in sys.argv[1:]:
    with open(path) as fh:
        for line in fh:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
A = np.array(rows, dtype=np.float64)
face = A[:, 0].astype(int)
holder = A[:, 1].astype(int)
slots = A[:, 2:5]
can = A[:, 5:8]
F = (A.shape[1] - 8) // 3
X = A[:, 8:].reshape(-1, 3, F)
n = len(A)
rng = np.random.default_rng(1)
idx = rng.permutation(n)
cut = int(n * 0.8)
tr, te = idx[:cut], idx[cut:]
offset = np.where(can > 0, np.log(np.maximum(slots, 1e-9)), -1e9)


def loglik(W, ids):
    s = np.einsum('nkf,nf->nk', X[ids], W[face[ids]]) + offset[ids]
    s -= s.max(axis=1, keepdims=True)
    p = np.exp(s)
    p /= p.sum(axis=1, keepdims=True)
    return np.log(np.maximum(p[np.arange(len(ids)), holder[ids]], 1e-12)), p


W = np.zeros((24, F))
m = np.zeros_like(W)
v = np.zeros_like(W)
lr, l2 = 0.05, 1e-4
base = loglik(W, te)[0].mean()
for it in range(1, 401):
    ll, p = loglik(W, tr)
    onehot = np.zeros_like(p)
    onehot[np.arange(len(tr)), holder[tr]] = 1
    g = np.einsum('nk,nkf->nf', onehot - p, X[tr])
    grad = np.zeros_like(W)
    np.add.at(grad, face[tr], g)
    grad = -grad / len(tr) + l2 * W
    m = 0.9 * m + 0.1 * grad
    v = 0.999 * v + 0.001 * grad * grad
    W -= lr * (m / (1 - 0.9 ** it)) / (np.sqrt(v / (1 - 0.999 ** it)) + 1e-8)
    if it % 100 == 0:
        print(f'it {it}: train {ll.mean():.4f} test {loglik(W, te)[0].mean():.4f} (gleichverteilt {base:.4f})', file=sys.stderr)
print(json.dumps([[round(x, 3) for x in r] for r in W]))
