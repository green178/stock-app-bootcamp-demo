// 分類名と安定した分類IDを、在庫データとは別に保存する。
(function (root) {
  'use strict';

  const STORAGE_KEY = 'stockAppCategoriesV1';
  const ALIASES_KEY = 'stockAppCategoryAliasesV1';
  const DEFAULT_CATEGORIES = Object.freeze([
    Object.freeze({ id: 'fresh', label: '生鮮食品' }),
    Object.freeze({ id: 'chilled', label: '傷みやすい食品' }),
    Object.freeze({ id: 'pantry', label: 'その他の食品' }),
    Object.freeze({ id: 'daily', label: '日用品' })
  ]);
  const LEGACY_LABELS = Object.freeze({
    fresh: '生鮮食品',
    chilled: '傷みやすい食品',
    pantry: 'その他の食品',
    daily: '日用品'
  });

  function defaults() {
    return DEFAULT_CATEGORIES.map(category => ({ ...category }));
  }

  function cleanLabel(value) {
    return String(value == null ? '' : value).trim().replace(/\s+/gu, ' ');
  }

  function labelKey(value) {
    return cleanLabel(value).normalize('NFKC').toLowerCase();
  }

  function validate(categories) {
    if (!Array.isArray(categories)) {
      return { valid: false, index: -1, message: '分類データを読み取れません。' };
    }

    const ids = new Set();
    const labels = new Map();
    for (let index = 0; index < categories.length; index += 1) {
      const category = categories[index] || {};
      const id = String(category.id || '');
      const label = cleanLabel(category.label);
      if (!/^[a-z][a-z0-9-]{0,79}$/.test(id)) {
        return { valid: false, index, message: '分類の保存情報が正しくありません。' };
      }
      if (!label || label.length > 40) {
        return { valid: false, index, message: '分類名は1〜40文字で入力してください。' };
      }
      if (ids.has(id)) {
        return { valid: false, index, message: '同じ分類の保存情報があります。' };
      }
      const key = labelKey(label);
      if (labels.has(key)) {
        return {
          valid: false,
          index,
          duplicateIndex: labels.get(key),
          message: '分類名が重複しています。別の名前を入力してください。'
        };
      }
      ids.add(id);
      labels.set(key, index);
    }

    if (categories.length === 0) return { valid: false, index: -1, message: '分類を1つ以上登録してください。' };
    return { valid: true, index: -1, message: '' };
  }

  function load(storage) {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw == null) return defaults();
      const saved = JSON.parse(raw);
      const result = validate(saved);
      if (!result.valid) return defaults();
      return saved.map(category => ({ id: category.id, label: cleanLabel(category.label) }));
    } catch (error) {
      return defaults();
    }
  }

  function save(categories, storage) {
    const normalized = Array.isArray(categories)
      ? categories.map(category => ({ id: String(category.id || ''), label: cleanLabel(category.label) }))
      : categories;
    const result = validate(normalized);
    if (!result.valid) throw new Error(result.message);
    storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return normalized;
  }

  function loadAliases(storage, categories) {
    try {
      const raw = storage.getItem(ALIASES_KEY);
      if (raw == null) return {};
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
      const activeIds = new Set(categories.map(category => category.id));
      const aliases = {};
      Object.entries(saved).forEach(([id, alias]) => {
        if (!/^[a-z][a-z0-9-]{0,79}$/.test(id) || activeIds.has(id) || !alias || typeof alias !== 'object') return;
        const label = cleanLabel(alias.label);
        const targetId = String(alias.targetId || '');
        if (label && label.length <= 40 && activeIds.has(targetId)) aliases[id] = { label, targetId };
      });
      return aliases;
    } catch (error) {
      return {};
    }
  }

  function saveAliases(aliases, categories, storage) {
    const activeIds = new Set(categories.map(category => category.id));
    const normalized = {};
    Object.entries(aliases || {}).forEach(([id, alias]) => {
      const label = cleanLabel(alias && alias.label);
      const targetId = String(alias && alias.targetId || '');
      if (!/^[a-z][a-z0-9-]{0,79}$/.test(id) || activeIds.has(id) || !label || label.length > 40 || !activeIds.has(targetId)) {
        throw new Error('削除済み分類の引き継ぎ情報が正しくありません。');
      }
      normalized[id] = { label, targetId };
    });
    if (Object.keys(normalized).length) storage.setItem(ALIASES_KEY, JSON.stringify(normalized));
    else storage.removeItem(ALIASES_KEY);
    return normalized;
  }

  function createCategory(label, existing, aliases = {}) {
    const cleaned = cleanLabel(label);
    if (!cleaned || cleaned.length > 40) {
      throw new Error('分類名は1〜40文字で入力してください。');
    }
    const key = labelKey(cleaned);
    if (existing.some(category => labelKey(category.label) === key)) {
      throw new Error('分類名が重複しています。別の名前を入力してください。');
    }
    if (Object.values(aliases).some(alias => labelKey(alias.label) === key)) {
      throw new Error('過去に使われた分類名です。別の名前を入力してください。');
    }

    const ids = new Set(existing.map(category => category.id));
    Object.keys(aliases).forEach(id => ids.add(id));
    let id;
    do {
      const random = Math.random().toString(36).slice(2, 10);
      id = `custom-${Date.now().toString(36)}-${random}`;
    } while (ids.has(id));
    return [...existing.map(category => ({ ...category })), { id, label: cleaned }];
  }

  function removeCategory(categoryId, targetId, categories, aliases = {}) {
    const removed = categories.find(category => category.id === categoryId);
    const target = categories.find(category => category.id === targetId);
    if (!removed) throw new Error('削除する分類が見つかりません。');
    if (categories.length <= 1) throw new Error('分類は最低1つ必要です。');
    if (!target || target.id === removed.id) throw new Error('移行先の分類を選んでください。');

    const nextCategories = categories.filter(category => category.id !== categoryId).map(category => ({ ...category }));
    const nextAliases = {};
    Object.entries(aliases || {}).forEach(([id, alias]) => {
      nextAliases[id] = { label: cleanLabel(alias.label), targetId: alias.targetId === categoryId ? targetId : alias.targetId };
    });
    nextAliases[categoryId] = { label: removed.label, targetId };
    return { categories: nextCategories, aliases: nextAliases };
  }

  function labelMap(categories) {
    const labels = Object.create(null);
    categories.forEach(category => { labels[category.id] = category.label; });
    return labels;
  }

  function resolveId(value, categories, aliases = {}) {
    const raw = String(value || '').trim();
    const direct = categories.find(category => category.id === raw);
    if (direct) return direct.id;

    const key = labelKey(raw);
    const current = categories.find(category => labelKey(category.label) === key);
    if (current) return current.id;

    const legacy = DEFAULT_CATEGORIES.find(category => labelKey(LEGACY_LABELS[category.id]) === key);
    if (legacy && categories.some(category => category.id === legacy.id)) return legacy.id;
    const retired = aliases[raw] || Object.values(aliases).find(alias => labelKey(alias.label) === key);
    return retired && categories.some(category => category.id === retired.targetId) ? retired.targetId : '';
  }

  function matchCategory(text) {
    if (/(シャンプー|洗剤|柔軟剤|石鹸|せっけん|歯磨き|ティッシュ|トイレット|スポンジ|ラップ|洗濯|掃除|メガネ)/.test(text)) return 'daily';
    if (/(牛乳|ヨーグルト|豆腐|納豆|惣菜|弁当|生クリーム|チーズ|卵|たまご)/.test(text)) return 'chilled';
    if (/(小松菜|ほうれん草|キャベツ|レタス|トマト|きゅうり|玉ねぎ|にんじん|じゃがいも|いちご|りんご|バナナ|みかん|鶏肉|豚肉|牛肉|ひき肉|刺身|鮮魚|さけ|鮭|サバ|鯖|白菜|きのこ|もやし)/.test(text)) return 'fresh';
    return '';
  }

  // 既存の4分類を返す規則を維持する。追加分類は手動選択または商品ごとの記憶で使う。
  function guessCategory(name, categories, aliases = {}) {
    const id = matchCategory(String(name || '').replace(/\s/g, '').toLowerCase()) || 'pantry';
    if (!Array.isArray(categories)) return id;
    return resolveId(id, categories, aliases) || resolveId('pantry', categories, aliases) || (categories[0] && categories[0].id) || '';
  }

  function hasStockCategoryMatch(name) {
    const text = String(name || '').replace(/\s/g, '').toLowerCase();
    return Boolean(matchCategory(text) || /食品|食パン|菓子|おはぎ|プリン|せんべい|ビスケット|缶詰|化粧水|乳液/.test(text));
  }

  function migrateAssignments(categoryId, targetId, items, memory, categories, aliases = {}) {
    const nextItems = items.map(item => {
      const assigned = resolveId(item.category, categories, aliases) || guessCategory(item.name, categories, aliases);
      return assigned === categoryId ? { ...item, category: targetId } : { ...item };
    });
    const nextMemory = {};
    let memoryChanged = false;
    Object.entries(memory || {}).forEach(([name, category]) => {
      const assigned = resolveId(category, categories, aliases);
      nextMemory[name] = assigned === categoryId ? targetId : category;
      if (assigned === categoryId) memoryChanged = true;
    });
    return {
      items: nextItems,
      memory: nextMemory,
      itemsChanged: nextItems.some((item, index) => item.category !== items[index].category),
      memoryChanged
    };
  }

  root.StockCategoryStore = Object.freeze({
    STORAGE_KEY,
    ALIASES_KEY,
    defaults,
    cleanLabel,
    validate,
    load,
    save,
    loadAliases,
    saveAliases,
    createCategory,
    removeCategory,
    labelMap,
    resolveId,
    guessCategory,
    hasStockCategoryMatch,
    migrateAssignments
  });
})(typeof window === 'undefined' ? globalThis : window);
