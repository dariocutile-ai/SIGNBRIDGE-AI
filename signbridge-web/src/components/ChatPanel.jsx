import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Hand,
  Maximize,
  MessageSquare,
  Mic,
  Minimize,
  Radio,
  Search,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import jsPDF from 'jspdf';
import 'jspdf-autotable';

import { apiService } from '../services/api';
import { useAIStreamingSocket } from '../hooks/useAIStreamingSocket';
import { utils } from '../utils/helpers';
import SignAvatar from './SignAvatar';

const VoiceVisualizer = ({ appLanguage }) => (
  <div className="flex h-full w-full items-center gap-3 rounded-xl border border-rose-400/30 bg-rose-500/20 px-4 backdrop-blur-md">
    <div className="flex h-6 items-center gap-1">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <motion.div
          key={i}
          animate={{ height: ['20%', '100%', '20%'] }}
          transition={{ repeat: Infinity, duration: 0.5 + (i % 3) * 0.2, ease: 'easeInOut', delay: i * 0.1 }}
          className="w-1 rounded-full bg-rose-400"
        />
      ))}
    </div>
    <span className="text-xs font-bold text-rose-300 sm:text-sm">
      {appLanguage === 'en' ? 'Listening to operator...' : 'Escuchando voz del operador...'}
    </span>
  </div>
);

const TypingDots = ({ appLanguage }) => (
  <div className="flex max-w-[210px] items-center gap-2 rounded-2xl rounded-bl-sm bg-slate-800/70 px-4 py-3">
    <span className="flex gap-1">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-sky-400" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
    <span className="text-xs font-bold text-slate-400">{appLanguage === 'en' ? 'Processing NLP...' : 'Procesando NLP...'}</span>
  </div>
);

