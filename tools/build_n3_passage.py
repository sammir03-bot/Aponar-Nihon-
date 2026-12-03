#!/usr/bin/env python3
"""Phase 1 redesign generator for n3-passage.html.

Reads the preserved full-content source (tools/content/n3-passage-source.html),
splits it into 11 per-chapter JSON data files (assets/data/tnp/chN.json) plus a
chapter index (assets/data/tnp/index.json), and rewrites n3-passage.html as a
compact shell that lazy-renders ONLY the selected chapter + section.

Reading (見本文) cards are restructured: every Japanese sentence appears once,
with its Bengali translation and its grammar analysis attached as expandable
panels under that same sentence. Grammar units are matched to translation
units by their (normalized) Japanese text; unmatched grammar content is kept
in a trailing accordion inside the same card — nothing is deleted.

Run:  python3 tools/build_n3_passage.py
"""
from __future__ import annotations

import copy
import json
import re
from pathlib import Path

from lxml import html as LH
from lxml import etree

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "tools" / "content" / "n3-passage-source.html"
DATA_DIR = ROOT / "assets" / "data" / "tnp"
PAGE = ROOT / "n3-passage.html"

JP_RE = re.compile(r"[぀-ヿ一-鿿]")
PUNCT_RE = re.compile(r"[\s、。・「」『』（）()［］\[\]!！?？:：;；,，.．…―ー~〜'\"“”‘’।|/\\-]+")


def inner_html(el) -> str:
    parts = []
    if el.text:
        parts.append(el.text)
    for child in el:
        parts.append(LH.tostring(child, encoding="unicode", method="html"))
    return "".join(parts)


def clean_text(el, strip_rt: bool = True) -> str:
    el = copy.deepcopy(el)
    if strip_rt:
        for rt in el.xpath(".//rt"):
            rt.getparent().remove(rt)
    return re.sub(r"\s+", " ", el.text_content()).strip()


def norm_jp(el) -> str:
    """Normalized Japanese key: rt removed, whitespace/punctuation removed."""
    txt = clean_text(el)
    return PUNCT_RE.sub("", txt)


def is_jp_bearing(el) -> bool:
    if el.tag not in ("p", "blockquote"):
        return False
    return bool(JP_RE.search(clean_text(el)))


def demote_headings(container, mapping: dict[str, str]) -> None:
    for tag, new in mapping.items():
        for el in container.xpath(f".//{tag}"):
            el.tag = new


def strip_chapter_prefix(title_el) -> None:
    """Remove the repeated '第N章 … — ' prefix from a card title (in place)."""
    # Work on serialized inner HTML; the separator is a literal ' — ' text node.
    html_str = inner_html(title_el)
    if " — " in html_str:
        html_str = html_str.split(" — ", 1)[1]
        frag = LH.fragment_fromstring(html_str, create_parent="span")
        title_el.clear()
        if frag.text:
            title_el.text = frag.text
        for child in list(frag):
            title_el.append(child)


def split_blocks(body) -> list[tuple[str, object, list]]:
    """Split a card body into (h4 heading text, heading el, [elements]) blocks."""
    blocks: list[tuple[str, object, list]] = []
    current: tuple[str, object, list] | None = None
    for el in list(body):
        if el.tag == "h4":
            current = (clean_text(el), el, [])
            blocks.append(current)
        elif current is not None:
            current[2].append(el)
        else:
            current = ("", None, [el])
            blocks.append(current)
    return blocks


def parse_units(elems: list) -> tuple[list, list[tuple[object, list]]]:
    """Parse a translation/grammar region into (preamble elems, units).

    A unit is a heading (h5/h6) followed by content elements. A heading that is
    immediately followed by another heading is a part label, returned inside
    the units list as ('PART', heading_el).
    """
    preamble: list = []
    units: list[tuple[object, list]] = []
    i = 0
    # preamble: elements before the first heading
    while i < len(elems) and elems[i].tag not in ("h5", "h6"):
        preamble.append(elems[i])
        i += 1
    current: tuple[object, list] | None = None
    while i < len(elems):
        el = elems[i]
        if el.tag in ("h5", "h6"):
            nxt = elems[i + 1] if i + 1 < len(elems) else None
            if nxt is not None and nxt.tag in ("h5", "h6"):
                units.append(("PART", el))
                current = None
            else:
                current = (el, [])
                units.append(current)
        elif current is not None:
            current[1].append(el)
        i += 1
    return preamble, units


