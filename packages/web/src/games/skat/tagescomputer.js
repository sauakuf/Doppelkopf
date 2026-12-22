// Eingefrorene Computer für das Skat-Blatt des Tages. Erzeugt von scripts/skat-tagescomputer.ts, nicht von Hand ändern.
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
function shuffle(items, rng) {
	const out = items.slice();
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}
// packages/core/src/errors.ts
const pick = (items, rng) => items[Math.floor(rng() * items.length)];
// packages/skat-engine/src/cards.ts
const SUITS = [
	"kreuz",
	"pik",
	"herz",
	"karo"
];
const SUITS6 = [
	"voll",
	"kreuz",
	"pik",
	"herz",
	"karo",
	"leer"
];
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
const EYES = {
	A: 11,
	"10": 10,
	K: 4,
	D: 3,
	B: 2,
	"9": 0,
	"8": 0,
	"7": 0
};
const eyes = (c) => EYES[c.rank];
function createDeck(suits = SUITS) {
	return suits.flatMap((suit) => RANKS.map((rank) => ({
		suit,
		rank
	})));
}
const isJack = (c) => c.rank === "B";
// packages/skat-engine/src/format.ts
const make = (variant, suits, players, handSize, skatSize) => {
	const totalEyes = suits.length * 30;
	return {
		variant,
		suits,
		players,
		handSize,
		skatSize,
		totalEyes,
		winAt: totalEyes / 2 + 1,
		schneiderAt: totalEyes / 4
	};
};
const FORMATS = {
	normal: make("normal", SUITS, 3, 10, 2),
	"fuenf-geber-setzt-aus": make("fuenf-geber-setzt-aus", SUITS6, 4, 11, 4),
	"fuenf-alle-spielen": make("fuenf-alle-spielen", SUITS6, 5, 9, 3)
};
const NORMAL_FORMAT = FORMATS.normal;
const formatOf = (x) => FORMATS[("config" in x ? x.config.variant : x.variant) ?? "normal"];
// packages/skat-engine/src/types.ts
const seatsOf = (players) => Array.from({ length: players }, (_, i) => i);
const KONTRA_LEVELS = [
	"kontra",
	"re",
	"bock",
	"hirsch"
];
const BOCK_TRIGGERS = [
	"kontra-verloren",
	"re",
	"sechzig",
	"schneider",
	"schwarz",
	"grand-hand",
	"ueberreizt"
];
const triggers = (on) => Object.fromEntries(BOCK_TRIGGERS.map((t) => [t, on.includes(t)]));
triggers([
	"kontra-verloren",
	"re",
	"sechzig"
]);
const allTricks = (s) => [...s.tricks.map((t) => t.plays), ...s.currentTrick ? [s.currentTrick.plays] : []];
const allPlays = (s) => allTricks(s).flat();
// packages/skat-engine/src/partner.ts
const partnerRule = (config) => !!config.rules.partner && config.variant === "fuenf-alle-spielen";
function winAtOf(state) {
	const f = formatOf(state);
	if (f.variant !== "fuenf-alle-spielen") return f.winAt;
	const { soloWinAt, partnerWinAt } = state.config.rules;
	return (state.declaration?.ruf ? partnerWinAt : soloWinAt) ?? f.winAt;
}
const calledAce = (state) => state.declaration?.ruf ? {
	suit: state.declaration.ruf,
	rank: "A"
} : null;
function callableSuits(cards, d, suits) {
	if (d.hand || d.kind === "null") return [];
	return suits.filter((suit) => suit !== d.kind && !cards.some((c) => sameCard(c, {
		suit,
		rank: "A"
	})));
}
function legalCalls(state, seat, d) {
	if (!partnerRule(state.config)) return [];
	return callableSuits([...state.hands[seat], ...state.discarded], d, formatOf(state).suits);
}
function partnerOf(state) {
	const ace = calledAce(state);
	if (!ace) return null;
	const seat = state.initialHands.findIndex((h) => h.some((c) => sameCard(c, ace)));
	return seat < 0 ? null : seat;
}
function knownPartner(state, viewer) {
	const ace = calledAce(state);
	if (!ace) return null;
	const shown = allPlays(state).find((p) => sameCard(p.card, ace));
	if (shown) return shown.seat;
	const partner = partnerOf(state);
	return partner !== null && (partner === viewer || state.phase === "finished") ? partner : null;
}
// packages/skat-engine/src/rules.ts
const BASE_VALUE = {
	leer: 8,
	karo: 9,
	herz: 10,
	pik: 11,
	kreuz: 12,
	voll: 13,
	grand: 24
};
function nullValue(d) {
	if (d.ouvert) return d.hand ? 59 : 46;
	return d.hand ? 35 : 23;
}
function makeBidValues(suits) {
	const maxSuit = suits.length + 7 + 7;
	const maxGrand = suits.length + 7;
	const values = new Set([
		23,
		35,
		46,
		59
	]);
	for (const s of suits) for (let m = 2; m <= maxSuit; m++) values.add(BASE_VALUE[s] * m);
	for (let m = 2; m <= maxGrand; m++) values.add(BASE_VALUE.grand * m);
	const min = Math.min(...suits.map((s) => BASE_VALUE[s] * 2));
	return [...values].filter((v) => v >= min).sort((a, b) => a - b);
}
const BID_VALUES = makeBidValues(SUITS);
const BID_VALUES6 = makeBidValues(SUITS6);
const bidValuesOf = (f = NORMAL_FORMAT) => f.suits.length === 6 ? BID_VALUES6 : BID_VALUES;
const minBidOf = (f = NORMAL_FORMAT) => bidValuesOf(f)[0];
const JACK_ORDER = SUITS6;
const PLAIN_ORDER = [
	"A",
	"10",
	"K",
	"D",
	"9",
	"8",
	"7"
];
const NULL_ORDER = [
	"A",
	"K",
	"D",
	"B",
	"10",
	"9",
	"8",
	"7"
];
function isTrump(card, kind) {
	if (kind === "null") return false;
	if (isJack(card)) return true;
	return card.suit === kind;
}
const playSuit = (card, kind) => isTrump(card, kind) ? "trumpf" : card.suit;
function trumpOrder(kind, suits = SUITS) {
	if (kind === "null") return [];
	const jacks = JACK_ORDER.filter((s) => suits.includes(s)).map((suit) => ({
		suit,
		rank: "B"
	}));
	if (kind === "grand" || kind === "ramsch") return jacks;
	return [...jacks, ...PLAIN_ORDER.map((rank) => ({
		suit: kind,
		rank
	}))];
}
function strength(card, kind) {
	if (kind === "null") return NULL_ORDER.length - NULL_ORDER.indexOf(card.rank);
	if (isJack(card)) return 100 - JACK_ORDER.indexOf(card.suit);
	return PLAIN_ORDER.length - PLAIN_ORDER.indexOf(card.rank);
}
function trickWinnerIndex(cards, kind) {
	let best = 0;
	for (let i = 1; i < cards.length; i++) {
		const c = cards[i];
		const b = cards[best];
		const cs = playSuit(c, kind);
		if (cs === playSuit(b, kind) ? strength(c, kind) > strength(b, kind) : cs === "trumpf") best = i;
	}
	return best;
}
function legalCards(hand, trickSoFar, kind) {
	const lead = trickSoFar[0];
	if (!lead) return hand.slice();
	const suit = playSuit(lead, kind);
	const follow = hand.filter((c) => playSuit(c, kind) === suit);
	return follow.length > 0 ? follow : hand.slice();
}
function matadors(cards, kind, suits = SUITS) {
	const order = trumpOrder(kind, suits);
	const has = (c) => cards.some((x) => sameCard(x, c));
	const withTop = has(order[0]);
	let n = 0;
	while (n < order.length && has(order[n]) === withTop) n++;
	return withTop ? n : -n;
}
// packages/skat-engine/src/game.ts
const playersOf = (s) => formatOf(s).players;
function legalBids(state) {
	const b = state.bidding;
	if (state.phase !== "bidding" || b.awaitingAnswer) return [];
	const values = bidValuesOf(formatOf(state));
	if (b.stage === 3) return values.slice();
	return values.filter((v) => v > b.value);
}
function canSchieben(state, card) {
	return state.config.rules.schiebenBuben || card.rank !== "B";
}
function checkDeclaration(state, seat, d) {
	if (state.phase !== "skat" && state.phase !== "declare") return "Jetzt wird nicht angesagt";
	if (state.turn !== seat) return `Spieler ${seat} ist nicht an der Reihe`;
	if (d.hand !== (state.phase === "skat")) return d.hand ? "Der Skat wurde schon aufgenommen" : "Ohne Skat aufzunehmen ist es ein Handspiel";
	if (d.ruf !== void 0 && !legalCalls(state, seat, d).includes(d.ruf)) return "Dieses Ass kann nicht gerufen werden";
	if (d.kind === "null") {
		if (d.schneider || d.schwarz) return "Beim Null gibt es kein Schneider oder Schwarz";
		if (nullValue(d) < state.bid) return `Überreizt: dieses Nullspiel ist nur ${nullValue(d)} wert`;
		return null;
	}
	if (d.kind !== "grand" && !formatOf(state).suits.includes(d.kind)) return "Unbekannte Spielart";
	if ((d.schneider || d.schwarz || d.ouvert) && !d.hand) return "Schneider, Schwarz und Ouvert nur beim Handspiel";
	if (d.schwarz && !d.schneider) return "Schwarz angesagt schließt Schneider angesagt ein";
	if (d.ouvert && !d.schwarz) return "Ouvert schließt Schwarz angesagt ein";
	return null;
}
const cardsPlayed = (s) => s.tricks.length * playersOf(s) + (s.currentTrick?.plays.length ?? 0);
const hasPlayed = (s, seat) => s.tricks.some((t) => t.plays.some((p) => p.seat === seat)) || (s.currentTrick?.plays.some((p) => p.seat === seat) ?? false);
function checkKontra(state, seat, level) {
	const rules = state.config.rules;
	if (!rules.kontra) return "Kontra ist nicht vereinbart";
	if (state.phase !== "playing" || state.kind === "ramsch") return "Kontra nur während eines Spiels mit Alleinspieler";
	const i = state.kontra.length;
	if (KONTRA_LEVELS[i] !== level) return "Diese Stufe ist jetzt nicht möglich";
	if (i >= (rules.kontraMax === "re" ? 2 : 4)) return "Höher wird nicht gesteigert";
	const defenderTurn = i % 2 === 0;
	if (defenderTurn && seat === partnerOf(state)) return "Nur Gegenspieler steigern hier";
	if (seat !== state.soloist !== defenderTurn) return defenderTurn ? "Nur Gegenspieler steigern hier" : "Nur der Alleinspieler steigert hier";
	const min = bidValuesOf(formatOf(state))[0];
	if (level === "kontra" && rules.kontraWho === "gereizt" && state.bidding.reached[seat] < min) return `Kontra nur, wer mindestens ${min} gereizt hat`;
	if (rules.kontraUntil === "erste-karte" ? cardsPlayed(state) > 0 : hasPlayed(state, seat)) return "Die Frist für Kontra/Re ist abgelaufen";
	return null;
}
function legalKontra(state, seat) {
	return KONTRA_LEVELS.filter((l) => checkKontra(state, seat, l) === null);
}
function legalPlays(state) {
	if (state.phase !== "playing" || state.turn === null || !state.currentTrick || !state.kind) return [];
	return legalCards(state.hands[state.turn], state.currentTrick.plays.map((p) => p.card), state.kind);
}
const kindsOf = (f) => [
	...f.suits,
	"grand",
	"null"
];
function legalDeclarations(state) {
	if (state.turn === null) return [];
	const hand = state.phase === "skat";
	const out = [];
	for (const kind of kindsOf(formatOf(state))) for (const [schneider, schwarz, ouvert] of [
		[
			false,
			false,
			false
		],
		[
			true,
			false,
			false
		],
		[
			true,
			true,
			false
		],
		[
			true,
			true,
			true
		],
		[
			false,
			false,
			true
		]
	]) {
		const d = {
			kind,
			hand,
			schneider,
			schwarz,
			ouvert
		};
		if (checkDeclaration(state, state.turn, d) !== null) continue;
		out.push(d);
		for (const ruf of legalCalls(state, state.turn, d)) out.push({
			...d,
			ruf
		});
	}
	return out;
}
// \0nicht-gebraucht
const no = () => {
	throw new Error("nicht eingefroren");
};
// packages/skat-engine/src/skat-bot.ts
const SAMPLES = {
	random: 0,
	leicht: 0,
	geuebt: 1,
	mittel: 16,
	schwer: 48,
	profi: 48,
	gott: 48
};
const TUNING = {
	lossPenalty: 40,
	planSamples: 40,
	simPlan: true
};
const EXACT_SAMPLES = 32;
const EXACT_BUDGET = 5e5;
const EXACT_FROM = 7;
const NULL_POS = {
	"7": 0,
	"8": 1,
	"9": 2,
	"10": 3,
	B: 4,
	D: 5,
	K: 6,
	A: 7
};
function nullRisks(hand, f = NORMAL_FORMAT) {
	const risky = [];
	for (const suit of f.suits) hand.filter((c) => c.suit === suit).sort((a, b) => NULL_POS[a.rank] - NULL_POS[b.rank]).forEach((c, i) => {
		if (NULL_POS[c.rank] > 2 * i) risky.push(c);
	});
	return risky;
}
function gameStrength(hand, kind, f = NORMAL_FORMAT) {
	let score = hand.filter(isJack).reduce((n, j) => n + [
		1.7,
		1.6,
		1.4,
		1.2,
		1,
		.9
	][SUITS6.indexOf(j.suit)], 0);
	if (kind !== "grand") {
		const trumps = hand.filter((c) => !isJack(c) && c.suit === kind);
		score += trumps.length * .75 + (trumps.some((c) => c.rank === "A") ? .6 : 0) + (trumps.some((c) => c.rank === "10") ? .4 : 0);
	}
	for (const suit of f.suits) {
		if (suit === kind) continue;
		const side = hand.filter((c) => !isJack(c) && c.suit === suit);
		const ace = side.some((c) => c.rank === "A");
		const ten = side.some((c) => c.rank === "10");
		if (ace) score += kind === "grand" ? 1.1 : 1;
		if (ace && ten) score += kind === "grand" ? .9 : .7;
		if (kind === "grand" && side.length >= 4 && ace) score += .6;
		if (kind !== "grand" && side.length === 0) score += .5;
	}
	return score;
}
const PLAYABLE = {
	suit: 6.2,
	grand: 5.6
};
const PLAYABLE_FIVE = {
	"fuenf-geber-setzt-aus": {
		suit: 6.8,
		grand: 6.2
	},
	"fuenf-alle-spielen": {
		suit: 6.5,
		grand: 7
	}
};
const PLAYABLE_PARTNER = {
	suit: 6,
	grand: 7
};
const playableOf = (f, partner = false) => partner ? PLAYABLE_PARTNER : f.variant === "normal" ? PLAYABLE : PLAYABLE_FIVE[f.variant];
function playableGames(hand, hand10, f = NORMAL_FORMAT, partner = false) {
	const out = [];
	const handBonus = hand10 ? 1 : 0;
	const p = playableOf(f, partner && !hand10);
	for (const kind of [...f.suits, "grand"]) {
		const strength = gameStrength(hand, kind, f);
		if (strength < (kind === "grand" ? p.grand : p.suit) + (hand10 ? .6 : 0)) continue;
		const m = matadors(hand, kind, f.suits);
		const spitzen = m > 0 ? m : Math.min(-m, 2);
		out.push({
			declaration: {
				kind,
				hand: hand10,
				schneider: false,
				schwarz: false,
				ouvert: false
			},
			value: BASE_VALUE[kind] * (spitzen + 1 + handBonus),
			strength
		});
	}
	const risks = nullRisks(hand, f).length;
	if (risks === 0 || !hand10 && hand.length === f.handSize && risks === 1) {
		const d = {
			kind: "null",
			hand: hand10,
			schneider: false,
			schwarz: false,
			ouvert: false
		};
		out.push({
			declaration: d,
			value: nullValue(d),
			strength: 10 - risks
		});
	}
	return out.sort((a, b) => b.value - a.value);
}
function maxBid(hand, f = NORMAL_FORMAT, partner = false) {
	return [...playableGames(hand, false, f, partner), ...playableGames(hand, true, f)].reduce((m, g) => Math.max(m, g.value), 0);
}
function chooseDiscard(hand, kind, f = NORMAL_FORMAT) {
	return discardOrder(hand, kind, f).slice(0, f.skatSize);
}
function discardOrder(hand, kind, f = NORMAL_FORMAT) {
	if (kind === "null") {
		const risks = nullRisks(hand, f).sort((a, b) => NULL_POS[b.rank] - NULL_POS[a.rank]);
		const rest = hand.filter((c) => !risks.some((r) => sameCard(r, c))).sort((a, b) => NULL_POS[b.rank] - NULL_POS[a.rank]);
		return [...risks, ...rest];
	}
	const side = hand.filter((c) => !isTrump(c, kind));
	const bySuit = (s) => side.filter((c) => c.suit === s);
	const cost = (c) => {
		const suitCards = bySuit(c.suit);
		const hasAce = suitCards.some((x) => x.rank === "A");
		if (c.rank === "A") return 100;
		if (c.rank === "10" && !hasAce) return suitCards.length <= 2 ? 0 : 5;
		if (c.rank === "10") return 60;
		return 10 + suitCards.length * 3 + (hasAce ? 20 : 0) - eyes(c) * .5;
	};
	return (side.length >= f.skatSize ? side : hand.slice()).slice().sort((a, b) => cost(a) - cost(b));
}
function chooseDeclaration(state, hand12, discard) {
	const kept = hand12.filter((c) => !discard.some((d) => sameCard(c, d)));
	const f = formatOf(state);
	const p = playableOf(f, partnerRule(state.config) && state.pickedUp);
	const scored = legalDeclarations(state).filter((d) => !d.schneider && !d.ouvert && !d.ruf).map((d) => {
		if (d.kind === "null") return {
			d,
			value: nullValue(d),
			ok: nullRisks(kept, f).length === 0
		};
		const m = matadors(hand12, d.kind, f.suits);
		return {
			d,
			value: BASE_VALUE[d.kind] * (Math.abs(m) + 1 + Number(d.hand)),
			ok: gameStrength(kept, d.kind, f) >= (d.kind === "grand" ? p.grand : p.suit) - .8
		};
	});
	const reach = scored.filter((x) => x.value >= state.bid);
	const pool = reach.filter((x) => x.ok).length ? reach.filter((x) => x.ok) : reach.length ? reach : scored;
	pool.sort((a, b) => Number(b.ok) - Number(a.ok) || strengthOf(kept, b.d, f) - strengthOf(kept, a.d, f) || b.value - a.value);
	const d = pool[0].d;
	const ruf = chooseCall(state, kept, d);
	return ruf ? {
		...d,
		ruf
	} : d;
}
function chooseCall(state, kept, d) {
	const score = (suit) => {
		const side = kept.filter((c) => c.suit === suit && !isJack(c));
		return side.length + (side.some((c) => c.rank === "10") ? 3 : 0);
	};
	const suits = legalCalls(state, state.turn, d);
	return suits.length ? suits.reduce((a, b) => score(b) > score(a) ? b : a) : null;
}
const strengthOf = (hand, d, f) => d.kind === "null" ? 8 - nullRisks(hand, f).length : gameStrength(hand, d.kind, f);
function planAfterPickup(state, seat) {
	const hand = state.hands[seat];
	const f = formatOf(state);
	let best = null;
	for (const kind of [
		...f.suits,
		"grand",
		"null"
	]) {
		const discard = chooseDiscard(hand, kind, f);
		const kept = hand.filter((c) => !discard.some((d) => sameCard(c, d)));
		if ((kind === "null" ? 23 : BASE_VALUE[kind] * (Math.abs(matadors(hand, kind, f.suits)) + 1)) < state.bid) continue;
		const s = kind === "null" ? nullRisks(kept, f).length === 0 ? 7 : 0 : gameStrength(kept, kind, f) + discard.reduce((n, c) => n + eyes(c) / 20, 0);
		if (!best || s > best.score) best = {
			discard,
			declaration: {
				kind,
				hand: false,
				schneider: false,
				schwarz: false,
				ouvert: false
			},
			score: s
		};
	}
	if (!best) return {
		discard: chooseDiscard(hand, "grand", f),
		declaration: {
			kind: "grand",
			hand: false,
			schneider: false,
			schwarz: false,
			ouvert: false
		}
	};
	return best;
}
const soloSide = (w, s) => s === w.soloist || w.partner != null && s === w.partner;
const sameSide = (w, a, b) => a === b || w.kind !== "ramsch" && w.soloist !== null && soloSide(w, a) === soloSide(w, b);
const soloSideEyes = (w) => w.eyes[w.soloist] + (w.partner != null ? w.eyes[w.partner] : 0);
function heuristicCard(w, seat, legal) {
	const kind = w.kind;
	const plays = w.trick;
	const lowest = (cs) => cs.slice().sort((a, b) => power(a, kind) - power(b, kind))[0];
	const highest = (cs) => cs.slice().sort((a, b) => power(b, kind) - power(a, kind))[0];
	const cheap = (cs) => cs.slice().sort((a, b) => eyes(a) - eyes(b) || power(a, kind) - power(b, kind))[0];
	const rich = (cs) => cs.slice().sort((a, b) => eyes(b) - eyes(a) || power(a, kind) - power(b, kind))[0];
	if (kind === "ramsch" || kind === "null" && seat === w.soloist) {
		if (plays.length === 0) return lowest(legal);
		const losing = legal.filter((c) => trickWinnerIndex([...plays.map((p) => p.card), c], kind) !== plays.length);
		if (losing.length) return kind === "ramsch" ? rich(losing) : highest(losing);
		return lowest(legal);
	}
	if (kind === "null") return plays.length === 0 ? lowest(legal) : highest(legal);
	if (plays.length === 0) {
		const trumps = legal.filter((c) => isTrump(c, kind));
		if (seat === w.soloist && trumps.length > 0) {
			if (w.oppTrumps ?? w.hands.some((h, s) => !sameSide(w, seat, s) && h.some((c) => isTrump(c, kind)))) return highest(trumps);
		}
		const aces = legal.filter((c) => !isTrump(c, kind) && c.rank === "A");
		if (aces.length) return aces[0];
		const side = legal.filter((c) => !isTrump(c, kind));
		return cheap(side.length ? side : legal);
	}
	const cards = plays.map((p) => p.card);
	const winSeat = plays[trickWinnerIndex(cards, kind)].seat;
	const partnerWins = sameSide(w, seat, winSeat);
	const last = plays.length === w.n - 1;
	if (partnerWins && (last || seat !== w.soloist)) return rich(legal);
	const winners = legal.filter((c) => trickWinnerIndex([...cards, c], kind) === cards.length);
	if (winners.length && (last || eyes(cards[0]) + eyes(cards[1] ?? cards[0]) >= 10 || isTrump(cards[0], kind))) return lowest(winners);
	return cheap(legal);
}
function power(c, kind) {
	if (kind === "null") return NULL_POS[c.rank];
	if (isJack(c)) return 100 - SUITS6.indexOf(c.suit);
	const plain = [
		"7",
		"8",
		"9",
		"D",
		"K",
		"10",
		"A"
	].indexOf(c.rank);
	return isTrump(c, kind) ? 50 + plain : plain;
}
function playCard(w, seat, card) {
	const hand = w.hands[seat];
	hand.splice(hand.findIndex((c) => sameCard(c, card)), 1);
	w.trick.push({
		seat,
		card
	});
	if (w.trick.length < w.n) return (seat + 1) % w.n;
	const winner = w.trick[trickWinnerIndex(w.trick.map((p) => p.card), w.kind)].seat;
	w.eyes[winner] += w.trick.reduce((n, p) => n + eyes(p.card), 0);
	w.tricks[winner]++;
	w.trick = [];
	w.leader = winner;
	w.tricksLeft--;
	return winner;
}
function rollout(w, turn, stray, rng) {
	let t = turn;
	while (w.tricksLeft > 0) {
		if (w.kind === "null" && w.soloist !== null && w.tricks[w.soloist] > 0) return;
		const legal = legalCards(w.hands[t], w.trick.map((p) => p.card), w.kind);
		t = playCard(w, t, stray?.() ? pick(legal, rng) : heuristicCard(w, t, legal));
	}
}
function evaluate(w, seat, skatEyes) {
	if (w.kind === "ramsch") return -w.eyes[seat] - (w.tricks[seat] === 0 ? -15 : 0);
	const solo = w.soloist;
	const mine = soloSide(w, seat);
	if (w.kind === "null") return w.tricks[solo] === 0 === mine ? 100 : 0;
	const soloEyes = soloSideEyes(w) + skatEyes;
	const f = w.f;
	const won = soloEyes >= w.winAt;
	return (mine ? soloEyes : f.totalEyes - soloEyes) + ((mine ? won : !won) ? 60 : 0) + (mine ? soloEyes >= f.totalEyes - f.schneiderAt ? 15 : 0 : soloEyes <= f.schneiderAt ? 15 : 0);
}
function voids(state) {
	const out = new Map(seatsOf(formatOf(state).players).map((s) => [s, new Set()]));
	const kind = state.kind;
	for (const plays of allTricks(state)) {
		const lead = plays[0];
		if (!lead) continue;
		const suit = playSuit(lead.card, kind);
		for (const p of plays.slice(1)) if (playSuit(p.card, kind) !== suit) out.get(p.seat).add(suit);
	}
	return out;
}
function sampleWorld(state, seat, rng) {
	const kind = state.kind;
	const played = allPlays(state).map((p) => p.card);
	const known = [...state.hands[seat], ...played];
	const soloKnowsSkat = seat === state.soloist && state.pickedUp;
	if (soloKnowsSkat) known.push(...state.discarded);
	const ouvert = state.declaration?.ouvert && state.soloist !== null && state.soloist !== seat;
	if (ouvert) known.push(...state.hands[state.soloist]);
	const f = formatOf(state);
	const seats = seatsOf(f.players);
	const unknown = createDeck(f.suits).filter((c) => !known.some((k) => sameCard(k, c)));
	const need = seats.map((s) => s === seat || ouvert && s === state.soloist ? 0 : state.hands[s].length);
	const v = voids(state);
	const called = calledAce(state);
	const ace = called && unknown.some((c) => sameCard(c, called)) ? called : null;
	for (let attempt = 0; attempt < 20; attempt++) {
		const pool = unknown.slice();
		for (let i = pool.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			[pool[i], pool[j]] = [pool[j], pool[i]];
		}
		const hands = seats.map((s) => s === seat ? state.hands[s].slice() : ouvert && s === state.soloist ? state.hands[s].slice() : []);
		if (ace) {
			const holders = seats.filter((s) => s !== state.soloist && need[s] > 0 && !v.get(s).has(playSuit(ace, kind)));
			if (!holders.length) return null;
			hands[holders[Math.floor(rng() * holders.length)]].push(pool.splice(pool.findIndex((c) => sameCard(c, ace)), 1)[0]);
		}
		const order = seats.filter((s) => need[s] > 0).sort((a, b) => v.get(b).size - v.get(a).size);
		let ok = true;
		for (const s of order) {
			const fits = (c) => !v.get(s).has(playSuit(c, kind));
			while (hands[s].length < need[s]) {
				const i = pool.findIndex(fits);
				if (i < 0) {
					ok = false;
					break;
				}
				hands[s].push(pool.splice(i, 1)[0]);
			}
			if (!ok) break;
		}
		if (!ok) continue;
		const skatEyes = soloKnowsSkat ? state.discarded.reduce((n, c) => n + eyes(c), 0) : pool.reduce((n, c) => n + eyes(c), 0);
		return {
			hands,
			skatEyes: kind === "ramsch" ? 0 : skatEyes
		};
	}
	return null;
}
function worldFrom(state, hands, partner) {
	const f = formatOf(state);
	const eyesBy = hands.map(() => 0);
	const tricksBy = hands.map(() => 0);
	for (const t of state.tricks) {
		eyesBy[t.winner] += t.eyes;
		tricksBy[t.winner]++;
	}
	return {
		n: f.players,
		f,
		winAt: winAtOf(state),
		kind: state.kind,
		soloist: state.soloist,
		partner,
		hands: hands.map((h) => h.slice()),
		trick: state.currentTrick.plays.map((p) => ({
			seat: p.seat,
			card: p.card
		})),
		leader: state.currentTrick.leader,
		eyes: eyesBy,
		tricks: tricksBy,
		tricksLeft: f.handSize - state.tricks.length
	};
}
function winTarget(state) {
	const d = state.declaration;
	const f = formatOf(state);
	return d?.schwarz ? f.totalEyes : d?.schneider ? f.totalEyes - f.schneiderAt : winAtOf(state);
}
const OPEN_ROLLS = 60;
const OPEN_NOISE = .15;
function openScores(state, seat, rng) {
	const partner = partnerOf(state);
	const skatEyes = state.kind === "ramsch" ? 0 : state.discarded.reduce((n, c) => n + eyes(c), 0);
	return legalPlays(state).map((card) => {
		let sum = 0;
		for (let i = 0; i < OPEN_ROLLS; i++) {
			const w = worldFrom(state, state.hands, partner);
			rollout(w, playCard(w, seat, card), () => rng() < OPEN_NOISE, rng);
			sum += evaluate(w, seat, skatEyes);
		}
		return {
			card,
			score: sum / OPEN_ROLLS
		};
	});
}
function skatPimcScores(state, seat, samples, rng, exact = false) {
	const legal = legalPlays(state);
	const totals = legal.map(() => 0);
	const kind = state.kind;
	const solve = exact && kind !== "null" && kind !== "ramsch" && state.soloist !== null && formatOf(state).variant === "normal";
	const target = winTarget(state);
	const budget = { nodes: EXACT_BUDGET };
	let used = 0;
	for (let i = 0; i < samples * 2 && used < samples; i++) {
		if (solve && budget.nodes <= 0 && used >= 8) break;
		const deal = sampleWorld(state, seat, rng);
		if (!deal) continue;
		const values = [];
		const called = calledAce(state);
		const holder = called ? deal.hands.findIndex((h) => h.some((c) => sameCard(c, called))) : -1;
		const partner = holder >= 0 ? holder : knownPartner(state, seat);
		for (const card of legal) {
			const w = worldFrom(state, deal.hands, partner);
			const next = playCard(w, seat, card);
			let win = null;
			const solo = state.soloist;
			if (solve && budget.nodes > 0) {
				const have = w.eyes[solo] + deal.skatEyes;
				win = no({
					kind,
					soloist: solo,
					hands: w.hands,
					trick: w.trick,
					turn: next
				}, target - have, budget);
			}
			rollout(w, next);
			if (solve && win === null) win = w.eyes[solo] + deal.skatEyes >= target;
			values.push(evaluate(w, seat, deal.skatEyes) + (solve && win === (seat === solo) ? 200 : 0));
		}
		if (values.length < legal.length) continue;
		used++;
		values.forEach((v, ci) => totals[ci] += v);
	}
	return legal.map((card, i) => ({
		card,
		score: used ? totals[i] / used : 0
	}));
}
const OPEN_SAFE = .75;
function openPlan(state, seat, bid, rng, done = false) {
	const f = formatOf(state);
	const hand = done || state.pickedUp ? state.hands[seat] : [...state.hands[seat], ...state.skat];
	const all = done ? [...hand, ...state.discarded] : hand;
	let best = null;
	for (const kind of [
		...f.suits,
		"grand",
		"null"
	]) {
		const value = kind === "null" ? 23 : BASE_VALUE[kind] * (Math.abs(matadors(all, kind, f.suits)) + 1);
		if (value < bid) continue;
		const discard = done ? state.discarded : chooseDiscard(hand, kind, f);
		const kept = done ? hand : hand.filter((c) => !discard.some((d) => sameCard(c, d)));
		const plain = {
			kind,
			hand: false,
			schneider: false,
			schwarz: false,
			ouvert: false
		};
		const calls = partnerRule(state.config) ? callableSuits(all, plain, f.suits) : [];
		for (const declaration of [plain, ...calls.map((ruf) => ({
			...plain,
			ruf
		}))]) {
			const hands = state.hands.map((h, s) => s === seat ? kept : h);
			const leader = (state.config.dealer + 1) % f.players;
			const played = {
				...state,
				declaration,
				kind,
				soloist: seat,
				tricks: [],
				currentTrick: {
					leader,
					plays: []
				}
			};
			const ace = calledAce(played);
			const holder = ace ? hands.findIndex((h) => h.some((c) => sameCard(c, ace))) : -1;
			let won = 0;
			for (let i = 0; i < OPEN_ROLLS; i++) {
				const w = worldFrom(played, hands, holder >= 0 ? holder : null);
				rollout(w, leader, () => rng() < OPEN_NOISE, rng);
				if (kind === "null" ? w.tricks[seat] === 0 : soloSideEyes(w) + discard.reduce((n, c) => n + eyes(c), 0) >= w.winAt) won++;
			}
			const win = won / OPEN_ROLLS;
			const ev = win * (value + 50) - (1 - win) * (2 * value + 90);
			if (!best || ev > best.ev) best = {
				discard,
				declaration,
				win,
				ev
			};
		}
	}
	return best;
}
function openSetup(state, seat, rng) {
	switch (state.phase) {
		case "bidding": {
			const b = state.bidding;
			const value = b.awaitingAnswer ? b.value : b.stage === 3 ? minBidOf(formatOf(state)) : legalBids(state)[0];
			if (value === void 0 || (openPlan(state, seat, value, rng)?.win ?? 0) < OPEN_SAFE) return {
				type: "pass",
				seat
			};
			return b.awaitingAnswer ? {
				type: "hold",
				seat
			} : {
				type: "bid",
				seat,
				value
			};
		}
		case "skat": return {
			type: "pickup",
			seat
		};
		case "discard": {
			const plan = state.kind === "ramsch" ? null : openPlan(state, seat, state.bid, rng);
			return plan && {
				type: "discard",
				seat,
				cards: plan.discard.map(cardId)
			};
		}
		case "declare": {
			const plan = openPlan(state, seat, state.bid, rng, true);
			return plan && {
				type: "declare",
				seat,
				declaration: plan.declaration
			};
		}
		default: return null;
	}
}
function listScore(won, value, ctx) {
	if (ctx.scoring === "einfach") return won ? value : -2 * value;
	return won ? value + 50 : -2 * value - 50 - TUNING.lossPenalty;
}
function simulate(kind, kept, discard, opp, cards12, ctx) {
	const hands = [
		[],
		[],
		[]
	];
	hands[ctx.soloist] = kept.slice();
	const others = [
		0,
		1,
		2
	].filter((x) => x !== ctx.soloist);
	hands[others[0]] = opp[0].slice();
	hands[others[1]] = opp[1].slice();
	const w = {
		n: 3,
		f: NORMAL_FORMAT,
		winAt: NORMAL_FORMAT.winAt,
		kind,
		soloist: ctx.soloist,
		hands,
		trick: [],
		leader: ctx.vorhand,
		eyes: [
			0,
			0,
			0
		],
		tricks: [
			0,
			0,
			0
		],
		tricksLeft: 10
	};
	rollout(w, ctx.vorhand);
	if (kind === "null") return listScore(w.tricks[ctx.soloist] === 0, 23, ctx);
	if (kind === "ramsch") return 0;
	const soloEyes = w.eyes[ctx.soloist] + eyes(discard[0]) + eyes(discard[1]);
	const schneider = soloEyes >= 90 || soloEyes <= 30;
	const schwarz = w.tricks[ctx.soloist] === 10 || w.tricks[ctx.soloist] === 0;
	let value = BASE_VALUE[kind] * (Math.abs(matadors(cards12, kind)) + 1 + Number(schneider) + Number(schwarz));
	let won = soloEyes >= 61;
	if (value < ctx.bid) {
		won = false;
		value = Math.ceil(ctx.bid / BASE_VALUE[kind]) * BASE_VALUE[kind];
	}
	return listScore(won, value, ctx);
}
function splitOpponents(unknown, rng) {
	const pool = shuffle(unknown, rng);
	return [pool.slice(0, 10), pool.slice(10, 20)];
}
function candidates(hand12, kinds) {
	const out = [];
	for (const kind of kinds) {
		const order = discardOrder(hand12, kind).slice(0, 5);
		for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) out.push({
			kind,
			discard: [order[i], order[j]]
		});
	}
	return out;
}
function bestPlan(hand12, ctx, kinds, samples, rng) {
	const unknown = createDeck().filter((c) => !hand12.some((h) => sameCard(h, c)));
	const deals = Array.from({ length: samples }, () => splitOpponents(unknown, rng));
	let best = null;
	for (const cand of candidates(hand12, kinds)) {
		if (cand.kind === "null" ? 23 < ctx.bid : BASE_VALUE[cand.kind] * (Math.abs(matadors(hand12, cand.kind)) + 3) < ctx.bid) continue;
		const kept = hand12.filter((c) => !cand.discard.some((d) => sameCard(c, d)));
		let sum = 0;
		for (const opp of deals) sum += simulate(cand.kind, kept, cand.discard, opp, hand12, ctx);
		const ev = sum / samples;
		if (!best || ev > best.ev) best = {
			plan: cand,
			ev
		};
	}
	return best ?? {
		plan: {
			kind: "grand",
			discard: chooseDiscard(hand12, "grand")
		},
		ev: -999
	};
}
const ALL_KINDS = [
	...SUITS,
	"grand",
	"null"
];
const planContext = (state, seat) => ({
	soloist: seat,
	vorhand: (state.config.dealer + 1) % 3,
	bid: state.bid,
	scoring: state.config.rules.scoring
});
function simulatedDeclaration(state, seat, rng) {
	const kept = state.hands[seat];
	const discard = state.discarded;
	const hand12 = [...kept, ...discard];
	const ctx = planContext(state, seat);
	const legal = legalDeclarations(state).filter((d) => !d.schneider && !d.schwarz && !d.ouvert);
	if (!legal.length) return null;
	const unknown = createDeck().filter((c) => !hand12.some((h) => sameCard(h, c)));
	const deals = Array.from({ length: TUNING.planSamples }, () => splitOpponents(unknown, rng));
	let best = null;
	for (const d of legal) {
		let sum = 0;
		for (const opp of deals) sum += simulate(d.kind, kept, discard, opp, hand12, ctx);
		const ev = sum / deals.length;
		if (!best || ev > best.ev) best = {
			d,
			ev
		};
	}
	return best.d;
}
function wantsKontra(state, seat, level) {
	if (level === "random" || level === "leicht") return false;
	const kind = state.kind;
	if (kind === "null" || kind === "ramsch") return false;
	const hand = state.hands[seat];
	const trumps = hand.filter((c) => isTrump(c, kind)).length;
	const aces = hand.filter((c) => c.rank === "A" && !isTrump(c, kind)).length;
	if (seat === state.soloist) return trumps >= 7;
	return trumps >= 4 && aces >= 2;
}
function skatBotAction(state, seat, level, rng) {
	if (level === "profi") return (formatOf(state).variant === "normal" ? no(state, seat, rng) : null) ?? skatBotAction(state, seat, "schwer", rng);
	if (level === "gott") {
		const a = formatOf(state).variant === "normal" ? no(state, seat, rng) : state.turn === seat ? openSetup(state, seat, rng) : null;
		if (a) return a;
		const legal = state.phase === "playing" && state.turn === seat ? legalPlays(state) : [];
		const b = skatBotAction(state, seat, "schwer", rng);
		if (legal.length < 2 || b?.type === "kontra") return b;
		const best = openScores(state, seat, rng).reduce((x, y) => y.score > x.score ? y : x);
		return {
			type: "play",
			seat,
			card: cardId(best.card)
		};
	}
	if (state.phase === "playing") {
		const k = legalKontra(state, seat);
		if (k.length > 0 && wantsKontra(state, seat, level)) return {
			type: "kontra",
			seat,
			level: k[0]
		};
	}
	if (state.turn !== seat) return null;
	if (level === "random") return randomish(state, seat, rng);
	const hand = state.hands[seat];
	switch (state.phase) {
		case "bidding": {
			if (level === "schwer" && formatOf(state).variant === "normal") return no(state, seat, rng);
			const b = state.bidding;
			const f = formatOf(state);
			const limit = maxBid(hand, f, partnerRule(state.config));
			if (b.awaitingAnswer) return b.value <= limit ? {
				type: "hold",
				seat
			} : {
				type: "pass",
				seat
			};
			const min = minBidOf(f);
			if (b.stage === 3) return limit >= min ? {
				type: "bid",
				seat,
				value: min
			} : {
				type: "pass",
				seat
			};
			const next = legalBids(state)[0];
			return next !== void 0 && next <= limit ? {
				type: "bid",
				seat,
				value: next
			} : {
				type: "pass",
				seat
			};
		}
		case "skat": {
			const f = formatOf(state);
			const withSkat = playableGames(hand, false, f, partnerRule(state.config)).filter((g) => g.value >= state.bid && g.declaration.kind !== "null");
			const handGames = playableGames(hand, true, f).filter((g) => g.value >= state.bid);
			const sureNull = handGames.find((g) => g.declaration.kind === "null");
			if (sureNull && nullRisks(hand, f).length === 0 && !withSkat.length) return {
				type: "declare",
				seat,
				declaration: sureNull.declaration
			};
			if (!withSkat.length && handGames.length && handGames[0].strength >= 8) return {
				type: "declare",
				seat,
				declaration: handGames[0].declaration
			};
			return {
				type: "pickup",
				seat
			};
		}
		case "discard":
			if (state.kind === "ramsch") return {
				type: "discard",
				seat,
				cards: hand.filter((c) => canSchieben(state, c)).sort((a, b) => eyes(b) - eyes(a)).slice(0, formatOf(state).skatSize).map(cardId)
			};
			return {
				type: "discard",
				seat,
				cards: (level === "schwer" && TUNING.simPlan && formatOf(state).variant === "normal" ? bestPlan(hand, planContext(state, seat), ALL_KINDS, TUNING.planSamples, rng).plan : planAfterPickup(state, seat)).discard.map(cardId)
			};
		case "declare":
			if (level === "schwer" && TUNING.simPlan && state.pickedUp && formatOf(state).variant === "normal") {
				const d = simulatedDeclaration(state, seat, rng);
				if (d) return {
					type: "declare",
					seat,
					declaration: d
				};
			}
			return {
				type: "declare",
				seat,
				declaration: chooseDeclaration(state, [...hand, ...state.discarded], state.discarded)
			};
		case "schieben": return hand.filter((c) => eyes(c) >= 10 && c.rank !== "B").length >= 3 ? {
			type: "pickup",
			seat
		} : {
			type: "schieben",
			seat
		};
		case "playing": {
			const legal = legalPlays(state);
			if (legal.length === 1) return {
				type: "play",
				seat,
				card: cardId(legal[0])
			};
			const samples = SAMPLES[level];
			if (samples > 0) {
				const best = (level === "schwer" && state.kind !== "null" && state.kind !== "ramsch" && 10 - state.tricks.length <= EXACT_FROM ? skatPimcScores(state, seat, EXACT_SAMPLES, rng, true) : skatPimcScores(state, seat, samples, rng)).reduce((a, b) => b.score > a.score + 1e-6 || Math.abs(b.score - a.score) <= 1e-6 && eyes(b.card) < eyes(a.card) ? b : a);
				return {
					type: "play",
					seat,
					card: cardId(best.card)
				};
			}
			const w = worldFrom(state, state.hands.map((h, s) => s === seat ? h : []), knownPartner(state, seat));
			const kind = state.kind;
			const playedTrumps = allPlays(state).filter((p) => isTrump(p.card, kind)).length;
			w.oppTrumps = createDeck(formatOf(state).suits).filter((c) => isTrump(c, kind)).length - playedTrumps - hand.filter((c) => isTrump(c, kind)).length - (state.pickedUp && seat === state.soloist ? state.discarded.filter((c) => isTrump(c, kind)).length : 0) > 0;
			return {
				type: "play",
				seat,
				card: cardId(heuristicCard(w, seat, legal))
			};
		}
		default: return null;
	}
}
function randomish(state, seat, rng) {
	switch (state.phase) {
		case "bidding": {
			const b = state.bidding;
			if (b.awaitingAnswer) return rng() < .5 ? {
				type: "hold",
				seat
			} : {
				type: "pass",
				seat
			};
			if (b.stage === 3) return rng() < .5 ? {
				type: "bid",
				seat,
				value: minBidOf(formatOf(state))
			} : {
				type: "pass",
				seat
			};
			const next = legalBids(state)[0];
			return next !== void 0 && rng() < .5 ? {
				type: "bid",
				seat,
				value: next
			} : {
				type: "pass",
				seat
			};
		}
		case "skat": return {
			type: "pickup",
			seat
		};
		case "schieben": return {
			type: "schieben",
			seat
		};
		case "discard": {
			const allowed = state.hands[seat].filter((c) => state.kind !== "ramsch" || canSchieben(state, c));
			const chosen = [];
			while (chosen.length < formatOf(state).skatSize) chosen.push(pick(allowed.filter((c) => !chosen.some((x) => sameCard(x, c))), rng));
			return {
				type: "discard",
				seat,
				cards: chosen.map(cardId)
			};
		}
		case "declare": return {
			type: "declare",
			seat,
			declaration: pick(legalDeclarations(state), rng)
		};
		case "playing": return {
			type: "play",
			seat,
			card: cardId(pick(legalPlays(state), rng))
		};
		default: return null;
	}
}
// \0tagescomputer
const frozenSkatAction = (state, seat, seed) => skatBotAction(state, seat, "mittel", createRng(seed));
export { frozenSkatAction };
