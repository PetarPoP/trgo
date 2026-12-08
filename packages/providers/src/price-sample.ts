import { type FilterOptions, normalizeTitle, rejectTitle } from "./price-filter";
import { PROVIDERS, type ProviderInfo } from "./registry";
import type { Listing, Provider, ProviderId, SearchQuery, SearchResult } from "./types";

// The largest page that each API accepts.
const PAGE_SIZE: Record<ProviderId, number> = { olx: 200, svex: 100, kp: 30, njuskalo: 25, bolha: 25, olxbg: 50, willhaben: 30, vintedhr: 96, vintedsi: 96, vintedat: 96, ilmotorsport: 24 };
const DAY_MS = 86_400_000;
export const WINDOWS = [90, 180, 365] as const;
const MIN_LISTINGS = 15;
const MIN_FOR_OUTLIERS = 8;
const MIN_PRICE = 5;

export type FetchOptions = {
	perProvider?: number;
	minPrice?: number;
	maxPrice?: number;
	concurrency?: number;
	now?: number;
	onProgress?: (fetched: number) => void;
	signal?: AbortSignal;
	// Changes the query for one provider, for example to convert a price to its currency.
	adapt?: (id: ProviderId, query: SearchQuery) => SearchQuery;
};

const ageDays = (l: Listing, now: number) => (l.postedAt ? (now - Date.parse(l.postedAt)) / DAY_MS : Number.POSITIVE_INFINITY);

// The server paging data wins. A short page is the fallback.
const isLastPage = (r: SearchResult, limit: number) => (r.hasMore === undefined ? r.listings.length < limit : !r.hasMore);

// Pages of one provider, newest first. A batch of pages runs in parallel.
async function fetchProvider(provider: Provider, q: string, options: FetchOptions, onBatch: (n: number) => void) {
	const { perProvider = 600, concurrency = 2, now = Date.now(), adapt = (_: ProviderId, query: SearchQuery) => query } = options;
	const limit = PAGE_SIZE[provider.id];
	const max = (PROVIDERS[provider.id] as ProviderInfo).priceSampleMax ?? Number.POSITIVE_INFINITY;
	const pages = Math.ceil(Math.min(perProvider, max) / limit);
	const out: Listing[] = [];
	for (let first = 1; first <= pages; first += concurrency) {
		const numbers = Array.from({ length: Math.min(concurrency, pages - first + 1) }, (_, i) => first + i);
		const settled = await Promise.allSettled(numbers.map((page) => provider.search(adapt(provider.id, { q, sort: "newest", limit, page, minPrice: options.minPrice, maxPrice: options.maxPrice, signal: options.signal }))));
		const results = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
		const batch = results.flatMap((r) => r.listings);
		out.push(...batch);
		onBatch(batch.length);
		// Keep the pages that worked, and stop at the first failure.
		const failed = settled.find((s) => s.status === "rejected");
		if (failed) {
			if (!out.length) throw failed.reason;
			return { listings: out, partial: true };
		}
		// Stop at the end of the results, or when a whole batch is older than the widest window.
		if (results.some((r) => isLastPage(r, limit)) || batch.every((l) => ageDays(l, now) > WINDOWS.at(-1)!)) break;
	}
	return { listings: out, partial: false };
}

export async function fetchRecent(providers: Provider[], q: string, options: FetchOptions = {}) {
	let fetched = 0;
	const settled = await Promise.allSettled(
		providers.map((p) =>
			fetchProvider(p, q, options, (n) => {
				fetched += n;
				options.onProgress?.(fetched);
			}),
		),
	);
	const listings = settled.flatMap((r) => (r.status === "fulfilled" ? r.value.listings : []));
	// `errors` lists providers with no result. `partial` lists providers that lost some pages.
	const errors = settled.flatMap((r, i) => (r.status === "rejected" ? [providers[i]!.id] : []));
	const partial = settled.flatMap((r, i) => (r.status === "fulfilled" && r.value.partial ? [providers[i]!.id] : []));
	return { listings, errors, partial };
}

