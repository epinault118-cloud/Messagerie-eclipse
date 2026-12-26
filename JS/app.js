
(function() {
  const CFG = window.ECLIPSE_CFG || {};
  let SB = null;
  try { if (CFG.url && CFG.anonKey) SB = supabase.createClient(CFG.url, CFG.anonKey); } catch(e) {}

  const $ = s => document.querySelector(s);
  let ME = null;

  // --- NAVIGATION ---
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
    } else {
      showScreen('#auth-screen');
    }
    SB.auth.onAuthStateChange((e, s) => {
      if (e === 'SIGNED_IN') { ME = s.user; showScreen('#app-screen'); loadApp(); }
      if (e === 'SIGNED_OUT') location.reload();
    });
  }

  async function loadApp() {
    await SB.from('profiles').update({ status: 'online' }).eq('id', ME.id);
    loadConversations();
    // Ecoute globale statuts
    SB.channel('global-presence').on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadConversations()).subscribe();
  }

  // --- RENDU LISTE (ÉCRAN 48) ---
  async function loadConversations() {
    const list = $('#conv-list');
    list.innerHTML = "";
    const { data: users } = await SB.from('profiles').select('*').neq('id', ME.id);
    
    if (!users || !users.length) {
      list.innerHTML = '<div style="text-align:center; color:#5A7085; margin-top:40px">Aucun contact.<br>Créez un 2ème compte pour tester.</div>';
      return;
    }

    users.forEach(u => {
      // Détermination du statut visuel
      let statusClass = 'status-offline';
      let starIcon = '✦'; // Étoile 6 branches simplifiée
      if (u.status === 'online') statusClass = 'status-online';
      else if (u.status === 'busy') statusClass = 'status-busy';
      else if (u.status === 'dnd') statusClass = 'status-dnd';

      const div = document.createElement('div');
      div.className = 'conv-card';
      div.innerHTML = `
        <div class="avatar-eclipse ${statusClass}">
          <div class="avatar-ring"></div>
          <div class="avatar-core"></div>
          <div class="avatar-star">${starIcon}</div>
        </div>
        <div class="conv-info">
          <div class="conv-name">@${u.pseudo}</div>
          <div class="conv-msg">Cliquez pour discuter...</div>
        </div>
        <div class="conv-meta">
          <span class="conv-time">${new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</span>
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
    if (msgs) msgs.forEach(m => addMsg(m));

    if (CHANNEL) CHANNEL.unsubscribe();
    CHANNEL = SB.channel('chat:' + convId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, p => addMsg(p.new))
      .subscribe();
      
    $('#chat-screen').dataset.convId = convId;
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
    if (!txt) return;
    $('#msg-input').value = "";
    addMsg({ sender_id: ME.id, body: txt });
    await SB.from('messages').insert({ conversation_id: $('#chat-screen').dataset.convId, sender_id: ME.id, body: txt, state: 'sent' });
  };

  $('#btn-back-chat').onclick = () => {
    if (CHANNEL) CHANNEL.unsubscribe();
    showScreen('#app-screen');
  };

  init();
})();
