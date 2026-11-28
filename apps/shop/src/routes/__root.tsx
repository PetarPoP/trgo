import { PostHogProvider } from "@posthog/react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { SidePanelProvider } from "@/components/shell/side-panel";
import { stringsBs as strings } from "@/lib/strings";
import appCss from "../styles.css?url";

const posthogToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN;
const posthogHost = import.meta.env.VITE_PUBLIC_POSTHOG_HOST;
const missingPostHogVariable = !posthogToken
	? "VITE_PUBLIC_POSTHOG_PROJECT_TOKEN"
	: !posthogHost
		? "VITE_PUBLIC_POSTHOG_HOST"
		: null;

function PostHogApp({ children }: { children: React.ReactNode }) {
	if (missingPostHogVariable) {
		if (import.meta.env.DEV) {
			const message = `${missingPostHogVariable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingPostHogVariable} is configured`;
			if (typeof window === "undefined") {
				console.warn(message);
			} else {
				throw new Error(message);
			}
		}
		return children;
	}

	return (
		<PostHogProvider
			apiKey={posthogToken}
			options={{
				api_host: posthogHost,
				capture_exceptions: true,
				debug: import.meta.env.DEV,
				logs: {
					serviceName: "trgo-shop-web",
					environment: import.meta.env.MODE,
				},
			}}
		>
			{children}
		</PostHogProvider>
	);
}

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			// resizes-content keeps the composer above the phone keyboard.
			{ name: "viewport", content: "width=device-width, initial-scale=1, interactive-widget=resizes-content" },
			{ name: "color-scheme", content: "dark" },
			{ name: "theme-color", content: "#0E1020" },
			{ title: strings.pageTitle },
			{ name: "description", content: strings.pageDescription },
		],
		links: [
			{ rel: "stylesheet", href: appCss },
			{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
		],
	}),
	component: () => (
		<html lang="bs">
			<head>
				<HeadContent />
			</head>
			<body>
				<PostHogApp>
					<SidePanelProvider>
						<Outlet />
					</SidePanelProvider>
				</PostHogApp>
				<Scripts />
			</body>
		</html>
	),
});
