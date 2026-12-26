
(function() {
  const CFG = window.ECLIPSE_CFG || {};
  let SB = null;
  try { if (CFG.url && CFG.anonKey) SB = supabase.createClient(CFG.url, CFG.anonKey); } catch(e) {}

  const $ = s => document.querySelector(s);
  let ME = null;
  let CHANNEL = null;

  // --- NAVIGATION GLOBALE ---
  window.showScreen = function(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $(id).classList.add('active');
  };

  window.openMap = function() {
    // Ouvre Google Maps (Simulation de l'écran Carte)
    window.open('https://www.google.com/maps', '_blank');
  };

  window.logout = function() {
    if (confirm("Se déconnecter ?")) {
      if (SB) SB.auth.signOut().then(() => location.reload());
      else location.reload();
    }
  };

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

  // --- LOGIQUE PROFIL ---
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

  // --- CHAT ---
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
      if (msgs) msgs.forEach(m => addMsg(m));
      if (CHANNEL) CHANNEL.unsubscribe();
      CHANNEL = SB.channel('chat:' + convId).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, p => addMsg(p.new)).subscribe();
      $('#chat-screen').dataset.convId = convId;
    } catch (err) {
      alert("Erreur Chat: " + err.message);
      showScreen('#app-screen');
    }
  }

  function addMsg(m) {
    const isMe = m.sender_id === ME.id;
    const row = document.createElement('div');
    row.className = `msg-row ${isMe ? 'me' : ''}`;
    
    let content = '';
    if (m.body.startsWith('GPS:')) {
       const coords = m.body.split(':')[1];
       content = `<a href="https://maps.google.com/?q=${coords}" target="_blank" style="color:var(--violet); text-decoration:none">📍 Position partagée</a>`;
    } else if (m.body.startsWith('MEDIA:')) {
       // Simulation affichage média (en vrai il faudrait l'URL complète)
       content = `<div style="font-style:italic; color:#aaa">📷 Média envoyé</div>`;
    } else {
       content = m.body;
    }

    row.innerHTML = `<div class="bubble ${isMe ? 'out' : 'in'}">${content}</div>`;
    $('#messages-area').appendChild(row);
    $('#messages-area').scrollTop = $('#messages-area').scrollHeight;
  }

  // --- GESTION FICHIERS (PHOTO/VIDEO) ---
  window.handleFileSelect = function(input) {
    if (input.files && input.files[0]) {
      const file = input.files[0];
      // Pour l'instant, on simule l'envoi car on n'a pas configuré le Storage Bucket Supabase dans ce script
      // Mais on affiche le message
      const txt = `MEDIA:${file.name}`;
      addMsg({ sender_id: ME.id, body: txt });
      SB.from('messages').insert({ conversation_id: $('#chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
      alert("Fichier sélectionné : " + file.name + "\\n(Note: Le stockage cloud nécessite une config Supabase Storage supplémentaire)");
    }
  };

  // --- GESTION VOCAL (Simulation) ---
  let isRecording = false;
  window.startRecording = function() {
    isRecording = true;
    $('#btn-mic').style.background = '#fff';
    $('#btn-mic').style.color = 'red';
    // Ici on lancerait navigator.mediaDevices.getUserMedia
  };
  
  window.stopRecording = function() {
    if (!isRecording) return;
    isRecording = false;
    $('#btn-mic').style.background = 'var(--red)';
    $('#btn-mic').style.color = 'white';
    alert("Message vocal enregistré (Simulation)");
    // Envoi simulé
    addMsg({ sender_id: ME.id, body: "🎙️ Message vocal (0:05)" });
  };

  // --- UI INPUT (Switch Send/Mic) ---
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

  // Initial state
  btnSend.style.display = 'none';
  btnMic.style.display = 'grid';

  // --- GPS BUTTON ---
  const btnGps = document.getElementById('btn-gps');
  if (btnGps) {
    btnGps.onclick = () => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
          const txt = `GPS:${pos.coords.latitude.toFixed(5)},${pos.coords.longitude.toFixed(5)}`;
          addMsg({ sender_id: ME.id, body: txt });
          SB.from('messages').insert({ conversation_id: $('#chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
        });
      }
    };
  }

  $('#btn-send').onclick = async () => {
    const txt = $('#msg-input').value.trim();
    if (!txt) return;
    $('#msg-input').value = "";
    // Reset UI
    btnSend.style.display = 'none';
    btnMic.style.display = 'grid';
    
    addMsg({ sender_id: ME.id, body: txt });
    await SB.from('messages').insert({ conversation_id: $('#chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
  };

  $('#btn-back-chat').onclick = () => {
    if (CHANNEL) CHANNEL.unsubscribe();
    showScreen('#app-screen');
  };

  init();
})();
