// NOTIFICACHAN
// O sojado teme o notificado
// Vibe codado com Muses
// O N É BASEADO E O ANÃO TAMBÉM.

(() => {
  'use strict';

  function init() {
  if (!document.body || document.getElementById('mia-notify-root')) return;

  const STORAGE_KEY = 'mia1500chanNotificationsV1';
  const PENDING_KEY = 'mia1500chanPendingPostV1';
  const POLL_MS = 60_000;
  const MAX_TRACKED = 100;
  const MAX_NOTIFICATIONS = 100;
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

  const now = () => Date.now();
  const pathParts = () => location.pathname.split('/').filter(Boolean);

  function currentBoard() {
    const parts = pathParts();
    return parts[0] || null;
  }

  function currentThreadId() {
    const parts = pathParts();
    if (parts[1] === 'res' && parts[2]) {
      const id = Number.parseInt(parts[2], 10);
      return Number.isFinite(id) ? id : null;
    }
    return null;
  }

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        tracked: Array.isArray(parsed.tracked) ? parsed.tracked : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        open: Boolean(parsed.open),
        settingsOpen: false,
        settings: {
          sound: parsed.settings?.sound || 'chime',
          volume: Number.isFinite(parsed.settings?.volume) ? parsed.settings.volume : 0.5,
          customUrl: parsed.settings?.customUrl || '',
          theme: parsed.settings?.theme || 'auto'
        }
      };
    } catch {
      return { tracked: [], notifications: [], open: false, settingsOpen: false, settings: { sound: 'chime', volume: 0.5, customUrl: '', theme: 'auto' } };
    }
  }

  let state = loadState();
  let polling = false;

  function prune() {
    const cutoff = now() - MAX_AGE_MS;
    state.tracked = state.tracked
      .filter(item => item && item.board && item.threadId && item.postId && item.addedAt >= cutoff)
      .slice(-MAX_TRACKED);
    state.notifications = state.notifications
      .filter(item => item && item.id && item.createdAt >= cutoff)
      .slice(-MAX_NOTIFICATIONS);
  }

  function save() {
    prune();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function keyOf(board, threadId, postId) {
    return `${board}:${threadId}:${postId}`;
  }

  function isTracked(board, threadId, postId) {
    return state.tracked.some(item => keyOf(item.board, item.threadId, item.postId) === keyOf(board, threadId, postId));
  }

  function trackPost(board, threadId, postId, options = {}) {
    board = String(board || '').replace(/^\/|\/$/g, '');
    threadId = Number(threadId);
    postId = Number(postId);
    if (!board || !threadId || !postId) return false;
    if (isTracked(board, threadId, postId)) return false;

    state.tracked.push({
      board,
      threadId,
      postId,
      addedAt: now(),
      // Post recém-feito: só avisa respostas posteriores a ele.
      // Post marcado manualmente: a primeira leitura vira base, sem despejar respostas antigas.
      maxReplyId: options.assumeNew ? postId : 0,
      baselineDone: Boolean(options.assumeNew),
      dead: false
    });
    save();
    render();
    return true;
  }

  function untrackPost(board, threadId, postId) {
    const key = keyOf(board, Number(threadId), Number(postId));
    state.tracked = state.tracked.filter(item => keyOf(item.board, item.threadId, item.postId) !== key);
    save();
    render();
    refreshTrackButtons();
  }

  const style = document.createElement('style');
  style.textContent = `
    #mia-notify-root, #mia-notify-root *{ box-sizing:border-box; }
    #mia-notify-root{
      position:fixed; right:14px; bottom:18px; z-index:2147483000;
      width:auto; font-family:Arial,sans-serif; pointer-events:none;
    }
    #mia-notify-panel{
      pointer-events:auto; width:auto; display:flex; flex-direction:column;
      background:var(--mia-bg,rgba(46,0,0,.97)); color:var(--mia-text,rgb(241,239,196));
      border:1px solid var(--mia-border,rgb(125,120,96));
      border-radius:999px; box-shadow:0 6px 24px rgba(0,0,0,.45);
      overflow:hidden;
    }
    #mia-notify-root.open #mia-notify-panel{
      width:min(320px,calc(100vw - 28px)); max-width:calc(100vw - 28px);
      max-height:min(540px,72vh);
      border-radius:12px;
    }
    #mia-notify-root:not(.open) #mia-notify-title,
    #mia-notify-root:not(.open) #mia-notify-clear,
    #mia-notify-root:not(.open) #mia-notify-gear,
    #mia-notify-root:not(.open) #mia-notify-list,
    #mia-notify-root:not(.open) #mia-notify-foot{ display:none; }
    #mia-notify-head{
      display:flex; align-items:center; gap:8px; padding:6px; min-width:0;
    }
    #mia-notify-root.open #mia-notify-head{
      padding:10px; border-bottom:1px solid var(--mia-border,rgba(196,188,145,.35));
    }
    #mia-notify-toggle{
      display:grid; place-items:center;
      flex:0 0 34px; width:34px; height:34px; border-radius:8px;
      border:1px solid var(--mia-border,rgb(125,120,96)); background:var(--mia-button-bg,rgb(196,188,145));
      color:var(--mia-button-text,rgb(59,56,41)); cursor:pointer; font-size:17px; position:relative;
    }
    #mia-notify-badge{
      position:absolute; top:-7px; right:-7px; min-width:18px; height:18px;
      padding:0 4px; border-radius:999px; background:#c62828; color:#fff;
      font-size:11px; line-height:18px; font-weight:bold; display:none;
    }
    #mia-notify-title{ font-weight:bold; font-size:14px; flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; }
    #mia-notify-clear{
      border:1px solid var(--mia-border,rgb(125,120,96)); background:transparent;
      color:var(--mia-text,rgb(241,239,196)); border-radius:6px; padding:5px 7px; cursor:pointer;
    }
    #mia-notify-list{ overflow-y:auto; padding:8px; flex:1; min-height:0; }
    .mia-notify-empty{ opacity:.75; font-size:13px; line-height:1.45; padding:8px 4px; }
    .mia-notify-item{
      display:block; text-decoration:none !important; color:var(--mia-text,rgb(241,239,196)) !important;
      border:1px solid var(--mia-border,rgba(196,188,145,.35)); border-radius:8px;
      padding:9px; margin-bottom:8px; background:rgba(255,255,255,.035);
    }
    .mia-notify-item:hover{ background:rgba(255,255,255,.08); }
    .mia-notify-item.unread{ border-color:var(--mia-accent,rgb(247,119,110)); }
    .mia-notify-item strong{ display:block; font-size:13px; margin-bottom:3px; }
    .mia-notify-item span{ display:block; font-size:12px; opacity:.78; line-height:1.4; }
    #mia-notify-foot{
      display:none;
      padding:8px 10px; font-size:11px;
      border-top:1px solid var(--mia-border,rgba(196,188,145,.25)); line-height:1.35;
    }
    #mia-notify-root.settings-open #mia-notify-foot{ display:block; }
    #mia-notify-gear{
      border:1px solid var(--mia-border,rgb(125,120,96)); background:transparent;
      color:var(--mia-text,rgb(241,239,196)); border-radius:6px; padding:5px 7px; cursor:pointer;
    }
    #mia-notify-settings{ display:grid; gap:7px; }
    #mia-notify-settings label{ display:flex; align-items:center; gap:7px; }
    #mia-notify-settings select,
    #mia-notify-settings input[type="url"]{
      flex:1; width:100%; min-width:0; background:var(--mia-bg,rgb(46,0,0)); color:var(--mia-text,rgb(241,239,196));
      border:1px solid var(--mia-border,rgb(125,120,96)); border-radius:6px; padding:5px;
    }
    #mia-notify-settings input[type="range"]{ flex:1; }
    #mia-notify-test{
      border:1px solid var(--mia-border,rgb(125,120,96)); background:var(--mia-button-bg,rgb(196,188,145));
      color:var(--mia-button-text,rgb(59,56,41)); border-radius:6px; padding:5px 9px; cursor:pointer;
    }
    .mia-notify-note{ opacity:.72; }
    .mia-track-btn{
      margin-left:6px; border:1px solid rgba(125,120,96,.8);
      background:var(--mia-bg,rgba(46,0,0,.75)); color:var(--mia-text,rgb(241,239,196));
      border-radius:999px; padding:1px 7px; cursor:pointer; font-size:11px;
      vertical-align:middle;
    }
    .mia-track-btn.tracked{ background:var(--mia-button-bg,rgb(196,188,145)); color:var(--mia-button-text,rgb(59,56,41)); }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.id = 'mia-notify-root';
  root.innerHTML = `
    <div id="mia-notify-panel" aria-label="Notificações de respostas">
      <div id="mia-notify-head">
        <button id="mia-notify-toggle" type="button" title="Abrir/fechar notificações">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5S10.5 3.17 10.5 4v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg><span id="mia-notify-badge"></span>
        </button>
        <div id="mia-notify-title">NOTIFICACHAN</div>
        <button id="mia-notify-clear" type="button">Limpar</button>
        <button id="mia-notify-gear" type="button" title="Configurações">⚙️</button>
      </div>
      <div id="mia-notify-list"></div>
      <div id="mia-notify-foot">
        <div id="mia-notify-settings">
          <label>Tema
            <select id="mia-notify-theme"></select>
          </label>
          <label>Som
            <select id="mia-notify-sound">
              <option value="none">Sem som</option>
              <option value="beep">Bip curto</option>
              <option value="chime">Sino</option>
              <option value="double">Dois toques</option>
              <option value="custom">URL personalizada</option>
            </select>
            <button id="mia-notify-test" type="button">Testar</button>
          </label>
          <label id="mia-notify-custom-row">URL
            <input id="mia-notify-custom-url" type="url" placeholder="https://.../som.mp3">
          </label>
          <label>Volume
            <input id="mia-notify-volume" type="range" min="0" max="1" step="0.05">
          </label>
          <div class="mia-notify-note">Posts marcados com 🔔 são acompanhados a cada minuto enquanto uma aba do site estiver aberta.</div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(root);


  const THEME_PRESETS = {
    'Yotsuba B': ['#d6daf0','#000000','#b7c5d9','#34345c','#9988ee','#000000'],
    Yotsuba: ['#f0e0d6','#800000','#d9bfb7','#0000ff','#eeaa88','#800000'],
    'Café': ['#ebe5b5','#161616','#95b195','#000000','#fd3c3c','#ffffff'],
    Preto: ['#000000','#ffffff','#444444','#ffffff','#222222','#ffffff'],
    Branco: ['#ffffff','#000000','#cccccc','#0000ee','#eeeeee','#000000']
  };

  function usableColor(color, fallback) {
    return color && color !== 'transparent' && !/^rgba\([^)]*,\s*0\)$/.test(color) ? color : fallback;
  }

  function applyThemeColors() {
    const preset = THEME_PRESETS[state.settings.theme];
    if (preset) {
      const [bg, text, border, accent, buttonBg, buttonText] = preset;
      root.style.setProperty('--mia-bg', bg);
      root.style.setProperty('--mia-text', text);
      root.style.setProperty('--mia-border', border);
      root.style.setProperty('--mia-accent', accent);
      root.style.setProperty('--mia-button-bg', buttonBg);
      root.style.setProperty('--mia-button-text', buttonText);
      const panel = root.querySelector('#mia-notify-panel');
      panel.style.setProperty('background', bg, 'important');
      panel.style.setProperty('color', text, 'important');
      panel.style.setProperty('border-color', border, 'important');
      document.querySelectorAll('.mia-track-btn').forEach(button => {
        button.style.setProperty('--mia-bg', bg);
        button.style.setProperty('--mia-text', text);
        button.style.setProperty('--mia-border', border);
        button.style.setProperty('--mia-button-bg', buttonBg);
        button.style.setProperty('--mia-button-text', buttonText);
      });
      return;
    }
    const bodyStyle = getComputedStyle(document.body);
    const post = document.querySelector('div.post.reply, div.post.op, .post');
    const postStyle = post ? getComputedStyle(post) : bodyStyle;
    const link = document.querySelector('.boardlist a, a');
    const linkStyle = link ? getComputedStyle(link) : bodyStyle;
    const headerCell = document.querySelector('form table tr th');
    const headerStyle = headerCell ? getComputedStyle(headerCell) : postStyle;

    const bg = usableColor(postStyle.backgroundColor, usableColor(bodyStyle.backgroundColor, 'rgb(46,0,0)'));
    const text = usableColor(postStyle.color, usableColor(bodyStyle.color, 'rgb(241,239,196)'));
    const border = usableColor(postStyle.borderTopColor, usableColor(headerStyle.borderTopColor, 'rgb(125,120,96)'));
    const accent = usableColor(linkStyle.color, 'rgb(247,119,110)');
    const buttonBg = usableColor(headerStyle.backgroundColor, bg);
    const buttonText = usableColor(headerStyle.color, text);

    root.style.setProperty('--mia-bg', bg);
    root.style.setProperty('--mia-text', text);
    root.style.setProperty('--mia-border', border);
    root.style.setProperty('--mia-accent', accent);
    root.style.setProperty('--mia-button-bg', buttonBg);
    root.style.setProperty('--mia-button-text', buttonText);
    const panel = root.querySelector('#mia-notify-panel');
    panel.style.setProperty('background', bg, 'important');
    panel.style.setProperty('color', text, 'important');
    panel.style.setProperty('border-color', border, 'important');
    document.querySelectorAll('.mia-track-btn').forEach(button => {
      button.style.setProperty('--mia-bg', bg);
      button.style.setProperty('--mia-text', text);
      button.style.setProperty('--mia-border', border);
      button.style.setProperty('--mia-button-bg', buttonBg);
      button.style.setProperty('--mia-button-text', buttonText);
    });
  }

  applyThemeColors();
  setInterval(applyThemeColors, 3000);

  const listEl = root.querySelector('#mia-notify-list');
  const badgeEl = root.querySelector('#mia-notify-badge');

  function formatTime(timestamp) {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
    }).format(new Date(timestamp));
  }

  function render() {
    prune();
    root.classList.toggle('open', state.open);
    root.classList.toggle('settings-open', Boolean(state.open && state.settingsOpen));
    const unread = state.notifications.filter(item => !item.read).length;
    badgeEl.textContent = unread > 99 ? '99+' : String(unread);
    badgeEl.style.display = unread ? 'block' : 'none';

    if (!state.notifications.length) {
      listEl.innerHTML = `<div class="mia-notify-empty">
        Nenhuma resposta ainda.<br><br>
        ${state.tracked.length
          ? `Acompanhando ${state.tracked.length} post(s) seu(s).`
          : 'Use o botão 🔔 ao lado de um post para acompanhar respostas a ele.'}
      </div>`;
      return;
    }

    listEl.innerHTML = '';
    [...state.notifications].reverse().forEach(notification => {
      const link = document.createElement('a');
      link.className = `mia-notify-item${notification.read ? '' : ' unread'}`;
      link.href = notification.url;
      link.innerHTML = `
        <strong>Um anão respondeu em /${notification.board}/</strong>
        <span>Fio nº ${notification.threadId} · resposta nº ${notification.replyId}</span>
        <span>Seu post nº ${notification.postId} · ${formatTime(notification.createdAt)}</span>
      `;
      link.addEventListener('click', () => {
        notification.read = true;
        save();
      });
      listEl.appendChild(link);
    });
  }

  root.querySelector('#mia-notify-toggle').addEventListener('click', () => {
    state.open = !state.open;
    if (state.open) {
      state.notifications.forEach(item => { item.read = true; });
    }
    save();
    render();
  });

  root.querySelector('#mia-notify-clear').addEventListener('click', () => {
    state.notifications = [];
    save();
    render();
  });

  root.querySelector('#mia-notify-gear').addEventListener('click', () => {
    state.settingsOpen = !state.settingsOpen;
    render();
  });

  const themeSelect = root.querySelector('#mia-notify-theme');
  const soundSelect = root.querySelector('#mia-notify-sound');
  const customRow = root.querySelector('#mia-notify-custom-row');
  const customUrlInput = root.querySelector('#mia-notify-custom-url');
  const volumeInput = root.querySelector('#mia-notify-volume');
  let audioContext = null;

  function syncSettingsUI() {
    if (!themeSelect.options.length) {
      themeSelect.innerHTML = '<option value="auto">Automático</option>' +
        Object.keys(THEME_PRESETS).map(name => `<option value="${name}">${name}</option>`).join('');
    }
    themeSelect.value = state.settings.theme || 'auto';
    soundSelect.value = state.settings.sound;
    customUrlInput.value = state.settings.customUrl || '';
    volumeInput.value = String(state.settings.volume);
    customRow.style.display = state.settings.sound === 'custom' ? 'flex' : 'none';
  }

  function tone(frequency, startOffset, duration, type = 'sine') {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    audioContext ||= new AudioCtor();
    if (audioContext.state === 'suspended') audioContext.resume();
    const start = audioContext.currentTime + startOffset;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, state.settings.volume * 0.25), start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  function playNotificationSound() {
    const { sound, customUrl, volume } = state.settings;
    if (sound === 'none' || volume <= 0) return;
    if (sound === 'custom') {
      if (!customUrl) return;
      const audio = new Audio(customUrl);
      audio.volume = volume;
      audio.play().catch(() => {});
      return;
    }
    if (sound === 'beep') tone(880, 0, 0.16, 'square');
    else if (sound === 'double') { tone(740, 0, 0.14); tone(988, 0.17, 0.18); }
    else { tone(1046, 0, 0.32); tone(1568, 0.08, 0.38); }
  }

  themeSelect.addEventListener('change', () => {
    state.settings.theme = themeSelect.value;
    save();
    applyThemeColors();
  });
  soundSelect.addEventListener('change', () => {
    state.settings.sound = soundSelect.value;
    save();
    syncSettingsUI();
    playNotificationSound();
  });
  customUrlInput.addEventListener('change', () => {
    state.settings.customUrl = customUrlInput.value.trim();
    save();
  });
  volumeInput.addEventListener('input', () => {
    state.settings.volume = Number(volumeInput.value);
    save();
  });
  root.querySelector('#mia-notify-test').addEventListener('click', playNotificationSound);
  syncSettingsUI();

  function postInfoFromElement(postEl) {
    if (!postEl) return null;
    const rawId = postEl.id || '';
    const idMatch = rawId.match(/(?:reply_|op_)?(\d+)$/);
    let postId = idMatch ? Number(idMatch[1]) : null;

    const postNoLinks = [...postEl.querySelectorAll('a.post_no')];
    if (!postId) {
      for (const link of postNoLinks) {
        const match = (link.getAttribute('href') || '').match(/#(\d+)$/);
        if (match) { postId = Number(match[1]); break; }
      }
    }
    if (!postId) return null;

    let threadId = currentThreadId();
    if (!threadId) {
      // No índice/catálogo, o OP é o próprio fio. Em respostas exibidas no índice,
      // procura um link para /res/<fio>.html dentro do post.
      if (postEl.classList.contains('op')) {
        threadId = postId;
      } else {
        const threadLink = postEl.querySelector('a[href*="/res/"]');
        const match = threadLink && (t
