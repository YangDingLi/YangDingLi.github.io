#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
从招投标智能体的真实数据库中抽取一份只读快照,供个人主页的纯前端 Demo 使用。
数据来源: backend/data/app.db (SQLite)
输出: demos/tendering/data.js  ->  window.TENDER_DATA = {...}
"""
import json
import sqlite3
import os
from collections import Counter, defaultdict

DB = os.environ.get(
    "TENDER_DB",
    "/Users/yangdingli/Documents/work/delivery/tendering-bidding-agent-dev-ydl/backend/data/app.db",
)
DICT_DIR = os.path.dirname(DB)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "data.js")

os.makedirs(os.path.dirname(OUT), exist_ok=True)
con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
con.row_factory = sqlite3.Row


def load_dict(name, code_key="item_code", name_key="item_name"):
    path = os.path.join(DICT_DIR, name)
    if not os.path.exists(path):
        return {}
    d = json.load(open(path, encoding="utf-8"))
    return {i[code_key]: i[name_key] for i in d.get("items", [])}


REGION = load_dict("region_dicts.json")
REGION = {k.replace("REG_", ""): v for k, v in REGION.items()}
METHOD = load_dict("purchasing_method_dicts.json")


SUFFIX = ("壮族自治区", "回族自治区", "维吾尔自治区", "特别行政区", "自治区", "省", "市")


def short_province(name):
    for suf in SUFFIX:
        if name.endswith(suf) and len(name) > len(suf) + 1:
            return name[: -len(suf)]
    return name


# 省级简称表,用于把「广东省广州市」这类拼接值归一
_PROV = []
for code, name in REGION.items():
    if len(code) == 6 and code.endswith("0000"):
        _PROV.append(short_province(name))
_PROV = sorted(set(_PROV), key=len, reverse=True)


def clean_region(raw):
    if not raw:
        return "未标注"
    head = str(raw).split("|")[0].strip()
    if head.isdigit():
        head = REGION.get(head, head)
    for p in _PROV:
        if head.startswith(p):
            return p
    return short_province(head)


def clean_method(raw):
    if not raw:
        return "未标注"
    if raw in METHOD:
        return METHOD[raw]
    return raw


rows = con.execute(
    """
    SELECT id, title, summary, budget, deadline, published_at, region,
           purchasing_method, source_type
    FROM tender_notices
    """
).fetchall()

assess = {}
for r in con.execute(
    "SELECT notice_id, suggested_lane, rule_recall_json, semantic_review_json FROM notice_discovery_assessments ORDER BY created_at DESC"
):
    if r["notice_id"] in assess:
        continue  # 同一标讯多次评估,取最新一条
    try:
        rule = json.loads(r["rule_recall_json"] or "{}")
    except Exception:
        rule = {}
    try:
        sem = json.loads(r["semantic_review_json"] or "{}")
    except Exception:
        sem = {}
    assess[r["notice_id"]] = {
        "score": rule.get("final_score"),
        "lane": r["suggested_lane"],
        "veto": bool(rule.get("veto_triggered")),
        "veto_threshold": rule.get("veto_threshold"),
        "summary": (sem.get("summary") or "").strip(),
        "signals": [str(s) for s in (sem.get("signals") or [])][:3],
        "unknowns": [str(s) for s in (rule.get("unknowns") or [])][:4],
    }

notices = []
for r in rows:
    a = assess.get(r["id"], {})
    budget = r["budget"] or 0
    summary = a.get("summary") or (r["summary"] or "")
    notices.append(
        {
            "id": r["id"],
            "title": (r["title"] or "").strip(),
            "region": clean_region(r["region"]),
            "method": clean_method(r["purchasing_method"]),
            "budget": round(budget, 1) if budget else None,
            "deadline": (r["deadline"] or "")[:10],
            "published": (r["published_at"] or "")[:10],
            "score": round(a["score"], 1) if isinstance(a.get("score"), (int, float)) else None,
            "lane": a.get("lane") or "unassessed",
            "veto": a.get("veto", False),
            "summary": summary[:300],
            "signals": [x[:120] for x in a.get("signals", [])][:3],
            "unknowns": [x[:100] for x in a.get("unknowns", [])][:3],
        }
    )

# 排序:有评分优先,再按分数降序
notices.sort(key=lambda n: (n["score"] is None, -(n["score"] or 0)))

opp_rows = con.execute(
    """
    SELECT title, purchaser, budget, region, value_level, decision_stage, urgency, status
    FROM opportunities ORDER BY budget DESC
    """
).fetchall()
opportunities = [
    {
        "title": o["title"],
        "purchaser": o["purchaser"],
        "budget": round(o["budget"], 1) if o["budget"] else None,
        "region": clean_region(o["region"]),
        "level": o["value_level"],
        "stage": o["decision_stage"],
        "urgency": o["urgency"],
        "status": o["status"],
    }
    for o in opp_rows
]

sections = [
    {"level": s["level"], "title": (s["title"] or "").strip()[:60], "page": s["page_start"]}
    for s in con.execute(
        "SELECT level, title, page_start FROM document_sections ORDER BY sort_order"
    )
]

reqs = [
    {
        "name": (q["name"] or "").strip()[:120],
        "type": q["type"],
        "mandatory": bool(q["mandatory"]),
        "level": q["consequence_level"] or "",
        "coverage": q["coverage_status"] or "",
    }
    for q in con.execute(
        "SELECT name, type, mandatory, consequence_level, coverage_status FROM requirements ORDER BY type, id"
    )
]

# 统计
by_region = Counter(n["region"] for n in notices).most_common(8)
by_method = Counter(n["method"] for n in notices).most_common(6)
lanes = Counter(n["lane"] for n in notices)
scored = [n["score"] for n in notices if n["score"] is not None]
known_budget = [n["budget"] for n in notices if n["budget"]]

trend = defaultdict(lambda: {"total": 0, "candidate": 0})
for n in notices:
    if n["published"]:
        m = n["published"][:7]
        trend[m]["total"] += 1
        if n["lane"] == "candidate":
            trend[m]["candidate"] += 1
trend_series = [{"month": k, **v} for k, v in sorted(trend.items())][-12:]

data = {
    "meta": {
        "project": "招投标智能体",
        "source": "backend/data/app.db 只读快照",
        "disclaimer": "页面数据来自项目真实数据库,仅用于作品演示,不含任何可复用凭证。",
    },
    "kpi": {
        "notices": len(notices),
        "assessed": sum(1 for n in notices if n["score"] is not None),
        "candidates": lanes.get("candidate", 0),
        "vetoed": sum(1 for n in notices if n["veto"]),
        "avgScore": round(sum(scored) / len(scored), 1) if scored else 0,
        "budgetSumWan": round(sum(known_budget), 1) if known_budget else 0,
        "opportunities": len(opportunities),
        "requirements": len(reqs),
        "sections": len(sections),
        "regions": len({n["region"] for n in notices}),
    },
    "lanes": [{"name": k, "count": v} for k, v in lanes.most_common()],
    "byRegion": [{"name": k, "count": v} for k, v in by_region],
    "byMethod": [{"name": k, "count": v} for k, v in by_method],
    "trend": trend_series,
    "notices": notices,
    "opportunities": opportunities,
    "sections": sections,
    "requirements": reqs,
}

with open(OUT, "w", encoding="utf-8") as f:
    f.write("/* 由项目真实数据库 app.db 抽取,请勿手工编辑 */\n")
    f.write("window.TENDER_DATA = ")
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")

print(f"写出 {OUT}  {os.path.getsize(OUT)/1024:.1f} KB")
print("标讯", len(notices), "有评分", len(scored), "商机", len(opportunities))
print("KPI", data["kpi"])
print("泳道", data["lanes"])
print("区域", data["byRegion"])
