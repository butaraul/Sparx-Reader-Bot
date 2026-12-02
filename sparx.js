(()=>{
'use strict';
if(document.getElementById('sparx-ds-root'))return;
const root=document.createElement('div');root.id='sparx-ds-root';
root.innerHTML=`<div id="sparx-ds-panel"><div id="sparx-ds-head"><b>Sparx × DeepSeek</b><button id="sparx-ds-toggle">−</button></div><div id="sparx-ds-log"><div class="sparx-ds-msg ai">Reads each page at a fixed 4000 WPM. Then sends the saved story and question to your signed-in DeepSeek chat.</div></div><div id="sparx-ds-buttons"><button id="sparx-ds-read">Read Story · 4000 WPM</button><button id="sparx-ds-qa">Check Q&A</button><button id="sparx-ds-answer">Get Answer</button><button id="sparx-ds-reset">Reset AI</button><button id="sparx-ds-clear">Clear Story</button></div><div id="sparx-ds-status">Ready · DeepSeek website · no API key</div></div>`;
document.documentElement.append(root);
const $=id=>document.getElementById('sparx-ds-'+id);
// Inlined extractor: avoids a second global content script and reuses proven
// page parsing logic. The extractor provides captureNode/getQA/readAtFixedSpeed.
// Adapted from earlier Sparx Local AI Chat extraction code.
// Reader capture and question parsing are isolated from AI provider logic.
const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
const key='sparx-deepseek-story-'+(new URLSearchParams(location.search).get('id')||location.pathname);
let parts=[];
// Remember answers for the current four-question set only.
const historyKey=key+'-question-history-v1';
let answerHistory=[];
const isMissingOption=text=>/^not in (?:the )?story[.!? ]*$/i.test(norm(text));
function saveHistory(){chrome.storage.local.set({[historyKey]:answerHistory});}
const READING_WPM=4000;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let reading=false,stopReading=false;
function story(){return parts.join('\n\n');}
function store(){chrome.storage.local.set({[key]:parts});}
function status(s){const el=document.getElementById('sparx-ds-status');if(el)el.textContent=s;}
function bubble(s,who='ai'){const el=document.createElement('div');el.className='sparx-ds-msg '+who;el.textContent=s;document.getElementById('sparx-ds-log')?.append(el);el.scrollIntoView({block:'nearest'});return el;}
const STORY_SELECTORS=[
  '[data-testid*="story"]','[data-testid*="reading"]','[data-testid*="passage"]',
  '[class*="reading-content"]','[class*="story-content"]','[class*="book-content"]',
  '[class*="reader-content"]','[class*="passage"]','[class*="page-content"]',
  '[class*="read-content"]','article','[role="article"]','main','section'
];
const questionMarker=/^(?:Q(?:uestion)?\s*\d+\s*[.:)\-]|Question\s*\d+\b)/i;
const answerMarker=/^not in (?:the )?story[.!? ]*$/i;
const uiWords=/^(?:continue|next(?: page)?|back|previous|start reading|ready to answer|check answer|submit|read story|copy story|copy q&a)$/i;
const clean=t=>norm(t).replace(/^[A-E]\s*[).:\-]\s*/i,'');
function pageText(el){return norm(el?.innerText||el?.textContent||'');}
function insideExtension(el){return !el||!!el.closest('#sparx-ds-root,script,style,nav,footer,template,[aria-hidden="true"]');}
function questionScreen(){
  const nodes=[...document.querySelectorAll('button,label,[role="radio"],[role="button"],h1,h2,h3,h4,p')];
  return nodes.some(e=>!insideExtension(e)&&answerMarker.test(clean(pageText(e)))&&pageText(e).length<45);
}
function captureNode(){
  if(questionScreen())return null; // Never save answer cards as story.
  const candidates=[],seen=new Set();
  function consider(el,selectorHint=false){
    if(!el||seen.has(el)||insideExtension(el))return;
    seen.add(el);
    const text=pageText(el);
    if(text.length<65||text.length>17000||questionMarker.test(text)||
       /not in (?:the )?story/i.test(text)||
       /ready to answer/i.test(text)&&text.length<1000)return;
    const sentences=(text.match(/[.!?](?:\s|$)/g)||[]).length;
    const paragraphs=el.querySelectorAll('p').length;
    const words=text.split(/\s+/).length;
    if(words<13||sentences<1)return;
    const cls=String(el.className||'')+' '+String(el.getAttribute('data-testid')||'');
    const strong=/story|reading|passage|book|reader|read-content|page-content/i.test(cls);
    const navPenalty=(text.match(/\b(?:log in|dashboard|library|your books|next page|home|profile)\b/gi)||[]).length;
    const score=(strong?110:0)+(selectorHint?20:0)+Math.min(paragraphs,12)*8+
      Math.min(words,400)/9+Math.min(sentences,14)*3-
      Math.max(0,words-1200)/3-navPenalty*25;
    candidates.push({el,text,score});
  }
  for(const selector of STORY_SELECTORS){
    for(const el of document.querySelectorAll(selector))consider(el,true);
  }
  // For generated class names, score paragraph groups and their ancestors.
  for(const el of document.querySelectorAll('p')){
    consider(el.parentElement);consider(el.parentElement?.parentElement);
  }
  candidates.sort((a,b)=>b.score-a.score||a.text.length-b.text.length);
  return candidates[0]||null;
}
function capture(){return captureNode()?.text||'';}
function saveText(text){
  text=norm(text);
  if(text.length<65)return false;
  if(!parts.some(p=>p===text||p.includes(text))){
    parts=parts.filter(p=>!text.includes(p));parts.push(text);store();
  }
  status(`${parts.length} passage(s) saved · ${story().length} characters`);
  return true;
}
function saveStory(){
  const text=capture();
  if(!saveText(text)){
    status('Story not detected. Open the actual reading page.');
    bubble('No story passage detected. Nothing was saved.','error');
    return false;
  }
  return true;
}
function scrollerFor(el){
  for(let n=el;n&&n!==document.body;n=n.parentElement){
    const style=getComputedStyle(n);
    if(n.scrollHeight>n.clientHeight+25&&/auto|scroll/i.test(style.overflowY))return n;
  }
  return document.scrollingElement||document.documentElement;
}
async function readAtFixedSpeed(){
  if(reading)return;
  const found=captureNode();
  if(!found){saveStory();return;}
  reading=true;stopReading=false;$('read').textContent='Stop Reading';
  const initial=found.text;
  const words=initial.split(/\s+/).filter(Boolean).length;
  const durationMs=Math.max(250,words/READING_WPM*60000);
  const sc=scrollerFor(found.el);
  const from=sc.scrollTop,to=Math.max(0,sc.scrollHeight-sc.clientHeight);
  const start=performance.now();
  const seen=[initial];let milestone=0;
  try{
    while(!stopReading){
      const ratio=Math.min(1,(performance.now()-start)/durationMs);
      sc.scrollTop=from+(to-from)*ratio;
      status(`Reading · fixed 4000 WPM · ${Math.round(ratio*100)}%`);
      // Collect lazily rendered paragraphs during scrolling as well.
      if(ratio>=milestone){
        const current=capture();if(current&&!seen.includes(current))seen.push(current);
        milestone+=.25;
      }
      if(ratio>=1)break;
      await wait(80);
    }
    const last=capture();if(last&&!seen.includes(last))seen.push(last);
    let saved=0;
    for(const passage of seen){if(saveText(passage))saved++;}
    if(saved)bubble(`Saved ${seen.length} captured view(s), ${story().length} characters total.\nPreview: ${initial.slice(0,200)}…`);
    else bubble('Reading completed but no passage could be saved.','error');
  }finally{reading=false;$('read').textContent='Read Story · 4000 WPM';}
}
function getQA(){
  const leaves=[];const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let node,count=0;
  while((node=walker.nextNode())&&count++<16000){
    const el=node.parentElement;
    if(insideExtension(el))continue;
    const t=clean(node.nodeValue);
    if(t&&t.length<=450)leaves.push({text:t,el,node});
  }
  const questions=[];
  for(const x of leaves){
    if(!questionMarker.test(x.text))continue;
    let t=x.text;
    if(t.length<18){
      for(const e of [x.el.parentElement,x.el.parentElement?.parentElement]){
        const combined=pageText(e);
        if(questionMarker.test(combined)&&combined.length>=18&&combined.length<450){t=combined;break;}
      }
    }
    if(t.length>=18&&t.length<450)questions.push({...x,text:t});
  }
  if(!questions.length){
    for(const el of document.querySelectorAll('h1,h2,h3,h4,[class*="question"],[data-testid*="question"]')){
      if(insideExtension(el))continue;
      const t=pageText(el);
      if(t.length>=18&&t.length<450&&(questionMarker.test(t)||t.includes('?')))
        questions.push({text:t,el,node:el});
    }
  }
  if(!questions.length)return null;
  const anchors=leaves.filter(x=>answerMarker.test(x.text));
  const qFor=anchor=>{
    const before=questions.filter(q=>q.el===anchor.el||!!(q.el.compareDocumentPosition(anchor.el)&Node.DOCUMENT_POSITION_FOLLOWING));
    return before.at(-1)||questions.at(-1);
  };
  const valid=arr=>arr.length===5&&answerMarker.test(arr[0])&&
    arr.every(t=>t.length>=2&&t.length<=230)&&new Set(arr.map(t=>t.toLowerCase())).size===5;
  for(const anchor of anchors){
    const q=qFor(anchor);
    for(let e=anchor.el,depth=0;e&&e!==document.body&&depth<12;e=e.parentElement,depth++){
      const children=[...e.children];
      const groups=[children];
      if(children.length<=6)groups.push(children.flatMap(c=>[...c.children]));
      for(const group of groups){
        const options=group.map(el=>clean(pageText(el)));
        if(valid(options))return {question:q.text,options};
      }
    }
    // Fallback for deeply nested 3+2 cards: read text leaves in DOM order.
    const ix=leaves.indexOf(anchor);const following=[anchor.text];
    for(let i=ix+1;i<leaves.length&&i<ix+75&&following.length<5;i++){
      const x=leaves[i],t=x.text;
      if(questionMarker.test(t))break;
      if(t.length<2||t.length>220||uiWords.test(t)||following.some(v=>v.toLowerCase()===t.toLowerCase()))continue;
      following.push(t);
    }
    if(valid(following))return {question:q.text,options:following};
  }
  // Never invent five options when the answer cards are missing.
  return {question:questions.at(-1).text,options:[]};
}

