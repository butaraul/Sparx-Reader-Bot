(()=>{
'use strict';
if(window.__sparxDeepseekInstalled)return;window.__sparxDeepseekInstalled=true;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let busy=false;
let cancelToken=0;
const visible=el=>!!el&&el.isConnected&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).display!=='none'&&el.getClientRects().length>0;
function editor(){
 const fields=[...document.querySelectorAll('textarea[placeholder*="DeepSeek"],textarea[name="search"],textarea')]
  .filter(x=>visible(x)&&!x.closest('.ds-textarea')&&!x.disabled&&!x.readOnly);
 return fields.at(-1)||null;
}
function replies(){return [...document.querySelectorAll('.ds-message')].filter(el=>!el.classList.contains('d29f3d7d')&&!el.querySelector('.fbb737a4'));}
function responseText(el){return el?[...el.querySelectorAll('.ds-markdown')].filter(n=>!n.closest('.ds-think-content')).map(n=>n.innerText||n.textContent).join('\n').trim():'';}
function lastResponse(){return responseText(replies().at(-1));}
function setText(el,text){
 const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;
 setter.call(el,text);
 el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
 el.dispatchEvent(new Event('change',{bubbles:true}));
}
function enabled(el){return visible(el)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&!el.matches('[disabled]');}
function sendButton(box){
 // DeepSeek uses div.ds-button, not necessarily a native <button>.
 const selectors=[
  'div.ds-button--primary.ds-button--filled[role="button"]',
  '[role="button"].ds-button--primary',
  'button.ds-button--primary',
  'button[type="submit"]',
  '[role="button"][aria-label*="Send" i]',
  'button[aria-label*="Send" i]',
  '[role="button"][aria-label*="发送"]',
  'button[aria-label*="发送"]'
 ];
 const all=[...new Set(selectors.flatMap(sel=>[...document.querySelectorAll(sel)]))].filter(enabled);
 if(!all.length)return null;
 const score=el=>{
  const label=(el.getAttribute('aria-label')||'').toLowerCase();
  const paths=[...el.querySelectorAll('svg path')].map(p=>p.getAttribute('d')||'');
  let n=0;
  if(/send|发送|submit/.test(label))n+=100;
  if(paths.some(d=>/^M8(?:\.|\s|,)/.test(d)))n+=70;
  if(el.classList.contains('ds-button--filled'))n+=20;
  if(el.classList.contains('ds-button--primary'))n+=20;
  if(el.closest('.ds-textarea'))n-=100;
  if(/search|think|stop|cancel/.test(label))n-=200;
  if(paths.some(d=>/^M2(?:\.|\s|,)/.test(d)))n-=90;
  const rect=el.getBoundingClientRect(),boxRect=box.getBoundingClientRect();
  if(rect.top>=boxRect.top-150&&rect.top<=boxRect.bottom+200)n+=30;
  if(rect.left>=boxRect.left-50)n+=10;
  return n;
 };
 all.sort((a,b)=>score(b)-score(a));
 return score(all[0])>0?all[0]:null;
}
async function ask(prompt,token){
 const box=editor();if(!box)return {ok:false,error:'DeepSeek composer not found. Sign in and open a chat first.'};
 const previous=lastResponse(),prevCount=replies().length;
 setText(box,prompt);
 // React may take a moment to enable the submit control after input.
 let button=null;
 for(let i=0;i<20;i++){
  if(token!==cancelToken)return {ok:false,error:'Request cancelled.'};
  button=sendButton(box);if(button)break;
  await sleep(150);
 }
 if(!button)return {ok:false,error:'DeepSeek send control not detected. Open the DeepSeek tab, check that the text appears in the message box, and try again.'};
 button.click();
 let seen=false,last='',stableSince=0;
 const start=Date.now();
 while(Date.now()-start<85000){
  if(token!==cancelToken)return {ok:false,error:'Request cancelled.'};
  await sleep(750);
  const text=lastResponse();
  const changed=text&&text!==previous;
  if(changed&&(replies().length>prevCount||Date.now()-start>1800)){
   if(text!==last){last=text;stableSince=Date.now();}
   seen=true;
  }
  const stopIcon=[...document.querySelectorAll('.ds-button--primary svg')].some(svg=>
    !!svg.querySelector('rect')||[...svg.querySelectorAll('path')].some(p=>(p.getAttribute('d')||'').startsWith('M2')));
  const loading=!!document.querySelector('.ds-loading');
  if(seen&&Date.now()-stableSince>4000&&!loading&&!stopIcon)return {ok:true,text:last};
  if(seen&&Date.now()-stableSince>14000)return {ok:true,text:last};
 }
 return {ok:false,error:seen?'DeepSeek response stalled. Click Reset AI and retry.':'DeepSeek did not reply within 85 seconds. Check the DeepSeek tab for login, limits or errors.'};
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(msg?.type==='CANCEL_DEEPSEEK'){cancelToken++;busy=false;respond({ok:true});return false;}
 if(msg?.type!=='DEEPSEEK_PROMPT')return false;
 if(busy){respond({ok:false,error:'DeepSeek is already answering.'});return false;}
 busy=true;const token=++cancelToken;
 ask(String(msg.prompt||''),token).then(respond).catch(e=>respond({ok:false,error:e.message})).finally(()=>{if(token===cancelToken)busy=false;});
 return true;
});
})();
