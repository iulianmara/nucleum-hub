"""Constants of the Nucleum Hub integration (domain ``wall_dashboard``).

Kept free of Home Assistant imports, so the tests in ``integration/tests`` can load it with the
standard library only. The contracts with the dashboard: ``docs/ARTWORK-INTEGRARE.md`` (artwork)
and ``docs/PACHET.md`` (the package: the panel, its loader and the dashboard's file).
"""

from __future__ import annotations

from typing import Final

# The domain stays ``wall_dashboard`` (plan §5.8): the product name lives only in texts (manifest ``name``, config
# flow), so a change of name never touches an installation. NAME is also the entry's first title, and the sidebar
# shows the entry's title: renamed in Settings › Devices & services, the sidebar follows (__init__.py). In HACS the
# integration is listed as "Nucleum Hub Dashboard" (hacs.json); everywhere else it is "Nucleum Hub" (the owner, 23.10).
DOMAIN: Final = "wall_dashboard"
NAME: Final = "Nucleum Hub"

# --- Artwork (D-050): the first feature -------------------------------------------------------
# The WebSocket command the dashboard asks once per connection (4 s timeout on its side).
WS_ARTWORK_INFO: Final = f"{DOMAIN}/artwork/info"

# The two authenticated views (the dashboard loads them as <img> through auth/sign_path).
URL_ARTWORK_PLAYER: Final = f"/api/{DOMAIN}/artwork/player/{{entity_id}}"
URL_ARTWORK_URL: Final = f"/api/{DOMAIN}/artwork/url"

# Response headers of a converted picture, and of every refusal.
CACHE_OK: Final = "private, max-age=86400"
CACHE_ERROR: Final = "no-store"

# The longest query values the views accept (anything longer is a 400).
MAX_URL_PARAM: Final = 4096
MAX_V_PARAM: Final = 256

# How many conversions may run in the executor at once (the rest wait their turn).
CONVERT_CONCURRENCY: Final = 2

# A refusal (404 / 415 / 502) is remembered this long for the same picture, so several tablets
# asking for a dead address at once do not each wait for the 10 s timeout.
FAILURE_TTL: Final = 60.0

# Registered once per Home Assistant run (views cannot be removed from aiohttp's router; after an
# unload they answer as if the integration were not there).
DATA_REGISTERED: Final = f"{DOMAIN}_registered"

# --- The dashboard as a sidebar panel (D-051): one package to install --------------------------
# The panel: Home Assistant's own sidebar entry, on every screen, for every user.
PANEL_URL_PATH: Final = "nucleum-hub"
PANEL_COMPONENT: Final = "nucleum-hub-panel"  # the custom element of frontend/panel.js
PANEL_TITLE: Final = NAME  # the sidebar's title until the entry has its own
PANEL_ICON: Final = "mdi:tablet-dashboard"  # neutral: no Home Assistant or third-party mark
# The same dashboard as a Lovelace dashboard too (D-087, dashboard.py): the kiosk apps list only those. Hidden from the
# sidebar; its one card is frontend/panel.js's.
DASHBOARD_URL_PATH: Final = "nucleum-hub-dashboard"
CARD_TYPE: Final = "custom:nucleum-hub-card"

# What the package carries next to the code (integration/custom_components/wall_dashboard/frontend).
# panel.js is committed; the other three are put there by tools/package.mjs (frontend/README.txt).
FRONTEND_DIR_NAME: Final = "frontend"
FRONTEND_PANEL_JS: Final = "panel.js"
FRONTEND_HTML: Final = "wall-dashboard.html"
FRONTEND_BUILD_INFO: Final = "build-info.json"
FRONTEND_WEATHER: Final = "wall-dashboard-weather"
# hls.js 1.7.3 (Apache-2.0, its licence beside it), committed: the cameras' live image where Home Assistant gives HLS and the
# browser has no HLS of its own (Chrome, Android WebView, Fully Kiosk; D-106). The dashboard loads it only when a camera opens.
FRONTEND_VENDOR: Final = "vendor"

# Public static paths: they hold nothing secret (the loader, landscape pictures). The dashboard's
# relative "wall-dashboard-weather/" resolves here through the <base href> the loader sets.
STATIC_PREFIX: Final = "/nucleum_hub"
URL_PANEL_JS: Final = f"{STATIC_PREFIX}/{FRONTEND_PANEL_JS}"
URL_WEATHER: Final = f"{STATIC_PREFIX}/{FRONTEND_WEATHER}"
URL_VENDOR: Final = f"{STATIC_PREFIX}/{FRONTEND_VENDOR}"

# The dashboard itself and what is installed: only to a signed-in user (the loader sends its token).
URL_APP: Final = f"/api/{DOMAIN}/app"
URL_INFO: Final = f"/api/{DOMAIN}/info"
CACHE_APP: Final = "no-store"
# The sha256 of the file the dashboard's view served, sent with it; /info gives the one it serves now ("file"), so a
# screen left open after an update knows it runs an older file (D-054: "New version: reload").
HEADER_SHA256: Final = "X-Nucleum-Hub-Sha256"

