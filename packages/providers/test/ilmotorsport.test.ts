import { describe, expect, test } from "bun:test";
import { listingIdFromUrl } from "../src/detail";
import { KP_RATE_LIMITED } from "../src/kp";
import { createIlmotorsportProvider, parseIlmotorsportSearch, selectIlmotorsport } from "../src/ilmotorsport";

const html = await Bun.file(new URL("./fixtures/ilmotorsport-search.html", import.meta.url)).text();

describe("ilmotorsport parser", () => {
	const listings = parseIlmotorsportSearch(html);

	test("maps the first card", () => {
		expect(listings[0] as unknown).toEqual({
			provider: "ilmotorsport",
			id: "4457",
			title: "MX-5 Exhaust Manifold 4-1 With 200 Cel Racecat I.L.Motorsport",
			price: 689.5,
			priceText: "689,50 €",
			currency: "EUR",
			condition: "new",
			imageUrl: "https://www.ilmotorsport.de/shop/thumb/NB0-0329/1/48/48/MX-5-Exhaust-Manifold-4-1-With-200-Cel-Racecat-ILMotorsport-1.jpg",
			url: "https://www.ilmotorsport.de/en/mx-5-exhaust-manifold-4-1-with-200-cel-racecat-ilmotorsport-4457",
		});
	});

	test("takes the sale price of a card on sale", () => {
		expect(listings[1]).toMatchObject({ id: "6338", price: 409.61, priceText: "409,61 €" });
	});

	test("keeps a card without a price", () => {
		expect(listings[2]).toMatchObject({ id: "2621", price: null, priceText: "Temporarily unavailable" });
	});

	test("reads a page with no match", () => {
		expect(parseIlmotorsportSearch("<strong>0 Items</strong>")).toEqual([]);
	});

	test("throws on a page that is not a search page", () => {
		expect(() => parseIlmotorsportSearch("<html>blocked</html>")).toThrow("no data");
	});

	test("reads the id from a product URL", () => {
		expect(listingIdFromUrl("ilmotorsport", "https://www.ilmotorsport.de/en/mx-5-ultra-light-flywheel-435kg-6338")).toBe("6338");
	});
});

describe("ilmotorsport select", () => {
	const listings = parseIlmotorsportSearch(html);
	const ids = (query: Parameters<typeof selectIlmotorsport>[1]) => selectIlmotorsport(listings, query).listings.map((l) => l.id);

	test("filters by price and drops cards without a price", () => {
		expect(ids({ q: "x", minPrice: 400, maxPrice: 600 })).toEqual(["6338"]);
		expect(ids({ q: "x", minPrice: 1 })).toEqual(["4457", "6338"]);
	});

	test("sorts by price and keeps the site order otherwise", () => {
		expect(ids({ q: "x", sort: "price_asc" })).toEqual(["6338", "4457", "2621"]);
		expect(ids({ q: "x", sort: "price_desc" })).toEqual(["4457", "6338", "2621"]);
		expect(ids({ q: "x", sort: "newest" })).toEqual(["4457", "6338", "2621"]);
	});

	test("has no used parts", () => {
		expect(selectIlmotorsport(listings, { q: "x", condition: "used" })).toEqual({ listings: [], total: 0, hasMore: false });
		expect(ids({ q: "x", condition: "new" })).toHaveLength(3);
	});

	test("pages the list", () => {
		expect(selectIlmotorsport(listings, { q: "x", limit: 2 })).toMatchObject({ total: 3, hasMore: true });
		expect(ids({ q: "x", limit: 2, page: 2 })).toEqual(["2621"]);
		expect(selectIlmotorsport(listings, { q: "x", limit: 2, page: 2 }).hasMore).toBe(false);
	});
});

describe("ilmotorsport provider", () => {
	const make = (response: () => Response, calls: string[] = []) => createIlmotorsportProvider({ proxyUrl: "https://proxy.test/", fetch: (async (url: string) => (calls.push(url), response())) as unknown as typeof fetch });

	test("asks the proxy for all matches on one page", async () => {
		const calls: string[] = [];
		const res = await make(() => new Response(html), calls).search({ q: "brake pads", limit: 2 });
		expect(calls[0]).toBe("https://proxy.test/ilmotorsport/en/s/?q=brake+pads&p=all");
		expect(res.listings).toHaveLength(2);
	});

	test("maps HTTP errors", async () => {
		await expect(make(() => new Response("no", { status: 429 })).search({ q: "x" })).rejects.toThrow(KP_RATE_LIMITED);
		for (const status of [403, 503]) await expect(make(() => new Response("no", { status })).search({ q: "x" })).rejects.toThrow(`HTTP ${status}`);
	});
});
