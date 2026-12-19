// 商品ごとの在庫僅少・在庫切れ判定。基準数は既存のitemsデータに保存する。
(function (root) {
  'use strict';

  const DEFAULT_THRESHOLD = 1;
  const MAX_THRESHOLD = 999;

  function thresholdFor(item) {
    if (!item || item.lowStockThreshold == null || item.lowStockThreshold === '') return DEFAULT_THRESHOLD;
    const threshold = Number(item.lowStockThreshold);
    return Number.isInteger(threshold) && threshold >= 0 && threshold <= MAX_THRESHOLD
      ? threshold
      : DEFAULT_THRESHOLD;
  }

  function statusFor(item) {
    if (!item || item.quantity == null || String(item.quantity).trim() === '') return null;
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || !Number.isFinite(quantity)) return null;
    const threshold = thresholdFor(item);
    if (quantity <= 0) return { status: 'out', label: '在庫切れ', quantity, threshold };
    if (quantity <= threshold) return { status: 'low', label: '在庫僅少', quantity, threshold };
    return null;
  }

  function notices(items) {
    return (Array.isArray(items) ? items : [])
      .map((item, index) => {
        const result = statusFor(item);
        return result ? { ...result, item, index } : null;
      })
      .filter(Boolean)
      .sort((a, b) => (a.status === 'out' ? 0 : 1) - (b.status === 'out' ? 0 : 1));
  }

  root.StockAlertRules = Object.freeze({
    DEFAULT_THRESHOLD,
    MAX_THRESHOLD,
    thresholdFor,
    statusFor,
    notices
  });
})(typeof window === 'undefined' ? globalThis : window);
