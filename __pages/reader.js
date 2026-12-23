(() => {
  const root = document.documentElement;
  const local = {
    get(key) { try { return localStorage.getItem('books-reader.' + key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem('books-reader.' + key, value); } catch {} }
  };
  const compact = matchMedia('(max-width:760px)');
  const initialMode = local.get('mode') || (local.get('clean')==='on' ? 'clean' : 'background');
  root.dataset.mode = initialMode==='clean' ? 'clean' : 'background';
  // Both modes inherit the reader's existing clean-mode size preference.
  const minSize=10, maxSize=27;
  const savedSize=Number(local.get('cleanSize'));
  let size=savedSize>=minSize && savedSize<=maxSize ? savedSize : 14;
  root.style.setProperty('--size',size+'px');
  document.addEventListener('DOMContentLoaded', () => {
    const article=document.querySelector('article');
    const scroller=document.querySelector('#scroll');
    const chapterList=document.querySelector('#chapter-list');
    for(const link of chapterList.querySelectorAll('a')) {
      const number=link.querySelector('.num');
      if(number?.textContent==='·') number.classList.add('placeholder');
      // The compact outline shows one line. Keep both titles available on hover.
      const label=number ? number.nextElementSibling : link;
      link.title=[...label.childNodes].map(node=>node.textContent).join(' · ');
    }
    for(const button of chapterList.querySelectorAll('.chapter-toggle')) {
      const sections=document.getElementById(button.getAttribute('aria-controls'));
      button.onclick=()=>{
        sections.hidden=!sections.hidden;
        button.setAttribute('aria-expanded',String(!sections.hidden));
      };
    }
    function updateContents() {
      const active=chapterList.querySelector('.subchapter-item[aria-current]') || chapterList.querySelector('.chapter-item[aria-current]');
      active?.scrollIntoView({block:'nearest'});
    }

    const modes=document.querySelectorAll('.reader-modes button');
    function updateAppearance() {
      for(const button of modes) button.setAttribute('aria-pressed',String(button.dataset.mode===root.dataset.mode));
    }
    function visibleLine() {
      if(!scroller.scrollTop) return null;
      const {left,width,top}=scroller.getBoundingClientRect();
      const x=left+width/2, y=top+32;
      const caret=document.caretPositionFromPoint?.(x,y);
      if(!caret) return document.caretRangeFromPoint?.(x,y);
      const range=document.createRange();
      range.setStart(caret.offsetNode,caret.offset);
      range.collapse(true);
      return range;
    }
    // Near the chapter end a shorter layout can clamp scrollTop. Keep the original
    // text anchor for a round trip until the reader scrolls to another line.
    let anchor;
    function reflow(change) {
      const offset=line=>line.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
      if(anchor?.scrollTop!==scroller.scrollTop) {
        const line=visibleLine();
        anchor=line && article.contains(line.startContainer) ? {line,top:offset(line)} : null;
      }
      change();
      if(anchor) {
        scroller.scrollTop+=offset(anchor.line)-anchor.top;
        anchor.scrollTop=scroller.scrollTop;
      }
    }
    function setMode(mode) {
      if(root.dataset.mode===mode) return;
      root.dataset.mode=mode;
      local.set('mode',mode);
      updateAppearance();
    }
    updateAppearance();
    for(const button of modes) button.onclick=()=>setMode(button.dataset.mode);
    const typeControls=document.querySelector('.type-controls');
    const emphasisOptions=[
      {key:'englishInitials',className:'emphasize-english',label:'英文词首',title:'加粗每个英文单词的首字母'},
      {key:'chineseInitials',className:'emphasize-chinese',label:'中文句首',title:'加粗每个中文句子的第一个汉字'},
    ];
    // Mark once, then toggle only CSS: text offsets for annotations stay valid.
    const wordSegments=new Intl.Segmenter('en',{granularity:'word'});
    const sentenceSegments=new Intl.Segmenter('zh',{granularity:'sentence'});
    const blocks='p,h1,h2,h3,h4,h5,h6,li,figcaption,td,th';
    for(const block of article.querySelectorAll(blocks)) {
      if(block.closest('nav,pre,code') || block.querySelector(blocks)) continue;
      const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
      const nodes=[];
      let text='';
      while(walker.nextNode()) {
        const node=walker.currentNode;
        nodes.push({node,start:text.length,end:text.length+node.length});
        text+=node.data;
      }
      const initials=[];
      for(const part of wordSegments.segment(text)) {
        if(part.isWordLike && /^\p{Script=Latin}/u.test(part.segment)) {
          const letter=part.segment.match(/^\p{Script=Latin}\p{M}*/u)[0];
          initials.push({index:part.index,length:letter.length,kind:'english'});
        }
      }
      for(const part of sentenceSegments.segment(text)) {
        const han=/\p{Script=Han}/u.exec(part.segment);
        if(han) initials.push({index:part.index+han.index,length:han[0].length,kind:'chinese'});
      }
      initials.sort((a,b)=>a.index-b.index);
      for(const {node,start,end} of nodes) {
        if(node.parentElement.closest('code,pre,button,svg')) continue;
        const marks=initials.filter(mark=>mark.index>=start && mark.index<end);
        if(!marks.length) continue;
        const fragment=document.createDocumentFragment();
        let offset=0;
        for(const mark of marks) {
          const index=mark.index-start;
          fragment.append(node.data.slice(offset,index));
          const span=document.createElement('span');
          span.className='initial-'+mark.kind;
          span.textContent=node.data.slice(index,index+mark.length);
          fragment.append(span);
          offset=index+mark.length;
        }
        fragment.append(node.data.slice(offset));
        node.replaceWith(fragment);
      }
    }
    for(const option of emphasisOptions) {
      const button=document.createElement('button');
      button.type='button';button.className='emphasis-toggle';
      button.textContent=option.label;button.title=option.title;
      button.setAttribute('aria-label',option.title);
      const apply=enabled=>{
        article.classList.toggle(option.className,enabled);
        button.setAttribute('aria-pressed',String(enabled));
      };
      apply(local.get(option.key)==='yes');
      button.onclick=()=>{
        const enabled=button.getAttribute('aria-pressed')!=='true';
        apply(enabled);local.set(option.key,enabled?'yes':'no');
      };
      typeControls.before(button);
    }
    const toggle=document.querySelector('#contents-toggle');
    const contents=document.querySelector('#chapters');
    function showContents(open) {
      contents.hidden=!open;
      toggle.title=open?'收起目录':'展开目录';
      toggle.setAttribute('aria-label',toggle.title);
      toggle.setAttribute('aria-expanded',String(open));
      if(open) updateContents();
    }
    function restoreContents() {
      showContents(!compact.matches && local.get('contents')!=='closed');
    }
    restoreContents();
    compact.addEventListener('change',restoreContents);
    toggle.onclick=()=>{
      reflow(()=>showContents(contents.hidden));
      if(!compact.matches) local.set('contents',contents.hidden?'closed':'open');
    };
    document.addEventListener('click',e=>{
      if(e.target.closest('a[href="#chapters"]')) {
        showContents(true);
      } else if(compact.matches && !toggle.contains(e.target) && (!contents.contains(e.target) || e.target.closest('a'))) {
        showContents(false);
      }
    });
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape' && compact.matches && !contents.hidden) {
        showContents(false);
        toggle.focus();
      }
    });
    const smaller = document.querySelector('#smaller'), larger = document.querySelector('#larger');
    function updateSizeButtons() {
      smaller.disabled=size===minSize;
      larger.disabled=size===maxSize;
    }
    function changeSize(direction) {
      size=Math.max(minSize,Math.min(maxSize,size+direction));
      root.style.setProperty('--size',size+'px');
      local.set('cleanSize',String(size));
      updateSizeButtons();
    }
    smaller.onclick=()=>reflow(()=>changeSize(-1));
    larger.onclick=()=>reflow(()=>changeSize(1));
    updateSizeButtons();
    const markSection=()=>{
      document.querySelectorAll('.subchapter-item').forEach(link=>{
        const active=location.hash && link.href===location.href;
        if(active)link.setAttribute('aria-current','location');
        else link.removeAttribute('aria-current');
      });
    };
    markSection();
    window.addEventListener('hashchange',markSection);
    updateContents();
    const chapterLink=document.querySelector('.chapter-item[aria-current]');
    if(scroller && chapterLink) {
      const chapterURL=new URL(chapterLink.href);
      local.set('lastChapter.'+chapterURL.searchParams.get('book'),chapterURL.searchParams.get('chapter'));
      const positionKey='position.'+JSON.stringify([chapterURL.searchParams.get('book'),chapterURL.searchParams.get('chapter')]);
      const saved=Number(local.get(positionKey));
      // Explicit word/highlight links take precedence over the last viewport position.
      let restoring=!location.hash && Number.isFinite(saved) && saved>0;
      let saveTimer;
      const save=()=>{clearTimeout(saveTimer);if(!restoring)local.set(positionKey,String(scroller.scrollTop));};
      const restore=()=>{if(restoring)scroller.scrollTo({top:saved,behavior:'instant'});};
      const release=()=>{restoring=false;};
      scroller.addEventListener('scroll',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(save,150);},{passive:true});
      // Once the reader interacts, late image/font loads must not pull them back.
      for(const event of ['pointerdown','wheel','touchstart','keydown'])document.addEventListener(event,release,{capture:true,passive:true});
      requestAnimationFrame(()=>requestAnimationFrame(restore));
      const loaded=document.readyState==='complete'?Promise.resolve():new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));
      Promise.all([loaded,document.fonts?.ready]).then(()=>requestAnimationFrame(()=>{
        restore();release();
      }));
      window.addEventListener('pagehide',save);
      document.addEventListener('visibilitychange',()=>{if(document.hidden)save();});
    }
  });
})();