def restructure_reading_card(article) -> dict:
    """Merge the duplicated translation/grammar sentence lists of a 見本文 card."""
    stats = {"units": 0, "matched": 0, "unmatched_grammar": 0}
    body = article.xpath('.//div[contains(@class,"tnp-body")]')[0]
    blocks = split_blocks(body)
    intro_block = None
    text_block = None
    grammar_block = None
    tail_blocks: list[tuple[str, object, list]] = []
    for text, head_el, elems in blocks:
        if head_el is None:
            tail_blocks.append((text, head_el, elems))
        elif text.startswith("পরিচিতি"):
            intro_block = (text, head_el, elems)
        elif "grammar" in text:
            grammar_block = (text, head_el, elems)
        elif text.startswith("Text"):
            text_block = (text, head_el, elems)
        else:
            tail_blocks.append((text, head_el, elems))

    new_body = LH.Element("div")
    new_body.set("class", "tnp-body")

    # Intro: keep, heading demoted to h5
    if intro_block:
        h = copy.deepcopy(intro_block[1])
        h.tag = "h5"
        new_body.append(h)
        for el in intro_block[2]:
            new_body.append(copy.deepcopy(el))

    if text_block is not None:
        h = copy.deepcopy(text_block[1])
        h.tag = "h5"
        new_body.append(h)
        _, t_units = parse_units([copy.deepcopy(e) for e in text_block[2]])

        # Grammar units keyed by normalized Japanese text
        g_by_key: dict[str, list[list]] = {}
        g_unmatched: list[tuple[object, list]] = []
        if grammar_block is not None:
            g_pre, g_units = parse_units([copy.deepcopy(e) for e in grammar_block[2]])
            if g_pre:
                g_unmatched.append((None, g_pre))
            for label, elems in g_units:
                if label == "PART":
                    continue  # part labels duplicate the translation-side ones
                jp_el = next((e for e in elems if is_jp_bearing(e)), None)
                if jp_el is None:
                    g_unmatched.append((label, elems))
                    continue
                key = norm_jp(jp_el)
                rest = [e for e in elems if e is not jp_el]
                g_by_key.setdefault(key, []).append(rest)

        for label, elems in t_units:
            if label == "PART":
                p = LH.Element("p")
                p.set("class", "tnp-partlabel")
                frag = LH.fragment_fromstring(inner_html(elems), create_parent="span")
                if frag.text:
                    p.text = frag.text
                for child in list(frag):
                    p.append(child)
                new_body.append(p)
                continue
            stats["units"] += 1
            wrap = LH.Element("div")
            wrap.set("class", "tnp-sentence")
            lab = LH.Element("span")
            lab.set("class", "tnp-slabel")
            frag = LH.fragment_fromstring(inner_html(label), create_parent="span")
            if frag.text:
                lab.text = frag.text
            for child in list(frag):
                lab.append(child)
            wrap.append(lab)

            jp_elems = [e for e in elems if is_jp_bearing(e)]
            other_elems = [e for e in elems if e not in jp_elems]
            for e in jp_elems:
                wrap.append(e)

            grammar_rest = None
            if jp_elems:
                key = "".join(norm_jp(e) for e in jp_elems)
                # try full key, then first-sentence key
                bucket = g_by_key.get(key)
                if bucket is None and len(jp_elems) > 1:
                    bucket = g_by_key.get(norm_jp(jp_elems[0]))
                if bucket:
                    grammar_rest = bucket.pop(0)
                    stats["matched"] += 1

            toggles = LH.Element("div")
            toggles.set("class", "tnp-toggles")
            if other_elems:
                btn = LH.Element("button")
                btn.set("type", "button")
                btn.set("class", "tnp-tgl")
                btn.set("aria-expanded", "false")
                btn.text = "+ অর্থ"
                toggles.append(btn)
            if grammar_rest:
                btn = LH.Element("button")
                btn.set("type", "button")
                btn.set("class", "tnp-tgl")
                btn.set("aria-expanded", "false")
                btn.text = "+ Grammar"
                toggles.append(btn)
            if len(toggles):
                wrap.append(toggles)
            if other_elems:
                panel = LH.Element("div")
                panel.set("class", "tnp-panel")
                panel.set("data-panel", "bn")
                panel.set("hidden", "")
                for e in other_elems:
                    panel.append(e)
                wrap.append(panel)
            if grammar_rest:
                panel = LH.Element("div")
                panel.set("class", "tnp-panel")
                panel.set("data-panel", "gr")
                panel.set("hidden", "")
                for e in grammar_rest:
                    panel.append(e)
                wrap.append(panel)
            new_body.append(wrap)

        # Any grammar units that could not be matched stay in a trailing accordion
        leftover: list = list(g_unmatched)
        for bucket in g_by_key.values():
            for rest in bucket:
                leftover.append((None, rest))
                stats["unmatched_grammar"] += 1
        stats["unmatched_grammar"] += len(g_unmatched)
        if leftover:
            det = LH.Element("details")
            det.set("class", "tnp-acc")
            summ = LH.Element("summary")
            summ.text = "Grammar বিশ্লেষণ — সামগ্রিক / বাকি অংশ"
            det.append(summ)
            for label, elems in leftover:
                if label is not None and label != "PART":
                    h6 = copy.deepcopy(label)
                    h6.tag = "h6"
                    det.append(h6)
                for e in elems:
                    det.append(e)
            new_body.append(det)

    # Tail blocks -> closed accordions
    for text, head_el, elems in tail_blocks:
        if head_el is None:
            for el in elems:
                new_body.append(copy.deepcopy(el))
            continue
        det = LH.Element("details")
        det.set("class", "tnp-acc")
        summ = LH.Element("summary")
        frag = LH.fragment_fromstring(inner_html(head_el), create_parent="span")
        if frag.text:
            summ.text = frag.text
        for child in list(frag):
            summ.append(child)
        det.append(summ)
        for el in elems:
            el = copy.deepcopy(el)
            demote_headings(el, {"h5": "h6"}) if el.tag != "h5" else None
            if el.tag == "h5":
                el.tag = "h6"
            det.append(el)
        new_body.append(det)

    body.getparent().replace(body, new_body)
    return stats


