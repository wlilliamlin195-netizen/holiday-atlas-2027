import hashlib
import csv
import json
import re
import sys
import zipfile
from datetime import datetime, timedelta
from pathlib import Path
from xml.etree import ElementTree as ET
from zoneinfo import ZoneInfo


YEAR = 2027
STATUS_HEADER = "SF System Maintainance Status"
IMPORTED_STATUS = "已导入"
STATUS_COLUMN_INDEX = 10  # Column K, zero-based.
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
COUNTRY_IDS = {
    "Argentina": "ar",
    "Australia": "au",
    "Austria": "at",
    "Bangladesh": "bd",
    "Belgium": "be",
    "Bolivia": "bo",
    "Bosnia & Herzegovina": "ba",
    "Brazil": "br",
    "Bulgaria": "bg",
    "Cambodia": "kh",
    "Chile": "cl",
    "Colombia": "co",
    "Croatia": "hr",
    "Czech": "cz",
    "Denmark": "dk",
    "Dominican Republic": "do",
    "Ecuador": "ec",
    "Finland": "fi",
    "France": "fr",
    "Germany - Munich": "de",
    "Chinese mainland": "cn-mainland",
    "Greece": "gr",
    "Hong Kong, China": "cn-hk",
    "Hungary": "hu",
    "India": "in",
    "Indonesia": "id",
    "Iraq": "iq",
    "Italy": "it",
    "Japan": "jp",
    "Jordan": "jo",
    "Korea": "kr",
    "Kuwait": "kw",
    "Lithuania": "lt",
    "Luxembourg": "lu",
    "Malaysia": "my",
    "Mexico": "mx",
    "Moldova": "md",
    "Morocco": "ma",
    "Myanmar": "mm",
    "Netherlands": "nl",
    "North Macedonia": "mk",
    "Norway": "no",
    "Oman": "om",
    "Pakistan": "pk",
    "Peru": "pe",
    "Philippines": "ph",
    "Poland": "pl",
    "Portugal": "pt",
    "Qatar": "qa",
    "Romania": "ro",
    "Russia": "ru",
    "Saudi Arabia": "sa",
    "Serbia": "rs",
    "Singapore": "sg",
    "Slovakia": "sk",
    "Spain": "es",
    "Sweden": "se",
    "Switzerland": "ch",
    "Taiwan, China": "tw",
    "Thailand": "th",
    "Tunisia": "tn",
    "Turkey": "tr",
    "UK": "uk",
    "Ukraine": "ua",
    "United Arab Emirates": "ae",
    "Venezuela": "ve",
    "Vietnam": "vn",
}
LOCATIONS = {
    "ar": [-64, -34], "au": [134, -25], "at": [14, 47.6], "bd": [90.4, 23.7], "be": [4.6, 50.8], "bo": [-64, -17], "ba": [17.8, 44],
    "br": [-52, -10], "bg": [25, 42.7], "kh": [105, 12.5], "cl": [-71, -33],
    "co": [-74, 4], "hr": [16.4, 45.1], "cz": [15.5, 49.8], "dk": [10, 56],
    "do": [-70.2, 18.7], "ec": [-78.2, -1.4], "fi": [26, 64], "fr": [2, 46],
    "de": [10, 51], "cn-mainland": [104, 35], "cn-hk": [114.17, 22.3], "gr": [22, 39], "hu": [19, 47], "id": [118, -2],
    "cn-mainland": [104, 35], "gr": [22, 39],
    "it": [12, 42.5], "jp": [138, 36], "jo": [36, 31], "kr": [127.8, 36],
    "lt": [24, 55.2], "my": [102, 4], "mx": [-102, 23], "md": [28.4, 47],
    "ma": [-6, 32], "mm": [96, 21], "mk": [21.7, 41.6], "no": [8, 61],
    "iq": [44, 33], "in": [78, 22], "om": [57, 21], "pk": [69, 30], "pe": [-75, -10], "ph": [122, 12],
    "pl": [19, 52], "pt": [-8, 39.5], "qa": [51.2, 25.3], "ro": [25, 46],
    "ru": [90, 60], "rs": [21, 44], "sa": [45, 24], "sg": [103.8, 1.3], "sk": [19.5, 48.7],
    "es": [-4, 40], "se": [18, 60], "ch": [8.2, 46.8], "tw": [121, 23.7], "th": [101, 15],
    "tn": [9, 34], "tr": [35, 39], "uk": [-2, 54], "ua": [32, 49], "ae": [54, 24], "ve": [-66, 7], "vn": [108, 16],
    "kw": [47.5, 29.3], "lu": [6.1, 49.8], "nl": [5.3, 52.1],
}


def column_number(reference):
    letters = re.match(r"([A-Z]+)", reference).group(1)
    number = 0
    for letter in letters:
        number = number * 26 + ord(letter) - 64
    return number


