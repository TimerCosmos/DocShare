import nh3

DEFAULT_TITLE = "Untitled document"
MAX_TITLE_LENGTH = 200

ALLOWED_TAGS: set[str] = {
    "p",
    "h1",
    "h2",
    "h3",
    "strong",
    "em",
    "u",
    "s",
    "ul",
    "ol",
    "li",
    "blockquote",
    "pre",
    "code",
    "hr",
    "br",
    "a",
}

ALLOWED_ATTRIBUTES: dict[str, set[str]] = {
    "a": {"href", "title"},
}

ALLOWED_URL_SCHEMES: set[str] = {"http", "https", "mailto"}


def sanitize_html(raw_html: str | None) -> str:
    """Clean HTML using nh3 with the strict allowed tag and attribute set."""
    if not raw_html:
        return ""
    return nh3.clean(
        raw_html,
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        url_schemes=ALLOWED_URL_SCHEMES,
        link_rel="noopener noreferrer",
    )


def normalize_title(raw_title: str | None) -> str:
    """Trim title, cap to 200 characters, and default empty titles."""
    if raw_title is None:
        return DEFAULT_TITLE
    trimmed = raw_title.strip()[:MAX_TITLE_LENGTH].strip()
    return trimmed or DEFAULT_TITLE