def transform_card(article, kind: str) -> tuple[str, dict]:
    article = copy.deepcopy(article)
    stats = {}
    title = article.xpath('.//h3[contains(@class,"tnp-item-title")]')
    if title:
        title = title[0]
        strip_chapter_prefix(title)
        title.tag = "h4"
    if kind == "reading":
        stats = restructure_reading_card(article)
    else:
        body = article.xpath('.//div[contains(@class,"tnp-body")]')
        if body:
            demote_headings(body[0], {"h4": "h5", "h5": "h6"})
    return LH.tostring(article, encoding="unicode", method="html"), stats


def main() -> int:
    doc = LH.parse(str(SOURCE))
    sec = doc.xpath('//section[contains(@class,"tnp-section")]')[0]
    about_sub = sec.xpath('./p[contains(@class,"tnp-sub")]')[0]
    about_alert = sec.xpath('./div[contains(@class,"tnp-alert")]')[0]
    # Preserve the old index's per-type statistics list inside the About panel
    stats_html = ""
    nav = sec.xpath('./nav[contains(@class,"tnp-index")]')
    if nav:
        heads = nav[0].xpath('./h3')
        lists = nav[0].xpath('./ul')
        if len(heads) >= 2 and len(lists) >= 2:
            items = []
            for li in lists[1].xpath('./li'):
                a = li.xpath('./a')
                items.append(f"<li>{inner_html(a[0]) if a else inner_html(li)}</li>")
            stats_html = f"<h3>{inner_html(heads[1])}</h3><ul>{''.join(items)}</ul>"
    about_html = (
        f'<p class="tnp-sub">{inner_html(about_sub)}</p>'
        f'<div class="tnp-alert">{inner_html(about_alert)}</div>'
        f"{stats_html}"
    )

    chapters_meta = []
    report = {"reading": {}}
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    for ch_div in sec.xpath('./div[contains(@class,"tnp-chapter")]'):
        h3 = ch_div.xpath('./h3[contains(@class,"tnp-chapter-title")]')[0]
        pages_el = h3.xpath('.//*[contains(@class,"tnp-chapter-pages")]')
        pages_text = pages_el[0].text_content().strip() if pages_el else ""
        if pages_el:
            pages_el[0].getparent().remove(pages_el[0])
        title_html = inner_html(h3).strip()
        title_text = clean_text(h3)
        m = re.search(r"第(\d+)章", title_text)
        n = int(m.group(1)) if m else len(chapters_meta) + 1

        sections: dict[str, list[str]] = {"reading": [], "practice": [], "check": [], "review": []}
        for child in ch_div.iterchildren():
            if child.tag == "h4" and "tnp-group-label" in (child.get("class") or ""):
                p = LH.Element("p")
                p.set("class", "tnp-grouplabel")
                frag = LH.fragment_fromstring(inner_html(child), create_parent="span")
                if frag.text:
                    p.text = frag.text
                for c in list(frag):
                    p.append(c)
                sections["review"].append(LH.tostring(p, encoding="unicode", method="html"))
                continue
            if child.tag != "article":
                # Chapter-level notes (e.g. the 聴解 note in ch4/ch11) belong
                # to the review section — preserve them verbatim.
                if "tnp-note" in (child.get("class") or ""):
                    note = copy.deepcopy(child)
                    demote_headings(note, {"h4": "h5", "h5": "h6"})
                    sections["review"].append(
                        LH.tostring(note, encoding="unicode", method="html")
                    )
                continue
            cls = child.get("id") or ""
            if "tnp-sample-" in cls:
                kind = "reading"
            elif "tnp-yatte-" in cls:
                kind = "practice"
            elif "tnp-check-" in cls:
                kind = "check"
            else:
                kind = "review"
            card_html, stats = transform_card(child, kind)
            sections[kind].append(card_html)
            if kind == "reading":
                report["reading"][n] = stats

        payload = {
            "n": n,
            "titleHtml": title_html,
            "pages": pages_text,
            "sections": sections,
        }
        (DATA_DIR / f"ch{n}.json").write_text(
            json.dumps(payload, ensure_ascii=False), encoding="utf-8"
        )
        chapters_meta.append(
            {"n": n, "titleHtml": title_html, "titleText": title_text, "pages": pages_text,
             "counts": {k: len(v) for k, v in sections.items()}}
        )

    (DATA_DIR / "index.json").write_text(
        json.dumps({"chapters": chapters_meta, "aboutHtml": about_html}, ensure_ascii=False),
        encoding="utf-8",
    )
    build_shell(about_html, chapters_meta)
    print(json.dumps({"chapters": len(chapters_meta), "reading_stats": report["reading"]}, ensure_ascii=False))
    return 0


