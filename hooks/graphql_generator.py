import json
from pathlib import Path

import yaml
from graphql import build_schema, assert_valid_schema, print_schema

ROOT = Path(__file__).resolve().parents[1] / "graphql"
MARKER = '<div id="graphql-builder"></div>'


def read(path):
    return path.read_text(encoding="utf-8")


def on_page_content(html, **kwargs):
    if MARKER not in html:
        return html
    descriptions = {}
    for path in sorted((ROOT / "descriptions").glob("*.yaml")):
        descriptions.update(yaml.safe_load(read(path)) or {})

    methods = yaml.safe_load(read(ROOT / "config.yaml"))["methods"]
    if not methods:
        raise ValueError("Добавьте метод в graphql/config.yaml")
    for method in methods:
        schema = build_schema(read(ROOT / "schemas" / method["schema"]))
        assert_valid_schema(schema)
        if method["name"] not in schema.query_type.fields:
            raise ValueError(f'Нет поля Query.{method["name"]}')
        method["sdl"] = print_schema(schema)

    data = json.dumps(dict(methods=methods, descriptions=descriptions),
                      ensure_ascii=False, default=str).replace("<", r"\u003c")
    return html.replace(MARKER, '<div id="graphql-builder"><script type="application/json">'
                        + data + '</script></div>')
