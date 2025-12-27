
export interface VideoSegment {
  id: string;
  originalText: string;
  translatedPrompt: string;
  imageUrl: string;
  duration: number; // in seconds
  startTime: number;
}

export interface GenerationState {
  status: 'idle' | 'analyzing' | 'generating_audio' | 'generating_images' | 'rendering' | 'completed' | 'error';
  progress: number;
  message: string;
  error?: string;
}

export interface AppConfig {
  voice: string;
  aspectRatio: "9:16" | "16:9" | "1:1";
  musicVolume: number;
}

// Fixed: Define AIStudio interface to match environment expectations and fix declaration errors
export interface AIStudio {
  hasSelectedApiKey: () => Promise<boolean>;
  openSelectKey: () => Promise<void>;
}

declare global {
  interface Window {
    /**
     * Fixed: Added readonly modifier and ensured type compatibility with global scope.
     * Use inline definition to avoid 'Subsequent property declarations must have the same type' error
     * which occurs when module-local types conflict with global ones.
     */
    readonly aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}