SHELL_CSS = """
.tnp-section{margin:0 0 14px}
body[data-theme="dark"] .tnp-section{background:#0c111d;border:1px solid var(--line);border-radius:16px;padding:12px 12px 4px}
body[data-theme="dark"] .tnp-sticky{background:#0c111d}
.tnp-notice-line{background:var(--yellow);color:#152038;border:1px solid var(--line);border-left:5px solid #e8a13a;border-radius:12px;padding:9px 12px;margin:0 0 10px;line-height:1.8;font-size:.94rem}
.tnp-notice-line rt{color:#315efb}
.tnp-about{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;margin:0 0 12px}
.tnp-about summary{font-weight:700;cursor:pointer;min-height:44px;display:flex;align-items:center}
.tnp-sub{color:var(--muted);margin:0 0 10px;line-height:1.9}
.tnp-alert{background:var(--yellow);color:#152038;border:1px solid var(--line);border-left:5px solid #e8a13a;border-radius:12px;padding:11px 13px;margin:0 0 12px;line-height:1.9}
.tnp-sticky{position:sticky;top:0;z-index:30;background:var(--bg);padding:8px 0 6px;border-bottom:1px solid var(--line)}
.tnp-selwrap{display:flex;gap:8px;align-items:center}
.tnp-selwrap>span{font-weight:700;white-space:nowrap}
#tnpChapter{flex:1;min-width:0;min-height:48px;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text);font-size:1rem;width:100%}
.tnp-tabs{display:flex;gap:6px;margin-top:6px}
.tnp-tab{flex:1;min-width:0;min-height:48px;padding:8px 4px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text);cursor:pointer;font-size:.9rem;line-height:1.6}
.tnp-tab.active{background:var(--blue);color:#fff;border-color:var(--blue)}
.tnp-chapter-title{font-size:1.3rem;line-height:2;border-bottom:3px solid var(--blue);padding-bottom:6px;margin:16px 0 12px}
.tnp-chapter-pages{font-size:.85rem;color:var(--muted);font-weight:600;white-space:nowrap}
.tnp-grouplabel{margin:18px 0 8px;font-size:1.05rem;font-weight:700;color:var(--blue);line-height:2}
.tnp-item{background:var(--card);border:1px solid var(--line);border-radius:15px;padding:16px;margin-bottom:14px}
.tnp-head{margin-bottom:6px}
.tnp-badge{display:inline-block;background:var(--blue);color:#fff;font-weight:800;font-size:.72rem;border-radius:999px;padding:2px 9px}
.tnp-item-title{margin:8px 0 2px;font-size:1.08rem;line-height:2}
.tnp-meta{color:var(--muted);margin:0;font-size:.9rem;line-height:1.9}
.tnp-body{line-height:1.9}
.tnp-body h5{margin:16px 0 6px;font-size:1.02rem;border-bottom:1px solid var(--line);padding-bottom:4px}
.tnp-body h6{margin:12px 0 4px;font-size:.95rem;color:var(--blue)}
.tnp-body p{margin:6px 0}
.tnp-jp{font-weight:700;font-size:1.25rem;line-height:1.9}
.tnp-bn{color:var(--muted)}
.tnp-answer{background:var(--green);color:#152038;border-radius:10px;padding:9px 12px}
.tnp-body blockquote{margin:10px 0;padding:10px 13px;background:var(--soft);border-left:4px solid var(--blue);border-radius:0 10px 10px 0}
.tnp-body blockquote p{margin:0}
.tnp-body blockquote.tnp-warn{background:var(--yellow);color:#152038;border-left-color:#e8a13a}
.tnp-blank{display:inline-block;min-width:3.2em;text-align:center;border-bottom:2px solid var(--blue);color:var(--blue);font-weight:800}
.tnp-table-wrap{overflow-x:auto;margin:10px 0}
.tnp-body table{border-collapse:collapse;width:100%;font-size:.92rem}
.tnp-body th,.tnp-body td{border:1px solid var(--line);padding:6px 9px;text-align:left;vertical-align:top;line-height:1.95}
.tnp-body th{background:var(--soft)}
.tnp-hr{border:0;border-top:1px solid var(--line);margin:14px 0}
.tnp-body ul,.tnp-body ol{margin:6px 0 10px;padding-left:22px}
.tnp-body li{margin:3px 0}
.tnp-partlabel{font-weight:800;color:var(--blue);margin:18px 0 4px;line-height:2}
.tnp-sentence{border-top:1px dashed var(--line);padding:10px 0 12px}
.tnp-slabel{display:inline-block;font-size:.78rem;font-weight:800;color:var(--blue);background:var(--soft);border-radius:999px;padding:1px 9px;margin-bottom:4px;line-height:1.9}
.tnp-toggles{display:flex;gap:8px;margin-top:6px}
.tnp-tgl{min-height:44px;padding:8px 16px;border:1px solid var(--line);border-radius:10px;background:var(--soft);color:var(--text);cursor:pointer;font-size:.95rem;font-weight:700}
.tnp-panel{margin-top:8px}
.tnp-panel[data-panel="gr"]{background:#fafbff;border:1px solid var(--line);border-radius:10px;padding:10px 12px}
body[data-theme="dark"] .tnp-panel[data-panel="gr"]{background:rgba(23,31,50,.9)}
.tnp-acc{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;margin:12px 0}
.tnp-acc summary{font-weight:700;cursor:pointer;min-height:44px;display:flex;align-items:center;line-height:1.9}
.tnp-prevnext{display:flex;gap:8px;margin:18px 0 6px}
.tnp-prevnext button{flex:1;min-height:48px;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text);cursor:pointer;font-size:1rem}
.tnp-prevnext button:disabled{opacity:.4;cursor:default}
.tnp-loading{color:var(--muted);padding:24px 0}
@media print{.tnp-sticky,.tnp-prevnext,.tnp-toggles{display:none}}
"""

