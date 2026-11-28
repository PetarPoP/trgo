export type AiCaptureClient = {
	capture: (event: string, properties?: Record<string, unknown>) => void;
};

export type AiObservabilityContext = {
	captureClient: AiCaptureClient;
	sessionId: string;
	traceId: string;
};

type MessageInput = { role: string; parts: unknown };
type TextDelta = { type?: unknown; delta?: unknown };

const elapsedSeconds = (startedAt: number) => (Date.now() - startedAt) / 1000;

function capture(context: AiObservabilityContext, event: "$ai_generation" | "$ai_span", properties: Record<string, unknown>) {
	try {
		context.captureClient.capture(event, properties);
	} catch {
		// Analytics must not interrupt an LLM response or a tool invocation.
	}
}

function errorName(error: unknown) {
	return error instanceof Error ? error.name : "Error";
}

export function observeAiStream<T>(
	stream: ReadableStream<T>,
	context: AiObservabilityContext,
	{
		messages,
		model,
		provider,
	}: { messages: readonly MessageInput[]; model: string; provider: string },
) {
	const startedAt = Date.now();
	const generationId = crypto.randomUUID();
	let firstTokenAt: number | null = null;
	let output = "";

	return stream.pipeThrough(
		new TransformStream<T, T>({
			transform(chunk, controller) {
				const delta = chunk as TextDelta;
				if (delta.type === "text-delta" && typeof delta.delta === "string") {
					firstTokenAt ??= Date.now();
					output += delta.delta;
				}
				controller.enqueue(chunk);
			},
			flush() {
				capture(context, "$ai_generation", {
					$ai_trace_id: context.traceId,
					$ai_session_id: context.sessionId,
					$ai_span_id: generationId,
					$ai_span_name: "marketplace_chat",
					$ai_model: model,
					$ai_provider: provider,
					$ai_input: messages.map(({ role, parts }) => ({ role, content: parts })),
					$ai_output_choices: [{ role: "assistant", content: output }],
					$ai_latency: elapsedSeconds(startedAt),
					$ai_stream: true,
					...(firstTokenAt && { $ai_time_to_first_token: (firstTokenAt - startedAt) / 1000 }),
				});
			},
		}),
	);
}

export function captureAiGenerationError(
	context: AiObservabilityContext,
	{ messages, model, provider, startedAt }: { messages: readonly MessageInput[]; model: string; provider: string; startedAt: number },
	error: unknown,
) {
	capture(context, "$ai_generation", {
		$ai_trace_id: context.traceId,
		$ai_session_id: context.sessionId,
		$ai_span_id: crypto.randomUUID(),
		$ai_span_name: "marketplace_chat",
		$ai_model: model,
		$ai_provider: provider,
		$ai_input: messages.map(({ role, parts }) => ({ role, content: parts })),
		$ai_latency: elapsedSeconds(startedAt),
		$ai_stream: true,
		$ai_is_error: true,
		$ai_error: errorName(error),
	});
}

export async function observeAiTool<T>(
	context: AiObservabilityContext | undefined,
	name: string,
	input: unknown,
	operation: () => Promise<T>,
): Promise<T> {
	if (!context) return operation();
	const startedAt = Date.now();
	const spanId = crypto.randomUUID();
	try {
		const output = await operation();
		capture(context, "$ai_span", {
			$ai_trace_id: context.traceId,
			$ai_session_id: context.sessionId,
			$ai_span_id: spanId,
			$ai_span_name: name,
			$ai_parent_id: context.traceId,
			$ai_input_state: input,
			$ai_output_state: output,
			$ai_latency: elapsedSeconds(startedAt),
		});
		return output;
	} catch (error) {
		capture(context, "$ai_span", {
			$ai_trace_id: context.traceId,
			$ai_session_id: context.sessionId,
			$ai_span_id: spanId,
			$ai_span_name: name,
			$ai_parent_id: context.traceId,
			$ai_input_state: input,
			$ai_latency: elapsedSeconds(startedAt),
			$ai_is_error: true,
			$ai_error: errorName(error),
		});
		throw error;
	}
}

export async function* observeAiToolStream<T>(
	context: AiObservabilityContext | undefined,
	name: string,
	input: unknown,
	operation: () => AsyncGenerator<string, T>,
): AsyncGenerator<string, T> {
	if (!context) return yield* operation();
	const startedAt = Date.now();
	const spanId = crypto.randomUUID();
	try {
		const output = yield* operation();
		capture(context, "$ai_span", {
			$ai_trace_id: context.traceId,
			$ai_session_id: context.sessionId,
			$ai_span_id: spanId,
			$ai_span_name: name,
			$ai_parent_id: context.traceId,
			$ai_input_state: input,
			$ai_output_state: output,
			$ai_latency: elapsedSeconds(startedAt),
		});
		return output;
	} catch (error) {
		capture(context, "$ai_span", {
			$ai_trace_id: context.traceId,
			$ai_session_id: context.sessionId,
			$ai_span_id: spanId,
			$ai_span_name: name,
			$ai_parent_id: context.traceId,
			$ai_input_state: input,
			$ai_latency: elapsedSeconds(startedAt),
			$ai_is_error: true,
			$ai_error: errorName(error),
		});
		throw error;
	}
}
