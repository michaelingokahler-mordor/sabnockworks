"""Generate the Pages sitemap from tracked self-canonical documents."""
import subprocess
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://sabnockworks.com/"


class Page(HTMLParser):
    canonical = None
    excluded = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical = attrs["href"]
        if tag == "meta" and attrs.get("name") == "robots":
            self.excluded |= "noindex" in attrs.get("content", "").lower()


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True)


def generate():
    tree = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    dates = {}
    stamp = None
    for line in git("log", "--format=@%ct", "--name-only", "--", "*.html").splitlines():
        if line.startswith("@"):
            stamp = datetime.fromtimestamp(int(line[1:]), timezone.utc).date()
        elif line:
            dates.setdefault(line, stamp)
    files = git("ls-files", "*.html").splitlines()
    for path in sorted(files, key=lambda p: p.removesuffix("index.html")):
        if "/releases/" in path:
            continue
        page = Page()
        page.feed((ROOT / path).read_text(encoding="utf-8"))
        url = SITE + path.removesuffix("index.html")
        if page.excluded or page.canonical != url:
            continue
        item = ET.SubElement(tree, "url")
        ET.SubElement(item, "loc").text = url
        if path in dates:
            ET.SubElement(item, "lastmod").text = dates[path].isoformat()
    ET.indent(tree)
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(tree, encoding="unicode") + "\n",
        encoding="utf-8", newline="\n"
    )


if __name__ == "__main__":
    generate()
