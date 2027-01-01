"""Stateful stand-in for Google OAuth and the YouTube Data API. Counts what a real channel would show.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import re
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any
from urllib.parse import parse_qs

import httpx

CHANNEL_ID = "UCtest0000000000000000AA"
CLIENT_JSON = json.dumps(
    {"installed": {"client_id": "123-abc.apps.googleusercontent.com", "client_secret": "GOCSPX-testsecret0123"}}
)
REFRESH = "1//0testRefreshTokenABCDEFGHIJ"
UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos"
ALL_SCOPES = [f"https://www.googleapis.com/auth/{s}" for s in ("youtube.upload", "youtube.readonly", "youtube")]


class FakeYouTube:
    def __init__(self) -> None:
        self.channel = {"id": CHANNEL_ID, "title": "Kênh Thử", "customUrl": "@kenhthu"}
        self.scopes = ALL_SCOPES[:2]
        self.sessions: dict[str, dict[str, Any]] = {}
        self.videos: dict[str, dict[str, Any]] = {}
        self.calls: list[str] = []
        self.requests: list[httpx.Request] = []
        self.revoked: list[str] = []
        self.refresh_ok = True
        self.token_serial = 0
        self.process_after = 1
        self.accept_schedule = True
        self.now: Callable[[], datetime] = lambda: datetime.now(UTC)
        self.location = UPLOAD + "?uploadType=resumable&upload_id={id}"
        # (call name, action), one use each, consulted before the normal answer.
        self.faults: list[tuple[str, Callable[[httpx.Request], httpx.Response | None]]] = []

    # Faults

    def fail(self, call: str, status: int, reason: str = "", message: str = "boom", **headers: str) -> None:
        body = {"error": {"code": status, "message": message, "errors": [{"reason": reason}]}}
        self.faults.append((call, lambda _: httpx.Response(status, json=body, headers=headers)))

    def drop(self, call: str, exc: type[httpx.TransportError] = httpx.ReadTimeout, after: bool = False) -> None:
        """Lose the connection before the request is processed, or after (`after=True`)."""

        def action(request: httpx.Request) -> httpx.Response | None:
            if after:
                self._route(call, request)
            raise exc("dropped", request=request)

        self.faults.append((call, action))

    # Transport

    def _name(self, request: httpx.Request) -> str:
        host, path = request.url.host, request.url.path
        if host == "oauth2.googleapis.com":
            return path.strip("/")
        assert host == "www.googleapis.com"
        if path.startswith("/upload/"):
            if request.method == "POST":
                return "open"
            span = request.headers["content-range"]
            if span.startswith("bytes */"):
                return "probe"
            found = re.fullmatch(r"bytes \d+-(\d+)/(\d+)", span)
            assert found
            return "last_chunk" if int(found[1]) + 1 == int(found[2]) else "chunk"
        return f"{path.rsplit('/', 1)[-1]}.{'update' if request.method == 'PUT' else 'list'}"

    def __call__(self, request: httpx.Request) -> httpx.Response:
        request.read()
        name = self._name(request)
        self.calls.append(name)
        self.requests.append(request)
        for index, (call, action) in enumerate(self.faults):
            if call == name:
                del self.faults[index]
                if (response := action(request)) is not None:
                    return response
                break
        return self._route(name, request)

    def _route(self, name: str, request: httpx.Request) -> httpx.Response:
        if name not in {"token", "revoke"}:
            assert request.headers["authorization"].startswith("Bearer ya29.")
            assert "access_token" not in str(request.url)
        return getattr(self, "_" + name.replace(".", "_"))(request)

    # OAuth

    def _token(self, request: httpx.Request) -> httpx.Response:
        form = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
        if form["grant_type"] == "refresh_token" and not self.refresh_ok:
            return httpx.Response(400, json={"error": "invalid_grant"})
        self.token_serial += 1
        body = {
            "access_token": f"ya29.testAccess{self.token_serial:04d}",
            "expires_in": 3600,
            "scope": " ".join(self.scopes),
        }
        if form["grant_type"] == "authorization_code":
            assert len(form["code_verifier"]) >= 43
            assert form["redirect_uri"].startswith("http://127.0.0.1:")
            body["refresh_token"] = REFRESH
        return httpx.Response(200, json=body)

    def _revoke(self, request: httpx.Request) -> httpx.Response:
        self.revoked.append(parse_qs(request.content.decode())["token"][0])
        return httpx.Response(200)

    # Data API

    def _channels_list(self, _: httpx.Request) -> httpx.Response:
        snippet = {"title": self.channel["title"], "customUrl": self.channel["customUrl"], "thumbnails": {}}
        return httpx.Response(200, json={"items": [{"id": self.channel["id"], "snippet": snippet}]})

    def _open(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert request.url.params["part"].split(",") == list(body)
        # YouTube would publish the video if this were missing.
        assert body["status"]["privacyStatus"] in {"private", "unlisted", "public"}
        session_id = f"s{len(self.sessions)}"
        size = int(request.headers["x-upload-content-length"])
        params = dict(request.url.params)
        self.sessions[session_id] = {"body": body, "size": size, "bytes": 0, "video": None, "params": params}
        return httpx.Response(200, headers={"location": self.location.format(id=session_id)})

    def _session(self, request: httpx.Request) -> dict[str, Any] | None:
        return self.sessions.get(request.url.params["upload_id"])

    def _progress(self, session: dict[str, Any]) -> httpx.Response:
        if session["video"]:
            return httpx.Response(200, json={"id": session["video"], "status": {"uploadStatus": "uploaded"}})
        headers = {"range": f"bytes=0-{session['bytes'] - 1}"} if session["bytes"] else {}
        return httpx.Response(308, headers=headers)

    def _probe(self, request: httpx.Request) -> httpx.Response:
        session = self._session(request)
        return self._progress(session) if session else httpx.Response(404)

    def _chunk(self, request: httpx.Request) -> httpx.Response:
        session = self._session(request)
        if session is None:
            return httpx.Response(404)
        found = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", request.headers["content-range"])
        assert found
        first, last, size = map(int, found.groups())
        assert first == session["bytes"], "resumed at the wrong offset"
        assert size == session["size"]
        assert last - first + 1 == len(request.content)
        assert last + 1 == size or len(request.content) % (256 * 1024) == 0
        session["bytes"] = last + 1
        if session["bytes"] == size:
            video_id = f"vid{len(self.videos):08d}"
            body = session["body"]
            self.videos[video_id] = {
                "snippet": {**body["snippet"], "channelId": self.channel["id"]},
                "status": {**body["status"], "embeddable": True, "license": "youtube", "publicStatsViewable": True},
                "polls": 0,
                "paid": body.get("paidProductPlacementDetails"),
            }
            if not self.accept_schedule:
                self.videos[video_id]["status"].pop("publishAt", None)
            session["video"] = video_id
        return self._progress(session)

    _last_chunk = _chunk

    def _videos_list(self, request: httpx.Request) -> httpx.Response:
        video_id = request.url.params["id"]
        video = self.videos.get(video_id)
        if video is None:
            return httpx.Response(200, json={"items": []})
        status = video["status"]
        if status.get("publishAt") and datetime.fromisoformat(status["publishAt"]) <= self.now():
            del status["publishAt"]
            status["privacyStatus"] = "public"
        if "status" in request.url.params["part"]:
            video["polls"] += 1
        if "uploadStatus" not in status or status["uploadStatus"] == "uploaded":
            status["uploadStatus"] = "processed" if video["polls"] > self.process_after else "uploaded"
        shown = {k: v for k, v in status.items() if k != "containsSyntheticMedia"}
        item = {
            "id": video_id,
            "snippet": video["snippet"],
            "status": shown,
            "statistics": {"viewCount": "12", "likeCount": "3"},
        }
        return httpx.Response(200, json={"items": [item]})

    def _videos_update(self, request: httpx.Request) -> httpx.Response:
        if ALL_SCOPES[2] not in self.scopes:
            body = {"error": {"code": 403, "message": "scope", "errors": [{"reason": "insufficientPermissions"}]}}
            return httpx.Response(403, json=body)
        body = json.loads(request.content)
        video = self.videos[body["id"]]
        assert request.url.params["part"] == "status"
        kept = {k: v for k, v in video["status"].items() if k in {"uploadStatus", "selfDeclaredMadeForKids"}}
        video["status"] = {"embeddable": False, "publicStatsViewable": False, **kept, **body["status"]}
        return httpx.Response(200, json={"id": body["id"], "status": video["status"]})

    @property
    def public(self) -> list[str]:
        return [i for i, v in self.videos.items() if v["status"]["privacyStatus"] == "public"]
