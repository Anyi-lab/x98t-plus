// 「收藏后不知道进了哪个文件夹」的 DOM 级回归测试。
// 用真实帖子页样本跑脚本，验证：
//   1) 帖子已收藏在某个目录 → 标题旁出现「📁 已收藏于：xxx」标签，侧栏按钮也带目录名
//   2) 收藏在根目录 → 显示「未分类」
//   3) 没收藏 → 不出现标签，按钮仍是「☆ 收藏主题」
//   4) 点标签 → 打开收藏夹页
//   5) 在帖子页新收藏并新建目录 → toast 报出目录名，标签/按钮随即变成新目录，存储里 folder 正确
import fs from 'fs';
import { JSDOM } from 'jsdom';

const FIX = 'scripts/fixtures/thread-page.html';
if (!fs.existsSync(FIX)) {
  console.log('SKIP: 缺少 scripts/fixtures/thread-page.html');
  process.exit(0);
}
const html = new TextDecoder('gbk').decode(fs.readFileSync(FIX));
const TID = '3850390';
const URL0 = 'https://www.sehuatang.org/forum.php?mod=viewthread&tid=' + TID + '&page=1';
const UID = '12345';
const FAVS_KEY = 'bgsh_favs_' + UID;
const FOLDERS_KEY = 'bgsh_folders_' + UID;
const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails++; };

