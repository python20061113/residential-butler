import { startHouse } from './house.js';
import { furnishings } from './furnishings.js';

const id = name => document.getElementById(name);
const panel = id('panel');
const input = id('keyword');
const results = id('results');
const more = id('more');
const notice = id('notice');
let world;
let tab = 'search';
let room = '';
let shelf = 0;
let slots = 4;
let page = 0;
let requestId = 0;
let criteria = {};
let submission = 0;
let refinement;
let noticeTimeout;
const folders = [];
let album;
let bookRequest = 0;
let inputTimer;
let candidateSelection;
let dialogueChoices = [];
let displayedAlbums = new Set();
const rejectedIds = new Set();
let rejectedNames = [];
let deliveredItem = null;
let lastConsultQuery = '';

function toast(text) {
  notice.textContent = text;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => { notice.textContent = ''; }, 6500);
}

try {
  world = startHouse(id('house'), key => { if (key === 'butler') openTalk(); }, (name, object, portable, dropping) => {
    id('room-name').textContent = name;
    id('object-name').textContent = dropping ? (object || '') : object ? (portable ? '左键拿起 · E 打开 · ' : 'E · ') + object : '';
  }, {
    load: loadPhysical,
    read: item => query('/api/paper?id=' + item.id),
    photos: item => openAlbum(item.album),
    notify: toast,
    onButlerOffer(offer) {
      if (!offer) {
        showQuickChoices([]);
        return;
      }
      const chip = node('div', '', 'quick-chip');
      const head = node('div', '', 'quick-chip-head');
      head.append(node('strong', `您要的是「${offer.name}」吗？`));
      chip.append(head);
      const row = node('div', '', 'quick-chip-actions');
      const yesBtn = node('button', `收下（E）`, 'confirm-btn');
      yesBtn.addEventListener('click', () => { showQuickChoices([]); offer.accept?.(); });
      const noBtn = node('button', '不是这个，放回去');
      noBtn.addEventListener('click', () => { showQuickChoices([]); offer.reject?.(); });
      row.append(yesBtn, noBtn);
      chip.append(row);
      showQuickChoices([chip]);
    },
  });
  window.__house = world;
} catch {
  id('house').setAttribute('aria-disabled','true');
  toast('当前浏览器未启用 3D 图形。仍可使用管家找文件和收纳表。');
}

const localDate = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map(value => String(value).padStart(2, '0')).join('-');

function previousWeek() {
  const monday = new Date();
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const from = new Date(monday), to = new Date(monday);
  from.setDate(from.getDate() - 7);
  to.setDate(to.getDate() - 1);
  return { from: localDate(from), to: localDate(to) };
}

async function query(api, options) {
  const isLlm = /^\/api\/(converse|ask|consult|consent)\b/.test(api);
  const timeoutMs = options?.timeoutMs ?? (isLlm ? 90000 : 10000);
  const signal = options?.signal ?? (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined);
  const fetchOpts = options ? { ...options } : {};
  delete fetchOpts.timeoutMs;
  const response = await fetch(api, signal ? { ...fetchOpts, signal } : fetchOpts);
  if (!response.ok) throw new Error('本地服务暂时不可用');
  return response.json();
}