let active=false;
let generation=0;
chrome.storage.local.get([key,historyKey],items=>{
 parts=Array.isArray(items[key])?items[key]:[];
 answerHistory=Array.isArray(items[historyKey])?items[historyKey].filter(x=>x&&typeof x.question==='string'&&typeof x.choice==='string').slice(-4):[];
 status(`${parts.length} saved reading page(s)`);
});
$('read').onclick=async()=>{
 if(reading){stopReading=true;return;}
 const btn=$('read');btn.textContent='Stop Reading';
 try{await readAtFixedSpeed();}catch(e){bubble('Reading error: '+e.message,'error');}
 finally{btn.textContent='Read Story · 4000 WPM';}
};
$('qa').onclick=()=>{const qa=getQA();bubble(qa?`Question: ${qa.question}\n${qa.options.map((x,i)=>`${'ABCDE'[i]}) ${x}`).join('\n')}`:'Could not detect a question. Open the question screen.',qa?'ai':'error');};
$('reset').onclick=async()=>{
 generation++;active=false;$('answer').disabled=false;
 status('Resetting DeepSeek request…');
 try{await chrome.runtime.sendMessage({type:'CANCEL_DEEPSEEK'});status('AI reset · ready');bubble('Request reset. You can try Get Answer again.');}
 catch(e){status('Reset failed: '+e.message);}
};
$('clear').onclick=()=>{parts=[];answerHistory=[];store();saveHistory();status('Saved story and question history cleared');bubble('Story and question history cleared.');};
$('toggle').onclick=()=>{$('panel').classList.toggle('collapsed');$('toggle').textContent=$('panel').classList.contains('collapsed')?'+':'−';};
$('answer').onclick=async()=>{
 if(active)return;
 const qa=getQA();if(!qa||qa.options.length!==5){bubble('Could not read all five choices. Use Check Q&A to inspect what was captured.','error');return;}
 if(story().length<80){bubble('No story saved. Read each story page first.','error');return;}
 active=true;const myGeneration=++generation;$('answer').disabled=true;
 const btn=bubble('Sending to DeepSeek…');
 // Keep answers scoped to a single set of four questions, not the whole book.
 // Re-answering the same question replaces its old result.
 const earlier=answerHistory.filter(h=>h.question!==qa.question);
 if(earlier.length>=4){answerHistory=[];saveHistory();}
 const previous=answerHistory.filter(h=>h.question!==qa.question);
 const alreadyMissing=previous.find(h=>isMissingOption(h.choice));
 const historyNote=previous.length?`PREVIOUS ANSWERS IN THIS FOUR-QUESTION SET:\n${previous.map(h=>`Question: ${h.question}\nChosen answer: ${h.choice}`).join('\n')}\n`:'No previous questions answered in this set.';
 const prompt=`You are answering a reading comprehension question. Read the COMPLETE story carefully. Understand paraphrases, causes, dialogue, pronouns, and character identities. Base your answer only on this story, not general knowledge. Compare ALL five choices carefully.\n\nIMPORTANT: In this set of FOUR questions, the user says EXACTLY ONE question has \"Not in story\" as its correct answer. Do not select it just because you cannot immediately find a quotation: check the full story, synonyms, implications, and nearby dialogue. ${alreadyMissing?'A previous question in this set was already answered \"Not in story\". Recheck the evidence carefully and do NOT choose a second \"Not in story\"; choose an alternative only if the story supports it.':'If this question is genuinely unanswerable from the entire story, \"Not in story\" may be correct.'}\n\n${historyNote}\n\nReply with exactly two lines:\nANSWER: <one letter A, B, C, D or E>\nREASON: <one short sentence explaining the evidence>\n\nCOMPLETE SAVED STORY (${parts.length} captured sections):\n${story()}\n\nQUESTION:\n${qa.question}\n\nCHOICES:\n${qa.options.map((o,i)=>`${'ABCDE'[i]}) ${o}`).join('\n')}`;
 try{
   const response=await chrome.runtime.sendMessage({type:'ASK_DEEPSEEK',prompt});
   if(myGeneration!==generation)return;
   if(!response?.ok)throw Error(response?.error||'DeepSeek did not return a response');
   let text=response.text.trim();
   const parseLetter=value=>{
     const match=value.match(/(?:^|\n)\s*(?:ANSWER|FINAL ANSWER)\s*:\s*([A-E])\b/i)||value.match(/^\s*([A-E])\s*[).]?\s*$/i);
     return match?match[1].toUpperCase():null;
   };
   let letter=parseLetter(text);
   if(!letter){btn.textContent='DeepSeek replied, but not with an A–E answer:\n'+text.slice(0,900);return;}
   // One request per question. Never issue a second DeepSeek message:
   // the prior recheck could race with the chat tab and lose its receiver.
   if(alreadyMissing&&isMissingOption(qa.options['ABCDE'.indexOf(letter)])){
     btn.textContent='DeepSeek selected Not in story again. Please check the saved passage and question; no alternative was guessed.';
     status('Conflicting answer · no automatic retry');
     return;
   }
   btn.textContent=`${letter}) ${qa.options['ABCDE'.indexOf(letter)]}\n${text.match(/(?:^|\n)\s*REASON\s*:\s*(.*)/i)?.[1]||'DeepSeek did not provide a reason.'}`;
   answerHistory=answerHistory.filter(h=>h.question!==qa.question);
   answerHistory.push({question:qa.question,choice:qa.options['ABCDE'.indexOf(letter)]});
   saveHistory();
   status('Answer received from DeepSeek');
 }catch(e){if(myGeneration!==generation)return;btn.textContent='Error: '+e.message;btn.className='sparx-ds-msg error';status('DeepSeek unavailable');}
 finally{if(myGeneration===generation){active=false;$('answer').disabled=false;}}
};
})();
