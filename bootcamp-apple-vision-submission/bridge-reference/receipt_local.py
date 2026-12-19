#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""レシートのローカル文字認識: macOS Apple Vision を使用。外部 API へ送信しません。

使い方:
  python3 receipt_local.py IMG_7413.jpg
  -> IMG_7413_ocr.json, IMG_7413_ocr.html

必要なライブラリ (macOS): python3 -m pip install pyobjc-framework-Vision
Linux の検証用フォールバック: python3 -m pip install opencv-python pytesseract
  (日本語を含む Tesseract 言語データも必要)

検証済みではない認識結果を正解として確定しません。必ず確認して保存してください。
"""
from __future__ import annotations
import argparse
import html
import json
import platform
import re
import sys
from dataclasses import dataclass, asdict
from pathlib import Path
from statistics import median

@dataclass
class Line:
    text: str
    x: float
    y: float  # 上から下へ 0..1
    width: float
    height: float
    confidence: float


def recognize_apple(path: Path) -> list[Line]:
    """Apple Vision. OCR happens on the Mac, not on Google's servers."""
    from Foundation import NSURL
    import Vision
    request = Vision.VNRecognizeTextRequest.alloc().init()
    request.setRecognitionLevel_(Vision.VNRequestTextRecognitionLevelAccurate)
    request.setRecognitionLanguages_(["ja-JP", "en-US"])
    request.setUsesLanguageCorrection_(False)  # 印字を勝手に一般語へ置換しにくくする
    handler = Vision.VNImageRequestHandler.alloc().initWithURL_options_(
        NSURL.fileURLWithPath_(str(path.resolve())), None
    )
    ret = handler.performRequests_error_([request], None)
    if isinstance(ret, tuple):
        ok, err = ret
    else:
        ok, err = ret, None
    if not ok:
        raise RuntimeError(f"Apple Vision が実行できませんでした: {err}")
    out = []
    for obs in (request.results() or []):
        candidates = obs.topCandidates_(1)
        if not candidates:
            continue
        candidate = candidates[0]
        box = obs.boundingBox()
        out.append(Line(
            text=str(candidate.string()),
            x=float(box.origin.x),
            y=float(1 - box.origin.y - box.size.height),
            width=float(box.size.width),
            height=float(box.size.height),
            confidence=float(candidate.confidence()),
        ))
    return out


def recognize_tesseract(path: Path) -> list[Line]:
    """Tesseract fallback is for comparison, not a guarantee of accuracy."""
    import cv2
    import pytesseract
    from pytesseract import Output
    image = cv2.imread(str(path))
    if image is None:
        raise ValueError("画像を開けませんでした")
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    bg = cv2.GaussianBlur(gray, (0, 0), 40)
    normalized = cv2.divide(gray, bg, scale=220)
    d = pytesseract.image_to_data(normalized, lang="jpn+eng", config="--oem 1 --psm 11", output_type=Output.DICT)
    height, width = normalized.shape[:2]
    out = []
    for i, word in enumerate(d["text"]):
        word = word.strip()
        if not word:
            continue
        try:
            conf = max(0.0, min(1.0, float(d["conf"][i]) / 100))
        except (ValueError, TypeError):
            conf = 0.0
        out.append(Line(word, d["left"][i]/width, d["top"][i]/height,
                        d["width"][i]/width, d["height"][i]/height, conf))
    return out


