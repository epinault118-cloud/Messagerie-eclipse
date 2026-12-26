
(function() {
  'use strict';
  const CFG = window.ECLIPSE_CFG || {};
  let SB = null;
  if (CFG.url && CFG.anonKey) {
    try { SB = supabase.createClient(CFG.url, CFG.anonKey); } catch(e) { console.error(e); }
  }

  const $ = s => document.querySelector(s);
  const authScreen = $('#auth-screen');
  const appScreen = $('#app-screen');
  const chatScreen = $('#chat-screen');
  const convList = $('#conv-list');
  const msgArea = $('#messages-area');
  
  let ME = null;
  let CURRENT_PEER = null;
  let CHANNEL = null;
  let isSignUp = false;

  // --- AUTH ---
  $('#btn-toggle').onclick = () => {
    isSignUp = !isSignUp;
    $('#btn-login').textContent = isSignUp ? "S'INSCRIRE" : "SE CONNECTER";
    $('#btn-toggle').textContent = isSignUp ? "J'ai déjà un compte" : "CRÉER UN COMPTE";
    $('#pseudo').style.display = isSignUp ? 'block' : 'none';
  };

  $('#auth-form').onsubmit = async (e) => {
    e.preventDefault();
    if (!SB) return alert("Config Supabase manquante");
    const email = $('#email').value.trim();
    const pass = $('#password').value;
    const pseudo = $('#pseudo').value.trim();
    
    try {
      if (isSignUp) {
        const { error } = await SB.auth.signUp({ email, password: pass, options: { data: { pseudo: pseudo || email.split('@')[0] } } });
        if (error) throw error;
        // Auto login attempt for demo
        await SB.auth.signInWithPassword({ email, password: pass });
      } else {
        const { error } = await SB.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
      }
    } catch (err) {
      $('#auth-error').textContent = err.message;
    }
  };

  // --- SESSION ---
  async function init() {
    if (!SB) return;
    const { data: { session } } = await SB.auth.getSession();
    if (session) {
      ME = session.user;
      showApp();
    } else {
      authScreen.classList.add('active');
      appScreen.classList.remove('active');
    }
    SB.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN') { ME = session.user; showApp(); }
      if (event === 'SIGNED_OUT') location.reload();
    });
  }

  async function showApp() {
    authScreen.classList.remove('active');
    appScreen.classList.add('active');
    await SB.from('profiles').update({ status: 'online' }).eq('id', ME.id);
    loadConversations();
    
    // Global presence listener
    SB.channel('global-presence')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, () => loadConversations())
      .subscribe();
  }

  // --- CONVERSATIONS (ÉCRAN 48) ---
  async function loadConversations() {
    const { data: users } = await SB.from('profiles').select('*').neq('id', ME.id);
    convList.innerHTML = "";
    
    if (!users || users.length === 0) {
      convList.innerHTML = '<div style="text-align:center; color:#666; margin-top:50px;">Aucun autre utilisateur.<br>Créez un 2ème compte pour tester.</div>';
      return;
    }

    users.forEach(u => {
      const div = document.createElement('div');
      div.className = 'conv-item';
      // Status logic for Corona
      const statusClass = u.status === 'online' ? 'status-online' : u.status === 'busy' ? 'status-busy' : u.status === 'dnd' ? 'status-dnd' : 'status-offline';
      
      div.innerHTML = `
        <div class="avatar ${statusClass}">
          <div style="width:100%;height:100%;border-radius:50%;background:linear-gradient(135deg, #374151, #111827); display:grid; place-items:center; font-weight:bold; color:#fff;">${u.pseudo.charAt(0).toUpperCase()}</div>
          <div class="corona"></div>
          <div class="star-indicator">✦</div>
        </div>
        <div class="conv-info">
          <div class="conv-name">${u.pseudo}</div>
          <div class="conv-last">Cliquer pour discuter...</div>
        </div>
        <div class="conv-meta">
          <span class="conv-time">${new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</span>
        </div>
      `;
      div.onclick = () => openChat(u);
      convList.appendChild(div);
    });
  }

  // --- CHAT (ÉCRAN 49 & 50) ---
  async function openChat(peer) {
    CURRENT_PEER = peer;
    $('#peer-name').textContent = peer.pseudo;
    $('#peer-status-text').textContent = peer.status === 'online' ? 'En ligne' : peer.status;
    $('#peer-status-text').style.color = peer.status === 'online' ? 'var(--success)' : 'var(--text-dim)';
    
    appScreen.classList.remove('active');
    chatScreen.classList.add('active');
    msgArea.innerHTML = "";

    const { data: convId } = await SB.rpc('create_direct_conversation', { peer: peer.id });
    if (!convId) return alert("Erreur conversation");

    // Load history
    const { data: msgs } = await SB.from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true });
    if (msgs) msgs.forEach(m => renderMessage(m, false));

    // Realtime
    if (CHANNEL) CHANNEL.unsubscribe();
    CHANNEL = SB.channel('chat:' + convId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, (payload) => {
        renderMessage(payload.new, true);
        if (payload.new.sender_id !== ME.id) SB.from('messages').update({ state: 'read' }).eq('id', payload.new.id);
      })
      .subscribe();
      
    chatScreen.dataset.convId = convId;
  }

  // --- PROTOCOLE DE LUMIÈRE (ÉCRAN 50) ---
  function renderMessage(msg, animate) {
    const isMe = msg.sender_id === ME.id;
    const row = document.createElement('div');
    row.className = `msg-row ${isMe ? 'me' : ''}`;
    
    const bubble = document.createElement('div');
    bubble.className = `bubble ${isMe ? 'out' : 'in'}`;
    
    // Split text for animation
    const textSpan = document.createElement('span');
    textSpan.className = 'text-content';
    if (animate && isMe) {
       // Animation sortie: lettres une par une
       textSpan.innerHTML = msg.body.split('').map(c => `<span class="char">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
       bubble.appendChild(textSpan);
       row.appendChild(bubble);
       msgArea.appendChild(row);
       msgArea.scrollTop = msgArea.scrollHeight;
       
       // Trigger animations sequence
       setTimeout(() => {
         bubble.classList.add('lit');
         let delay = 0;
         bubble.querySelectorAll('.char').forEach(c => { c.style.animationDelay = `${delay}s`; delay += 0.03; });
       }, 10);
       
       setTimeout(() => bubble.classList.add('sent'), 300); // Onde
       setTimeout(() => {
         bubble.classList.remove('sent');
         bubble.classList.add('received'); // Halo (simulé reçu)
         const tick = document.createElement('div'); tick.className = 'tick'; tick.textContent = '✓'; bubble.appendChild(tick);
       }, 800);
       setTimeout(() => {
         bubble.classList.remove('received');
         bubble.classList.add('read'); // Étoile
         bubble.querySelector('.tick').textContent = ''; 
       }, 2000);

    } else {
      // Message historique ou entrant
      textSpan.textContent = msg.body;
      bubble.appendChild(textSpan);
      const tick = document.createElement('div'); 
      tick.className = 'tick'; 
      if (isMe) {
        tick.textContent = msg.state === 'read' ? '' : '✓';
        if (msg.state === 'read') bubble.classList.add('read');
      }
      bubble.appendChild(tick);
      row.appendChild(bubble);
      msgArea.appendChild(row);
      msgArea.scrollTop = msgArea.scrollHeight;
      
      if (animate && !isMe) {
        // Animation entrée: Halo direct
        bubble.classList.add('received');
        setTimeout(() => {
           bubble.classList.remove('received');
           bubble.classList.add('read');
           bubble.querySelector('.tick').textContent = '';
        }, 1500);
      }
    }
  }

  // --- SEND ---
  $('#btn-send').onclick = async () => {
    const txt = $('#msg-input').value.trim();
    if (!txt || !chatScreen.dataset.convId) return;
    $('#msg-input').value = "";
    
    // Optimistic UI
    renderMessage({ sender_id: ME.id, body: txt, state: 'sending' }, true);
    
    await SB.from('messages').insert({
      conversation_id: chatScreen.dataset.convId,
      sender_id: ME.id,
      body: txt,
      state: 'sent'
    });
  };

  $('#btn-back').onclick = () => {
    chatScreen.classList.remove('active');
    appScreen.classList.add('active');
    if (CHANNEL) CHANNEL.unsubscribe();
  };

  init();
})();