# --- The licence's root keys (plan §4.4, §6.9; T9 A: a main root and a backup, kept apart) ------------------
# The public keys the licence trusts (licence/verifier.py): each certifies the server's online keys, which sign
# the tokens. Only the sale edition reads them (D-037); in the owner's package nothing does. The owner's two roots,
# the main one and the backup, made with `node tools/keys.mjs root` on 23.10.2026 (their private halves stay with him,
# encrypted). Never a TEST- key of server/lib/token-vectors.json (their seeds are public): the tests check it, and the
# verifier drops one.
LICENCE_ROOTS: Final[tuple[dict[str, str], ...]] = (
    {"kid": "root-CjTzEWcQFaTnYOh8", "pub": "SKWP7MiGjCGoGzhsviu1gZ3Bw9yCAz8j__NlPM_drIY"},   # main
    {"kid": "root-C8ItVqKwcXrmBN-c", "pub": "9P2x5IO9z1Pf5DExe47ymiZ9XMZHdTJLfnAmCfr7u3g"},   # backup
)
# Online keys known to be stolen, by kid: a token or a statement one of them signed is refused (key_revoked) even
# inside its 90 days. A new build carries the list (plan §6.9, the runbook for a leaked key).
LICENCE_REVOKED_KIDS: Final[tuple[str, ...]] = ()

# --- The licence's place outside its folder (D-067: the integration judges, the dashboard is told) ----------------
# The dashboard's edition that carries the licence (frontend/build-info.json "edition", tools/editions.mjs): only then
# does setup start licence/ (D-037), after the panel.
EDITION_SALE: Final = "sale"
# The state, asked once: {"type": "wall_dashboard/licence", "language"?: "ro", "refresh"?: true (an admin's settings
# opened)}. And the same state pushed at every change: {"type": "wall_dashboard/licence/subscribe", "language"?}.
# Any signed-in user may ask (every screen shows the activation screen, D-065). Registered in the sale edition only.
WS_LICENCE: Final = f"{DOMAIN}/licence"
WS_LICENCE_SUBSCRIBE: Final = f"{DOMAIN}/licence/subscribe"
# "Start the free trial" on the activation screen (D-090): {"type": "wall_dashboard/licence/trial"}, from a Home
# Assistant admin only (any other user gets the WebSocket error "unauthorized"). The answer: {"ok": true}, or
# {"ok": false, "error": <code>, "minutes": <a number for rate_limited, else null>} (websocket.py TRIAL_ERRORS).
WS_LICENCE_TRIAL: Final = f"{DOMAIN}/licence/trial"
# Sent on Home Assistant's dispatcher when the state changed; the subscriptions survive a reload of the entry.
SIGNAL_LICENCE: Final = f"{DOMAIN}_licence"
DATA_LICENCE_REGISTERED: Final = f"{DOMAIN}_licence_registered"
# The sale edition's entry data, from the moment its licence starts until it unloads: the commands read it there, not
# through the entry's state, which Home Assistant sets to loaded only after setup, when the start was already told.
DATA_LICENCE_ENTRY: Final = f"{DOMAIN}_licence_entry"