SHELL_JS = """
(function(){
  var SECTIONS=[['reading','<ruby>見本文<rt>みほんぶん</rt></ruby> পড়া'],['practice','やってみよう！ অনুশীলন'],['check','Check যাচাই'],['review','まとめ পরীক্ষা']];
  var meta=window.__TNP_CHAPTERS__||[];
  var sel=document.getElementById('tnpChapter');
  var app=document.getElementById('tnpApp');
  var titleEl=document.getElementById('tnpChapterTitle');
  var tabsEl=document.getElementById('tnpTabs');
  var prevBtn=document.getElementById('tnpPrev');
  var nextBtn=document.getElementById('tnpNext');
  var cache={};
  var state={ch:1,section:'reading'};
  try{
    var q=new URLSearchParams(location.search);
    var qc=parseInt(q.get('ch')||'1',10);
    if(qc>=1&&qc<=meta.length)state.ch=qc;
    var qs=q.get('section');
    if(SECTIONS.some(function(s){return s[0]===qs}))state.section=qs;
  }catch(e){}
  meta.forEach(function(c){
    var o=document.createElement('option');
    o.value=String(c.n);
    o.textContent=c.titleText+' • '+c.pages;
    sel.appendChild(o);
  });
  SECTIONS.forEach(function(s){
    var b=document.createElement('button');
    b.type='button';b.className='tnp-tab';b.dataset.section=s[0];
    b.setAttribute('role','tab');
    b.innerHTML=s[1];
    b.addEventListener('click',function(){state.section=s[0];syncUrl();render();});
    tabsEl.appendChild(b);
  });
  sel.addEventListener('change',function(){state.ch=parseInt(sel.value,10);syncUrl();render(true);});
  prevBtn.addEventListener('click',function(){if(state.ch>1){state.ch--;syncUrl();render(true);}});
  nextBtn.addEventListener('click',function(){if(state.ch<meta.length){state.ch++;syncUrl();render(true);}});
  app.addEventListener('click',function(ev){
    var btn=ev.target.closest?ev.target.closest('.tnp-tgl'):null;
    if(!btn)return;
    var wrap=btn.closest('.tnp-sentence');
    if(!wrap)return;
    var isBn=btn.textContent.indexOf('অর্থ')>=0;
    var panel=wrap.querySelector(isBn?'.tnp-panel[data-panel="bn"]':'.tnp-panel[data-panel="gr"]');
    if(!panel)return;
    var open=panel.hasAttribute('hidden');
    if(open){panel.removeAttribute('hidden');}else{panel.setAttribute('hidden','');}
    btn.setAttribute('aria-expanded',String(open));
    btn.textContent=(open?'− ':'+ ')+(isBn?'অর্থ':'Grammar');
  });
  function syncUrl(){
    try{
      var u=new URL(location.href);
      u.searchParams.set('ch',String(state.ch));
      u.searchParams.set('section',state.section);
      history.replaceState(null,'',u);
    }catch(e){}
  }
  function render(scrollTop){
    sel.value=String(state.ch);
    var c=meta[state.ch-1];
    titleEl.innerHTML=c.titleHtml+' <span class="tnp-chapter-pages">'+c.pages+'</span>';
    Array.prototype.forEach.call(tabsEl.children,function(b){
      b.classList.toggle('active',b.dataset.section===state.section);
      b.setAttribute('aria-selected',String(b.dataset.section===state.section));
    });
    prevBtn.disabled=state.ch<=1;
    nextBtn.disabled=state.ch>=meta.length;
    function show(data){
      var parts=data.sections[state.section]||[];
      app.innerHTML=parts.length?parts.join('\\n'):'<p class="tnp-loading">এই অধ্যায়ে এই অংশটি নেই।</p>';
      if(scrollTop){document.querySelector('.tnp-sticky').scrollIntoView();}
    }
    if(cache[state.ch]){show(cache[state.ch]);return;}
    app.innerHTML='<p class="tnp-loading">লোড হচ্ছে…</p>';
    fetch('assets/data/tnp/ch'+state.ch+'.json')
      .then(function(r){if(!r.ok)throw new Error('load failed');return r.json();})
      .then(function(data){cache[state.ch]=data;show(data);})
      .catch(function(){app.innerHTML='<p class="tnp-loading">লোড করা যায়নি — connection দেখে আবার চেষ্টা করুন।</p>';});
  }
  render(false);
})();
"""