const SemanticNlpMessage = ({ rawMessage, time, isMuted, appLanguage, settings = {} }) => {
  const cleanRawText = rawMessage.replace(/\[.*?\]/g, '').trim();
  const [status, setStatus] = useState('PROCESSING');
  const [displayText, setDisplayText] = useState('');
  const [finalText, setFinalText] = useState('');

  const getFallbackNlp = useCallback((text, lang) => {
    const t = text.toUpperCase();
    if (lang === 'en') {
      if (t.includes('AYUDA')) return 'I need help urgently.';
      if (t.includes('HOLA')) return 'Hello, good morning.';
      return `${t.charAt(0).toUpperCase()}${t.slice(1).toLowerCase()}.`;
    }
    if (t.includes('AYUDA') && t.includes('PODER')) return 'Â¿Me podrÃ­a ayudar, por favor?';
    if (t.includes('AYUDA')) return 'Necesito ayuda con urgencia.';
    if (t.includes('HOLA') && t.includes('DINERO')) return 'Hola, necesito hacer un retiro de dinero.';
    if (t.includes('HOLA')) return 'Hola, muy buenos dÃ­as.';
    return `${t.charAt(0).toUpperCase()}${t.slice(1).toLowerCase()}.`;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const processNLP = async () => {
      setStatus('PROCESSING');
      setDisplayText('');
      try {
        const provider = settings.offline_mode ? 'offline' : settings.ai_provider || 'auto';
        const data = await apiService.correctSignPhrase({
          text: cleanRawText,
          provider,
          model: settings.ai_model || null,
          sessionId: 'sign-translation',
          context: `Idioma=${appLanguage}; modo=${settings.offline_mode ? 'offline' : 'online'}`,
        });
        if (!cancelled) setFinalText(data.corrected || getFallbackNlp(cleanRawText, appLanguage));
      } catch {
        try {
          const data = await apiService.correctGrammar(cleanRawText);
          if (!cancelled) setFinalText(data.corrected || getFallbackNlp(cleanRawText, appLanguage));
        } catch {
          if (!cancelled) setFinalText(getFallbackNlp(cleanRawText, appLanguage));
        }
      }
      if (!cancelled) {
        setStatus('TYPING');
        if (!isMuted) utils.playSound('receive', isMuted);
      }
    };
    const timer = setTimeout(processNLP, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [appLanguage, cleanRawText, getFallbackNlp, isMuted, settings.ai_model, settings.ai_provider, settings.offline_mode]);

  useEffect(() => {
    if (status !== 'TYPING') return undefined;
    let i = 0;
    const interval = setInterval(() => {
      setDisplayText(finalText.substring(0, i + 1));
      i += 1;
      if (i >= finalText.length) {
        clearInterval(interval);
        setStatus('DONE');
      }
    }, 32);
    return () => clearInterval(interval);
  }, [finalText, status]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="mb-4 flex w-full flex-col items-start"
    >
      <span className="mb-1 flex items-center gap-1 text-[10px] font-bold text-emerald-400">
        <Hand className="h-3 w-3" /> {appLanguage === 'en' ? 'Detected sign' : 'SeÃ±a detectada'} ({time})
      </span>
      <div className="max-w-[90%] rounded-2xl rounded-tl-sm border border-white/10 bg-white/5 px-4 py-4 text-sm text-slate-100 shadow-lg backdrop-blur-xl">
        <div className="mb-3 flex items-start gap-2 opacity-75">
          <div className="rounded border border-white/5 bg-black/40 px-2 py-1 font-mono text-[10px] text-slate-300">LSBO</div>
          <div className="mt-0.5 font-mono uppercase tracking-wider">{cleanRawText}</div>
        </div>
        <div className="border-t border-white/10 pt-3">
          {status === 'PROCESSING' && <TypingDots appLanguage={appLanguage} />}
          {(status === 'TYPING' || status === 'DONE') && (
            <div className="flex items-start gap-2">
              <Sparkles className={`mt-0.5 h-4 w-4 flex-none ${status === 'DONE' ? 'text-emerald-400' : 'animate-pulse text-sky-400'}`} />
              <div className="text-[15px] font-medium leading-relaxed text-white">
                {displayText}
                {status === 'TYPING' && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-sky-400 align-middle" />}
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};

const ChatPanel = ({ apiStatus, chatLog, setChatLog, isMuted, setIsMuted, focusMode, setFocusMode, kioskMode, industryContext, appLanguage, triggerTriageNLP, settings = {}, isDrawer = false, onClose }) => {
  const [inputText, setInputText] = useState('');
  const [suggestedReplies, setSuggestedReplies] = useState([]);
  const [isListening, setIsListening] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [isAiThinking, setIsAiThinking] = useState(false);

  const recognitionRef = useRef(null);
  const chatEndRef = useRef(null);
  const { sendStreamingMessage } = useAIStreamingSocket(Boolean(apiStatus));

  const filteredChat = useMemo(() => {
    const term = chatSearch.trim().toLowerCase();
    if (!term) return chatLog;
    return chatLog.filter((msg) => `${msg.msg || ''} ${msg.originalText || ''}`.toLowerCase().includes(term));
  }, [chatLog, chatSearch]);

  const frequentSigns = useMemo(() => {
    const counts = new Map();
    chatLog
      .filter((entry) => entry.role === 'seÃ±a')
      .forEach((entry) => {
        const clean = entry.msg.replace(/\[.*?\]/g, '').trim();
        clean.split(/\s+/).filter(Boolean).forEach((sign) => counts.set(sign, (counts.get(sign) || 0) + 1));
      });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [chatLog]);

  const handleDirectSend = useCallback(async (textToProcess) => {
    if (!textToProcess.trim()) return;
    if (!isMuted) utils.playSound('send', isMuted);

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setChatLog((prev) => [...prev, { role: 'usuario', msg: textToProcess, time: timeStr }]);
    triggerTriageNLP?.(textToProcess);

    setIsAiThinking(true);
    try {
      const provider = settings.offline_mode ? 'offline' : settings.ai_provider || 'auto';
      const responseId = `ai-${Date.now()}`;
      const streamStarted = await sendStreamingMessage({
        event: 'chat',
        message: textToProcess,
        provider,
        model: settings.ai_model || null,
        session_id: 'operator-chat',
        profile: 'chat',
        context: `Contexto=${industryContext}; idioma=${appLanguage}; modo=${settings.offline_mode ? 'offline' : 'online'}`,
      }, {
        onStart: () => {
          setChatLog((prev) => [
            ...prev,
            {
              id: responseId,
              role: 'ai',
              msg: '',
              originalText: textToProcess,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
        },
        onToken: (token) => {
          setChatLog((prev) => prev.map((entry) => (
            entry.id === responseId ? { ...entry, msg: `${entry.msg || ''}${token}` } : entry
          )));
        },
        onDone: (data) => {
          if (!isMuted) utils.playSound('receive', isMuted);
          setChatLog((prev) => prev.map((entry) => (
            entry.id === responseId
              ? {
                ...entry,
                msg: entry.msg || data.text || (appLanguage === 'en' ? 'AI response unavailable.' : 'Respuesta IA no disponible.'),
                provider: data.provider,
                model: data.model,
              }
              : entry
          )));
          setIsAiThinking(false);
        },
      });

      if (streamStarted) return;

      const data = await apiService.chatAI({
        message: textToProcess,
        provider,
        model: settings.ai_model || null,
        sessionId: 'operator-chat',
        profile: 'chat',
        context: `Contexto=${industryContext}; idioma=${appLanguage}; modo=${settings.offline_mode ? 'offline' : 'online'}`,
      });
      if (!isMuted) utils.playSound('receive', isMuted);
      setChatLog((prev) => [
        ...prev,
        {
          role: 'ai',
          msg: data.text || (appLanguage === 'en' ? 'AI response unavailable.' : 'Respuesta IA no disponible.'),
          provider: data.provider,
          model: data.model,
          originalText: textToProcess,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      setChatLog((prev) => [
        ...prev,
        {
          role: 'ai',
          msg: appLanguage === 'en'
            ? 'Offline mode: I saved the message locally and can continue with basic rules.'
            : 'Modo offline: registre el mensaje y puedo continuar con reglas locales basicas.',
          originalText: textToProcess,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsAiThinking(false);
    }
  }, [appLanguage, industryContext, isMuted, sendStreamingMessage, setChatLog, settings.ai_model, settings.ai_provider, settings.offline_mode, triggerTriageNLP]);

  const handleSendMessage = () => {
    if (!inputText.trim()) return;
    const userMsg = inputText;
    setInputText('');
    handleDirectSend(userMsg);
  };

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.lang = appLanguage === 'en' ? 'en-US' : 'es-ES';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      handleDirectSend(event.results[0][0].transcript);
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
  }, [appLanguage, handleDirectSend]);

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    if (!isMuted) utils.playSound('mic-on', isMuted);
    try {
      recognitionRef.current?.start();
      setIsListening(true);
    } catch (error) {
      console.error(error);
    }
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [filteredChat.length]);

  useEffect(() => {
    if (industryContext === 'banco') {
      setSuggestedReplies(appLanguage === 'en'
        ? ['Do you want to withdraw?', 'Go to the window', 'Sign this document', 'Your ID, please']
        : ['Â¿Desea hacer un retiro?', 'Pase a ventanilla', 'Firme este documento', 'Su carnet, por favor']);
      return;
    }
    if (industryContext === 'hospital') {
      setSuggestedReplies(appLanguage === 'en'
        ? ['Go to triage', 'Do you have health insurance?', 'The doctor will see you']
        : ['Pase a triaje', 'Â¿Tiene seguro de salud?', 'El doctor le atenderÃ¡']);
      return;
    }
    setSuggestedReplies(appLanguage === 'en'
      ? ['Hello! How can I help?', 'Paperwork', 'Advice', 'EMERGENCY']
      : ['Â¡Hola! Â¿En quÃ© le ayudo?', 'TrÃ¡mites', 'AsesorÃ­a', 'EMERGENCIA']);
  }, [industryContext, appLanguage]);

  const copySession = async () => {
    const text = chatLog.map((log) => `[${log.time}] ${log.role}: ${log.originalText || log.msg}`).join('\n');
    await navigator.clipboard?.writeText(text);
  };

  const exportPDF = () => {
    try {
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.setTextColor(14, 165, 233);
      doc.text('SignBridge AI - Registro de TraducciÃ³n Oficial', 14, 22);
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text(`Fecha: ${new Date().toLocaleDateString()} | Hora: ${new Date().toLocaleTimeString()}`, 14, 30);
      doc.text(`Contexto de OperaciÃ³n: ${industryContext.toUpperCase()}`, 14, 35);
      doc.autoTable({
        startY: 45,
        head: [['Hora', 'Emisor', 'Mensaje Traducido']],
        body: chatLog.map((log) => [
          log.time,
          log.role === 'usuario' ? 'Operador' : log.role === 'bot' ? 'Avatar LSBO' : 'Usuario Sordo',
          log.originalText ? `(TraducciÃ³n) ${log.originalText}` : log.msg,
        ]),
        theme: 'grid',
        headStyles: { fillColor: [14, 165, 233], textColor: [255, 255, 255], fontStyle: 'bold' },
      });
      doc.save(`SignBridge_Reporte_${Date.now()}.pdf`);
      if (!isMuted) utils.playSound('receive', isMuted);
    } catch (error) {
      console.error('Error al exportar PDF:', error);
    }
  };

  const getThemeColors = () => {
    if (industryContext === 'banco') return 'bg-gradient-to-br from-amber-500/80 to-orange-600/80 border-amber-400/30';
    if (industryContext === 'hospital') return 'bg-gradient-to-br from-teal-500/80 to-emerald-600/80 border-teal-400/30';
    if (industryContext === 'seguridad') return 'bg-gradient-to-br from-slate-700/80 to-slate-900/80 border-slate-500/30';
    return 'bg-gradient-to-br from-sky-500/80 to-blue-600/80 border-sky-400/30';
  };

  return (
    <div className={`chat-panel-root panel-surface rounded-2xl p-4 flex flex-col transition-all duration-500 h-full min-h-0 w-full overflow-hidden ${isDrawer ? 'chat-panel-root-drawer' : ''} ${focusMode ? 'chat-panel-root-focused' : ''}`}>
      <div className="mb-4 flex flex-none items-center justify-between px-1">
        <h2 className="flex items-center gap-2 text-lg font-black tracking-tight text-white">
          <MessageSquare className="h-5 w-5 text-sky-400" /> {appLanguage === 'en' ? 'AI Chat' : 'Chat IA'}
        </h2>
        <div className="flex gap-2">
          <button aria-label="Activar o silenciar audio" onClick={() => setIsMuted(!isMuted)} className={`rounded-xl border p-2 ${isMuted ? 'border-rose-500/50 bg-rose-500/20 text-rose-400' : 'border-white/10 bg-white/5 text-slate-300'}`}>
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button aria-label="Copiar sesiÃ³n" onClick={copySession} className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-sky-300">
            <Copy className="h-4 w-4" />
          </button>
          <button aria-label="Exportar PDF" onClick={exportPDF} className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-emerald-400">
            <Download className="h-4 w-4" />
          </button>
          {!isDrawer && !kioskMode && (
            <>
              <button aria-label="Alternar foco del chat" onClick={() => setFocusMode(!focusMode)} className="hidden rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-purple-400 lg:block">
                {focusMode ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
              <button aria-label="Limpiar chat" onClick={() => setChatLog([])} className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-rose-400">
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
          {isDrawer && (
            <button aria-label="Cerrar Chat IA" onClick={onClose} className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="mb-3 flex flex-none flex-col gap-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={chatSearch}
            onChange={(e) => setChatSearch(e.target.value)}
            placeholder={appLanguage === 'en' ? 'Search session...' : 'Buscar en la sesiÃ³n...'}
            className="w-full rounded-xl border border-white/10 bg-slate-950/50 py-2.5 pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-600"
          />
        </div>
        {frequentSigns.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
            {frequentSigns.map(([sign, count]) => (
              <span key={sign} className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-black text-emerald-200">
                {sign} x{count}
              </span>
            ))}
          </div>
        )}
      </div>

      <div
        role="log"
        aria-label="Historial de traducciÃ³n"
        aria-live="polite"
        className={`mb-3 flex flex-1 flex-col overflow-y-auto rounded-3xl border p-4 shadow-[0_8px_32px_0_rgba(0,0,0,0.3)] transition-all sm:p-5 ${kioskMode ? 'border-white/5 bg-black/40 backdrop-blur-2xl' : 'border-white/10 bg-slate-900/30 backdrop-blur-xl'}`}
        style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.1) transparent' }}
      >
        {filteredChat.length === 0 ? (
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-1 flex-col items-center justify-center text-slate-400">
            <div className="mb-4 rounded-full border border-white/10 bg-white/5 p-6">
              <Sparkles className="h-10 w-10 text-sky-400 opacity-80" />
            </div>
            <p className="text-sm font-medium sm:text-base">{chatSearch ? 'Sin resultados' : appLanguage === 'en' ? 'AI channel ready' : 'Canal IA listo'}</p>
          </motion.div>
        ) : (
          <AnimatePresence>
            {filteredChat.map((log, idx) => {
              if (log.role === 'seÃ±a') {
                return <SemanticNlpMessage key={`${log.time}-${idx}`} rawMessage={log.msg} time={log.time} isMuted={isMuted} appLanguage={appLanguage} settings={settings} />;
              }
              const isUser = log.role === 'usuario';
              const isBot = log.role === 'bot';
              return (
                <motion.div
                  key={`${log.time}-${idx}`}
                  initial={{ opacity: 0, y: 20, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  className={`mb-4 flex w-full flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <span className={`mb-1 text-[10px] font-bold ${isUser ? 'text-slate-300' : 'text-purple-400'}`}>
                    {isUser
                      ? (appLanguage === 'en' ? 'Operator' : 'Operador')
                      : isBot
                        ? (appLanguage === 'en' ? 'Suggested sign response' : 'Respuesta sugerida')
                        : `${appLanguage === 'en' ? 'AI assistant' : 'Asistente IA'}${log.provider ? ` · ${log.provider}` : ''}`} ({log.time})
                  </span>
                  <div className={`max-w-[85%] rounded-2xl border px-4 py-3 text-sm shadow-lg backdrop-blur-xl ${isUser ? `${getThemeColors()} rounded-br-sm text-white` : 'rounded-tl-sm border-white/10 bg-white/5 text-slate-100'}`}>
                    {isBot ? (
                      <div className="flex w-full flex-col">
                        <SignAvatar text={log.originalText} />
                        <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3 text-xs text-slate-300">
                          <CheckCircle2 className="h-4 w-4 flex-none text-emerald-400" />
                          <span className="italic">{log.msg}</span>
                        </div>
                      </div>
                    ) : (
                      <span className="leading-relaxed">{log.msg}</span>
                    )}
                  </div>
                </motion.div>
              );
            })}
            {isAiThinking && <TypingDots appLanguage={appLanguage} />}
          </AnimatePresence>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="mb-3 flex flex-none gap-2 overflow-x-auto pb-2" style={{ scrollbarWidth: 'none' }}>
        {suggestedReplies.map((reply) => (
          <button key={reply} onClick={() => handleDirectSend(reply)} className="whitespace-nowrap rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold text-slate-200">
            {reply}
          </button>
        ))}
      </div>

      <div className="relative flex flex-none gap-2 rounded-2xl border border-white/10 bg-black/20 p-2 shadow-lg backdrop-blur-2xl">
        <button aria-label="Dictar mensaje por voz" onClick={toggleListening} className={`z-10 flex items-center justify-center rounded-xl border p-3 ${isListening ? 'animate-pulse border-rose-400 bg-rose-500/80 text-white' : 'border-white/10 bg-white/5 text-slate-300'}`}>
          {isListening ? <Radio className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>
        <div className="my-auto flex h-12 flex-1 items-center">
          {isListening ? (
            <VoiceVisualizer appLanguage={appLanguage} />
          ) : (
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
              placeholder={appLanguage === 'en' ? 'Type a message...' : 'Escribe un mensaje para traducir a seÃ±as...'}
              className="h-full w-full border-none bg-transparent px-3 text-sm font-medium text-white outline-none placeholder-slate-400"
            />
          )}
        </div>
        <button aria-label="Enviar mensaje" onClick={handleSendMessage} className={`z-10 flex items-center justify-center rounded-xl px-5 py-2 font-bold text-white ${getThemeColors().replace('80', '100')}`}>
          <Send className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};

export default ChatPanel;