async function loadPhysical(source) {
  const { room, shelf, slots, inside, page = 0, offset = 0, mode, until, palette } = source;
  const limit = source.limit ?? (inside ? 10 : 7);
  if (room === 'safe') {
    const { items } = await query('/api/vault');
    return items.map(item => ({ id: item.id, key: 'file:' + item.identity, kind: 'paper', name: item.name, weight: item.weight }));
  }
  const params = new URLSearchParams({ page, folders: room ? '1' : '0', physical: '1' });
  if (room) { params.set('room', room); params.set('shelf', shelf); params.set('slots', slots); }
  if (inside) params.set('inside', inside);
  const found = await query('/api/search?' + params);
  if (found.preparing) throw new Error('家具索引尚未完成。');
  if(room==='store' && page===0){
    const reserved=Math.min(9,Math.ceil(found.items.length/2));
    const split=reserved+(shelf<=2 ? Math.min(6,Math.ceil((found.items.length-reserved)/2)) : 0);
    found.items=source.bin ? found.items.slice(0,reserved) :
      source.sideboard ? found.items.slice(reserved,split) : found.items.slice(split);
  }
  if (room && (!mode || mode === 'crates')) {
    const capacity = mode === 'crates' ? Math.max(1, limit) : Math.max(1, limit - 1);
    const perBox = mode === 'crates' ? 7 : 8;
    const boxes = [];
    for (let index = 0; index < capacity; index++) {
      const start = offset + index * perBox;
      if (start >= found.items.length) break;
      const slice = found.items.slice(start, start + perBox);
      const count = slice.length;
      const avgWeight = Math.round(slice.reduce((s, it) => s + (it.weight || 4), 0) / Math.max(1, count));
      boxes.push({
        key: `box:${room}:${shelf}:${page}:${start}:${palette || ''}`,
        kind: 'packet',
        name: palette === 'mono' ? '收纳箱' : '档案盒',
        count,
        avgWeight,
        palette,
        color: index % 5,
        source: { room, shelf, slots, page, offset: start, until: start + perBox, limit: perBox + 2, mode: 'binders', palette },
      });
    }
    const next = offset + capacity * perBox;
    if (mode !== 'crates' && (next < found.items.length || found.more)) boxes.push({
      key: `overflow:${room}:${shelf}:${page}:${offset}`,
      kind: 'packet', name: '后续收纳箱', color: 2, palette,
      count: Math.min(perBox, Math.max(2, found.items.length - next)),
      source: { room, shelf, slots, limit, page: next < found.items.length ? page : page + 1,
        offset: next < found.items.length ? next : 0, palette },
    });
    return boxes;
  }
  const entries = [];
  if (inside && page === 0 && offset === 0) {
    const album = await query('/api/album?folder=' + inside);
    if (album.total) entries.push({ key: 'album:' + album.identity, kind: 'album', name: found.container?.name || '相册', album: { folder: inside } });
  }
  const set = new Set();
  let index = offset;
  const end = Math.min(until ?? found.items.length, found.items.length);
  const maxEntries = mode === 'binders' ? Math.max(8, limit) : Math.max(1, limit - 1);
  for (; index < end && entries.length < maxEntries; index++) {
    const item = found.items[index];
    if (item.is_folder) {
      const kind = inside && item.deep ? 'pouch' : 'folder';
      entries.push({ id: item.id, key: 'file:' + item.identity, kind, name: item.name, weight: item.weight, palette, source: { inside: item.id, palette } });
    } else if (!item.preview) {
      if (mode === 'binders' && item.parentId) {
        const key = 'file:' + item.parentKey;
        if (set.has(key)) continue;
        set.add(key);
        entries.push({ key, kind: 'folder', name: item.path.split(/[\\/]/).at(-2), weight: item.weight, palette, source: { inside: item.parentId, palette } });
      } else {
        const kind = item.media === 'audio' || /\.(mp3|flac|wav|ogg|m4a|aac|wma|opus|ape|alac)$/i.test(item.name) ? 'audio'
          : item.media === 'video' || /\.(mp4|mkv|webm|mov|avi|wmv|flv|m4v|ts)$/i.test(item.name) ? 'video'
          : 'paper';
        entries.push({ id: item.id, key: 'file:' + item.identity, kind, name: item.name, weight: item.weight });
      }
    } else {
      const parent = item.path.replace(/[\\/][^\\/]+$/, '');
      if (set.has(parent)) continue;
      set.add(parent);
      entries.push({ key: 'album:' + item.parentKey, kind: 'album', name: parent.split(/[\\/]/).at(-1) + ' · 相册', album: { id: item.id } });
    }
  }
  if (mode !== 'binders' && (index < end || (until === undefined && found.more))) {
    const next = { room, shelf, slots, inside, mode, until, page: index < end ? page : page + 1,
      offset: index < end ? index : 0, palette };
    entries.push({ key: `packet:${room || inside}:${shelf || 0}:${page}:${offset}`, kind: 'pouch', name: '后续文件袋', source: next });
  }
  return entries;
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function card(item) {
  const entry = node('article', '', 'card');
  const body = node('div');
  body.append(node('h3', item.name), node('p', item.path, 'path'));
  if (!item.is_folder) {
    const program = /\.(exe|msi|com|scr|dll|sys)$/i.test(item.name);
    const action = node('button', item.preview ? '打开所在相册' : program ? '查看程序属性' : '翻开纸页', 'guide-button');
    action.addEventListener('click', () => item.preview ? openAlbum({ id: item.id }) : openPaper(item.id));
    body.append(action, ' ');
  }
  const guide = node('button', '看看它在哪儿', 'guide-button');
  guide.addEventListener('click', () => {
    const hint = node('p', item.trail, 'path-detail');
    const last = body.querySelector('.path-detail');
    if (last) last.remove();
    body.append(hint);
    world?.guide(item.furniture);
    toast(item.room + ' · ' + item.cabinet);
  });
  body.append(guide);
  if (item.is_folder) {
    const open = node('button', '打开这一格', 'guide-button');
    open.addEventListener('click', () => {
      folders.push(item.id);
      criteria = {};
      input.value = '';
      void showResults();
    });
    body.append(' ', open);
  }
  entry.append(body);
  return entry;
}

function openBook(isAlbum) {
  id('original').removeAttribute('src');
  id('paper-page').hidden = isAlbum;
  id('album-page').hidden = !isAlbum;
  id('book-title').textContent = isAlbum ? '打开相册…' : '翻开纸页…';
  id('paper-text').textContent = '';
  id('paper-note').textContent = '';
  id('vault-pin').hidden = true;
  id('album-name').textContent = '';
  id('page-number').textContent = '';
  id('prev-photo').disabled = id('next-photo').disabled = true;
  if (!id('preview').open) id('preview').showModal();
}

async function openPaper(fileId) {
  const current = ++bookRequest;
  openBook(false);
  try {
    const paper = await query('/api/paper?id=' + fileId);
    if (current !== bookRequest) return;
    id('book-title').textContent = paper.name;
    id('paper-text').textContent = paper.text;
    const pin = id('vault-pin');
    pin.hidden = !paper.pinnable;
    let pinned = paper.pinned;
    pin.textContent = pinned ? '移出保险箱' : '放入保险箱';
    pin.onclick = async () => {
      pin.disabled = true;
      try {
        const response = await fetch('/api/vault', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: fileId, pinned: !pinned }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        pinned = result.pinned;
        world?.refreshFile('file:' + result.identity);
        pin.textContent = pinned ? '移出保险箱' : '放入保险箱';
        id('paper-note').textContent = pinned ? '已放进地下室的保险箱。' : '已归回原来的虚拟收纳位置。';
      } catch (error) { id('paper-note').textContent = error.message; }
      finally { pin.disabled = false; }
    };
    if (paper.truncated) id('paper-note').textContent = '只读预览 · 显示文档的前 96 KiB';
  } catch { if (current === bookRequest) id('paper-note').textContent = '无法读取此文件。'; }
}

async function openAlbum(source, page) {
  if (world?.openAlbum && page === undefined) {
    closePanel(false);
    void world.openAlbum(source);
    return;
  }
  const current = ++bookRequest;
  if (page === undefined) openBook(true);
  id('prev-photo').disabled = id('next-photo').disabled = true;
  const params = new URLSearchParams(source);
  if (page !== undefined) params.set('page', page);
  try {
    const result = await query('/api/album?' + params);
    if (current !== bookRequest) return;
    album = { source, page: result.page };
    id('book-title').textContent = '相册';
    id('album-name').textContent = result.name;
    id('page-number').textContent = result.total ? (result.page + 1) + ' / ' + result.total : '这层没有照片';
    if (result.item) {
      id('original').src = '/api/preview?id=' + result.item.id;
      id('original').alt = result.item.name;
      id('album-page').classList.remove('turn');
      requestAnimationFrame(() => id('album-page').classList.add('turn'));
    }
    id('prev-photo').disabled = result.page <= 0;
    id('next-photo').disabled = result.page + 1 >= result.total;
  } catch { if (current === bookRequest) id('page-number').textContent = '暂时无法翻页。'; }
}

async function showResults(append = false) {
  const version = ++requestId;
  if (!append) {
    page = 0;
    results.replaceChildren();
    displayedAlbums = new Set();
  }
  more.hidden = true;
  const parameters = new URLSearchParams({ ...criteria, room, shelf, slots, page, folders: tab === 'table' || shelf ? '1' : '0' });
  if (folders.length) parameters.set('inside', folders.at(-1));
  id('up-folder').hidden = !folders.length;
  id('folder-album').hidden = !folders.length;
  id('result-status').textContent = '正在查找…';
  try {
    const found = await query('/api/search?' + parameters);
    if (version !== requestId) return;
    for (const item of found.items) {
      if (item.preview) {
        const folder = item.path.replace(/[\\/][^\\/]+$/, '');
        if (displayedAlbums.has(folder.toLowerCase())) continue;
        displayedAlbums.add(folder.toLowerCase());
        results.append(card({ ...item, name: folder.split(/[\\/]/).at(-1) + ' · 相册', path: folder }));
      } else results.append(card(item));
    }
    const status = found.preparing ? '正在布置家具里的文件…' : results.children.length
      ? `已显示 ${results.children.length} ${tab === 'table' ? '个文件夹' : '个结果'}`
      : '当前范围没有匹配项。分类时可稍等，再搜一次。';
    const label = found.container?.trail ?? (found.partial ? '没有完整匹配，按「' + found.partial + '」查找' : '');
    id('result-status').textContent = label ? label + ' · ' + status : status;
    more.hidden = !found.more;
  } catch {
    if (version === requestId) id('result-status').textContent = '暂时查不到，请再试一次。';
  }
}

function openPanel(next = 'search', key = '', layer = 0, count = 4) {
  closeTalk(false);
  submission++;
  refinement = undefined;
  candidateSelection = undefined;
  folders.length = 0;
  id('refine').hidden = true;
  document.exitPointerLock?.();
  tab = next;
  room = key;
  shelf = layer;
  slots = count;
  panel.hidden = false;
  id('panel-title').textContent = next === 'table' ? '文件夹收纳表' : layer ?
    (furnishings[key]?.name || '柜子') : '找文件';
  id('close').textContent = '关闭';
  id('close').setAttribute('aria-label', '关闭面板');
  if (!layer) world?.closeDrawer();
  id('table-tools').hidden = next !== 'table';
  id('find').textContent = next === 'table' ? '查文件夹' : '寻找';
  criteria = {};
  input.value = '';
  id('image-only').checked = false;
  id('last-week').checked = false;
  input.focus();
  void showResults();
}

function closePanel(focus = true) {
  submission++;
  requestId++;
  clearTimeout(inputTimer);
  panel.hidden = true;
  world?.closeDrawer();
  if (focus) world?.walk();
}

id('end-talk').addEventListener('click', () => closeTalk());
id('open-list').addEventListener('click', () => openPanel('table'));
id('search-tab').addEventListener('click', () => openPanel('search'));
id('table-tab').addEventListener('click', () => openPanel('table'));
id('close').addEventListener('click', () => closePanel());
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !id('preview').open) {
    if (!id('quick-talk').hidden) {
      event.preventDefault();
      closeTalk();
      return;
    }
    if (!panel.hidden) {
      event.preventDefault();
      closePanel();
      return;
    }
  }
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || id('preview').open || world?.isReading?.()) return;
  if (event.code === 'KeyC' && !event.repeat && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    closePanel(false);
    world?.summonButler();
  } else if (event.code === 'KeyT' && !event.repeat && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    openTalk();
  } else if ((event.code === 'Tab' || event.code === 'KeyB') && !event.repeat && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    if (!panel.hidden) closePanel(false);
    else openPanel('table');
  }
}, true);
id('house').addEventListener('click', event => {
  if (panel.hidden) return;
  event.stopImmediatePropagation();
  closePanel();
}, true);
id('more').addEventListener('click', () => { page++; void showResults(true); });
id('up-folder').addEventListener('click', () => {
  folders.pop();
  criteria = {};
  void showResults();
});
id('rescan').addEventListener('click', async () => {
  try {
    await query('/api/rescan', { method: 'POST' });
    void showStatus();
  } catch { toast('分类已经在运行，或本地服务未响应。'); }
});
id('refine').addEventListener('click', () => {
  if (!refinement) return;
  criteria = refinement;
  id('refine').hidden = true;
  void showResults();
});
id('end-preview').addEventListener('click', () => id('preview').close());
id('preview').addEventListener('close', () => { bookRequest++; album = undefined; id('original').removeAttribute('src'); });
id('folder-album').addEventListener('click', () => { if (folders.length) void openAlbum({ folder: folders.at(-1) }); });
id('prev-photo').addEventListener('click', () => { if (album) void openAlbum(album.source, album.page - 1); });
id('next-photo').addEventListener('click', () => { if (album) void openAlbum(album.source, album.page + 1); });
function keywords(text) {
  return text.replace(/^(?:请|帮我|找一下|搜索)+/g, '').replace(/(?:在哪里|在哪儿|在哪|[？?])+$/g, '')
    .replace(/(上周|截图|图片|照片)/g, '').replace(/有效(?=策略)/g, '').trim()
    .replace(/([a-z0-9])([\p{Script=Han}])/gi, '$1 $2').replace(/([\p{Script=Han}])([a-z0-9])/gi, '$1 $2');
}
input.addEventListener('input', () => {
  const text = input.value;
  requestId++;
  submission++;
  clearTimeout(inputTimer);
  inputTimer = setTimeout(() => {
    if (panel.hidden || input.value !== text) return;
    if (tab === 'search' && !room && !folders.length && text.trim()) return;
    criteria = { ...criteria, q: keywords(text) };
    void showResults();
  }, 180);
});

