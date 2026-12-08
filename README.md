<div align="center">

# trgo

**Buy and sell on regional marketplaces with a chat.**

[trgo.dev](https://trgo.dev)

![The trgo home page](docs/screenshot.png)

</div>

trgo is an AI chat for online marketplaces in the region. Tell Trgo, the mascot, what you want. Trgo searches the sites, tells you what an item is worth, and posts your listings on OLX.ba and SVEX.ba.

| Country | Sites |
| --- | --- |
| Bosnia and Herzegovina | OLX.ba, SVEX.ba (search, price check, sell) |
| Serbia | KupujemProdajem |
| Croatia | Njuškalo (with the extension), Vinted |
| Slovenia | Bolha, Vinted |
| Bulgaria | OLX.bg |
| Austria | willhaben, Vinted |
| Germany | IL Motorsport (MX-5 parts shop, pick it in the market menu) |

## Features

- **Search**: one question searches all the sites that you select. All results show as cards.
- **Price check**: Trgo reads hundreds of recent listings and removes accessories, wanted ads and bad prices. Then it shows the usual new and used price.
- **Sell**: send photos and a few facts. Trgo writes the listing, and you approve it before it goes live.
- **My listings**: see and edit your own OLX listings in the chat.
- **Free mode**: use the app with no account, with a daily limit. Connect OpenRouter for no limit and a choice of model.
- **Seven languages**: Bosnian, Croatian, Serbian, Slovenian, German, Bulgarian and English. The app uses the language of your system. You can change it in Settings.

## Privacy

Your data stays in your browser:

- The OpenRouter key stays in `localStorage` and goes only to OpenRouter.
- The OLX and SVEX logins keep only a session. The app does not keep your password.
- The proxy sends the marketplace requests. It does not write logs and does not keep request content.
- The app counts usage anonymously with PostHog (EU): page views, button events, errors, and the model, timing and tool names of each chat turn. It never sends your messages, the AI answers, listings, photos, keys or logins. PostHog keeps no person profile, sets no cookie and records no session.
- KupujemProdajem blocks Cloudflare. Its requests go through a small relay on the owner's home server. The relay also writes no logs.

The code is open source, so you can check this.

## Project layout

| Path | Content |
| --- | --- |
| `apps/shop` | The chat app (TanStack Start, React, Tailwind CSS v4) on Cloudflare Workers. |
| `apps/proxy` | The proxy for the marketplace requests and the free mode. |
| `packages/providers` | The code for each marketplace. |
| `apps/extension` | The optional browser extension. It reads some sites from your own browser. |

## Run locally

```sh
bun install
bun run --cwd apps/shop dev
```

Open http://localhost:3000.

From `apps/shop`:

- `bun run typecheck`: check the types.
- `bun test`: run the tests.
- `bun run build`: make a production build.

To deploy, run `scripts/deploy.sh shop` or `scripts/deploy.sh proxy`. The script uses the `cf` CLI.

## License

MIT. See [`LICENSE`](LICENSE).