def group_lines(blocks: list[Line]) -> list[dict]:
    """同じ高さの文字を左から右に並べる。原文は保持。"""
    if not blocks:
        return []
    heights = [b.height for b in blocks if 0 < b.height < .1]
    tolerance = max(.006, min(.018, median(heights)*.42 if heights else .01))
    ordered = sorted(blocks, key=lambda b: (b.y + b.height/2, b.x))
    groups = []
    for b in ordered:
        cy = b.y + b.height/2
        best = None
        for g in reversed(groups):
            if abs(cy-g["cy"]) <= max(tolerance, b.height*.42):
                best=g;break
            if g["cy"] < cy - .07: break
        if best is None:
            groups.append({"cy":cy,"blocks":[b]})
        else:
            best["blocks"].append(b)
            best["cy"] = sum(x.y + x.height/2 for x in best["blocks"])/len(best["blocks"])
    result = []
    for g in sorted(groups,key=lambda x:x["cy"]):
        bs=sorted(g["blocks"],key=lambda b:b.x)
        pieces=[]
        for j,b in enumerate(bs):
            if j and b.x > bs[j-1].x + bs[j-1].width + .06:
                pieces.append("   ")
            elif j:
                pieces.append(" ")
            pieces.append(b.text)
        result.append({"text":"".join(pieces).strip(), "segments":[asdict(b) for b in bs],
                       "y":g["cy"], "confidence":min(b.confidence for b in bs)})
    return result


def normalize(s: str) -> str:
    return (s.translate(str.maketrans("０１２３４５６７８９，￥", "0123456789,¥"))
             .replace("，", ",").replace("：", ":").replace("％", "%").replace("＠", "@"))

# 金額は¥マークを優先。表中の単価(@148)、電話、日付等を商品価格にしない。
MONEY = re.compile(r"[¥\￥]\s*([0-9]{1,3}(?:\s*[,，．.]\s*[0-9]{3}|[ ]+[0-9]{3})+|[0-9]{1,6})")
PRICE_AT_END = re.compile(r"(?<!\d)(\d{1,3}(?:,\d{3})+|\d{2,6})\s*(?:円)?\s*$")
DATE = re.compile(r"(20\d{2})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})")
NON_ITEM = re.compile(r"(小計|税抜|税額|消費税|合計|対象額|釣銭|お釣|預り|お預|現金|決済|支払|クレジット|Master|カード|ポイント|店:|レジ\s*No|TEL|電話|FAX|住所|郵便|〒|商品コード|商品番号|バーコード|JAN|品番|SKU|領収|登録番号|No:)", re.I)
PRODUCT_CODE = re.compile(r"^(?:P\s*\d{8,}|(?:JAN|商品(?:コード|番号)|品番|SKU)\s*[:：#-]?\s*[A-Z0-9-]{6,})$", re.I)
DISCOUNT = re.compile(r"(?:割引|値引|値下げ|クーポン|discount|\bOFF\b)", re.I)
SIGNED_DISCOUNT = re.compile(r"[-−]\s*[¥￥]?\s*(\d{1,3}(?:,\d{3})+|\d{1,6})\s*(?:円)?\s*$")
QUANTITY_DETAIL = re.compile(r"^[（(]?\s*(\d{1,2})\s*(?:個(?:入り|入|り)?|点|本|袋|パック|枚|箱|杯|食|組)\s*[xX×*]\s*@\s*[¥￥]?\s*(\d{1,3}(?:,\d{3})+|\d{1,6})\s*(?:円)?\s*[）)]?$")


def money_and_name(text: str, segs: list[dict]) -> tuple[int|None,str]:
    t=normalize(text)
    candidates=list(MONEY.finditer(t))
    if candidates:
        m=candidates[-1]
        val=int(re.sub(r"[,，．.\s]", "", m.group(1)))
        # Apple Vision は商品名・価格を1ブロック、または左右別々に返す
        return val, t[:m.start()].strip()
    # ¥ が欠けた場合: 右側の数字だけを価格候補にする
    if segs:
        for b in reversed(segs):
            v=normalize(b["text"])
            m=PRICE_AT_END.search(v)
            if m and (b["x"] > .55 or len(segs)==1 and re.search(r"[ぁ-んァ-ヶ一-龥]", v[:m.start()])):
                val=int(m.group(1).replace(",", ""))
                pos=t.rfind(b["text"])
                return val, t[:pos].strip()+" "+v[:m.start()].strip() if pos>=0 else t[:m.start()].strip()
    return None,t


def classify(name: str) -> str:
    if re.search(r"(歯間|歯ブラシ|クリニカ|ソフィ|レジ袋|デオコ|洗剤|シャンプー|サニタリー)", name):
        return "日用品"
    return "食品"


