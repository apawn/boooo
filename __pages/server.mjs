import http from 'node:http';
import {createGitSync} from './git-sync.mjs';
import {serveDictionary} from './dictionary/service.mjs';
import {serveSource} from './dictionary/sources.mjs';
import {serveRoots} from './dictionary/roots.mjs';
import {createWordbookStore} from './dictionary/wordbook-store.mjs';
import { mandarinVoices } from './speech/voices.mjs';
import { serveSpeech, warmSpeech, closeSpeech } from './speech/engine.mjs';
import { tocLabels, chapterLabel } from './labels.mjs';
import { chapterOutline, headingLabels } from './chapter-outline.mjs';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import sanitize from 'sanitize-html';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const port = Number(process.env.PORT || 4317);
const md = new MarkdownIt({html: true, linkify: false}).use(chapterOutline);
const escape = md.utils.escapeHtml;
const titles = {
  '国家为什么会失败（英汉短段对照版）': ['国家为什么会失败','英汉对照版','nations','terracotta'],
  '自由的窄廊（英汉对照版）': ['自由的窄廊','英汉对照版','corridor','olive'],
  '临终前最后悔的五件事（英汉对照版）': ['临终前最后悔的五件事','英汉对照版','regrets','ochre'],
  '爱这个世界': ['爱这个世界','阿伦特与布鲁希尔书信集','letters','plum'],
  'Why Nations Fail (English)': ['Why Nations Fail','英文版','nations','slate'],
  '国家为什么会失败（中文版）': ['国家为什么会失败','中文版','nations','ochre'],
  '九种转换（中文版）': ['九种转换','中文版 · 价格行为交易','corridor','olive'],
  'Nine Transitions（英文版）': ['Nine Transitions','英文版 · 价格行为交易','corridor','slate'],
  '法兰西第一女杰：罗兰夫人传': ['法兰西第一女杰：罗兰夫人传','郭继兰译 · 扫描版文字识别','letters','terracotta'],
  '日瓦戈医生（上下册）': ['日瓦戈医生','上下册 · 白春仁、顾亚铃译','letters','plum'],
  '介绍我自己的思想': ['介绍我自己的思想','胡适','letters','ochre'],
  '免疫功能90天复原方案': ['免疫功能90天复原方案','苏珊·布卢姆、米歇尔·本德','regrets','olive'],
  '免疫革命': ['免疫革命','汤姆·奥布赖恩','regrets','slate'],
  '命运：文在寅自传': ['命运：文在寅自传','文在寅 · 中文版','letters','slate'],
  '富兰克林自传': ['富兰克林自传','本杰明·富兰克林 · 唐长孺译','letters','ochre'],
  '鸢回头': ['鸢回头','刀尔登 · 散文集','letters','olive'],
  '旧山河': ['旧山河','刀尔登 · 历史随笔','letters','terracotta'],
};
const files = await readdir(root,{withFileTypes:true});
const books = new Map();
for (const entry of files.filter(d=>d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('_'))) {
  const dir = path.join(root,entry.name);
  const chapters = (await readdir(dir,{withFileTypes:true})).filter(f=>f.isFile() && f.name.endsWith('.md')).map(f=>f.name).sort();
  if (!chapters.length) continue;
  const [title, edition, motif, color] = titles[entry.name] || [entry.name,'','letters','olive'];
  const items = chapters.map(file => {
    const label = file.replace(/^[\d]+[a-z]?-/, '').replace(/\.md$/, '');
    const chapter = /^(?:第(\d+)章-|Chapter-(\d+)-)(.+)$/.exec(label);
    return {file, name:chapter ? chapter[3].replaceAll('-',' ') : label.replaceAll('-',' '), number:chapter ? String(Number(chapter[1]||chapter[2])).padStart(2,'0') : ''};
  }).filter(c=>!/^00-/.test(c.file));
  if (items.length) books.set(entry.name, {id:entry.name,dir,title,edition,motif,color,items,contents:chapters.find(c=>c.startsWith('00-'))});
}
const order=[...new Set([...Object.keys(titles),...books.keys()])].filter(k=>books.has(k));
const shelfCategories = [
  {id:'history', title:'历史与社会', books:['国家为什么会失败（英汉短段对照版）','自由的窄廊（英汉对照版）','Why Nations Fail (English)','国家为什么会失败（中文版）','旧山河']},
  {id:'literature', title:'文学与传记', books:['爱这个世界','法兰西第一女杰：罗兰夫人传','日瓦戈医生（上下册）','命运：文在寅自传','富兰克林自传']},
  {id:'thought', title:'思想与人生', books:['临终前最后悔的五件事（英汉对照版）','介绍我自己的思想','鸢回头']},
  {id:'trading', title:'交易与投资', books:['九种转换（中文版）','Nine Transitions（英文版）']},
  {id:'health', title:'健康与医学', books:['免疫功能90天复原方案','免疫革命']},
];
const categorizedBooks = new Set(shelfCategories.flatMap(category=>category.books));
shelfCategories.push({id:'other',title:'其他',books:order.filter(id=>!categorizedBooks.has(id))});
const wordbookStore=createWordbookStore(books,{isLocked:()=>gitSync.running});
await wordbookStore.initialize();
const gitSync=createGitSync(root,{beforeSync:()=>wordbookStore.drain()});
const englishTitles = {nations:'Why Nations Fail', corridor:'The Narrow Corridor', regrets:'The Top Five Regrets of the Dying', letters:'Within Four Walls'};
const importedEnglishTitles = {
  '鸢回头':'',
  '旧山河':'',
  '九种转换（中文版）':'Nine Transitions',
  'Nine Transitions（英文版）':'Nine Transitions',
  '法兰西第一女杰：罗兰夫人传':'',
  '日瓦戈医生（上下册）':'Doctor Zhivago',
  '介绍我自己的思想':'',
  '免疫功能90天复原方案':'',
  '免疫革命':'',
  '命运：文在寅自传':'',
  '富兰克林自传':'The Autobiography of Benjamin Franklin',
};
const themeLabels = new Map();
for (const b of books.values()) {
  if (b.edition === '英汉对照版' && b.contents) {
    themeLabels.set(b.motif, tocLabels(await readFile(path.join(b.dir,b.contents),'utf8')));
  }
}
function subtitle(text) { return text ? '<small class="nav-english" lang="en">'+escape(text)+'</small>' : ''; }
function url(book,chapter) {
  return '/?'+new URLSearchParams({book:book.id,chapter:chapter.file}).toString();
}
function asset(book,rel) {
  return '/media/'+[book.id,...rel.split('/')].map(encodeURIComponent).join('/');
}
const symbols={
  shelf:'<path d="M3 5h4v14H3zM10 4h3v15h-3zM15 6l3-1 4 13-3 1z"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-11-3 3 3 3"/>',
  book:'<path d="M12 6c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v13"/>',
  previous:'<path d="m14 6-6 6 6 6"/>',next:'<path d="m10 6 6 6-6 6"/>',
};
function icon(name){return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">'+symbols[name]+'</svg>';}
const patterns={
  nations:'<path d="M1 48 18 28l8 9 10-15 18 23M-4 48l21-8 15 7 22-9M6 51l14-6 18 6 16-7"/>',
  corridor:'<path d="M5 55V32a19 19 0 0 1 38 0v23M11 55V32a13 13 0 0 1 26 0v23M17 55V32a7 7 0 0 1 14 0v23"/>',
  regrets:'<path d="M5 44q9-4 19 0t19 0M11 49q7-3 13 0t13 0M15 39a9 9 0 0 1 18 0M24 24v-4m-12 9-3-3m27 3 3-3"/>',
  letters:'<path d="M24 51V23m0 19q-11 0-12-10 9 0 12 10Zm0-6q10-1 12-11-11 2-12 11Zm0-5q-6-5-4-13 6 5 4 13Z"/>'
};
async function cover(b) {
  const first=b.items[0];
  if (/封面|front.matter|前置页/i.test(first.name)) {
    const source=await readFile(path.join(b.dir,first.file),'utf8');
    const image=source.match(/images\/[\w.\/-]+\.(?:jpe?g|png|webp)/i)?.[0];
    if(image) return `<img class="cover" alt="" loading="lazy" src="${escape(asset(b,image))}">`;
  }
  return `<span aria-hidden="true" class="cover jacket ${b.color}"><span>${escape(b.title)}</span><svg viewBox="0 0 48 60">${patterns[b.motif]}</svg></span>`;
}
function start(b){return b.items.find(c=>/Preface|序言/.test(c.name)) || b.items[0];}
function chapterBody(source,b,c) {
  const cleaned=source.replace(/^# (.+)$/m,(line,txt)=>{
    const parts=txt.split(' · ');
    if(parts.length!==2) return line;
    return '<header class="chapter-heading"><h1>'+escape(parts[1])+'</h1><p class="en-title" lang="en">'+escape(parts[0])+'</p></header>';
  });
  function transform(tag,attrs) {
    const key=tag==='img'?'src':'href';
    const value=attrs[key] || '';
    if (value && !value.startsWith('#') && !/^[\w+.-]+:/.test(value)) {
      try {
        const [raw,anchor]=value.split('#');
        const rel=path.posix.normalize(decodeURIComponent(raw));
        const target=b.items.find(v=>v.file===rel);
        if (tag==='a' && target) attrs[key]=url(b,target)+(anchor?'#'+anchor:'');
        else if(tag==='a' && rel===b.contents) attrs[key]='#chapters';
        else if(rel.startsWith('images/')) attrs[key]=asset(b,rel);
      } catch { delete attrs[key]; }
    }
    if(tag==='img') attrs.loading='lazy';
    return {tagName:tag,attribs:attrs};
  }
  return sanitize(md.render(cleaned),{allowedTags:[...sanitize.defaults.allowedTags,'img','header','h1','sup','sub','figure','figcaption','details','summary'],allowedAttributes:{'*':['id','lang'],a:['href','name','title'],img:['src','alt','title','loading'],header:['class'],p:['class'],td:['colspan','rowspan'],th:['colspan','rowspan','scope']},transformTags:{a:transform,img:transform}});
}
const typeControls='<div class="type-controls" aria-label="阅读显示"><button type="button" id="smaller" aria-label="减小字号" title="减小字号">A<span>−</span></button><button type="button" id="larger" aria-label="增大字号" title="增大字号">A<span>+</span></button></div>';
async function renderShelf() {
  const filters=[], groups=[];
  for(const category of shelfCategories) {
    const ids=order.filter(id=>category.books.includes(id));
    if(!ids.length) continue;
    filters.push(`<button data-filter="${category.id}" aria-pressed="false">${escape(category.title)}</button>`);
    const items=await Promise.all(ids.map(async id=>{
      const book=books.get(id);
      const english=importedEnglishTitles[id] ?? englishTitles[book.motif];
      return `<a class="book-item" data-category="${category.id}" href="${escape(url(book,start(book)))}" title="${escape(english || book.title)}">
        ${await cover(book)}
        <strong>${escape(book.title)}</strong>
        <small>${escape(book.edition)}</small>
      </a>`;
    }));
    groups.push(items.join(''));
  }
  return `<!doctype html><html lang="zh-CN"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>藏书架</title><link rel="stylesheet" href="/shelf.css">
    <script type="module" src="/shelf.js"></script><script type="module" src="/git-sync.js"></script>
  </head><body>
    <header><h1>${icon('shelf')}藏书架</h1><span id="count" role="status">${order.length} 本</span>
      <label><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <input type="search" placeholder="搜索书名、作者" aria-label="搜索书籍"></label>
      <footer class="sync-footer"><button id="sync-status-button" type="button" aria-label="刷新 Git 状态" aria-controls="sync-details" aria-expanded="false" title="刷新 Git 状态"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4v6h-6M20 10a8 8 0 1 0 0 5"/></svg></button><button id="sync-button" aria-label="Sync 同步" type="button" title="提交所有本地修改、rebase 并推送"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M18 18a8 8 0 0 1-14-6"/></svg></button><div class="sync-info"><p id="sync-status" role="status" aria-live="polite">尚未同步</p><div id="sync-details" aria-label="Git 状态与同步详情" hidden></div></div></footer>
    </header>
    <nav aria-label="书籍分类"><button data-filter="all" aria-pressed="true">全部</button>${filters.join('')}</nav>
    <main id="book-list">${groups.join('')}</main><p id="empty" hidden>没有找到匹配的书籍</p>
  </body></html>`;
}

