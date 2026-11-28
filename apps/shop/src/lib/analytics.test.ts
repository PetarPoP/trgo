import { describe, expect, test } from "bun:test";
import type { CaptureResult } from "posthog-js";
import { scrub } from "./analytics";

const event = (properties: Record<string, unknown>) => ({ event: "$pageview", properties }) as unknown as CaptureResult;

describe("scrub", () => {
	test("drops the query and the hash of the page URLs", () => {
		const out = scrub(event({ $current_url: "https://trgo.dev/?code=secret#x", $initial_current_url: "https://trgo.dev/a?code=s", $referrer: "$direct", $session_entry_url: "https://trgo.dev/?code=s" }));
		expect(out?.properties.$session_entry_url).toBe("https://trgo.dev/");
		expect(out?.properties.$current_url).toBe("https://trgo.dev/");
		expect(out?.properties.$initial_current_url).toBe("https://trgo.dev/a");
		expect(out?.properties.$referrer).toBe("$direct");
	});

	test("keeps the error type but not the message", () => {
		const out = scrub(event({ $exception_list: [{ type: "TypeError", value: "listing text", stacktrace: { frames: [] } }], $exception_message: "listing text" }));
		expect(out?.properties.$exception_list).toEqual([{ type: "TypeError", value: undefined, stacktrace: { frames: [] } }]);
		expect(out?.properties.$exception_message).toBeUndefined();
	});
});
