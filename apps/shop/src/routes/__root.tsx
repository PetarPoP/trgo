import { PostHogProvider } from "@posthog/react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { SidePanelProvider } from "@/components/shell/side-panel";
import { stringsBs as strings } from "@/lib/strings";
import appCss from "../styles.css?url";

const posthogToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN;
const posthogHost = import.meta.env.VITE_PUBLIC_POSTHOG_HOST;

// Analytics is optional: a build without the two variables (a local dev or a fork) runs without PostHog.
// The options keep the user anonymous: no person profiles, no cookies, no session replay, no page text.
function PostHogApp({ children }: { children: React.ReactNode }) {
	if (!posthogToken || !posthogHost) return children;
	return (
		<PostHogProvider
			apiKey={posthogToken}
			options={{
				api_host: posthogHost,
				person_profiles: "never",
				persistence: "localStorage",
				disable_session_recording: true,
				mask_all_text: true,
				mask_all_element_attributes: true,
				capture_exceptions: true,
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
