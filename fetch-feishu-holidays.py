#!/usr/bin/env python3
"""Fetch the configured Feishu Sheet worksheet as a CSV file."""

import csv
import json
import os
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


API_BASE = os.environ.get("FEISHU_API_BASE", "https://open.feishu.cn")
DEFAULT_SPREADSHEET_TOKEN = "MdtVs2lOzhb73QtSWgDcafzsn7j"
DEFAULT_SHEET_ID = "a3evIK"
DEFAULT_RANGE = "A1:Z2000"


def request_json(method, path, payload=None, token=None):
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json; charset=utf-8"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = Request(f"{API_BASE}{path}", data=body, headers=headers, method=method)
    try:
        with urlopen(request, timeout=45) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Feishu API returned HTTP {error.code}: {detail}") from error
    except URLError as error:
        raise RuntimeError(f"Feishu API request failed: {error.reason}") from error


def tenant_access_token():
    configured = os.environ.get("FEISHU_TENANT_ACCESS_TOKEN", "").strip()
    if configured:
        return configured
    app_id = os.environ.get("FEISHU_APP_ID", "").strip()
    app_secret = os.environ.get("FEISHU_APP_SECRET", "").strip()
    if not app_id or not app_secret:
        raise RuntimeError(
            "Set FEISHU_TENANT_ACCESS_TOKEN, or set both FEISHU_APP_ID and FEISHU_APP_SECRET."
        )
    response = request_json(
        "POST",
        "/open-apis/auth/v3/tenant_access_token/internal",
        {"app_id": app_id, "app_secret": app_secret},
    )
    if response.get("code", 0) != 0 or not response.get("tenant_access_token"):
        raise RuntimeError(f"Unable to obtain Feishu tenant access token: {response}")
    return response["tenant_access_token"]


def extract_values(response):
    data = response.get("data") or {}
    value_range = data.get("valueRange") or data.get("value_range") or {}
    values = value_range.get("values")
    if values is None:
        values = data.get("values")
    if not isinstance(values, list):
        raise RuntimeError(f"Feishu response did not contain worksheet values: {response}")
    return values


def main():
    output_path = Path(sys.argv[1] if len(sys.argv) > 1 else "holiday-database-2027-feishu.csv")
    spreadsheet_token = os.environ.get(
        "FEISHU_SPREADSHEET_TOKEN", DEFAULT_SPREADSHEET_TOKEN
    ).strip()
    sheet_id = os.environ.get("FEISHU_SHEET_ID", DEFAULT_SHEET_ID).strip()
    cell_range = os.environ.get("FEISHU_RANGE", DEFAULT_RANGE).strip()
    if not spreadsheet_token or not sheet_id:
        raise RuntimeError("FEISHU_SPREADSHEET_TOKEN and FEISHU_SHEET_ID must not be empty.")

    token = tenant_access_token()
    range_name = f"{sheet_id}!{cell_range}"
    encoded_range = quote(range_name, safe="!")
    response = request_json(
        "GET",
        f"/open-apis/sheets/v2/spreadsheets/{quote(spreadsheet_token, safe='')}/values/{encoded_range}",
        token=token,
    )
    if response.get("code", 0) != 0:
        raise RuntimeError(f"Feishu Sheets API returned an error: {response}")
    values = extract_values(response)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="") as handle:
        csv.writer(handle, lineterminator="\n").writerows(values)
    print(json.dumps({"output": str(output_path), "rows": len(values)}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        sys.exit(1)
