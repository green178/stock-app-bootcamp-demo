
    const items = JSON.parse(
      demoStorage.getItem("items") || "[]"
    );
const pendingQuantities = new Map();
// 画面を切り替えても入力欄と未保存の数量は保持する。
const appScroll = document.getElementById('appScroll');
const appNavigation = document.getElementById('appNavigation');
const navButtons = appNavigation.querySelectorAll('[data-screen]');
const inventoryPanel = document.getElementById('inventoryPanel');
const screenPanels = {
  home: document.getElementById('homePanel'),
  inventory: inventoryPanel,
  shopping: document.getElementById('shoppingPanel'),
  history: document.getElementById('historyPanel'),
  receipt: document.getElementById('receiptReviewPanel'),
  paddle: document.getElementById('paddleReceiptPanel'),
};
const paddleFrame = document.getElementById('paddleReceiptFrame');
const screenTitles = {
  home: 'homeTitle',
  inventory: 'inventoryScreenTitle',
  shopping: 'shoppingTitle',
  history: 'historyTitle',
};
let currentScreen = 'home';

function showScreen(screen) {
  if (screen === currentScreen) return;
  for (const [name, panel] of Object.entries(screenPanels)) panel.hidden = name !== screen;
  for (const button of navButtons) {
    if (button.dataset.screen === screen) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  currentScreen = screen;
  appScroll.classList.toggle('paddle-screen', screen === 'paddle');
  // レシート確認中は既存の登録・キャンセル操作を使う。
  appNavigation.hidden = screen === 'receipt' || screen === 'paddle';
  if (screen === 'shopping') shoppingList.sync();
  if (screen === 'history') renderPurchaseHistory();
  appScroll.scrollTo(0, 0);
  const headingId = screenTitles[screen];
  if (headingId) document.getElementById(headingId).focus({preventScroll: true});
}

for (const button of navButtons) button.onclick = () => showScreen(button.dataset.screen);
document.getElementById('openInventoryButton').onclick = () => showScreen('inventory');
document.getElementById('openShoppingButton').onclick = () => showScreen('shopping');
document.getElementById('openHistoryButton').onclick = () => showScreen('history');
document.getElementById('openPaddleReceipt').onclick = () => {
  const capture = new URL('receipt-text/index.html?mode=stock', location.href);
  paddleFrame.src = capture.href;
  showScreen('paddle');
};
function closePaddleReceipt() {
  showScreen('home');
  paddleFrame.removeAttribute('src');
}
document.getElementById('closePaddleReceipt').onclick = closePaddleReceipt;
for (const id of ['backHomeButton', 'shoppingBackButton', 'historyBackButton']) {
  document.getElementById(id).onclick = () => showScreen('home');
}

// 久しぶりにアプリを開いたときのイルカのコメント
function checkDolphinMessage() {
  const lastVisit = demoStorage.getItem("lastVisitDate");
  const now = Date.now();
  let message = "";

  if (lastVisit) {
    const days = Math.floor((now - Number(lastVisit)) / 86400000);

    if (days >= 7) {
      message = "冷蔵庫の中が心配です。大丈夫かな？";
    } else if (days >= 5) {
      message = "もしかして、私のことをお忘れではありませんか？";
    } else if (days >= 3) {
      message = "あれ？ 最近お見かけしませんね。";
    }
  }

  if (message) {
    document.getElementById("dolphinText").textContent = message;
    document.getElementById("dolphinMessage").style.display = "flex";
  }

  demoStorage.setItem("lastVisitDate", String(now));
}
checkDolphinMessage();
    // 分類名とIDは在庫データから分けて保存する。IDは名称変更後も維持する。
    const CategoryStore = window.StockCategoryStore;
    let managedCategories = CategoryStore.load(demoStorage);
    let categoryAliases = CategoryStore.loadAliases(demoStorage, managedCategories);
    let categoryLabels = CategoryStore.labelMap(managedCategories);
    function guessCategory(name) { return CategoryStore.guessCategory(name, managedCategories, categoryAliases); }
    const CATEGORY_MEMORY_KEY = 'stockAppCategoryMemoryV1';
    const expiryLabels={use:'消費期限',best:'賞味期限'};
    function categoryOf(item) { return CategoryStore.resolveId(item.category,managedCategories,categoryAliases) || guessCategory(item.name); }
    function categoryDisplayLabel(value) {
      const raw=String(value||'').trim();
      if(categoryAliases[raw])return categoryAliases[raw].label;
      const retired=Object.values(categoryAliases).find(alias=>alias.label===raw);
      if(retired)return retired.label;
      const id=CategoryStore.resolveId(raw,managedCategories,categoryAliases);
      return categoryLabels[id]||raw||'分類未記録';
    }
    const categoryManagerDialog = document.getElementById('categoryManagerDialog');
    const categoryManagerList = document.getElementById('categoryManagerList');
    const categoryManagerStatus = document.getElementById('categoryManagerStatus');
    const categoryEditDialog = document.getElementById('categoryEditDialog');
    const categoryEditForm = document.getElementById('categoryEditForm');
    const categoryEditName = document.getElementById('categoryEditName');
    const categoryEditError = document.getElementById('categoryEditError');
    const categoryDeleteDialog = document.getElementById('categoryDeleteDialog');
    const categoryDeleteForm = document.getElementById('categoryDeleteForm');
    const categoryDeleteDescription = document.getElementById('categoryDeleteDescription');
    const categoryDeleteTarget = document.getElementById('categoryDeleteTarget');
    const categoryDeleteError = document.getElementById('categoryDeleteError');
    let categoryManagerOpener = null;
    let categoryEditOpener = null;
    let categoryDeleteOpener = null;
    let categoryEditMode;
    let categoryDeleteId = '';

    function renderCategoryManagerList() {
      categoryManagerList.replaceChildren();
      managedCategories.forEach(category=>{
        const row=document.createElement('div');row.className='category-manager-row';
        const label=document.createElement('span');label.className='category-manager-label';label.textContent=category.label;
        const actions=document.createElement('div');actions.className='category-manager-row-actions';
        const rename=document.createElement('button');rename.type='button';rename.textContent='名称変更';rename.setAttribute('aria-label',`${category.label}の名称変更`);
        rename.addEventListener('click',()=>openCategoryEdit('rename',category.id,rename));
        const remove=document.createElement('button');remove.type='button';remove.className='category-delete-button';remove.textContent='削除';remove.setAttribute('aria-label',`${category.label}を削除`);
        remove.disabled=managedCategories.length<=1;
        remove.title=remove.disabled?'分類は最低1つ必要です。':'';
        remove.addEventListener('click',()=>openCategoryDelete(category.id,remove));
        actions.append(rename,remove);row.append(label,actions);categoryManagerList.append(row);
      });
    }
    function persistCategoryChanges(nextCategories,nextAliases,migration) {
      const keys=[CategoryStore.STORAGE_KEY];
      if(nextAliases)keys.push(CategoryStore.ALIASES_KEY);
      if(migration?.itemsChanged)keys.push('items');
      if(migration?.memoryChanged)keys.push(CATEGORY_MEMORY_KEY);
      const previous=keys.map(key=>[key,demoStorage.getItem(key)]);
      try {
        CategoryStore.save(nextCategories,demoStorage);
        if(nextAliases)CategoryStore.saveAliases(nextAliases,nextCategories,demoStorage);
        if(migration?.itemsChanged)demoStorage.setItem('items',JSON.stringify(migration.items));
        if(migration?.memoryChanged)demoStorage.setItem(CATEGORY_MEMORY_KEY,JSON.stringify(migration.memory));
      } catch(error) {
        try {previous.forEach(([key,value])=>{if(value===null)demoStorage.removeItem(key);else demoStorage.setItem(key,value);});} catch(restoreError) {}
        throw error;
      }
      if(migration?.itemsChanged)items.splice(0,items.length,...migration.items);
      managedCategories=nextCategories;
      if(nextAliases)categoryAliases=nextAliases;
      categoryLabels=CategoryStore.labelMap(managedCategories);
      showItems();
    }
    function openCategoryManager(event) {
      categoryManagerOpener=event.currentTarget;
      renderCategoryManagerList();
      categoryManagerStatus.textContent='分類の追加・変更・削除は、操作ごとに保存されます。';
      categoryManagerDialog.showModal();
    }
    function openCategoryEdit(mode,categoryId,opener) {
      categoryEditMode={mode,categoryId};
      categoryEditOpener=opener;
      categoryEditName.value=mode==='rename'?managedCategories.find(category=>category.id===categoryId)?.label||'':'';
      categoryEditError.textContent='';categoryEditError.hidden=true;categoryEditName.removeAttribute('aria-invalid');
      document.getElementById('categoryEditTitle').textContent=mode==='rename'?'名称変更':'新しい分類を追加';
      categoryEditDialog.showModal();categoryEditName.focus();
    }
    function readRawCategoryMemory() {
      try {
        const raw=demoStorage.getItem(CATEGORY_MEMORY_KEY);
        if(raw===null)return {value:{},valid:true};
        const value=JSON.parse(raw);
        return value&&typeof value==='object'&&!Array.isArray(value)?{value,valid:true}:{value:{},valid:false};
      } catch(error) { return {value:{},valid:false}; }
    }
    function openCategoryDelete(categoryId,opener) {
      const category=managedCategories.find(entry=>entry.id===categoryId);if(!category)return;
      categoryDeleteId=categoryId;categoryDeleteOpener=opener;
      const usageItems=items.filter(item=>categoryOf(item)===categoryId).length;
      const storedMemory=readRawCategoryMemory();
      const usageMemory=storedMemory.valid?Object.values(storedMemory.value).filter(value=>CategoryStore.resolveId(value,managedCategories,categoryAliases)===categoryId).length:0;
      const usageDescription=usageItems||usageMemory
        ?`在庫商品 ${usageItems}件、分類記憶 ${usageMemory}件で使用中です。`
        :'現在、在庫商品と分類記憶では使用されていません。';
      categoryDeleteDescription.textContent=`「${category.label}」を削除します。${usageDescription}移行先を選んでください。`;
      categoryDeleteTarget.replaceChildren();
      managedCategories.filter(entry=>entry.id!==categoryId).forEach(entry=>{
        const option=document.createElement('option');option.value=entry.id;option.textContent=entry.label;categoryDeleteTarget.append(option);
      });
      const defaultTarget=managedCategories.find(entry=>entry.id==='pantry'&&entry.id!==categoryId)||managedCategories.find(entry=>entry.id!==categoryId);
      if(defaultTarget)categoryDeleteTarget.value=defaultTarget.id;
      categoryDeleteError.textContent='';categoryDeleteError.hidden=true;categoryDeleteTarget.removeAttribute('aria-invalid');
      categoryDeleteDialog.showModal();
    }
    document.getElementById('manageCategoriesInventory').addEventListener('click',openCategoryManager);
    document.getElementById('closeCategoryManager').addEventListener('click',()=>categoryManagerDialog.close());
    document.getElementById('addManagedCategory').addEventListener('click',event=>openCategoryEdit('add','',event.currentTarget));
    categoryManagerDialog.addEventListener('close',()=>{
      if(categoryManagerOpener){categoryManagerOpener.focus();categoryManagerOpener=null;}
    });
    categoryEditDialog.addEventListener('close',()=>{
      if(categoryEditOpener?.isConnected)categoryEditOpener.focus();
      else if(categoryManagerDialog.open)document.getElementById('addManagedCategory').focus();
      categoryEditOpener=null;
    });
    document.getElementById('cancelCategoryEdit').addEventListener('click',()=>categoryEditDialog.close());
    categoryEditForm.addEventListener('submit',event=>{
      event.preventDefault();
      const label=CategoryStore.cleanLabel(categoryEditName.value);
      const duplicateRetiredName=Object.values(categoryAliases).some(alias=>alias.label.normalize('NFKC').toLowerCase()===label.normalize('NFKC').toLowerCase());
      if(!label||label.length>40){categoryEditName.setAttribute('aria-invalid','true');categoryEditError.textContent='分類名は1〜40文字で入力してください。';categoryEditError.hidden=false;categoryEditName.focus();return;}
      if(duplicateRetiredName){categoryEditName.setAttribute('aria-invalid','true');categoryEditError.textContent='過去に使われた分類名です。別の名前を入力してください。';categoryEditError.hidden=false;categoryEditName.focus();return;}
      let next;
      try {
        if(categoryEditMode.mode==='add')next=CategoryStore.createCategory(label,managedCategories,categoryAliases);
        else next=managedCategories.map(category=>category.id===categoryEditMode.categoryId?{...category,label}:({...category}));
        const validation=CategoryStore.validate(next);
        if(!validation.valid)throw new Error(validation.message);
        persistCategoryChanges(next,null,null);
      } catch(error) {
        categoryEditName.setAttribute('aria-invalid','true');categoryEditError.textContent=error.message||'保存できませんでした。';categoryEditError.hidden=false;categoryEditName.focus();return;
      }
      categoryEditDialog.close();
      renderCategoryManagerList();
      categoryManagerStatus.textContent='保存しました。手動登録と在庫一覧に反映されています。';
    });
    document.getElementById('cancelCategoryDelete').addEventListener('click',()=>categoryDeleteDialog.close());
    categoryDeleteDialog.addEventListener('close',()=>{
      if(categoryDeleteOpener?.isConnected)categoryDeleteOpener.focus();
      else if(categoryManagerDialog.open)document.getElementById('addManagedCategory').focus();
      categoryDeleteOpener=null;
    });
    categoryDeleteForm.addEventListener('submit',event=>{
      event.preventDefault();
      const targetId=categoryDeleteTarget.value;
      const deletedLabel=managedCategories.find(category=>category.id===categoryDeleteId)?.label||'分類';
      try {
        const removed=CategoryStore.removeCategory(categoryDeleteId,targetId,managedCategories,categoryAliases);
        const storedMemory=readRawCategoryMemory();
        const migration=CategoryStore.migrateAssignments(categoryDeleteId,targetId,items,storedMemory.value,managedCategories,categoryAliases);
        if(!storedMemory.valid)migration.memoryChanged=false;
        persistCategoryChanges(removed.categories,removed.aliases,migration);
      } catch(error) {
        categoryDeleteTarget.setAttribute('aria-invalid','true');categoryDeleteError.textContent=error.message||'削除できませんでした。';categoryDeleteError.hidden=false;return;
      }
      categoryDeleteDialog.close();
      renderCategoryManagerList();
      categoryManagerStatus.textContent=`「${deletedLabel}」を削除し、在庫と分類記憶を移行しました。購入履歴は変更していません。`;
      categoryDeleteId='';
    });
    // 全角英数字と空白だけを整える。丸数字や記号、容量・型番の違いは残す。
    function normalizeProductName(name) {
      return String(name || '')
        .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xFEE0))
        .replace(/[\uFF66-\uFF9F]+/g, kana => kana.normalize('NFKC'))
        .replace(/\s+/gu, '')
        .toLowerCase();
    }
    function readCategoryMemory() {
      try {
        const saved = JSON.parse(demoStorage.getItem(CATEGORY_MEMORY_KEY) || '{}');
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
        return Object.fromEntries(Object.entries(saved).map(([name, category])=>[name,CategoryStore.resolveId(category,managedCategories,categoryAliases)])
          .filter(([name, category])=>name&&category));
      } catch (error) { return {}; }
    }
    function rememberedCategory(name) {
      const key = normalizeProductName(name);
      return key ? readCategoryMemory()[key] || '' : '';
    }
    function rememberCategory(name, category) {
      const key = normalizeProductName(name);
      if (!key || !Object.prototype.hasOwnProperty.call(categoryLabels, category)) return;
      const memory = Object.assign(Object.create(null), readCategoryMemory());
      memory[key] = category;
      demoStorage.setItem(CATEGORY_MEMORY_KEY, JSON.stringify(memory));
    }
    function categoryFromReceipt(value) {
      return CategoryStore.resolveId(value,managedCategories,categoryAliases);
    }
    function todayStr(){ const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); }
    function daysFromToday(ymd){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(ymd||'')) return null;
      const parts=ymd.split('-').map(Number), today=todayStr().split('-').map(Number);
      return Math.round((Date.UTC(parts[0],parts[1]-1,parts[2])-Date.UTC(today[0],today[1]-1,today[2]))/86400000);
    }
    function expiryStatus(item) {
      if(Number(item.quantity)<=0 || categoryOf(item)==='daily') return null;
      if(item.expiryDate){
        const days=daysFromToday(item.expiryDate);
        const kind=expiryLabels[item.expiryType]||'登録した期限';
        if(days!==null && days<0) return `${kind}が${Math.abs(days)}日前に過ぎています。表示・保存状況を確認してください。`;
        if(days===0) return `${kind}が今日です。確認してください。`;
        if(days!==null && days<=2) return `${kind}まであと${days}日です。`;
        return null;
      }
      if(['fresh','chilled'].includes(categoryOf(item)) && item.purchasedAt){
        const age=daysFromToday(item.purchasedAt);
        if(age!==null && age<=-3) return `購入から${Math.abs(age)}日です。期限未登録のため、状態を確認してみませんか？`;
      }
      return null;
    }
    function renderExpiryAlerts(){
      const ul=document.getElementById('expiryAlerts'); ul.replaceChildren();
      const notices=items.map(item=>({item,message:expiryStatus(item)})).filter(x=>x.message);
      notices.forEach(({item,message})=>{
        const li=document.createElement('li');
        const label=document.createElement('div');label.className='alert-label';label.textContent=item.name;
        const body=document.createElement('div');body.textContent=message;
        li.append(label,body);ul.append(li);
      });
      document.getElementById('expiryEmpty').hidden=notices.length>0;
      document.getElementById('expiryCount').textContent=`（${notices.length}件）`;
    }
    function renderStockNotices(){
      const notices = StockAlertRules.notices(items);
      for (const prefix of ['stockNotice', 'inventoryStockNotice']) {
        const list = document.getElementById(prefix + 'List');
        list.replaceChildren();
        notices.forEach(({item, status, label, quantity, threshold}) => {
          const row = document.createElement('li');
          row.className = `stock-notice-${status}`;
          const name = document.createElement('strong');
          name.className = 'stock-notice-name';
          name.textContent = item.name || '商品名未設定';
          const state = document.createElement('strong');
          state.className = 'stock-notice-status';
          state.textContent = `${label} · ${quantity}個（基準 ${threshold}個）`;
          row.append(name, state);
          list.append(row);
        });
        document.getElementById(prefix + 'Count').textContent = `${notices.length}件`;
        document.getElementById(prefix + 'Empty').hidden = notices.length > 0;
      }
    }

    const quantityStatus = document.getElementById('quantityStatus');
    const saveQuantityButton = document.getElementById('saveQuantityButton');
    const inventoryStatus = document.getElementById('inventoryStatus');
    const manualStockEntry = document.getElementById('manualStockEntry');
    const toggleManualStockEntry = document.getElementById('toggleManualStockEntry');

    function setManualStockEntry(open) {
      manualStockEntry.hidden = !open;
      toggleManualStockEntry.setAttribute('aria-expanded', String(open));
      if (open) document.getElementById('name').focus();
      else if (!inventoryPanel.hidden) toggleManualStockEntry.focus();
    }

    toggleManualStockEntry.onclick = () => setManualStockEntry(manualStockEntry.hidden);
    document.getElementById('closeManualStockEntry').onclick = () => setManualStockEntry(false);

    function setStockStatus(element, message, error = false) {
      element.textContent = message;
      element.classList.toggle('stock-error', error);
    }

    function updateQuantityStatus() {
      saveQuantityButton.disabled = pendingQuantities.size === 0;
      setStockStatus(quantityStatus, pendingQuantities.size
        ? `未保存の数量変更が${pendingQuantities.size}件あります。`
        : '数量を変更したら、まとめて保存してください。');
    }

    function showItems() {
      const list = document.getElementById('list');
      list.replaceChildren();
      document.getElementById('inventoryCount').textContent=`${items.length}種類`;
      document.getElementById('inventoryEmpty').hidden = items.length > 0;
      items.forEach((item, index) => {
        const li = document.createElement('li');
        li.className = 'stock-item';
        const head = document.createElement('div');
        head.className = 'stock-head';
        const summary = document.createElement('div');
        summary.className = 'stock-summary';
        const title = document.createElement('strong');
        title.textContent = item.name;
        const expiry = document.createElement('small');
        expiry.textContent = item.expiryDate
          ? `${expiryLabels[item.expiryType] || '期限'} ${item.expiryDate}`
          : '期限未登録';
        summary.append(title, expiry);

        const controls = document.createElement('div');
        controls.className = 'stock-controls';
        const count = document.createElement('output');
        count.setAttribute('aria-label', `${item.name}の在庫数`);
        const minus = document.createElement('button');
        minus.type = 'button';
        minus.textContent = '－';
        minus.setAttribute('aria-label', `${item.name}を1個減らす`);
        const plus = document.createElement('button');
        plus.type = 'button';
        plus.textContent = '＋';
        plus.setAttribute('aria-label', `${item.name}を1個増やす`);
        const currentQuantity = () => pendingQuantities.get(index) ?? Number(item.quantity);
        const updateQuantity = () => {
          const quantity = currentQuantity();
          count.textContent = `${quantity}個`;
          minus.disabled = quantity <= 0;
          li.classList.toggle('stock-pending', pendingQuantities.has(index));
        };
        const changeQuantity = adjustment => {
          const quantity = Math.max(0, currentQuantity() + adjustment);
          if (quantity === Number(item.quantity)) pendingQuantities.delete(index);
          else pendingQuantities.set(index, quantity);
          updateQuantity();
          updateQuantityStatus();
        };
        minus.onclick = () => changeQuantity(-1);
        plus.onclick = () => changeQuantity(1);
        updateQuantity();
        controls.append(minus, count, plus);
        head.append(summary, controls);

        const category = categoryOf(item);
        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.className = 'stock-edit-toggle';
        editButton.textContent = '商品情報を編集';
        editButton.setAttribute('aria-label', `${item.name}の商品情報を編集`);
        const editor = document.createElement('dialog');
        editor.className = 'stock-editor category-manager-dialog';
        const heading = document.createElement('h3');
        heading.id = `stockEditorTitle-${index}`;
        heading.textContent = `${item.name}の商品情報を編集`;
        editor.setAttribute('aria-labelledby', heading.id);
        editButton.onclick = () => {
          editStatus.textContent = '';
          editor.showModal();
        };
        const fields=document.createElement('div');fields.className='stock-editor-grid';
        function makeField(caption, input){const label=document.createElement('label');label.textContent=caption;label.appendChild(input);fields.appendChild(label);return input;}
        const nameInput=document.createElement('input');nameInput.type='text';nameInput.value=item.name;nameInput.maxLength=160;makeField('商品名',nameInput);
        const catSelect=document.createElement('select');Object.entries(categoryLabels).forEach(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;catSelect.appendChild(option);});catSelect.value=category;
        makeField('分類',catSelect);
        const dateInput=document.createElement('input');dateInput.type='date';dateInput.value=item.expiryDate||'';makeField('期限（日付）',dateInput);
        const typeSelect=document.createElement('select');[['','未設定'],['use','消費期限'],['best','賞味期限']].forEach(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;typeSelect.appendChild(option);});typeSelect.value=item.expiryType||'';makeField('期限の種類',typeSelect);
        const purchaseInput=document.createElement('input');purchaseInput.type='date';purchaseInput.value=item.purchasedAt||'';makeField('購入日（任意）',purchaseInput);
        const thresholdInput=document.createElement('input');thresholdInput.type='number';thresholdInput.min='0';thresholdInput.max=String(StockAlertRules.MAX_THRESHOLD);thresholdInput.step='1';thresholdInput.inputMode='numeric';thresholdInput.value=String(StockAlertRules.thresholdFor(item));makeField('在庫僅少の基準数（個）',thresholdInput);
        const editInputs = [nameInput, catSelect, dateInput, typeSelect, purchaseInput, thresholdInput];
        const savedValues = editInputs.map(input => input.value);
        editor.addEventListener('close', () => {
          editInputs.forEach((input, position) => {
            input.value = savedValues[position];
            clearStockFieldError(input);
          });
          remove.open = false;
        });
        const editStatus = document.createElement('p');
        editStatus.className = 'stock-save-status';
        editStatus.setAttribute('role', 'status');
        const saveButton = document.createElement('button');
        saveButton.type = 'button';
        saveButton.textContent = '保存する';
        saveButton.onclick = () => {
          const newName = nameInput.value.trim();
          if (!newName || newName.length > 160) {
            showStockFieldError(nameInput, '商品名を1〜160文字で入力してください。');
            return;
          }
          if(items.some((other,otherIndex)=>otherIndex!==index&&normalizedName(other.name)===normalizedName(newName))){
            showStockFieldError(nameInput, '同じ商品名の在庫がすでにあります。');
            return;
          }
          if (dateInput.value && !typeSelect.value) {
            showStockFieldError(typeSelect, '消費期限か賞味期限を選んでください。');
            return;
          }
          const lowStockThreshold = Number(thresholdInput.value);
          if (!/^\d+$/.test(thresholdInput.value) || lowStockThreshold > StockAlertRules.MAX_THRESHOLD) {
            showStockFieldError(thresholdInput, `0〜${StockAlertRules.MAX_THRESHOLD}個の整数で入力してください。`);
            return;
          }
          const updated = {...item, name: newName, category: catSelect.value,
            expiryDate: dateInput.value, expiryType: typeSelect.value,
            purchasedAt: purchaseInput.value, lowStockThreshold};
          const nextItems = items.map((entry, position) => position === index ? updated : entry);
          const shouldRemember = updated.category !== category || normalizedName(newName) !== normalizedName(item.name);
          if (!saveItems(nextItems, editStatus)) return;
          if (shouldRemember) {
            try {
              rememberCategory(updated.name, updated.category);
            } catch (error) {
              setStockStatus(inventoryStatus, '商品情報は保存されましたが、分類記憶を保存できませんでした。', true);
              list.children[index]?.querySelector('.stock-edit-toggle').focus();
              return;
            }
          }
          setStockStatus(inventoryStatus, `「${newName}」の商品情報を保存しました。`);
          list.children[index]?.querySelector('.stock-edit-toggle').focus();
        };
        const backButton = document.createElement('button');
        backButton.type = 'button';
        backButton.className = 'category-manager-close';
        backButton.textContent = '戻る';
        backButton.onclick = () => editor.close();
        const actions = document.createElement('div');
        actions.className = 'category-manager-actions';
        actions.append(saveButton, backButton);

        const remove = document.createElement('details');
        const removeSummary = document.createElement('summary');
        removeSummary.textContent = '商品を削除';
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'delete-stock';
        removeButton.textContent = `「${item.name}」を削除する`;
        removeButton.onclick = () => {
          if (pendingQuantities.size) {
            setStockStatus(editStatus, '削除する前に、一覧で数量の変更を保存してください。', true);
            return;
          }
          if (!saveItems(items.filter((_, position) => position !== index), editStatus)) return;
          setStockStatus(inventoryStatus, `「${item.name}」を削除しました。`);
          (list.children[index]?.querySelector('.stock-edit-toggle') || toggleManualStockEntry).focus();
        };
        remove.append(removeSummary, removeButton);
        editor.append(heading, fields, actions, remove, editStatus);
        li.append(head, editButton, editor);
        list.append(li);
      });
      renderExpiryAlerts();
      renderStockNotices();
      shoppingList.sync();
    }

    function showStockFieldError(input, message) {
      let error = input.nextElementSibling;
      if (!error) {
        error = document.createElement('small');
        error.className = 'category-field-error';
        input.after(error);
      }
      error.setAttribute('role', 'alert');
      error.textContent = message;
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }

    function clearStockFieldError(input) {
      if (!input.hasAttribute('aria-invalid')) return;
      input.removeAttribute('aria-invalid');
      input.nextElementSibling.hidden = true;
    }

    inventoryPanel.addEventListener('input', event => clearStockFieldError(event.target));

    function saveItems(nextItems, status, clearPending = false) {
      try {
        demoStorage.setItem('items', JSON.stringify(nextItems));
      } catch (error) {
        setStockStatus(status, '保存できませんでした。もう一度保存してください。', true);
        return false;
      }
      items.splice(0, items.length, ...nextItems);
      if (clearPending) pendingQuantities.clear();
      showItems();
      return true;
    }

    // 変更した数量をまとめて保存する
    saveQuantityButton.onclick = () => {
      const nextItems = items.map((item, index) => pendingQuantities.has(index)
        ? {...item, quantity: pendingQuantities.get(index)} : item);
      if (!saveItems(nextItems, quantityStatus, true)) return;
      updateQuantityStatus();
      setStockStatus(quantityStatus, '数量の変更を保存しました。');
    };

    document.getElementById('form').onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget;
      const nameInput = document.getElementById('name');
      const name = nameInput.value.trim();
      if (!name) {
        showStockFieldError(nameInput, '商品名を入力してください。');
        return;
      }
      if (items.some(item => item.name === name)) {
        showStockFieldError(nameInput, 'この商品はすでに在庫にあります。');
        return;
      }
      const item = {name, quantity: Number(document.getElementById('quantity').value),
        category: guessCategory(name), purchasedAt: todayStr(), expiryDate: '', expiryType: ''};
      if (!saveItems([...items, item], document.getElementById('manualStockStatus'))) return;
      form.reset();
      setStockStatus(document.getElementById('manualStockStatus'), '');
      setManualStockEntry(false);
      setStockStatus(inventoryStatus, `「${name}」を登録しました。`);
    };

    const shoppingList = window.mountStockShoppingList({
      getItems: () => items,
      normalizeName: normalizeProductName,
      setStatus: setStockStatus,
      showFieldError: showStockFieldError,
      clearFieldError: clearStockFieldError,
    });
    showItems();


