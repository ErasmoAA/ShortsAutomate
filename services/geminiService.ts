
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { VideoSegment } from "../types";

export class GeminiService {
  /**
   * Always create a new GoogleGenAI instance right before making an API call.
   */
  private static getAI() {
    return new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  static async analyzeScript(script: string): Promise<{ segments: Partial<VideoSegment>[], context: string }> {
    const ai = this.getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Analyze this script and split it into logical visual segments (sentences). 
      Return a JSON object with a global 'context' (mood/style) and a list of 'segments'. 
      For each segment, provide the 'originalText', a 'translatedPrompt' in English for image generation, and 'duration' in seconds (approx 0.4s per word).
      Script: ${script}`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            context: { type: Type.STRING },
            segments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  originalText: { type: Type.STRING },
                  translatedPrompt: { type: Type.STRING },
                  duration: { type: Type.NUMBER }
                },
                required: ["originalText", "translatedPrompt", "duration"]
              }
            }
          },
          required: ["context", "segments"]
        }
      }
    });

    // Access the .text property directly
    return JSON.parse(response.text || '{}');
  }

  static async generateTTS(text: string, voiceName: string = 'Kore'): Promise<string> {
    const ai = this.getAI();
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    // Extract raw PCM bytes as base64
    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) throw new Error("Failed to generate audio");
    return base64Audio;
  }

  static async generateSegmentImage(prompt: string, context: string): Promise<string> {
    const ai = this.getAI();
    const fullPrompt = `${prompt}. Context: ${context}. Style: cinematic, hyper-realistic, 8k, photorealistic.`;
    
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [{ text: fullPrompt }],
      },
      config: {
        imageConfig: {
          aspectRatio: "9:16"
        }
      },
    });

    let imageUrl = '';
    // Iterate through all parts to find the image part as per guidelines
    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        imageUrl = `data:image/png;base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!imageUrl) throw new Error("Image generation failed");
    return imageUrl;
  }
}

/**
 * Manual implementation of base64 decoding as required by guidelines.
 */
export function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Manual implementation of PCM decoding as required by guidelines.
 * The Gemini API returns raw PCM data, which cannot be decoded by native AudioContext.decodeAudioData.
 */
export async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}
