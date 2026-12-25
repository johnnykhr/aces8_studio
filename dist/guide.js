const compact=matchMedia('(max-width:960px)')
const foldButton=document.getElementById('fold'),tour=document.getElementById('walk')
function syncMenu(){
 const folded=!compact.matches&&localStorage.studioFold==='1'
 document.body.classList.toggle('folded',folded)
 foldButton.setAttribute('aria-expanded',String(!folded))
 foldButton.title=folded?'Expand menu':'Collapse menu'
 foldButton.setAttribute('aria-label',foldButton.title)
 foldButton.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="4"/><path d="M9 4v16m7-11-3 3 3 3"/></svg>'
 closeMenu()
}
function toggleMenu(){localStorage.studioFold=document.body.classList.contains('folded')?'0':'1';syncMenu()}
function openMenu(){
 nav.classList.add('open')
 document.querySelector('header .mobile').setAttribute('aria-expanded','true')
 nav.querySelector('.mobile').focus()
}
function closeMenu(){
 nav.classList.remove('open')
 document.querySelector('header .mobile').setAttribute('aria-expanded','false')
}
compact.addEventListener('change',syncMenu)
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&nav.classList.contains('open')){closeMenu();document.querySelector('header .mobile').focus()}
})
const steps=[
 ['Overview','Read your dashboard','Switch between planned posts for the next seven days and views for posts published in the last seven days. Select a status card to see the matching posts.','.chart'],
 ['Content','Create your first post','Choose New post, enter a title and select Instagram, Facebook or YouTube. Add a caption and hashtags. Open Customize by channel for individual captions or a YouTube title. Save as Draft.','#view .primary'],
 ['Media library','Link your media','Paste a Google Drive link in the post editor and choose a cover. Open the post here to access the linked file. Studio stores links and does not upload or sync your videos.','#view h1'],
 ['Campaigns','Group related posts','Give related posts the same campaign name in the editor. They appear together here. Posts without a campaign appear under Unassigned.','#view h1'],
 ['Tasks','Track production','Click Add task to record work such as editing a reel or checking its cover. Tick the box when finished. The × removes a task.','.box'],
 ['Content','Review and approve','Edit a draft, choose In review and save. Filter by In review, open a post and select Approve when ready. Approval only changes the status in Studio.','#filter'],
 ['Calendar','Choose a date','Select a day number to create a post for that date in Malaysia time. Select a post to edit its time. Undated drafts appear below the calendar.','.cal'],
 ['Settings','Schedule on each platform','Open a post, copy its caption and use the Meta Business Suite or YouTube Studio link to schedule it. Confirm there first, then mark it Scheduled here. Once live, add its published link and mark it Published.','#view .box:last-child'],
 ['Analytics','Record your results','Open a published post and add its views, shares, watch time, retention, completion and new followers. Save a snapshot each time you check. Totals use the latest entry for each post.','#view .box'],
 ['Settings','Keep a copy of your work','Data stays in this browser. Use Export JSON to download a backup. Read the expandable guide here anytime, or select Take tour in the top bar to replay these steps.','#view .box']
]
let stepIndex=0,origin
function startTour(){
 origin={page,y:scrollY}
 localStorage.studioGuideSeen='1'
 tour.showModal()
 showStep(0)
}
function showStep(n){
 if(n===steps.length)return finishTour()
 stepIndex=n
 const [section,title,body,target]=steps[n]
 go(section)
 const el=document.querySelector(target)||view.querySelector('h1')
 el.classList.add('spotlight')
 tour.innerHTML=`<div class="row between"><small>${n+1} of ${steps.length} · ${section}</small><button onclick="finishTour()" aria-label="Exit tour">✕</button></div><progress max="${steps.length}" value="${n+1}"></progress><h2 id=walkTitle tabindex="-1">${title}</h2><p id=walkText>${body}</p><div class="actions"><button onclick="finishTour()">Skip tour</button><div class=grow></div>${n?'<button class=line onclick="showStep(stepIndex-1)">Back</button>':''}<button class=primary onclick="showStep(stepIndex+1)">${n===steps.length-1?'Finish':'Next'}</button></div>`
 tour.querySelector('h2').focus({preventScroll:true})
 tour.scrollTop=0
 const rect=el.getBoundingClientRect()
 if(rect.bottom>tour.getBoundingClientRect().top-18)window.scrollBy(0,Math.max(0,rect.top-28))
}
function finishTour(){tour.close();go(origin.page);scrollTo(0,origin.y);document.getElementById('guide').focus({preventScroll:true})}
tour.oncancel=e=>{e.preventDefault();finishTour()}
tour.onkeydown=e=>{
 if(e.key==='ArrowRight')showStep(stepIndex+1)
 if(e.key==='ArrowLeft'&&stepIndex)showStep(stepIndex-1)
}