function butlerReply(text, opts) {
  if (world?.butlerSay) world.butlerSay(text, opts);
  if (!opts?.thinking) toast('管家：' + text);
}

function showQuickChoices(items) {
  const bar = id('quick-choices');
  bar.replaceChildren(...items);
  bar.hidden = !items.length;
}

// Closing the input bar NEVER cancels an in-flight LLM request or hides the butler's thinking/reply bubble
function closeTalk(resume = true) {
  const wasOpen = !id('quick-talk').hidden;
  cancelGreeting();
  id('quick-talk').hidden = true;
  world?.talk(false);
  if (wasOpen && resume && panel.hidden) world?.walk();
}

async function deliverFile(file) {
  try {
    const location = await query('/api/location?id=' + file.id);
    const itemInfo = {
      id: location.id ?? file.id,
      name: location.name ?? file.name,
      key: 'file:' + (location.identity ?? file.id),
      kind: location.is_folder ? 'folder' : location.preview ? 'album' : location.media === 'audio' ? 'audio' : location.media === 'video' ? 'video' : 'paper',
      furniture: location.furniture,
      shelf: location.shelf || 1,
      room: location.room,
      cabinet: location.cabinet,
      ...(location.is_folder ? { source: { inside: location.id ?? file.id } } : {}),
      ...(location.preview ? { album: { id: location.id ?? file.id } } : {}),
    };
    deliveredItem = { file, location };
    closePanel(false);
    closeTalk();
    showQuickChoices([]);
    world?.deliver(itemInfo);
  } catch { toast("文件位置读取失败"); }
}

