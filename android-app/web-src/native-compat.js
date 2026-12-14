(() => {
  if (window.SpeechRecognition || window.webkitSpeechRecognition) return;
  const plugin = window.top?.Capacitor?.Plugins?.SpeechRecognition;
  if (!plugin) return;

  class NativeSpeechRecognition {
    constructor() {
      this.lang = "ko-KR";
      this.continuous = false;
      this.interimResults = false;
      this.onstart = null;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this.active = false;
    }

    async start() {
      if (this.active) return;
      try {
        const permission = await plugin.checkPermissions();
        if (permission.speechRecognition !== "granted") await plugin.requestPermissions();
        this.active = true;
        this.onstart?.();
        const result = await plugin.start({ language: this.lang, maxResults: 3, partialResults: false, prompt: "말씀해 주세요" });
        const transcript = result?.matches?.[0] || "";
        if (transcript) this.onresult?.({ results: [[{ transcript, confidence: 1 }]] });
      } catch (error) {
        this.onerror?.({ error: "native-speech-error", message: error?.message || String(error) });
      } finally {
        this.active = false;
        this.onend?.();
      }
    }

    async stop() {
      try { await plugin.stop(); } catch {}
      this.active = false;
      this.onend?.();
    }

    abort() { return this.stop(); }
  }

  window.SpeechRecognition = NativeSpeechRecognition;
  window.webkitSpeechRecognition = NativeSpeechRecognition;
})();
