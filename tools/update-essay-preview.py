"""Use the most recently numbered archive entry as the archive's share image."""

import re
from html import escape
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup


def update_preview(markup):
    page = BeautifulSoup(markup, "html.parser")
    records = page.select("article.story-record")
    latest = max(records, key=lambda card: int(card.select_one(".record-number").get_text(strip=True)))
    cover = latest.select_one(".record-cover img")
    image = urljoin(page.select_one('link[rel="canonical"]')["href"], cover["src"])
    for attribute, platform in (("property", "og"), ("name", "twitter")):
        # Replace just the metadata to preserve all hand-edited archive formatting.
        tag = f'<meta {attribute}="{platform}:image"'
        pattern = rf'{tag}[^>]*>(?:\s*<meta {attribute}="{platform}:image:alt"[^>]*>)?'
        replacement = (
            f'{tag} content="{escape(image, quote=True)}">\n'
            f'    <meta {attribute}="{platform}:image:alt" content="{escape(cover["alt"], quote=True)}">'
        )
        markup, count = re.subn(pattern, lambda _: replacement, markup)
        if count != 1:
            raise ValueError(f"Expected one {platform} preview image tag, found {count}")
    return markup


if __name__ == "__main__":
    archive = Path(__file__).resolve().parents[1] / "articles" / "index.html"
    original = archive.read_text(encoding="utf-8")
    updated = update_preview(original)
    if updated != original:
        archive.write_text(updated, encoding="utf-8")
