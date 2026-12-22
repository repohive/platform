"""Stock Platform + Core repository quota browser fixture; loopback only."""
import asyncio
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
from uuid import UUID, uuid4

import httpx
from sqlalchemy import select
import uvicorn

from repohive_api.app import create_app
from repohive_api.runtime import ApiDependencies
from repohive_api.settings import ApiSettings
from repohive_db import GithubInstallation, Repository, TenantMembership, User
from repohive_github import RepoAccess

CORE = "http://127.0.0.1:18080"
PLATFORM = "http://127.0.0.1:13000"
SETUP = "/dashboard/setup?step=repos"
SETTINGS = "/dashboard/settings?tab=github"
LEGACY_NAMES = [f"legacy/repo-{i:02d}" for i in range(1, 15)]
ELEMENT = "element-6066-11e4-a52e-4f735466cecf"
STAGE = "BOUNDARY"
DETAIL = "NONE"
FIRST_EXPLICIT_FAILURE: tuple[str, str, str] | None = None
DRIVER_ERRORS = {
    "stale element reference": "WD_STALE",
    "element not interactable": "WD_NOT_INTERACTABLE",
    "element click intercepted": "WD_INTERCEPTED",
    "no such element": "WD_NOT_FOUND",
    "script timeout": "WD_SCRIPT_TIMEOUT",
    "timeout": "WD_PAGE_TIMEOUT",
    "invalid argument": "WD_INVALID_ARGUMENT",
}


class DiagnosticError(RuntimeError):
    pass


def expect(value):
    if not value:
        raise DiagnosticError("ASSERTION")


def detail(step):
    global DETAIL
    DETAIL = step


def failure_reason(exc):
    return exc.args[0] if isinstance(exc, DiagnosticError) else "OTHER"


def remember_explicit_failure(exc):
    global FIRST_EXPLICIT_FAILURE
    if STAGE == "EXPLICIT_TWO_ACTIVE" and FIRST_EXPLICIT_FAILURE is None:
        FIRST_EXPLICIT_FAILURE = (STAGE, DETAIL, failure_reason(exc))


def phase(stage):
    global STAGE
    STAGE = stage


def done():
    print("REPOHIVE_QUOTA_PASS_" + STAGE, flush=True)


class FixtureTokens:
    async def get(self, install, repo, permissions):
        expect(install == 75 and repo in {1, 2} and permissions in (
            {"contents": "read"}, {"contents": "write", "pull_requests": "write"},
        ))
        return SimpleNamespace(value="synthetic-ref-fixture")


def fixture_github(base):
    class Mock(base):
        def __init__(self):
            super().__init__()
            self.repos = self.repos[:3]
            self.ledger = []

        def handle(self, request):
            method, path = request.method, request.url.path
            expect(request.url.host == "api.github.com")
            branch = re.fullmatch(r"/repos/org/repo-([12])/branches/main", path)
            ref = re.fullmatch(r"/repos/org/repo-([12])/git/refs", path)
            if branch and method == "GET":
                expect(request.headers.get("authorization") == "Bearer synthetic-ref-fixture")
                self.ledger.append(("branch", int(branch[1])))
                return httpx.Response(200, json={"commit": {"sha": "a" * 40}})
            if ref and method == "POST":
                expect(request.headers.get("authorization") == "Bearer synthetic-ref-fixture")
                expect(json.loads(request.content) == {
                    "ref": "refs/heads/repohive/setup-agents", "sha": "a" * 40,
                })
                self.ledger.append(("ambiguous_ref", int(ref[1])))
                # No files, PRs, or external requests are allowed after ambiguity.
                return httpx.Response(422, json={"message": "fixture ambiguity"})
            if (method, path) == ("POST", "/app/installations/76/access_tokens"):
                expect(super().handle(request).status_code == 201)
                self.ledger.append(("legacy_inventory", 76))
                return httpx.Response(201, json={"token": "legacy-synthetic-inventory"})
            if (method, path) == ("GET", "/installation/repositories") and (
                request.headers.get("authorization") == "Bearer legacy-synthetic-inventory"
            ):
                expect(request.url.params["per_page"] == "100" and request.url.params["page"] == "1")
                self.ledger.append(("legacy_inventory_list", 14))
                return httpx.Response(200, json={"repositories": [
                    {"id": 40000+i, "full_name": name, "private": False, "default_branch": "main"}
                    for i, name in enumerate(LEGACY_NAMES, 1)
                ]})
            if (method, path) in {
                ("POST", "/app/installations/75/access_tokens"),
                ("GET", "/installation/repositories"),
            }:
                self.ledger.append(("inventory", path))
                return super().handle(request)
            raise RuntimeError("Unexpected mocked remote request")

    return Mock()


