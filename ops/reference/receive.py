"""Private reference publisher. The web process has a read-only volume."""
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer

import jwt

ISSUER = 'https://token.actions.githubusercontent.com'
URL = 'https://platform.repohive.stashdev.com/reference/publish'
MAIN = 'refs/heads/main'
REPO = 'repohive/libs'
WORKFLOW = REPO + '/.github/workflows/private-reference-auth.yml@' + MAIN
KEYS = jwt.PyJWKClient(ISSUER + '/.well-known/jwks', timeout=5)
ROOT = Path('/releases')
MAX_UPLOAD = 16 * 1024**2
SEGMENT = re.compile(r'[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}')
ALLOWED = set('html js mjs cjs css json svg txt webmanifest png ico jpg jpeg gif webp avif woff woff2 ttf otf eot'.split())


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(ok):
    if not ok:
        raise ValueError('invalid release')


def authorize(token, digest, keys=KEYS):
    require(re.fullmatch('[a-f0-9]{64}', digest))
    require(0 < len(token) <= 12000 and jwt.get_unverified_header(token)['alg'] == 'RS256')
    claims = jwt.decode(token, keys.get_signing_key_from_jwt(token).key,
                        algorithms=['RS256'], issuer=ISSUER, audience=URL + '/' + digest,
                        options={'require': ['exp', 'iat', 'sub', 'nbf'], 'strict_aud': True})
    require(claims['repository'] == REPO and claims['repository_owner_id'] == '370687396')
    require(claims['repository_visibility'] == 'private' and claims['ref'] == MAIN)
    require(claims['event_name'] in ('push', 'workflow_dispatch'))
    require(claims['workflow_ref'] == WORKFLOW and claims['workflow_sha'] == claims['sha'])
    require(re.fullmatch('[a-f0-9]{40}', claims['sha']))
    return claims


def unpack(data, dest, commit):
    # One gzip member contains the exact manifest line followed by its files,
    # in manifest order. No archive links, modes or executable hooks.
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as stream:
        raw = stream.readline(1024**2 + 1)
        require(raw.endswith(b'\n') and len(raw) <= 1024**2)
        m = json.loads(raw)
        require(m['format'] == 'repohive.storybook-static.v1')
        require(m['basePath'] == '/reference/uic/book/' and m['entry'] == 'index.html')
        src = m['source']
        require(src['repository'] == REPO and src['commit'] == commit)
        require(re.fullmatch('[a-f0-9]{40}', src['tree']))
        require(0 < len(m['files']) <= 2048)
        seen, total, last = set(), 0, ''
        for item in m['files']:
            name, size = item['path'], item['size']
            require(last < name and len(name) <= 512 and name.lower() not in seen)
            require(all(SEGMENT.fullmatch(p) and not p.endswith('.') for p in name.split('/')))
            require(Path(name).suffix[1:].lower() in ALLOWED)
            require(type(size) is int and 0 <= size <= 32 * 1024**2)
            total += size
            require(total <= 128 * 1024**2)
            buf = stream.read(size)
            require(len(buf) == size and sha(buf) == item['sha256'])
            target = dest / 'site' / name
            target.parent.mkdir(exist_ok=True, parents=True)
            with target.open('xb') as f:
                f.write(buf)
            seen.add(name.lower())
            last = name
        require({'index.html', 'iframe.html', 'index.json'} <= seen and not stream.read(1))
        require(all((dest / 'site' / name).is_file() for name in ['index.html','iframe.html','index.json']))
        (dest / 'manifest.json').write_bytes(raw)
        return {'digest': sha(raw), 'commit': commit, 'tree': src['tree']}


def publish(data, claims, root=ROOT):
    # HTTPServer serializes publications. Reject delayed earlier runs.
    active = root / 'current.json'
    previous = json.loads(active.read_text()) if active.exists() else {}
    number = int(claims['run_number'])
    identity = int(claims['repository_id'])
    require(identity == previous.get('repository', identity))
    require(number >= previous.get('run', 0))
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        release = Path(tmp) / 'release'
        receipt = unpack(data, release, claims['sha'])
        if previous.get('run') == number:
            require(previous['commit'] == receipt['commit'] and previous['digest'] == receipt['digest'])
            return receipt
        final = root / receipt['digest']
        if not final.exists():
            release.rename(final)
        record = dict(receipt, run=number, repository=identity, prior=previous.get('digest'))
        pointer = Path(tmp) / 'current.json'
        pointer.write_text(json.dumps(record))
        os.replace(pointer, active)
        for old in root.iterdir():
            if re.fullmatch('[a-f0-9]{64}', old.name) and old.name not in (final.name, record['prior']):
                shutil.rmtree(old, ignore_errors=True)
        return receipt


class Receive(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        self.connection.settimeout(30)
        try:
            require(self.path == '/publish' and 'Transfer-Encoding' not in self.headers)
            length = int(self.headers['Content-Length'])
            require(0 < length <= MAX_UPLOAD)
            digest = self.headers['X-Release-Digest']
            token = self.headers['Authorization']
            require(token.startswith('Bearer '))
            claims = authorize(token[7:], digest)
        except Exception:
            self.send_error(403)
            return
        try:
            compressed = self.rfile.read(length)
            require(len(compressed) == length and sha(compressed) == digest)
            result = publish(compressed, claims)
        except Exception as exc:
            print('Publication failed:', type(exc).__name__, flush=True)
            self.send_error(422)
            return
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())


if __name__ == '__main__':
    os.umask(0o022)
    HTTPServer(('0.0.0.0', 8018), Receive).serve_forever()