// Apple Visionの確認済み商品情報を、同じiPhoneのGitHub Pages版へ受け渡す。
// URLの#以下はHTTPサーバーには送信されない。読み取った直後に履歴欄から消去する。
const RECEIPT_HISTORY_KEY = 'stockAppPurchaseHistoryV1';
const IMPORT_IDS_KEY = 'stockAppImportedReceiptIdsV1';
let pendingReceipt = null;
let receiptDraft = [];
const receiptYen = n => '¥' + Number(n).toLocaleString('ja-JP');

function decodeReceiptData(encoded) {
  if (!encoded || encoded.length > 26000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error('受け渡しデータが不正です');
  const raw = atob(encoded.replace(/-/g,'+').replace(/_/g,'/') + '='.repeat((4-encoded.length%4)%4));
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
function validateReceipt(obj) {
  if (!obj || obj.format !== 'stock-receipt-offline-v1' || obj.verified !== true || !Array.isArray(obj.items))
    throw new Error('このアプリで扱えないレシートです');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(obj.date || '')) throw new Error('購入日を確認してください');
  const optionalYen=value=>Number.isInteger(value)&&value>=0&&value<=50000000?value:null;
  const paidTotal=optionalYen(obj.paidTotal);
  const optionalItemYen=value=>{
    if(value==null||value==='')return null;
    if(!Number.isInteger(value)||value<0||value>50000000)throw new Error('商品価格・割引額は0〜50,000,000円の整数で入力してください');
    return value;
  };
  if (!obj.items.length || obj.items.length > 80) throw new Error('商品件数を確認してください');
  let totalItems = 0;
  const entries = obj.items.map(item => {
    const name = String(item.name || '').trim();
    const quantity = Number(item.quantity), amount = Number(item.amount);
    if (!name || name.length > 160 || !Number.isInteger(quantity) || quantity < 1 || quantity > 999 ||
        !Number.isInteger(amount) || amount < 0 || amount > 50000000 || item.amount === '')
      throw new Error('商品名・数量・金額に不正な値があります');
    totalItems += quantity;
    const discountRate=item.discountRate==null||item.discountRate===''?null:String(item.discountRate).trim().replace('％','%');
    if(discountRate&&(!/^\d+(?:\.\d+)?%$/.test(discountRate)||Number(discountRate.slice(0,-1))>100))throw new Error('割引率に不正な値があります');
    return { name, quantity, amount, price:optionalItemYen(item.price), discountAmount:optionalItemYen(item.discountAmount),
      discountRate, discountedPrice:optionalItemYen(item.discountedPrice),category: item.category || '',
      categoryTouched: item.categoryTouched === true && !!categoryFromReceipt(item.category) };
  });
  if (totalItems > 3000) throw new Error('数量が多すぎます');
  const taxFromRates = (obj.tax && typeof obj.tax === 'object')
    ? Object.entries(obj.tax).filter(([k,v]) => k.startsWith('tax_') && Number.isInteger(Number(v)) && Number(v) >= 0)
      .reduce((sum,[,v]) => sum + Number(v),0) : null;
  const tax=optionalYen(obj.taxAmount) ?? (taxFromRates!=null&&Object.keys(obj.tax).length?taxFromRates:null);
  const subtotal=optionalYen(obj.subtotal);
  const receiptId = typeof obj.transferId === 'string' && /^[\w-]{8,100}$/.test(obj.transferId)
    ? obj.transferId : 'file-' + obj.date + '-' + (paidTotal??'unknown') + '-' + entries.map(x=> x.name+'_'+x.quantity+'_'+x.amount).join('-');
  return {receiptId, date:obj.date, subtotal, paidTotal, taxAmount:tax, items:entries};
}
function normalizedName(s) {return normalizeProductName(s);}
function getSavedArray(key){ try {const value=JSON.parse(demoStorage.getItem(key)||'[]');return Array.isArray(value) ? value : [];} catch(e) {return [];} }
function suggestedReceiptCategory(name, sourceCategory) {
  return rememberedCategory(name) || sourceCategory || guessCategory(name);
}
// 既存形式を保ったまま購入履歴と訂正前後の記録を表示する。
function snapshotReceipt(record){
  const snapshot={date:record.date||''};
  ['subtotal','taxAmount','paidTotal'].forEach(key=>{
    if(Object.prototype.hasOwnProperty.call(record,key))snapshot[key]=record[key];
  });
  snapshot.items=(Array.isArray(record.items)?record.items:[]).map(item=>{
    const saved={name:item.name||'',quantity:Object.prototype.hasOwnProperty.call(item,'quantity')?item.quantity:null,
      amount:Object.prototype.hasOwnProperty.call(item,'amount')?item.amount:null,category:item.category||''};
    ['price','discountAmount','discountRate','discountedPrice','stockExcluded'].forEach(key=>{if(Object.prototype.hasOwnProperty.call(item,key))saved[key]=item[key];});
    return saved;
  });
  return snapshot;
}
function historyMoneyText(snapshot,key){
  if(!Object.prototype.hasOwnProperty.call(snapshot,key))return '未記録';
  return snapshot[key]==null?'未取得':receiptYen(snapshot[key]);
}
function appendHistorySnapshot(parent,title,snapshot){
  const section=document.createElement('section');section.className='history-revision-side';
  const h=document.createElement('h4');h.textContent=title;section.append(h);
  const amount=document.createElement('p');amount.textContent=`日付：${snapshot.date||'未記録'} ／ 小計：${historyMoneyText(snapshot,'subtotal')} ／ 消費税：${historyMoneyText(snapshot,'taxAmount')} ／ 支払合計：${historyMoneyText(snapshot,'paidTotal')}`;section.append(amount);
  const ul=document.createElement('ul');
  snapshot.items.forEach(item=>{
    const li=document.createElement('li');
    const values=[];
    if(item.price!=null)values.push(`割引前価格 ${receiptYen(item.price)}`);
    if(item.discountAmount!=null)values.push(`割引額 ${receiptYen(item.discountAmount)}`);
    if(item.discountRate)values.push(`割引率 ${item.discountRate}`);
    if(item.discountedPrice!=null)values.push(`割引後価格 ${receiptYen(item.discountedPrice)}`);
    if(typeof item.stockExcluded==='boolean')values.push(item.stockExcluded?'購入履歴のみ':'在庫対象');
    li.textContent=`${item.name||'商品名未設定'} × ${item.quantity==null?'数量未記録':item.quantity}　${item.amount==null?'金額未記録':receiptYen(item.amount)}　${categoryDisplayLabel(item.category)}${values.length?'　'+values.join(' ／ '):''}`;
    ul.append(li);
  });
  section.append(ul);parent.append(section);
}
const historyDrafts = new Map();

function receiptHistoryIndex(history, record, index) {
  if (record.id) return history.findIndex(entry=>entry?.id===record.id);
  const candidate = history[index];
  return candidate && candidate.savedAt===record.savedAt && candidate.date===record.date ? index : -1;
}
function historyStockState(record, item, index) {
  const snapshot = record.aiConfirmed?.items;
  const original = snapshot?.length === record.items.length ? snapshot[index] : null;
  if (item.includedInParent ?? original?.includedInParent) return 'excluded';
  const applied = item.stockApplied ?? item.addToStock ?? original?.addToStock;
  if (applied === true) return 'added';
  if (item.stockExcluded ?? (String(record.id||'').startsWith('ai-') && applied===false)) return 'historyOnly';
  return applied === false ? 'missing' : 'unknown';
}
const historyStockLabels = {added:'在庫登録済み',missing:'在庫未登録',unknown:'登録状況不明',
  historyOnly:'購入履歴のみ（外食など）',excluded:'セット内訳・在庫登録の対象外'};
function withReceiptWrite(write) {
  return navigator.locks ? navigator.locks.request('stockAppReceiptWrite',write) : Promise.resolve().then(write);
}
function addHistoryItemsToStock(record, recordIndex, selection) {
  if (pendingQuantities.size) return {error:'先に在庫画面の数量変更を保存してください。'};
  const previousHistory = demoStorage.getItem(RECEIPT_HISTORY_KEY);
  const previousStock = demoStorage.getItem('items');
  let history, stock;
  try {
    history = JSON.parse(previousHistory || '[]');
    stock = JSON.parse(previousStock || '[]');
    if (!Array.isArray(history) || !Array.isArray(stock)) throw new Error();
  } catch (error) {
    return {error:'保存済みの在庫または購入履歴を読み取れませんでした。'};
  }
  const index = receiptHistoryIndex(history,record,recordIndex);
  const target = history[index];
  const added = [];
  for (const {itemIndex,confirmedUnknown} of selection) {
    const item = target?.items?.[itemIndex], expected = record.items[itemIndex];
    if (!item || item.name!==expected.name || item.quantity!==expected.quantity) {
      return {error:'購入履歴が更新されました。商品と数量を確認し直してください。'};
    }
    const state = historyStockState(target,item,itemIndex);
    if (state==='added') continue;
    if (!(state==='missing' || (state==='unknown' && confirmedUnknown))) {
      return {error:'在庫への登録状況を確認してください。'};
    }
    const name = String(item.name || '').trim(), quantity = Number(item.quantity);
    if (!name || !Number.isInteger(quantity) || quantity<1 || quantity>999) {
      return {error:'購入記録で商品名と数量を訂正してください。'};
    }
    const category = categoryFromReceipt(item.category) || suggestedReceiptCategory(name,'');
    applyReceiptStock(stock,{name,quantity,category,expiry:item.expiry,expiryType:item.expiryType},target.date,'');
    item.stockApplied = true;
    added.push({name,quantity});
  }
  if (!added.length) return {index,message:'選択した商品はすでに在庫に登録されています。'};
  try {
    demoStorage.setItem('items',JSON.stringify(stock));
    try {
      demoStorage.setItem(RECEIPT_HISTORY_KEY,JSON.stringify(history));
    } catch (error) {
      restoreReceiptValues([['items',previousStock]]);
      throw error;
    }
  } catch (error) {
    return {error:'在庫への追加を保存できませんでした。'};
  }
  items.splice(0,items.length,...stock);
  showItems();
  const message = added.length===1 ? `「${added[0].name}」を在庫に ${added[0].quantity}個追加しました。` :
    `${added.length}品目を在庫に追加しました。`;
  return {index,message};
}

function appendHistoryStockOverview(card,record,recordIndex,entries) {
  const counts = {added:0,missing:0,unknown:0,historyOnly:0};
  for (const {state} of entries) if (state!=='excluded') counts[state]++;
  const {added,missing,unknown,historyOnly} = counts;
  const status = added ? (missing || unknown ? '一部在庫登録済み' : historyStockLabels.added)
    : unknown || !entries.length ? historyStockLabels.unknown
    : missing ? historyStockLabels.missing : historyStockLabels.historyOnly;
  const overview = document.createElement('div');overview.className='history-stock-overview';
  const label = document.createElement('strong');label.textContent=status;
  overview.append(label);
  if (Object.values(counts).filter(Boolean).length>1) {
    const breakdown=document.createElement('small');
    breakdown.textContent=[[added,'登録済み'],[missing,'未登録'],[unknown,'不明'],[historyOnly,'購入履歴のみ']]
      .filter(([count])=>count).map(([count,name])=>`${name} ${count}品目`).join(' ／ ');
    overview.append(breakdown);
  }
  card.append(overview);
  const pending = entries.filter(({state})=>state==='missing' || state==='unknown');
  if (!pending.length) return;
  const action = document.createElement('div');action.className='history-stock-action';action.hidden=true;
  action.id=`history-stock-action-${recordIndex}`;
  const toggle = document.createElement('button');toggle.type='button';toggle.textContent='在庫に追加する';
  toggle.setAttribute('aria-controls',action.id);
  toggle.setAttribute('aria-expanded','false');
  toggle.onclick=()=>{
    action.hidden=!action.hidden;
    toggle.setAttribute('aria-expanded',String(!action.hidden));
  };
  const note = document.createElement('p');
  note.textContent='追加する商品と数量を確認してください。';
  action.append(note);
  if (unknown) {
    const notice=document.createElement('p');
    notice.textContent='登録状況が不明な商品は、まだ在庫に追加していないことを確認してから選択してください。';
    action.append(notice);
  }
  const choices=[];
  for (const {item,itemIndex,state} of pending) {
    const quantity=Number(item.quantity);
    if (!String(item.name||'').trim() || !Number.isInteger(quantity) || quantity<1 || quantity>999) {
      const warning=document.createElement('p');
      warning.textContent=`${item.name||`${itemIndex+1}行目`}：購入記録で商品名と数量を確認してください。`;
      action.append(warning);
      continue;
    }
    const choice=document.createElement('label');
    const input=document.createElement('input');input.type='checkbox';input.checked=state==='missing';
    const caption=document.createElement('span');
    caption.textContent=`${item.name}　${quantity}個${state==='unknown'?'（登録状況不明）':''}`;
    choice.append(input,caption);action.append(choice);
    choices.push({input,itemIndex,confirmedUnknown:state==='unknown'});
  }
  const save = document.createElement('button');save.type='button';save.className='history-save';save.textContent='選択した商品を在庫に追加する';
  const updateSave=()=>{save.disabled=!choices.some(({input})=>input.checked);};
  action.onchange=updateSave;
  updateSave();
  const message = document.createElement('p');message.setAttribute('role','status');
  save.onclick = async () => {
    save.disabled = true;
    const selection=choices.filter(({input})=>input.checked);
    try {
      const result = await withReceiptWrite(()=>addHistoryItemsToStock(record,recordIndex,selection));
      if (result.error) {
        message.textContent=result.error;
        return;
      }
      renderPurchaseHistory(result.index,false);
      const feedback = document.getElementById('historyStockStatus');
      feedback.hidden=false;feedback.textContent=result.message;
    } catch (error) {
      message.textContent='在庫への追加を保存できませんでした。';
    } finally {
      updateSave();
    }
  };
  action.append(save,message);card.append(toggle,action);
}

function makeHistoryCorrectionEditor(record, draftKey, recordIndex){
  if (historyDrafts.has(draftKey)) return historyDrafts.get(draftKey);
  const details=document.createElement('details');details.className='history-correction';
  details.addEventListener('input', () => historyDrafts.set(draftKey, details));
  const summary=document.createElement('summary');summary.textContent='購入記録を訂正';details.append(summary);
  const note=document.createElement('p');note.className='history-note';note.textContent='訂正前の値を履歴に残します。ここでの訂正は購入履歴のみを更新し、現在の在庫数は変更しません。';details.append(note);
  const grid=document.createElement('div');grid.className='history-edit-grid';
  function addField(parent,labelText,value,type='number'){
    const label=document.createElement('label');label.textContent=labelText;
    const input=document.createElement('input');input.type=type;input.value=value??'';
    if(type==='number'){input.min='0';input.max='50000000';input.step='1';input.inputMode='numeric';}
    label.append(input);parent.append(label);return input;
  }
  const dateInput=addField(grid,'購入日',record.date||'','date');
  const subtotalInput=addField(grid,'小計（円）',record.subtotal);
  const taxInput=addField(grid,'消費税（円）',record.taxAmount);
  const paidInput=addField(grid,'税込支払合計（円）',record.paidTotal);
  details.append(grid);
  const rows=[];
  (Array.isArray(record.items)?record.items:[]).forEach((item,itemIndex)=>{
    const row=document.createElement('div');row.className='history-edit-item';
    const name=addField(row,'商品名',item.name||'','text');name.maxLength=160;
    const quantity=addField(row,'数量',item.quantity);
    const amount=addField(row,'行金額（円）',item.amount);
    const categoryLabel=document.createElement('label');categoryLabel.textContent='分類';
    const category=document.createElement('select');
    if(!item.category){const option=document.createElement('option');option.value='';option.textContent='未記録のまま';category.append(option);}
    Object.entries(categoryLabels).forEach(([key,label])=>{const option=document.createElement('option');option.value=key;option.textContent=label;category.append(option);});
    const originalCategory=item.category||'';
    if(originalCategory&&!Object.prototype.hasOwnProperty.call(categoryLabels,originalCategory)){const option=document.createElement('option');option.value=originalCategory;option.textContent=categoryDisplayLabel(originalCategory);category.append(option);}
    category.value=originalCategory;
    categoryLabel.append(category);row.append(categoryLabel);
    const state=historyStockState(record,item,itemIndex);
    let stockTarget;
    if (state!=='added' && state!=='excluded') {
      const stockLabel=document.createElement('label');stockLabel.className='history-edit-stock';stockLabel.textContent='在庫対象';
      stockTarget=document.createElement('select');
      for (const [value,label] of [['stock','在庫対象'],['history','購入履歴のみ（外食など）']]) {
        stockTarget.add(new Option(label,value));
      }
      stockTarget.value=state==='historyOnly'?'history':'stock';
      stockLabel.append(stockTarget);row.append(stockLabel);
    }
    details.append(row);
    rows.push({name,quantity,amount,category,originalCategory,stockTarget,item});
  });
  const save=document.createElement('button');save.type='button';save.className='history-save';save.textContent='訂正内容を保存';
  save.addEventListener('click',async()=>{
    const date=dateInput.value;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){alert('購入日を確認してください。');return;}
    const yenValue=input=>input.value===''?null:(/^\d+$/.test(input.value)&&Number(input.value)<=50000000?Number(input.value):NaN);
    const optionalHistoryYen=(input,key)=>input.value===''?Object.prototype.hasOwnProperty.call(record,key)?null:undefined:(/^\d+$/.test(input.value)&&Number(input.value)<=50000000?Number(input.value):NaN);
    const subtotal=optionalHistoryYen(subtotalInput,'subtotal'),taxAmount=optionalHistoryYen(taxInput,'taxAmount'),paidTotal=optionalHistoryYen(paidInput,'paidTotal');
    if([subtotal,taxAmount,paidTotal].some(Number.isNaN)){alert('小計・消費税・税込支払合計は0〜50,000,000円の整数で入力してください。空欄は未取得になります。');return;}
    const correctedItems=[];
    for(let i=0;i<rows.length;i++){
      const row=rows[i],quantity=row.quantity.value==='' && row.item.quantity==null ? row.item.quantity : Number(row.quantity.value);
      const amount=row.amount.value==='' && row.item.amount==null ? row.item.amount : yenValue(row.amount);
      const name=String(row.name.value||'').trim();
      const validQuantity=quantity==null || (Number.isInteger(quantity)&&quantity>=1&&quantity<=999);
      const validAmount=amount==null ? row.item.amount==null : !Number.isNaN(amount);
      if(!name||name.length>160||!validQuantity||!validAmount||(!Object.prototype.hasOwnProperty.call(categoryLabels,row.category.value)&&row.category.value!==row.originalCategory)){
        alert(`${i+1}行目の商品名・数量・金額・分類を確認してください。`);return;
      }
      const item={name,quantity,amount,category:row.category.value};
      if (row.stockTarget) {
        const excluded=row.stockTarget.value==='history';
        if (excluded!==(historyStockState(record,row.item,i)==='historyOnly')) item.stockExcluded=excluded;
      }
      correctedItems.push(item);
    }
    try {
      await withReceiptWrite(()=>{
        const history=getSavedArray(RECEIPT_HISTORY_KEY);
        const index=receiptHistoryIndex(history,record,recordIndex);
        if(index<0){alert('購入履歴が見つかりません。画面を開き直してください。');return;}
        const target=history[index],before=snapshotReceipt(target);
        const after={date,items:correctedItems.map((item,i)=>({...target.items[i],...item}))};
        if(subtotal!==undefined)after.subtotal=subtotal;
        if(taxAmount!==undefined)after.taxAmount=taxAmount;
        if(paidTotal!==undefined)after.paidTotal=paidTotal;
        if(JSON.stringify(before)===JSON.stringify(snapshotReceipt(after))){alert('訂正する内容がありません。');return;}
        const corrections=Array.isArray(target.corrections)?target.corrections.slice():[];
        corrections.push({correctedAt:new Date().toISOString(),before,after:snapshotReceipt(after)});
        Object.assign(target,after,{corrections});
        demoStorage.setItem(RECEIPT_HISTORY_KEY,JSON.stringify(history));
        historyDrafts.delete(draftKey);
        renderPurchaseHistory();
        appScroll.scrollTo(0, 0);
      });
    } catch(error) {
      alert('訂正を保存できませんでした。ブラウザの保存容量を確認してください。');
    }
  });
  details.append(save);return details;
}
function renderPurchaseHistory(revealIndex=-1,openItems=true){
  const historyRecords=getSavedArray(RECEIPT_HISTORY_KEY).map((record,index)=>({record,index}))
    .filter(({record})=>record && typeof record==='object');
  document.getElementById('historyEmpty').hidden=historyRecords.length>0;
  document.getElementById('historySummary').textContent=`保存済みレシート：${historyRecords.length}件`;
  const list=document.getElementById('historyList');list.replaceChildren();
  // 保存済みの登録日時があれば新しい順に並べる。
  const ordered=historyRecords
    .sort((a,b)=>String(b.record.savedAt||'').localeCompare(String(a.record.savedAt||'')));
  ordered.forEach(({record,index})=>{
    const draftKey = record.id || JSON.stringify([record.savedAt, record.date, index]);
    const card=document.createElement('article');card.className='history-card';
    const header=document.createElement('div');header.className='history-card-head';
    const head=document.createElement('h3');
    head.textContent=`${record.date||'購入日未設定'} の購入${record.store ? ' · '+record.store : ''}`;
    const paid=document.createElement('div');paid.className='history-paid-total';
    const hasPaidTotal=Object.prototype.hasOwnProperty.call(record,'paidTotal');
    paid.textContent=!hasPaidTotal?'未記録':record.paidTotal==null?'未取得':receiptYen(record.paidTotal);
    const paidCaption=document.createElement('small');paidCaption.textContent='実際の税込支払額';paid.append(paidCaption);
    header.append(head,paid);
    const items=Array.isArray(record.items)?record.items:[];
    const summary=document.createElement('p');summary.textContent=`${items.length}種類・${items.reduce((n,it)=>n+(Number(it.quantity)||0),0)}点`;
    const stockEntries=items.map((item,itemIndex)=>({item,itemIndex,state:historyStockState(record,item,itemIndex)}));
    card.append(header,summary);
    appendHistoryStockOverview(card,record,index,stockEntries);
    const ul=document.createElement('ul');
    stockEntries.forEach(({item,state})=>{
      const li=document.createElement('li');li.className='history-stock-row';
      const line=document.createElement('div');line.className='history-item-line';
      const name=document.createElement('span');name.textContent=String(item.name||'商品名未設定');
      const price=document.createElement('small');price.textContent=`×${item.quantity==null?'数量未記録':item.quantity}　${item.amount==null?'金額未記録':receiptYen(item.amount)}`;
      line.append(name,price);li.append(line);ul.appendChild(li);
      const discountDetails=[];
      if(item.price!=null)discountDetails.push(`割引前価格 ${receiptYen(item.price)}`);
      if(item.discountAmount!=null)discountDetails.push(`割引額 ${receiptYen(item.discountAmount)}`);
      if(item.discountRate)discountDetails.push(`割引率 ${item.discountRate}`);
      if(item.discountedPrice!=null)discountDetails.push(`割引後価格 ${receiptYen(item.discountedPrice)}`);
      if(discountDetails.length){const note=document.createElement('small');note.textContent=discountDetails.join(' ／ ');li.append(note);}
      const status=document.createElement('small');status.className='history-stock-state';
      status.textContent=historyStockLabels[state];li.append(status);
    });
    const itemDetails=document.createElement('details');const itemSummary=document.createElement('summary');itemSummary.textContent=`購入商品 ${items.length}種類`;itemDetails.append(itemSummary,ul);
    card.append(itemDetails,makeHistoryCorrectionEditor(record, draftKey,index));
    if(Array.isArray(record.corrections)&&record.corrections.length){
      const changes=document.createElement('details');changes.className='history-changes';
      const changesSummary=document.createElement('summary');changesSummary.textContent=`訂正履歴 ${record.corrections.length}件`;changes.append(changesSummary);
      record.corrections.forEach((change,index)=>{
        const revision=document.createElement('details');revision.className='history-revision';
        const revisionSummary=document.createElement('summary');revisionSummary.textContent=`${index+1}回目：${new Date(change.correctedAt).toLocaleString('ja-JP')}`;revision.append(revisionSummary);
        const compare=document.createElement('div');compare.className='history-comparison';
        appendHistorySnapshot(compare,'訂正前',change.before||{date:'',items:[]});
        appendHistorySnapshot(compare,'訂正後',change.after||{date:'',items:[]});
        revision.append(compare);changes.append(revision);
      });
      card.append(changes);
    }
    list.appendChild(card);
    if (index===revealIndex) {
      itemDetails.open=openItems;
      head.tabIndex=-1;
      requestAnimationFrame(()=>{
        (openItems?itemSummary:head).focus({preventScroll:true});
        card.scrollIntoView({block:'nearest'});
      });
    }
  });
}

