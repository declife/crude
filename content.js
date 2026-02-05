let currentPopup = null;

/**
 * Listen for double-click events to trigger word lookup
 */
document.addEventListener('dblclick', async (e) => {
  const selection = window.getSelection().toString().trim();
  
  // Only process pure English words
  if (!selection || !/^[a-zA-Z]+$/.test(selection)) return;

  const x = e.pageX;
  const y = e.pageY;

  // FIX: Properly fetch user settings (accent preference) from storage
  const settings = await chrome.storage.sync.get({ accent: 'us' });
  const preferredAccent = settings.accent;

  // Send message to background script to fetch word data from API
  chrome.runtime.sendMessage({ action: "fetchWord", word: selection }, (response) => {
    if (response && response.success) {
      showPopup(x, y, selection, response.data, preferredAccent);
    }
  });
});

/**
 * Simplifies technical IPA symbols into more intuitive characters.
 * This makes it easier for casual learners to grasp the pronunciation at a glance.
 */
function simplifyIPA(ipa) {
  if (!ipa || ipa === "No IPA") return "------";

  // Remove the surrounding slashes /.../ if present
  let simple = ipa.replace(/\//g, '');

  const map = {
    // Vowels & Diphthongs
    'eɪ': 'ei',   // face -> feis
    'aɪ': 'ai',   // price -> prais
    'ɔɪ': 'oi',   // choice -> chois
    'aʊ': 'au',   // mouth -> mauth
    'əʊ': 'ou',   // goat -> gout
    'oʊ': 'ou',   // goat (US)
    'ɪə': 'ir',   // near
    'eə': 'er',   // square
    'ʊə': 'ur',   // cure
    'ɒ':  'o',    // lot (UK)
    'ɔː': 'or',   // thought
    'ɑː': 'aa',   // palm
    'uː': 'oo',   // goose
    'iː': 'ee',   // fleece
    'ɜː': 'ur',   // nurse
    'æ':  'a',    // cat
    'ɛ':  'e',    // dress

    // Consonants
    'ɹ':  'r',    // alveolar approximant -> standard r
    'ɡ':  'g',    // single-story g
    'ʃ':  'sh',   // shoe
    'tʃ': 'ch',   // cherry
    'ʒ':  'zh',   // measure
    'dʒ': 'j',    // judge
    'θ':  'th',   // thing
    'ð':  'th',   // this
    'ŋ':  'ng'    // sing
  };

  // Replace symbols based on the map
  Object.keys(map).forEach(key => {
    const regex = new RegExp(key, 'g');
    simple = simple.replace(regex, map[key]);
  });

  // Remove stress marks (ˈ and ˌ) for the "Human" version to keep it clean
  simple = simple.replace(/[ˈˌ]/g, '');

  return `/${simple}/`;
}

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

/**
 * Create and display the phonetic and definition popup
 */
function showPopup(x, y, word, data, accent) {
  if (currentPopup) currentPopup.remove();

  const entry = data[0];
  
  // 1. Get accurate IPA from API data
  const rawIPA = getBestPhonetic(data);
  
  // 2. Generate human-friendly phonetic (requires the simplifyIPA function defined elsewhere)
  const simplifiedIPA = typeof simplifyIPA === 'function' ? simplifyIPA(rawIPA) : rawIPA;
  
  // 3. Format the definitions (Word Meanings)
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
            <div class="ipa-row-easy">
              <span class="ipa-symbol-easy">${simplifiedIPA}</span>
              <small class="ipa-label">Human</small>
            </div>
            <div class="ipa-row-raw">
              <span class="ipa-symbol-raw">${rawIPA}</span>
              <small class="ipa-label">IPA</small>
              <span class="ipa-accent-tag">${accent.toUpperCase()}</span>
            </div>
          </div>
        </div>
        <button class="ipa-play-btn" title="Play Pronunciation">🔊</button>
      </div>
      <hr class="ipa-divider">
      <div class="ipa-meanings-list">
        ${meaningsHtml}
      </div>
    </div>
  `;

  document.body.appendChild(popup);
  currentPopup = popup;

  // Bind the local TTS engine to the play button
  const btn = popup.querySelector('.ipa-play-btn');
  btn.onclick = (e) => {
    e.stopPropagation();
    playLocalAudio(entry.word, accent);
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