const conversationHistory = [];
function remember(role, text) {
  if (!text) return;
  conversationHistory.push({ role, content: text });
  if (conversationHistory.length > 8) conversationHistory.shift();
}

let butlerTurn = 0, greetingTurn=0;
let greetingTimer,greetingRequest;
function cancelGreeting(){
  clearTimeout(greetingTimer);
  greetingTurn++;
  greetingRequest?.abort();
}
id('say').addEventListener('input',cancelGreeting);
async function greet(){
  const n=++greetingTurn,turn=butlerTurn;
  try{
    greetingRequest=new AbortController();
    const r=await query('/api/greet',{signal:AbortSignal.any([greetingRequest.signal,AbortSignal.timeout(15000)]),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:world?.getHouseState?.().playerRoom||'家中'})});
    if(n===greetingTurn&&turn===butlerTurn&&!id('quick-talk').hidden&&r.say)butlerReply(r.say,{gesture:'greet'});
  }catch{}
}
let pendingButlerCount = 0;
function openTalk() {
  requestId++;
  clearTimeout(inputTimer);
  document.exitPointerLock?.();
  panel.hidden = true;
  world?.closeDrawer();
  world?.talk(true);
  id('quick-talk').hidden = false;
  if (pendingButlerCount === 0) {
    if (world?.callButler) world.callButler();
    cancelGreeting();
    greetingTimer=setTimeout(greet,650);
  }
  id('say').focus();
}

