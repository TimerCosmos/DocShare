import hashlib
import hmac
import re
import secrets

from fastapi import HTTPException

SCRYPT_N = 16384  # 2^14 (~16 MB memory cost per derivation)
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32
SCRYPT_MAXMEM = 64 * 1024 * 1024

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def normalize_and_validate_email(raw_email: str) -> str:
    normalized = raw_email.strip().lower()
    if not normalized or len(normalized) > 255 or not _EMAIL_RE.match(normalized):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    return normalized


def validate_password_strength(password: str) -> None:
    """Enforce baseline password strength rules for new accounts."""
    if len(password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Password must be at least {MIN_PASSWORD_LENGTH} characters long.",
        )
    if len(password) > MAX_PASSWORD_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Password must be at most {MAX_PASSWORD_LENGTH} characters long.",
        )
    if not any(ch.isupper() for ch in password):
        raise HTTPException(
            status_code=400,
            detail="Password must include at least one uppercase letter.",
        )
    if not any(ch.islower() for ch in password):
        raise HTTPException(
            status_code=400,
            detail="Password must include at least one lowercase letter.",
        )
    if not any(ch.isdigit() for ch in password):
        raise HTTPException(
            status_code=400,
            detail="Password must include at least one number.",
        )


def hash_password(password: str) -> str:
    """Hash a password using memory-hard scrypt with a unique random 16-byte salt."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        maxmem=SCRYPT_MAXMEM,
        dklen=SCRYPT_DKLEN,
    )
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored scrypt hash in constant time."""
    try:
        scheme, n_str, r_str, p_str, salt_hex, expected_hex = stored_hash.split("$")
        if scheme != "scrypt":
            return False
        n, r, p = int(n_str), int(r_str), int(p_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(expected_hex)
    except (ValueError, AttributeError):
        return False

    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=n,
        r=r,
        p=p,
        maxmem=SCRYPT_MAXMEM,
        dklen=len(expected),
    )
    return hmac.compare_digest(derived, expected)


# Precomputed dummy hash used to equalize timing when a login email does not exist.
DUMMY_PASSWORD_HASH = hash_password("TimingDefensePlaceholder1")