# 印字された「商品行」と「レシートの管理情報・オプション」を分ける。
# 「@ ナンセット ¥300」は、¥300を含んでも別商品の行ではない。
META = re.compile(
    r"(レシート\s*#?|伝票\s*#?|店舗\s*#?|店番|店員|担当|扱者|担当者|"
    r"テーブル|卓番|席番|端末|注文番号|オーダー|レジ\s*(?:#|No|番号)|"
    r"電話|TEL|FAX|住所|郵便|〒|商品コード|商品番号|バーコード|JAN|品番|SKU|取引番号|登録番号|カード|クレジット|Verifone|Master|VISA|"
    r"お釣|釣銭|お預|預り|決済|支払方法|領収|ポイント|現金|"
    r"ご利用ありがとう|ありがとうございます|バーコード|承認番号)",re.I)
OPTION = re.compile(r"^[\s※*・（(]*[@＠]|^\s*[0-9０-９]+\s*辛\b|^\s*(?:トッピング|辛さ|オプション|サイズ変更)\s*[:：]",re.I)
SUBTOTAL = re.compile(r"小\s*計|商品\s*計|税抜\s*合計")
TOTAL = re.compile(r"(?<!小)合\s*計|お買[い上げ]*合\s*計|支払\s*総?額")
TAX = re.compile(r"税|対象額|課税|免税")
COUNT_ONLY = re.compile(r"^(?:[＠@]?\s*[0-9,]+\s*[×xX*]\s*\d+\s*個?|\d+\s*点|[０-９0-9]+\s*名)$")


def price_list(text: str) -> list[int]:
    s=normalize(text)
    return [int(re.sub(r'[,，．.\s]', '', m.group(1))) for m in MONEY.finditer(s)]


def standalone_yen_amount(text: str) -> int | None:
    """A yen amount printed on its own OCR line, e.g. '¥89'.

    Only use an unambiguous yen-marked amount. A lone number may be a
    register number, item quantity, or another receipt field.
    """
    s = normalize(text).strip()
    if not re.fullmatch(r"¥\s*(?:\d{1,3}(?:\s*,\s*\d{3})+|\d{1,6})", s):
        return None
    values = price_list(s)
    return values[0] if len(values) == 1 else None


def clean_product_name(text: str) -> str:
    s=normalize(text).strip(' ・<＜>＞＊※')
    return re.sub(r"^(?:(?:名称|品名)\s*)+", "", s).strip()


def probable_product_name(text: str) -> bool:
    s=clean_product_name(text)
    if PRODUCT_CODE.fullmatch(s):
        return False
    if len(s)<2 or NON_ITEM.search(s) or META.search(s) or OPTION.search(s) or TAX.search(s) or SUBTOTAL.search(s) or TOTAL.search(s):
        return False
    if DATE.search(s) or re.search(r'\b\d{1,2}:\d{2}\b',s) or COUNT_ONLY.fullmatch(s):
        return False
    if re.fullmatch(r'[\s\W\d,¥￥]+',s):
        return False
    return bool(re.search(r'[ぁ-んァ-ヶ一-龥A-Za-z]',s))


