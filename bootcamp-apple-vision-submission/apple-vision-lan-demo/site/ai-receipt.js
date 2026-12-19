(function (root) {
  'use strict';

  const maxYen = 50000000;
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const dateValid = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const nonProduct = /^(?:〒|住所|電話|TEL|FAX|会員番号|商品コード|バーコード|小計|合計|税込合計|お預り|お預かり|お釣り|釣銭|税額|消費税|支払方法)(?:$|[\s:：\d])|^\d{2,4}[-ー]\d{2,4}[-ー]\d{3,4}$|^\d{8,}$/i;
  function text(value, label, limit, required = false) {
    if (value == null && !required) return '';
    if (typeof value !== 'string' || value.length > limit || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)
        || (required && !value.trim())) throw new Error(`${label}を確認してください。`);
    return value.trim();
  }
  function yen(value, label) {
    if (value == null || value === '') return null;
    if (!Number.isInteger(value) || value < 0 || value > maxYen) {
      throw new Error(`${label}は0〜50,000,000円の整数で入力してください。`);
    }
    return value;
  }
  function flag(value, label, fallback) {
    if (value === undefined || (value === null && fallback === null)) return fallback;
    if (typeof value !== 'boolean') throw new Error(`${label}は true または false で指定してください。`);
    return value;
  }
  function validate(input) {
    if (!object(input)) throw new Error('レシートのJSONオブジェクトを入力してください。');
    const store = text(input.store, '店舗名', 160, true);
    if (!dateValid(input.date)) throw new Error('購入日は実在する日付をYYYY-MM-DDで入力してください。');
    const time = text(input.time, '購入時刻', 5);
    if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('購入時刻はHH:MMで入力してください。');
    if (!Array.isArray(input.items) || !input.items.length || input.items.length > 80) throw new Error('商品明細を1〜80件入力してください。');
    const rows = input.items.map((item, index) => {
      const label = `${index + 1}行目`;
      if (!object(item)) throw new Error(`${label}の商品明細が不正です。`);
      const name = text(item.name, `${label}の商品名`, 160, true);
      if (nonProduct.test(name.normalize('NFKC'))) throw new Error(`${label}に商品以外の情報が含まれています。`);
      const quantity = item.quantity ?? null;
      if (quantity !== null && (!Number.isInteger(quantity) || quantity < 1 || quantity > 999)) {
        throw new Error(`${label}の数量は1〜999の整数で入力してください。`);
      }
      const expiry = item.expiry ?? null;
      if (expiry !== null && !dateValid(expiry)) throw new Error(`${label}の期限を確認してください。`);
      const expiryType = text(item.expiryType, `${label}の期限の種類`, 10);
      if (!['', 'best', 'use'].includes(expiryType)) throw new Error(`${label}の期限の種類を確認してください。`);
      const taxRate = item.taxRate ?? null;
      if (taxRate !== null && ![0, 8, 10].includes(taxRate)) throw new Error(`${label}の税率は0・8・10のいずれかです。`);
      const discountRate = item.discountRate == null ? null : Number(item.discountRate);
      if (discountRate !== null && (typeof item.discountRate !== 'number' || !Number.isFinite(discountRate) || discountRate < 0 || discountRate > 100)) {
        throw new Error(`${label}の割引率を確認してください。`);
      }
      return {name, quantity, unitPrice: yen(item.unitPrice, `${label}の単価`), amount: yen(item.amount, `${label}の商品金額`),
        discount: yen(item.discount, `${label}の値引き額`), finalAmount: yen(item.finalAmount, `${label}の値引き後金額`),
        unknownDiscount: item.discount === null,
        discountRate, taxRate, category: text(item.category, `${label}の分類`, 80),
        expiry, expiryType, addToStock: flag(item.addToStock, `${label}の在庫登録`, null),
        includedInParent: flag(item.includedInParent, `${label}のセット内訳`, false)};
    });
    if (rows.reduce((sum, row) => sum + (row.quantity ?? 0), 0) > 3000) throw new Error('数量の合計は3,000点までです。');
    const notes = input.reviewNotes ?? [];
    if (!Array.isArray(notes) || notes.length > 30) throw new Error('確認メモは30件までの配列で指定してください。');
    return {store, date: input.date, time, taxType: text(input.taxType, '税区分', 30), items: rows,
      subtotal: yen(input.subtotal, '小計'), tax8: yen(input.tax8, '8％税額'), tax10: yen(input.tax10, '10％税額'),
      total: yen(input.total, '支払合計'), reviewNotes: notes.map(note => text(note, '確認メモ', 300, true))};
  }

  function parse(raw) {
    if (raw.length > 100000) throw new Error('JSONが大きすぎます。');
    let value;
    const trimmed = raw.trim();
    const fence = trimmed.match(/^```(?:json)?[^\S\r\n]*\r?\n([\s\S]*?)\r?\n[ \t]*```$/i);
    try { value = JSON.parse(fence ? fence[1] : trimmed); }
    catch (error) { throw new Error('JSONの形式が正しくありません。ChatGPTのJSON全体を貼り付けてください。'); }
    return validate(value);
  }

  function calculate(receipt) {
    const warnings = [];
    const blocking = [];
    const sums = {before: 0, discount: 0, after: 0};
    const incomplete = new Set();
    const counted = receipt.items.filter(row => !row.includedInParent);
    if (!counted.length) blocking.push('合計対象の商品を1件以上入力してください。');
    const amounts = receipt.items.map((row, index) => {
      if (row.includedInParent) return null;
      if (/内訳|セットに含/.test(row.name)) blocking.push(`${index + 1}行目がセット内訳なら、合計対象外にしてください。`);
      const calculated = row.quantity != null && row.unitPrice != null ? row.quantity * row.unitPrice : null;
      const before = calculated ?? row.amount;
      if (calculated != null && row.amount != null && calculated !== row.amount) warnings.push(`${index + 1}行目の商品金額と数量×単価が一致しません。`);
      const discount = row.discount ?? (row.unknownDiscount || row.discountRate != null ||
        (row.finalAmount != null && row.amount != null && row.finalAmount !== row.amount) ? null : 0);
      const computedAfter = before != null && discount != null ? before - discount : null;
      if (computedAfter != null && computedAfter < 0) blocking.push(`${index + 1}行目の値引き額が商品金額を超えています。`);
      if (computedAfter != null && row.finalAmount != null && computedAfter !== row.finalAmount) warnings.push(`${index + 1}行目の記載値引き後金額と計算値が一致しません。`);
      const after = computedAfter ?? row.finalAmount;
      if (discount == null) warnings.push(`${index + 1}行目の値引き額は未取得です。記載金額を確認してください。`);
      for (const [key, value] of Object.entries({before, discount, after})) {
        if (value == null) incomplete.add(key);
        else sums[key] += value;
      }
      return after;
    });
    for (const key of incomplete) sums[key] = null;
    let tax = null, total = null;
    if (receipt.taxType === '内税') {
      tax = receipt.tax8 == null && receipt.tax10 == null ? null : (receipt.tax8 ?? 0) + (receipt.tax10 ?? 0);
      total = sums.after;
    } else if (receipt.taxType === '外税') {
      const missing = (receipt.tax8 == null && counted.some(row => row.taxRate == null || row.taxRate === 8)) ||
        (receipt.tax10 == null && counted.some(row => row.taxRate == null || row.taxRate === 10));
      if (missing) blocking.push('外税の記載税額を確認してください。対象がない税率は0円を入力できます。');
      else {
        tax = (receipt.tax8 ?? 0) + (receipt.tax10 ?? 0);
        if (sums.after != null) total = sums.after + tax;
      }
    } else blocking.push('内税・外税の区分を確認してください。混在するレシートは自動計算できません。');
    if (receipt.subtotal != null && sums.after != null && receipt.subtotal !== sums.after) warnings.push('記載小計と値引き後明細合計が一致しません。');
    if (total == null || receipt.total == null) blocking.push('計算合計またはレシート記載合計を確認してください。');
    return {sums, tax, total, amounts, difference: total == null || receipt.total == null ? null : total - receipt.total, warnings, blocking};
  }
  root.AIReceipt = {parse, validate, calculate};
})(globalThis);