// Linear interpolation between the closest ranks. The input is sorted.
export function quantile(sorted: number[], q: number) {
	const pos = (sorted.length - 1) * q;
	const lo = Math.floor(pos);
	const hi = Math.ceil(pos);
	return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

// Drops prices outside 1.5 IQR of the quartiles of log(price).
export function trimOutliers(listings: Listing[]): Listing[] {
	if (listings.length < MIN_FOR_OUTLIERS) return listings;
	const logs = listings.map((l) => Math.log(l.price!)).sort((a, b) => a - b);
	const q1 = quantile(logs, 0.25);
	const q3 = quantile(logs, 0.75);
	const fence = 1.5 * (q3 - q1);
	return listings.filter((l) => {
		const x = Math.log(l.price!);
		return x >= q1 - fence && x <= q3 + fence;
	});
}

// The narrowest window with enough listings. The widest window is the last choice.
// `exact` fixes the window, even if it holds few listings.
export function pickWindow(listings: Listing[], now: number, min = MIN_LISTINGS, exact?: number) {
	if (exact) return { days: exact, listings: listings.filter((l) => ageDays(l, now) <= exact) };
	for (const days of WINDOWS) {
		const inside = listings.filter((l) => ageDays(l, now) <= days);
		if (inside.length >= min || days === WINDOWS.at(-1)) return { days, listings: inside };
	}
	throw new Error("unreachable");
}

export type SelectOptions = FilterOptions & { minPrice?: number; maxPrice?: number; condition?: "new" | "used"; now?: number; days?: number; category?: string };
export type Selection = {
	fetched: number;
	listings: Listing[];
	windowDays: number;
	// Number of dropped listings by reason.
	dropped: Record<string, number>;
};

const dupKey = (l: Listing) => `${normalizeTitle(l.title)}|${l.price}`;

// Word overlap of two category names, by stem: "konzola" matches "Konzole".
// It is a share, not a count, so "Konzole" beats "Igre za PC i konzole" for "Konzole".
const stems = (text: string) => new Set(normalizeTitle(text).split(" ").filter(Boolean).map((w) => w.slice(0, 5)));
export function categoryScore(asked: string, name: string): number {
	const a = stems(asked);
	const b = stems(name);
	const shared = [...b].filter((s) => a.has(s)).length;
	return shared / (a.size + b.size - shared || 1);
}

// The category to keep for each provider, from the listings whose title matches.
// A part query ("rx 9070 xt", "32gb ddr5") also matches whole computers that name the part,
// and "ps5" matches far more games than consoles. So the model names the category it means,
// and the best match by name wins. Without a match, the most common category wins.
export function mainCategories(listings: Listing[], options: FilterOptions & { category?: string }): Map<string, string> {
	const counts = new Map<string, Map<string, number>>();
	for (const l of listings) {
		if (l.category === undefined || rejectTitle(l.title, options)) continue;
		const byCategory = counts.get(l.provider) ?? new Map<string, number>();
		byCategory.set(l.category, (byCategory.get(l.category) ?? 0) + 1);
		counts.set(l.provider, byCategory);
	}
	const asked = options.category;
	const rank = ([name, n]: [string, number]) => [asked ? categoryScore(asked, name) : 0, n] as const;
	const main = new Map<string, string>();
	for (const [provider, byCategory] of counts) {
		const best = [...byCategory].sort((a, b) => {
			const [sa, na] = rank(a);
			const [sb, nb] = rank(b);
			return sb - sa || nb - na;
		})[0]!;
		main.set(provider, best[0]);
	}
	return main;
}

// A listing with no category, or from a provider with no main category, stays.
function outOfCategory(l: Listing, categories: Map<string, string>): boolean {
	const main = categories.get(l.provider);
	return main !== undefined && l.category !== undefined && l.category !== main;
}

// The first reason to drop a listing, or null.
function dropReason(l: Listing, options: SelectOptions, categories: Map<string, string>): string | null {
	const title = rejectTitle(l.title, options);
	if (title) return title;
	if (outOfCategory(l, categories)) return "category";
	if (options.condition && l.condition !== options.condition) return "condition";
	return priceReason(l.price, options);
}

function priceReason(price: number | null, options: SelectOptions): string | null {
	if (price === null || !(price >= MIN_PRICE)) return "price";
	return price < (options.minPrice ?? 0) || price > (options.maxPrice ?? Infinity) ? "range" : null;
}

export function selectComparable(all: Listing[], options: SelectOptions): Selection {
	const now = options.now ?? Date.now();
	const dropped: Record<string, number> = {};
	const drop = (reason: string, n = 1) => {
		if (n > 0) dropped[reason] = (dropped[reason] ?? 0) + n;
	};
	const seen = new Set<string>();
	const categories = mainCategories(all, options);
	const clean = all.filter((l) => {
		const reason = dropReason(l, options, categories) ?? (seen.has(dupKey(l)) ? "duplicate" : null);
		if (reason) drop(reason);
		else seen.add(dupKey(l));
		return !reason;
	});
	const windowed = pickWindow(clean, now, MIN_LISTINGS, options.days);
	drop("old", clean.length - windowed.listings.length);
	const listings = trimOutliers(windowed.listings);
	drop("outlier", windowed.listings.length - listings.length);
	return { fetched: all.length, listings, windowDays: windowed.days, dropped };
}
