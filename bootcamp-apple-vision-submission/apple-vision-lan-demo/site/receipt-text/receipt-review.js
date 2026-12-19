'use strict';

const ReceiptReview = (() => {
  const byId = id => document.getElementById(id);
  const panel = byId('review'), dialog = byId('receipt-editor');
  const yen = value => value == null ? '要確認' : value.toLocaleString('ja-JP')+'円';
  const taxRates = [['','要確認'],['0','0％'],['8','8％'],['10','10％']];
  const categories = StockCategoryStore.defaults();
  let data, original, initial, rerunName, undo = [], cropTrial = null;
  let submitReceipt, classifyProduct, openHistory, duplicateApproved, submitting = false;
  const actions = byId('editor-actions');
  const reviewed = byId('receipt-reviewed');
  const historyOnly = byId('confirm-history-only');
  const register = byId('confirm-receipt');

  function button(label, handler) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.onclick = handler;
    return control;
  }
  function backup() {
    undo.push(structuredClone(data));
    byId('undo-item').disabled = false;
    reviewed.checked = false;
    historyOnly.checked = false;
  }
  function field(parent, target, key, title, type = 'text', choices) {
    const label = document.createElement('label');
    label.textContent = title;
    const input = document.createElement(choices ? 'select' : 'input');
    if (choices) choices.forEach(([value,text])=>input.add(new Option(text,value)));
    else input.type = type;
    if (type === 'checkbox') input.checked = Boolean(target[key]);
    else input.value = target[key] ?? '';
    if (type === 'number') {
      input.min = key === 'quantity' ? '1' : '0';
      input.step = key === 'discountRate' ? 'any' : '1';
      input.max = key === 'quantity' ? '999' : key === 'discountRate' ? '100' : '50000000';
      input.inputMode = key === 'discountRate' ? 'decimal' : 'numeric';
    }
    let changed = false;
    input.oninput = () => {
      if (!changed) { backup(); changed = true; }
      if (type === 'checkbox') target[key] = input.checked;
      else if (key === 'addToStock') target[key] = input.value ? input.value === 'true' : null;
      else if (type === 'number' || key === 'taxRate') target[key] = input.value !== '' && input.validity.valid ? Number(input.value) : null;
      else target[key] = input.value;
      if (key === 'discount' && target[key] == null) delete target.discount;
      if (key === 'unitPrice' || key === 'quantity' || key === 'amount') {
        const candidate = byId('editor-fields').querySelector('[data-amount-candidate]');
        if (candidate) {
          const computed = target.quantity != null && target.unitPrice != null ? target.quantity * target.unitPrice : null;
          candidate.hidden = target.amount != null || computed == null;
          candidate.textContent = computed == null ? '' : `計算候補 ${yen(computed)}を使う`;
        }
      }
      if (key === 'name') {
        target.category = categoryFor(input.value);
        target.low = false;
      }
      if (key === 'total') target.totalChecked = false;
      if ((key === 'quantity' || key === 'unitPrice') && target.provisional) {
        target.provisional = target.provisional.filter(field => field !== key);
      }
      if (key === 'includedInParent' && input.checked && !submitReceipt) {
        target.addToStock = false;
        const stock = byId('editor-fields').querySelector('select[data-stock]');
        if (stock) stock.value = 'false';
      }
      refresh();
    };
    label.append(input);
    parent.append(label);
    return input;
  }
  function edit(title, builder, focus) {
    byId('editor-title').textContent = title;
    byId('editor-fields').replaceChildren();
    byId('crop-result').textContent = '';
    actions.replaceChildren();
    builder(byId('editor-fields'));
    actions.append(button('閉じる',()=>dialog.close()));
    dialog.showModal();
    focus?.()?.focus();
  }
  function amountSuggestion(row) {
    const suggestion = row.suggestion;
    if (!suggestion) return '';
    return [row.quantity == null && suggestion.quantity != null ? `数量 ${suggestion.quantity}` : '',
      row.unitPrice == null && suggestion.unitPrice != null ? `単価 ${yen(suggestion.unitPrice)}` : ''].filter(Boolean).join('・');
  }
  function editRow(row, index, keyToFocus = 'name') {
    let selected;
    edit('商品明細の訂正', fields => {
      const name = field(fields,row,'name','商品名');
      if (keyToFocus === 'name') selected = name;
      if (row.low && !submitReceipt) field(fields,{get reviewed(){return !row.low;},set reviewed(value){row.low = !value;}},
        'reviewed','商品名を原本で確認した','checkbox');
      for (const [key,label] of [['quantity','数量'],['unitPrice','単価（円）'],['amount','商品金額（円）'],
        ['discount','値引き額（円）'],['discountRate','印字された割引率（％）'],['finalAmount','記載値引き後金額（円）']]) {
        const input = field(fields,row,key,label,'number');
        if (key === keyToFocus) selected = input;
        if (key === 'amount') {
          const computed = row.quantity != null && row.unitPrice != null ? row.quantity * row.unitPrice : null;
          const candidate = button(computed == null ? '' : `計算候補 ${yen(computed)}を使う`,()=>{
            input.value = row.quantity * row.unitPrice;
            input.dispatchEvent(new Event('input'));
          });
          candidate.dataset.amountCandidate = '';
          candidate.hidden = row.amount != null || computed == null;
          fields.append(candidate);
        }
      }
      if (amountSuggestion(row)) {
        const candidate = button(`候補を使う（${amountSuggestion(row)}）`,()=>{
          backup();
          row.quantity ??= row.suggestion.quantity ?? null;
          row.unitPrice ??= row.suggestion.unitPrice ?? null;
          dialog.close();
          render();
        });
        const source = document.createElement('small');
        source.textContent = row.suggestion.reason;
        fields.append(source,candidate);
      }
      const source = original.items[row.sourceIndex];
      if (source?.suggestion && initial.items[row.sourceIndex]?.provisional?.length) {
        const note = document.createElement('small');
        const {quantity,unitPrice,reason} = source.suggestion;
        note.textContent = `仮入力の根拠（${reason}）数量 ${quantity}・単価 ${yen(unitPrice)}`;
        fields.append(note);
      }
      field(fields,row,'taxRate','商品税率','text',taxRates);
      field(fields,row,'includedInParent','セット内訳（合計対象外）','checkbox');
      if (!submitReceipt || !row.includedInParent) field(fields,{get addToStock(){return row.addToStock == null ? '' : String(row.addToStock);},
        set addToStock(value){row.addToStock=value;}},'addToStock','在庫対象','text',
      [['',submitReceipt ? '自動判定' : '要確認'],['true','在庫に追加'],['false','購入履歴のみ（外食など）']]).dataset.stock = '';
      if (row.region && rerunName) actions.append(button('商品名領域を再認識', async () => {
        const retry = actions.querySelector('button');
        retry.disabled = true;
        const output = byId('crop-result');
        output.textContent = '商品名領域を切り出し、傾きを補正しています…';
        try {
          if (!cropTrial) cropTrial = await rerunName(row.region);
          output.textContent = `元候補：${row.name} ／ 再認識：${cropTrial?.raw.items.map(item=>item.text).join(' ／ ') || '未取得'}${cropTrial ? '（'+cropTrial.degrees.toFixed(1)+'度、'+cropTrial.ms.toFixed(0)+'ms）' : ''}`;
          if (cropTrial) {
            byId('crop-json').value = JSON.stringify(cropTrial,null,2);
            byId('crop-json').hidden = false;
            rerunName = null;
          }
        } catch (error) { output.textContent = '再認識できませんでした。元の結果を保持しています。'; }
      }));
      actions.append(button('削除',()=>{backup();data.items.splice(index,1);dialog.close();render();}));
    }, () => selected);
  }
  function categoryFor(name) {
    return classifyProduct ? classifyProduct(name).category : StockCategoryStore.guessCategory(name,categories);
  }
  function selectsStock(row) {
    return !row.includedInParent && (row.addToStock ?? classifyProduct(row.name).stock);
  }
  function reviewData() {
    if (!submitReceipt) return data;
    // 一括確認は商品名の照合も含む。チェックのない商品は購入履歴に登録する。
    return {...data, items:data.items.map(row=>({...row,low:false,addToStock:selectsStock(row),
      stockExcluded:!row.includedInParent && row.addToStock===false}))};
  }
  function currentProblems(sums, needs) {
    const missing = [];
    if (!data.store.trim()) missing.push('店舗名を入力してください。');
    if (!data.date) missing.push('購入日を入力してください。');
    if (data.total == null) missing.push('税込支払合計を入力してください。');
    data.items.forEach((row,index)=>{
      const fields = [];
      if (!row.name.trim()) fields.push('商品名');
      if (!row.includedInParent) {
        if (row.quantity == null) fields.push('数量');
        if (row.unitPrice == null) fields.push('単価');
        if (row.amount == null) fields.push('商品金額');
      }
      if (fields.length) missing.push(`${row.name.trim() || `${index + 1}行目`}の${fields.join('・')}を確認してください。`);
    });
    const generic = [
      '数量・単価・商品金額を確認してください',
      ...(!data.store.trim() ? ['店舗名を確認してください。'] : []),
      ...(!data.date ? ['購入日は実在する日付をYYYY-MM-DDで入力してください。'] : []),
      ...(data.total == null ? ['計算合計またはレシート記載合計を確認してください。'] : []),
    ];
    const blocking = sums.blocking
      .filter(text=>!generic.includes(text))
      .map(text=>{
        if (!text.startsWith('外税の記載税額')) return text;
        const rates = [8,10].filter(rate=>data['tax'+rate] == null &&
          data.items.some(row=>!row.includedInParent && (row.taxRate == null || row.taxRate === rate)));
        return `税額の詳細で${rates.map(rate=>rate+'％税額').join('・')}を確認してください。`;
      });
    const warnings = [...missing, ...needs.filter(text=>!generic.includes(text)), ...blocking, ...sums.warnings];
    if (sums.difference != null && sums.difference !== 0) {
      warnings.push('税込支払合計と計算した金額が一致していません。');
    }
    if (!warnings.length && !reviewed.checked) warnings.push('原本と照合したら、下の確認欄にチェックしてください。');
    return [...new Set(warnings)];
  }
  function showProblems(warnings) {
    const panel = byId('registration-problems'), extra = byId('review-warnings');
    const listItem = warning => {
      const item = document.createElement('li');
      item.textContent = warning;
      return item;
    };
    const count = submitReceipt ? 2 : 0;
    panel.hidden = !submitReceipt || !warnings.length;
    panel.querySelector('ul').replaceChildren(...warnings.slice(0,count).map(listItem));
    const remaining = warnings.slice(count);
    extra.hidden = !remaining.length;
    byId('warning-title').textContent = `${submitReceipt ? 'ほかの確認項目' : '要確認'} ${remaining.length}件`;
    byId('warning-list').replaceChildren(...remaining.map(listItem));
  }
  function refresh() {
    const confirmed = reviewData();
    const {sums,needs,ready} = ReceiptStructure.assess(confirmed);
    const text = byId('receipt-amounts');
    text.replaceChildren();
    const info = document.createElement('div');
    info.className = 'receipt-totals';
    const subtotal = data.subtotal ?? sums.sums.after;
    info.append(button(`${data.subtotal == null && subtotal != null ? '小計（計算）' : '小計'} ${yen(subtotal)}`,()=>editTotal('subtotal')),
      button(`${data.taxType === '内税' ? '内消費税' : '消費税'} ${yen(sums.tax)}`,()=>{
        byId('tax-details').open = true;
        byId('tax-fields').querySelector('input').focus();
      }));
    const paid = button(`税込支払合計 ${yen(data.total)}`,()=>editTotal('total'));
    paid.className = 'receipt-paid';
    text.append(info,paid);
    if (sums.difference !== 0 && sums.total != null) {
      const computed = document.createElement('p');
      computed.textContent = `計算合計 ${yen(sums.total)}`;
      text.append(computed);
    }
    if (sums.difference !== 0) {
      const difference = document.createElement('p');
      difference.textContent = sums.difference == null ? '差額は要確認' : `差額 ${sums.difference > 0 ? '＋' : '−'}${yen(Math.abs(sums.difference))}`;
      text.append(difference);
    }
    showProblems(submitReceipt ? currentProblems(sums,needs) : [...needs,...sums.blocking,...sums.warnings]);
    const purchased = confirmed.items.filter(row=>!row.includedInParent);
    const toStock = purchased.filter(row=>row.addToStock).length;
    const requireHistoryOnly = Boolean(submitReceipt && purchased.length && !toStock);
    const stockSummary = byId('receipt-stock-summary');
    stockSummary.hidden = !submitReceipt;
    stockSummary.textContent = `在庫に登録 ${toStock}品目 ／ 購入履歴のみ ${purchased.length - toStock}品目`;
    byId('receipt-history-only').hidden = !requireHistoryOnly;
    register.disabled = submitting || !ready || Boolean(submitReceipt && (!reviewed.checked ||
      (requireHistoryOnly && !historyOnly.checked)));
    duplicateApproved = false;
    register.textContent = submitReceipt ? '登録する' : '原本と照合してJSONを生成';
    byId('export-json').hidden = byId('copy-export').hidden = true;
    byId('export-json').value = '';
    byId('review-status').textContent = '';
    byId('open-matching-receipt').hidden = true;
    byId('edit-store').textContent = data.store || '店舗名は要確認';
    byId('edit-date').textContent = [data.date || '購入日は要確認',data.time].filter(Boolean).join(' ');
    const rows = byId('receipt-items').children;
    data.items.forEach((row,i)=>{
      const [name,qty,unit,amount] = rows[i].firstChild.children;
      name.textContent = row.name || '商品名は要確認';
      qty.textContent = row.quantity ?? (row.includedInParent ? '—' : '要確認');
      unit.textContent = row.unitPrice?.toLocaleString('ja-JP') ?? (row.includedInParent ? '—' : '要確認');
      amount.textContent = row.amount?.toLocaleString('ja-JP') ?? (row.includedInParent ? '—' : '要確認');
      for (const [control,key,caption] of [[name,'name','商品名'],[qty,'quantity','数量'],[unit,'unitPrice','単価'],[amount,'amount','商品金額']]) {
        const tentative = row.provisional?.includes(key);
        const uncertain = key === 'name' ? row.low || !row.name : !row.includedInParent && row[key] == null;
        control.classList.toggle('receipt-uncertain',uncertain || tentative);
        control.setAttribute('aria-label', `${caption} ${control.textContent}${tentative ? ' 仮入力' : uncertain && row[key] ? ' 要確認' : ''}を訂正`);
      }
      const note = rows[i].querySelector('.item-note');
      note.textContent = [row.low ? '商品名を原本と照合' : '',
        row.provisional?.length ? `仮入力 ${row.provisional.map(key=>key === 'quantity' ? '数量' : '単価').join('・')}` : '',
        !submitReceipt && !row.includedInParent && row.addToStock == null ? '在庫対象は要確認' : '',
        row.discount > 0 ? `値引き −${yen(row.discount)}` : '',
        row.discountRate != null ? `割引率 ${row.discountRate}％` : '',
        amountSuggestion(row) ? `候補 ${amountSuggestion(row)}` : ''].filter(Boolean).join(' ／ ');
      note.hidden = !note.textContent;
      if (submitReceipt) {
        const checkbox = rows[i].querySelector('input[type=checkbox]');
        checkbox.checked = selectsStock(row);
        checkbox.disabled = row.includedInParent;
        checkbox.setAttribute('aria-label', (row.name || `${i + 1}行目`) + 'を在庫にも登録する');
        const stockNote = rows[i].querySelector('.stock-choice-note');
        stockNote.textContent = row.includedInParent ? 'セットの内訳は購入履歴のみ' : checkbox.checked ? '' :
          row.addToStock==null ? '在庫対象を判定できません。未選択の場合は購入履歴のみ' : '購入履歴のみ';
        stockNote.hidden = !stockNote.textContent;
      }
    });
  }
  function render() {
    const items = byId('receipt-items'), tax = byId('tax-fields');
    items.replaceChildren();
    tax.replaceChildren();
    field(tax,data,'taxType','税区分','text',[['','要確認'],['内税','内税'],['外税','外税']]);
    field(tax,data,'tax8','8％税額（円）','number');
    field(tax,data,'tax10','10％税額（円）','number');
    data.items.forEach((row,index)=>{
      const entry = document.createElement('div');
      entry.className = 'receipt-entry';
      const grid = document.createElement('div');
      grid.className = 'receipt-grid';
      grid.append(...['name','quantity','unitPrice','amount'].map(key=>button('',()=>editRow(row,index,key))));
      const note = document.createElement('p');
      note.className = 'item-note';
      entry.append(grid,note);
      if (submitReceipt) {
        const choice = document.createElement('label');
        choice.className = 'receipt-check';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.onchange = () => {
          backup();
          row.addToStock = checkbox.checked;
          refresh();
        };
        choice.append(checkbox,'在庫にも登録する');
        const stockNote = document.createElement('p');
        stockNote.className = 'stock-choice-note';
        entry.append(choice,stockNote);
      }
      items.append(entry);
      field(tax,row,'taxRate',(row.name || '商品 '+(index+1))+'の税率','text',taxRates);
    });
    byId('undo-item').disabled = !undo.length;
    refresh();
  }
  function editIdentity(key) {
    let selected;
    edit('店舗・購入日時', fields=>{
      const store = field(fields,data,'store','店舗名');
      const date = field(fields,data,'date','購入日','date');
      field(fields,data,'time','購入時刻','time');
      selected = key === 'store' ? store : date;
    }, () => selected);
  }
  byId('edit-store').onclick = () => editIdentity('store');
  byId('edit-date').onclick = () => editIdentity('date');
  function editTotal(key) {
    let selected;
    edit('レシート記載金額', fields=>{
      const subtotal = field(fields,data,'subtotal','小計（円）','number');
      const total = field(fields,data,'total','支払合計（税込・円）','number');
      selected = key === 'subtotal' ? subtotal : total;
      if (data.purchaseCount != null) field(fields,data,'purchaseCount','記載の購入点数','number');
      if (data.totalEvidence) {
        const {candidates,payment,expected} = data.totalEvidence;
        const evidence = document.createElement('p');
        evidence.textContent = [
          candidates.length ? `記載合計の候補 ${candidates.map(yen).join('・')}` : '',
          payment.length ? `決済金額 ${payment.map(yen).join('・')}` : '',
          expected == null ? '' : `小計・税額からの計算 ${yen(expected)}`,
        ].filter(Boolean).join(' ／ ');
        fields.append(evidence);
        field(fields,data,'totalChecked','原本で記載合計を確認した','checkbox');
      }
    }, () => selected);
  }
  byId('add-item').onclick = () => {
    backup();
    const row = ReceiptStructure.blankItem();
    data.items.push(row);
    render();
    editRow(row,data.items.length-1);
  };
  byId('undo-item').onclick = () => {
    if (!undo.length) return;
    reviewed.checked = historyOnly.checked = false;
    data = undo.pop();
    render();
  };
  byId('cancel-review').onclick = () => { panel.hidden = true; data = structuredClone(initial); undo = []; };
  reviewed.onchange = refresh;
  historyOnly.onchange = refresh;
  register.onclick = async () => {
    if (register.disabled || submitting) return;
    const confirmed = reviewData();
    if (!ReceiptStructure.assess(confirmed).ready) return;
    if (submitReceipt) {
      const status = byId('review-status');
      const approveDuplicate = duplicateApproved;
      const link = byId('open-matching-receipt');
      submitting = register.disabled = true;
      panel.inert = true;
      try {
        const result = await submitReceipt(ReceiptStructure.exportReceipt(confirmed), approveDuplicate);
        if (result.saved) return;
        status.textContent = result.message || '保存できませんでした。入力内容は保持しています。';
        duplicateApproved = Boolean(result.duplicate);
        link.hidden = !(result.historyIndex>=0);
        link.onclick = () => openHistory(result.historyIndex);
        register.textContent = duplicateApproved ? '別の買い物として登録する' : '登録する';
      } catch (error) {
        status.textContent = '保存できませんでした。入力内容は保持しています。';
      } finally {
        panel.inert = false;
        submitting = false;
        register.disabled = !reviewed.checked ||
          (!byId('receipt-history-only').hidden && !historyOnly.checked) || !ReceiptStructure.assess(reviewData()).ready;
      }
      return;
    }
    const output = byId('export-json');
    output.value = JSON.stringify(ReceiptStructure.exportReceipt(data),null,2);
    output.hidden = byId('copy-export').hidden = false;
    byId('review-status').textContent = '確認済みJSONを生成しました。';
  };
  byId('copy-export').onclick = async () => {
    const output = byId('export-json');
    try {
      await navigator.clipboard.writeText(output.value);
      byId('review-status').textContent = '確認済みJSONをコピーしました。';
    } catch (error) {
      output.focus(); output.select();
      byId('review-status').textContent = '選択したJSONをコピーしてください。';
    }
  };
  function open(receipt, crop, submit, classify, revealHistory) {
    submitReceipt = submit;
    classifyProduct = classify;
    openHistory = revealHistory;
    reviewed.checked = historyOnly.checked = false;
    const cancel = byId('cancel-review');
    cancel.textContent = submit ? 'キャンセル' : '確認をキャンセル';
    register.parentElement.classList.toggle('registration-actions',Boolean(submit));
    if (submit) register.before(cancel);
    byId('receipt-confirmation').hidden = !submit;
    byId('stock-choice-hint').hidden = !submit;
    original = structuredClone(receipt);
    data = structuredClone(receipt);
    data.items.forEach((row,index)=>{
      row.sourceIndex = index;
      row.category ||= categoryFor(row.name);
      if (row.suggestion?.canPrefill) {
        row.provisional = ['quantity','unitPrice'].filter(key => row[key] == null && row.suggestion[key] != null);
        for (const key of row.provisional) row[key] = row.suggestion[key];
      }
    });
    initial = structuredClone(data);
    undo = [];
    cropTrial = null;
    rerunName = crop;
    byId('tax-details').open = false;
    panel.hidden = false;
    render();
  }
  return {open, hide(){panel.hidden=true;}};
})();