def parse(blocks: list[Line]) -> dict:
    """構造認識。実際のOCR原文を保持し、根拠のない商品名を創作しない。"""
    rows=group_lines(blocks)
    products=[]; tax={}; purchase_date='';store='';subtotal=None;total=None
    pending=[]; unpriced_names=[]; price_only=[]; raw=[]; issues=[]; options=[]
    in_summary=False
    inclusive_tax=False
    used_summary_amount_rows = set()  # 同じ金額行を別の税項目に使い回さない
    for row_index, row in enumerate(rows):
        t=normalize(row['text']).strip()
        if not t: continue
        raw.append(row['text'])
        date=DATE.search(t)
        if date and not purchase_date:
            purchase_date='%04d-%02d-%02d' % tuple(map(int,date.groups()))
        if not store and re.search(r'[^\s#\d]{2,}(?:支店|本店|店舗|店)$',t) and not re.search(r'店[舗番:]|レジ|取扱',t):
            store=t
        # 決済額、税額、伝票番号を決して商品として拾わない。
        amounts=price_list(t)
        price,name=money_and_name(t,row['segments'])
        if SUBTOTAL.search(t):
            if price is not None: subtotal=price
            pending.clear(); in_summary=True
            continue
        if TOTAL.search(t) and not TAX.search(t):
            if price is not None:total=price
            pending.clear(); in_summary=True
            continue
        if TAX.search(t):
            if re.search(r"(?:内消費税|内税)", t):
                inclusive_tax=True
            rate='10' if re.search(r'10\s*%',t) else '8' if re.search(r'8\s*%',t) else 'other'
            tax_price = price
            # Apple Vision may split the tax label and its amount into two
            # lines. E.g. '¥89' / '10%税額', or '10%税額' / '¥89'.
            # Only pair immediately adjacent, yen-marked, unused rows, after
            # the subtotal. Keep the existing same-line recognition intact.
            if tax_price is None and in_summary:
                for neighbor_index in (row_index - 1, row_index + 1):
                    if not (0 <= neighbor_index < len(rows)):
                        continue
                    if neighbor_index in used_summary_amount_rows:
                        continue
                    candidate = standalone_yen_amount(rows[neighbor_index]['text'])
                    if candidate is not None:
                        tax_price = candidate
                        used_summary_amount_rows.add(neighbor_index)
                        break
            if ('対象額' in t or '課税' in t) and len(amounts)>=2:
                tax[f'taxable_{rate}']=amounts[-2]
                tax[f'tax_{rate}']=amounts[-1]
            elif ('対象額' in t or '課税' in t) and tax_price is not None:
                tax[f'taxable_{rate}']=tax_price
            elif tax_price is not None:
                tax[f'tax_{rate}']=tax_price
            pending.clear()
            continue
        if PRODUCT_CODE.fullmatch(t):
            # 商品コードは直前の商品との位置関係を切らない。
            continue
        quantity_detail=QUANTITY_DETAIL.fullmatch(t)
        if quantity_detail:
            if products:
                quantity=int(quantity_detail.group(1))
                unit_price=int(quantity_detail.group(2).replace(',', ''))
                products[-1]['quantity']=quantity
                products[-1]['unitPrice']=unit_price
                if unit_price*quantity != int(products[-1].get('price', products[-1]['amount'])):
                    issues.append(f"{products[-1]['name']} の数量×単価と商品行価格が一致しません。印字を確認してください")
            continue
        if DISCOUNT.search(t):
            if not products:
                issues.append(f"商品に割り当てられない割引行があります: {t}")
                continue
            product=products[-1]
            rate=re.search(r"(\d+(?:\.\d+)?)\s*%", t)
            if rate:
                product['discountRate']=rate.group(1)+'%'
            amount_match=SIGNED_DISCOUNT.search(t)
            discount=int(amount_match.group(1).replace(',', '')) if amount_match else None
            if discount is None and re.search(r"(?:割引額|値引額|値下げ額)", t):
                marked=price_list(t)
                if marked:
                    discount=marked[-1]
            if discount is not None:
                previous=int(product.get('discountAmount', 0))
                product['discountAmount']=previous+discount
                base=int(product.get('price', product['amount']))
                if product['discountAmount']<=base:
                    product['discountedPrice']=base-product['discountAmount']
                    product['amount']=product['discountedPrice']
            pending.clear()
            continue
        if PRODUCT_CODE.fullmatch(t):
            pending.clear()
            continue
        if META.search(t) or NON_ITEM.search(t) or date or re.search(r'\d{2}:\d{2}',t):
            pending.clear()
            continue
        if COUNT_ONLY.fullmatch(t):
            q=re.search(r'[×xX*]\s*(\d+)\s*個?',t)
            if q and products: products[-1]['quantity']=int(q.group(1))
            continue
        # <¥300> は追加オプション価格の表記。近くの品名に誤結合しない。
        if re.search(r'[<＜]\s*[¥￥]?\s*\d',t):
            prefix=re.split(r'[<＜]\s*[¥￥]?',t, maxsplit=1)[0].strip()
            if probable_product_name(prefix):
                unpriced_names.append(prefix)
            options.append(t)
            continue
        if OPTION.search(t):
            options.append(t)
            # オプション価格は商品行ではない。「@○○¥300」は別計上しない。
            continue
        # 小計以降の行は原則として商品ではない。領収情報が混入しても守る。
        if in_summary:continue
        if price is not None:
            name=clean_product_name(name).strip(' ・　＜<>＞（)()')
            name=re.sub(r'\s+(?:特|外|内)\s*$', '', name).strip()
            if probable_product_name(name):
                matched_name=name
            elif pending:
                # 前行に名前だけあれば、縦方向に近いときだけ対応付ける。
                candidates=[p for p in pending if 0 <= row['y']-p['y'] < .035]
                matched_name=candidates[-1]['name'] if candidates else ''
            else:
                matched_name=''
            if matched_name and 0<price<100000:
                products.append({'name':matched_name,'quantity':1,'amount':price,'price':price,
                                 'category':classify(matched_name),
                                 'confidence':round(row['confidence'],3),'raw':t})
                pending.clear()
            elif not matched_name and price is not None:
                price_only.append(price)
            continue
        # 価格が読み取れず、名前だけ取れた場合は後続の金額行と突き合わせる。
        if probable_product_name(t) and len(t)<70:
            pending.append({'name':t,'y':row['y'],'confidence':round(row['confidence'],3)})
            unpriced_names.append(t)
            pending=pending[-3:]

    # OCRが商品行の価格を読めない場合、小計から商品価格を作らない。
    unpriced_names=[n for n in dict.fromkeys(unpriced_names)
                    if n and not any(n==p['name'] for p in products)]
    item_sum=sum(int(i['amount']) for i in products)
    known_tax=sum(v for k,v in tax.items() if k.startswith('tax_'))
    # 合計行が「¥1,375」から「¥1」と誤認されたような場合、
    # 1円を確定値として返さない。小計+税額はあくまで確認用の候補。
    recognized_total=total
    suggested_total=None
    if (total is not None and subtotal is not None and known_tax>0
            and subtotal>=100 and 0<=total<max(10, subtotal*0.05)):
        suggested_total=subtotal+known_tax
        issues.append(f'支払合計を{total}円と認識しましたが、極端に小さいため不確実です。'
                      f'小計{subtotal}円＋税額{known_tax}円＝{suggested_total}円を確認用候補とします。'
                      '値引き等がある場合は異なる可能性があります。写真を確認してください')
        total=None
    if not products:issues.append('商品行を抽出できませんでした。画像に写っている商品名を確認してください')
    if subtotal is None:issues.append('小計を認識できませんでした')
    elif subtotal != item_sum:issues.append(f'商品合計 {item_sum}円とレシート小計 {subtotal}円が一致しません')
    if total is None and suggested_total is None:issues.append('支払合計を認識できませんでした')
    elif total is not None and subtotal is not None and known_tax and total!=subtotal+known_tax and not (inclusive_tax and total==subtotal):
        issues.append(f'小計{subtotal}円＋税額{known_tax}円と支払合計{total}円が一致しません')
    if any(i['confidence']<.7 for i in products):issues.append('認識の確信度が低い商品があります')
    return {'format':'stock-receipt-offline-v1','source':'local_ocr_unverified',
            'verified':False,'date':purchase_date,'store':store,'items':products,
            'subtotal':subtotal,'tax':tax,'paidTotal':total,
            'recognizedPaidTotal':recognized_total,'suggestedPaidTotal':suggested_total,'rawLines':raw,
            'optionLines':options,'warnings':issues}

