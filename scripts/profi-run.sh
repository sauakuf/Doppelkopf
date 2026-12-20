#!/bin/bash
# Aufruf: PROFI_A='{"samples":160}' scripts/profi-run.sh Blätter [Prozesse] [A] [B] [Start]
# Verteilt die Blätter auf mehrere Prozesse und fasst zusammen: Punkte je Spieler und Spiel für A (B = −A),
# Standardfehler, Laufzeit.
N=${1:-400}; P=${2:-4}; A=${3:-profi}; B=${4:-schwer}; S=${5:-0}
DIR=$(cd "$(dirname "$0")/.." && pwd)
per=$(( (N + P - 1) / P ))
tmp=$(mktemp -d)
for i in $(seq 0 $((P-1))); do
  (cd "$DIR" && npx vite-node scripts/profi-arena.ts "$A" "$B" "$per" $((S + i*per)) > "$tmp/$i.json" 2>"$tmp/$i.err") &
done
wait
cat "$tmp"/*.err | grep -v "^$" | head -5
node -e '
const fs=require("fs");const d=process.argv[1];let n=0,s=0,q=0,st={};
for(const f of fs.readdirSync(d).filter(f=>f.endsWith(".json"))){const t=fs.readFileSync(d+"/"+f,"utf8").trim();if(!t)continue;const j=JSON.parse(t);n+=j.n;s+=j.sum;q+=j.sumsq;for(const k in j.stats)st[k]=(st[k]||0)+j.stats[k];}
const m=s/n,sd=Math.sqrt(q/n-m*m),se=sd/Math.sqrt(n);
console.log(`A ${m>=0?"+":""}${m.toFixed(3)} ± ${se.toFixed(3)} Punkte je Spieler und Spiel (${n} Blätter, ${2*n} Spiele) ${JSON.stringify(st)}`);
' "$tmp"
