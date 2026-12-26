
(function() {
  const CFG = window.ECLIPSE_CFG || {};
  let SB = null;
  try { if (CFG.url && CFG.anonKey) SB = supabase.createClient(CFG.url, CFG.anonKey); } catch(e) {}

  const $ = s => document.querySelector(s);
  let ME = null;
  let CHANNEL = null;

  // --- NAVIGATION ---
  window.showScreen = function(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $(id).classList.add('active');
  };

  window.openMap = function() { window.open('https://www.google.com/maps', '_blank'); };
  window.logout = function() { if (confirm("Se déconnecter ?")) { if (SB) SB.auth.signOut().then(() => location.reload()); else location.reload(); } };

  // --- LOGIQUE SOS ---
  const btnSos = document.getElementById('btn-sos-top');
  if (btnSos) {
    btnSos.onclick = () => {
      const modal = document.getElementById('sos-modal');
      modal.style.display = 'flex';
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
          document.getElementById('sos-gps').textContent = pos.coords.latitude.toFixed(4) + ', ' + pos.coords.longitude.toFixed(4);
        }, () => { document.getElementById('sos-gps').textContent = "Indisponible"; });
      }
      if (navigator.getBattery) {
        navigator.getBattery().then(batt => {
          document.getElementById('sos-batt').textContent = Math.round(batt.level * 100) + "%";
        });
      }
    };
  }

  // --- LOGIQUE COMMUNAUTÉ & PROFIL ---
  const navCommunity = document.getElementById('nav-community');
  if (navCommunity) navCommunity.onclick = () => showScreen('#community-screen');
  
  const navProfile = document.getElementById('nav-profile');
  if (navProfile) {
    navProfile.onclick = () => {
      showScreen('#profile-screen');
      if (window.ME_PROFILE) {
        document.getElementById('profile-name').textContent = window.ME_PROFILE.pseudo || "Explorateur";
        document.getElementById('profile-initial').textContent = (window.ME_PROFILE.pseudo || "U").charAt(0).toUpperCase();
      }
    };
  }

  // --- RECHERCHE (Dossier 3) ---
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const term = e.target.value.toLowerCase();
      const cards = document.querySelectorAll('.conv-card');
      cards.forEach(card => {
        const name = card.querySelector('.conv-name').textContent.toLowerCase();
        card.style.display = name.includes(term) ? 'flex' : 'none';
      });
    });
  }

  // --- AUTH ---
  $('#btn-toggle').onclick = () => {
    const isSignUp = $('#pseudo').style.display === 'none';
    $('#pseudo').style.display = isSignUp ? 'block' : 'none';
    $('#btn-login').textContent = isSignUp ? "S'INSCRIRE" : "SE CONNECTER";
  };

  $('#btn-login').onclick = async (e) => {
    e.preventDefault();
    if (!SB) return alert("Erreur: Supabase non chargé.");
    const email = $('#email').value, pass = $('#password').value, pseudo = $('#pseudo').value;
    try {
      if ($('#pseudo').style.display !== 'none') {
        await SB.auth.signUp({ email, password: pass, options: { data: { pseudo } } });
        await SB.auth.signInWithPassword({ email, password: pass });
      } else {
        await SB.auth.signInWithPassword({ email, password: pass });
      }
    } catch (err) {
      $('#auth-msg').textContent = "Erreur: " + err.message;
    }
  };

  // --- INIT ---
  async function init() {
    if (!SB) { setTimeout(() => showScreen('#auth-screen'), 500); return; }
    try {
      const sessionPromise = SB.auth.getSession();
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 3000));
      const { data: { session } } = await Promise.race([sessionPromise, timeoutPromise]);
      
      if (session) {
        ME = session.user;
        window.ME_PROFILE = { pseudo: ME.user_metadata?.pseudo || ME.email?.split('@')[0] || "Explorateur" };
        showScreen('#app-screen');
        loadApp();
      } else {
        showScreen('#auth-screen');
      }
    } catch (e) {
      console.warn("Init timeout", e);
      showScreen('#auth-screen');
    }

    SB.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        ME = session.user;
        window.ME_PROFILE = { pseudo: ME.user_metadata?.pseudo || ME.email?.split('@')[0] || "Explorateur" };
        showScreen('#app-screen');
        loadApp();
      } else if (event === 'SIGNED_OUT') {
        location.reload();
      }
    });
  }

  async function loadApp() {
    if (!ME) return;
    try { await SB.from('profiles').update({ status: 'online' }).eq('id', ME.id); } catch(e) {}
    loadConversations();
    SB.channel('global-presence').on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadConversations()).subscribe();
  }

  async function loadConversations() {
    const list = $('#conv-list');
    list.innerHTML = '<div style="text-align:center; color:#5A7085; margin-top:20px">Chargement...</div>';
    try {
      const { data: users } = await SB.from('profiles').select('*').neq('id', ME.id);
      list.innerHTML = "";
      if (!users || !users.length) {
        list.innerHTML = '<div style="text-align:center; color:#5A7085; margin-top:40px">Aucun ami trouvé.</div>';
        return;
      }
      users.forEach(u => {
        const div = document.createElement('div');
        div.className = 'conv-card';
        const statusClass = u.status === 'online' ? 'status-online' : 'status-offline';
        div.innerHTML = `
          <div class="avatar-eclipse"><div class="status-dot ${statusClass}"></div></div>
          <div class="conv-info"><div class="conv-name">@${u.pseudo}</div><div class="conv-msg">${u.status === 'online' ? 'En ligne' : 'Hors ligne'}</div></div>
        `;
        div.onclick = () => openChat(u);
        list.appendChild(div);
      });
    } catch (err) {
      list.innerHTML = '<div style="color:red; padding:20px">Erreur: ' + err.message + '</div>';
    }
  }

  // --- CHAT & PROTOCOLE LUMIERE ---
  async function openChat(peer) {
    $('#peer-name').textContent = '@' + peer.pseudo;
    $('#peer-status').textContent = peer.status === 'online' ? 'En ligne' : peer.status;
    $('#peer-status').style.color = peer.status === 'online' ? 'var(--green)' : 'var(--text-dim)';
    showScreen('#chat-screen');
    $('#messages-area').innerHTML = "";

    try {
      const { data: convId } = await SB.rpc('create_direct_conversation', { peer: peer.id });
      if (!convId) throw new Error("Pas de conv");
      const { data: msgs } = await SB.from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true });
      if (msgs) msgs.forEach(m => addMsg(m, false)); // Historique sans anim
      if (CHANNEL) CHANNEL.unsubscribe();
      CHANNEL = SB.channel('chat:' + convId).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, p => addMsg(p.new, true)).subscribe();
      $('#chat-screen').dataset.convId = convId;
    } catch (err) {
      alert("Erreur Chat: " + err.message);
      showScreen('#app-screen');
    }
  }

  function addMsg(m, animate) {
    const isMe = m.sender_id === ME.id;
    const row = document.createElement('div');
    row.className = `msg-row ${isMe ? 'me' : ''}`;
    
    const bubble = document.createElement('div');
    bubble.className = `bubble ${isMe ? 'out' : 'in'}`;
    
    // Gestion GPS / Media
    if (m.body.startsWith('GPS:')) {
       const coords = m.body.split(':')[1];
       bubble.innerHTML = `<a href="https://maps.google.com/?q=${coords}" target="_blank" style="color:var(--violet); text-decoration:none">📍 Position partagée</a>`;
       row.appendChild(bubble);
       $('#messages-area').appendChild(row);
       $('#messages-area').scrollTop = $('#messages-area').scrollHeight;
       return;
    } else if (m.body.startsWith('MEDIA:')) {
       bubble.innerHTML = `<div style="font-style:italic; color:#aaa">📱 Média envoyé</div>`;
       row.appendChild(bubble);
       $('#messages-area').appendChild(row);
       $('#messages-area').scrollTop = $('#messages-area').scrollHeight;
       return;
    }

    // TEXTE + PROTOCOLE LUMIERE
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

  // --- GESTION FICHIERS (PHOTO/VIDEO) ---
  window.handleFileSelect = function(input) {
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const txt = `MEDIA:${file.name}`;
      addMsg({ sender_id: ME.id, body: txt }, true);
      SB.from('messages').insert({ conversation_id: $('#chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
    }
  };

  // --- GESTION VOCAL ---
  let isRecording = false;
  window.startRecording = function() {
    isRecording = true;
    $('#btn-mic').style.background = '#fff';
    $('#btn-mic').style.color = 'red';
  };
  
  window.stopRecording = function() {
    if (!isRecording) return;
    isRecording = false;
    $('#btn-mic').style.background = 'var(--red)';
    $('#btn-mic').style.color = 'white';
    addMsg({ sender_id: ME.id, body: "🎙️ Message vocal (0:05)" }, true);
  };

  // --- UI INPUT ---
  const msgInput = $('#msg-input');
  const btnSend = $('#btn-send');
  const btnMic = $('#btn-mic');

  msgInput.addEventListener('input', function() {
    if (this.value.trim().length > 0) {
      btnSend.style.display = 'grid';
      btnMic.style.display = 'none';
    } else {
      btnSend.style.display = 'none';
      btnMic.style.display = 'grid';
    }
  });

  btnSend.style.display = 'none';
  btnMic.style.display = 'grid';

  // --- GPS BUTTON ---
  const btnGps = document.getElementById('btn-gps');
  if (btnGps) {
    btnGps.onclick = () => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
          const txt = `GPS:${pos.coords.latitude.toFixed(5)},${pos.coords.longitude.toFixed(5)}`;
          addMsg({ sender_id: ME.id, body: txt }, true);
          SB.from('messages').insert({ conversation_id: $('#chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
        });
      }
    };
  }

  $('#btn-send').onclick = async () => {
    const txt = $('#msg-input').value.trim();
    if (!txt) return;
    $('#msg-input').value = "";
    btnSend.style.display = 'none';
    btnMic.style.display = 'grid';
    
    addMsg({ sender_id: ME.id, body: txt }, true);
    await SB.from('messages').insert({ conversation_id: $('#chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
  };

  $('#btn-back-chat').onclick = () => {
    if (CHANNEL) CHANNEL.unsubscribe();
    showScreen('#app-screen');
  };

  
  // --- FIX LOGIQUE SOS ---
  const btnSosFix = document.getElementById('btn-sos-top');
  if (btnSosFix) {
    btnSosFix.onclick = function(e) {
      e.preventDefault();
      e.stopPropagation();
      const modal = document.getElementById('sos-modal');
      if (modal) {
        modal.style.display = 'flex';
        // Récupération GPS
        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(pos => {
            const gpsEl = document.getElementById('sos-gps');
            if (gpsEl) gpsEl.textContent = pos.coords.latitude.toFixed(4) + ', ' + pos.coords.longitude.toFixed(4);
          }, () => {
            const gpsEl = document.getElementById('sos-gps');
            if (gpsEl) gpsEl.textContent = "Indisponible";
          });
        }
        // Batterie
        if (navigator.getBattery) {
          navigator.getBattery().then(batt => {
            const battEl = document.getElementById('sos-batt');
            if (battEl) battEl.textContent = Math.round(batt.level * 100) + "%";
          });
        }
      }
    };
  }
  
  // Fermeture modal
  const btnCloseSos = document.querySelector('.btn-close-modal');
  if (btnCloseSos) {
    btnCloseSos.onclick = function() {
      document.getElementById('sos-modal').style.display = 'none';
    };
  }

  init();
})();


  // --- LOGIQUE SWITCH ENVOI / MICRO ---
  const msgInputFix = document.getElementById('msg-input');
  const btnSendFix = document.getElementById('btn-send');
  const btnMicFix = document.getElementById('btn-mic');

  if (msgInputFix && btnSendFix && btnMicFix) {
    msgInputFix.addEventListener('input', function() {
      if (this.value.trim().length > 0) {
        btnSendFix.style.display = 'flex';
        btnMicFix.style.display = 'none';
      } else {
        btnSendFix.style.display = 'none';
        btnMicFix.style.display = 'flex';
      }
    });
    
    // État initial
    btnSendFix.style.display = 'none';
    btnMicFix.style.display = 'flex';
  }

  // --- LOGIQUE ANIMATIONS (PROTOCOLE LUMIERE) ---
  // On redéfinit addMsg pour être sûr qu'elle utilise les animations
  window.addMsg = function(m, animate) {
    const isMe = m.sender_id === ME.id;
    const row = document.createElement('div');
    row.className = `msg-row ${isMe ? 'me' : ''}`;
    
    const bubble = document.createElement('div');
    bubble.className = `bubble ${isMe ? 'out' : 'in'}`;
    
    // Gestion GPS / Media
    if (m.body.startsWith('GPS:')) {
       const coords = m.body.split(':')[1];
       bubble.innerHTML = `<a href="https://maps.google.com/?q=${coords}" target="_blank" style="color:#A855F7; text-decoration:none">📍 Position partagée</a>`;
       row.appendChild(bubble);
       document.getElementById('messages-area').appendChild(row);
       document.getElementById('messages-area').scrollTop = document.getElementById('messages-area').scrollHeight;
       return;
    } else if (m.body.startsWith('MEDIA:')) {
       bubble.innerHTML = `<div style="font-style:italic; color:#aaa">📱 Média envoyé</div>`;
       row.appendChild(bubble);
       document.getElementById('messages-area').appendChild(row);
       document.getElementById('messages-area').scrollTop = document.getElementById('messages-area').scrollHeight;
       return;
    }

    // TEXTE + PROTOCOLE LUMIERE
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
      document.getElementById('messages-area').appendChild(row);
      document.getElementById('messages-area').scrollTop = document.getElementById('messages-area').scrollHeight;
      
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
      document.getElementById('messages-area').appendChild(row);
      document.getElementById('messages-area').scrollTop = document.getElementById('messages-area').scrollHeight;
    }
  };
  
  // On s'assure que le bouton send utilise la nouvelle fonction
  const btnSendAction = document.getElementById('btn-send');
  if (btnSendAction) {
    // On clone pour supprimer les anciens écouteurs
    const newBtn = btnSendAction.cloneNode(true);
    btnSendAction.parentNode.replaceChild(newBtn, btnSendAction);
    
    newBtn.onclick = async () => {
      const txt = document.getElementById('msg-input').value.trim();
      if (!txt) return;
      document.getElementById('msg-input').value = "";
      
      // Reset UI
      newBtn.style.display = 'none';
      document.getElementById('btn-mic').style.display = 'flex';
      
      window.addMsg({ sender_id: ME.id, body: txt }, true);
      await SB.from('messages').insert({ conversation_id: document.getElementById('chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
    };
  }
