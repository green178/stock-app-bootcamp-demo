(function (root) {
  'use strict';

  const prefix = 'bootCampStockAppDemoV1:';
  const date = new Date();
  const localDate = value => [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, '0'),
    String(value.getDate()).padStart(2, '0'),
  ].join('-');
  const today = localDate(date);
  const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const sample = new Map([
    ['items', JSON.stringify([
      {name: '牛乳', quantity: 1, category: 'chilled', purchasedAt: today,
        expiryDate: localDate(tomorrow), expiryType: 'use'},
      {name: 'たまご', quantity: 0, category: 'chilled'},
      {name: 'パスタ', quantity: 3, category: 'pantry'},
    ])],
    ['stockAppPurchaseHistoryV1', JSON.stringify([{
      id: 'bootcamp-sample-purchase', date: today, savedAt: date.toISOString(),
      paidTotal: 420, subtotal: 420,
      items: [
        {name: '牛乳', quantity: 1, amount: 220, category: 'chilled'},
        {name: 'パスタ', quantity: 1, amount: 200, category: 'pantry'},
      ],
    }])],
  ]);

  root.bootCampStorage = Object.freeze({
    getItem: key => root.localStorage.getItem(prefix + key) ?? sample.get(key) ?? null,
    setItem: (key, value) => root.localStorage.setItem(prefix + key, value),
    removeItem: key => root.localStorage.removeItem(prefix + key),
  });
})(window);
