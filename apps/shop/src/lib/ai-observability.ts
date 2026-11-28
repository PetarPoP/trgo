// AI observability events for PostHog. They carry only metadata: model, timing, tool names and errors.
// Prompts, answers, photos and tool input or output never leave the browser.
export type AiCaptureClient = {
	capture: (event: string, properties?: Record<string, unknown>) => void;
};

export type AiObservabilityContext = {
	captureClient: AiCaptureClient;
	sessionId: string;
	traceId: string;
};

type Generation = { model: string; provider: string; messageCount: number };
type TextDelta = { type?: unknown };

const elapsedSeconds = (startedAt: number) => (Date.now() - startedAt) / 1000;

function capture(context: AiObservabilityContext, event: "$ai_generation" | "$ai_span", properties: Record<string, unknown>) {
	try {
		context.captureClient.capture(event, { $ai_trace_id: context.traceId, $ai_session_id: context.sessionId, ...properties });
	} catch {
		// Analytics must not interrupt an LLM response or a tool call.
	}
}

const errorProps = (error: unknown) => ({ $ai_is_error: true, $ai_error: error instanceof Error ? error.name : "Error" });

function generationProps({ model, provider, messageCount }: Generation, startedAt: number) {
	return { $ai_span_name: "marketplace_chat", $ai_model: model, $ai_provider: provider, $ai_stream: true, message_count: messageCount, $ai_latency: elapsedSeconds(startedAt) };
}

export function observeAiStream<T>(stream: ReadableStream<T>, context: AiObservabilityContext, generation: Generation) {
	const startedAt = Date.now();
	const spanId = crypto.randomUUID();
	let firstTokenAt: number | null = null;
	return stream.pipeThrough(
		new TransformStream<T, T>({
			transform(chunk, controller) {
				if ((chunk as TextDelta).type === "text-delta") firstTokenAt ??= Date.now();
				controller.enqueue(chunk);
			},
			flush() {
				capture(context, "$ai_generation", {
					$ai_span_id: spanId,
					...generationProps(generation, startedAt),
					...(firstTokenAt && { $ai_time_to_first_token: (firstTokenAt - startedAt) / 1000 }),
				});
			},
		}),
	);
}

export function captureAiGenerationError(context: AiObservabilityContext, generation: Generation, startedAt: number, error: unknown) {
	capture(context, "$ai_generation", { $ai_span_id: crypto.randomUUID(), ...generationProps(generation, startedAt), ...errorProps(error) });
}

function span(context: AiObservabilityContext, name: string) {
	const startedAt = Date.now();
	const base = { $ai_span_id: crypto.randomUUID(), $ai_span_name: name, $ai_parent_id: context.traceId };
	return {
		ok: () => capture(context, "$ai_span", { ...base, $ai_latency: elapsedSeconds(startedAt) }),
		fail: (error: unknown) => capture(context, "$ai_span", { ...base, $ai_latency: elapsedSeconds(startedAt), ...errorProps(error) }),
	};
}

export async function observeAiTool<T>(context: AiObservabilityContext | undefined, name: string, operation: () => Promise<T>): Promise<T> {
	if (!context) return operation();
	const s = span(context, name);
	try {
		const output = await operation();
		s.ok();
		return output;
	} catch (error) {
		s.fail(error);
		throw error;
	}
}

export async function* observeAiToolStream<Y, T>(
	context: AiObservabilityContext | undefined,
	name: string,
	operation: () => AsyncGenerator<Y, T>,
): AsyncGenerator<Y, T> {
	if (!context) return yield* operation();
	const s = span(context, name);
	try {
		const output = yield* operation();
		s.ok();
		return output;
	} catch (error) {
		s.fail(error);
		throw error;
	}
}
