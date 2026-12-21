"""Web push transport: RFC 8291 encryption plus an RFC 8292 VAPID signature.

This is Lumen's proven code (agents/goldberg/fleet-pet/lumen_webpush.py,
December 20th, 2026) adapted for members, not a second implementation.
The encryption, the VAPID header, and the endpoint validation carry over
unchanged in behavior, and the RFC 8291 section 5 test vector in
tests/test_push_backend.py pins them byte for byte. What changed is where
the keys live: Lumen mints its own pair into a file on the preview host,
while the member backend reads its pair from the environment and never
mints one at runtime, because a silently regenerated pair would orphan
every subscription a member already made.

    BCS_PUSH_VAPID_PUBLIC_KEY    base64url uncompressed P-256 point
    BCS_PUSH_VAPID_PRIVATE_KEY   base64url 32-byte private value
    BCS_PUSH_VAPID_SUBJECT       mailto: or https: contact (optional)

Mint a pair once, by hand, and put it in the backend's secret storage:

    python -m services.webpush --generate-keys

No third party sits between here and the browser's push service, and the
private key never rides an HTTP response.
"""

import base64
import json
import os
import re
import time
import urllib.error
import urllib.request
from urllib.parse import urlparse


def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def ub64(s):
    return base64.urlsafe_b64decode(str(s) + "=" * (-len(str(s)) % 4))


def vapid_config():
    """The VAPID pair from the environment, or None when it isn't set.

    A half-set pair reads as unconfigured rather than as a crash later:
    the config route can then tell the dashboard plainly that push isn't
    available on this deploy yet.
    """
    public = os.environ.get("BCS_PUSH_VAPID_PUBLIC_KEY", "").strip()
    private = os.environ.get("BCS_PUSH_VAPID_PRIVATE_KEY", "").strip()
    if not public or not private:
        return None
    try:
        if len(ub64(public)) != 65 or len(ub64(private)) != 32:
            return None
    except Exception:
        return None
    return {
        "public": public,
        "private": private,
        "subject": os.environ.get("BCS_PUSH_VAPID_SUBJECT", "").strip()
        or "mailto:support@bcs.ad",
    }


