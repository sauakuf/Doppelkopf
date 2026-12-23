// Eingefrorene Computer für das Blatt des Tages (Stiche ansagen). Erzeugt von scripts/tagescomputer.ts, nicht von Hand ändern.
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
// packages/stiche-engine/src/cards.ts
const SUITS = [
	"kreuz",
	"pik",
	"herz",
	"karo"
];
const RANKS = [
	"A",
	"K",
	"D",
	"B",
	"10",
	"9",
	"8",
	"7",
	"6",
	"5",
	"4",
	"3",
	"2"
];
const cardId = (c) => `${c.suit}-${c.rank}`;
const strength = (c) => RANKS.length - 1 - RANKS.indexOf(c.rank);
// packages/stiche-engine/src/game.ts
const trumpOf = (g) => g.trumpCard?.suit ?? null;
const bidSum = (g) => g.bids.reduce((s, b) => s + (b ?? 0), 0);
function forbiddenBid(g) {
	if (g.phase !== "bidding" || !g.rules.mustMiss || g.bids.filter((b) => b === null).length !== 1) return null;
	const rest = g.cards - bidSum(g);
	return rest >= 0 ? rest : null;
}
function legalBids(g) {
	if (g.phase !== "bidding") return [];
	const no = forbiddenBid(g);
	return Array.from({ length: g.cards + 1 }, (_, i) => i).filter((b) => b !== no);
}
function legalPlays(g) {
	if (g.phase !== "playing" || g.turn === null) return [];
	const hand = g.hands[g.turn];
	const led = g.current[0]?.card.suit;
	const follow = hand.filter((c) => c.suit === led);
	return follow.length ? follow : hand;
}
function scoreOf(rules, bid, won) {
	if (bid === won) return 10 + won;
	if (rules.scoring === "stiche") return won;
	return rules.scoring === "abzug" ? -2 * Math.abs(bid - won) : 0;
}
// packages/stiche-engine/src/bot.ts
const BOT_TUNING = {
	mittel: {
		samples: 6,
		fit: 1,
		spite: 0
	},
	schwer: {
		samples: 120,
		fit: 4,
		spite: .3
	}
};
const toInt = (c) => SUITS.indexOf(c.suit) * 13 + strength(c);
const suitOf = (c) => c / 13 | 0;
const rankOf = (c) => c % 13;
const fromInt = (c) => ({
	suit: SUITS[suitOf(c)],
	rank: RANKS[12 - rankOf(c)]
});
const LONG_SIDE = [
	0,
	0,
	0,
	0,
	0,
	.02,
	.04,
	.06,
	.1,
	.17,
	.33,
	.58,
	.85
];
const LONG_TRUMP = [
	.2,
	.22,
	.25,
	.28,
	.32,
	.37,
	.43,
	.5,
	.58,
	.68,
	.8,
	.92,
	1
];
function estimateTricks(hand, trump, players) {
	const w = Math.min(1, (hand.length - 1) / 5);
	let sum = 0;
	for (const c of hand) {
		const r = rankOf(c);
		const isTrump = suitOf(c) === trump;
		const short = ((51 - (12 - r) - (isTrump || trump < 0 ? 0 : 13)) / 51) ** (players - 1) * (isTrump ? 1 : .6);
		const long = (isTrump ? LONG_TRUMP : LONG_SIDE)[r] * (4 / Math.max(4, players)) ** (isTrump ? .3 : .6);
		sum += short * (1 - w) + long * w;
	}
	return sum;
}
const beats = (c, best, trump) => suitOf(c) === suitOf(best) ? c > best : suitOf(c) === trump;
function ruleCard(hand, table, players, trump, need) {
	const value = (c) => rankOf(c) + (suitOf(c) === trump ? 13 : 0);
	const pick = (cs, high) => cs.reduce((a, b) => value(b) > value(a) === high ? b : a);
	if (!table.length) return pick(hand, need > 0);
	const led = suitOf(table[0]);
	const follow = hand.filter((c) => suitOf(c) === led);
	const legal = follow.length ? follow : hand;
	let best = table[0];
	for (const c of table) if (beats(c, best, trump)) best = c;
	const winners = legal.filter((c) => beats(c, best, trump));
	const losers = legal.filter((c) => !beats(c, best, trump));
	const last = table.length === players - 1;
	if (need > 0) {
		if (!winners.length) return pick(losers, false);
		return pick(winners, !last && follow.length > 0);
	}
	return losers.length ? pick(losers, true) : pick(winners, last);
}
function playOut(s, trump, first) {
	const n = s.hands.length;
	const hands = s.hands.map((h) => h.slice());
	const won = s.won.slice();
	let table = s.table.slice();
	let leader = s.leader;
	let forced = first;
	while (table.length || hands[leader].length) {
		while (table.length < n) {
			const seat = (leader + table.length) % n;
			const hand = hands[seat];
			const c = forced ?? ruleCard(hand, table, n, trump, s.bids[seat] - won[seat]);
			forced = null;
			hand.splice(hand.indexOf(c), 1);
			table.push(c);
		}
		let best = 0;
		for (let i = 1; i < n; i++) if (beats(table[i], table[best], trump)) best = i;
		leader = (leader + best) % n;
		won[leader]++;
		table = [];
	}
	return won;
}
function knowledge(g, seat) {
	const n = g.hands.length;
	const hand = g.hands[seat].map(toInt);
	const seen = new Set(hand);
	if (g.trumpCard) seen.add(toInt(g.trumpCard));
	const voids = Array.from({ length: n }, () => [
		false,
		false,
		false,
		false
	]);
	const played = Array.from({ length: n }, () => []);
	for (const plays of [...g.tricks.map((t) => t.plays), g.current]) for (const p of plays) {
		const c = toInt(p.card);
		seen.add(c);
		played[p.seat].push(c);
		const led = plays[0].card.suit;
		if (p.card.suit !== led) voids[p.seat][SUITS.indexOf(led)] = true;
	}
	return {
		hand,
		unknown: Array.from({ length: 52 }, (_, c) => c).filter((c) => !seen.has(c)),
		voids,
		played
	};
}
function deal(k, sizes, seat, rng) {
	const n = sizes.length;
	for (let attempt = 0;; attempt++) {
		const strict = attempt < 20;
		const hands = Array.from({ length: n }, () => []);
		hands[seat] = k.hand;
		const room = sizes.map((s, i) => i === seat ? 0 : s);
		room.push(k.unknown.length - room.reduce((a, b) => a + b, 0));
		const may = (c, i) => room[i] > 0 && (i === n || !strict || !k.voids[i][suitOf(c)]);
		const choices = (c) => k.voids.reduce((a, v, i) => a + (i !== seat && !v[suitOf(c)] ? 1 : 0), 0);
		const cards = k.unknown.map((c) => ({
			c,
			o: choices(c) + rng()
		})).sort((a, b) => a.o - b.o);
		let ok = true;
		for (const { c } of cards) {
			let total = 0;
			for (let i = 0; i <= n; i++) if (may(c, i)) total += room[i];
			if (!total) {
				ok = false;
				break;
			}
			let x = rng() * total;
			let to = -1;
			for (let i = 0; i <= n; i++) if (may(c, i)) {
				to = i;
				x -= room[i];
				if (x < 0) break;
			}
			room[to]--;
			if (to < n) hands[to].push(c);
		}
		if (ok) return hands;
	}
}
function think(g, seat, rng, tuning) {
	const n = g.hands.length;
	const trump = g.trumpCard ? SUITS.indexOf(trumpOf(g)) : -1;
	const k = knowledge(g, seat);
	const bidding = g.phase === "bidding";
	const own = estimateTricks(k.hand, trump, n);
	const options = bidding ? legalBids(g).filter((b) => Math.abs(b - own) <= 2.5) : legalPlays(g).map(toInt);
	if (!options.length) options.push(legalBids(g)[0]);
	const value = options.map(() => 0);
	const sizes = g.hands.map((h) => h.length);
	const leader = g.current[0]?.seat ?? (bidding ? (g.dealer + 1) % n : seat);
	const table = g.current.map((p) => toInt(p.card));
	for (let s = 0; options.length > 1 && s < tuning.samples; s++) {
		let hands = [];
		let bestFit = 1e400;
		for (let f = 0; f < tuning.fit; f++) {
			const h = deal(k, sizes, seat, rng);
			let miss = 0;
			if (tuning.fit > 1) g.bids.forEach((b, i) => i !== seat && b !== null && (miss += Math.abs(b - estimateTricks([...h[i], ...k.played[i]], trump, n))));
			if (miss < bestFit) [bestFit, hands] = [miss, h];
		}
		const bids = g.bids.map((b, i) => b ?? Math.round(estimateTricks(hands[i], trump, n)));
		options.forEach((o, i) => {
			if (bidding) bids[seat] = o;
			const won = playOut({
				hands,
				table,
				leader,
				won: g.won,
				bids
			}, trump, bidding ? null : o);
			let others = 0;
			won.forEach((w, p) => p !== seat && (others += scoreOf(g.rules, bids[p], w)));
			value[i] += scoreOf(g.rules, bids[seat], won[seat]) - tuning.spite * others / (n - 1);
		});
	}
	const best = options[value.indexOf(Math.max(...value))];
	return bidding ? {
		type: "bid",
		seat,
		tricks: best
	} : {
		type: "play",
		seat,
		card: cardId(fromInt(best))
	};
}
function botAction(g, seat, level, rng) {
	if (g.turn !== seat || g.phase === "finished") return null;
	if (level !== "leicht") return think(g, seat, rng, BOT_TUNING[level]);
	const n = g.hands.length;
	const trump = g.trumpCard ? SUITS.indexOf(trumpOf(g)) : -1;
	const hand = g.hands[seat].map(toInt);
	if (g.phase === "bidding") {
		const want = estimateTricks(hand, trump, n) + (rng() - .5) * .8;
		return {
			type: "bid",
			seat,
			tricks: legalBids(g).reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a)
		};
	}
	const card = ruleCard(hand, g.current.map((p) => toInt(p.card)), n, trump, g.bids[seat] - g.won[seat]);
	return {
		type: "play",
		seat,
		card: cardId(fromInt(card))
	};
}
// \0tagescomputer
const frozenStAction = (state, seat, seed) => botAction(state, seat, "schwer", createRng(seed));
export { frozenStAction };