let aiReceiptState = null;
const aiReview = document.getElementById('aiReceiptReview');
const aiInput = document.getElementById('aiReceiptJson');
const aiMessage = document.getElementById('receiptImportMessage');

document.getElementById('aiReceiptImport').onclick = () => {
  const status = document.getElementById('aiReceiptInputStatus');
  try {
    const original = AIReceipt.parse(aiInput.value);
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8,'0')).join('');
    pendingReceipt = {receiptId: 'ai-' + id, aiOriginal: original};
    receiptDraft = [];
    aiReceiptState = {data: structuredClone(original), undo: [], edit: null, duplicateApproved: false};
    aiReceiptState.data.items.forEach(row => {
      const mapped = categoryFromReceipt(row.category) || (row.category === '食品' ? categoryFromReceipt('pantry') : '');
      const existing = items.find(item => normalizedName(item.name) === normalizedName(row.name));
      row.category = mapped || (existing ? categoryOf(existing) : rememberedCategory(row.name) || guessCategory(row.name));
      row.categoryDeclared = Boolean(mapped);
      if (row.includedInParent) row.addToStock = false;
    });
    setReceiptReviewMode(true);
    document.getElementById('ocrReceiptTotals').hidden = true;
    document.getElementById('receiptReviewRows').replaceChildren();
    aiReview.hidden = false;
    aiMessage.textContent = '';
    status.textContent = '';
    showScreen('receipt');
    renderAIReview();
  } catch (error) {
    status.textContent = error.message;
  }
};

