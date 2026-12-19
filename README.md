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

`pnpm dev` starts both the frontend and a local API without AWS credentials. Local game data is stored in `.local-data/games.json` and survives restarts; it is separate from AWS. Feedback email is unavailable locally. For music import, set `YOUTUBE_API_KEY` and/or `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in an uncommitted `.env` file, then restart `pnpm dev`. Alternatively, `BINGO_API_URL=https://your-dev-cloudfront-domain pnpm dev:remote` proxies to a deployed backend.

For testing from another device on your Wi-Fi, leave `pnpm dev` running and start a LAN frontend with `BINGO_VITE_CACHE=node_modules/.vite-lan pnpm exec vite --host 0.0.0.0 --port 3001 --strictPort`. Open your Mac's IP at port 3001; allow that port through any local firewall.

The local API and frontend ports default to 8787 and 3000. Set `BINGO_LOCAL_API_PORT` and `BINGO_LOCAL_FRONTEND_PORT` to use different ports. `BINGO_LOCAL_DATA` selects a separate local data file.

For embedded YouTube music, open the organizer on `http://localhost:3000` rather than `127.0.0.1`. YouTube may show “Video unavailable” for music embedded on an IP address. In development, YouTube organizer links on `127.0.0.1` automatically switch to `localhost` with the same game and draws. Browser storage is separate for each hostname.

LAN HTTP does not expose the modern clipboard API. Sharing buttons use a user-initiated legacy copy command when that API is unavailable. If copying is denied or unsupported, the exact sharing URL is displayed in a selectable field; it may differ from the organizer URL in the address bar.

## Playing

Create a numbers, custom-options, YouTube, or Spotify game. Cards are deterministic from the game ID and card number. The minimum option pool is 150% of the card's squares. The organizer can change winning patterns at any time without clearing draws. You can list player names when creating a game and share either the group page or each numbered card link. The group page and cards are public to anyone with their links, including the player names. The organizer is responsible for not assigning a card to multiple players.

The organizer has **Game setup** for sharing and card links, and **Live game** for draws, winning patterns, and compact online-player status. Select one winning pattern: 1 through size-minus-1 complete rows or columns, or a full card. For example, "2 rows or columns" requires two complete rows or two complete columns, not one of each. Existing rules remain active until you select a new pattern. Potential winners appear first in the online list; expand a player to see their card with markings inferred from draws, not their private manual marks.

The organizer can reset a game for a new round. Reset clears draw history and player marks, while preserving the game, card layouts, names, links, and winning patterns. Active cards update on their next successful refresh (normally within 10 seconds); offline or background cards update when refreshed or reactivated. Old marks on a device are ignored after a reset.

The secret fragment in the organizer URL is a capability: anyone with it can control the game. It is not sent to the server except in the organizer authorization header. Bookmark it; the browser also stores a local list of created games, but clearing browser data or losing the link removes access. There is no account-based recovery. Player marks are stored only on their own device, and a shared card may be opened by anyone with its link.

Use the trash button next to a recent game to remove it from this device's list after confirmation. This does not delete the game or invalidate links; reopening its organizer link adds it to the list again.

Completing a row, column, or card with personal marks triggers a small celebration, not an official win announcement. Animations respect the device's reduced-motion preference.

Each card sends a heartbeat every 10 seconds. A card is considered offline after 25 seconds without one. A game expires after 365 days without a draw or player heartbeat. DynamoDB TTL deletion is asynchronous; point-in-time backups and logs may persist beyond that interval. Feedback emails remain in the recipient's mailbox.

## Quiz

Choose **Bingo** or **Quiz** on the homepage to open the corresponding creation page. For a quiz, add and reorder up to 50 steps, including questions, title slides, and scoreboards. New questions show a scoreboard afterwards by default; turn this off per question if desired. The last question never has a scoreboard, even when title slides follow it. Existing quizzes keep their other scoreboard placement. Each question has four answers, one correct answer, and a 5–300 second limit (30 seconds by default). You can edit the quiz while it is in the lobby; once started its steps are locked.

Open the quizmaster link to control the game, and open the separate big-screen link on a shared display. Players join at the short `/q/` link with a name on their own phones. The lobby shows players whose devices have checked in within the last 25 seconds. Up to 100 players can join. A player joining during a question can answer it; an unanswered player who goes offline stops holding up the question after 25 seconds.

Questions begin after a three-second countdown. They end at the time limit or as soon as all eligible online players have answered. The big screen shows the answer distribution first; the quizmaster then reveals the correct answer and advances. The quizmaster always sees the scoreboard and can expand the upcoming steps and full rankings. A correct answer earns up to 1000 points, decreasing linearly with server-measured answer time; an incorrect answer earns zero. In **Count correct answers** mode, each correct answer earns one point regardless of speed, but the question time limit still applies.

On scoreboard slides, previous standings remain visible for one second before scores and positions animate to the current standings over 1.5 seconds. A crown highlights the current leader. The first scoreboard starts at zero; newly joined players have no previous rank. Players see the top five and their own position, or the top three at the end. On the big screen, the final podium starts empty, then players jump up from behind it in third, second and first place order, with fireworks continuing for the winner until the screen is closed or the quiz is reset. Reduced-motion settings skip the animation. The quizmaster can reset the quiz to its lobby: scores, answers, progress, and scoreboard history are cleared, while players, quiz content, and links remain available.

