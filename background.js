chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "fetchWord") {
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${request.word}`)
      .then(r => { if (!r.ok) throw new Error("Word not found"); return r.json(); })
      .then(data => sendResponse({ success: true, data }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (request.action === "fetchTranslations") {
    const q = encodeURIComponent(request.word);
    const gtx = tl => `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${tl}&dt=t&q=${q}`;
    Promise.all([
      fetch(gtx('zh-CN')).then(r => r.json()),
      fetch(gtx('ja')).then(r => r.json())
    ])
      .then(([zh, ja]) => sendResponse({
        zh: zh?.[0]?.[0]?.[0] || '—',
        ja: ja?.[0]?.[0]?.[0] || '—'
      }))
      .catch(() => sendResponse({ zh: '—', ja: '—' }));
    return true;
  }
});