def report(data: dict)->str:
    title="レシート画像からの目視転記（要確認）" if data.get("source")=="photo_reviewed_reference_not_ocr" else "レシートOCR（要確認）"
    lines=[]
    for it in data['items']:
        confidence=it.get("confidence")
        cf=f"{confidence:.0%}" if isinstance(confidence,(int,float)) else "目視参照"
        details=[]
        if it.get("price") is not None:details.append(f'割引前価格 ¥{it["price"]:,}')
        if it.get("discountRate"):details.append(f'割引率 {html.escape(str(it["discountRate"]))}')
        if it.get("discountAmount") is not None:details.append(f'割引額 ¥{it["discountAmount"]:,}')
        if it.get("discountedPrice") is not None:details.append(f'割引後価格 ¥{it["discountedPrice"]:,}')
        detail_html=f'<br><small>{" ／ ".join(details)}</small>' if details else ''
        lines.append(f'<tr><td>{html.escape(it["name"])}{detail_html}</td><td>{it["quantity"]}</td><td>¥{it["amount"]:,}</td><td>{cf}</td></tr>')
    issues="".join(f'<li>{html.escape(s)}</li>' for s in data['warnings'])
    raw=html.escape("\n".join(data.get('rawLines', [i.get('raw','') for i in data['items']])))
    return f'''<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>{title}</title><style>body{{font:16px -apple-system,BlinkMacSystemFont,sans-serif;max-width:760px;margin:auto;padding:20px;color:#243d30;background:#f7fcf7}}
    table{{border-collapse:collapse;width:100%;background:#fff}}th,td{{border-bottom:1px solid #dde6de;padding:10px;text-align:left}}th:nth-child(n+2),td:nth-child(n+2){{text-align:right}}
    .notice{{background:#fff4db;padding:12px;border-radius:10px}}pre{{white-space:pre-wrap;overflow-wrap:anywhere}}h1{{font-size:1.4rem}}</style><h1>{title}</h1>
    <p><strong>日付:</strong> {html.escape(data['date'] or '未認識')} ／ <strong>支払総額:</strong> {('¥'+format(data['paidTotal'],',')) if data['paidTotal'] is not None else '未認識'}</p>
    <p class="notice">{('これは送られたレシート写真を目で確認して転記した見本です。自動OCRの成功例ではありません。' if data.get('source')=='photo_reviewed_reference_not_ocr' else 'これは自動OCRの認識結果です。正解とは限りません。')}保存前に画像と照合してください。</p>
    <table><thead><tr><th>印字された商品名（OCR）</th><th>数量</th><th>行金額</th><th>確信度</th></tr></thead><tbody>{''.join(lines)}</tbody></table>
    <p>商品行合計 ¥{sum(i['amount'] for i in data['items']):,} ／ 小計 {('¥'+format(data['subtotal'],',')) if data['subtotal'] is not None else '不明'}</p>
    <h2>要確認</h2><ul>{issues or '<li>数字の整合性に問題は見つかりませんでした。ただし文字の誤認識は残る場合があります。</li>'}</ul>
    <details><summary>認識した生の文字列（勝手な補完なし）</summary><pre>{raw}</pre></details></html>'''