The quizmaster link contains a secret capability: anyone with it can control or edit the quiz. Bookmark it. Created quizzes also appear in this browser's recent games; clearing browser data removes that shortcut. Player sessions are stored on their devices so they can reconnect. Names, scores, and the player link are visible to participants; don't use sensitive names. Correct answers and future steps are not sent to players before they are revealed. Critters avatars are generated locally with DiceBear (CC0), without sending names to an avatar service.

Quiz updates use API Gateway WebSockets and Lambda, with DynamoDB as the authoritative store. Clients reconnect and refresh state after interruptions and periodically reconcile over HTTP. The server enforces the deadline and score; if nobody is connected, a timed-out question is finalized on the next request. Local development uses a local WebSocket server and the same persistent local store. Quizzes expire after 365 days without activity, subject to asynchronous DynamoDB TTL deletion and the same backup and log retention caveats as bingo.

## Music and external services

Music bingo detects YouTube, YouTube Music or Spotify automatically from the pasted playlist URL. If labels repeat, the app lists each repeated label and its positions before changing anything. Select a song number to edit or remove that entry, or change the original playlist and import it again. **Auto-fix labels** keeps every song in order and numbers repeated labels, for example **Song**, **Song (2)** and **Song (3)**.

Expand **Imported songs** to edit labels or remove songs. Labels must be nonempty and unique, and enough songs must remain for the selected card size. Manual draw corrections can be filtered by text; selecting an option clears the filter.

For YouTube and YouTube Music, use **Play next song** or **Play random song** in the organizer's **Live game**. Both pick from undrawn entries only. The embedded player records the draw after the first second of playback. If playback stalls at 0:00, choose **Retry without autoplay** and press play in the video. Pause or replay without drawing twice, and choose the next song when ready. If a video cannot play in the app, use **Open song on YouTube** and **Mark this song** when it plays, or **Skip to next song** to leave it undrawn until the other songs have had a turn. **Stop** or switching to **Game setup** stops playback and makes skipped songs eligible again.

Play Spotify externally with shuffle off and keep the playlist unchanged, skipping any songs removed from bingo. **Mark next song** draws the first undrawn remaining entry in order. Original Spotify metadata remains stored with its song even if the bingo label is edited.

YouTube import requires a public playlist with at most 150 available videos, and a YouTube Data API v3 key. Create a Google Cloud project, enable the YouTube Data API v3, and create an API key restricted to that API. Store the key as a **SecureString** in AWS Systems Manager Parameter Store at `/bingoflamingo/dev/youtube-api-key` and/or `/bingoflamingo/prod/youtube-api-key`, in `eu-west-1`. Never commit the key. Lambda uses the default AWS-managed key for decryption. YouTube quotas and regional availability apply.

Spotify import retrieves song titles and all artists using server-side client credentials, without controlling or streaming playback. The playlist must be accessible to the app, contain only songs (no missing tracks, local files or podcasts), and contain enough songs for the chosen size, up to 150. Playlists changed during import must be imported again. The imported metadata is a snapshot, not a live sync. Spotify access rules and quotas still apply; use the API only with appropriate permission.

For AWS, store the Spotify client ID and secret as separate **SecureString** parameters at `/bingoflamingo/{stage}/spotify-client-id` and `/bingoflamingo/{stage}/spotify-client-secret` (`stage` is `dev` or `prod`), in `eu-west-1`. They are read only by Lambda and never included in frontend assets, API responses, or game records.

Feedback uses the existing verified SES identity `hello@huskey.nl`. The optional donation link is hidden until `VITE_DONATION_URL` is set at build time or `DONATION_URL` is configured as a GitHub environment variable.

## Deployment

The CDK deploys dev and prod separately in `eu-west-1`: private S3 behind CloudFront, HTTP API and Node.js 26 Lambda, on-demand DynamoDB with TTL, and SES permissions. The account must already be CDK-bootstrapped. Deploy manually after building:

```sh
AWS_PROFILE=huskey pnpm exec cdk deploy BingoFlamingo-dev -c stage=dev
AWS_PROFILE=huskey pnpm exec cdk deploy BingoFlamingo-prod -c stage=prod -c domain=bingoflamingo.app -c hostedZoneId=Z01136902EFHBAEL9GDVE
```

CloudFront URLs are stack outputs. Production uses `bingoflamingo.app`; always include its domain and hosted zone context when deploying it, or CDK will remove the custom domain. The certificate stack is deployed as a dependency in `us-east-1` and validated in Route 53. Bootstrap `us-east-1` first if necessary.

The GitHub OIDC provider must already exist in the account. Deploy the role stack once with `AWS_PROFILE=huskey pnpm exec cdk deploy -c ciSetup=true`. Set the resulting role ARN as the `AWS_ROLE_ARN` variable in each GitHub environment (`dev` and `prod`). Configure any desired production approvals in GitHub. The workflow checks builds, types, lint, formatting, tests, and CDK synthesis. Pushes to `main` deploy dev; production deployment is manually dispatched. Roles assume the standard CDK bootstrap roles and are restricted to this repository's matching GitHub environment.

The trust policy uses GitHub's immutable OIDC subject, including this owner and repository's numeric IDs. If the repository is transferred, recreated, or its OIDC subject customization changes, check `gh api repos/RikClaessens/bingoflamingo/actions/oidc/customization/sub` and update and redeploy the role stack to match.
