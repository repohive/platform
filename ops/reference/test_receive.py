import gzip
import json
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

import receive as r


class Publication(unittest.TestCase):
    def setUp(self):
        self.work = tempfile.TemporaryDirectory()
        self.addCleanup(self.work.cleanup)
        self.root = Path(self.work.name)
        self.claims = dict(repository=r.REPO, ref=r.MAIN, event_name='push',
                           repository_id='123', repository_owner_id='370687396',
                           workflow_ref=r.WORKFLOW, run_number='42', sha='a'*40,
                           repository_visibility='private', workflow_sha='a'*40)
        self.assets = {'iframe.html': b'iframe', 'index.html': b'html', 'index.json': b'{}'}

    def package(self):
        files = [dict(path=p, size=len(v), sha256=r.sha(v)) for p, v in sorted(self.assets.items())]
        raw = json.dumps(dict(format='repohive.storybook-static.v1', basePath='/reference/uic/book/',
                              entry='index.html', files=files,
                              source=dict(repository=r.REPO, tree='b'*40, commit=self.claims['sha']))).encode()
        return gzip.compress(raw + b'\n' + b''.join(self.assets[p] for p in sorted(self.assets)))

    def test_signed_identity(self):
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        keys = Mock()
        keys.get_signing_key_from_jwt.return_value = SimpleNamespace(key=key.public_key())
        now = int(time.time())
        digest = r.sha(self.package())
        values = dict(self.claims, sub='example', iss=r.ISSUER, aud=r.URL+'/'+digest,
                      iat=now, nbf=now, exp=now+300)

        def verify(**overrides):
            token = jwt.encode(values | overrides, key, algorithm='RS256')
            return r.authorize(token, digest, keys)

        self.assertEqual(verify()['sha'], self.claims['sha'])
        for change in [dict(repository='other/repo'), dict(repository_owner_id='123'),
                       dict(workflow_ref='other'), dict(event_name='pull_request'),
                       dict(ref='refs/heads/other'), dict(aud=r.URL), dict(exp=now-1)]:
            with self.assertRaises((ValueError, jwt.InvalidTokenError)):
                verify(**change)

    def test_atomic_and_retry(self):
        raw = self.package()
        first = r.publish(raw, self.claims, self.root)
        self.assertEqual(first, r.publish(raw, self.claims, self.root))
        active = self.root/'current.json'
        before = active.read_bytes()
        for data, number in [(raw, '41'), (gzip.compress(gzip.decompress(raw)[:-1]), '43')]:
            with self.assertRaises(ValueError):
                r.publish(data, self.claims | dict(run_number=number), self.root)
            self.assertEqual(active.read_bytes(), before)
        self.assets['index.html'] = b'new'
        later = r.publish(self.package(), self.claims | dict(run_number='44'), self.root)
        self.assertEqual(json.loads(active.read_text())['digest'], later['digest'])
        self.assertEqual((self.root/first['digest']/'site/index.html').read_bytes(), b'html')

    def test_unsupported_input(self):
        for name in ['a.tsx', 'motion.js.map', '../other', '/other.css']:
            self.assets[name] = b'unexpected'
            with self.assertRaises(ValueError):
                r.publish(self.package(), self.claims, self.root)
            del self.assets[name]
        self.assertFalse((self.root/'current.json').exists())