def main():
    ap=argparse.ArgumentParser(description="画像をローカルOCRしJSONと確認用HTMLを作成します")
    ap.add_argument("image",type=Path)
    ap.add_argument("--engine",choices=["auto","apple","tesseract"],default="auto")
    args=ap.parse_args()
    if not args.image.is_file():ap.error(f"画像が見つかりません: {args.image}")
    engine="apple" if args.engine=="auto" and platform.system()=="Darwin" else "tesseract" if args.engine=="auto" else args.engine
    try:
        blocks=recognize_apple(args.image) if engine=="apple" else recognize_tesseract(args.image)
    except ImportError as e:
        raise SystemExit(f"OCRのライブラリがありません: {e}\nMacなら python3 -m pip install pyobjc-framework-Vision を実行してください")
    result=parse(blocks)
    result["engine"]=engine
    json_path=args.image.with_name(args.image.stem+"_ocr.json")
    html_path=args.image.with_name(args.image.stem+"_ocr.html")
    json_path.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
    html_path.write_text(report(result),encoding="utf-8")
    print(f"認識した商品候補 {len(result['items'])}件 / 支払合計 {result['paidTotal']} / 要確認 {len(result['warnings'])}件")
    print(f"JSON: {json_path}\n確認用HTML: {html_path}")
    if result['warnings']:
        for w in result['warnings']:print('要確認:',w)

if __name__=='__main__':main()
