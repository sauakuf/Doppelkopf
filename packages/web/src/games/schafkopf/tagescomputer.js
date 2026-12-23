// Eingefrorene Computer für das Blatt des Tages (Schafkopf). Erzeugt von scripts/tagescomputer.ts, nicht von Hand ändern.
// packages/core/src/random.ts
function createRng(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6d2b79f5 >>> 0;
		let t = a;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
// packages/skat-engine/src/cards.ts
const RANKS = [
	"A",
	"10",
	"K",
	"D",
	"B",
	"9",
	"8",
	"7"
];
const cardId = (c) => `${c.suit}-${c.rank}`;
const sameCard = (a, b) => a.suit === b.suit && a.rank === b.rank;
const EYES$1 = {
	A: 11,
	"10": 10,
	K: 4,
	D: 3,
	B: 2,
	"9": 0,
	"8": 0,
	"7": 0
};
const eyes = (c) => EYES$1[c.rank];
// packages/schafkopf-engine/src/types.ts
const SK_SUITS = [
	"kreuz",
	"pik",
	"herz",
	"karo"
];
const CALL_SUITS = [
	"kreuz",
	"pik",
	"karo"
];
const SEATS = [
	0,
	1,
	2,
	3
];
// packages/schafkopf-engine/src/rules.ts
const RANK_ORDER = [
	"A",
	"10",
	"K",
	"D",
	"B",
	"9",
	"8",
	"7"
];
function modeOf(c) {
	if (!c || c.type === "ruf") return "herz";
	return c.type === "solo" ? c.suit : c.type;
}
function isTrump(c, mode) {
	if (mode === "wenz") return c.rank === "B";
	if (mode === "geier") return c.rank === "D";
	return c.rank === "D" || c.rank === "B" || c.suit === mode;
}
const followSuit = (c, mode) => isTrump(c, mode) ? "trumpf" : c.suit;
function power(c, mode) {
	const plain = RANK_ORDER.length - RANK_ORDER.indexOf(c.rank);
	if (!isTrump(c, mode)) return plain;
	const suit = SK_SUITS.length - SK_SUITS.indexOf(c.suit);
	if (c.rank === "D" && mode !== "wenz") return 200 + suit;
	if (c.rank === "B" && mode !== "geier") return 100 + suit;
	return plain;
}
const calledAce = (c) => c?.type === "ruf" ? {
	suit: c.suit,
	rank: "A"
} : null;
function callableSuits(hand) {
	return CALL_SUITS.filter((s) => {
		const own = hand.filter((c) => c.suit === s && !isTrump(c, "herz"));
		return own.length > 0 && !own.some((c) => c.rank === "A");
	});
}
function contractRank(c) {
	if (c.type === "ruf") return 1;
	return {
		geier: 2,
		wenz: 3,
		solo: 4
	}[c.type] + (c.tout ? 3 : 0);
}
function legalContracts(hand, rules, current) {
	const plain = [
		{ type: "wenz" },
		...rules.geier ? [{ type: "geier" }] : [],
		...SK_SUITS.map((suit) => ({
			type: "solo",
			suit
		}))
	];
	const all = [
		...callableSuits(hand).map((suit) => ({
			type: "ruf",
			suit
		})),
		...plain,
		...plain.map((c) => ({
			...c,
			tout: true
		}))
	];
	return current ? all.filter((c) => contractRank(c) > contractRank(current)) : all;
}
function legalCards(hand, led, contract, called) {
	const mode = modeOf(contract);
	const ace = calledAce(contract);
	const bound = ace && !called && hand.some((c) => sameCard(c, ace)) ? ace : null;
	const inCalled = (c) => followSuit(c, mode) === ace?.suit;
	if (!led) {
		if (!bound || hand.filter(inCalled).length >= 4) return hand.slice();
		return hand.filter((c) => !inCalled(c) || sameCard(c, bound));
	}
	const suit = followSuit(led, mode);
	const same = hand.filter((c) => followSuit(c, mode) === suit);
	if (bound && suit === bound.suit) return [bound];
	if (same.length > 0) return same;
	const free = bound ? hand.filter((c) => !sameCard(c, bound)) : hand.slice();
	return free.length > 0 ? free : hand.slice();
}
// packages/schafkopf-engine/src/game.ts
function legalPlays(g) {
	if (g.phase !== "playing" || g.turn === null) return [];
	return legalCards(g.hands[g.turn], g.currentTrick?.plays[0]?.card ?? null, g.contract, g.called);
}
function legalKontra(g, seat) {
	if (g.phase !== "playing" || g.ramsch || !g.config.rules.kontra || !SEATS.includes(seat)) return [];
	const ace = calledAce(g.contract);
	const own = [...g.hands[seat], ...[...g.tricks, ...g.currentTrick ? [g.currentTrick] : []].flatMap((t) => t.plays.filter((p) => p.seat === seat).map((p) => p.card))];
	const party = seat === g.declarer || !!ace && own.some((c) => sameCard(c, ace));
	if (g.kontra.length === 0) return !party && g.hands[seat].length === 8 ? ["kontra"] : [];
	if (g.kontra.length > 1 || !party) return [];
	return g.actions.slice(g.actions.findIndex((a) => a.type === "kontra")).some((a) => a.type === "play" && a.seat === seat) ? [] : ["re"];
}
// packages/schafkopf-engine/src/sim.ts
const cardIndex = (c) => SK_SUITS.indexOf(c.suit) * 8 + RANKS.indexOf(c.rank);
const cardAt = (i) => ({
	suit: SK_SUITS[i >> 3],
	rank: RANKS[i & 7]
});
const ALL = Array.from({ length: 32 }, (_, i) => cardAt(i));
const EYES = ALL.map(eyes);
const TRUMP = 4;
const tables = new Map();
function tableFor(mode) {
	let t = tables.get(mode);
	if (!t) {
		const suit = ALL.map((c) => {
			const f = followSuit(c, mode);
			return f === "trumpf" ? TRUMP : SK_SUITS.indexOf(f);
		});
		const pw = ALL.map((c) => power(c, mode));
		const mask = [
			0,
			0,
			0,
			0,
			0
		];
		suit.forEach((s, i) => mask[s] |= 1 << i);
		const cost = suit.map((s, i) => s !== TRUMP ? 0 : pw[i] >= 200 ? 9 : pw[i] >= 100 ? 6 : 2);
		tables.set(mode, t = {
			suit,
			power: pw,
			mask,
			cost
		});
	}
	return t;
}
const bitIndex = (m) => 31 - Math.clz32(m & -m);
function bits(m) {
	const out = [];
	for (; m; m &= m - 1) out.push(bitIndex(m));
	return out;
}
const count = (m) => {
	let n = 0;
	for (; m; m &= m - 1) n++;
	return n;
};
const cloneWorld = (w) => ({
	...w,
	hands: w.hands.slice(),
	cards: w.cards.slice(),
	seats: w.seats.slice(),
	eyes: w.eyes.slice(),
	tricks: w.tricks.slice()
});
function legalMask(w, seat) {
	const t = tableFor(w.mode);
	const hand = w.hands[seat];
	const ace = w.ace >= 0 && !w.called && hand & 1 << w.ace ? 1 << w.ace : 0;
	const callSuit = ace ? t.mask[t.suit[w.ace]] : 0;
	if (w.cards.length === 0) return !ace || count(hand & callSuit) >= 4 ? hand : hand & ~callSuit | ace;
	const same = hand & t.mask[t.suit[w.cards[0]]];
	if (same) return same & ace || same;
	return hand & ~ace || hand;
}
const beats = (t, a, b) => t.suit[a] === t.suit[b] ? t.power[a] > t.power[b] : t.suit[a] === TRUMP;
const bestIn = (t, cards) => {
	let b = 0;
	for (let i = 1; i < cards.length; i++) if (beats(t, cards[i], cards[b])) b = i;
	return b;
};
function playIn(w, card) {
	const t = tableFor(w.mode);
	w.hands[w.turn] &= ~(1 << card);
	w.cards.push(card);
	w.seats.push(w.turn);
	if (w.cards.length < 4) {
		w.turn = w.turn + 1 & 3;
		return;
	}
	const win = w.seats[bestIn(t, w.cards)];
	w.eyes[win] += EYES[w.cards[0]] + EYES[w.cards[1]] + EYES[w.cards[2]] + EYES[w.cards[3]];
	w.tricks[win]++;
	if (w.ace >= 0 && t.suit[w.cards[0]] === t.suit[w.ace]) w.called = true;
	w.cards = [];
	w.seats = [];
	w.turn = win;
}
function canBeat(w, t, s, card, led) {
	const same = w.hands[s] & t.mask[led];
	for (let m = same || w.hands[s] & t.mask[TRUMP]; m; m &= m - 1) if (beats(t, bitIndex(m), card)) return true;
	return false;
}
const argmax = (m, f) => {
	let best = -1;
	let top = -1e400;
	for (; m; m &= m - 1) {
		const c = bitIndex(m);
		const v = f(c);
		if (v > top) [best, top] = [c, v];
	}
	return best;
};
function policy(w) {
	const t = tableFor(w.mode);
	const me = w.turn;
	const legal = legalMask(w, me);
	if ((legal & legal - 1) === 0) return bitIndex(legal);
	if (w.ramsch) return ramschPolicy(w, t, legal);
	const mine = w.party >> me & 1;
	const foe = (s) => (w.party >> s & 1) !== mine;
	const low = (c) => -EYES[c] - t.cost[c] - t.power[c] / 1e3;
	if (w.cards.length === 0) {
		const foes = [
			1,
			2,
			3
		].map((i) => me + i & 3).filter(foe);
		const foeTrumps = foes.some((s) => w.hands[s] & t.mask[TRUMP]);
		return argmax(legal, (c) => {
			const s = t.suit[c];
			const safe = !foes.some((f) => canBeat(w, t, f, c, s));
			if (s === TRUMP) {
				if (!mine) return safe ? -8 - t.cost[c] / 2 : -14 - EYES[c] - t.cost[c];
				if (!foeTrumps) return -5 - t.cost[c];
				return safe ? 9 + t.power[c] / 1e3 : 1 - EYES[c] - t.cost[c] / 3;
			}
			if (safe) return 8 + EYES[c] / 2;
			return (!mine && w.ace >= 0 && !w.called && s === t.suit[w.ace] ? 8 : 0) - 2 - EYES[c];
		});
	}
	const led = t.suit[w.cards[0]];
	const b = bestIn(t, w.cards);
	const best = w.cards[b];
	let pot = 0;
	for (const c of w.cards) pot += EYES[c];
	const rest = [];
	for (let k = 1; k < 4 - w.cards.length; k++) if (foe(me + k & 3)) rest.push(me + k & 3);
	const secure = (c) => !rest.some((s) => canBeat(w, t, s, c, led));
	const smear = (c) => EYES[c] - t.cost[c] * 1.2 - t.power[c] / 1e3;
	if (!foe(w.seats[b]) && secure(best)) return argmax(legal, smear);
	let take = 0;
	for (let m = legal; m; m &= m - 1) {
		const c = bitIndex(m);
		if (beats(t, c, best) && secure(c)) take |= 1 << c;
	}
	if (take) {
		const c = argmax(take, smear);
		if (pot + EYES[c] + (4 - w.cards.length) * 2 >= t.cost[c]) return c;
	}
	for (let k = 1; k < 4 - w.cards.length; k++) {
		const s = me + k & 3;
		if (foe(s)) continue;
		for (let m = legalMask(w, s); m; m &= m - 1) if (beats(t, bitIndex(m), best) && secure(bitIndex(m))) return argmax(legal, smear);
	}
	return argmax(legal, low);
}
function ramschPolicy(w, t, legal) {
	if (w.cards.length === 0) return argmax(legal, (c) => -t.power[c] - EYES[c] * 2 - (t.suit[c] === TRUMP ? 5 : 0));
	const best = w.cards[bestIn(t, w.cards)];
	let under = 0;
	for (let m = legal; m; m &= m - 1) if (!beats(t, bitIndex(m), best)) under |= 1 << bitIndex(m);
	if (under) return argmax(under, (c) => EYES[c] + t.cost[c] + t.power[c] / 1e3);
	return w.cards.length === 3 ? argmax(legal, (c) => t.power[c] - EYES[c] * 3) : argmax(legal, (c) => -t.power[c] - EYES[c]);
}
function solve(w, alpha = -1, beta = 121) {
	if (!w.hands[w.turn]) return partyEyes(w);
	const max = w.party >> w.turn & 1;
	const t = tableFor(w.mode);
	const moves = bits(legalMask(w, w.turn));
	if (moves.length > 1) moves.sort((a, b) => t.power[b] - t.power[a] + (EYES[b] - EYES[a]) / 20);
	let best = max ? -1 : 121;
	for (const c of moves) {
		const n = cloneWorld(w);
		playIn(n, c);
		const v = solve(n, alpha, beta);
		if (max) {
			if (v > best) best = v;
			if (v > alpha) alpha = v;
		} else {
			if (v < best) best = v;
			if (v < beta) beta = v;
		}
		if (alpha >= beta) break;
	}
	return best;
}
const partyEyes = (w) => w.eyes.reduce((n, e, s) => n + (w.party >> s & 1 ? e : 0), 0);
const partyTricks = (w) => w.tricks.reduce((n, e, s) => n + (w.party >> s & 1 ? e : 0), 0);
function playOut(w) {
	while (w.hands[w.turn]) playIn(w, policy(w));
	return w;
}
// packages/schafkopf-engine/src/bot.ts
const TUNING = {
	leicht: {
		bid: 10,
		play: 0,
		exact: 0,
		kontra: 2
	},
	mittel: {
		bid: 24,
		play: 16,
		exact: 0,
		kontra: .92
	},
	schwer: {
		bid: 80,
		play: 160,
		exact: 3,
		kontra: .9
	}
};
const BID_MARGIN = {
	ruf: .15,
	solo: .6
};
const toMask = (cards) => cards.reduce((m, c) => m | 1 << cardIndex(c), 0);
const allTricks = (g) => [...g.tricks, ...g.currentTrick ? [g.currentTrick] : []];
function knowledge(g, me) {
	const mode = modeOf(g.contract);
	const t = tableFor(mode);
	const missing = SEATS.map(() => 0);
	const played = SEATS.map(() => 0);
	const ace = calledAce(g.contract);
	let aceSeats = ace ? SEATS.filter((s) => s !== me && s !== g.declarer) : [];
	for (const trick of allTricks(g)) {
		const led = trick.plays[0] && t.suit[cardIndex(trick.plays[0].card)];
		for (const p of trick.plays) {
			played[p.seat] |= 1 << cardIndex(p.card);
			if (t.suit[cardIndex(p.card)] !== led) missing[p.seat] |= t.mask[led];
		}
		if (ace && trick.plays[0] && followSuit(trick.plays[0].card, mode) === ace.suit && !trick.plays.some((p) => sameCard(p.card, ace))) {
			const others = aceSeats.filter((s) => !trick.plays.some((p) => p.seat === s));
			aceSeats = trick.plays.length < 4 && others.length ? others : aceSeats.filter((s) => s === trick.plays[0].seat);
		}
	}
	return {
		missing,
		played,
		ace: ace ? cardIndex(ace) : -1,
		aceSeats
	};
}
function plausible(hand, c) {
	const t = tableFor(modeOf(c));
	const trumps = bits(hand & t.mask[4]).length;
	if (c.type === "ruf") return trumps >= 4 && (hand & t.mask[SK_SUITS.indexOf(c.suit)]) !== 0;
	return trumps >= (c.type === "solo" ? 6 : 2);
}
function sampleHands(g, me, rng) {
	const k = knowledge(g, me);
	const own = toMask(g.hands[me]);
	const unknown = bits(~k.played.reduce((a, b) => a | b, own));
	const need = SEATS.map((s) => s === me ? 0 : g.hands[s].length);
	let fallback = null;
	for (let attempt = 0; attempt < 40; attempt++) {
		const strict = attempt < 30;
		const left = need.slice();
		const hands = SEATS.map((s) => s === me ? own : 0);
		const cards = unknown.map((c) => {
			const seats = SEATS.filter((s) => s !== me && (!strict || !(k.missing[s] >> c & 1) && (c !== k.ace || k.aceSeats.includes(s))));
			return {
				c,
				seats,
				r: seats.length + rng()
			};
		}).sort((a, b) => a.r - b.r);
		let ok = true;
		for (const { c, seats } of cards) {
			let sum = 0;
			for (const s of seats) sum += left[s];
			if (!sum) {
				ok = false;
				break;
			}
			let r = rng() * sum;
			const s = seats.find((x) => (r -= left[x]) < 0) ?? seats.find((x) => left[x] > 0);
			hands[s] |= 1 << c;
			left[s]--;
		}
		if (!ok) continue;
		if (g.declarer === null || g.declarer === me || plausible(hands[g.declarer] | k.played[g.declarer], g.contract)) return hands;
		if (strict) fallback ??= hands;
		if (attempt >= 12 && fallback) return fallback;
		fallback ??= hands;
	}
	return fallback;
}
function worldOf(g, hands) {
	const ace = calledAce(g.contract);
	const a = ace ? cardIndex(ace) : -1;
	let party = g.declarer === null ? 0 : 1 << g.declarer;
	if (a >= 0) {
		const open = allTricks(g).flatMap((t) => t.plays).find((p) => sameCard(p.card, ace));
		const s = open ? open.seat : hands.findIndex((h) => h >> a & 1);
		if (s >= 0) party |= 1 << s;
	}
	return {
		mode: modeOf(g.contract),
		hands: hands.slice(),
		turn: g.turn,
		cards: (g.currentTrick?.plays ?? []).map((p) => cardIndex(p.card)),
		seats: (g.currentTrick?.plays ?? []).map((p) => p.seat),
		party,
		declarer: g.declarer ?? -1,
		ramsch: g.ramsch,
		ace: a,
		called: g.called,
		eyes: SEATS.map((s) => g.tricks.reduce((n, t) => n + (t.winner === s ? t.eyes : 0), 0)),
		tricks: SEATS.map((s) => g.tricks.filter((t) => t.winner === s).length)
	};
}
const isTout = (c) => c.type !== "ruf" && !!c.tout;
function payoff(c, soloBase, eyes, tricks) {
	const base = c.type === "ruf" ? 1 : soloBase;
	if (isTout(c)) return (tricks === 8 ? 2 : -2) * base + tricks / 10;
	return (eyes >= 61 ? 1 : -1) * (base + ((eyes >= 91 || eyes <= 30 ? 1 : 0) + (tricks === 8 || tricks === 0 ? 1 : 0))) + (eyes - 60) / 60;
}
function utility(g, w, me, eyes) {
	if (w.ramsch) {
		const most = Math.max(...w.eyes);
		if (w.tricks[me] === 8) return 12;
		return (w.eyes[me] === most ? -3 : 1) - w.eyes[me] / 60;
	}
	const v = payoff(g.contract, g.config.rules.soloValue / 10, eyes, partyTricks(w));
	return w.party >> me & 1 ? v : -v;
}
function finishWorld(g, w, me, exact) {
	if (!w.ramsch && !isTout(g.contract) && exact) {
		const eyes = solve(w);
		const v = payoff(g.contract, g.config.rules.soloValue / 10, eyes, eyes === 120 ? 8 : eyes === 0 ? 0 : 1);
		return w.party >> me & 1 ? v : -v;
	}
	playOut(w);
	return utility(g, w, me, partyEyes(w));
}
function chooseCard(g, me, tune, rng) {
	const legal = legalPlays(g);
	if (legal.length === 1) return legal[0];
	if (tune.play === 0) return cardAt(policy(worldOf(g, sampleHands(g, me, rng))));
	const moves = legal.map(cardIndex);
	const sums = moves.map(() => 0);
	const exact = g.hands[me].length <= tune.exact;
	for (let i = 0; i < tune.play; i++) {
		const w = worldOf(g, sampleHands(g, me, rng));
		moves.forEach((c, j) => {
			const n = cloneWorld(w);
			playIn(n, c);
			sums[j] += finishWorld(g, n, me, exact);
		});
	}
	const t = tableFor(modeOf(g.contract));
	const score = (j) => sums[j] / tune.play - (EYES[moves[j]] + t.cost[moves[j]]) / 5e3;
	let best = 0;
	for (let j = 1; j < moves.length; j++) if (score(j) > score(best)) best = j;
	return cardAt(moves[best]);
}
function ownRun(hand, c) {
	const t = tableFor(modeOf(c));
	const n = bits(t.mask[4]).sort((a, b) => t.power[b] - t.power[a]).findIndex((x) => !(hand >> x & 1));
	return n >= (c.type === "wenz" || c.type === "geier" ? 2 : 3) ? n : 0;
}
function estimateContract(g, me, contract, deals) {
	const lead = (g.config.dealer + 1) % 4;
	const trial = {
		...g,
		contract,
		declarer: me,
		turn: lead,
		currentTrick: null
	};
	const run = ownRun(deals[0][me], contract);
	let value = 0;
	let win = 0;
	let all = 0;
	for (const hands of deals) {
		const w = playOut(worldOf(trial, hands));
		const eyes = partyEyes(w);
		value += payoff(contract, g.config.rules.soloValue / 10, eyes, partyTricks(w)) + (eyes >= 61 ? run : -run);
		if (eyes >= 61) win++;
		if (partyTricks(w) === 8) all++;
	}
	return {
		value: value / deals.length,
		win: win / deals.length,
		all: all / deals.length
	};
}
function chooseBid(g, me, tune, rng) {
	const free = {
		...g,
		contract: null,
		declarer: null
	};
	const deals = Array.from({ length: tune.bid }, () => sampleHands(free, me, rng));
	let best = null;
	for (const contract of legalContracts(g.hands[me], g.config.rules, null)) {
		if (isTout(contract)) continue;
		const e = estimateContract(g, me, contract, deals);
		const alone = contract.type !== "ruf";
		if (e.value < (alone ? BID_MARGIN.solo : BID_MARGIN.ruf)) continue;
		const gain = e.value * (alone ? 3 : 1);
		const pickIt = alone && e.all >= .95 ? {
			...contract,
			tout: true
		} : contract;
		if (g.contract && contractRank(pickIt) <= contractRank(g.contract)) continue;
		if (!best || gain > best.gain) best = {
			contract: pickIt,
			gain
		};
	}
	return best ? {
		type: "declare",
		seat: me,
		contract: best.contract
	} : {
		type: "pass",
		seat: me
	};
}
function winChance(g, me, n, rng) {
	let won = 0;
	for (let i = 0; i < n; i++) {
		const w = playOut(worldOf(g, sampleHands(g, me, rng)));
		if ((isTout(g.contract) ? partyTricks(w) === 8 : partyEyes(w) >= 61) === !!(w.party >> me & 1)) won++;
	}
	return won / n;
}
function schafkopfBotAction(g, seat, level, rng) {
	if (g.turn !== seat) return null;
	const tune = TUNING[level];
	if (g.phase === "bidding") return chooseBid(g, seat, tune, rng);
	if (g.phase !== "playing") return null;
	const [say] = legalKontra(g, seat);
	if (say && tune.kontra <= 1 && winChance(g, seat, tune.bid, rng) >= tune.kontra) return {
		type: "kontra",
		seat,
		level: say
	};
	return {
		type: "play",
		seat,
		card: cardId(chooseCard(g, seat, tune, rng))
	};
}
// \0tagescomputer
const frozenSchafkopfAction = (state, seat, seed) => schafkopfBotAction(state, seat, "mittel", createRng(seed));
export { frozenSchafkopfAction };