def build_shell(about_html: str, chapters_meta: list) -> None:
    src = SOURCE.read_text(encoding="utf-8")
    # Compact header: one-line subtitle
    src = re.sub(
        r'<div class="sub">.*?</div>',
        '<div class="sub">অধ্যায় ধরে passage পড়ুন, অনুশীলন করুন, নিজেকে যাচাই করুন — বইয়ের page নম্বরসহ।</div>',
        src, count=1, flags=re.S,
    )
    options_note = ""
    main = (
        '<main id="main-content">\n'
        f'<style id="try-n3-passage-css">{SHELL_CSS}</style>\n'
        '<section class="tnp-section" id="try-n3-passage" aria-labelledby="tnp-heading">\n'
        '<p class="tnp-notice-line" id="tnp-heading">⚠️ এই page-এর সব উত্তর ব্যাকরণ ধরে ধরে derived — <strong>যাচাইকৃত নয়</strong>; বইয়ের আসল answer key আলাদা '
        '<ruby>別冊<rt>べっさつ</rt></ruby> (supplement) বইতে।</p>\n'
        f'<details class="tnp-about"><summary>About this book — বিস্তারিত হিসাব ও সীমাবদ্ধতা</summary>{about_html}</details>\n'
        '<div class="tnp-sticky">'
        '<label class="tnp-selwrap"><span>অধ্যায়</span>'
        '<select id="tnpChapter" aria-label="অধ্যায় বেছে নিন"></select></label>'
        '<div class="tnp-tabs" id="tnpTabs" role="tablist" aria-label="অংশ বেছে নিন"></div>'
        '</div>\n'
        '<h2 class="tnp-chapter-title" id="tnpChapterTitle"></h2>\n'
        '<div id="tnpApp" aria-live="polite"><p class="tnp-loading">লোড হচ্ছে…</p></div>\n'
        '<nav class="tnp-prevnext"><button id="tnpPrev" type="button">← আগের অধ্যায়</button>'
        '<button id="tnpNext" type="button">পরের অধ্যায় →</button></nav>\n'
        '</section>\n'
        f'<script>window.__TNP_CHAPTERS__={json.dumps(chapters_meta, ensure_ascii=False)};</script>\n'
        f'<script>{SHELL_JS}</script>\n'
        '</main>'
    )
    out = re.sub(r'<main id="main-content">.*?</main>', lambda m: main, src, count=1, flags=re.S)
    if out == src:
        raise RuntimeError("main replacement failed")
    PAGE.write_text(out, encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
