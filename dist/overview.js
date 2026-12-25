let metric=''
function chart(){
 const views=metric==='views',dates=Array.from({length:7},(_,i)=>day(views?i-6:i))
 const vals=dates.map(d=>db.posts.filter(p=>p.date?.startsWith(d)).reduce((n,p)=>n+(views?(p.status==='Published'?Number(p.history?.at(-1)?.views||0):0):1),0))
 let step=Math.max(1,Math.ceil(Math.max(...vals)/4)),total=vals.reduce((a,b)=>a+b,0)
 return `<div class="row between"><div><h2>${views?'Video views':'Content calendar'}</h2><p>${total.toLocaleString('en-US')} ${views?'recorded views by publication date · Last 7 days':'posts planned · Next 7 days'}</p></div><select aria-label="Chart metric" onchange="metric=this.value;this.closest('.chart').innerHTML=chart()"><option value="views" ${views?'selected':''}>Views</option><option value="posts" ${!views?'selected':''}>Planned posts</option></select></div><div class=plot>${[0,1,2,3,4].map(i=>`<div class=tick style="bottom:${i*25}%"><small>${i*step>=1000?+(i*step/1000).toFixed(1)+'k':i*step}</small></div>`).join('')}${dates.map((d,i)=>{let h=vals[i]/step*25;return `<div class=column tabindex=0 aria-label="${d}, ${vals[i]} ${views?'views':'posts'}"><div class=bar style="height:${h}%;animation-delay:${i*48}ms"></div><span style="bottom:calc(${h}% + 4px)">${vals[i].toLocaleString('en-US')}</span><small>${new Date(d+'T12:00').toLocaleDateString('en-US',{weekday:'short'})}</small></div>`}).join('')}</div>`
}
function dashboard(all,pending){
 return '<div class="box chart">'+chart()+'</div><div class=grid>'+['Scheduled','In review','Draft','Published'].map((s,i)=>`<button class=stat onclick="go('Content');document.getElementById('filter').value='${s}';filterPosts()"><span class=badge>${ic([1,13,2,5][i])}</span><strong>${all.filter(p=>p.status===s).length}</strong><b>${s}</b><small>${['Confirmed posts','Awaiting approval','In production','Live posts'][i]}</small></button>`).join('')+'</div><div class="row between section"><h2>Upcoming posts</h2><button class=link onclick="go(\'Calendar\')">View calendar '+ic(12)+'</button></div>'+cards(pending.slice(0,4))+tasks()
}
function greet(){let h=Number(now().slice(11,13));return 'Good '+(h<12?'morning':h<18?'afternoon':'evening')+', Johnny'}
function dismiss(){modal.close()}
modal.oncancel=e=>{e.preventDefault();dismiss()}
