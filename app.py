import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from flask import Flask, jsonify, render_template
import urllib.request
import urllib.error
import re

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
ATOM_NS = "http://www.w3.org/2005/Atom"


def strip_html_tags(html: str) -> str:
    """Remove HTML tags and return plain text."""
    clean = re.sub(r"<[^>]+>", " ", html)
    clean = re.sub(r"\s+", " ", clean).strip()
    return clean


def parse_categories(content_html: str) -> list[dict]:
    """
    Parse content HTML into categorised sections.
    Each <h3> introduces a category; the following <p> tags are the body.
    Returns a list of {category, html, text} dicts.
    """
    # Split on <h3> tags to find category headings
    parts = re.split(r"(<h3>.*?</h3>)", content_html, flags=re.IGNORECASE | re.DOTALL)
    sections = []
    i = 0
    while i < len(parts):
        part = parts[i].strip()
        if re.match(r"<h3>", part, re.IGNORECASE):
            category = strip_html_tags(part)
            body_html = parts[i + 1].strip() if i + 1 < len(parts) else ""
            sections.append(
                {
                    "category": category,
                    "html": body_html,
                    "text": strip_html_tags(body_html),
                }
            )
            i += 2
        else:
            i += 1
    return sections


def fetch_release_notes() -> list[dict]:
    """Fetch and parse the BigQuery Atom feed. Returns a list of entry dicts."""
    req = urllib.request.Request(
        FEED_URL,
        headers={"User-Agent": "Mozilla/5.0 (BigQuery Release Notes Viewer)"},
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        raw_xml = response.read()

    root = ET.fromstring(raw_xml)

    feed_updated_el = root.find(f"{{{ATOM_NS}}}updated")
    feed_updated = feed_updated_el.text if feed_updated_el is not None else ""

    entries = []
    for entry in root.findall(f"{{{ATOM_NS}}}entry"):
        title_el = entry.find(f"{{{ATOM_NS}}}title")
        updated_el = entry.find(f"{{{ATOM_NS}}}updated")
        link_el = entry.find(f"{{{ATOM_NS}}}link[@rel='alternate']")
        content_el = entry.find(f"{{{ATOM_NS}}}content")
        entry_id_el = entry.find(f"{{{ATOM_NS}}}id")

        title = title_el.text if title_el is not None else "Untitled"
        updated_raw = updated_el.text if updated_el is not None else ""
        link = link_el.get("href") if link_el is not None else "#"
        content_html = content_el.text if content_el is not None else ""
        entry_id = entry_id_el.text if entry_id_el is not None else ""

        # Parse ISO date for display
        try:
            dt = datetime.fromisoformat(updated_raw.replace("Z", "+00:00"))
            date_str = dt.strftime("%B %d, %Y")
        except Exception:
            date_str = updated_raw

        sections = parse_categories(content_html)

        entries.append(
            {
                "id": entry_id,
                "title": title,
                "date": date_str,
                "updated_raw": updated_raw,
                "link": link,
                "sections": sections,
                "raw_html": content_html,
            }
        )

    return {
        "entries": entries,
        "feed_updated": feed_updated,
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
    }


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/release-notes")
def api_release_notes():
    try:
        data = fetch_release_notes()
        return jsonify({"ok": True, "data": data})
    except urllib.error.URLError as e:
        return jsonify({"ok": False, "error": f"Network error: {e.reason}"}), 502
    except ET.ParseError as e:
        return jsonify({"ok": False, "error": f"XML parse error: {e}"}), 500
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


if __name__ == "__main__":
    app.run(debug=True, port=5000)