# --- A new version (D-103; the contract: docs/ACTUALIZARE-INTEGRARE.md) ------------------------------------------
# Nucleum Hub is installed from our public repository github.com/iulianmara/nucleum-hub, a custom repository of HACS
# (Home Assistant 2026.11 and later: of the Marketplace, HACS built in). Its update entity is the one whose registry
# entry has the provider's platform and this unique_id, GitHub's id of the repository; its entity_id may be anything.
UPDATE_REPOSITORY_ID: Final = "1431103586"
# The providers, in the order they are looked for: the Marketplace (Home Assistant 2026.11 and later, which migrates a
# HACS installation, entity and all), then HACS (2.0.5 and earlier). Each is also the domain of its repair issues.
UPDATE_PROVIDERS: Final = ("marketplace", "hacs")
# The update's state for the dashboard's notice and the loader's look, from a Home Assistant admin only (contract v2):
# {"type": "wall_dashboard/update/status", "candidate"?: null | {"version", "released", "lts"}, "claim_refresh"?: bool}
# (websocket.py, updates.py).
WS_UPDATE_STATUS: Final = f"{DOMAIN}/update/status"
# The versions that need no restart (D-202, D-203; light_updates.py): the setting "New cards arrive by themselves" and the
# version an administrator has seen, {"type": "wall_dashboard/update/auto", "on"?: bool, "seen"?: "1.1.4"}, admin only
WS_UPDATE_AUTO: Final = f"{DOMAIN}/update/auto"
# the fingerprint of the code this run of Home Assistant started with (frontend/build-info.json "code")
DATA_RUNNING_CODE: Final = f"{DOMAIN}_running_code"
# the night's install: at 03:12, Home Assistant's time (the hour and the minute), at most this many nights for a version
LIGHT_NIGHT: Final = (3, 12)
LIGHT_NIGHTS: Final = 3
# The Lists (D-104, lists.py): the history, the removed items and the suggestions; a removed item brought back
WS_LISTS_INFO: Final = f"{DOMAIN}/lists/info"
WS_LISTS_RESTORE: Final = f"{DOMAIN}/lists/restore"
WS_LISTS_PIN: Final = f"{DOMAIN}/lists/pin"
WS_LISTS_SNOOZE: Final = f"{DOMAIN}/lists/snooze"
# the heating stopped from a window's notification (D-146, heat_resume.py): handed over, and forgotten when turned on
WS_HEAT_PAUSE: Final = f"{DOMAIN}/heat/pause"
WS_HEAT_RESUME: Final = f"{DOMAIN}/heat/resume"
# the Lists' notifications (D-111, notify_lists.py): a person's choices (another member's for an admin), a test, a
# moment told by a screen (going shopping, done, a ping)
WS_NOTIFY_PREFS: Final = f"{DOMAIN}/notify/prefs"
WS_NOTIFY_TEST: Final = f"{DOMAIN}/notify/test"
WS_NOTIFY_SEND: Final = f"{DOMAIN}/notify/send"
WS_PLACES = "wall_dashboard/places"
# Music Assistant through Home Assistant's own Music Assistant integration (D-178, P2-6; ma_bridge.py)
WS_MA: Final = f"{DOMAIN}/ma"
# the configuration of every screen (D-178, P3-6; config_store.py)
WS_CONFIG_READ: Final = f"{DOMAIN}/config/read"
WS_CONFIG_WRITE: Final = f"{DOMAIN}/config/write"
WS_MA_INFO: Final = f"{DOMAIN}/ma/info"
WS_MA_SUBSCRIBE: Final = f"{DOMAIN}/ma/subscribe"
# the places' map (D-116, tiles.py): an OpenStreetMap tile, fetched and kept by the integration
WS_MAP_TILE: Final = f"{DOMAIN}/map/tile"
# our pictures of the cameras without recordings (D-106, camera_photos.py)
WS_CAMERA_PHOTOS: Final = f"{DOMAIN}/camera/photos"
WS_CAMERA_PHOTOS_SETTINGS: Final = f"{DOMAIN}/camera/photos/settings"
URL_CAMERA_PHOTO: Final = "/api/wall_dashboard/camera_photo/{photo_id}"
# The provider's refresh of our repository, claimed through the status (claim_refresh, refresh_claimed): once a day per
# Home Assistant run, whichever browser or device asks first; sooner, an hour after the last claim and at most
# UPDATE_REFRESH_EARLY_MAX times a run, while the update entity is unavailable (the Marketplace marks a repository it
# could not reach that way until its next refresh). The claim is kept in hass.data under DATA_UPDATE_REFRESH, so a
# reload of the entry keeps it and a restart of Home Assistant starts afresh. Seconds of a monotonic clock.
DATA_UPDATE_REFRESH: Final = f"{DOMAIN}_update_refresh"
UPDATE_REFRESH_EVERY: Final = 24 * 60 * 60.0
UPDATE_REFRESH_EARLY_AFTER: Final = 60 * 60.0
UPDATE_REFRESH_EARLY_MAX: Final = 6

# the idle screen's pictures (D-126, photos.py): the free pictures of the chosen themes; the house's albums, a photo sent in
# pieces, the QR code's link
WS_PHOTOS_FEED: Final = f"{DOMAIN}/photos/feed"
# what the kept free pictures take, and their removal (D-150): a Home Assistant admin only
WS_PHOTOS_STORAGE: Final = f"{DOMAIN}/photos/storage"
WS_PHOTOS_CLEAR: Final = f"{DOMAIN}/photos/clear"
WS_PHOTOS_REFRESH: Final = f"{DOMAIN}/photos/refresh"
WS_PHOTOS_PREFETCH: Final = f"{DOMAIN}/photos/prefetch"
WS_ALBUM_LIST: Final = f"{DOMAIN}/album/list"
WS_ALBUM_PHOTOS: Final = f"{DOMAIN}/album/photos"
WS_ALBUM_CREATE: Final = f"{DOMAIN}/album/create"
WS_ALBUM_REMOVE: Final = f"{DOMAIN}/album/remove"
WS_ALBUM_UPLOAD: Final = f"{DOMAIN}/album/upload"
WS_ALBUM_LINK: Final = f"{DOMAIN}/album/link"

# --- Later features, not built yet (plan §4.2, §6.3, Anexa G) --------------------------------
# WS_FEEDBACK_INFO = f"{DOMAIN}/feedback/info"      # docs/FEEDBACK-INTEGRARE.md
# WS_FEEDBACK_SEND = f"{DOMAIN}/feedback/send"