async function render(b,c) {
  const i=b.items.indexOf(c);
  const sources=await Promise.all(b.items.map(x=>readFile(path.join(b.dir,x.file),'utf8')));
  const chapters=b.items.map((x,j)=>{
    const [name,en]=chapterLabel(x,themeLabels.get(b.motif));
    const env={};
    md.parse(sources[j],env);
    const headings=env.headings;
    const listId='chapter-sections-'+j;
    const links=headings.map(h=>{
      const [title,english]=headingLabels(h.text);
      return '<a class="subchapter-item" data-level="'+h.level+'" href="'+escape(url(b,x)+'#'+h.id)+'">'+escape(title)+subtitle(english)+'</a>';
    }).join('');
    return '<div class="chapter-group"><div class="chapter-row"><a class="chapter-item" '+(j===i?'aria-current="page" ':'')+'href="'+escape(url(b,x))+'"><span class="num">'+(x.number||'·')+'</span><span>'+escape(name)+subtitle(en)+'</span></a>'+
      (headings.length?'<button class="chapter-toggle" type="button" aria-label="'+escape(name)+'的子标题" aria-controls="'+listId+'" aria-expanded="true" title="展开或收起子标题">'+icon('next')+'</button>':'')+'</div>'+
      (headings.length?'<div class="chapter-sections" id="'+listId+'">'+links+'</div>':'')+'</div>';
  }).join('');
  const paging=[[-1,'上一章','previous'],[1,'下一章','next']].map(([d,label,arrow])=>b.items[i+d]?'<a href="'+escape(url(b,b.items[i+d]))+'">'+(d<0?icon(arrow):'')+label+(d>0?icon(arrow):'')+'</a>':'<span></span>').join('');
  const body=chapterBody(sources[i],b,c);
  const [chapterName]=chapterLabel(c,themeLabels.get(b.motif));
  const currentChapter=(c.number?'第'+Number(c.number)+'章 ':'')+chapterName;
  return `<!doctype html><html lang="zh-CN"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escape(c.name+' · '+b.title)}</title>
    <link rel="stylesheet" href="/dictionary/saladict/bundle.css">
    <link rel="stylesheet" href="/reader.css">
    <script src="/reader.js"></script>
    <script type="module" src="/dictionary.js"></script>
  </head><body><div class="frame">
    <header class="reader-bar">
      <a class="home" href="/" title="返回书架">${icon('shelf')}书架</a>
      <button id="contents-toggle" aria-controls="chapters" title="收起目录">${icon('panel')}</button>
      <div class="crumb"><strong class="crumb-book">${escape(b.title)}</strong>
        <span class="current-chapter" aria-label="当前章节">${escape(currentChapter)}</span></div>
      <div class="reader-tools">
        ${typeControls}
        <div class="reader-modes" role="group" aria-label="阅读模式">
          <button data-mode="clean">纯净</button><button data-mode="background">背景</button>
        </div>
      </div>
    </header>
    <aside id="chapters"><header class="side-head">Contents</header>
      <nav id="chapter-list" aria-label="章节目录">${chapters}</nav>
    </aside>
    <main id="reader"><div class="scroll" id="scroll" tabindex="-1">
      <article class="${b.edition==='英汉对照版'?'parallel':''}">${body}<nav class="paging" aria-label="翻章">${paging}</nav></article>
    </div></main>
  </div></body></html>`;
}
const staticFiles={'/shelf.js':'text/javascript; charset=utf-8','/shelf.css':'text/css; charset=utf-8','/selection-toolbar.js':'text/javascript; charset=utf-8','/git-sync.js':'text/javascript; charset=utf-8','/dictionary/saladict/bundle.js':'text/javascript; charset=utf-8','/dictionary/saladict/bundle.css':'text/css; charset=utf-8','/dictionary.js':'text/javascript; charset=utf-8','/dictionary/word.js':'text/javascript; charset=utf-8','/assets/moonlit-waterfall.png':'image/png','/reading-text.js':'text/javascript; charset=utf-8','/reading-line.js':'text/javascript; charset=utf-8','/read-aloud.js':'text/javascript; charset=utf-8','/reader.js':'text/javascript; charset=utf-8','/reader.css':'text/css; charset=utf-8'};
const mediaTypes={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.gif':'image/gif','.webp':'image/webp'};
const server=http.createServer(async(req,res)=>{
  try {
    if(req.url==='/git-sync' || req.url==='/git-status'){await gitSync.serve(req,res);return;}
    if(['/wordbook','/highlights','/reading-position'].includes(req.url?.split('?')[0]) && gitSync.running){res.writeHead(409,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({error:'正在同步，请完成后再保存书籍数据'}));return;}
    if(req.url==='/speech') { await serveSpeech(req,res); return; }
    if(['/wordbook','/highlights','/reading-position'].includes(req.url?.split('?')[0])) {await wordbookStore.serve(req,res,new URL(req.url,'http://localhost'));return;}
    if(req.method!=='GET' && req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
    const u=new URL(req.url,'http://localhost');
    res.setHeader('X-Content-Type-Options','nosniff');
    if(['/dictionary/roots','/dictionary/root-doc','/dictionary/root-asset'].includes(u.pathname)){await serveRoots(u,res);return;}
    if(u.pathname==='/dictionary/source' || u.pathname==='/dictionary/media'){await serveSource(u,res);return;}
    if(u.pathname==='/dictionary'){await serveDictionary(u,res);return;}
    const preview=/^\/voice-preview\/([a-z]+)\.wav$/.exec(u.pathname);
    if(preview && mandarinVoices.has(preview[1])){
      const audio=await readFile(path.join(here,'speech/previews',preview[1]+'.wav'));
      res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':audio.length,'Cache-Control':'no-cache'}).end(audio);return;
    }
    if(u.pathname in staticFiles){res.writeHead(200,{'Content-Type':staticFiles[u.pathname]});res.end(await readFile(path.join(here,u.pathname.slice(1))));return;}
    if(u.pathname.startsWith('/media/')){
      const parts=u.pathname.slice(7).split('/').map(decodeURIComponent);
      const b=books.get(parts.shift());
      if(b && parts[0]==='images' && parts.every(p=>p && p!=='.' && p!=='..' && !p.includes('/') && !p.includes('\\'))){
        const p=await realpath(path.join(b.dir,...parts));const type=mediaTypes[path.extname(p).toLowerCase()];
        if(p.startsWith(b.dir+path.sep+'images'+path.sep) && type && (await stat(p)).isFile()){
          res.writeHead(200,{'Content-Type':type});if(req.method==='HEAD')res.end();else createReadStream(p).on('error',()=>res.destroy()).pipe(res);return;
        }
      }
    }else if(u.pathname==='/'){
      if(!u.searchParams.has('book')){
        const shelf=await renderShelf();
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}).end(shelf);
        return;
      }
      const b=books.get(u.searchParams.get('book'));
      const c=b && (u.searchParams.has('chapter')?b.items.find(c=>c.file===u.searchParams.get('chapter')):start(b));
      if(c){const page=await render(b,c);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}).end(page);return;}
    }
    res.writeHead(404).end('Not found');
  }catch(e){if(e.code!=='ENOENT')console.error(e);res.writeHead(e.code==='ENOENT'?404:500).end();}
}).listen(port,'127.0.0.1',()=>{console.log('Reader: http://127.0.0.1:'+port);warmSpeech();});

for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{
  closeSpeech();
  server.close(()=>process.exit(0));
  setTimeout(()=>process.exit(0),3000).unref();
});
