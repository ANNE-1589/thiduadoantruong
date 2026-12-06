import { GoogleGenAI } from '@google/genai';

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export class AiUnavailableError extends Error {
  constructor(message = 'Tính năng AI hiện chưa khả dụng. Các chức năng quản lý và thống kê dữ liệu vẫn hoạt động bình thường.') {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

export async function generateGroundedText(
  systemInstruction: string,
  userPrompt: string
): Promise<string> {
  const ai = getClient();
  if (!ai) {
    throw new AiUnavailableError();
  }

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: userPrompt,
      config: {
        systemInstruction,
      },
    });
    const text = response.text?.trim();
    if (!text) {
      throw new AiUnavailableError();
    }
    return text;
  } catch (err) {
    console.error('Gemini API error:', err);
    throw new AiUnavailableError();
  }
}
