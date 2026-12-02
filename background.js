'use strict';
let current=null;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function findTab(){
 const tabs=await chrome.tabs.query({url:['https://chat.deepseek.com/*','https://chat.deepseek.com/']});
 return tabs[0]||chrome.tabs.create({url:'https://chat.deepseek.com/',active:true});
}
async function dispatch(tabId,prompt,requestId){
 let last='DeepSeek tab not ready';
 for(let i=0;i<25;i++){
  if(current?.id!==requestId)return {ok:false,error:'Request cancelled.'};
  try{
   const reply=await chrome.tabs.sendMessage(tabId,{type:'DEEPSEEK_PROMPT',prompt,requestId});
   if(reply?.ok||reply?.error!=='DeepSeek composer not found. Sign in and open a chat first.')return reply;
   last=reply.error;
  }catch(e){
   last=e.message;
   // After updating the extension, an already-open DeepSeek tab may not
   // have the current content-script listener. Reattach it once per attempt.
   if(/Receiving end does not exist|Could not establish connection/i.test(last)){
    try{
     await chrome.scripting.executeScript({target:{tabId},files:['deepseek.js']});
     await delay(250);
     continue;
    }catch(injectError){last='DeepSeek tab could not be reconnected: '+injectError.message;}
   }
  }
  await delay(800);
 }
 return {ok:false,error:last};
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(!['ASK_DEEPSEEK','CANCEL_DEEPSEEK'].includes(message?.type))return false;
 if(!sender.tab?.url?.startsWith('https://reader.sparx-learning.com/')){
  respond({ok:false,error:'Only Sparx Reader may control this bridge.'});return false;
 }
 if(message.type==='CANCEL_DEEPSEEK'){
  const old=current;current=null;
  (async()=>{
   if(old?.tabId){try{await chrome.tabs.sendMessage(old.tabId,{type:'CANCEL_DEEPSEEK'});}catch{}}
   respond({ok:true});
  })();return true;
 }
 if(current){respond({ok:false,error:'A request is still active. Click Reset AI, then try again.'});return false;}
 const id=crypto.randomUUID();current={id,tabId:null};
 (async()=>{
  try{
   const tab=await findTab();
   if(current?.id!==id){respond({ok:false,error:'Request cancelled.'});return;}
   current.tabId=tab.id;
   // Bound total waiting time; no permanently stuck busy flag.
   const reply=await Promise.race([
    dispatch(tab.id,String(message.prompt||''),id),
    delay(95000).then(()=>({ok:false,error:'DeepSeek timed out after 95 seconds. Click Reset AI to retry.'}))
   ]);
   respond(current?.id===id?reply:{ok:false,error:'Request cancelled.'});
  }catch(e){respond({ok:false,error:String(e.message||e)});}
  finally{if(current?.id===id)current=null;}
 })();
 return true;
});
