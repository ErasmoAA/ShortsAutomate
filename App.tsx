
import React, { useState, useRef } from 'react';
import { GeminiService, decode, decodeAudioData } from './services/geminiService';
import { VideoSegment, GenerationState, AppConfig } from './types';
import VideoPreview from './components/VideoPreview';

const App: React.FC = () => {
  const [script, setScript] = useState('');
  const [musicUrl, setMusicUrl] = useState<string>('');
  const [voiceAudioBuffer, setVoiceAudioBuffer] = useState<AudioBuffer | null>(null);
  const [segments, setSegments] = useState<VideoSegment[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [config, setConfig] = useState<AppConfig>({
    voice: 'Kore',
    aspectRatio: '9:16',
    musicVolume: 0.15
  });
  const [state, setState] = useState<GenerationState>({
    status: 'idle',
    progress: 0,
    message: ''
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      setMusicUrl(URL.createObjectURL(file));
    }
  };

  const startGeneration = async () => {
    if (!script) return alert("Por favor, ingresa un guion.");

    try {
      if (window.aistudio && !(await window.aistudio.hasSelectedApiKey())) {
        await window.aistudio.openSelectKey();
      }

      setState({ status: 'analyzing', progress: 10, message: 'Analizando guion y contexto...' });
      const { segments: rawSegments, context } = await GeminiService.analyzeScript(script);

      setState({ status: 'generating_audio', progress: 30, message: 'Generando narración fluida...' });
      const voiceBase64 = await GeminiService.generateTTS(script, config.voice);
      
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      const decodedBuffer = await decodeAudioData(decode(voiceBase64), audioCtx, 24000, 1);
      setVoiceAudioBuffer(decodedBuffer);

      setState({ status: 'generating_images', progress: 50, message: 'Generando visuales...' });
      const processedSegments: VideoSegment[] = [];
      let accumulatedTime = 0;

      for (let i = 0; i < rawSegments.length; i++) {
        const seg = rawSegments[i];
        setState(prev => ({ 
          ...prev, 
          progress: 50 + ((i / rawSegments.length) * 45), 
          message: `Escena ${i + 1} de ${rawSegments.length}...` 
        }));

        try {
          const imageUrl = await GeminiService.generateSegmentImage(seg.translatedPrompt!, context);
          processedSegments.push({
            id: Math.random().toString(36).substr(2, 9),
            originalText: seg.originalText!,
            translatedPrompt: seg.translatedPrompt!,
            imageUrl,
            duration: seg.duration!,
            startTime: accumulatedTime
          });
          accumulatedTime += seg.duration!;
        } catch (err) {
          processedSegments.push({
            id: Math.random().toString(36).substr(2, 9),
            originalText: seg.originalText!,
            translatedPrompt: seg.translatedPrompt!,
            imageUrl: 'https://images.unsplash.com/photo-1464802686167-b939a6910659?q=80&w=1080&auto=format&fit=crop',
            duration: seg.duration!,
            startTime: accumulatedTime
          });
          accumulatedTime += seg.duration!;
        }
      }

      setSegments(processedSegments);
      setState({ status: 'completed', progress: 100, message: '¡Video generado con éxito!' });
    } catch (error: any) {
      console.error(error);
      setState({ status: 'error', progress: 0, message: 'Error en la generación', error: error.message });
    }
  };

  const exportVideo = async () => {
    if (segments.length === 0 || !voiceAudioBuffer) return;

    setState({ status: 'rendering', progress: 0, message: 'Iniciando grabación de video...' });
    
    // Preparar MediaRecorder
    const canvas = document.querySelector('canvas.hidden') as HTMLCanvasElement;
    if (!canvas) return alert("Error al acceder al renderizador.");

    const stream = canvas.captureStream(60); // 60 FPS
    
    // Capturar audio
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const dest = audioCtx.createMediaStreamDestination();
    
    // Mezclar Voz
    const voiceSource = audioCtx.createBufferSource();
    voiceSource.buffer = voiceAudioBuffer;
    voiceSource.connect(dest);
    
    // Mezclar Música (si existe)
    if (musicUrl) {
      const musicAudio = new Audio(musicUrl);
      musicAudio.volume = config.musicVolume;
      musicAudio.loop = true;
      const musicSource = audioCtx.createMediaElementSource(musicAudio);
      musicSource.connect(dest);
      musicAudio.play();
    }

    // Unir tracks de audio y video
    const combinedStream = new MediaStream([
      ...stream.getVideoTracks(),
      ...dest.stream.getAudioTracks()
    ]);

    const recorder = new MediaRecorder(combinedStream, { mimeType: 'video/webm;codecs=vp9' });
    const chunks: Blob[] = [];

    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'storyflow_short.webm';
      a.click();
      setState({ status: 'completed', progress: 100, message: '¡Exportación terminada!' });
    };

    recorder.start();
    setIsPlaying(true);
    voiceSource.start(0);

    // Seguimiento de progreso de exportación
    const totalDuration = segments[segments.length - 1].startTime + segments[segments.length - 1].duration;
    const startTime = Date.now();

    const checkProgress = setInterval(() => {
      const elapsed = (Date.now() - startTime) / 1000;
      const progress = Math.min((elapsed / totalDuration) * 100, 99);
      setState(prev => ({ ...prev, progress, message: `Renderizando: ${Math.round(progress)}%` }));
      
      if (elapsed >= totalDuration) {
        clearInterval(checkProgress);
        recorder.stop();
        setIsPlaying(false);
      }
    }, 500);
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white p-4 md:p-8">
      <header className="max-w-6xl mx-auto flex justify-between items-center mb-12">
        <div>
          <h1 className="text-4xl font-black tracking-tighter bg-gradient-to-r from-yellow-400 to-orange-600 bg-clip-text text-transparent">
            STORYFLOW SHORTS
          </h1>
          <p className="text-zinc-500 font-medium italic">Sincronización quirúrgica con Gemini 2.5</p>
        </div>
      </header>

      <main className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12">
        <section className="space-y-6">
          <div className="bg-zinc-900/50 p-6 rounded-3xl border border-zinc-800 backdrop-blur-sm">
            <label className="block text-sm font-bold text-zinc-400 mb-2 uppercase tracking-widest">Guion de la Historia</label>
            <textarea
              className="w-full h-64 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 text-lg focus:ring-2 focus:ring-yellow-500 focus:outline-none transition-all placeholder:text-zinc-700"
              placeholder="Escribe aquí tu guion..."
              value={script}
              onChange={(e) => setScript(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-zinc-900/50 p-6 rounded-3xl border border-zinc-800">
              <label className="block text-sm font-bold text-zinc-400 mb-2 uppercase tracking-widest">Música (.mp3)</label>
              <input type="file" accept=".mp3" onChange={handleFileChange} className="w-full text-xs" />
            </div>
            <div className="bg-zinc-900/50 p-6 rounded-3xl border border-zinc-800">
              <label className="block text-sm font-bold text-zinc-400 mb-2 uppercase tracking-widest">Voz</label>
              <select 
                value={config.voice}
                onChange={(e) => setConfig({...config, voice: e.target.value})}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-2 text-white text-sm"
              >
                <option value="Kore">Profundo (Kore)</option>
                <option value="Zephyr">Juvenil (Zephyr)</option>
                <option value="Charon">Misterioso (Charon)</option>
                <option value="Puck">Limpio (Puck)</option>
              </select>
            </div>
          </div>

          <button
            onClick={startGeneration}
            disabled={state.status === 'analyzing' || state.status === 'generating_audio' || state.status === 'generating_images' || state.status === 'rendering'}
            className="w-full py-5 bg-gradient-to-r from-yellow-500 to-orange-600 rounded-2xl font-black text-xl shadow-xl hover:scale-[1.01] active:scale-95 transition-all disabled:opacity-50"
          >
            {state.status === 'idle' ? 'GENERAR STORY CON IA' : state.message.toUpperCase()}
          </button>

          {state.status !== 'idle' && (
            <div className="space-y-2">
              <div className="flex justify-between text-[10px] font-bold text-zinc-500 uppercase">
                <span>{state.message}</span>
                <span>{Math.round(state.progress)}%</span>
              </div>
              <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-yellow-500 transition-all duration-500" style={{ width: `${state.progress}%` }} />
              </div>
            </div>
          )}
        </section>

        <section className="flex flex-col items-center">
          {segments.length > 0 ? (
            <div className="space-y-6 w-full flex flex-col items-center">
              <VideoPreview 
                segments={segments} 
                isPlaying={isPlaying} 
                onEnded={() => setIsPlaying(false)}
                backgroundMusicUrl={musicUrl}
                voiceAudioBuffer={voiceAudioBuffer}
                volume={config.musicVolume}
              />
              <div className="flex gap-4 w-full max-w-[360px]">
                <button
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="flex-1 py-4 bg-zinc-800 hover:bg-zinc-700 rounded-2xl font-bold transition-all text-sm"
                >
                  {isPlaying ? 'PAUSAR' : 'REPRODUCIR PREVIEW'}
                </button>
                <button
                  className="px-6 py-4 bg-white text-black hover:bg-zinc-200 rounded-2xl font-bold transition-all text-sm"
                  onClick={exportVideo}
                  disabled={state.status === 'rendering'}
                >
                  {state.status === 'rendering' ? 'EXPORTANDO...' : 'EXPORTAR MP4'}
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-[360px] aspect-[9/16] bg-zinc-950 rounded-3xl border-2 border-dashed border-zinc-900 flex flex-col items-center justify-center text-zinc-700 p-8 text-center">
              <div className="w-16 h-16 rounded-full bg-zinc-900 flex items-center justify-center mb-4">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <p className="font-bold text-zinc-600">Área de Visualización</p>
              <p className="text-xs mt-2 text-zinc-800">El video se renderizará automáticamente.</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default App;
