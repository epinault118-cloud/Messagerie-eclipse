(function(){
'use strict';
var CFG=window.ECLIPSE_CFG||{};
var SB=null;
try{ if(CFG.url&&CFG.anonKey&&!/REMPLACE|COLLE/.test(CFG.anonKey)) SB=supabase.createClient(CFG.url,CFG.anonKey); }catch(e){ console.error(e); }
var $=function(s){return document.querySelector(s);};
var ME=null, PEER=null, CID=null, CH=null, PCH=null;

function toast(t){ var d=document.getElementById('ecToast');
  if(!d){d=document.createElement('div');d.id='ecToast';d.style.cssText='position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:9000;background:rgba(15,22,32,.97);border:1px solid rgba(0,229,255,.45);color:#EAF4FF;padding:10px 16px;border-radius:12px;font:600 12.5px Inter,sans-serif;opacity:0;transition:opacity .25s;max-width:86vw;text-align:center;pointer-events:none';document.body.appendChild(d);}
  d.textContent=t;d.style.opacity='1';clearTimeout(d._h);d._h=setTimeout(function(){d.style.opacity='0';},2800); }

var bar=document.createElement('div'); bar.id='live-bar';
bar.style.cssText='position:fixed;left:0;right:0;top:0;z-index:8000;background:rgba(5,8,13,.96);border-bottom:1px solid #1E2C3A;padding:10px 12px;display:none;backdrop-filter:blur(10px)';
bar.innerHTML='<div id="lb-me" style="font:700 12px JetBrains Mono,monospace;color:#00E5FF"></div>'+
 '<div style="display:flex;gap:6px;margin-top:8px"><input id="lb-peer" placeholder="@pseudo du destinataire" style="flex:1;background:#0E1721;border:1px solid #1E2C3A;border-radius:10px;padding:9px 11px;color:#EAF4FF;font-size:12.5px">'+
 '<button id="lb-open" style="padding:9px 12px;border:none;border-radius:10px;background:linear-gradient(135deg,#0078FF,#00E5FF);color:#04121C;font-weight:800;font-size:12px">OUVRIR</button>'+
 '<button id="lb-out" style="padding:9px 11px;border:1px solid #27394B;border-radius:10px;background:#0F1620;color:#8FA6BC;font-size:12px">Quitter</button></div>'+
 '<div id="lb-peer-card" style="margin-top:8px"></div>';
document.body.appendChild(bar);

var auth=document.createElement('div'); auth.id='live-auth';
auth.style.cssText='position:fixed;inset:0;z-index:8001;background:#05080D;display:none;align-items:center;justify-content:center;padding:22px';
auth.innerHTML='<div style="width:100%;max-width:360px">'+
 '<div style="text-align:center;margin-bottom:18px"><img src="./logo/eclipse_logo.svg" style="height:46px"></div>'+
 '<input id="au-mail" type="email" placeholder="Email" style="width:100%;background:#0E1721;border:1px solid #1E2C3A;border-radius:11px;padding:12px 14px;color:#EAF4FF;font-size:13px;margin-bottom:9px">'+
 '<input id="au-pse" placeholder="Pseudo (pour inscription)" style="width:100%;background:#0E1721;border:1px solid #1E2C3A;border-radius:11px;padding:12px 14px;color:#EAF4FF;font-size:13px;margin-bottom:9px">'+
 '<input id="au-pwd" type="password" placeholder="Mot de passe" style="width:100%;background:#0E1721;border:1px solid #1E2C3A;border-radius:11px;padding:12px 14px;color:#EAF4FF;font-size:13px;margin-bottom:12px">'+
 '<div id="au-err" style="color:#EF4444;font-size:12px;margin-bottom:10px;display:none"></div>'+
 '<button id="au-in" style="width:100%;padding:13px;border:none;border-radius:12px;background:linear-gradient(135deg,#0078FF,#00E5FF);color:#04121C;font:800 14px Montserrat,sans-serif;margin-bottom:8px">SE CONNECTER</button>'+
 '<button id="au-up" style="width:100%;padding:12px;border:1px solid #1E2C3A;border-radius:12px;background:#0F1620;color:#00E5FF;font-weight:700;font-size:13px">CRÉER UN COMPTE</button></div>';
document.body.appendChild(auth);

function lightify(el){
  var txt=el.querySelector('.txt'), chs=txt.querySelectorAll('.ch'), i=0;
  var iv=setInterval(function(){ if(i<chs.length){chs[i].style.opacity='1';chs[i].style.color='#fff';chs[i].style.textShadow='0 0 8px #00E5FF';i++;}
    else{clearInterval(iv);
      setTimeout(function(){var w=el.querySelector('.wave');if(w)w.style.display='block';},120);
      setTimeout(function(){var h=document.createElement('span');h.className='halo';el.appendChild(h);},460);
      setTimeout(function(){el.querySelector('.tick').textContent='✦';},1200);
    }},24);
}
function bubble(m,mine,animate){
  var b=document.createElement('div'); b.className='bub'+(mine?' me':'');
  var chars=(m.body||'').split('').map(function(c){return '<span class="ch">'+(c===' '?'&nbsp;':c)+'</span>';}).join('');
  b.innerHTML='<span class="txt">'+chars+'</span><span class="wave" style="display:none"></span><span class="tick"></span>';
  $('#demo').appendChild(b); $('#demo').scrollTop=$('#demo').scrollHeight;
  if(animate) lightify(b); else { b.querySelectorAll('.ch').forEach(function(s){s.style.opacity='1';}); b.querySelector('.tick').textContent='✦'; }
  return b;
}
function eclAvatar(p){
  if(!p) return '';
  var cls=p.status==='online'?'on':p.status==='busy'?'busy':p.status==='dnd'?'dnd':'off';
  var col=p.status==='online'?'#fff':p.status==='busy'?'#FFB020':p.status==='dnd'?'#EF4444':'transparent';
  var star=p.status==='online'?'#00E5FF':'#5A7085';
  return '<div class="ecl '+cls+'"><div class="ring" style="border-color:'+col+'"></div><div class="core"></div><div class="star" style="color:'+star+'">✦</div></div> '+
    '<b style="color:#EAF4FF;font-size:12.5px">@'+p.pseudo+'</b> <span style="color:#8FA6BC;font-size:11px">'+(p.status||'offline')+'</span>';
}

function err(t){ var e=$('#au-err'); e.textContent=t; e.style.display=''; }
async function session(){ if(!SB)return null; var r=await SB.auth.getSession(); return r.data.session; }
async function boot(){
  if(!SB){ auth.style.display='none'; bar.style.display='none'; toast('Mode démo : colle tes clés dans js/config.js'); return; }
  var s=await session();
  if(s){ await onLogin(s); } else { bar.style.display='none'; auth.style.display='flex'; }
  SB.auth.onAuthStateChange(async function(ev,ss){
    if(ev==='SIGNED_IN'&&ss) await onLogin(ss);
    if(ev==='SIGNED_OUT'){ ME=null; teardown(); auth.style.display='flex'; bar.style.display='none'; }
  });
}
async function onLogin(s){
  ME=s.user; auth.style.display='none'; bar.style.display='block';
  $('#lb-me').textContent='Connecté : '+(ME.email||ME.id);
  await SB.from('profiles').update({status:'online'}).eq('id',ME.id);
}
function teardown(){ if(CH){CH.unsubscribe();CH=null;} if(PCH){PCH.unsubscribe();PCH=null;} CID=null;PEER=null; $('#demo').innerHTML=''; $('#lb-peer-card').innerHTML=''; }

$('#au-in').onclick=async function(){ try{ var r=await SB.auth.signInWithPassword({email:$('#au-mail').value.trim(),password:$('#au-pwd').value}); if(r.error)throw r.error; }catch(e){ err(e.message);} };
$('#au-up').onclick=async function(){
  try{
    var r=await SB.auth.signUp({email:$('#au-mail').value.trim(),password:$('#au-pwd').value,options:{data:{pseudo:$('#au-pse').value.trim()||'explorateur'}}});
    if(r.error)throw r.error; err('');
    setTimeout(async function(){ var s=await session(); if(!s) toast('Compte créé — valide ton email (ou désactive “Confirm email” dans Supabase pour tester)'); },1500);
  }catch(e){ err(e.message);} };
$('#lb-out').onclick=async function(){ await SB.auth.signOut(); };

$('#lb-open').onclick=async function(){
  var q=$('#lb-peer').value.trim().replace(/^@/,'').toLowerCase(); if(!q||!ME)return;
  var pr=await SB.from('profiles').select('*').ilike('pseudo',q).limit(1);
  var peer=pr.data&&pr.data[0]; if(!peer){ $('#lb-peer-card').innerHTML='<span style="color:#EF4444;font-size:12px">Pseudo introuvable</span>'; return; }
  PEER=peer;
  var rc=await SB.rpc('create_direct_conversation',{peer:peer.id});
  CID=rc.data; if(!CID){ $('#lb-peer-card').innerHTML='<span style="color:#EF4444;font-size:12px">Erreur (dialogue avec soi-même ?)</span>'; return; }
  $('#lb-peer-card').innerHTML='<div style="display:flex;gap:8px;align-items:center">'+eclAvatar(peer)+'</div>';
  var hist=await SB.from('messages').select('*').eq('conversation_id',CID).order('created_at',{ascending:true});
  $('#demo').innerHTML='';
  (hist.data||[]).forEach(function(m){ bubble(m, m.sender_id===ME.id, false); });
  if(CH)CH.unsubscribe();
  CH=SB.channel('conv:'+CID).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'conversation_id=eq.'+CID},function(pl){
    if(pl.new.sender_id!==ME.id) bubble(pl.new,false,true);
    SB.from('messages').update({state:'read'}).eq('id',pl.new.id).eq('sender_id',pl.new.sender_id);
  }).subscribe();
  if(PCH)PCH.unsubscribe();
  PCH=SB.channel('pres:'+peer.id).on('postgres_changes',{event:'UPDATE',schema:'public',table:'profiles',filter:'id=eq.'+peer.id},function(pl){
    PEER.status=pl.new.status; $('#lb-peer-card').innerHTML='<div style="display:flex;gap:8px;align-items:center">'+eclAvatar(PEER)+'</div>';
  }).subscribe();
};

$('#send').onclick=async function(){
  var v=$('#msg').value.trim(); if(!v||!CID||!ME)return; $('#msg').value='';
  bubble({body:v},true,true);
  await SB.from('messages').insert({conversation_id:CID,sender_id:ME.id,body:v,state:'sent',kind:'text'});
};
$('#msg').addEventListener('keydown',function(e){ if(e.key==='Enter')$('#send').click(); });

boot();
})();
