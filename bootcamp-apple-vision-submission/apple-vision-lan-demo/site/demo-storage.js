'use strict';

const demoStorage = (() => {
  const records = new Map();
  return Object.freeze({
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, String(value)),
    removeItem: key => records.delete(key),
  });
})();