class Browser:
    def __init__(self, client, origin, chrome, profile):
        self.client, self.root = client, origin
        session = self.command("/session", {
            "capabilities": {"alwaysMatch": {
                "browserName": "chrome",
                "goog:chromeOptions": {"binary": chrome, "args": [
                    "--headless=new", "--disable-background-networking", "--no-first-run",
                    "--disable-sync", "--window-size=1280,900", f"--user-data-dir={profile}",
                ]},
            }}
        })
        self.root += "/session/" + session["sessionId"]
        self.command("/timeouts", {"script": 9000, "pageLoad": 10000, "implicit": 0})

    def command(self, path, body=None, method=None):
        try:
            response = self.client.request(
                method or ("GET" if body is None else "POST"), self.root + path, json=body,
            )
        except httpx.TimeoutException:
            raise DiagnosticError("TRANSPORT_TIMEOUT") from None
        except httpx.HTTPError:
            raise DiagnosticError("TRANSPORT_HTTP") from None
        if not response.is_success:
            category = "WD_OTHER"
            try:
                value = response.json().get("value")
                if isinstance(value, dict) and isinstance(value.get("error"), str):
                    category = DRIVER_ERRORS.get(value["error"], "WD_OTHER")
            except (ValueError, AttributeError):
                pass
            raise DiagnosticError(category)
        try:
            return response.json()["value"]
        except (ValueError, KeyError, TypeError):
            raise DiagnosticError("WD_INVALID_REPLY") from None

    def goto(self, path):
        self.command("/url", {"url": PLATFORM + path})

    def js(self, source, *args):
        return self.command("/execute/sync", {"script": source, "args": args})

    def api(self, path, payload=None, method=None):
        return self.command("/execute/async", {"script": """
            const [path, body, method, done] = arguments;
            fetch(path, {method: method || (body === null ? 'GET' : 'POST'), credentials:'same-origin',
              headers: {'Content-Type':'application/json'}, body: body === null ? undefined : JSON.stringify(body)})
              .then(async r => done([r.status, await r.json()])).catch(() => done([0, null]));
            """, "args": [path, payload, method]})

    def wait(self, condition, seconds=10):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            value = condition()
            if value:
                return value
            time.sleep(.10)
        raise DiagnosticError("OBSERVATION_DEADLINE")

    def button(self, prefix):
        return self.js("""return Array.from(document.querySelectorAll('button')).find(
            e => e.textContent.trim().startsWith(arguments[0])) || null""", prefix)

    def click(self, element):
        self.command("/element/" + element[ELEMENT] + "/click", {})

    def press(self, prefix):
        element = self.wait(lambda: self.button(prefix))
        self.wait(lambda: not self.js("return arguments[0].disabled", element))
        self.click(element)

    def text(self, exact_part):
        self.wait(lambda: self.js("return document.body.innerText.includes(arguments[0])", exact_part))

    def selected_repo(self):
        return self.js("return document.querySelector('#select-repo')?.value ?? null")

    def select_repo(self, name, repo_id):
        option = self.wait(lambda: self.js("""const field = document.querySelector('#select-repo');
            const [name, id] = arguments;
            if (!field || field.matches(':disabled')) return null;
            return Array.from(field.options).find(o => !o.disabled && o.value === id
                && o.textContent.trim().startsWith(name + ' ·')) || null;""", name, repo_id))
        self.click(option)
        try:
            self.wait(lambda: self.js("""const field = document.querySelector('#select-repo');
                return !!field && !field.matches(':disabled') && field.value === arguments[0]
                    && field.selectedOptions.length === 1 && field.selectedOptions[0].value === arguments[0];
                """, repo_id))
        except DiagnosticError as exc:
            if exc.args[0] != "OBSERVATION_DEADLINE":
                raise
            raise DiagnosticError("SELECT_VALUE_UNCONFIRMED") from None

    def preview_target(self, repo_id):
        return self.js("""const field = document.querySelector('#select-repo');
            if (!field || field.matches(':disabled') || field.value !== arguments[0]
                || field.selectedOptions.length !== 1 || field.selectedOptions[0].value !== arguments[0])
                return {state: 'PREVIEW_SELECTION_CHANGED'};
            const buttons = Array.from(document.querySelectorAll('button')).filter(
                e => e.textContent.trim().startsWith('Preview .agents/ files'));
            if (buttons.length !== 1)
                return {state: buttons.length ? 'PREVIEW_AMBIGUOUS' : 'PREVIEW_ABSENT'};
            const e = buttons[0], r = e.getClientRects()[0];
            if (e.matches(':disabled') || e.getAttribute('aria-disabled') === 'true'
                || e.closest('[inert], [hidden]')) return {state: 'PREVIEW_DISABLED'};
            const style = getComputedStyle(e);
            if (!r || r.width <= 0 || r.height <= 0 || style.visibility !== 'visible')
                return {state: 'PREVIEW_HIDDEN'};
            const left = Math.max(0, r.left), right = Math.min(innerWidth, r.right);
            const top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
            if (right <= left || bottom <= top) return {state: 'PREVIEW_OFFSCREEN', target: e};
            const x = Math.floor((left + right) / 2), y = Math.floor((top + bottom) / 2);
            const hit = document.elementFromPoint(x, y);
            if (!hit) return {state: 'PREVIEW_NO_HIT'};
            if (!e.contains(hit)) {
                if (hit.closest('dialog[open], [aria-modal="true"]'))
                    return {state: 'PREVIEW_BLOCKER_DIALOG'};
                if (hit.tagName === 'IFRAME') return {state: 'PREVIEW_BLOCKER_FRAME'};
                for (let node = hit; node; node = node.parentElement) {
                    const position = getComputedStyle(node).position;
                    if (position === 'sticky') return {state: 'PREVIEW_BLOCKER_STICKY'};
                    if (position === 'fixed') return {state: 'PREVIEW_BLOCKER_FIXED'};
                }
                return {state: 'PREVIEW_BLOCKER_OTHER'};
            }
            return {state: 'PREVIEW_READY', target: e, rect: [r.x, r.y, r.width, r.height, x, y]};
            """, repo_id)

    def press_preview(self, repo_id, attempt=None):
        if attempt:
            detail(attempt + "_PREVIEW_READY")
        end = time.monotonic() + 10
        last = "PREVIEW_ABSENT"
        seen = None
        scrolled = set()
        while time.monotonic() < end:
            sample = self.preview_target(repo_id)
            last = sample["state"]
            if last == "PREVIEW_READY":
                target = sample["target"]
                point = (target[ELEMENT], *sample["rect"])
                if point == seen and time.monotonic() < end:
                    if attempt:
                        detail(attempt + "_PREVIEW_CLICK")
                    self.click(target)  # W3C Element Click, once; never DOM click/fallback.
                    return
                last = "PREVIEW_UNSTABLE"
                seen = point
            else:
                seen = None
                if last == "PREVIEW_OFFSCREEN":
                    ident = sample["target"][ELEMENT]
                    if ident not in scrolled:
                        scrolled.add(ident)
                        # Normal page scrolling only. Keep stock CSS and wait out smooth motion.
                        self.js("""const [e, id] = arguments;
                            if (e.isConnected && !e.matches(':disabled')
                                && document.querySelector('#select-repo')?.value === id)
                                e.scrollIntoView({block:'center', inline:'nearest', behavior:'auto'});
                            """, sample["target"], repo_id)
            time.sleep(.10)
        raise DiagnosticError(last)

    def login(self, account, password, role, tenant):
        self.goto("/login")
        status, _ = self.api("/api/v1/auth/login", {"email": account, "password": password})
        expect(status == 200)
        status, body = self.api("/api/v1/auth/me")
        expect(status == 200 and body["role"] == role and body["tenant"]["id"] == tenant)

    def facts(self, active):
        status, repos = self.api("/api/v1/repos")
        expect(status == 200 and sorted(r["full_name"] for r in repos) == [
            "org/repo-1", "org/repo-2", "org/repo-3",
        ])
        expect({r["full_name"] for r in repos if r["enabled"]} == set(active))
        status, usage = self.api("/api/v1/entitlements")
        expect(status == 200 and usage["plan"] == "FREE"
               and usage["limits"]["max_repos"] == 2 and usage["usage"]["repos_count"] == len(active))
        return {r["full_name"]: r for r in repos}

    def close(self):
        self.command("", method="DELETE")


