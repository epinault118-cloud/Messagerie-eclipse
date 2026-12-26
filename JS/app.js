
(function() {
  const CFG = window.ECLIPSE_CFG || {};
  let SB = null;
  if (CFG.url && CFG.anonKey) try { SB = supabase.createClient(CFG.url, CFG.anonKey); } catch(e) {}
  const $ = s => document.querySelector(s);
  let ME = null;

  $('#btn-toggle').onclick = () => {
    const isSignUp = $('#pseudo').style.display === 'none';
    $('#pseudo').style.display = isSignUp ? 'block' : 'none';
    $('#btn-login').textContent = isSignUp ? "S'INSCRIRE" : "SE CONNECTER";
  };

  $('#auth-form').onsubmit = async (e) => {
    e.preventDefault();
    if (!SB) return alert("Erreur Supabase");
    const email = $('#email').value, pass = $('#password').value, pseudo = $('#pseudo').value;
    try {
      if ($('#pseudo').style.display !== 'none') {
        await SB.auth.signUp({ email, password: pass, options: { data: { pseudo } } });
        await SB.auth.signInWithPassword({ email, password: pass });
      } else {
        await SB.auth.signInWithPassword({ email, password: pass });
      }
    } catch (err) { $('#auth-error').textContent = err.message; }
  };

  async function init() {
    if (!SB) return;
    const { data: { session } } = await SB.auth.getSession();
    if (session) { ME = session.user; showApp(); }
    SB.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_IN') { ME = s.user; showApp(); } else location.reload(); });
  }

  async function showApp() {
    $('#auth-screen').classList.remove('active');
    $('#app-screen').classList.add('active');
    await SB.from('profiles').update({ status: 'online' }).eq('id', ME.id);
    loadConversations();
  }

  async function loadConversations() {
    const { data: users } = await SB.from('profiles').select('*').neq('id', ME.id);
    const list = $('#conv-list'); list.innerHTML = "";
    if (!users || !users.length) { list.innerHTML = '<div style="text-align:center;color:#666;margin-top:50px">Aucun ami. Créez un 2ème compte.</div>'; return; }
    users.forEach(u => {
      const div = document.createElement('div');
      div.className = 'conv-item'; // Style inline pour garantir l'affichage même si CSS échoue
      div.style.cssText = "display:flex;align-items:center;padding:12px;background:#111827;margin-bottom:8px;border-radius:12px;cursor:pointer;";
      div.innerHTML = `<div style="width:40px;height:40px;border-radius:50%;background:#374151;display:grid;place-items:center;margin-right:12px;font-weight:bold">${u.pseudo.charAt(0).toUpperCase()}</div><div><div style="font-weight:600">${u.pseudo}</div><div style="font-size:12px;color:#9CA3AF">En ligne</div></div>`;
      div.onclick = () => openChat(u);
      list.appendChild(div);
    });
  }

  async function openChat(peer) {
    $('#peer-name').textContent = peer.pseudo;
    $('#app-screen').classList.remove('active');
    $('#chat-screen').classList.add('active');
    $('#messages-area').innerHTML = "";
    const { data: convId } = await SB.rpc('create_direct_conversation', { peer: peer.id });
    if (!convId) return;
    const { data: msgs } = await SB.from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true });
    if (msgs) msgs.forEach(m => addMsg(m));
    SB.channel('chat:' + convId).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, p => addMsg(p.new)).subscribe();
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

  $('#btn-back').onclick = () => { $('#chat-screen').classList.remove('active'); $('#app-screen').classList.add('active'); };
  init();
})();
