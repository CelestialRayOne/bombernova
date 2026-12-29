# The rating server

Keeps everyone's Nova Rating for ranked play, so ratings can't be made up. The game itself never runs here: players'
PCs play each other over Steam, and this server only takes a result the PCs agree on. One small Node program with no
packages to install, and one SQLite file.

**Nothing is running yet.** Until the game is built with an address (`RATING_URL` in `electron/rating.cts`), RANKED shows
"OPENS AT RELEASE".

## How it decides

- Players prove who they are with a Steam ticket, which the server checks with Steam.
- A match counts once every player's PC has said it is in it, with the same list of players (within 60 s).
- Each PC says it is still there every 15 s. One not heard from for 60 s has left; so has one that says it leaves.
- The result counts when more than half of the PCs that gave one agree. One against one is nobody's word: the match
  doesn't count. One PC alone is believed only when the server itself stopped hearing all the others.
- Someone the server still hears can't be reported as having left. Keeping quiet about a loss doesn't avoid it: they are
  taken to have left once they go.
- What it can't stop: a changed game that plays better than a person could (seeing hidden things, perfect reactions), or
  a whole lobby of players who have arranged to agree on a made up result. The game lets nobody join a friend's ranked
  lobby, which makes the second hard, not impossible.

The rating rules themselves are in `src/net/rating.ts`, shared with the game.

## Trying it on one PC

    npm run server:dev                  (a server on this PC only; nothing is kept)
    npm run dev                         (the game)

Open two windows at `http://localhost:5190/?debug=1&name=ALICE&rating=http://127.0.0.1:8790` (another name in the
second), then PLAY > BATTLE > ONLINE PLAY > PLAY RANKED in both.

## At release

1. Rent a small server (the cheapest size of any provider will do) or an app host with a disk that is kept.
2. In Steamworks, make a **publisher Web API key** (Users & Permissions > Manage Groups). It stays on the server only.
3. Run it, from the project folder:

       docker build -f server/Dockerfile -t bombernova-rating .
       docker run -d --restart unless-stopped -p 127.0.0.1:8790:8790 -v ratings:/app/data \
         -e STEAM_WEB_API_KEY=... -e STEAM_APP_ID=... -e RATING_SECRET=... -e PROXIED=1 bombernova-rating

   `RATING_SECRET`: 32 or more random characters, kept the same between restarts.
4. Put https in front of it (Caddy or the host's own); the game refuses plain http. `PROXIED=1` only behind such a proxy.
5. Put its https address in `RATING_URL` in `electron/rating.cts`, and build the game.
6. Back up `ratings.db` daily. `GET /health` answers `{"ok":true}` for the host's uptime check.

| Setting | |
| --- | --- |
| `STEAM_WEB_API_KEY`, `STEAM_APP_ID`, `RATING_SECRET` | needed |
| `PORT` (8790), `HOST` (0.0.0.0), `RATING_DB` (data/ratings.db) | optional |
| `PROXIED=1` | behind an https proxy that adds `x-forwarded-for` |
| `RATING_DEV=1` | trying it out: anyone is anyone, only on this PC, nothing kept |
