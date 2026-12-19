'use strict';

const ReceiptStructure = (() => {
  const normalize = text => text.normalize('NFKC')
    .replace(/(^|\s|\()\\(?=\s*\d)/g, '$1¥')
    .trim();
  const digits = '(?:[0-9]{1,3}(?:[,.][0-9]{3})+|[0-9]+)';
  const money = new RegExp('(?:¥\\s*('+digits+')|(?:^|\\s+)('+digits+')\\s*円?)\\s*[)*※>]*\\s*$');
  const multiplication = new RegExp('(?:^|\\s|(?=\\())\\(?\\s*(\\d+)\\s*(?:個|点|袋|本|パック)\\s*[×xX]\\s*¥?\\s*('+digits+')\\s*円?\\s*\\)*(?=\\s|¥|$)');
  const metadata = /住所|電話|TEL|FAX|〒|登録番号|店舗(?:番号|コード)|取引番号|インボイス|レジ|担当|会員|ポイント|預[りか]|お釣|釣銭|現金|カード|支払方法|クレジット|電子マネー|商品コード|JAN|営業時間|広告|領収|レシート|伝票|客数/i;
  const integer = text => Number(text.replace(/[,.]/g,''));
  function lines(items) {
    const valid = items.filter(item => item.text.trim() && item.poly?.length === 4);
    const slopes = valid.map(({poly:[a,b]})=>({dx:b[0]-a[0],dy:b[1]-a[1]}))
      .filter(({dx,dy})=>dx>60 && Math.abs(dy/dx)<=.25)
      .map(({dx,dy})=>dy/dx).sort((a,b)=>a-b);
    const slope = slopes[Math.floor(slopes.length/2)] || 0;
    const blocks = valid.map(item=>{
      const xs = item.poly.map(point=>point[0]);
      const ys = item.poly.map(([x,y])=>y-slope*x);
      return {item,left:Math.min(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
    });
    blocks.sort((a,b)=>a.top+a.bottom-b.top-b.bottom);
    const rows = [];
    for (const block of blocks) {
      const center = (block.top+block.bottom)/2;
      const row = rows.find(line => Math.abs(line.center-center) <= Math.max(5, Math.min(line.height,block.bottom-block.top)*.62));
      if (row) row.blocks.push(block);
      else rows.push({center,height:block.bottom-block.top,blocks:[block]});
    }
    return rows.map(row=>{
      const parts = row.blocks.sort((a,b)=>a.left-b.left);
      return {text:parts.map(block=>block.item.text).join(' '),parts,height:row.height,
        low:parts.some(block=>block.item.score<.82)};
    });
  }
  function readStore(rows, datePattern) {
    const end = rows.findIndex(row=>{
      const value = normalize(row.text);
      return money.test(value) && !/^\d+$/.test(value) && !datePattern.test(value) && !metadata.test(value);
    });
    if (end <= 0) return '';
    const header = rows.slice(0,end).filter(row=>{
      const value = normalize(row.text);
      return !metadata.test(value) && !/https?:|ありがとう|ご来店/.test(value) && /\p{L}/u.test(value) &&
        !datePattern.test(value) && (!/\d/.test(value) || /(?:支店|店)$/.test(value));
    });
    const label = header.find(row=>/^(?:店舗名|店名)\s*[:：]/.test(row.text));
    if (label) return normalize(label.text).replace(/^(?:店舗名|店名)\s*[:：]\s*/,'');
    const branch = header.findIndex(row=>/(?:支店|店)$/.test(normalize(row.text)));
    if (branch >= 0) {
      const name = normalize(header[branch].text);
      const previous = branch > 0 ? normalize(header[branch-1].text) : '';
      return previous && !previous.includes(name) && !name.includes(previous) ? `${previous} ${name}` : name;
    }
    const dateAt = rows.findIndex(row=>datePattern.test(normalize(row.text)));
    const names = dateAt >= 0 && dateAt < end ? header.filter(row=>rows.indexOf(row)<dateAt) : header;
    if (names.length === 1 && (dateAt >= 0 && dateAt < end || !/^[¥\d]/.test(normalize(rows[end].text)))) {
      return normalize(names[0].text);
    }
    const ranked = [...names].sort((a,b)=>b.height-a.height);
    const repeated = names.find(row => names.some(other => other !== row &&
      normalize(other.text).length >= 4 && normalize(row.text).endsWith(' '+normalize(other.text))));
    if (repeated) return normalize(repeated.text);
    return ranked.length>1 && ranked[0].height>=ranked[1].height*1.3 ? normalize(ranked[0].text) : '';
  }
  function blankItem(name = '') {
    return {name, quantity:null, unitPrice:null, amount:null, discountRate:null, finalAmount:null,
      taxRate:null, category:'', expiry:null, addToStock:null, includedInParent:false};
  }
  function parse(reading) {
    const receipt = {store:'', date:'', time:'', taxType:'', subtotal:null, tax8:null,tax10:null,total:null, items:[], reviewNotes:[]};
    let item, ended = false, candidate = null, meal = false;
    let rateContext = null;
    const counts = new Set();
    const totals = [], settlements = new Set();
    const printed = new Map();
    function record(key,value) {
      if (value == null) return;
      if (!printed.has(key)) printed.set(key,value);
      else if (printed.get(key) !== value) printed.set(key,null);
      if (!key.startsWith('base')) receipt[key] = printed.get(key);
    }
    const taxes = new Set(), detailTaxes = new Set();
    const datePattern = /(20\d\d)\s*(?:年|[./-])\s*(\d{1,2})\s*(?:月|[./-])\s*(\d{1,2})(?:日)?/;
    const dateFormat = (_,y,m,d)=>[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');
    const grouped = lines(reading.items);
    receipt.store = readStore(grouped, datePattern);
    for (const row of grouped) {
      const text = normalize(row.text);
      if (/店内飲食|イートイン|飲食代|店内お召し上がり/.test(text)) meal = true;
      const date = text.match(datePattern), time = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
      if (date && !receipt.date) receipt.date = dateFormat(...date);
      if (time && !receipt.time && (date || !metadata.test(text))) receipt.time = time[1].padStart(2,'0')+':'+time[2];
      const multiplied = text.match(multiplication);
      const detailText = multiplied ? text.replace(multiplied[0], ' '.repeat(multiplied[0].length)) : text;
      const match = detailText.match(money);
      const value = match ? integer(match[1]||match[2]) : null;
      const compact = text.replace(/\s/g,'');
      const label = compact.replace(/^\(+/,'').replace(/对象/g,'対象').replace(/额/g,'額').replace(/消[費费]税/g,'消費税')
        .replace(/税技(?=対象額)/g,'税抜').replace(/税客額?/g,'税額')
        .replace(/^(税込)?合十(?=[:¥\d)]|$)/,'$1合計').replace(/^掛壳(?=[:¥\d)]|$)/,'掛売');
      const rate = label.match(/(?:^|[^\d])(8|10)%/);
      const taxRate = rate ? Number(rate[1]) : null;
      const explicitTax = label.match(/^(?:内(?:消費)?税|外(?:消費)?税)/);
      if (explicitTax) (totals.length > 0 ? detailTaxes : taxes).add(explicitTax[0][0]+'税');
      const count = label.match(/^(?:(?:お?[買質]上げ?|購入|合計|商品)点数[:：]?)(\d+)点?$/) || label.match(/^(?:お?買上げ?|購入)(\d+)点$/);
      if (count) counts.add(Number(count[1]));
      else if (ended && /^\d+点$/.test(label)) counts.add(Number.parseInt(label,10));
      if (count || (ended && /^\d+点$/.test(label))) continue;
      if (/^(?:商品)?小計/.test(label)) {
        const subtotalCount = label.match(/^(?:商品)?小計(\d+)点(?=¥)/);
        if (subtotalCount) counts.add(Number(subtotalCount[1]));
        record('subtotal',value); rateContext=null; ended=true; continue;
      }
      const priority = /^(?:税込)?(?:お?支払(?:い)?(?:合計|金額)|請求金額)(?=[:：¥\d)]|$)/.test(label) ? 2 :
        /^(?:税込)?(?:合計(?:金額)?|総合計)(?=[:：¥\d)]|$)/.test(label) ? 1 : 0;
      if (priority) {
        if (value != null) totals.push({value,priority});
        rateContext=null; ended=true; continue;
      }
      if (/^(?:掛売|クレジット|電子マネー|カード(?:支払)?|現金(?:支払)?|決済金額)(?:[:：]?)[¥\d]/.test(label)) {
        if (value != null) settlements.add(value);
        rateContext=null; ended=true; continue;
      }
      const combinedTax = explicitTax?.[0].startsWith('外') && taxRate != null && label.match(new RegExp('対象額¥('+digits+')¥'));
      if (combinedTax && value != null) {
        record('base'+taxRate,integer(combinedTax[1]));
        record('tax'+taxRate,value);
        rateContext=null;
        continue;
      }
      if (/対象額|課税対象|税抜対象|税率/.test(label) && !/消費税額|税額/.test(label)) {
        rateContext=taxRate;
        if (taxRate != null && /税抜対象/.test(label)) record('base'+taxRate,value);
        continue;
      }
      if (/消費税|税額|内税|外税/.test(label)) {
        const currentRate=taxRate ?? rateContext;
        if (value != null && currentRate != null && !/対象額|税抜対象/.test(label)) record('tax'+currentRate,value);
        rateContext=null;
        continue;
      }
      rateContext=null;
      if (ended || date || time || metadata.test(text) || /^[a-z|]?[\d-]{8,}\)?$/i.test(compact)) {candidate=null;continue;}
      const bundled = /^@\s*([^\d@].*?)\s*<\s*¥/.exec(text);
      if (bundled && item && value != null) {
        receipt.items.push({...blankItem(bundled[1]),amount:value,includedInParent:true,addToStock:false});
        continue;
      }
      if (text.startsWith('@') && !/^@\s*¥?\s*\d+\s*(?:円)?$/.test(text)) continue;

      if (/^(?:商品)?(?:値引[き]?|割引|\d+(?:\.\d+)?\s*%\s*(?:引|OFF))/i.test(text)) {
        if (item) {
          const percent = text.match(/(\d+(?:\.\d+)?)\s*%/);
          if (percent) item.discountRate = Number(percent[1]);
          const cut = text.match(/[-−▲△]\s*¥?\s*([\d,]+)\s*円?$/);
          if (cut) item.discount = integer(cut[1]);
          else if (/^(?:値引[き]?|割引)額/.test(text) && value != null) item.discount = value;
        }
        continue;
      }
      const quantity = multiplied ? Number(multiplied[1]) : null;
      const unitPrice = multiplied ? integer(multiplied[2]) : null;
      const suggestion = quantity > 0 && quantity <= 999 && unitPrice <= 50000000 ?
        {quantity, unitPrice, reason:'OCRの数量×単価表記'} : null;
      if (multiplied && /^[()*\s]*$/.test(detailText)) {
        const previous = candidate ?? item;
        if (previous && suggestion) previous.suggestion = suggestion;
        continue;
      }
      const qty = detailText.match(/(?:^|\s|[×x])\s*(\d+)\s*(?:個|点|袋|本|パック)(?=\s|[@×x]|$)/);
      const unit = detailText.match(/(?:@|単価)\s*[:：]?\s*¥?\s*([\d,]+)/);
      const rawName = match ? detailText.slice(0,match.index) : detailText;
      const name = rawName.replace(/(?:^|\s)\d{7,}(?=\s|$)/g,'').replace(/\d+\s*(?:個|点|袋|本|パック)(?=\s|[@×x]|$)/g,'')
        .replace(/(?:@|単価)\s*[:：]?\s*¥?\s*[\d,]+/g,'').replace(/[*※]+$/,'').trim();
      const hasName = /\p{L}/u.test(name) && !/^(?:商品|品名|数量|単価|金額|円)$/.test(name);
      const amount = unit && match && match.index >= unit.index && match.index < unit.index + unit[0].length ? null : value;

      if (!hasName && item && (qty || unit) && !candidate) {
        if (qty) item.quantity = Number(qty[1]);
        if (unit) item.unitPrice = integer(unit[1]);
        if (suggestion) item.suggestion = suggestion;
        if (amount != null && item.amount == null) item.amount = amount;
        continue;
      }
      // 単独の裸の数字は見出し部の管理番号と区別できない。
      if (amount != null && (hasName || (candidate && (match[1] || receipt.items.length > 0)))) {
        const origin = hasName ? row : candidate;
        item = blankItem(hasName ? name : candidate.name);
        item.amount = amount;
        item.quantity = qty ? Number(qty[1]) : null;
        item.unitPrice = unit ? integer(unit[1]) : null;
        if (suggestion) item.suggestion = suggestion;
        else if (!hasName && candidate?.suggestion) item.suggestion = candidate.suggestion;
        item.taxRate = taxRate;
        item.includedInParent = /内訳|セットに含/.test(text);
        item.addToStock = item.includedInParent ? false : null;
        item.low = Boolean(origin.low || row.low);
        const nameParts = origin.parts.length > 1 && origin === row ? origin.parts.slice(0,-1) : origin.parts;
        item.region = nameParts[0]?.item.poly;
        // 同一OCR領域に品名と金額がある場合は右端を品名の再認識から外す。
        if (origin === row && origin.parts.length === 1 && item.region && match) {
          const fraction = Math.max(.15, Math.min(.95, (match.index + 1) / text.length));
          const [a,b,c,d] = item.region;
          const at = (left,right) => left.map((value,i)=>value+(right[i]-value)*fraction);
          item.region = [a,at(a,b),at(d,c),d];
        }
        receipt.items.push(item);
        candidate = null;
      } else if (hasName && !qty && !unit && !/^[\d -]+$/.test(text)) {
        if (name !== receipt.store && !/(?:店|支店|株式会社|合同会社)$/.test(name) && !/^\d{5,}/.test(name)) candidate = {...row,name,suggestion};
      } else candidate = null;
    }
    const counted = receipt.items.filter(row=>!row.includedInParent);
    const purchaseCount = counts.size === 1 ? [...counts][0] : null;
    for (const row of counted) {
      const proposal = row.suggestion;
      if (proposal) proposal.canPrefill = proposal.quantity * proposal.unitPrice === row.amount &&
        (row.quantity == null || row.quantity === proposal.quantity) &&
        (row.unitPrice == null || row.unitPrice === proposal.unitPrice);
    }
    const allSingle = counted.every(row=>{
      const quantity = row.quantity ?? row.suggestion?.quantity;
      const price = row.unitPrice ?? row.suggestion?.unitPrice;
      return (quantity == null || quantity === 1) && (price == null || row.amount == null || price === row.amount);
    });
    const knownAmounts = counted.every(row=>row.amount != null && (row.discountRate == null || row.discount != null));
    const matchesSubtotal = receipt.subtotal == null ||
      counted.reduce((sum,row)=>sum+row.amount-(row.discount ?? 0),0) === receipt.subtotal;
    const countMatches = counted.length === receipt.items.length && purchaseCount === counted.length;
    const noCountEvidence = counts.size === 0 && knownAmounts && matchesSubtotal;
    if (counted.length > 0 && (countMatches || noCountEvidence) && allSingle) {
      for (const row of counted) {
        if (row.quantity === null || (row.unitPrice === null && row.amount != null)) {
          row.suggestion ??= {reason:countMatches ? '購入点数と明細数が一致' : '複数購入の記載が見つかりませんでした',
            fromCount:countMatches, canPrefill:true};
          if (row.quantity === null) row.suggestion.quantity ??= 1;
          if (row.unitPrice === null && row.amount != null) row.suggestion.unitPrice ??= row.amount;
        }
      }
    }
    receipt.purchaseCount = purchaseCount;
    if (!taxes.size) for (const type of detailTaxes) taxes.add(type);
    receipt.taxType = taxes.size === 1 ? [...taxes][0] : '';
    const rated = [8,10].filter(rate=>printed.has('base'+rate));
    const basesMatch = receipt.subtotal != null && rated.length > 0 &&
      rated.every(rate=>printed.get('base'+rate) != null && receipt['tax'+rate] != null) &&
      rated.reduce((sum,rate)=>sum+printed.get('base'+rate),0) === receipt.subtotal;
    const tax = (receipt.tax8 ?? 0) + (receipt.tax10 ?? 0);
    const expected = receipt.subtotal == null ? null :
      receipt.taxType === '内税' ? receipt.subtotal :
      receipt.taxType === '外税' || (taxes.size === 0 && basesMatch && tax > 0) ? receipt.subtotal+tax : null;
    const candidates = [...new Set(totals.map(row=>row.value))];
    if (candidates.length === 1) receipt.total = candidates[0];
    else if (candidates.length > 1) {
      const preferred = candidates.includes(expected) ? expected : null;
      const priority = Math.max(...totals.map(row=>row.priority));
      const strongest = [...new Set(totals.filter(row=>row.priority===priority).map(row=>row.value))];
      receipt.total = preferred ?? (strongest.length===1 ? strongest[0] : null);
    }
    const payment = [...settlements];
    const checkTotal = candidates.length > 1 || (receipt.total != null && payment.some(value=>value!==receipt.total)) ||
      (receipt.total != null && expected!=null && receipt.total!==expected);
    if (checkTotal || (receipt.total == null && payment.length)) {
      receipt.totalEvidence = {candidates,payment,expected};
    }
    if (taxes.size === 0 && basesMatch && tax > 0 && receipt.total === expected) receipt.taxType = '外税';
    if (receipt.taxType === '外税' && basesMatch && rated.length === 1 &&
        counted.every(row=>row.taxRate == null || row.taxRate === rated[0])) {
      for (const row of counted) row.taxRate ??= rated[0];
    }
    if (taxes.size > 1) receipt.reviewNotes.push('内税と外税が混在しています。原本を確認してください。');
    if (meal) receipt.items.forEach(row=>{row.addToStock=false;});
    return receipt;
  }

  function exportReceipt(receipt) {
    const {purchaseCount,totalEvidence,totalChecked,...fields} = receipt;
    return {...fields, items:receipt.items.map(({region,low,suggestion,provisional,sourceIndex,...item})=>item)};
  }

  function assess(receipt) {
    const clean = exportReceipt(receipt);
    const printed = clean.items.map(row=>row.amount == null ? row : {...row,unitPrice:null});
    const sums = AIReceipt.calculate({...clean,items:printed});
    clean.items.forEach((row,index)=>{
      if (!row.includedInParent && row.amount != null && row.quantity != null && row.unitPrice != null &&
          row.quantity*row.unitPrice !== row.amount) sums.warnings.push(`${index+1}行目の商品金額と数量×単価が一致しません。`);
    });
    const needs = [];
    if (receipt.items.some(row=>!row.includedInParent && (row.quantity == null || row.unitPrice == null || row.amount == null))) {
      needs.push('数量・単価・商品金額を確認してください');
    }
    if (receipt.totalEvidence && !receipt.totalChecked) needs.push('記載合計と決済金額の照合');
    if (receipt.purchaseCount != null && receipt.items.every(row=>row.includedInParent || row.quantity != null) &&
        receipt.items.reduce((sum,row)=>sum+(row.includedInParent ? 0 : row.quantity),0) !== receipt.purchaseCount) {
      needs.push('記載の購入点数と明細数量が一致しません');
    }
    if (receipt.items.some(row=>!row.includedInParent && row.addToStock == null)) needs.push('在庫対象');
    if (receipt.items.some(row=>row.low)) needs.push('要確認と表示された商品名を原本と照合してください。');
    try { AIReceipt.validate(clean); }
    catch (error) { needs.push(error.message); }
    return {sums, needs, ready:!needs.length && !sums.blocking.length && !sums.warnings.length && sums.difference === 0};
  }
  return {parse, blankItem, assess, exportReceipt};
})();
