"""The versions that need no restart (D-202, D-203; the contract: docs/ACTUALIZARE-INTEGRARE.md §5).

A version that changes only the dashboard (new cards, aspects, repairs on the screens) works as soon as its files are on
the disk: the screens load the package's file, and the code in Home Assistant's memory stays the same. The package says
which code it carries in ``frontend/build-info.json`` ("code": a fingerprint of everything Home Assistant keeps in
memory, tools/package.mjs codeOf) and its release notes say it too, in their block. So "light" is one comparison: that
fingerprint is the one of the code running. Nothing is computed here.

- What the disk holds is read when our update entity changes and before every answer of ``wall_dashboard/update/status``
  (async_look). A light version there, whoever installed it, needs no restart: the provider's "restart required" is taken
  back, the licence judges the new build, and the version is kept for the dashboard's "You have 2 new cards".
- "New cards arrive by themselves", off until an administrator turns it on: once a night the version Home Assistant
  offers is installed with Home Assistant's own ``update.install``, if it is light and the licence covers it. Any other
  version waits to be asked for, as before.

Only in the sale edition (__init__.py): the public repository holds only its package. Never asks the internet: the
provider (the Marketplace, HACS) knows the versions and downloads them.
"""

from __future__ import annotations

import asyncio
import base64
from collections.abc import Mapping
import json
import logging
import re
import time
from typing import Any

from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import CoreState, Event, HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.storage import Store

from . import panel, updates
from .const import DATA_RUNNING_CODE, DOMAIN, LIGHT_NIGHT, LIGHT_NIGHTS
from .models import WallDashboardData

_LOGGER = logging.getLogger(__name__)

STORE_KEY = f"{DOMAIN}.updates"
STORE_VERSION = 1

_CODE_RE = re.compile(r"[0-9a-f]{64}")
# one block of notes, on one line of a release's body (tools/release-notes.mjs), as the dashboard finds it
_BLOCK_RE = re.compile(r"<!--[ \t]*nucleum-hub:notes[ \t]+v1[ \t]+([A-Za-z0-9_-]+)[ \t]*-->")
MAX_B64 = 65536
MAX_LANGUAGES, MAX_NOTES, MAX_NOTE = 20, 8, 300


# --- pure ---------------------------------------------------------------------------------------------------------
def code_of(info: Any) -> str | None:
    """The fingerprint of a package's code, from its build-info.json or its block of notes, or None without one."""
    value = info.get("code") if isinstance(info, Mapping) else None
    return value if isinstance(value, str) and _CODE_RE.fullmatch(value) else None


def _same(a: Any, b: Any) -> bool:
    """The same version, however it is written ("1.1" and "1.1.0")."""
    key = updates.version_key(a)
    return key is not None and key == updates.version_key(b)


def notes_of(raw: Any) -> dict[str, list[str]]:
    """A block's notes, {language: [a line, ...]}, within limits; the dashboard shows them as text."""
    if not isinstance(raw, Mapping):
        return {}
    out: dict[str, list[str]] = {}
    for language, lines in raw.items():
        if len(out) < MAX_LANGUAGES and isinstance(language, str) and len(language) <= 8 and isinstance(lines, list):
            kept = [line[:MAX_NOTE] for line in lines if isinstance(line, str) and line.strip()][:MAX_NOTES]
            if kept:
                out[language] = kept
    return out


def block_of(text: Any, version: Any) -> dict[str, Any] | None:
    """The block of exactly that version in the release notes' text: {"version", "released", "lts", "code", "notes"}, or
    None (no block of it, one that cannot be read, or one without a code: a version from before the fingerprint)."""
    if not isinstance(text, str):
        return None
    for match in _BLOCK_RE.finditer(text):
        raw = match.group(1)
        if len(raw) > MAX_B64:
            continue
        try:
            block = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)).decode("utf-8"))
        except (ValueError, RecursionError):  # not base64, not UTF-8, not JSON
            continue
        candidate = updates.candidate_of(block)
        if candidate is None or not _same(candidate["version"], version):
            continue
        code = code_of(block)
        return None if code is None else {**candidate, "code": code, "notes": notes_of(block.get("notes"))}
    return None


