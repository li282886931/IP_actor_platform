"""Response compatibility for previously released mobile clients."""
from app.database.role_migration import LEGACY_ROLES

_old_codes = {new: old for old, new in LEGACY_ROLES.items()}


def needs_old_roles(request):
    return (request.headers.get("x-client-source", "").lower() == "mp"
            and request.headers.get("x-role-format") != "words"
            and not request.headers.get("referer", "").startswith("https://ruiyinchang.com/h5/"))


def mobile_identity(identity, request):
    if needs_old_roles(request):
        for key in ("group_code", "role"):
            if key in identity:
                identity[key] = _old_codes.get(identity[key], identity[key])
    return identity
