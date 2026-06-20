export const utils = {
    // Procesa coordenadas de cámara a matriz matemática
    processLandmarks: (landmarks) => {
        if (!landmarks) return [];
        return landmarks.flatMap(lm => [lm.x, lm.y, lm.z]);
    },
    
    // Motor Text-To-Speech
    speakText: (text, isMuted) => {
        if (isMuted || !text) return;
        let cleanText = text.replace(/\[.*?\]/g, '').trim();
        if (!cleanText) return;

        const synth = window.speechSynthesis;
        if (synth.speaking) synth.cancel();

        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.rate = 0.95;  
        utterance.pitch = 1.0;  
        utterance.volume = 1.0; 

        const voices = synth.getVoices();
        const premiumSpanishVoice = voices.find(voice => 
            (voice.lang.includes('es-ES') || voice.lang.includes('es-MX') || voice.lang.includes('es-US')) && 
            (voice.name.includes('Google') || voice.name.includes('Natural') || voice.name.includes('Multilingual'))
        );
        const basicSpanishVoice = voices.find(voice => voice.lang.startsWith('es'));

        if (premiumSpanishVoice) utterance.voice = premiumSpanishVoice;
        else if (basicSpanishVoice) utterance.voice = basicSpanishVoice;

        synth.speak(utterance);
    },

    // Sintetizador de Sonidos UI
    audioCtx: null,
    playSound: (type, isMuted) => {
        if (isMuted) return; 
        try {
            if (!utils.audioCtx) utils.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (utils.audioCtx.state === 'suspended') utils.audioCtx.resume();

            const osc = utils.audioCtx.createOscillator();
            const gainNode = utils.audioCtx.createGain();
            osc.connect(gainNode);
            gainNode.connect(utils.audioCtx.destination);

            if (type === 'send') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(600, utils.audioCtx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(100, utils.audioCtx.currentTime + 0.1);
                gainNode.gain.setValueAtTime(0.2, utils.audioCtx.currentTime);
                gainNode.gain.exponentialRampToValueAtTime(0.01, utils.audioCtx.currentTime + 0.1);
                osc.start(); osc.stop(utils.audioCtx.currentTime + 0.1);
            } else if (type === 'receive') {
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(440, utils.audioCtx.currentTime);
                osc.frequency.setValueAtTime(660, utils.audioCtx.currentTime + 0.1);
                gainNode.gain.setValueAtTime(0.1, utils.audioCtx.currentTime);
                gainNode.gain.linearRampToValueAtTime(0, utils.audioCtx.currentTime + 0.3);
                osc.start(); osc.stop(utils.audioCtx.currentTime + 0.3);
            } else if (type === 'mic-on') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(300, utils.audioCtx.currentTime);
                osc.frequency.setValueAtTime(500, utils.audioCtx.currentTime + 0.15);
                gainNode.gain.setValueAtTime(0.1, utils.audioCtx.currentTime);
                gainNode.gain.linearRampToValueAtTime(0, utils.audioCtx.currentTime + 0.2);
                osc.start(); osc.stop(utils.audioCtx.currentTime + 0.2);
            } else if (type === 'alarm') {
                // NUEVO: Sirena de Alerta Roja
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(800, utils.audioCtx.currentTime);
                osc.frequency.setValueAtTime(1200, utils.audioCtx.currentTime + 0.3);
                osc.frequency.setValueAtTime(800, utils.audioCtx.currentTime + 0.6);
                gainNode.gain.setValueAtTime(0.2, utils.audioCtx.currentTime);
                gainNode.gain.linearRampToValueAtTime(0, utils.audioCtx.currentTime + 0.8);
                osc.start(); osc.stop(utils.audioCtx.currentTime + 0.8);
            }
        } catch { console.log('Audio System Off'); }
    }
};

if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.getVoices();
