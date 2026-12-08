import { createRequest } from "./http";
import { KP_RATE_LIMITED } from "./kp";
import { parseNjuskaloPrice } from "./njuskalo";
import { htmlToText } from "./olx";
import { PROVIDERS } from "./registry";
import type { Listing, Provider, ProviderOptions, SearchQuery, SearchResult } from "./types";

const SITE = PROVIDERS.ilmotorsport.site;
// The site has no page size and no sort or price params. "p=all" gives all matches on one page, and
// the site stops at 120 matches, so the adapter filters, sorts and pages the list itself.
const ILMOTORSPORT_PAGE_SIZE = 24;
const UNAVAILABLE = "Temporarily unavailable";

// A card on sale holds <del>old</del> <ins>new</ins>. A card with no price is out of stock.
function cardPriceText(card: string): string {
	const html = /<div class="product-price">([\s\S]*?)<\/div>/.exec(card)?.[1];
	if (html === undefined) return UNAVAILABLE;
	return htmlToText((/<ins>([\s\S]*?)<\/ins>/.exec(html)?.[1] ?? html).replaceAll("&euro;", "€"));
}

// A search result is a "product clearfix" card.
function mapIlmotorsportCard(card: string): Listing | null {
	const link = /<h3><a href="([^"]+)">([\s\S]*?)<\/a><\/h3>/.exec(card);
	const id = link && /-(\d+)$/.exec(link[1]!)?.[1];
	if (!link || !id) return null;
	const priceText = cardPriceText(card);
	const image = /<div class="product-image">\s*<a [^>]*><img src="([^"]+)"/.exec(card)?.[1];
	return {
		provider: "ilmotorsport",
		id,
		title: htmlToText(link[2]!),
		price: parseNjuskaloPrice(priceText),
		priceText,
		currency: PROVIDERS.ilmotorsport.currency,
		// A shop sells new parts only.
		condition: "new",
		imageUrl: image ? new URL(image, SITE).href : undefined,
		url: new URL(link[1]!, SITE).href,
	};
}

// The page says "<strong>120 Items</strong>" also when it has no card. A page without the count is not a search page.
export function parseIlmotorsportSearch(html: string): Listing[] {
	if (!/<strong>\d+ Items?<\/strong>/.test(html)) throw new Error("ilmotorsport search page has no data");
	return html
		.split('<div class="product clearfix">')
		.slice(1)
		.map(mapIlmotorsportCard)
		.filter((l): l is Listing => l !== null);
}

const SORTS = {
	price_asc: (a: Listing, b: Listing) => (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY),
	price_desc: (a: Listing, b: Listing) => (b.price ?? Number.NEGATIVE_INFINITY) - (a.price ?? Number.NEGATIVE_INFINITY),
} as const;

// Filters, sorts and pages the full list for the query. "newest" keeps the site order: the cards have no date.
export function selectIlmotorsport(listings: Listing[], query: SearchQuery): SearchResult {
	const { minPrice, maxPrice, condition, sort } = query;
	const priced = minPrice !== undefined || maxPrice !== undefined;
	const kept = listings.filter(
		(l) =>
			(!condition || l.condition === condition) &&
			(!priced || (l.price !== null && l.price >= (minPrice ?? 0) && l.price <= (maxPrice ?? Number.POSITIVE_INFINITY))),
	);
	if (sort === "price_asc" || sort === "price_desc") kept.sort(SORTS[sort]);
	const size = query.limit ?? ILMOTORSPORT_PAGE_SIZE;
	const start = ((query.page ?? 1) - 1) * size;
	return { listings: kept.slice(start, start + size), total: kept.length, hasMore: start + size < kept.length };
}

export function createIlmotorsportProvider(options: ProviderOptions): Provider {
	const request = createRequest(options);
	return {
		id: "ilmotorsport",
		name: PROVIDERS.ilmotorsport.name,
		async search(query): Promise<SearchResult> {
			const params = new URLSearchParams({ q: query.q, p: "all" });
			const res = await request(`/ilmotorsport/en/s/?${params}`, query.signal ? { signal: query.signal } : undefined);
			if (res.status === 429) throw new Error(KP_RATE_LIMITED);
			if (!res.ok) throw new Error(`ilmotorsport search failed with HTTP ${res.status}`);
			return selectIlmotorsport(parseIlmotorsportSearch(await res.text()), query);
		},
		getListing() {
			return Promise.reject(new Error("ilmotorsport listing details are not supported yet"));
		},
	};
}