let activeConversation;
async function streamPlan(payload,turn,startActions){
  activeConversation?.abort();
  activeConversation=new AbortController();
  const response=await fetch('/api/converse',{
    method:'POST',signal:AbortSignal.any([activeConversation.signal,AbortSignal.timeout(90000)]),
    headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},
    body:JSON.stringify(payload)
  });
  if(!response.ok)throw Error('HTTP '+response.status);
  if(!response.headers.get('content-type')?.includes('ndjson'))return response.json();
  let buffer='';
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
    if(turn!==butlerTurn)return;
    const lines=(buffer+chunk).split('\n');
    buffer=lines.pop();
    for(const line of lines){
      if(!line.trim())continue;
      const event=JSON.parse(line);
      if(event.status){world?.butlerSay?.(event.status,{thinking:true,duration:10000});toast(event.status);}
      if(event.actions?.length)startActions(event.actions);
      if(event.say)toast(event.say);
      if(event.plan)return event.plan;
    }
  }
  throw Error('响应中断');
}

async function sendToButler(text) {
  cancelGreeting();
  const turn = ++butlerTurn;
  pendingButlerCount++;
  remember('user', text);
  world?.setThinking?.(true);
  toast("千问思考中…");
  try {
    const state=world?.getHouseState?.()||{};
    // Older running services also forward the controls object to Qwen.
    if(state.controls)state.controls.previousOnly=state.recentTasks.slice(-5).map(t=>[t.goal.slice(0,40),t.status]);
    let started=false;
    function startActions(batch){
      if(started||turn!==butlerTurn)return;
      started=true;
      world?.setThinking?.(false);
      if(!id('quick-talk').hidden)closeTalk();
      const queue=[];
      for(const act of batch){
        if(act.type==='open_album'&&act.id)void openAlbum({id:act.id});
        else if(act.type==='open_paper'&&act.id)void openPaper(act.id);
        else queue.push(act);
      }
      if(queue.length)world?.executeActions?.(queue,text);
    }
    const plan=await streamPlan({
      messages:conversationHistory.slice(-10),houseState:state,rejected:[...rejectedIds].slice(-40),
      lastItems:dialogueChoices.map(item=>({id:item.file.id,name:item.file.name}))
    },turn,startActions);
    if (turn !== butlerTurn) return;

    const actions = Array.isArray(plan.actions) ? [...plan.actions] : [];
    // Compatibility fallback for older backend returning singular `action`
    if (!actions.length && typeof plan.action === 'string') {
      if (plan.action === 'tidy') actions.push({ type: 'tidy_room', room: plan.room || 'all' });
    }
    const hasWalk = actions.some(a => ['guide_to_furniture', 'walk_to_room', 'come_to_player', 'leave'].includes(a.type));
    const hasWork = actions.some(a => ['tidy_room', 'move_items', 'open_furniture', 'close_furniture', 'toggle_door', 'toggle_trapdoor', 'fetch_item', 'play_music', 'tv_control', 'tv_interact'].includes(a.type));
    const gesture = hasWalk ? 'beckon' : hasWork ? 'work' : 'nod';
    const items = Array.isArray(plan.items) ? plan.items : [];
    const shouldClose = actions.length > 0 || (plan.done_talking === true && !items.length);

    world?.setThinking?.(false);
    const replyText = String(plan.say ?? plan.reply ?? plan.message ?? '').trim();
    if (replyText) {
      remember('assistant', replyText);
      butlerReply(replyText, { duration: shouldClose ? 7000 : 16000, gesture });
    } else if(!started&&!actions.length) {
      toast(plan.error || "模型没有返回文字");
    }

    // Populate quick-choice chips if LLM surfaced items to pick from
    if (!shouldClose && items.length > 0) {
      dialogueChoices = [];
      const chips = [];
      for (const item of items) {
        const chip = node('div', '', 'quick-chip');
        const head = node('div', '', 'quick-chip-head');
        head.append(node('strong', item.name));
        chip.append(head);
        if (item.snippet) chip.append(node('pre', item.snippet, 'quick-chip-snippet'));
        const row = node('div', '', 'quick-chip-actions');
        if (item.preview) {
          const openBtn = node('button', '翻开相册', 'confirm-btn');
          openBtn.addEventListener('click', () => { showQuickChoices([]); closeTalk(); void openAlbum({ id: item.id }); });
          row.append(openBtn);
        }
        const fetchBtn = node('button', '帮我拿出来', item.preview ? '' : 'confirm-btn');
        fetchBtn.addEventListener('click', () => {
          showQuickChoices([]);
          closeTalk();
          world?.fetchItem?.(item);
        });
        const guideBtn = node('button', '带我去');
        guideBtn.addEventListener('click', () => { void deliverFile(item); });
        row.append(fetchBtn, guideBtn);
        if (!item.preview && !item.is_folder) {
          const readBtn = node('button', '预览');
          readBtn.addEventListener('click', () => void openPaper(item.id));
          row.append(readBtn);
        }
        const denyBtn = node('button', '不是这份');
        denyBtn.addEventListener('click', () => {
          rejectedIds.add(item.id);
          if (!rejectedNames.includes(item.name)) rejectedNames.push(item.name);
          void sendToButler(`不是「${item.name}」，换一个`);
        });
        row.append(denyBtn);
        chip.append(row);
        dialogueChoices.push({ file: item, chip });
        chips.push(chip);
      }
      showQuickChoices(chips);
      if (!id('quick-talk').hidden) world?.talk(true);
    } else if (shouldClose) {
      dialogueChoices = [];
      showQuickChoices([]);
      if(!started)closeTalk();
    }

    if(actions.length)startActions(actions);
  } catch (err) {
    if (turn === butlerTurn) {
      world?.setThinking?.(false);
      const reason = err?.message ? `（${err.message}）` : '';
      toast(`本地模型请求失败${reason}`);
    }
  } finally {
    pendingButlerCount = Math.max(0, pendingButlerCount - 1);
  }
}

