
(function() {
  const CFG = window.ECLIPSE_CFG || {};
  let SB = null;
  try { if (CFG.url && CFG.anonKey) SB = supabase.createClient(CFG.url, CFG.anonKey); } catch(e) {}

  const $ = s => document.querySelector(s);
  let ME = null;

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $(id).classList.add('active');
  }

  // --- AUTH ---
  $('#btn-toggle').onclick = () => {
    const isSignUp = $('#pseudo').style.display === 'none';
    $('#pseudo').style.display = isSignUp ? 'block' : 'none';
    $('#btn-login').textContent = isSignUp ? "S'INSCRIRE" : "SE CONNECTER";
  };

  $('#btn-login').onclick = async (e) => {
    e.preventDefault();
    if (!SB) return alert("Erreur Config");
    const email = $('#email').value, pass = $('#password').value, pseudo = $('#pseudo').value;
    try {
      if ($('#pseudo').style.display !== 'none') {
        await SB.auth.signUp({ email, password: pass, options: { data: { pseudo } } });
        await SB.auth.signInWithPassword({ email, password: pass });
      } else {
        await SB.auth.signInWithPassword({ email, password: pass });
      }
    } catch (err) { alert(err.message); }
  };

  // --- INIT ---
  async function init() {
    if (!SB) { setTimeout(() => showScreen('#auth-screen'), 500); return; }
    const { data: { session } } = await SB.auth.getSession();
    if (session) {
      ME = session.user;
      showScreen('#app-screen');
      loadApp();
    // Mise à jour du profil global pour l'écran Profil
    window.ME_PROFILE = { pseudo: ME.user_metadata?.pseudo || ME.email?.split('@')[0] || "Explorateur" };
    
    } else {
      showScreen('#auth-screen');
    }
    SB.auth.onAuthStateChange((e, s) => {
      if (e === 'SIGNED_IN') { ME = s.user; showScreen('#app-screen'); loadApp();
    // Mise à jour du profil global pour l'écran Profil
    window.ME_PROFILE = { pseudo: ME.user_metadata?.pseudo || ME.email?.split('@')[0] || "Explorateur" };
     }
      if (e === 'SIGNED_OUT') location.reload();
    });
  }

  async function loadApp() {
    await SB.from('profiles').update({ status: 'online' }).eq('id', ME.id);
    loadConversations();
    SB.channel('global-presence').on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadConversations()).subscribe();
  }

  // --- LISTE ---
  async function loadConversations() {
    const list = $('#conv-list');
    list.innerHTML = "";
    const { data: users } = await SB.from('profiles').select('*').neq('id', ME.id);
    if (!users || !users.length) {
      list.innerHTML = '<div style="text-align:center; color:#5A7085; margin-top:40px">Aucun contact.</div>';
      return;
    }
    users.forEach(u => {
      let statusClass = u.status === 'online' ? 'status-online' : 'status-offline';
      const div = document.createElement('div');
      div.className = 'conv-card';
      div.innerHTML = `
        <div class="avatar-eclipse ${statusClass}">
          <div class="avatar-ring"></div>
          <div class="avatar-core"></div>
          <div class="avatar-star">✦</div>
        </div>
        <div class="conv-info">
          <div class="conv-name">@${u.pseudo}</div>
          <div class="conv-msg">Cliquez pour discuter...</div>
        </div>
      `;
      div.onclick = () => openChat(u);
      list.appendChild(div);
    });
  }

  // --- CHAT ---
  let CHANNEL = null;
  async function openChat(peer) {
    $('#peer-name').textContent = '@' + peer.pseudo;
    $('#peer-status').textContent = peer.status === 'online' ? 'En ligne' : peer.status;
    $('#peer-status').style.color = peer.status === 'online' ? 'var(--green)' : 'var(--text-dim)';
    
    showScreen('#chat-screen');
    $('#messages-area').innerHTML = "";

    const { data: convId } = await SB.rpc('create_direct_conversation', { peer: peer.id });
    if (!convId) return alert("Erreur conversation");

    const { data: msgs } = await SB.from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true });
    if (msgs) msgs.forEach(m => addMsg(m, false));

    if (CHANNEL) CHANNEL.unsubscribe();
    CHANNEL = SB.channel('chat:' + convId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, p => addMsg(p.new, true))
      .subscribe();
      
    $('#chat-screen').dataset.convId = convId;
  }

  // --- PROTOCOLE DE LUMIÈRE (ÉCRAN 50) ---
  
  // --- PROTOCOLE DE LUMIÈRE (ÉCRAN 50) ---
  function addMsg(m, animate = false) {
    const isMe = m.sender_id === ME.id;
    const row = document.createElement('div');
    row.className = `msg-row ${isMe ? 'me' : ''}`;
    
    const bubble = document.createElement('div');
    bubble.className = `bubble ${isMe ? 'out' : 'in'}`;
    
    // Gestion Message GPS
    if (m.body.startsWith('GPS:')) {
      const coords = m.body.split(':')[1];
      bubble.innerHTML = `<div class="msg-gps" onclick="window.open('https://www.google.com/maps/search/?api=1&query=${coords}')"><span>📍 Position partagée</span><small>${coords}</small></div>`;
      row.appendChild(bubble);
      $('#messages-area').appendChild(row);
      $('#messages-area').scrollTop = $('#messages-area').scrollHeight;
      return;
    }

    // Gestion Texte
    const textSpan = document.createElement('span');
    textSpan.className = 'text-content';
    
    if (animate && isMe) {
      // 1. Envoi : Lettres une par une
      textSpan.innerHTML = m.body.split('').map(c => `<span class="char">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
      bubble.appendChild(textSpan);
      
      // Conteneurs pour effets
      const wave = document.createElement('div'); wave.className = 'wave'; bubble.appendChild(wave);
      const halo = document.createElement('div'); halo.className = 'halo'; bubble.appendChild(halo);
      const tick = document.createElement('div'); tick.className = 'tick'; tick.textContent = ''; bubble.appendChild(tick);
      
      row.appendChild(bubble);
      $('#messages-area').appendChild(row);
      $('#messages-area').scrollTop = $('#messages-area').scrollHeight;
      
      // Animation séquence
      setTimeout(() => {
        bubble.classList.add('lit');
        let delay = 0;
        bubble.querySelectorAll('.char').forEach(c => { c.style.animationDelay = `${delay}s`; delay += 0.03; });
      }, 10);
      
      // 2. Transmis : Onde diagonale
      setTimeout(() => bubble.classList.add('sent'), 300);
      
      // 3. Reçu : Halo (simulé après 800ms)
      setTimeout(() => {
        bubble.classList.remove('sent');
        bubble.classList.add('received');
        tick.textContent = '✓';
      }, 800);
      
      // 4. Lu : Étoile (simulé après 2s)
      setTimeout(() => {
        bubble.classList.remove('received');
        bubble.classList.add('read');
        tick.textContent = ''; 
      }, 2000);

    } else {
      // Message historique ou entrant
      textSpan.textContent = m.body;
      bubble.appendChild(textSpan);
      const tick = document.createElement('div'); 
      tick.className = 'tick'; 
      if (isMe) {
        tick.textContent = m.state === 'read' ? '' : '✓';
        if (m.state === 'read') bubble.classList.add('read');
      } else if (animate) {
         // Animation entrée pour les autres
         const halo = document.createElement('div'); halo.className = 'halo'; bubble.appendChild(halo);
         bubble.classList.add('received');
         setTimeout(() => {
           bubble.classList.remove('received');
           bubble.classList.add('read');
           tick.textContent = '';
           bubble.appendChild(tick);
         }, 1500);
      }
      if (!animate || isMe) bubble.appendChild(tick);
      row.appendChild(bubble);
      $('#messages-area').appendChild(row);
      $('#messages-area').scrollTop = $('#messages-area').scrollHeight;
    }
  }

  // --- GPS LOGIC ---
  const btnGps = document.getElementById('btn-gps');
  if (btnGps) {
    btnGps.onclick = () => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
          const lat = pos.coords.latitude.toFixed(5);
          const lon = pos.coords.longitude.toFixed(5);
          const txt = `GPS:${lat},${lon}`;
          
          // Envoi optimiste
          addMsg({ sender_id: ME.id, body: txt }, true);
          
          // Envoi Supabase
          SB.from('messages').insert({ 
            conversation_id: $('#chat-screen').dataset.convId, 
            sender_id: ME.id, 
            body: txt, 
            state: 'sent' 
          });
        }, err => alert("Impossible de récupérer la position GPS."));
      } else {
        alert("GPS non supporté.");
      }
    };
  }


  $('#btn-send').onclick = async () => {
    const txt = $('#msg-input').value.trim();
    if (!txt) return;
    $('#msg-input').value = "";
    addMsg({ sender_id: ME.id, body: txt, state: 'sending' }, true);
    await SB.from('messages').insert({ conversation_id: $('#chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
  };

  $('#btn-back-chat').onclick = () => {
    if (CHANNEL) CHANNEL.unsubscribe();
    showScreen('#app-screen');
  };

  init();
})();
