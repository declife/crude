let currentPopup = null;

/**
 * Listen for double-click events to trigger word lookup
 */
function sendMsg(msg) {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(msg, (response) => {
        if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
        else resolve(response);
      });
    } catch (err) {
      reject(err);
    }
  });
}

document.addEventListener('dblclick', async (e) => {
  const selection = window.getSelection().toString().trim();

  if (!selection || !/^[a-zA-Z]+$/.test(selection)) return;

  const x = e.pageX;
  const y = e.pageY;

  let preferredAccent = 'us';
  try {
    const settings = await chrome.storage.sync.get({ accent: 'us' });
    preferredAccent = settings.accent;
  } catch {
    // storage unavailable — continue with default 'us'
  }

  try {
    const [wordRes, transRes] = await Promise.all([
      sendMsg({ action: "fetchWord", word: selection }),
      sendMsg({ action: "fetchTranslations", word: selection })
    ]);
    if (wordRes && wordRes.success) {
      showPopup(x, y, selection, wordRes.data, preferredAccent, transRes || { zh: '—', ja: '—' });
    }
  } catch {
    return;
  }
});

// Improved extraction function
function getBestPhonetic(data) {
  for (const entry of data) {
    if (entry.phonetic) return entry.phonetic;
    if (entry.phonetics && entry.phonetics.length > 0) {
      const found = entry.phonetics.find(p => p.text && p.text.length > 2);
      if (found) return found.text;
    }
  }
  return "No IPA";
}

// Extract separate US and UK phonetics by inspecting audio URL hints
function getPhoneticsByAccent(data) {
  let us = null, uk = null;
  for (const entry of data) {
    if (entry.phonetics) {
      for (const p of entry.phonetics) {
        if (!p.text) continue;
        if (!us && p.audio && p.audio.includes('-us.')) us = p.text;
        if (!uk && p.audio && p.audio.includes('-uk.')) uk = p.text;
      }
    }
  }
  const fallback = getBestPhonetic(data);
  return { us: us || fallback, uk: uk || fallback };
}

/**
 * Create and display the phonetic and definition popup
 */
function showPopup(x, y, word, data, accent, translations) {
  if (currentPopup) currentPopup.remove();

  const entry = data[0];
  const phonetics = getPhoneticsByAccent(data);
  let currentAccent = accent;

  const meaningsHtml = entry.meanings.slice(0, 2).map(m => `
    <div class="ipa-meaning-item">
      <span class="ipa-pos">${m.partOfSpeech}</span>
      <span class="ipa-def">${m.definitions[0].definition}</span>
    </div>
  `).join('');

  const popup = document.createElement('div');
  popup.className = 'ipa-helper-popup';
  popup.style.left = `${x}px`;
  popup.style.top = `${y + 20}px`;

  popup.innerHTML = `
    <div class="ipa-container">
      <div class="ipa-top-row">
        <div class="ipa-word-info">
          <div class="ipa-word">${entry.word}</div>
          <div class="ipa-symbol-stack">
            <div class="ipa-row-raw">
              <span class="ipa-symbol-raw"></span>
              <small class="ipa-label">IPA</small>
              <div class="ipa-accent-toggle">
                <button class="ipa-accent-btn" data-accent="us">US</button>
                <button class="ipa-accent-btn" data-accent="uk">UK</button>
              </div>
            </div>
          </div>
        </div>
        <button class="ipa-play-btn" title="Play Pronunciation">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
          </svg>
        </button>
      </div>
      <hr class="ipa-divider">
      <div class="ipa-meanings-list">
        ${meaningsHtml}
      </div>
      <hr class="ipa-divider">
      <div class="ipa-translations">
        <div class="ipa-trans-row">
          <span class="ipa-trans-lang">中文</span>
          <span class="ipa-trans-text">${translations.zh}</span>
        </div>
        <div class="ipa-trans-row">
          <span class="ipa-trans-lang">日本語</span>
          <span class="ipa-trans-text">${translations.ja}</span>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(popup);
  currentPopup = popup;

  function renderPhonetics() {
    const rawIPA = phonetics[currentAccent];
    popup.querySelector('.ipa-symbol-raw').textContent = rawIPA;
    popup.querySelectorAll('.ipa-accent-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.accent === currentAccent);
    });
  }

  renderPhonetics();

  popup.querySelectorAll('.ipa-accent-btn').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      currentAccent = btn.dataset.accent;
      try { chrome.storage.sync.set({ accent: currentAccent }); } catch {}
      renderPhonetics();
    };
  });

  popup.querySelector('.ipa-play-btn').onclick = (e) => {
    e.stopPropagation();
    playLocalAudio(entry.word, currentAccent);
  };
}

/**
 * Use Web Speech API for local pronunciation to bypass CSP issues
 */
function playLocalAudio(text, accent) {
  window.speechSynthesis.cancel(); // Clear queue

  const utterance = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  
  // Target specific English dialects
  const targetLang = accent === 'us' ? 'en-US' : 'en-GB';
  let voice = voices.find(v => v.lang === targetLang && v.name.includes('Google'));
  
  if (!voice) {
    voice = voices.find(v => v.lang.startsWith(targetLang));
  }

  if (voice) utterance.voice = voice;
  utterance.rate = 0.85; 
  window.speechSynthesis.speak(utterance);
}

// Global click listener to close the popup when clicking elsewhere
document.addEventListener('mousedown', (e) => {
  if (currentPopup && !currentPopup.contains(e.target)) {
    currentPopup.remove();
    currentPopup = null;
  }
});

// Pre-load voices for SpeechSynthesis
window.speechSynthesis.getVoices();
