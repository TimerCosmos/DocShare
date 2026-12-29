import nh3

DEFAULT_TITLES = {"document": "Untitled document", "sheet": "Untitled sheet"}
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
    "span",
}

ALLOWED_ATTRIBUTES: dict[str, set[str]] = {
    "a": {"href", "title"},
    "span": {"style"},
}

# Which marker a list uses. frontend/src/lib/listStyle.ts offers the same names.
LIST_STYLES: dict[str, dict[str, set[str]]] = {
    "ul": {"data-list-style": {"circle", "square"}},
    "ol": {"data-list-style": {"lower-alpha", "lower-roman"}},
}

ALLOWED_STYLES: set[str] = {"color", "background-color", "font-family", "font-size"}

ALLOWED_URL_SCHEMES: set[str] = {"http", "https", "mailto"}


def sanitize_html(raw_html: str | None) -> str:
    """Clean HTML using nh3 with the strict allowed tag and attribute set."""
    if not raw_html:
        return ""
    return nh3.clean(
        raw_html,
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        tag_attribute_values=LIST_STYLES,
        filter_style_properties=ALLOWED_STYLES,
        url_schemes=ALLOWED_URL_SCHEMES,
        link_rel="noopener noreferrer",
    )


def normalize_title(raw_title: str | None, kind: str = "document") -> str:
    """Trim title, cap to 200 characters, and default empty titles."""
    if raw_title is None:
        return DEFAULT_TITLES[kind]
    trimmed = raw_title.strip()[:MAX_TITLE_LENGTH].strip()
    return trimmed or DEFAULT_TITLES[kind]


def make_preview_html(content_html: str | None, *, max_chars: int = 2500) -> str:
    """Return sanitized HTML bounded to the opening portion for hover page previews."""
    if not content_html:
        return ""
    if len(content_html) <= max_chars:
        return sanitize_html(content_html)
    # Trim cleanly before any partial opening tag, then re-sanitize so html5ever balances all tags
    snippet = content_html[:max_chars]
    last_open = snippet.rfind("<")
    last_close = snippet.rfind(">")
    if last_open > last_close:
        snippet = snippet[:last_open]
    return sanitize_html(snippet)