def generate_keys():
    """A fresh pair, for the operator CLI only. Nothing calls this at runtime."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    k = ec.generate_private_key(ec.SECP256R1())
    return {
        "public": b64u(k.public_key().public_bytes(
            serialization.Encoding.X962,
            serialization.PublicFormat.UncompressedPoint)),
        "private": b64u(k.private_numbers().private_value.to_bytes(32, "big")),
    }


def _priv(raw32):
    from cryptography.hazmat.primitives.asymmetric import ec

    return ec.derive_private_key(int.from_bytes(raw32, "big"), ec.SECP256R1())


# ---------- RFC 8291 encryption (from lumen_webpush.py) ----------
def encrypt(payload, ua_public, auth, salt=None, sender_private=None):
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    as_key = _priv(sender_private) if sender_private else ec.generate_private_key(ec.SECP256R1())
    as_public = as_key.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    ua_key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_public)
    secret = as_key.exchange(ec.ECDH(), ua_key)

    def hkdf(ikm, salt_, info, n):
        return HKDF(algorithm=hashes.SHA256(), length=n, salt=salt_, info=info).derive(ikm)

    ikm = hkdf(secret, auth, b"WebPush: info\x00" + ua_public + as_public, 32)
    salt = salt or os.urandom(16)
    cek = hkdf(ikm, salt, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = hkdf(ikm, salt, b"Content-Encoding: nonce\x00", 12)
    body = AESGCM(cek).encrypt(nonce, payload + b"\x02", None)
    return salt + (4096).to_bytes(4, "big") + bytes([len(as_public)]) + as_public + body


def vapid_header(endpoint, cfg=None):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec, utils

    cfg = cfg or vapid_config()
    if not cfg:
        raise RuntimeError("VAPID keys are not configured")
    u = urlparse(endpoint)
    head = b64u(json.dumps({"typ": "JWT", "alg": "ES256"}, separators=(",", ":")).encode())
    claims = b64u(json.dumps(
        {"aud": "%s://%s" % (u.scheme, u.netloc),
         "exp": int(time.time()) + 12 * 3600,
         "sub": cfg.get("subject", "mailto:support@bcs.ad")},
        separators=(",", ":")).encode())
    msg = (head + "." + claims).encode()
    der = _priv(ub64(cfg["private"])).sign(msg, ec.ECDSA(hashes.SHA256()))
    r, s = utils.decode_dss_signature(der)
    jwt = head + "." + claims + "." + b64u(r.to_bytes(32, "big") + s.to_bytes(32, "big"))
    return "vapid t=%s, k=%s" % (jwt, cfg["public"])


# ---------- subscription validation (from lumen_webpush.py) ----------
# The host allowlist matters more here than it did for Lumen: this endpoint
# takes a URL from a member's browser and the server later POSTs to it, so
# without the list it's a server-side request forgery tool with a login.
ENDPOINT_RE = re.compile(r"^https://[A-Za-z0-9.-]+/\S+$")
PUSH_HOSTS = ("web.push.apple.com", "push.apple.com", "fcm.googleapis.com",
              "updates.push.services.mozilla.com", "notify.windows.com")


def valid_subscription(d):
    if not isinstance(d, dict):
        return None
    ep = str(d.get("endpoint") or "")
    if len(ep) > 2048:
        return None
    parsed = urlparse(ep)
    host = parsed.hostname or ""
    # Https only, a real push host, no port, no credentials in the URL.
    # The allowlist already refuses IPs, since no IP is on it.
    if (parsed.port or parsed.username or parsed.password
            or not ENDPOINT_RE.match(ep)
            or not any(host == h or host.endswith("." + h) for h in PUSH_HOSTS)):
        return None
    kk = d.get("keys") or {}
    try:
        p256, auth = ub64(kk.get("p256dh", "")), ub64(kk.get("auth", ""))
    except Exception:
        return None
    if len(p256) != 65 or p256[0] != 4 or len(auth) != 16:
        return None
    return {"endpoint": ep, "keys": {"p256dh": b64u(p256), "auth": b64u(auth)}}


class _NoRedirects(urllib.request.HTTPRedirectHandler):
    """A push service that redirects us somewhere else isn't one we
    validated. Refusing the redirect keeps the allowlist honest."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _opener():
    return urllib.request.build_opener(_NoRedirects)


def send_one(sub, note, ttl=900, urgency="high", cfg=None, timeout=10):
    """POST one encrypted push. Returns (http_status, error_text).

    Status 0 means the network never answered. This never raises, because
    the caller is a dispatcher whose whole job is to keep going for the
    next member, and a dead phone must not take the run down with it.
    """
    try:
        payload = json.dumps(note, separators=(",", ":")).encode()
        if len(payload) > 3500:
            return 0, "payload too large"
        body = encrypt(payload, ub64(sub["keys"]["p256dh"]), ub64(sub["keys"]["auth"]))
        req = urllib.request.Request(sub["endpoint"], method="POST", data=body, headers={
            "Authorization": vapid_header(sub["endpoint"], cfg),
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            "TTL": str(int(ttl)),
            "Urgency": urgency,
        })
        with _opener().open(req, timeout=timeout) as r:
            return r.status, ""
    except urllib.error.HTTPError as e:
        return e.code, "push service answered %s" % e.code
    except Exception as e:  # network, TLS, bad stored keys: all just a failed send
        return 0, str(e)[:200]


if __name__ == "__main__":
    import sys

    if "--generate-keys" not in sys.argv:
        print("usage: python -m services.webpush --generate-keys")
        raise SystemExit(2)
    pair = generate_keys()
    print("# Put these in the backend's secret storage. Never commit them,")
    print("# and never regenerate them once members have subscribed:")
    print("# a new pair orphans every existing subscription.")
    print("BCS_PUSH_VAPID_PUBLIC_KEY=" + pair["public"])
    print("BCS_PUSH_VAPID_PRIVATE_KEY=" + pair["private"])
    print("BCS_PUSH_VAPID_SUBJECT=mailto:support@bcs.ad")