def cell_value(cell, shared_strings):
    cell_type = cell.attrib.get("t")
    value_node = cell.find("m:v", NS)
    raw_value = value_node.text if value_node is not None and value_node.text is not None else ""
    if cell_type == "s" and raw_value.isdigit():
        return shared_strings[int(raw_value)]
    if cell_type == "inlineStr":
        return "".join(node.text or "" for node in cell.findall(".//m:t", NS))
    return raw_value


def read_sheet_rows(workbook_path):
    with zipfile.ZipFile(workbook_path) as archive:
        shared_root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
        shared_strings = [
            "".join(node.text or "" for node in item.findall(".//m:t", NS))
            for item in shared_root.findall("m:si", NS)
        ]
        workbook_root = ET.fromstring(archive.read("xl/workbook.xml"))
        relations_root = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        relation_map = {
            relation.attrib["Id"]: relation.attrib["Target"]
            for relation in relations_root.findall(f"{{{PACKAGE_REL_NS}}}Relationship")
        }
        target = None
        for sheet in workbook_root.findall("m:sheets/m:sheet", NS):
            if sheet.attrib.get("name") == str(YEAR):
                target = relation_map[sheet.attrib[f"{{{REL_NS}}}id"]]
                break
        if target is None:
            raise ValueError(f"Workbook does not contain a {YEAR} sheet")
        sheet_path = target if target.startswith("xl/") else f"xl/{target.lstrip('/')}"
        sheet_root = ET.fromstring(archive.read(sheet_path))
        rows = []
        for row_node in sheet_root.findall("m:sheetData/m:row", NS):
            values = {}
            for cell in row_node.findall("m:c", NS):
                values[column_number(cell.attrib["r"])] = cell_value(cell, shared_strings)
            rows.append([values.get(index, "") for index in range(1, max(values, default=0) + 1)])
        return rows


def read_csv_rows(csv_path):
    with Path(csv_path).open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.reader(handle))


def excel_date(value):
    return (datetime(1899, 12, 30) + timedelta(days=float(value))).strftime("%Y-%m-%d")


def normalize_date(value):
    text = str(value).strip()
    if re.fullmatch(r"\d+(?:\.\d+)?", text):
        return excel_date(text)
    match = re.fullmatch(r"(\d{4})[/-](\d{1,2})[/-](\d{1,2})", text)
    if not match:
        return text
    year, month, day = (int(part) for part in match.groups())
    return f"{year:04d}-{month:02d}-{day:02d}"


def read_source_rows(source_path):
    if source_path.suffix.lower() == ".csv":
        return read_csv_rows(source_path)
    return read_sheet_rows(source_path)


def normalized_region(source):
    region = str(source.get("地区", "")).strip()
    if region in {"中国大陆"}:
        return "东亚"
    return region or "未分类"


def base_chinese_name(values, fallback):
    cleaned = sorted({str(value).strip() for value in values if str(value).strip()}, key=len)
    if not cleaned:
        return fallback
    first = cleaned[0]
    for separator in (" - ", "-"):
        if separator in first:
            return first.split(separator, 1)[0].strip()
    return first


def classify_record(record):
    text = " ".join(
        str(record.get(field, ""))
        for field in ("holiday_name", "remark", "scope_detail")
    ).lower()
    workday = bool(re.search(r"working day|workday|make-up work|调休上班|补班", text))
    adjustment = not workday and bool(re.search(
        r"substitut|replacement|observed|in lieu|补假|补休|调休|振替|共同休假", text
    ))
    approximate = bool(re.search(r"待确认|预计|tbc|tbd|to be confirmed|subject to", text))
    if workday:
        kind = "调休上班"
    elif adjustment:
        kind = "替代休息日"
    elif record["legal"] is False:
        kind = "非法定公共假期"
    elif record["legal"] is None:
        kind = "公共假期（法定性未标注）"
    else:
        kind = "法定公共假期"
    record.update({
        "off": not workday,
        "workday": workday,
        "adjustment": adjustment,
        "approx": approximate,
        "optional": record["scope"] == "部分员工适用",
        "kind": kind,
    })