async function boot(store, { favoriteReply } = {}) {
  const dom = new JSDOM(html, { url: URL0, runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const errors = [];
  const opened = [];
  const GM = {
    GM_getValue: (k, d) => (k in store ? clone(store[k]) : d),
    GM_setValue: (k, v) => { store[k] = clone(v); },
    GM_deleteValue: k => { delete store[k]; },
    GM_listValues: () => Object.keys(store),
    GM_registerMenuCommand: () => {},
    GM_addValueChangeListener: () => 0,
    GM_removeValueChangeListener: () => {},
    GM_openInTab: () => null,
    GM_xmlhttpRequest: () => {},
    GM_info: { script: { version: 'test', name: 'X大哥' } },
    GM_addStyle: css => { const s = window.document.createElement('style'); s.textContent = css; window.document.head.appendChild(s); return s; },
  };
  Object.assign(window, GM);
  window.GM = { info: { script: { version: 'test', name: 'X大哥' } } };
  window.discuz_uid = UID;
  // 帖子页样本是游客视角（没有顶栏用户信息），脚本据此不创建侧栏的快捷收藏按钮。
  // 这里补一个登录态顶栏，模拟真实已登录用户看到的样子。
  const topbar = window.document.createElement('div');
  topbar.className = 'vwmy';
  topbar.innerHTML = '<a href="home.php?mod=space&uid=' + UID + '">测试用户</a>';
  window.document.body.insertBefore(topbar, window.document.body.firstChild);
  window.open = u => { opened.push(String(u)); return { focus() {} }; };
  window.confirm = () => false;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  window.fetch = async (url) => {
    const u = String(url && url.url ? url.url : url);
    if (/ac=favorite/.test(u)) {
      return { ok: true, status: 200, text: async () => favoriteReply || '<root><![CDATA[<div>收藏成功 favorite_998877</div>]]></root>' };
    }
    return { ok: true, status: 200, text: async () => '<html><body></body></html>' };
  };
  window.addEventListener('error', e => errors.push('error: ' + (e.message || e.error)));
  try { window.eval(fs.readFileSync('x98t-plus.user.js', 'utf8')); }
  catch (e) { errors.push('顶层异常: ' + (e && e.message)); }
  await new Promise(r => setTimeout(r, 2500));
  return { window, doc: window.document, errors, opened };
}

const entry = (folder) => ({ 555: { tid: TID, title: '【26.11.20女优动态】久远美绪宣布停更', url: '/forum.php?mod=viewthread&tid=' + TID, folder, processed: false, author: '' } });
const wait = ms => new Promise(r => setTimeout(r, ms));

// ===== 场景 1：收藏在「/影视资源」 =====
{
  const store = { bgsh_uid: UID, [FAVS_KEY]: entry('/影视资源'), [FOLDERS_KEY]: ['/', '/影视资源'] };
  const { doc, errors, opened } = await boot(store);

  const badge = doc.getElementById('bgshThreadFavoriteFolder');
  check(!!badge, '场景1：标题旁出现收藏目录标签');
  if (badge) {
    check(/已收藏于/.test(badge.textContent) && /影视资源/.test(badge.textContent), '场景1：标签写明目录 —— ' + JSON.stringify(badge.textContent));
    check(badge.parentElement === doc.querySelector('#thread_subject').parentElement, '场景1：标签挂在标题 h1.ts 里');
    check(badge.previousElementSibling === doc.querySelector('#thread_subject'), '场景1：标签紧跟在 #thread_subject 后面');
    opened.length = 0;
    badge.click();
    await wait(100);
    check(opened.length === 1 && /home\.php\?mod=space&do=favorite/.test(opened[0]), '场景1：点标签打开收藏夹页 —— ' + opened[0]);
  }
  const btn = doc.getElementById('quickStarButton');
  check(!!btn, '场景1：侧栏有收藏按钮');
  if (btn) {
    check(btn.textContent === '⭐ 已收藏', '场景1：侧栏按钮固定文案「⭐ 已收藏」 —— ' + JSON.stringify(btn.textContent));
    check(/已收藏至：影视资源/.test(btn.title), '场景1：按钮 title 含完整说明');
    check(btn.dataset.folder === '影视资源', '场景1：dataset.folder 记录目录');
    check(!btn.style.width && !btn.style.maxWidth, '场景1：不单独放开宽度（保持整列等宽）');
    const strip = doc.getElementById('bgshThreadFavoriteStrip');
    check(!!strip, '场景1：按钮正下方出现目录条');
    if (strip) {
      check(strip.textContent === '📁 影视资源', '场景1：目录条写明目录 —— ' + JSON.stringify(strip.textContent));
      check(strip.previousElementSibling === btn, '场景1：目录条紧跟在收藏按钮后面');
      check(strip.parentElement === btn.parentElement, '场景1：目录条和按钮在同一列（.bgsh-toolbar）');
      check(strip.style.width === '108px' && strip.style.maxWidth === '108px', '场景1：目录条与按钮同宽 108px');
      // 样式走 CSS 类（内联样式会被站点/主题的 !important 盖掉，目录条会被压成一条细线）
      check(strip.className.includes('bgsh-fav-folder-strip'), '场景1：目录条用 CSS 类 bgsh-fav-folder-strip');
      const css = [...doc.querySelectorAll('style')].map(x => x.textContent).join('\n');
      check(/\.bgsh-fav-folder-strip\s*\{[^}]*background:\s*#ffe2b8\s*!important/.test(css), '场景1：CSS 里目录条底色 #ffe2b8（!important）');
      check(/\.bgsh-fav-folder-strip\s*\{[^}]*color:\s*#8a4b00\s*!important/.test(css), '场景1：CSS 里目录条文字 #8a4b00（!important）');
      check(/\.bgsh-fav-folder-strip\s*\{[^}]*border:\s*1px solid #f5a623\s*!important/.test(css), '场景1：CSS 里目录条描边 #f5a623（!important）');
      check(/\.bgsh-fav-folder-strip\s*\{[^}]*padding:\s*4px 8px 5px\s*!important/.test(css), '场景1：CSS 里目录条有足够内边距（不会被压成细线）');
      check(/\.bgsh-fav-folder-strip\s*\{[^}]*display:\s*block\s*!important/.test(css), '场景1：CSS 里目录条 display:block');
      check(!strip.style.background && !strip.style.color, '场景1：目录条不再依赖内联颜色（避免被覆盖）');
      check(/点击打开收藏夹/.test(strip.title), '场景1：目录条 title 提示可点开收藏夹');
      opened.length = 0;
      strip.click();
      await wait(100);
      check(opened.length === 1 && /home\.php\?mod=space&do=favorite/.test(opened[0]), '场景1：点目录条打开收藏夹');
    }
  }
  check(errors.length === 0, '场景1：无运行时异常' + (errors.length ? '：' + errors[0] : ''));
}

// ===== 场景 2：收藏在根目录（未分类） =====
{
  const store = { bgsh_uid: UID, [FAVS_KEY]: entry('/'), [FOLDERS_KEY]: ['/', '/影视资源'] };
  const { doc } = await boot(store);
  const badge = doc.getElementById('bgshThreadFavoriteFolder');
  check(!!badge && /未分类/.test(badge.textContent), '场景2：根目录显示「未分类」 —— ' + (badge ? badge.textContent : '(无)'));
  const btn = doc.getElementById('quickStarButton');
  check(!!btn && btn.textContent === '⭐ 已收藏', '场景2：侧栏按钮固定「⭐ 已收藏」 —— ' + (btn ? btn.textContent : '(无)'));
  const strip2 = doc.getElementById('bgshThreadFavoriteStrip');
  check(!!strip2 && strip2.textContent === '📦 未分类', '场景2：根目录时目录条显示「📦 未分类」 —— ' + (strip2 ? strip2.textContent : '(无)'));
}

// ===== 场景 3：没有收藏过 =====
{
  const store = { bgsh_uid: UID, [FAVS_KEY]: {}, [FOLDERS_KEY]: ['/', '/影视资源'] };
  const { doc } = await boot(store);
  check(!doc.getElementById('bgshThreadFavoriteFolder'), '场景3：未收藏时没有目录标签');
  check(!doc.getElementById('bgshThreadFavoriteStrip'), '场景3：未收藏时没有目录条');
  const btn = doc.getElementById('quickStarButton');
  check(!!btn && /收藏主题/.test(btn.textContent) && !/影视资源/.test(btn.textContent), '场景3：按钮回到「☆ 收藏主题」 —— ' + (btn ? btn.textContent : '(无)'));
}

// ===== 场景 5：在帖子页新收藏，并新建目录 =====
{
  const store = { bgsh_uid: UID, [FAVS_KEY]: {}, [FOLDERS_KEY]: ['/', '/旧目录'] };
  const { doc, errors } = await boot(store);
  const btn = doc.getElementById('quickStarButton');
  check(!!btn, '场景5：侧栏有收藏按钮');
  btn.click();
  await wait(300);
  const input = doc.getElementById('bgshNewFolderInput');
  const confirmBtn = doc.getElementById('bgshFavModalConfirm');
  check(!!input && !!confirmBtn, '场景5：弹出收藏目录弹窗');
  if (input && confirmBtn) {
    input.value = '精选合集';
    confirmBtn.click();
    // toast 是排队逐个播的，收藏前可能还有一条别的提示占着队首 —— 轮询等它露出来
    for (let i = 0; i < 40; i++) {
      const seen = [...doc.querySelectorAll('.bgsh-toast')].some(t => /已收藏/.test(t.textContent));
      if (seen) break;
      await wait(200);
    }
    const badge = doc.getElementById('bgshThreadFavoriteFolder');
    check(!!badge && /精选合集/.test(badge.textContent), '场景5：收藏后标签显示新目录 —— ' + (badge ? badge.textContent : '(无)'));
    check(btn.textContent === '⭐ 已收藏', '场景5：收藏后按钮固定「⭐ 已收藏」 —— ' + JSON.stringify(btn.textContent));
    const strip5 = doc.getElementById('bgshThreadFavoriteStrip');
    check(!!strip5 && strip5.textContent === '📁 精选合集', '场景5：收藏后目录条显示新目录 —— ' + (strip5 ? strip5.textContent : '(无)'));
    const f = store[FAVS_KEY] && store[FAVS_KEY]['998877'];
    check(!!f && f.folder === '/精选合集' && String(f.tid) === TID, '场景5：存储里 folder=/精选合集，tid 正确 —— ' + JSON.stringify(f && { tid: f.tid, folder: f.folder }));
    check(Array.isArray(store[FOLDERS_KEY]) && store[FOLDERS_KEY].includes('/精选合集'), '场景5：新目录写入目录列表');
    const toasts = [...doc.querySelectorAll('.bgsh-toast')].map(t => t.textContent.replace(/\s+/g, ' ').trim());
    const favToast = toasts.find(t => /已收藏/.test(t)) || '';
    check(/精选合集/.test(favToast), '场景5：toast 报出目录名 —— ' + JSON.stringify(toasts.join(' | ')));
  }
  check(errors.length === 0, '场景5：无运行时异常' + (errors.length ? '：' + errors[0] : ''));
}

// ===== 场景 6：超长目录名 —— 按钮仍是短文案，完整名在 title 里 =====
{
  const longName = '这是一个特别特别长的目录名字用来测试省略号';
  const store = { bgsh_uid: UID, [FAVS_KEY]: entry('/' + longName), [FOLDERS_KEY]: ['/', '/' + longName] };
  const { doc, errors } = await boot(store);
  const btn = doc.getElementById('quickStarButton');
  check(!!btn && btn.textContent === '⭐ 已收藏', '场景6：按钮文案固定「⭐ 已收藏」');
  check(!!btn && btn.title.includes(longName) && /取消收藏/.test(btn.title), '场景6：完整目录名在 title 里');
  check(!!btn && !btn.style.width && !btn.style.maxWidth, '场景6：不放开宽度（超长由 CSS 省略号处理）');
  const strip6 = doc.getElementById('bgshThreadFavoriteStrip');
  check(!!strip6 && strip6.textContent === '📁 ' + longName, '场景6：目录条写完整目录名（由 CSS 省略号截断）');
  check(!!strip6 && strip6.title.includes(longName), '场景6：目录条 title 含完整目录名');
  const badge = doc.getElementById('bgshThreadFavoriteFolder');
  check(!!badge && badge.textContent.includes(longName), '场景6：标题旁标签仍写完整目录名');
  check(errors.length === 0, '场景6：无运行时异常' + (errors.length ? '：' + errors[0] : ''));
}

// ===== 场景 7：目录条样式在 CSS 里（含移动端 88px 同宽） =====
{
  const store = { bgsh_uid: UID, [FAVS_KEY]: entry('/技术类'), [FOLDERS_KEY]: ['/', '/技术类'] };
  const { doc } = await boot(store);
  const css = [...doc.querySelectorAll('style')].map(x => x.textContent).join('\n');
  check(/\.bgsh-toolbar \.bgsh-fav-folder-strip\s*\{[^}]*width:\s*108px\s*!important/.test(css), '场景7：桌面端目录条宽 108px（!important）');
  check(/\.bgsh-toolbar \.bgsh-fav-folder-strip\s*\{[^}]*width:\s*88px\s*!important/.test(css), '场景7：移动端目录条宽 88px（!important）');
  check(/\.bgsh-fav-folder-strip:hover\s*\{[^}]*background:\s*#ffd79a\s*!important/.test(css), '场景7：悬停加深 #ffd79a');
}

console.log(fails ? `\nRESULT: ${fails} failed` : '\nRESULT: all passed');
process.exit(fails ? 1 : 0);
