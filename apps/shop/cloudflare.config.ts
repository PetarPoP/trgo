import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "trgo",
		compatibilityDate: "2026-09-15",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint: "@tanstack/react-start/server-entry",
		// The old domain stays until the extension update with trgo.dev is live in both stores.
		domains: ["trgo.dev", "trgo.omarzunic.com"],
	},
});
