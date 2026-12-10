(function (root) {
  'use strict';

  const STORAGE_KEY = 'stockAppShoppingListV1';

  function currentStock(items, normalizeName) {
    const stock = new Map();
    for (const item of items) {
      const key = normalizeName(item.name);
      if (!key || stock.has(key)) continue;
      const quantity = item.quantity != null && String(item.quantity).trim() !== ''
        ? Number(item.quantity) : NaN;
      stock.set(key, {
        name: item.name,
        quantity: Number.isInteger(quantity) ? quantity : null,
        alert: root.StockAlertRules.statusFor(item),
      });
    }
    return stock;
  }

  function stockState(stock) {
    return JSON.stringify(stock
      ? [stock.quantity, stock.alert?.status ?? null]
      : null);
  }

  function reconcile(rows, deleted, stock) {
    let changed = false;
    for (const [key, state] of deleted) {
      if (state === stockState(stock.get(key))) continue;
      deleted.delete(key);
      changed = true;
    }
    for (const [key, item] of stock) {
      if (!item.alert || rows.has(key) || deleted.has(key)) continue;
      rows.set(key, {name: item.name, purchased: false});
      changed = true;
    }
    return changed;
  }

  function stockLabel(item) {
    if (!item) return '在庫未登録';
    if (item.quantity === null) return '在庫数未確認';
    return `${item.alert?.label || '在庫あり'}：${item.quantity}個`;
  }

  function mountStockShoppingList({getItems, normalizeName, setStatus, showFieldError, clearFieldError}) {
    const entry = document.getElementById('shoppingEntry');
    const toggleEntry = document.getElementById('shoppingToggleEntry');
    const form = document.getElementById('shoppingForm');
    const nameInput = document.getElementById('shoppingName');
    const status = document.getElementById('shoppingStatus');
    const undoButton = document.getElementById('shoppingUndoButton');
    const list = document.getElementById('shoppingList');
    const empty = document.getElementById('shoppingEmpty');
    let renderedRows = new Map();
    let lastDeleted = null;

    function render(rows, stock) {
      list.replaceChildren();
      renderedRows = new Map();
      empty.hidden = rows.size > 0;
      for (const [key, row] of rows) {
        const item = stock.get(key);
        const displayName = item?.name || row.name;
        const li = document.createElement('li');
        li.className = 'shopping-row stock-item';
        li.classList.toggle('is-purchased', row.purchased);
        if (item?.alert) li.classList.add(`stock-notice-${item.alert.status}`);
        const summary = document.createElement('div');
        summary.className = 'stock-summary';
        const name = document.createElement('strong');
        name.textContent = displayName;
        const detail = document.createElement('small');
        detail.className = 'stock-notice-status';
        detail.textContent = stockLabel(item);
        summary.append(name, detail);

        const label = document.createElement('label');
        label.className = 'shopping-check';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = row.purchased;
        checkbox.setAttribute('aria-label', `${displayName}を購入済みにする`);
        label.append(checkbox, '購入済み');
        checkbox.onchange = () => {
          const purchased = checkbox.checked;
          if (update(({rows}) => {
            const current = rows.get(key);
            if (!current) return false;
            rows.set(key, {...current, purchased});
            return true;
          }, purchased ? '購入済みとして保存しました。' : '購入済みのチェックを解除しました。')) {
            renderedRows.get(key)?.focus();
          } else {
            checkbox.checked = row.purchased;
          }
        };

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'delete-stock';
        remove.textContent = '削除';
        remove.setAttribute('aria-label', `${displayName}を削除`);
        remove.onclick = () => {
          let removed;
          if (!update(({rows, deleted, stock}) => {
            removed = rows.get(key);
            if (!removed) return false;
            rows.delete(key);
            deleted.set(key, stockState(stock.get(key)));
            return true;
          }, `「${displayName}」を削除しました。`)) return;
          lastDeleted = {key, row: removed};
          undoButton.hidden = false;
          undoButton.focus();
        };
        li.append(summary, label, remove);
        list.append(li);
        renderedRows.set(key, checkbox);
      }
    }

    function update(change, successMessage) {
      const stock = currentStock(getItems(), normalizeName);
      let rows;
      let deleted;
      let edited;
      let automaticallyChanged;
      try {
        const raw = root.bootCampStorage.getItem(STORAGE_KEY);
        const saved = raw === null ? {rows: [], deleted: []} : JSON.parse(raw);
        rows = new Map(saved.rows);
        deleted = new Map(saved.deleted);
        automaticallyChanged = reconcile(rows, deleted, stock);
        edited = change?.({rows, deleted, stock}) ?? false;
        if (automaticallyChanged || edited) {
          root.bootCampStorage.setItem(STORAGE_KEY, JSON.stringify({rows: [...rows], deleted: [...deleted]}));
        }
      } catch (error) {
        setStatus(status, '買い物リストを保存または読み込みできませんでした。もう一度お試しください。', true);
        return false;
      }
      render(rows, stock);
      if (edited) setStatus(status, successMessage);
      else if (automaticallyChanged) setStatus(status, '在庫に合わせて買い物リストを更新しました。');
      else if (status.classList.contains('stock-error')) setStatus(status, '');
      return edited;
    }

    function setEntry(open) {
      entry.hidden = !open;
      toggleEntry.setAttribute('aria-expanded', String(open));
      if (open) nameInput.focus();
      else toggleEntry.focus();
    }

    toggleEntry.onclick = () => setEntry(entry.hidden);
    document.getElementById('shoppingCloseEntry').onclick = () => setEntry(false);
    nameInput.oninput = () => clearFieldError(nameInput);

    form.onsubmit = event => {
      event.preventDefault();
      const name = nameInput.value.trim();
      const key = normalizeName(name);
      if (!key) {
        showFieldError(nameInput, '商品名を入力してください。');
        return;
      }
      if (!update(({rows, deleted}) => {
        if (rows.has(key)) {
          showFieldError(nameInput, 'この商品はすでに買い物リストにあります。');
          return false;
        }
        deleted.delete(key);
        rows.set(key, {name, purchased: false});
        return true;
      }, `「${name}」を追加しました。`)) return;
      form.reset();
      clearFieldError(nameInput);
      setEntry(false);
      if (lastDeleted?.key === key) {
        lastDeleted = null;
        undoButton.hidden = true;
      }
    };

    undoButton.onclick = () => {
      if (!lastDeleted) return;
      const {key, row} = lastDeleted;
      if (!update(({rows, deleted}) => {
        deleted.delete(key);
        rows.set(key, row);
        return true;
      }, `「${row.name}」を元に戻しました。`)) return;
      lastDeleted = null;
      undoButton.hidden = true;
      renderedRows.get(key)?.focus();
    };

    return {sync: () => update()};
  }

  root.mountStockShoppingList = mountStockShoppingList;
})(window);