id('talk').addEventListener('submit', async event => {
  event.preventDefault();
  const field = id('say');
  const text = field.value.trim();
  if (!text) return;
  field.value = '';
  void sendToButler(text);
});
id('query').addEventListener('submit', async event => {
  event.preventDefault();
  clearTimeout(inputTimer);
  const text = input.value.trim();
  const job = ++submission;
  refinement = undefined;
  id('refine').hidden = true;
  const natural = tab === 'search' && /[？?]|找|在哪|上周|帮我/.test(text);
  const images = id('image-only').checked || (natural && /图片|照片|截图/.test(text));
  const dated = id('last-week').checked || (natural && /上周/.test(text));
  const quick = keywords(text);
  criteria = { q: quick, kind: images ? 'image' : '', ...(dated ? previousWeek() : {}) };
  void showResults();
  if (natural) {
    try {
      const intent = await query('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      if (job !== submission || panel.hidden) return;
      refinement = { ...criteria, q: intent.q, kind: criteria.kind || intent.kind, ...(intent.window === 'last-week' ? previousWeek() : {}) };
      if (JSON.stringify(refinement) !== JSON.stringify(criteria)) id('refine').hidden = false;
    } catch {}
  }
});

async function showStatus() {
  try {
    const { folders, files, skipped, phase, model, apiVersion } = await query('/api/status');
    const stale = !apiVersion || apiVersion < 3;
    const hint = stale ? ' · 检测到旧版后台服务，请关闭旧启动窗口后重新运行 启动.cmd' : '';
    id('index-status').textContent = `${phase} · ${folders.toLocaleString('zh-CN')} 个文件夹 · ${files.toLocaleString('zh-CN')} 个文件` +
      (skipped ? ` · 跳过 ${skipped} 处` : '') + (model ? ' · 本地千问已连接' : '') + hint;
    id('room-index').textContent = stale
      ? '旧版后台运行中：请关闭旧窗口后重启 启动.cmd'
      : `${phase} · ${folders.toLocaleString('zh-CN')} 个文件夹`;
  } catch { id('index-status').textContent = '本地索引服务连接中断'; }
}
void showStatus();
setInterval(showStatus, 1800);
