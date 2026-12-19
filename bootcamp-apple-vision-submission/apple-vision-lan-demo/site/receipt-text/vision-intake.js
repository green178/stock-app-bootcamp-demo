'use strict';

const get = id => document.getElementById(id);
const inputs = [get('camera'), get('photos')];
const status = get('status');
const timing = get('scan-timing');
const preview = get('preview');
const existingReceipt = get('open-existing-receipt');
let imageUrl;
let busy = false;

async function read(file, selectedAt) {
  if (!file || busy) return;
  busy = true;
  for (const input of inputs) input.disabled = true;
  ReceiptReview.hide();
  timing.hidden = existingReceipt.hidden = true;
  status.textContent = 'Macで読み取っています…';
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = URL.createObjectURL(file);
  preview.src = imageUrl;
  preview.hidden = false;
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch('../api/scan', {
      method: 'POST', body: file, headers: {'Content-Type': 'application/octet-stream'},
      cache: 'no-store', signal: controller.signal,
    });
    const reading = await response.json();
    if (!response.ok) throw new Error(reading.error);
    const id = reading.id;
    const receipt = ReceiptStructure.parse(reading);
    const original = ReceiptStructure.exportReceipt(receipt);
    const openHistory = index => window.parent.openPaddleHistory(window, id, index);
    const existing = window.parent.findPaddleHistory(window, id);
    if (existing >= 0) {
      existingReceipt.onclick = () => openHistory(existing);
      existingReceipt.hidden = false;
      status.textContent = '同じ画像は登録済みです。';
    } else {
      ReceiptReview.open(receipt, null,
        (confirmed, duplicateApproved) => window.parent.receivePaddleReceipt(window, id, original, confirmed, duplicateApproved),
        name => window.parent.classifyPaddleProduct(name), openHistory);
      status.textContent = receipt.items.length
        ? `${receipt.items.length}品目を読み取りました。原本と照合してください。`
        : '商品明細が見つかりませんでした。原本を見ながら明細を追加するか、撮り直してください。';
      get('review').prepend(timing);
      get('review').scrollIntoView({block:'start'});
    }

    // Measure the visible result after a paint opportunity, including image transfer.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const elapsed = Math.round(performance.now() - selectedAt);
      const total = (elapsed / 1000).toFixed(1);
      const vision = (reading.visionMs / 1000).toFixed(1);
      timing.textContent = `画像確定から結果表示まで ${total} 秒（Macの認識 ${vision} 秒）`;
      timing.hidden = false;
      void fetch('../api/timing', {method:'POST', cache:'no-store',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({trial:reading.trial, elapsed, items:receipt.items.length}),
        keepalive:true}).catch(() => {});
    }));
  } catch (error) {
    status.textContent = error.name === 'AbortError'
      ? '30秒以内に結果が返りませんでした。Macとの接続を確認して再試行してください。'
      : error.message || '読み取りに失敗しました。';
  } finally {
    clearTimeout(deadline);
    busy = false;
    for (const input of inputs) input.disabled = false;
  }
}

for (const input of inputs) {
  input.onchange = () => {
    const selectedAt = performance.now();
    const file = input.files[0];
    input.value = '';
    void read(file, selectedAt);
  };
}
addEventListener('pagehide', () => { if (imageUrl) URL.revokeObjectURL(imageUrl); });
