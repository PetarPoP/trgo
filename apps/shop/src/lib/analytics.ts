// Anonymous product analytics with PostHog. A build without the two variables (a local dev or a fork) has none.
import { usePostHog } from "@posthog/react";
import type { CaptureResult, PostHogConfig } from "posthog-js";

export const analyticsToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN as string | undefined;
const host = import.meta.env.VITE_PUBLIC_POSTHOG_HOST as string | undefined;
export const analyticsOn = !!analyticsToken && !!host;

type Capture = { capture: (event: string, properties?: Record<string, unknown>) => void };
const OFF: Capture = { capture: () => {} };

// The PostHog client, or a client that does nothing when analytics is off.
export function useAnalytics(): Capture {
	const client = usePostHog();
	return analyticsOn ? client : OFF;
}

// A pattern, not a list: posthog-js also sends "$session_entry_url" and can add more.
const isUrlProp = (key: string) => /(url|referrer)$/i.test(key);

// Drops the query and the hash: the OpenRouter sign-in code comes back in "?code=".
const bareUrl = (value: unknown) => {
	if (typeof value !== "string") return value;
	try {
		const url = new URL(value);
		return url.origin + url.pathname;
	} catch {
		return value;
	}
};

// Keeps the type and the stack of an error, not its message: a message can hold listing text or a reply.
const bareException = (entry: Record<string, unknown>) => ({ ...entry, value: undefined });

export function scrub(event: CaptureResult | null): CaptureResult | null {
	if (!event) return event;
	const props = event.properties;
	for (const key of Object.keys(props)) if (isUrlProp(key)) props[key] = bareUrl(props[key]);
	if (Array.isArray(props.$exception_list)) props.$exception_list = props.$exception_list.map(bareException);
	delete props.$exception_message;
	return event;
}

// No person profiles, no cookies, no session replay, no autocapture. The project settings cannot turn these on.
export const ANALYTICS_OPTIONS: Partial<PostHogConfig> = {
	api_host: host,
	person_profiles: "never",
	persistence: "localStorage",
	autocapture: false,
	disable_session_recording: true,
	disable_surveys: true,
	capture_dead_clicks: false,
	capture_heatmaps: false,
	advanced_disable_flags: true,
	capture_exceptions: true,
	before_send: scrub,
};
