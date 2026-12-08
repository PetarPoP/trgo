import { createProvider } from "./adapters";
import type { ListingDetail, ProviderId, ProviderOptions } from "./types";

// The olxbg pattern gives the token at the end of the URL, not the numeric card id. Use the id from the search result.
// Takes a plain id or a listing URL. SVEX URLs are /oglas/{uuid}-{slug}; the uuid has 36 characters.
export function listingIdFromUrl(provider: ProviderId, idOrUrl: string): string {
	if (!idOrUrl.includes("/")) return idOrUrl;
	const path = new URL(idOrUrl).pathname;
	const vinted = /\/items\/(\d+)/;
	const patterns: Record<ProviderId, RegExp> = { vintedhr: vinted, vintedsi: vinted, vintedat: vinted, olx: /\/artikal\/(\d+)/, svex: /\/oglas\/([0-9a-f-]{36})/i, kp: /\/oglas\/(\d+)/, njuskalo: /-oglas-(\d+)\/?$/, bolha: /-oglas-(\d+)\/?$/, willhaben: /-(\d+)\/?$/, ilmotorsport: /-(\d+)$/, olxbg: /-ID(\w+)\.html$/ };
	const id = patterns[provider].exec(path)?.[1];
	if (!id) throw new Error(`Not a ${provider} listing URL: ${idOrUrl}`);
	return id;
}

export function getListing(options: ProviderOptions, provider: ProviderId, idOrUrl: string): Promise<ListingDetail> {
	return createProvider(provider, options).getListing(listingIdFromUrl(provider, idOrUrl));
}
