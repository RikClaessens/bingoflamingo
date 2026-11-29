# BingoFlamingo

Create and share bingo games without accounts. Players mark their own cards; only the organizer sees potential wins calculated from the draws.

## Run locally

Use Node.js 26 and pnpm 12:

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm synth
```

`pnpm dev` starts both the frontend and a local API without AWS credentials. Local game data is stored in `.local-data/games.json` and survives restarts; it is separate from AWS. Feedback email is unavailable locally. For YouTube import, set `YOUTUBE_API_KEY` in an uncommitted `.env` file. Alternatively, `BINGO_API_URL=https://your-dev-cloudfront-domain pnpm dev:remote` proxies to a deployed backend.

The isolated YouTube player runs on port 8788. For testing from another device on your Wi-Fi, start the API with `BINGO_PLAYER_HOST=0.0.0.0 pnpm dev`, then start a LAN frontend with `BINGO_VITE_CACHE=node_modules/.vite-lan pnpm exec vite --host 0.0.0.0 --port 3001 --strictPort`. Open your Mac's IP at port 3001; allow ports 3001 and 8788 through any local firewall.

## Playing

Create a numbers, custom-options, or YouTube game. Cards are deterministic from the game ID and card number. The minimum option pool is 150% of the card's squares. The organizer can change winning patterns at any time without clearing draws. You can list player names when creating a game and share either the group page or each numbered card link. The group page and cards are public to anyone with their links, including the player names. The organizer is responsible for not assigning a card to multiple players.

The organizer has **Game setup** for sharing and card links, and **Live game** for draws, winning patterns, and compact online-player status. Select one winning pattern: 1 through size-minus-1 complete rows or columns, or a full card. For example, "2 rows or columns" requires two complete rows or two complete columns, not one of each. Existing rules remain active until you select a new pattern. Potential winners appear first in the online list; expand a player to see their card with markings inferred from draws, not their private manual marks.

The organizer can reset a game for a new round. Reset clears draw history and player marks, while preserving the game, card layouts, names, links, and winning patterns. Active cards update on their next successful refresh (normally within 10 seconds); offline or background cards update when refreshed or reactivated. Old marks on a device are ignored after a reset.

The secret fragment in the organizer URL is a capability: anyone with it can control the game. It is not sent to the server except in the organizer authorization header. Bookmark it; the browser also stores a local list of created games, but clearing browser data or losing the link removes access. There is no account-based recovery. Player marks are stored only on their own device, and a shared card may be opened by anyone with its link.

Use the trash button next to a recent game to remove it from this device's list after confirmation. This does not delete the game or invalidate links; reopening its organizer link adds it to the list again.

Completing a row, column, or card with personal marks triggers a small celebration, not an official win announcement. Animations respect the device's reduced-motion preference.

Each card sends a heartbeat every 10 seconds. A card is considered offline after 25 seconds without one. A game expires after 365 days without a draw or player heartbeat. DynamoDB TTL deletion is asynchronous; point-in-time backups and logs may persist beyond that interval. Feedback emails remain in the recipient's mailbox.

## Music and external services

YouTube import requires a public playlist with at most 150 available videos, and a YouTube Data API v3 key. Create a Google Cloud project, enable the YouTube Data API v3, and create an API key restricted to that API. Store the key as a **SecureString** in AWS Systems Manager Parameter Store at `/bingoflamingo/dev/youtube-api-key` and/or `/bingoflamingo/prod/youtube-api-key`, in `eu-west-1`. Never commit the key. Lambda uses the default AWS-managed key for decryption. YouTube quotas, regional availability, embedding restrictions, and browser playback rules apply.

YouTube runs in a sandboxed wrapper on a separate origin (a dedicated private S3 bucket behind CloudFront in AWS). This permits YouTube's cookie access without letting its scripts access the organizer's link or browser storage. The wrapper sends playback messages only to the configured parent origin; the app checks both the sender window and the player origin. Manual draw corrections can be filtered by text; selecting an option clears the filter.

If a video cannot be embedded, the organizer displays an explanation and a link to play the playlist on YouTube. **Mark next song** draws the first undrawn entry in the imported playlist order; manual corrections remain available for shuffled or skipped songs.

Spotify is intentionally not integrated: its [Developer Policy](https://developer.spotify.com/policy) prohibits creating games. Revisit only after clarification or permission from Spotify. This is separate from the application's account-free access.

Feedback uses the existing verified SES identity `hello@huskey.nl`. The optional donation link is hidden until `VITE_DONATION_URL` is set at build time or `DONATION_URL` is configured as a GitHub environment variable.

## Deployment

The CDK deploys dev and prod separately in `eu-west-1`: private S3 behind CloudFront, HTTP API and Node.js 26 Lambda, on-demand DynamoDB with TTL, and SES permissions. The account must already be CDK-bootstrapped. Deploy manually after building:

```sh
AWS_PROFILE=huskey pnpm exec cdk deploy BingoFlamingo-dev -c stage=dev
AWS_PROFILE=huskey pnpm exec cdk deploy BingoFlamingo-prod -c stage=prod
```

CloudFront URLs are stack outputs. For a future domain, provide both `-c domain=example.com -c hostedZoneId=ZONE_ID` and deploy both resulting stacks; the certificate is created in `us-east-1` and validated in Route 53. Bootstrap `us-east-1` first if necessary.

The GitHub OIDC provider must already exist in the account. Deploy the role stack once with `AWS_PROFILE=huskey pnpm exec cdk deploy -c ciSetup=true`. Set the resulting role ARN as the `AWS_ROLE_ARN` variable in each GitHub environment (`dev` and `prod`). Configure any desired production approvals in GitHub. The workflow checks builds, types, lint, formatting, tests, and CDK synthesis. Pushes to `main` deploy dev; production deployment is manually dispatched. Roles assume the standard CDK bootstrap roles and are restricted to this repository's matching GitHub environment.
