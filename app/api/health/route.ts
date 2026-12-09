import { NextResponse } from 'next/server';
import {
  getConfiguredGeminiKeyCount,
  getConfiguredGeminiModel,
  isGeminiConfigured,
} from '@/lib/ai/gemini-client';

export const runtime = 'nodejs';

export async function GET() {
  const configured = isGeminiConfigured();
  return NextResponse.json(
    {
      ok: true,
      data: {
        service: 'Drishti',
        subtitle: 'The Vision and Intelligence',
        status: configured ? 'ready' : 'ai_unconfigured',
        aiConfigured: configured,
        configuredKeyCount: getConfiguredGeminiKeyCount(),
        model: getConfiguredGeminiModel(),
        timestamp: new Date().toISOString(),
      },
    },
    { status: 200 }
  );
}