function setReceiptReviewMode(ai) {
  for (const id of ['ocrReceiptIntro','ocrReceiptTotals','ocrReceiptWarning','receiptSummary','receiptDetails']) {
    document.getElementById(id).hidden = ai;
  }
  const confirm = document.getElementById('receiptConfirmButton');
  const cancel = document.getElementById('receiptCancelButton');
  confirm.textContent = ai ? '登録する' : '確認して在庫・購入履歴へ登録';
  cancel.textContent = ai ? 'キャンセル' : 'キャンセル（保存しない）';
  if (ai) confirm.before(cancel);
  else cancel.before(confirm);
}

function renderAIReview() {
  const state = aiReceiptState;
  const data = state.data;
  const taxWasOpen = aiReview.querySelector('#aiTaxDetails')?.open || false;
  const settingsWasOpen = aiReview.querySelector('#aiItemSettings')?.open || false;
  aiReview.replaceChildren();
  state.edit = null;
  const updates = [];
  let activeEditor;
  let calculation;

  function field(parent, target, key, label, options = {}) {
    const wrapper = document.createElement('label');
    wrapper.className = 'receipt-edit-field';
    const caption = document.createElement('span');
    caption.textContent = label;
    const input = document.createElement(options.choices ? 'select' : 'input');
    const type = options.type || 'text';
    if (options.choices) {
      for (const [value, title] of options.choices) input.add(new Option(title, value));
    } else input.type = type;
    if (type === 'number') {
      input.min = key === 'quantity' ? '1' : '0';
      input.max = key === 'quantity' ? '999' : '50000000';
      input.step = '1';
      input.inputMode = 'numeric';
    }
    if (type === 'checkbox') input.checked = target[key];
    else input.value = target[key] ?? '';
    if (options.required) input.required = true;
    if (type === 'text' && !options.choices) input.maxLength = 160;
    if (type === 'number') input.placeholder = '未取得';
    input.addEventListener('input', () => {
      if (state.edit !== input) rememberUndo(input);
      let value = input.value;
      if (type === 'number' || key === 'taxRate') value = value === '' ? null : Number(value);
      if (key === 'addToStock') value = value === '' ? null : value === 'yes';
      target[key] = type === 'checkbox' ? input.checked : value;
      if (key === 'discount') target.unknownDiscount = value == null;
      if (key === 'category') target.categoryTouched = true;
      if (key === 'name' && !target.categoryDeclared && !target.categoryTouched) {
        target.category = rememberedCategory(value) || guessCategory(value);
      }
      if (key === 'includedInParent') {
        if (input.checked) target.addToStock = false;
        state.duplicateApproved = false;
        renderAIReview();
        return;
      }
      state.duplicateApproved = false;
      aiMessage.textContent = '';
      refresh();
    });
    input.addEventListener('blur', () => { state.edit = null; });
    wrapper.append(caption, input);
    parent.append(wrapper);
    return input;
  }
  function button(label, action) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'category-manage-button';
    control.textContent = label;
    control.onclick = action;
    return control;
  }
  function rememberUndo(input = null) {
    state.undo.push(structuredClone(data));
    if (state.undo.length > 30) state.undo.shift();
    state.edit = input;
    undo.disabled = false;
  }
  function container(parent) {
    const grid = document.createElement('div');
    grid.className = 'ai-receipt-fields';
    parent.append(grid);
    return grid;
  }
  const yen = value => value == null ? '未取得' : `${value.toLocaleString('ja-JP')}円`;
  const digits = value => value == null ? '—' : value.toLocaleString('ja-JP');
  function editValue(parent, editorHost, target, key, label, value, options = {}) {
    const trigger = button('', () => {
      if (activeEditor && !activeEditor.close()) return;
      const editor = document.createElement('div');
      editor.className = 'ai-receipt-edit';
      const input = field(editor, target, key, label, options);
      const close = () => {
        if (!input.reportValidity()) return false;
        editor.remove();
        trigger.setAttribute('aria-expanded', 'false');
        activeEditor = null;
        return true;
      };
      editor.append(button('完了', () => { if (close()) trigger.focus(); }));
      editorHost.append(editor);
      activeEditor = {close};
      trigger.setAttribute('aria-expanded', 'true');
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); if (close()) trigger.focus(); }
      });
      input.focus();
    });
    trigger.className = 'ai-receipt-value';
    trigger.setAttribute('aria-expanded', 'false');
    parent.append(trigger);
    updates.push(() => {
      trigger.textContent = value();
      trigger.setAttribute('aria-label', `${label} ${trigger.textContent}を編集`);
    });
    return trigger;
  }
  const header = document.createElement('div');
  header.className = 'ai-receipt-identity';
  const headerEditor = document.createElement('div');
  aiReview.append(header, headerEditor);
  editValue(header, headerEditor, data, 'store', '店舗名', () => data.store || '店舗名を入力', {required:true});
  editValue(header, headerEditor, data, 'date', '購入日', () => data.date || '購入日を入力', {type:'date', required:true});

  const columns = document.createElement('div');
  columns.className = 'ai-receipt-columns ai-receipt-head';
  for (const title of ['商品名', '数量', '単価', '金額']) {
    const cell = document.createElement('span');
    cell.textContent = title;
    columns.append(cell);
  }
  const rows = document.createElement('div');
  const amounts = document.createElement('div');
  amounts.id = 'aiReceiptAmounts';
  amounts.setAttribute('aria-live', 'polite');
  const breakdown = document.createElement('p');
  const paid = document.createElement('div');
  paid.className = 'ai-receipt-pay';
  const paidEditor = document.createElement('div');
  const comparison = document.createElement('div');
  const calculated = document.createElement('p');
  amounts.append(breakdown, calculated, paid, paidEditor, comparison);
  aiReview.append(columns, rows, amounts);
  editValue(paid, paidEditor, data, 'total', 'レシート記載の支払合計（円）',
    () => `${calculation.difference === 0 ? '合計（税込）' : 'レシート記載合計'} ${yen(data.total)}`,
    {type:'number', required:true});
  const tax = document.createElement('details');
  tax.id = 'aiTaxDetails';
  tax.open = taxWasOpen;
  const taxTitle = document.createElement('summary');
  taxTitle.textContent = '税額の詳細を確認・修正する';
  tax.append(taxTitle);
  aiReview.append(tax);
  const taxFields = container(tax);
  const taxTypes = [['','未取得'],['内税','内税'],['外税','外税']];
  if (data.taxType && !['内税','外税'].includes(data.taxType)) taxTypes.push([data.taxType, data.taxType + '（要確認）']);
  field(taxFields, data, 'taxType', '税区分', {choices:taxTypes});
  field(taxFields, data, 'tax8', '8％税額（円）', {type:'number'});
  field(taxFields, data, 'tax10', '10％税額（円）', {type:'number'});
  const taxNote = document.createElement('p');
  taxNote.className = 'receipt-note';
  taxNote.textContent = '記載税額を使います。内税は明細合計に加算しません。端数処理はレシートを確認してください。';
  tax.append(taxNote);
  const rates = container(tax);
  const actions = document.createElement('div');
  actions.className = 'receipt-actions';
  const undo = button('訂正を元に戻す', () => {
    if (!state.undo.length) return;
    state.data = state.undo.pop();
    state.duplicateApproved = false;
    aiMessage.textContent = '';
    renderAIReview();
  });
  undo.disabled = state.undo.length === 0;
  actions.append(button('＋ 商品を追加', () => {
    if (data.items.length >= 80) { aiMessage.textContent = '商品明細は80件までです。'; return; }
    rememberUndo();
    state.duplicateApproved = false;
    data.items.push({name:'', quantity:null, category:guessCategory(''), addToStock:null, includedInParent:false,
      expiry:null, expiryType:'', unitPrice:null, amount:null, finalAmount:null, discount:null, taxRate:null});
    renderAIReview();
    aiReview.querySelector('.ai-receipt-row:last-child .ai-receipt-value')?.click();
  }), undo);
  const settings = document.createElement('details');
  settings.id = 'aiItemSettings';
  settings.open = settingsWasOpen;
  const settingsTitle = document.createElement('summary');
  settingsTitle.textContent = '商品の詳細設定';
  settings.append(settingsTitle);
  aiReview.append(settings, actions);

  data.items.forEach((row, index) => {
    const section = document.createElement('div');
    section.className = 'ai-receipt-row';
    const values = document.createElement('div');
    values.className = 'ai-receipt-columns';
    const discount = document.createElement('div');
    discount.className = 'ai-receipt-discount';
    const editor = document.createElement('div');
    section.append(values, discount, editor);
    rows.append(section);
    editValue(values, editor, row, 'name', '商品名', () => row.name || '商品名を入力', {required:true});
    editValue(values, editor, row, 'quantity', '数量', () => digits(row.quantity), {type:'number'});
    editValue(values, editor, row, 'unitPrice', '単価（円）', () => digits(row.unitPrice), {type:'number'});
    editValue(values, editor, row, 'amount', '記載商品金額（円）',
      () => digits(row.amount ?? (row.quantity != null && row.unitPrice != null ? row.quantity * row.unitPrice : null)),
      {type:'number'});
    const discountControl = editValue(discount, editor, row, 'discount', '値引き額（円）',
      () => row.discount > 0 ? `値引き −${yen(row.discount)}` : '値引きを追加', {type:'number'});
    updates.push(() => { discount.hidden = !(row.discount > 0); });

    const optionRow = document.createElement('div');
    optionRow.className = 'ai-receipt-options';
    const name = document.createElement('strong');
    optionRow.append(name);
    updates.push(() => { name.textContent = row.name || `商品 ${index + 1}`; });
    const grid = container(optionRow);
    const categoryInput = field(grid, row, 'category', '商品分類', {choices:Object.entries(categoryLabels)});
    updates.push(() => { categoryInput.value = row.category; });
    field(grid, row, 'expiry', '期限', {type:'date'});
    field(grid, row, 'expiryType', '期限の種類', {choices:[['','未設定'],['best','賞味期限'],['use','消費期限']]});
    if (!row.includedInParent) field(grid, {
      get addToStock() { return row.addToStock == null ? '' : row.addToStock ? 'yes' : 'no'; },
      set addToStock(value) { row.addToStock = value; },
    }, 'addToStock', '在庫登録', {choices:[['','要確認'],['yes','在庫に登録する'],['no','購入履歴のみ']]});
    if (data.items.some(item => item.includedInParent || /内訳|セットに含/.test(item.name))) {
      field(grid, row, 'includedInParent', 'セット内訳（合計対象外）', {type:'checkbox'});
    }
    const addDiscount = button('値引きを追加', () => {
      discount.hidden = false;
      discountControl.click();
    });
    updates.push(() => { addDiscount.hidden = row.discount > 0; });
    optionRow.append(addDiscount);
    const printed = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = '記載明細金額を確認・修正する';
    printed.append(title);
    const recorded = container(printed);
    field(recorded, row, 'amount', '記載商品金額（円）', {type:'number'});
    field(recorded, row, 'finalAmount', '記載値引き後金額（円）', {type:'number'});
    if (row.discountRate != null) {
      const note = document.createElement('p');
      note.textContent = `記載割引率 ${row.discountRate}％`;
      printed.append(note);
    }
    optionRow.append(printed, button('削除', () => {
      rememberUndo();
      data.items.splice(index, 1);
      state.duplicateApproved = false;
      renderAIReview();
    }));
    settings.append(optionRow);
    field(rates, row, 'taxRate', `${row.name || '商品 '+(index+1)}の税率`, {choices:[['','未取得'],['0','0％'],['8','8％'],['10','10％']]});
  });
  const notes = document.createElement('p');
  notes.className = 'receipt-note';
  notes.textContent = data.reviewNotes.join(' ／ ');
  if (notes.textContent) aiReview.append(notes);

  function refresh() {
    calculation = AIReceipt.calculate(data);
    const {sums, tax: taxAmount, total, difference, warnings, blocking} = calculation;
    updates.forEach(update => update());
    const lines = [`商品合計 ${yen(sums.before)}`];
    if (sums.discount > 0) lines.push(`値引き額 ${yen(sums.discount)}`);
    if (data.taxType === '外税') lines.push(`消費税合計 ${yen(taxAmount)}`);
    breakdown.textContent = lines.join(' ／ ');
    comparison.replaceChildren();
    calculated.hidden = difference === 0 || total === null;
    calculated.textContent = calculated.hidden ? '' : `計算合計 ${yen(total)}`;
    const status = document.createElement('p');
    status.textContent = difference === null ? '差額は未確定です。' : difference === 0
      ? '✓ レシートの合計金額と一致しています'
      : `差額 ${difference > 0 ? '＋' : '−'}${yen(Math.abs(difference))}　明細・税額をご確認ください`;
    comparison.append(status);
    if (warnings.length || blocking.length) {
      const note = document.createElement('p');
      note.className = 'receipt-warning';
      note.textContent = [...blocking, ...warnings].join(' ／ ');
      comparison.append(note);
    }
  }
  refresh();
}

