const nominations = await fetch(new URL('nominations.json', document.baseURI), {cache:'no-store'}).then(r => {
  if (!r.ok) throw new Error('Не удалось загрузить список номинаций');
  return r.json();
});
const GAS_URL = window.RDIS_CONFIG?.GAS_URL;
if (!GAS_URL) throw new Error('Не настроен адрес Google Apps Script');
const mainNominations = [
['01','ЛИДЕРСТВО','ЛИДЕР ГОДА','Для участника, который проявил инициативность, ответственность и лидерские качества, стал примером для команды и вдохновил окружающих на новые достижения.'],
['02','ПРОЕКТЫ','ПРОЕКТ ГОДА','Для наиболее значимого проекта, который объединил участников, предложил интересное решение и принёс заметные результаты региональному сообществу.'],
['03','КОМАНДА','КОМАНДА ГОДА','Для команды, которая продемонстрировала слаженную работу, взаимную поддержку, вовлечённость и способность достигать общих целей.'],
['04','ИНИЦИАТИВА','ИНИЦИАТИВА ГОДА','Для идеи, которая не осталась на бумаге, а превратилась в реальные действия, объединила единомышленников и дала начало позитивным изменениям.'],
['05','МЕДИА','МЕДИА ГОДА','Для наиболее результативной информационной деятельности: ярких публикаций, качественного освещения событий и продвижения ценностей детского общественного движения.'],
['06','ДОБРО','ДОБРОЕ ДЕЛО ГОДА','Для инициативы, направленной на помощь окружающим, развитие добровольчества, поддержку людей и формирование культуры взаимопомощи.'],
['07','СОТРУДНИЧЕСТВО','ПАРТНЁРСТВО ГОДА','Для наиболее эффективного взаимодействия, благодаря которому появились новые возможности, совместные проекты и значимые результаты.'],
['08','РАЗВИТИЕ','ПРОРЫВ ГОДА','Для участника или объединения, показавшего заметный рост, освоившего новые направления деятельности и достигшего качественно нового уровня работы.'],
['09','ВКЛАД','ВКЛАД В РАЗВИТИЕ РДИС','Для тех, чья системная работа, активность и вовлечённость стали важной частью развития регионального детского инициативного совета.']
];
const selected = {};
const dialog = document.querySelector('#voteDialog');
const finalDialog = document.querySelector('#finalVoteDialog');
let activeNomination = null;
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function card(item,special=false){const [num,group,title,desc]=item;return `<article class="nom-card"><div class="card-index">${num} / ${esc(group)}</div><h3>${esc(title)}</h3><p>${esc(desc)}</p>${special?`<div class="selected-label" id="selected-${num}">Пока никто не выбран</div><button class="choose-button" data-nomination="${num}"><span>✦</span> ВЫБРАТЬ УЧАСТНИКА</button>`:''}</article>`;}
document.querySelector('#mainCards').innerHTML=mainNominations.map(x=>card(x)).join('');
document.querySelector('#specialCards').innerHTML=nominations.map(n=>card([n.id,n.title.toUpperCase(),n.title,n.description],true)).join('');
function progress(){const count=Object.keys(selected).length;document.querySelector('#voteProgress').textContent=`Выбрано номинаций: ${count} из ${nominations.length}`;document.querySelector('#openFinalVote').disabled=count!==nominations.length;}
document.querySelectorAll('.choose-button').forEach(btn=>btn.addEventListener('click',()=>{
 activeNomination=nominations.find(n=>n.id===btn.dataset.nomination);
 document.querySelector('#dialogNumber').textContent=`${activeNomination.id} / СПЕЦИАЛЬНАЯ НОМИНАЦИЯ`;
 document.querySelector('#dialogTitle').textContent=activeNomination.title;
 document.querySelector('#dialogDescription').textContent=activeNomination.description;
 document.querySelector('#candidateList').innerHTML=activeNomination.candidates.map(name=>`<label class="candidate"><input type="radio" name="candidate" value="${esc(name)}" ${selected[activeNomination.id]===name?'checked':''}><span>${esc(name)}</span></label>`).join('');
 const submit=document.querySelector('#demoVote');submit.disabled=false;submit.textContent='Сохранить выбор';submit.style.cursor='pointer';submit.style.opacity='1';dialog.showModal();
}));
document.querySelector('#demoVote').addEventListener('click',()=>{
 const choice=document.querySelector('input[name="candidate"]:checked');if(!choice)return;
 selected[activeNomination.id]=choice.value;
 document.querySelector(`#selected-${activeNomination.id}`).textContent=`Выбран: ${choice.value}`;
 document.querySelector(`[data-nomination="${activeNomination.id}"]`).textContent='Изменить выбор';dialog.close();progress();
});
document.querySelector('#openFinalVote').addEventListener('click',()=>{if(Object.keys(selected).length===nominations.length)finalDialog.showModal();});

function postToGas(fields){
 return new Promise((resolve,reject)=>{
  const requestId=crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2);
  const frame=document.createElement('iframe');frame.name='rdis-frame-'+requestId;frame.hidden=true;frame.title='';
  const form=document.createElement('form');form.method='POST';form.action=GAS_URL;form.target=frame.name;form.hidden=true;
  const data={...fields,requestId};
  Object.entries(data).forEach(([name,value])=>{const input=document.createElement('input');input.type='hidden';input.name=name;input.value=typeof value==='string'?value:JSON.stringify(value);form.appendChild(input);});
  const cleanup=()=>{window.removeEventListener('message',onMessage);clearTimeout(timer);form.remove();frame.remove();};
  const onMessage=e=>{if(e.data?.channel!=='rdis-premia'||e.data?.requestId!==requestId)return;cleanup();e.data.data?.ok?resolve(e.data.data):reject(new Error(e.data.data?.error||'Не удалось выполнить запрос'));};
  const timer=setTimeout(()=>{cleanup();reject(new Error('Не дождались ответа Google. Проверь интернет и попробуй ещё раз.'));},25000);
  window.addEventListener('message',onMessage);document.body.append(frame,form);form.submit();
 });
}

document.querySelector('#finalVoteForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget,button=document.querySelector('#sendVoteButton'),error=document.querySelector('#finalVoteError');
 if(Object.keys(selected).length!==nominations.length){error.textContent='Выбери кандидатов во всех номинациях.';return;}
 const fd=new FormData(form);const fullName=String(fd.get('fullName')||'').trim();let telegram=String(fd.get('telegram')||'').trim();if(telegram&&!telegram.startsWith('@'))telegram='@'+telegram;
 if(fullName.length<5){error.textContent='Укажи ФИО полностью.';return;}if(!/^@[A-Za-z0-9_]{5,32}$/.test(telegram)){error.textContent='Укажи Telegram username в формате @username.';return;}
 button.disabled=true;button.textContent='Отправляем…';error.textContent='';error.style.color='';
 try{const result=await postToGas({action:'vote',vote:{fullName,telegram,votes:selected}});error.style.color='#b9efc8';error.textContent=result.message||'Голос принят! Спасибо за участие.';button.textContent='Голос принят';form.reset();}
 catch(err){error.style.color='#ffb7c1';error.textContent=err.message;button.disabled=false;button.innerHTML='Отправить голос <span>↗</span>';}
});
document.querySelector('.menu-toggle')?.addEventListener('click',()=>document.querySelector('.nav').classList.toggle('open'));
document.querySelectorAll('.nav a').forEach(a=>a.addEventListener('click',()=>document.querySelector('.nav').classList.remove('open')));
progress();