def build_database(workbook_path):
    rows = read_source_rows(workbook_path)
    header_index = next(
        index for index, row in enumerate(rows[:30])
        if "Country" in row and "Date" in row and "Holiday Name" in row
    )
    headers = [str(value).strip() for value in rows[header_index]]
    if (
        len(headers) <= STATUS_COLUMN_INDEX
        or headers[STATUS_COLUMN_INDEX] != STATUS_HEADER
    ):
        raise ValueError(
            f"Expected {STATUS_HEADER!r} in worksheet column K (index {STATUS_COLUMN_INDEX})."
        )
    parsed = []
    excluded = {
        "not_imported": 0,
        "non_2027_date": 0,
        "temporary": 0,
        "invalid": 0,
        "adjustment": 0,
        "workday": 0,
    }
    for values in rows[header_index + 1:]:
        padded = values + [""] * max(0, len(headers) - len(values))
        source = {headers[index]: padded[index] for index in range(len(headers)) if headers[index]}
        status = str(values[STATUS_COLUMN_INDEX]).strip() if len(values) > STATUS_COLUMN_INDEX else ""
        if status != IMPORTED_STATUS:
            excluded["not_imported"] += 1
            continue
        country = str(source.get("Country", "")).strip()
        holiday_name = str(source.get("Holiday Name", "")).strip()
        date_value = str(source.get("Date", "")).strip()
        if not country or not holiday_name or not date_value:
            excluded["invalid"] += 1
            continue
        try:
            date = normalize_date(date_value)
        except (TypeError, ValueError):
            excluded["invalid"] += 1
            continue
        if not date.startswith(f"{YEAR}-"):
            excluded["non_2027_date"] += 1
            continue
        country_id = COUNTRY_IDS.get(country)
        if not country_id:
            raise ValueError(f"Missing country mapping: {country}")
        legal_text = str(source.get("是否为法定假期", "")).strip()
        legal = True if legal_text == "是" else False if legal_text == "否" else None
        record = {
            "country_id": country_id,
            "country_en": country,
            "country_zh_raw": str(source.get("国家", "")).strip(),
            "date": date,
            "holiday_name": holiday_name,
            "remark": str(source.get("Remark", "")).strip(),
            "region": normalized_region(source),
            "legal": legal,
            "scope": str(source.get("适用范围", "")).strip() or "全部员工适用",
            "scope_detail": str(source.get("适用范围说明", "")).strip(),
            "status": status or "未标注",
            "calendar_name": str(source.get("Name", "")).strip(),
        }
        classify_record(record)
        if record["workday"]:
            excluded["workday"] += 1
            continue
        if record["adjustment"]:
            excluded["adjustment"] += 1
            continue
        parsed.append(record)
    parsed.sort(key=lambda item: (item["date"], item["country_en"], item["holiday_name"]))
    grouped = {}
    for record in parsed:
        grouped.setdefault(record["country_id"], []).append(record)
    countries = []
    for country_id, records in grouped.items():
        english_name = records[0]["country_en"]
        chinese_name = base_chinese_name((record["country_zh_raw"] for record in records), english_name)
        region = records[0]["region"]
        holidays = []
        for record in sorted(records, key=lambda item: (item["date"], item["holiday_name"])):
            holidays.append({
                "date": record["date"],
                "name": record["holiday_name"],
                "off": True,
                "kind": record["kind"],
                "approx": record["approx"],
                "optional": record["optional"],
                "legal": record["legal"],
                "scope": record["scope"],
                "scope_detail": record["scope_detail"],
                "remark": record["remark"],
                "status": record["status"],
                "country_zh_raw": record["country_zh_raw"],
            })
        countries.append({
            "id": country_id,
            "zh": chinese_name,
            "en": english_name,
            "region": region,
            "location": LOCATIONS.get(country_id),
            "search_terms": sorted({
                record["country_zh_raw"] for record in records if record["country_zh_raw"]
            }),
            "note": f"数据来自 IHR Public Holiday Calendar Collection 的 {YEAR} 工作表，共纳入 {len(records)} 条记录。",
            "holidays": holidays,
        })
    countries.sort(key=lambda item: (item["region"], item["zh"], item["en"]))
    source_hash = hashlib.sha256(Path(workbook_path).read_bytes()).hexdigest().upper()
    refresh_time = datetime.now(ZoneInfo("Asia/Shanghai"))
    return {
        "metadata": {
            "year": YEAR,
            "source_file": Path(workbook_path).name,
            "source_sha256": source_hash,
            "generated_at": refresh_time.isoformat(timespec="seconds"),
            "updated_date": refresh_time.date().isoformat(),
            "refreshed_at": refresh_time.isoformat(timespec="seconds"),
            "country_count": len(countries),
            "record_count": len(parsed),
            "excluded": excluded,
            "regions": sorted({country["region"] for country in countries}),
        },
        "countries": countries,
    }


def main():
    root = Path(__file__).resolve().parent
    default_source = root / "data" / "holiday-database-2027-feishu.csv"
    if not default_source.exists():
        default_source = root / "data" / "holiday-database.xlsx"
    workbook = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else default_source
    output = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else root / "holiday-data-2027.js"
    if not workbook.exists():
        raise FileNotFoundError(f"Holiday database was not found: {workbook}")
    database = build_database(workbook)
    payload = json.dumps(database, ensure_ascii=False, separators=(",", ":"))
    output.write_text(f"window.HOLIDAY_DB_2027={payload};\n", encoding="utf-8")
    print(json.dumps(database["metadata"], ensure_ascii=False))


if __name__ == "__main__":
    main()