def browser_test(driver, chrome, scratch, owner, viewer, legacy, password, tenant, legacy_tenant, gh):
    with httpx.Client(timeout=12, trust_env=False) as client:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        endpoint = f"http://127.0.0.1:{port}"
        with subprocess.Popen(
            [driver, f"--port={port}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        ) as proc:
            try:
                end = time.monotonic() + 8
                while time.monotonic() < end and proc.poll() is None:
                    try:
                        probe = client.get(endpoint + "/status", timeout=.25)
                        if probe.is_success and probe.json()["value"]["ready"] is True:
                            break
                    except httpx.HTTPError:
                        pass
                    time.sleep(.10)
                else:
                    raise RuntimeError("ChromeDriver readiness held")
                b = Browser(client, endpoint, chrome, scratch / "owner-profile")
                try:
                    phase("EMPTY_DISCOVERY")
                    b.login(owner, password, "owner", tenant)
                    b.goto(SETUP)
                    b.wait(lambda: b.js("""const field=document.querySelector("#select-repo");
                        return field?.disabled && field.options.length === 1
                            && field.options[0].text === "No repositories discovered yet";"""))
                    expect(b.js("return arguments[0].disabled", b.button("Preview .agents/ files")))
                    expect(not gh.ledger)
                    b.goto(SETTINGS)
                    b.text("@org")
                    b.press("Sync repositories")
                    b.text("Synced 3 repositories")
                    repos = b.facts([])
                    expect(gh.ledger == [
                        ("inventory", "/app/installations/75/access_tokens"),
                        ("inventory", "/installation/repositories"),
                    ])
                    done()

                    phase("EXPLICIT_TWO_ACTIVE")
                    def explicit_preview(name, attempt):
                        detail(attempt + "_NAVIGATE")
                        b.goto(SETUP + "&repo=" + repos[name]["id"])
                        detail(attempt + "_INVENTORY")
                        b.wait(lambda: b.js("return document.querySelector('#select-repo')?.options.length === 4"))
                        detail(attempt + "_PLACEHOLDER")
                        expect(b.selected_repo() == "")
                        detail(attempt + "_SELECT")
                        b.select_repo(name, repos[name]["id"])
                        b.press_preview(repos[name]["id"], attempt)
                        detail(attempt + "_PREVIEW_RENDER")
                        b.text("Preview generated configuration for " + name)

                    explicit_preview("org/repo-1", "FIRST")
                    detail("FIRST_PREVIEW_FACTS")
                    b.facts([])
                    detail("FIRST_PREVIEW_NO_REMOTE")
                    expect(len(gh.ledger) == 2)
                    # Navigation discards the old preview without repeat apply.
                    explicit_preview("org/repo-1", "RELOAD")
                    detail("APPLY_FIRST_CLICK")
                    b.press("Deploy & Activate Bots")
                    detail("APPLY_FIRST_OUTCOME")
                    b.text("did not confirm a GitHub setup pull request")
                    detail("APPLY_FIRST_FACTS")
                    b.facts(["org/repo-1"])
                    explicit_preview("org/repo-2", "SECOND")
                    detail("APPLY_SECOND_CLICK")
                    b.press("Deploy & Activate Bots")
                    detail("APPLY_SECOND_OUTCOME")
                    b.text("did not confirm a GitHub setup pull request")
                    detail("APPLY_SECOND_FACTS")
                    b.facts(["org/repo-1", "org/repo-2"])
                    expected_ledger = [*gh.ledger[:2], ("branch", 1), ("ambiguous_ref", 1),
                                       ("branch", 2), ("ambiguous_ref", 2)]
                    detail("TWO_ACTIVE_LEDGER")
                    expect(gh.ledger == expected_ledger)
                    done()

                    phase("PAUSED_LIMIT")
                    status, _ = b.api("/api/v1/repos/" + repos["org/repo-2"]["id"] + "/pause",
                                      {"reason": "Synthetic paused quota"})
                    expect(status == 200)
                    rows = b.facts(["org/repo-1", "org/repo-2"])
                    expect(rows["org/repo-2"]["paused"] is True)
                    b.goto(SETUP)
                    b.wait(lambda: b.js("return document.querySelector('#select-repo')?.options.length === 4"))
                    b.select_repo("org/repo-3", repos["org/repo-3"]["id"])
                    b.text("There is no slot for a new repository")
                    expect(b.js("return arguments[0].disabled", b.button("Preview .agents/ files")))
                    status, refused = b.api("/api/v1/repos/" + repos["org/repo-3"]["id"] + "/deploy-bots",
                                            {"dry_run": False})
                    expect(status == 409 and refused["detail"]["code"] == "repo_limit_reached")
                    expect(gh.ledger == expected_ledger)
                    b.facts(["org/repo-1", "org/repo-2"])
                    done()
                except Exception as primary:
                    # Preserve the original diagnostic before browser, driver
                    # or application teardown can raise a second exception.
                    remember_explicit_failure(primary)
                    raise
                finally:
                    b.close()

                phase("VIEWER_READ_ONLY")
                v = Browser(client, endpoint, chrome, scratch / "viewer-profile")
                try:
                    v.login(viewer, password, "viewer", tenant)
                    v.goto(SETUP)
                    v.text("Repository activation requires a workspace owner or admin")
                    v.facts(["org/repo-1", "org/repo-2"])
                    expect(v.js("return arguments[0].disabled", v.button("Preview .agents/ files")))
                    v.goto(SETTINGS)
                    v.text("@org")
                    expect(v.button("Sync repositories") is None)
                    status, refused = v.api("/api/v1/setup/github-sync", {})
                    expect(status == 403 and refused["detail"]["code"] == "repo_manage_required")
                    expect(gh.ledger == expected_ledger)
                    done()
                finally:
                    v.close()

                phase("LEGACY_THIRTEEN")
                o = Browser(client, endpoint, chrome, scratch / "legacy-profile")
                try:
                    o.login(legacy, password, "owner", legacy_tenant)

                    def inventory(expected_active, count):
                        status, rows = o.api("/api/v1/repos")
                        expect(status == 200 and len(rows) == count)
                        expect({r["full_name"] for r in rows if r["enabled"]} == set(expected_active))
                        expect(not any(r["paused"] for r in rows))
                        status, value = o.api("/api/v1/entitlements")
                        expect(status == 200 and value["plan"] == "FREE"
                               and value["usage"]["repos_count"] == len(expected_active)
                               and value["limits"]["max_repos"] == 2)
                        return {r["full_name"]: r for r in rows}

                    active = LEGACY_NAMES[:13]
                    target = LEGACY_NAMES[13]
                    before = inventory(active, 13)
                    expect(target not in before)
                    o.goto(SETTINGS)
                    o.press("Sync repositories")
                    o.text("Synced 14 repositories")
                    rows = inventory(active, 14)
                    expect(not rows[target]["enabled"])
                    expect(all(rows[name]["id"] == before[name]["id"] for name in active))
                    expect(gh.ledger == [*expected_ledger, ("legacy_inventory", 76),
                                         ("legacy_inventory_list", 14)])

                    def held(active_count):
                        o.goto(SETUP)
                        o.wait(lambda: o.js(
                            "return document.querySelector('#select-repo')?.options.length === 15"))
                        o.select_repo(target, rows[target]["id"])
                        o.text("This workspace is above its plan allowance" if active_count > 2
                               else "There is no slot for a new repository")
                        expect(o.js("return arguments[0].disabled", o.button("Preview .agents/ files")))
                        status, refused = o.api(
                            "/api/v1/repos/" + rows[target]["id"] + "/deploy-bots", {"dry_run": False},
                        )
                        expect(status == 409 and refused["detail"]["code"] == "repo_limit_reached"
                               and refused["detail"]["active_repos"] == active_count)

                    def release(name):
                        status, value = o.api("/api/v1/repos/" + rows[name]["id"] + "/activation",
                                              {"enabled": False}, "PATCH")
                        expect(status == 200 and value["id"] == rows[name]["id"]
                               and value["enabled"] is False)

                    held(13)
                    inventory(active, 14)
                    release(active[0])
                    inventory(active[1:], 14)
                    held(12)
                    inventory(active[1:], 14)
                    # Explicit offline API actions only; no automatic trimming.
                    for name in active[1:11]:
                        release(name)
                    inventory(active[11:], 14)
                    held(2)
                    release(active[11])
                    inventory(active[12:], 14)
                    o.goto(SETUP)
                    o.wait(lambda: o.js("return document.querySelector('#select-repo')?.options.length === 15"))
                    o.select_repo(target, rows[target]["id"])
                    o.press_preview(rows[target]["id"])
                    o.text("Preview generated configuration for " + target)
                    inventory(active[12:], 14)
                    expect(gh.ledger == [*expected_ledger, ("legacy_inventory", 76),
                                         ("legacy_inventory_list", 14)])
                    done()
                finally:
                    o.close()
            finally:
                proc.terminate()
                try:
                    proc.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    proc.kill()


async def main(core_checkout, platform_server):
    expect(os.geteuid() != 0 and {name for _, name in socket.if_nameindex()} == {"lo"})
    chrome, driver, node = map(shutil.which, ("google-chrome", "chromedriver", "node"))
    expect(chrome and driver and node)
    sys.path.insert(0, str(core_checkout / "tests"))
    from test_cloud_github import GitHub

    with tempfile.TemporaryDirectory(prefix="repohive-quota-") as tmp:
        scratch = Path(tmp)
        gh = fixture_github(GitHub)
        settings = ApiSettings(
            _env_file=None, database_url="sqlite+aiosqlite:///" + str(scratch / "quota.db"),
            self_hosted=False, seed_demo_data=False, dev_auth=False, repohive_env="production",
            temporal_host=None, dashboard_url=PLATFORM, api_public_url=PLATFORM,
            github_app_id="100", github_app_private_key=gh.pem, github_app_slug="fixture-org-app",
            api_bearer_token=None,
        )
        async with httpx.AsyncClient(
            base_url="https://api.github.com", transport=httpx.MockTransport(gh.handle), trust_env=False,
        ) as outbound, httpx.AsyncClient(base_url=CORE, timeout=10, trust_env=False) as api:
            def repo_access(installation, repo):
                expect(installation.github_id == 75 and repo.github_id in {1, 2})
                return RepoAccess(outbound, FixtureTokens(), installation.github_id, repo.github_id, repo.full_name)

            app = create_app(settings, ApiDependencies(github_http_client=outbound, repo_access=repo_access))
            server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=18080, access_log=False,
                                                   log_level="critical", timeout_graceful_shutdown=3))
            handle = asyncio.create_task(server.serve())
            proc = None
            try:
                for _ in range(60):
                    if server.started:
                        break
                    if handle.done():
                        raise RuntimeError("Core startup held")
                    await asyncio.sleep(.1)
                else:
                    raise RuntimeError("Core readiness held")
                owner, viewer, legacy = ("owner@example.invalid", "viewer@example.invalid",
                                         "legacy@example.invalid")
                password = str(uuid4())
                tids = []
                for email in (owner, viewer, legacy):
                    response = await api.post("/api/v1/auth/signup", json={
                        "email": email, "password": password, "name": "Synthetic QA",
                    })
                    expect(response.status_code == 201)
                    tids.append(response.json()["tenant"]["id"])
                tid = UUID(tids[0])
                async with app.state.db.tenant_session(tid) as s:
                    user = await s.scalar(select(User).where(User.email == viewer))
                    expect(user is not None)
                    user.default_tenant_id = tid
                    s.add(TenantMembership(tenant_id=tid, user_id=user.id, role="viewer"))
                    s.add(GithubInstallation(tenant_id=tid, github_id=75, account_login="org", permissions={}))
                legacy_tid = UUID(tids[2])
                async with app.state.db.tenant_session(legacy_tid) as s:
                    grant = GithubInstallation(tenant_id=legacy_tid, github_id=76, account_login="legacy",
                                               permissions={})
                    s.add(grant)
                    await s.flush()
                    s.add_all([
                        Repository(tenant_id=legacy_tid, installation_id=grant.id, github_id=40000+i,
                                   full_name=name, default_branch="main", is_private=False, enabled=True,
                                   paused=False)
                        for i, name in enumerate(LEGACY_NAMES[:13], 1)
                    ])
                proc = subprocess.Popen(
                    [node, str(platform_server)], cwd=platform_server.parent,
                    env=os.environ | {"HOSTNAME": "127.0.0.1", "PORT": "13000", "NODE_ENV": "production",
                                      "NEXT_TELEMETRY_DISABLED": "1", "API_INTERNAL_URL": CORE},
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                )
                for _ in range(70):
                    expect(proc.poll() is None)
                    try:
                        probe = await api.get(PLATFORM + "/login", timeout=.5)
                        if probe.status_code == 200:
                            break
                    except httpx.HTTPError:
                        pass
                    await asyncio.sleep(.1)
                else:
                    raise RuntimeError("Platform readiness held")
                done()
                await asyncio.to_thread(browser_test, driver, chrome, scratch, owner, viewer, legacy,
                                        password, str(tid), str(legacy_tid), gh)
            finally:
                if proc is not None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=4)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                server.should_exit = True
                await asyncio.wait_for(handle, timeout=6)


if __name__ == "__main__":
    try:
        asyncio.run(main(*map(lambda s: Path(s).resolve(strict=True), sys.argv[1:])))
    except Exception as exc:
        remember_explicit_failure(exc)
        held_stage = STAGE
        if FIRST_EXPLICIT_FAILURE is not None:
            held_stage, step, reason = FIRST_EXPLICIT_FAILURE
            print("REPOHIVE_QUOTA_DIAG_" + step + " " + reason, flush=True)
        print("REPOHIVE_QUOTA_HELD_" + held_stage, flush=True)
        raise SystemExit(1) from None
