from __future__ import annotations

import html
import json
from pathlib import Path

_TEMPLATE_PATH = Path(__file__).resolve().parent / "templates" / "dashboard.html"


def render_dashboard_html(
    base_path: str,
    app_name: str,
    watermark: str = "powered by pyivance - Raithatha Harsh",
) -> str:
    """Renders the self-contained HTML/CSS/JS Bento Glass dashboard using Jinja2 (with stdlib fallback)."""
    template_src = _TEMPLATE_PATH.read_text(encoding="utf-8")
    base_path_json = json.dumps(base_path)

    try:
        from jinja2 import Environment, select_autoescape  # type: ignore

        env = Environment(autoescape=select_autoescape(["html", "xml"]))
        tpl = env.from_string(template_src)
        return tpl.render(
            app_name=app_name,
            base_path_json=base_path_json,
            watermark=watermark,
        )
    except ImportError:
        return (
            template_src.replace("{{ app_name }}", html.escape(app_name, quote=True))
            .replace("{{ base_path_json | safe }}", base_path_json)
            .replace("{{ watermark }}", html.escape(watermark, quote=True))
        )
