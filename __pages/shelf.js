const search=document.querySelector('input[type="search"]');
const filters=document.querySelectorAll('[data-filter]');
const books=document.querySelectorAll('.book-item');
let category='all';

function filterBooks() {
  const query=search.value.trim().toLowerCase();
  let count=0;
  for(const link of books) {
    const matches=category==='all' || link.dataset.category===category;
    link.hidden=!matches || !(link.textContent+' '+link.title).toLowerCase().includes(query);
    if(!link.hidden) count++;
  }
  document.querySelector('#count').textContent=count+' 本';
  document.querySelector('#empty').hidden=count>0;
}
for(const button of filters) {
  button.onclick=()=>{
    category=button.dataset.filter;
    for(const other of filters) other.setAttribute('aria-pressed',String(other===button));
    filterBooks();
  };
}
search.addEventListener('input',filterBooks);

// pageshow also runs on back navigation when the shelf is restored from cache.
window.addEventListener('pageshow',()=>{
  filterBooks();
  for(const link of books) {
    const url=new URL(link.href);
    let chapter;
    try {chapter=localStorage.getItem('books-reader.lastChapter.'+url.searchParams.get('book'));} catch {}
    if(chapter) {
      url.searchParams.set('chapter',chapter);
      link.href=url.href;
    }
  }
});