def last_of(raw: Any) -> dict[str, Any] | None:
    """The last light version as the store holds it, or None when it is not one."""
    if not isinstance(raw, Mapping):
        return None
    version, before, at = updates.plain_version(raw.get("version")), updates.plain_version(raw.get("from")), raw.get("at")
    if version is None or before is None or isinstance(at, bool) or not isinstance(at, (int, float)):
        return None
    seen = raw.get("seen") is not False
    return {"version": version, "from": before, "at": int(at), "auto": raw.get("auto") is True, "seen": seen,
            "notes": {} if seen else notes_of(raw.get("notes"))}


# --- in Home Assistant -------------------------------------------------------------------------------------------
class LightUpdates:
    """What the disk holds against what runs, and the night's install."""

    def __init__(self, hass: HomeAssistant, data: WallDashboardData, build_info: Any) -> None:
        self.hass = hass
        self.data = data
        self.store: Store = Store(hass, STORE_VERSION, STORE_KEY)
        self.disk = code_of(build_info)
        self.running: str | None = hass.data.get(DATA_RUNNING_CODE)  # __init__.py, at the first setup of this run
        self.version = updates.plain_version(build_info.get("version")) if isinstance(build_info, Mapping) else None
        self.on = False
        self.failed: dict[str, Any] | None = None  # {"version", "nights"}: the night's install that did not work
        self.last: dict[str, Any] | None = None
        self._ours: dict[str, Any] | None = None  # the block of the version this installs, while it does
        self._lock = asyncio.Lock()
        self._unsub: list[Any] = []

    async def async_start(self) -> None:
        try:
            stored = await self.store.async_load()
        except Exception:  # noqa: BLE001 (a store that cannot be read: off, as before the setting)
            _LOGGER.exception("What the updates remember could not be read; the setting starts off")
            stored = None
        if isinstance(stored, Mapping):
            self.on = stored.get("on") is True
            self.last = last_of(stored.get("last"))
            failed = stored.get("failed")
            if isinstance(failed, Mapping) and updates.plain_version(failed.get("version")) \
                    and isinstance(failed.get("nights"), int):
                self.failed = {"version": failed["version"], "nights": failed["nights"]}
        self._unsub.append(self.hass.bus.async_listen(EVENT_STATE_CHANGED, self._changed))
        hour, minute = LIGHT_NIGHT
        self._unsub.append(async_track_time_change(self.hass, self.async_night, hour=hour, minute=minute, second=0))

    async def async_stop(self) -> None:
        while self._unsub:
            self._unsub.pop()()

    # --- what the dashboard is told -------------------------------------------------------------------------------
    @property
    def code(self) -> str | None:
        """The code running, while it is the one on the disk too: then a version with the same one needs no restart, and
        nothing waits for one. None when another waits there, or without a fingerprint."""
        return self.running if self.running is not None and self.disk == self.running else None

    @property
    def waits(self) -> bool:
        """Another code waits on the disk for Home Assistant's restart (told to the screens: that version's file is not
        for them yet, panel.py). False without a fingerprint of what runs: nothing is known then."""
        return self.running is not None and self.disk != self.running

    def said(self) -> dict[str, Any]:
        """The status answer's ``auto``."""
        return {"on": self.on, "failed": self.failed["version"] if self.failed else None,
                "last": dict(self.last) if self.last else None}

    @callback
    def set(self, on: bool | None = None, seen: Any = None) -> dict[str, Any]:
        """``wall_dashboard/update/auto``: the setting, and a version an administrator has seen."""
        if on is not None and on != self.on:
            self.on = on
            self.failed = None  # turned on again: tried again
        if self.last and seen is not None and updates.plain_version(seen) == self.last["version"]:
            self.last = {**self.last, "seen": True, "notes": {}}
        self._save()
        return self.said()

    # --- what is on the disk --------------------------------------------------------------------------------------
    @callback
    def _changed(self, event: Event) -> None:
        entity_id = event.data.get("entity_id")
        if isinstance(entity_id, str) and entity_id.startswith("update.") \
                and entity_id == updates.find_entity(self.hass)[1] and not self._installing():
            self.hass.async_create_task(self.async_look(), "wall_dashboard light update")

    def _installing(self) -> bool:
        """An install under way: the files on the disk are half replaced."""
        entity_id = updates.find_entity(self.hass)[1]
        state = self.hass.states.get(entity_id) if entity_id else None
        return state is not None and updates.progress_of(state.attributes)[0]

    async def async_look(self) -> None:
        """What the disk holds now. A light version there works already: nothing waits for a restart."""
        async with self._lock:
            if self._installing():
                return
            info = await self.hass.async_add_executor_job(panel.read_build_info, panel.FRONTEND)
            if info is None or self._installing():
                return
            self.disk = code_of(info)
            if self.code is None:
                return
            self._no_restart()
            version = updates.plain_version(info.get("version"))
            if version is None or version == self.version:
                return
            before, self.version = self.version, version
            ours = self._ours if self._ours and _same(self._ours["version"], version) else None
            unseen = self.last if self.last and not self.last["seen"] and self.last["version"] == before else None
            self.last = {"version": version, "from": unseen["from"] if unseen else before or version, "at": int(self._now()),
                         "auto": ours is not None, "seen": ours is None, "notes": ours["notes"] if ours else {}}
            self.failed = None
            self._save()
            if self.data.licence is not None:
                self.data.licence.set_build(info)

    @callback
    def _no_restart(self) -> None:
        """Tell the provider that nothing waits for a restart: it says one is needed after every update of an integration,
        and until Home Assistant restarts it would give no notes for the next version. Another integration's own things:
        our repository's only, and whatever is not as expected stays as it is."""
        try:
            for ref in updates.restart_refs(self.hass):
                for provider in updates.UPDATE_PROVIDERS:
                    ir.async_delete_issue(self.hass, provider, updates.RESTART_ISSUE_PREFIX + ref)
            entity = self._entity()
            repository = getattr(entity, "repository", None)
            if getattr(repository, "pending_restart", None) is True:
                repository.pending_restart = False
                entity.async_write_ha_state()
        except Exception:  # noqa: BLE001 (the version works all the same; Home Assistant only shows a restart it does not need)
            _LOGGER.debug("The provider still says a restart is needed", exc_info=True)

    def _entity(self) -> Any:
        """The provider's update entity itself, found as Home Assistant's own update commands find it, or None."""
        entity_id = updates.find_entity(self.hass)[1]
        component = self.hass.data.get(updates.UPDATE_DOMAIN)
        return component.get_entity(entity_id) if entity_id and component is not None else None

    # --- the night ------------------------------------------------------------------------------------------------
    async def async_night(self, _now: Any = None) -> None:
        """Install the version offered, if the setting is on, it is light and the licence covers it."""
        if not self.on or getattr(self.hass, "state", None) != CoreState.running:
            return
        await self.async_look()
        status = updates.async_status(self.hass, self.data)
        version = status["latest"]
        nights = self.failed["nights"] if self.failed and _same(self.failed["version"], version) else 0
        if not status["available"] or status["in_progress"] or self.code is None or nights >= LIGHT_NIGHTS:
            return
        block = await self._async_block(version)
        if block is None or block["code"] != self.code \
                or updates.async_status(self.hass, self.data, block)["covered"] is not True:
            return
        call = {"entity_id": status["entity_id"]}
        if status["supports_version"]:
            call["version"] = status["latest_raw"]  # exactly the version judged, not one published meanwhile
        self._ours = block
        try:
            await self.hass.services.async_call(updates.UPDATE_DOMAIN, "install", call, blocking=True)
            await self.async_look()
        except Exception as err:  # noqa: BLE001 (whatever the provider refuses: the version stays offered)
            _LOGGER.warning("Nucleum Hub %s could not be installed by itself: %s", version, err)
        finally:
            self._ours = None
        if _same(self.version, version):
            return
        self.failed = {"version": version, "nights": nights + 1}
        self._save()

    async def _async_block(self, version: str) -> dict[str, Any] | None:
        """The notes' block of that version, from the release notes the provider gives Home Assistant."""
        try:
            return block_of(await self._entity().async_release_notes(), version)
        except Exception:  # noqa: BLE001 (no entity, no notes, the provider's own error: the version is asked for, as before)
            _LOGGER.debug("The release notes could not be read", exc_info=True)
            return None

    # --- helpers --------------------------------------------------------------------------------------------------
    def _now(self) -> float:
        clock = getattr(self.hass, "clock", None)
        return float(clock()) if callable(clock) else time.time()

    def _save(self) -> None:
        self.store.async_delay_save(lambda: {"on": self.on, "failed": self.failed, "last": self.last}, 1.0)
