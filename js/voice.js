// Lecture vocale des questions (synthèse vocale du navigateur, voix française si disponible).
export function createVoice(getPrefs, onSpeaking = () => {}) {
  const ok = 'speechSynthesis' in globalThis && 'SpeechSynthesisUtterance' in globalThis;
  let voices = [];
  const load = () => { try { voices = speechSynthesis.getVoices().filter(v => /^fr(-|_|$)/i.test(v.lang)); } catch (e) { voices = []; } };
  if (ok) { load(); try { speechSynthesis.addEventListener('voiceschanged', load); } catch (e) {} }
  const pickVoice = () => { const p = getPrefs(); return voices.find(v => v.name === p.ttsVoice) || voices.find(v => /fr-FR/i.test(v.lang)) || voices[0] || null; };
  const api = {
    ok,
    voices: () => voices,
    /** Lit un texte ; interrompt la lecture précédente. */
    speak(text) {
      if (!ok || !text) return;
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(String(text));
        u.lang = 'fr-FR'; u.rate = Math.min(1.6, Math.max(.6, +getPrefs().ttsRate || 1));
        const v = pickVoice(); if (v) u.voice = v;
        u.onstart = () => onSpeaking(true); u.onend = () => onSpeaking(false); u.onerror = () => onSpeaking(false);
        speechSynthesis.speak(u);
      } catch (e) { onSpeaking(false); }
    },
    stop() { if (!ok) return; try { speechSynthesis.cancel(); } catch (e) {} onSpeaking(false); },
    /** Texte lu pour une question : énoncé, puis propositions si demandé. */
    questionText(q, opts, withOpts = getPrefs().ttsOpts !== false) {
      const t = String(q.q || '').replace(/[«»]/g, '');
      return withOpts && opts?.length ? `${t} … ${opts.map((o, i) => `Réponse ${'ABCD'[i]} : ${String(o).replace(/[«»]/g, '')}.`).join(' ')}` : t;
    }
  };
  return api;
}