function prepareAIRegistration(history, paddle) {
  const state = paddle || aiReceiptState;
  const data = state.data;
  const fail = message => {
    if (paddle) paddle.message = message;
    else aiMessage.textContent = message;
    return null;
  };
  const invalid = !paddle && [...aiReview.querySelectorAll('input')].find(input => !input.validity.valid);
  if (invalid) {
    invalid.closest('details')?.setAttribute('open', '');
    invalid.reportValidity();
    return fail('入力欄に表示された内容を確認してください。');
  }
  if (data.items.some(row => !row.includedInParent && row.addToStock == null)) {
    if (!paddle) aiReview.querySelector('#aiItemSettings').open = true;
    return fail('商品の詳細設定で、要確認の商品の在庫登録を選んでください。');
  }
  try {
    AIReceipt.validate({...data, items:data.items.map(row => ({
      ...row, expiry:row.expiry || null, discount:row.discount ?? (row.unknownDiscount ? null : undefined),
    }))});
  } catch (error) { return fail(error.message); }
  if (data.items.some(row => row.addToStock && !row.includedInParent && (row.quantity == null || !row.category ||
      (!row.expiry && row.expiryType)))) {
    return fail('在庫に登録する明細の数量・分類・期限の種類を確認してください。');
  }
  const calculation = AIReceipt.calculate(data);
  if (calculation.blocking.length || calculation.difference !== 0 || (paddle && calculation.warnings.length)) {
    return fail('確定する前に、税区分・未取得の金額・差額を確認してください。');
  }
  const fingerprint = source => {
    const {reviewNotes, ...fields} = source;
    // 手直しした金額や表示順に関わらず、元の取り込み内容を比較する。
    return JSON.stringify({...fields, items:fields.items.map(row => JSON.stringify({...row, addToStock:row.addToStock ?? true})).sort()});
  };
  const original = pendingReceipt.aiOriginal;
  if (!paddle && history.some(record => record.aiOriginal && fingerprint(record.aiOriginal) === fingerprint(original))) {
    return fail('同じAI解析結果はすでに登録されています。');
  }
  const duplicate = history.findIndex(record => normalizedName(record.store) === normalizedName(data.store) &&
    record.date === data.date && record.paidTotal === data.total);
  if (duplicate>=0 && !state.duplicateApproved) {
    if (paddle) {
      paddle.duplicate = true;
      paddle.historyIndex = duplicate;
      return fail('同じ店舗・日付・支払合計の購入履歴があります。原本を確認してください。');
    }
    aiMessage.textContent = '同じ店舗・日付・支払合計の購入履歴があります。別の買い物であることを確認してください。';
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.textContent = '別の買い物として登録する';
    confirm.onclick = () => {
      state.duplicateApproved = true;
      document.getElementById('receiptConfirmButton').click();
    };
    aiMessage.append(document.createTextNode(' '), confirm);
    return null;
  }
  return {data, calculation, entries: data.items.map((row, i) => ({
    name:row.name.trim(), quantity:row.quantity, unitPrice:row.unitPrice, amount:calculation.amounts[i],
    price:row.amount, discountAmount:row.discount, discountedPrice:row.finalAmount,
    discountRate:row.discountRate == null ? null : row.discountRate + '%', taxRate:row.taxRate,
    category:row.category, categoryTouched:row.categoryTouched === true || row.categoryDeclared === true,
    categoryCorrected:row.categoryTouched === true && row.category !== suggestedReceiptCategory(row.name, ''),
    expiry:row.expiry, expiryType:row.expiry ? row.expiryType : '',
    addToStock:row.addToStock && !row.includedInParent, includedInParent:row.includedInParent,
    stockExcluded:!row.includedInParent && !row.addToStock && (paddle ? row.stockExcluded===true : true),
  }))};
}

