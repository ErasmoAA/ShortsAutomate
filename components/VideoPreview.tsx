
import React, { useEffect, useRef, useState } from 'react';
import { VideoSegment } from '../types';

interface VideoPreviewProps {
  segments: VideoSegment[];
  isPlaying: boolean;
  onEnded?: () => void;
  backgroundMusicUrl?: string;
  voiceAudioBuffer?: AudioBuffer | null;
  volume: number;
  canvasRef?: React.RefObject<HTMLCanvasElement>; // Para exportación
}

const VideoPreview: React.FC<VideoPreviewProps> = ({ 
  segments, 
  isPlaying, 
  onEnded, 
  backgroundMusicUrl, 
  voiceAudioBuffer,
  volume,
  canvasRef
}) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  
  const audioCtxRef = useRef<AudioContext | null>(null);
  const voiceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const requestRef = useRef<number | null>(null);
  const audioStartTimeRef = useRef<number>(0);
  const internalCanvasRef = useRef<HTMLCanvasElement>(null);

  // Sincronizar volumen de música
  useEffect(() => {
    if (musicRef.current) {
      musicRef.current.volume = volume;
    }
  }, [volume]);

  // Inicialización del contexto de audio
  useEffect(() => {
    audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    return () => {
      audioCtxRef.current?.close();
    };
  }, []);

  const handleStop = () => {
    if (requestRef.current) cancelAnimationFrame(requestRef.current);
    
    if (voiceSourceRef.current) {
      try { voiceSourceRef.current.stop(); } catch (e) {}
      voiceSourceRef.current = null;
    }
    
    if (musicRef.current) {
      musicRef.current.pause();
      musicRef.current.currentTime = 0;
    }
    
    setCurrentTime(0);
    setCurrentIdx(0);
  };

  // Bucle de renderizado para sincronización quirúrgica y Ken Burns
  const animate = () => {
    if (!audioCtxRef.current || !isPlaying) return;

    const elapsed = audioCtxRef.current.currentTime - audioStartTimeRef.current;
    setCurrentTime(elapsed);

    // Encontrar segmento actual
    const idx = segments.findIndex(s => elapsed >= s.startTime && elapsed < (s.startTime + s.duration));
    if (idx !== -1 && idx !== currentIdx) {
      setCurrentIdx(idx);
    }

    const totalDuration = segments[segments.length - 1]?.startTime + segments[segments.length - 1]?.duration || 0;
    
    // Si llegamos al final
    if (elapsed >= totalDuration) {
      handleStop();
      onEnded?.();
      return;
    }

    // Dibujar en el canvas para exportación si es necesario
    const canvas = canvasRef?.current || internalCanvasRef.current;
    if (canvas && segments[idx]) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const img = new Image();
        img.src = segments[idx].imageUrl;
        // Solo dibujamos si la imagen está cargada (en preview se ve por el DOM, esto es para el stream de captura)
        if (img.complete) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          
          // Simulación de Ken Burns en Canvas
          const progress = (elapsed - segments[idx].startTime) / segments[idx].duration;
          const scale = 1 + (progress * 0.1); // Zoom del 10%
          const w = canvas.width * scale;
          const h = canvas.height * scale;
          const x = (canvas.width - w) / 2;
          const y = (canvas.height - h) / 2;
          
          ctx.drawImage(img, x, y, w, h);

          // Subtítulos en Canvas (Espejo del DOM)
          ctx.fillStyle = 'white';
          ctx.strokeStyle = 'black';
          ctx.lineWidth = 8;
          ctx.font = 'bold 60px Inter';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          
          const words = segments[idx].originalText.split(' ');
          const lineHeight = 70;
          let line = '';
          const lines = [];
          const maxWidth = canvas.width * 0.8;

          for (let n = 0; n < words.length; n++) {
            const testLine = line + words[n] + ' ';
            const metrics = ctx.measureText(testLine);
            if (metrics.width > maxWidth && n > 0) {
              lines.push(line);
              line = words[n] + ' ';
            } else {
              line = testLine;
            }
          }
          lines.push(line);

          const startY = canvas.height / 2 - ((lines.length - 1) * lineHeight) / 2;
          lines.forEach((l, i) => {
            ctx.strokeText(l.trim(), canvas.width / 2, startY + i * lineHeight);
            ctx.fillText(l.trim(), canvas.width / 2, startY + i * lineHeight);
          });
        }
      }
    }

    requestRef.current = requestAnimationFrame(animate);
  };

  useEffect(() => {
    if (isPlaying && voiceAudioBuffer && audioCtxRef.current) {
      musicRef.current?.play();
      
      const source = audioCtxRef.current.createBufferSource();
      source.buffer = voiceAudioBuffer;
      source.connect(audioCtxRef.current.destination);
      
      audioStartTimeRef.current = audioCtxRef.current.currentTime;
      source.start(0);
      voiceSourceRef.current = source;
      
      requestRef.current = requestAnimationFrame(animate);
    } else {
      handleStop();
    }

    return () => handleStop();
  }, [isPlaying, segments, voiceAudioBuffer]);

  return (
    <div className="relative w-full max-w-[360px] aspect-[9/16] bg-black rounded-3xl overflow-hidden shadow-2xl border-4 border-zinc-800 mx-auto group">
      {/* Visual Layers (DOM Preview) */}
      {segments.map((segment, idx) => (
        <div 
          key={segment.id}
          className={`absolute inset-0 transition-opacity duration-300 ${idx === currentIdx ? 'opacity-100' : 'opacity-0'}`}
        >
          <img 
            src={segment.imageUrl} 
            className="w-full h-full object-cover ken-burns"
            alt={`Scene ${idx}`}
          />
        </div>
      ))}

      {/* Subtítulos Centrados (DOM) */}
      <div className="absolute inset-0 flex items-center justify-center p-8 pointer-events-none z-10">
        <p className="text-white text-3xl font-extrabold text-center uppercase tracking-tighter leading-tight drop-shadow-[0_4px_4px_rgba(0,0,0,1)] [text-shadow:_3px_3px_0_rgb(0_0_0)]">
          {segments[currentIdx]?.originalText}
        </p>
      </div>

      {/* Canvas Oculto para Captura de Video */}
      <canvas 
        ref={internalCanvasRef} 
        width={1080} 
        height={1920} 
        className="hidden" 
      />

      <audio ref={musicRef} src={backgroundMusicUrl} loop hidden />

      {/* Barra de Progreso */}
      <div 
        className="absolute bottom-0 left-0 h-1.5 bg-yellow-400 z-20 transition-all duration-100" 
        style={{ 
          width: `${(currentTime / (segments[segments.length-1]?.startTime + segments[segments.length-1]?.duration || 1)) * 100}%` 
        }} 
      />
    </div>
  );
};

export default VideoPreview;
