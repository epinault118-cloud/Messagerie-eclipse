
(function() {
  const CFG = window.ECLIPSE_CFG || {};
  let SB = null;
  
  // Initialisation Supabase sécurisée
  try {
    if (CFG.url && CFG.anonKey) {
      SB = supabase.createClient(CFG.url, CFG.anonKey);
    }
  } catch(e) {
    console.error("Erreur Supabase:", e);
  }

  const $ = s => document.querySelector(s);
  const loadingScreen = $('#loading-screen');
  const authScreen = $('#auth-screen');
  const appScreen = $('#app-screen');
  const chatScreen = $('#chat-screen');
  
  let ME = null;

  // --- GESTION AUTHENTIFICATION SANS FLASH ---
  async function initAuth() {
    if (!SB) {
      // Si pas de config, on va direct à l'auth après un petit délai pour faire propre
      setTimeout(() => switchScreen('auth'), 500);
      return;
    }

    try {
      // On vérifie la session existante
      const { data: { session } } = await SB.auth.getSession();
      
      if (session) {
        ME = session.user;
        switchScreen('app');
        loadAppData();
      } else {
        switchScreen('auth');
      }
    } catch (err) {
      console.error("Erreur session:", err);
      switchScreen('auth');
    }

    // Écouteur de changement d'état (connexion/déconnexion)
    SB.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        ME = session.user;
        switchScreen('app');
        loadAppData();
      } else if (event === 'SIGNED_OUT') {
        ME = null;
        switchScreen('auth');
      }
    });
  }

  function switchScreen(screenName) {
    // Cache tout
    loadingScreen.classList.remove('active');
    authScreen.classList.remove('active');
    appScreen.classList.remove('active');
    chatScreen.classList.remove('active');

    // Affiche le bon
    if (screenName === 'loading') loadingScreen.classList.add('active');
    if (screenName === 'auth') authScreen.classList.add('active');
    if (screenName === 'app') appScreen.classList.add('active');
    if (screenName === 'chat') chatScreen.classList.add('active');
  }

  // --- LOGIQUE APP ---
  async function loadAppData() {
    if (!ME) return;
    // Mettre à jour le statut en ligne
    try {
      await SB.from('profiles').update({ status: 'online' }).eq('id', ME.id);
    } catch(e) {}
    
    loadConversations();
    
    // Écoute globale des statuts
    SB.channel('global-presence')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, () => loadConversations())
      .subscribe();
  }

  async function loadConversations() {
    const list = $('#conv-list');
    list.innerHTML = '<div style="text-align:center; color:#666; margin-top:20px">Chargement...</div>';
    
    try {
      const { data: users, error } = await SB.from('profiles').select('*').neq('id', ME.id);
      
      if (error) throw error;
      list.innerHTML = "";
      
      if (!users || users.length === 0) {
        list.innerHTML = '<div style="text-align:center; color:#666; margin-top:50px">Aucun ami trouvé.<br>Créez un 2ème compte pour tester.</div>';
        return;
      }

      users.forEach(u => {
        const div = document.createElement('div');
        div.className = 'conv-item';
        // Style inline de secours au cas où le CSS ne charge pas assez vite
        div.style.cssText = "display:flex;align-items:center;padding:12px;background:#111827;margin-bottom:8px;border-radius:12px;cursor:pointer;";
        
        const statusColor = u.status === 'online' ? '#22C55E' : '#6B7280';
        
        div.innerHTML = `
          <div style="width:40px;height:40px;border-radius:50%;background:#374151;display:grid;place-items:center;margin-right:12px;font-weight:bold;color:white;position:relative;">
            ${u.pseudo.charAt(0).toUpperCase()}
            <div style="position:absolute;bottom:0;right:0;width:10px;height:10px;border-radius:50%;background:${statusColor};border:2px solid #111827;"></div>
          </div>
          <div style="flex:1">
            <div style="font-weight:600;color:white">${u.pseudo}</div>
            <div style="font-size:12px;color:#9CA3AF">${u.status === 'online' ? 'En ligne' : 'Hors ligne'}</div>
          </div>
        `;
        div.onclick = () => openChat(u);
        list.appendChild(div);
      });
    } catch (err) {
      list.innerHTML = '<div style="color:red; padding:20px">Erreur chargement: ' + err.message + '</div>';
    }
  }

  // --- CHAT ---
  let CHANNEL = null;
  
  async function openChat(peer) {
    $('#peer-name').textContent = peer.pseudo;
    $('#peer-status-text').textContent = peer.status === 'online' ? 'En ligne' : peer.status;
    $('#peer-status-text').style.color = peer.status === 'online' ? '#22C55E' : '#9CA3AF';
    
    switchScreen('chat');
    $('#messages-area').innerHTML = "";
    
    try {
      const { data: convId, error } = await SB.rpc('create_direct_conversation', { peer: peer.id });
      if (error) throw error;
      if (!convId) throw new Error("Pas de conversation créée");

      // Charger historique
      const { data: msgs } = await SB.from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true });
      if (msgs) msgs.forEach(m => addMsg(m));

      // Realtime
      if (CHANNEL) CHANNEL.unsubscribe();
      CHANNEL = SB.channel('chat:' + convId)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, p => addMsg(p.new))
        .subscribe();
        
      chatScreen.dataset.convId = convId;
    } catch (err) {
      alert("Erreur chat: " + err.message);
      switchScreen('app');
    }
  }

  function addMsg(m) {
    const div = document.createElement('div');
    div.className = `msg-row ${m.sender_id === ME.id ? 'me' : ''}`;
    div.innerHTML = `<div class="bubble ${m.sender_id === ME.id ? 'out' : 'in'}">${m.body}</div>`;
    $('#messages-area').appendChild(div);
    $('#messages-area').scrollTop = $('#messages-area').scrollHeight;
  }

  $('#btn-send').onclick = async () => {
    const txt = $('#msg-input').value.trim();
    if (!txt || !chatScreen.dataset.convId) return;
    $('#msg-input').value = "";
    
    // Optimistic UI
    addMsg({ sender_id: ME.id, body: txt });
    
    await SB.from('messages').insert({ 
      conversation_id: chatScreen.dataset.convId, 
      sender_id: ME.id, 
      body: txt, 
      state: 'sent' 
    });
  };

  $('#btn-back').onclick = () => {
    if (CHANNEL) CHANNEL.unsubscribe();
    switchScreen('app');
  };

  // --- AUTH FORM ---
  $('#btn-toggle').onclick = () => {
    const isSignUp = $('#pseudo').style.display === 'none';
    $('#pseudo').style.display = isSignUp ? 'block' : 'none';
    $('#btn-login').textContent = isSignUp ? "S'INSCRIRE" : "SE CONNECTER";
  };

  $('#auth-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btn-login');
    const originalText = btn.textContent;
    btn.textContent = "...";
    btn.disabled = true;

    const email = $('#email').value, pass = $('#password').value, pseudo = $('#pseudo').value;
    
    try {
      if ($('#pseudo').style.display !== 'none') {
        const { error } = await SB.auth.signUp({ email, password: pass, options: { data: { pseudo } } });
        if (error) throw error;
        // Tentative de connexion auto
        await SB.auth.signInWithPassword({ email, password: pass });
      } else {
        const { error } = await SB.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
      }
    } catch (err) {
      $('#auth-error').textContent = err.message;
      btn.textContent = originalText;
      btn.disabled = false;
    }
  };

  // Démarrage
  initAuth();
})();
