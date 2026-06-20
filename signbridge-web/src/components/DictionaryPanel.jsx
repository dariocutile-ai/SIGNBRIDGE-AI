import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, Brain, Camera, CheckCircle2, Grid2X2, Hand, ImageOff, RefreshCw, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { apiService } from '../services/api';

const CATEGORIES = ['Todos', 'Alfabeto', 'Saludos', 'Números', 'Emergencias', 'Colores', 'Familia', 'Entrenada'];
const alphabet = new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));

const inferCategory = (word) => {
  const upper = word.toUpperCase();
  if (alphabet.has(upper)) return 'Alfabeto';
  if (['HOLA', 'GRACIAS', 'POR FAVOR', 'BUENOS DIAS'].includes(upper)) return 'Saludos';
  if (['AYUDA', 'DOLOR', 'POLICIA', 'EMERGENCIA', 'SANGRE'].includes(upper)) return 'Emergencias';
  if (/^\d+$/.test(upper) || ['UNO', 'DOS', 'TRES'].includes(upper)) return 'Números';
  return 'Entrenada';
};

const DictionaryPanel = ({ onClose, onCaptureSign }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [dictionary, setDictionary] = useState({ items: [], dataset: {} });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceItem, setPracticeItem] = useState(null);
  const [userGuess, setUserGuess] = useState('');
  const [practiceResult, setPracticeResult] = useState(null);
  const [aiTutor, setAiTutor] = useState({ word: '', text: '', loading: false });

  const loadDictionary = async () => {
    setIsLoading(true);
    try {
      const data = await apiService.getDictionary();
      setDictionary({
        ...data,
        items: (data.items || []).map((item) => ({ ...item, category: item.category || inferCategory(item.word) })),
      });
      setError('');
    } catch (err) {
      setError(err.message || 'No se pudo cargar el glosario.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDictionary();
  }, []);

  const filteredWords = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return (dictionary.items || []).filter((item) => {
      const matchesSearch = !term || item.word.toLowerCase().includes(term);
      const matchesCategory = selectedCategory === 'Todos' || item.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [dictionary.items, searchTerm, selectedCategory]);

  const startPractice = (item) => {
    setPracticeItem(item);
    setPracticeMode(true);
    setUserGuess('');
    setPracticeResult(null);
  };

  const checkPractice = () => {
    const ok = userGuess.trim().toUpperCase() === practiceItem?.word?.toUpperCase();
    setPracticeResult(ok ? 'correct' : 'wrong');
  };

  const explainSign = async (item) => {
    setAiTutor({ word: item.word, text: '', loading: true });
    try {
      const data = await apiService.chatAI({
        message: `Explicame esta sena: ${item.word}. Incluye uso, ejemplos y una practica breve.`,
        profile: 'dictionary_tutor',
        sessionId: 'dictionary-tutor',
        context: `Categoria=${item.category}; muestras=${item.samples}`,
      });
      setAiTutor({ word: item.word, text: data.text, loading: false });
    } catch {
      setAiTutor({
        word: item.word,
        text: `Modo offline: practica ${item.word} observando la imagen local, repite el movimiento lentamente y valida la postura con la camara.`,
        loading: false,
      });
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xl">
      <motion.div
        initial={{ scale: 0.96, y: 18, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        className="panel-surface flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dictionary-title"
      >
        <header className="flex items-start justify-between gap-4 border-b border-white/10 bg-slate-950/35 p-5 sm:p-6">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-300">
              <Hand className="h-4 w-4" /> Dataset vivo
            </div>
            <h2 id="dictionary-title" className="flex items-center gap-3 text-2xl font-black text-white sm:text-3xl">
              <BookOpen className="h-7 w-7 text-purple-400" /> Glosario LSBO
            </h2>
            <p className="mt-2 text-sm text-slate-400">Señas leídas desde el dataset local, con filtros y modo práctica.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={loadDictionary} className="control-button hidden items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-slate-300 sm:flex">
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} /> Actualizar
            </button>
            <button aria-label="Cerrar glosario" onClick={onClose} className="icon-button control-button text-rose-300">
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="flex flex-none flex-col gap-4 border-b border-white/10 bg-black/20 p-5 sm:px-6 sm:py-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Buscar seña entrenada..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-slate-950/60 py-3 pl-10 pr-4 font-medium text-white outline-none transition-all placeholder-slate-600 focus:border-purple-400"
              />
            </div>
            <div className="grid w-full grid-cols-3 gap-2 sm:w-auto">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2">
                <p className="text-[10px] font-bold uppercase text-slate-500">Muestras</p>
                <p className="font-black text-white">{dictionary.dataset?.dataset_samples ?? '--'}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2">
                <p className="text-[10px] font-bold uppercase text-slate-500">Clases</p>
                <p className="font-black text-white">{dictionary.dataset?.dataset_classes ?? '--'}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2">
                <p className="text-[10px] font-bold uppercase text-slate-500">Features</p>
                <p className="font-black text-white">{dictionary.dataset?.dataset_features ?? '126'}</p>
              </div>
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
            {CATEGORIES.map((category) => (
              <button
                key={category}
                onClick={() => setSelectedCategory(category)}
                className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-black ${selectedCategory === category ? 'border-purple-400 bg-purple-500 text-white' : 'border-white/10 bg-white/[0.03] text-slate-300'}`}
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6" style={{ scrollbarWidth: 'thin' }}>
          {error && (
            <div className="mb-5 flex gap-3 rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-rose-100/85">
              <AlertTriangle className="mt-0.5 h-5 w-5 flex-none text-rose-300" />
              <p className="text-sm">{error}</p>
            </div>
          )}

          <AnimatePresence mode="wait">
            {isLoading ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex h-64 items-center justify-center text-slate-400">
                <RefreshCw className="mr-2 h-5 w-5 animate-spin" /> Cargando glosario entrenado...
              </motion.div>
            ) : filteredWords.length === 0 ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex h-64 flex-col items-center justify-center text-slate-500">
                <Search className="mb-3 h-12 w-12 opacity-30" />
                <p>No hay señas entrenadas para mostrar.</p>
              </motion.div>
            ) : (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredWords.map((item) => (
                  <motion.article key={item.word} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="group relative overflow-hidden rounded-xl border border-white/10 bg-slate-950/45 p-4">
                    <div className="flex items-start gap-4">
                      <div className="flex h-20 w-20 flex-none items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/30">
                        {item.asset ? <img src={item.asset} alt={item.word} className="h-full w-full object-cover" /> : <ImageOff className="h-7 w-7 text-slate-600" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="truncate text-xl font-black text-white">{item.word}</h3>
                          <CheckCircle2 className="h-5 w-5 flex-none text-emerald-300" />
                        </div>
                        <p className="mt-1 text-xs font-bold uppercase text-slate-500">{item.category}</p>
                        <div className="mt-4">
                          <div className="mb-2 flex justify-between text-xs font-bold">
                            <span className="text-slate-400">Muestras</span>
                            <span className="text-slate-200">{item.samples}</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                            <div className="h-full rounded-full bg-gradient-to-r from-purple-500 to-sky-400" style={{ width: `${Math.min(100, item.samples)}%` }} />
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button onClick={() => startPractice(item)} className="flex items-center justify-center gap-2 rounded-xl border border-purple-500/25 bg-purple-500/10 px-3 py-2 text-xs font-black text-purple-200">
                        <Brain className="h-4 w-4" /> Practicar
                      </button>
                      <button onClick={() => explainSign(item)} className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-black text-emerald-200">
                        <Brain className="h-4 w-4" /> Explicar
                      </button>
                      <button onClick={() => onCaptureSign?.(item.word)} className="flex items-center justify-center gap-2 rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-xs font-black text-sky-200">
                        <Camera className="h-4 w-4" /> Capturar más
                      </button>
                    </div>
                    {aiTutor.word === item.word && (
                      <div className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-50">
                        {aiTutor.loading ? 'Consultando tutor IA...' : aiTutor.text}
                      </div>
                    )}
                  </motion.article>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {practiceMode && practiceItem && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xl">
              <motion.section initial={{ scale: 0.96, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 12 }} className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-950 p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-xl font-black text-white"><Grid2X2 className="h-5 w-5 text-purple-300" /> Modo práctica</h3>
                  <button aria-label="Cerrar práctica" onClick={() => setPracticeMode(false)} className="icon-button control-button text-slate-300"><X className="h-4 w-4" /></button>
                </div>
                <div className="mb-4 flex h-44 items-center justify-center rounded-2xl border border-white/10 bg-black/30">
                  {practiceItem.asset ? <img src={practiceItem.asset} alt="Seña para practicar" className="h-full object-contain" /> : <Hand className="h-16 w-16 text-slate-500" />}
                </div>
                <input
                  value={userGuess}
                  onChange={(e) => setUserGuess(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && checkPractice()}
                  placeholder="¿Qué seña es?"
                  className="mb-3 w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 font-bold text-white outline-none"
                />
                {practiceResult && (
                  <p className={`mb-3 text-sm font-black ${practiceResult === 'correct' ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {practiceResult === 'correct' ? 'Correcto.' : `Era ${practiceItem.word}. Intenta otra vez.`}
                  </p>
                )}
                <button onClick={checkPractice} className="w-full rounded-xl bg-purple-500 px-4 py-3 font-black text-white">Comprobar</button>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
};

export default DictionaryPanel;
