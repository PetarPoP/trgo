type PostHogLogger = {
	info: (message: string, attributes?: Record<string, string | boolean>) => void;
	warn: (message: string, attributes?: Record<string, string | boolean>) => void;
};

// This dedicated logger exports only the purpose-written lifecycle lines below.
export function createChatRequestLogger(client: unknown) {
	const logger = (client as { logger?: PostHogLogger } | null | undefined)?.logger;
	const emit = (level: "info" | "warn", message: string, attributes: Record<string, string | boolean>) => {
		try {
			logger?.[level](message, attributes);
		} catch {
			// Log delivery must not interrupt a chat request.
		}
	};

	return {
		requestStarted: (model: string, provider: string) => emit("info", "chat request started", { model, provider }),
		streamEstablished: (model: string, provider: string) => emit("info", "chat response stream established", { model, provider }),
		requestFailed: (model: string, provider: string, error: unknown) =>
			emit("warn", "chat request failed", { model, provider, error_type: error instanceof Error ? error.name : "Error" }),
	};
}