function showReceiptReview(receipt) {
  pendingReceipt=receipt;
  document.getElementById('aiReceiptReview').hidden = true;
  setReceiptReviewMode(false);
  receiptDraft=receipt.items.map(entry=>{
    const sourceCategory=categoryFromReceipt(entry.category);
    const categoryTouched=entry.categoryTouched===true;
    const remembered=rememberedCategory(entry.name);
    const category=categoryTouched?sourceCategory:(remembered || sourceCategory || guessCategory(entry.name));
    return {name:entry.name,originalName:entry.name,quantity:String(entry.quantity),amount:String(entry.amount),
      price:entry.price,discountAmount:entry.discountAmount,discountRate:entry.discountRate,discountedPrice:entry.discountedPrice,category,
      sourceCategory:categoryTouched?'':sourceCategory,categoryTouched,categoryWasRemembered:!categoryTouched&&!!remembered};
  });
  showScreen('receipt');
  document.getElementById('receiptSubtotal').value=receipt.subtotal??'';
  document.getElementById('receiptTax').value=receipt.taxAmount??'';
  document.getElementById('receiptPaidTotal').value=receipt.paidTotal??'';
  updateReceiptSummary();
  document.getElementById('receiptDetails').textContent=`購入日：${receipt.date}`;
  const box=document.getElementById('receiptReviewRows');box.replaceChildren();
  receiptDraft.forEach((entry,index)=>{
    const row=document.createElement('div');row.className='receipt-row';
    let categoryInput=null,categoryTitle=null;
    const makeField=(caption,key,type,className='')=>{
      const label=document.createElement('label');label.className='receipt-edit-field'+(className?' '+className:'');
      const title=document.createElement('span');title.textContent=caption;
      let input;
      if(key==='category'){
        input=document.createElement('select');
        Object.entries(categoryLabels).forEach(([value,text])=>{
          const option=document.createElement('option');option.value=value;option.textContent=text;input.append(option);
        });
      }else{
        input=document.createElement('input');input.type=type;
        if(key==='quantity'){input.min='1';input.max='999';input.step='1';}
        if(key==='amount'){input.min='0';input.max='50000000';input.step='1';}
      }
      input.value=String(entry[key]);
      input.setAttribute('aria-label',`${index+1}行目 ${caption}`);
      input.addEventListener(key==='category'?'change':'input',()=>{
        entry[key]=input.value;
        if(key==='category'){
          entry.categoryTouched=true;
        }else if(key==='name'&&!entry.categoryTouched){
          const sourceCategory=normalizeProductName(entry.name)===normalizeProductName(entry.originalName)?entry.sourceCategory:'';
          const remembered=rememberedCategory(entry.name);
          entry.category=remembered || sourceCategory || guessCategory(entry.name);
          entry.categoryWasRemembered=!!remembered;
          categoryInput.value=entry.category;
          categoryTitle.textContent=entry.categoryWasRemembered?'分類（記憶済み）':'分類（自動候補）';
        }
        updateReceiptSummary();
      });
      label.append(title,input);row.append(label);
      return {input,title};
    };
    const nameField=makeField('商品名','name','text','receipt-name-field');
    makeField('数量','quantity','number');
    makeField('商品行の金額（円）','amount','number');
    const categoryField=makeField(entry.categoryWasRemembered?'分類（記憶済み）':'分類（自動候補）','category','text','receipt-category-field');
    categoryInput=categoryField.input;
    categoryTitle=categoryField.title;
    const already=items.some(x=>normalizedName(x.name)===normalizedName(entry.name));
    const discountParts=[];
    if(entry.price!=null)discountParts.push(`割引前価格 ${receiptYen(entry.price)}`);
    if(entry.discountAmount!=null)discountParts.push(`割引額 ${receiptYen(entry.discountAmount)}`);
    if(entry.discountRate)discountParts.push(`割引率 ${entry.discountRate}`);
    if(entry.discountedPrice!=null)discountParts.push(`割引後価格 ${receiptYen(entry.discountedPrice)}`);
    if(discountParts.length){const note=document.createElement('small');note.className='receipt-existing-note';note.textContent=discountParts.join(' ／ ');row.append(note);}
    if(already){
      const note=document.createElement('small');note.className='receipt-existing-note';
      note.textContent='在庫あり：登録時に数量を加算';row.append(note);
    }
    box.appendChild(row);
  });
  document.getElementById('receiptImportMessage').textContent='';
  appScroll.scrollTo(0,0);
}
function updateReceiptSummary(){
  const total=receiptDraft.reduce((sum,entry)=>sum+(Number(entry.quantity)||0),0);
  document.getElementById('receiptSummary').textContent=`${receiptDraft.length}種類・${total}点`;
  const lineTotal=receiptDraft.reduce((sum,entry)=>sum+(Number(entry.amount)||0),0);
  document.getElementById('receiptLineTotal').textContent=receiptYen(lineTotal);
  const discrepancy=document.getElementById('receiptDiscrepancy');
  const notes=[];
  const signedYen=value=>`${value>0?'+':value<0?'-':''}${receiptYen(Math.abs(value))}`;
  if(pendingReceipt?.subtotal!=null&&pendingReceipt.subtotal!==lineTotal){
    const delta=pendingReceipt.subtotal-lineTotal;
    notes.push(`小計との差：${signedYen(delta)}`);
  }
  if(pendingReceipt?.subtotal==null&&pendingReceipt?.paidTotal!=null){
    const reference=pendingReceipt.taxAmount==null?pendingReceipt.paidTotal:pendingReceipt.paidTotal-pendingReceipt.taxAmount;
    if(reference!==lineTotal){const delta=reference-lineTotal;notes.push(`商品合計との差：${signedYen(delta)}`);}
  }
  if(pendingReceipt?.subtotal!=null&&pendingReceipt?.taxAmount!=null&&pendingReceipt?.paidTotal!=null){
    const delta=pendingReceipt.paidTotal-(pendingReceipt.subtotal+pendingReceipt.taxAmount);
    if(delta!==0)notes.push(`小計＋税額との差：${signedYen(delta)}`);
  }
  discrepancy.hidden=notes.length===0;
  discrepancy.textContent=notes.length?`${notes.join(' ／ ')}（割引・税率差などはそのまま確認してください）`:
    (pendingReceipt?.subtotal!=null||pendingReceipt?.paidTotal!=null?'金額差はありません。':'金額情報は未取得です。');
}
['receiptSubtotal','receiptTax','receiptPaidTotal'].forEach(id=>{
  document.getElementById(id).addEventListener('input',event=>{
    const key={receiptSubtotal:'subtotal',receiptTax:'taxAmount',receiptPaidTotal:'paidTotal'}[id];
    const value=event.target.value;
    pendingReceipt[key]=value===''?null:(/^\d+$/.test(value)&&Number(value)<=50000000?Number(value):null);
    updateReceiptSummary();
  });
});
function cancelReceiptReview(){pendingReceipt=null;receiptDraft=[];aiReceiptState=null;showScreen('home');}
document.getElementById('receiptCancelButton').addEventListener('click',cancelReceiptReview);
function classifyPaddleProduct(name) {
  const key = normalizedName(name);
  const existing = key && items.find(item=>normalizedName(item.name)===key);
  const remembered = key && rememberedCategory(name);
  return {category:existing ? categoryOf(existing) : remembered || guessCategory(name),
    stock:Boolean(existing || remembered || CategoryStore.hasStockCategoryMatch(name))};
}
function isCurrentPaddleReceipt(source,imageId) {
  return currentScreen==='paddle' && source===paddleFrame.contentWindow && /^[a-f0-9]{64}$/.test(imageId);
}
function findPaddleHistory(source,imageId) {
  return isCurrentPaddleReceipt(source,imageId)
    ? getSavedArray(RECEIPT_HISTORY_KEY).findIndex(record=>record?.id==='paddle-'+imageId) : -1;
}
function openPaddleHistory(source,imageId,index) {
  if (!isCurrentPaddleReceipt(source,imageId) || !getSavedArray(RECEIPT_HISTORY_KEY)[index]) return;
  closePaddleReceipt();
  showScreen('history');
  renderPurchaseHistory(index);
}
function receivePaddleReceipt(source, imageId, original, confirmed, duplicateApproved) {
  return withReceiptWrite(()=>{
    if (!isCurrentPaddleReceipt(source,imageId)) {
      return {message:'レシート登録画面から開き直してください。'};
    }
    const data = structuredClone(confirmed);
    data.items.forEach(row=>{row.category=classifyPaddleProduct(row.name).category;});
    const paddle = {data, duplicateApproved, saved:false};
    pendingReceipt = {receiptId:'paddle-'+imageId, aiOriginal:structuredClone(original), paddle};
    try {
      registerReviewedReceipt();
    } finally {
      pendingReceipt = null;
    }
    return {saved:paddle.saved, duplicate:paddle.duplicate, message:paddle.message, historyIndex:paddle.historyIndex};
  });
}
function applyReceiptStock(stock,entry,date,savedCategory) {
  const existing = stock.find(item=>normalizedName(item.name)===normalizedName(entry.name));
  if (existing) {
    existing.quantity = Math.max(0,Number(existing.quantity)||0)+entry.quantity;
    if(savedCategory) existing.category=savedCategory;
    if(!existing.expiryDate && entry.expiry) {
      existing.expiryDate=entry.expiry;
      existing.expiryType=entry.expiryType;
    }
    return;
  }
  stock.push({name:entry.name,quantity:entry.quantity,category:entry.category,purchasedAt:date,
    expiryDate:entry.expiry || '',expiryType:entry.expiryType || ''});
}
function restoreReceiptValues(values) {
  values.forEach(([key,value])=>{
    if(value===null)demoStorage.removeItem(key);else demoStorage.setItem(key,value);
  });
}
function registerReviewedReceipt() {
  if (!pendingReceipt) return;
  const receipt = pendingReceipt;
  const paddle = receipt.paddle;
  const report = message => {
    if (paddle) paddle.message = message;
    else aiMessage.textContent = message;
  };
  if(pendingQuantities.size){
    if (paddle) report('在庫数量の未保存の変更があります。先に在庫画面で保存してください。');
    else alert('在庫数量の未保存の変更があります。先に保存してください。');
    return;
  }
  const alreadyImported = getSavedArray(IMPORT_IDS_KEY);
  const oldHistory = getSavedArray(RECEIPT_HISTORY_KEY);
  const historyIndex = oldHistory.findIndex(h=>h?.id===receipt.receiptId);
  if (alreadyImported.includes(receipt.receiptId) || historyIndex>=0){
    if (paddle && historyIndex>=0) paddle.historyIndex=historyIndex;
    report('このレシートは既に登録されています。');return;
  }
  const ai = receipt.aiOriginal ? prepareAIRegistration(oldHistory, paddle) : null;
  if (receipt.aiOriginal && !ai) return;
  const entries=ai?.entries || [];
  for(let i=0;!ai && i<receiptDraft.length;i++){
    const row=receiptDraft[i],name=String(row.name||'').trim();
    const quantity=Number(row.quantity),amount=Number(row.amount);
    if(!name||name.length>160||!Number.isInteger(quantity)||quantity<1||quantity>999||
       !Number.isInteger(amount)||amount<0||amount>50000000||String(row.amount).trim()===''||
       !Object.prototype.hasOwnProperty.call(categoryLabels,row.category)){
      alert(`${i+1}行目の商品名・数量・金額・分類を確認してください。`);return;
    }
    const sourceCategory=normalizeProductName(name)===normalizeProductName(row.originalName)?row.sourceCategory:'';
    const suggested=suggestedReceiptCategory(name,sourceCategory);
    entries.push({name,quantity,amount,price:row.price,discountAmount:row.discountAmount,discountRate:row.discountRate,discountedPrice:row.discountedPrice,
      category:row.category,categoryTouched:row.categoryTouched,
      categoryCorrected:row.categoryTouched&&row.category!==suggested});
  }
  if(!entries.length){alert('商品を1件以上登録してください。');return;}
  const priorItemsText=demoStorage.getItem('items');
  const priorHistoryText=demoStorage.getItem(RECEIPT_HISTORY_KEY);
  const priorIdsText=demoStorage.getItem(IMPORT_IDS_KEY);
  const priorCategoryMemoryText=demoStorage.getItem(CATEGORY_MEMORY_KEY);
  let storedItems = items;
  if (ai) {
    try {
      storedItems = JSON.parse(priorItemsText || '[]');
      if (!Array.isArray(storedItems)) throw new Error();
    } catch (error) {
      report('既存の在庫データを読み取れないため、登録を中止しました。');
      return;
    }
  }
  const updated = storedItems.map(it=>({...it}));
  const updatedCategoryMemory=Object.assign(Object.create(null),readCategoryMemory());
  let categoryMemoryChanged=false;
  for(const entry of entries){
    if(ai && !entry.addToStock)continue;
    if(entry.categoryCorrected){
      const key=normalizeProductName(entry.name);
      if(key){updatedCategoryMemory[key]=entry.category;categoryMemoryChanged=true;}
    }
    const savedCategory=entry.categoryTouched?entry.category:
      (updatedCategoryMemory[normalizeProductName(entry.name)]||rememberedCategory(entry.name));
    applyReceiptStock(updated,entry,ai?.data.date || receipt.date,savedCategory);
  }
  const record={id:receipt.receiptId,date:receipt.date,subtotal:receipt.subtotal,paidTotal:receipt.paidTotal,taxAmount:receipt.taxAmount,
    savedAt:new Date().toISOString(),items:entries.map(({name,quantity,amount,price,discountAmount,discountRate,discountedPrice,category})=>
      ({name,quantity,amount,price,discountAmount,discountRate,discountedPrice,category,stockApplied:true}))};
  if (ai) Object.assign(record, {
    store: ai.data.store, date: ai.data.date, time: ai.data.time, subtotal: ai.data.subtotal,
    paidTotal: ai.data.total, taxAmount: ai.calculation.tax, taxType: ai.data.taxType,
    tax8: ai.data.tax8, tax10: ai.data.tax10, aiOriginal: receipt.aiOriginal, aiConfirmed: ai.data,
    items: entries.map(({categoryTouched, categoryCorrected, ...entry}) => entry)
  });
  try {
    if (!ai || entries.some(entry => entry.addToStock)) demoStorage.setItem('items',JSON.stringify(updated));
    demoStorage.setItem(RECEIPT_HISTORY_KEY,JSON.stringify([...oldHistory,record]));
    demoStorage.setItem(IMPORT_IDS_KEY,JSON.stringify([...alreadyImported,receipt.receiptId].slice(-100)));
    if(categoryMemoryChanged)demoStorage.setItem(CATEGORY_MEMORY_KEY,JSON.stringify(updatedCategoryMemory));
  }catch(e){
    const previousValues=[['items',priorItemsText],[RECEIPT_HISTORY_KEY,priorHistoryText],[IMPORT_IDS_KEY,priorIdsText]];
    if(categoryMemoryChanged)previousValues.push([CATEGORY_MEMORY_KEY,priorCategoryMemoryText]);
    try{restoreReceiptValues(previousValues);}catch(ignore){}
    if (ai) report('保存できませんでした。入力内容は保持しています。');
    else alert('保存に失敗しました。ブラウザの保存設定または空き容量を確認してください。');
    return;
  }
  items.splice(0,items.length,...updated);showItems();
  if (paddle) {
    paddle.saved = true;
    closePaddleReceipt();
  }
  cancelReceiptReview();
  document.getElementById('openInventoryButton').click();
  if (ai) {
    if (!paddle) document.getElementById('aiReceiptJson').value='';
    setStockStatus(inventoryStatus, '確認したレシートを登録しました。');
    return;
  }
  alert(`${receipt.items.length}種類の購入履歴と在庫を登録しました。既存在庫は数量を加算しました。`);
}
document.getElementById('receiptConfirmButton').addEventListener('click',()=>{
  const receipt=pendingReceipt;
  void withReceiptWrite(()=>{if(pendingReceipt===receipt)registerReviewedReceipt();});
});

// URLで渡す場合、ブラウザ履歴から商品情報をできるだけ早く消す。
function consumeReceiptFromUrl(){
  const match=window.location.hash.match(/^#receipt=([^&]+)$/);
  if(!match)return;
  try {history.replaceState(null,'',location.pathname+location.search);} catch(e){}
  try {showReceiptReview(validateReceipt(decodeReceiptData(match[1])));}
  catch(e){alert('レシートの受け渡しに失敗しました：'+e.message);}
}
consumeReceiptFromUrl();
// ファイル選択は、URL受け渡しが利用できない場合の予備手段。
const receiptFile = document.getElementById('receiptImportFile');
receiptFile.addEventListener('change', async()=>{
  const file=receiptFile.files?.[0];receiptFile.value='';if(!file)return;
  const status = document.getElementById('receiptFileStatus');
  try {
    if(file.size>100000)throw new Error('JSONが大きすぎます');
    showReceiptReview(validateReceipt(JSON.parse(await file.text())));
    status.textContent='JSONを読み込みました。確認画面で登録してください。';
  }catch(e){status.textContent='読み込めませんでした：'+e.message;}
});

  