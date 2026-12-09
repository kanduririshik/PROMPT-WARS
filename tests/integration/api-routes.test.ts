import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as healthGet } from '@/app/api/health/route';
import { POST as analyzePost } from '@/app/api/analyze-image/route';
import { POST as comparePost } from '@/app/api/compare-images/route';
import { POST as questionsPost } from '@/app/api/generate-questions/route';
import { POST as verifyPost } from '@/app/api/verify-ownership/route';
import * as geminiClient from '@/lib/ai/gemini-client';

const TINY_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString('base64');

describe('Backend API route handlers (integration)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/health returns service status without exposing secrets', async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.data.service).toBe('Drishti');
    expect(JSON.stringify(json)).not.toContain('AQ.');
    expect(JSON.stringify(json)).not.toContain('AIza');
  });

  it('POST /api/analyze-image rejects renamed non-image files (spoofed JPEG)', async () => {
    const spoofed = Buffer.from('not really a jpeg file').toString('base64');
    const req = new Request('http://localhost/api/analyze-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
      body: JSON.stringify({ imageBase64: spoofed, mimeType: 'image/jpeg' }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe('INVALID_IMAGE');
  });

  it('POST /api/analyze-image rejects oversized requests with 413', async () => {
    const huge = 'A'.repeat(2_500_000);
    const req = new Request('http://localhost/api/analyze-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
      body: JSON.stringify({ imageBase64: huge, mimeType: 'image/png' }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(413);
  });

  it('POST /api/analyze-image returns structured vision JSON when Gemini succeeds', async () => {
    vi.spyOn(geminiClient, 'generateStructuredGeminiJson').mockResolvedValueOnce({
      data: {
        item_detected: true,
        item_name: 'Water bottle',
        category: 'Drinkware',
        brand: null,
        colors: ['blue'],
        material: 'metal',
        shape: 'cylindrical',
        distinctive_features: ['screw cap'],
        visible_damage: [],
        description: 'Blue metal water bottle.',
        uncertainties: ['brand unclear'],
        multiple_items_detected: false,
      },
      model: 'gemini-3.5-flash',
      durationMs: 420,
    });

    const req = new Request('http://localhost/api/analyze-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.3' },
      body: JSON.stringify({ imageBase64: TINY_PNG_BASE64, mimeType: 'image/png' }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.data.analysis.item_name).toBe('Water bottle');
  });

  it('POST /api/analyze-image handles Gemini timeout and invalid credential errors cleanly', async () => {
    vi.spyOn(geminiClient, 'generateStructuredGeminiJson').mockRejectedValueOnce(
      new geminiClient.GeminiServiceError('AI_TIMEOUT', 504, 'Timed out')
    );
    const reqTimeout = new Request('http://localhost/api/analyze-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.4' },
      body: JSON.stringify({ imageBase64: TINY_PNG_BASE64, mimeType: 'image/png' }),
    });
    expect((await analyzePost(reqTimeout)).status).toBe(504);

    vi.spyOn(geminiClient, 'generateStructuredGeminiJson').mockRejectedValueOnce(
      new geminiClient.GeminiServiceError('AI_AUTH_FAILED', 502, 'Auth failed')
    );
    const reqAuth = new Request('http://localhost/api/analyze-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.5' },
      body: JSON.stringify({ imageBase64: TINY_PNG_BASE64, mimeType: 'image/png' }),
    });
    expect((await analyzePost(reqAuth)).status).toBe(502);
  });

  it('POST /api/compare-images validates both images and returns comparison breakdown', async () => {
    vi.spyOn(geminiClient, 'generateStructuredGeminiJson').mockResolvedValueOnce({
      data: {
        visual_compatibility: 0.86,
        same_item_type: true,
        similarities: ['Same matte black casing'],
        differences: [],
        distinctive_feature_matches: ['Corner scuff matches'],
        critical_contradictions: [],
        uncertainties: ['Different lighting angle'],
        explanation: 'Compatible charging case characteristics.',
      },
      model: 'gemini-3.5-flash',
      durationMs: 500,
    });

    const req = new Request('http://localhost/api/compare-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.6' },
      body: JSON.stringify({
        lostImageBase64: TINY_PNG_BASE64,
        lostMimeType: 'image/png',
        foundImageBase64: TINY_PNG_BASE64,
        foundMimeType: 'image/png',
        lostSummary: 'Black earbuds case',
        foundSummary: 'Matte black charging case',
      }),
    });

    const res = await comparePost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.comparison.visual_compatibility).toBe(0.86);
  });

  it('POST /api/generate-questions & /api/verify-ownership validate inputs and require reviewer confirmation', async () => {
    vi.spyOn(geminiClient, 'generateStructuredGeminiJson').mockResolvedValueOnce({
      data: {
        requires_human_review: false,
        reason: null,
        questions: [
          {
            id: 'q1',
            question: 'What distinct mark or initials appear inside the charging case lid?',
          },
        ],
      },
      model: 'gemini-3.5-flash',
      durationMs: 310,
    });

    const qReq = new Request('http://localhost/api/generate-questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.7' },
      body: JSON.stringify({
        itemName: 'Earbuds Case',
        category: 'Electronics',
        publicDescription: 'Black charging case',
        privateEvidence: 'Initials R.K. inside the lid',
      }),
    });
    const qRes = await questionsPost(qReq);
    expect(qRes.status).toBe(200);
    const qJson = await qRes.json();
    expect(qJson.data.questions).toHaveLength(1);

    vi.spyOn(geminiClient, 'generateStructuredGeminiJson').mockResolvedValueOnce({
      data: {
        assessment: 'unsupported',
        public_summary: 'Claimant description did not align with private evidence.',
        contradictions_detected: true,
        requires_reviewer_assessment: false,
      },
      model: 'gemini-3.5-flash',
      durationMs: 290,
    });

    const vReq = new Request('http://localhost/api/verify-ownership', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.8' },
      body: JSON.stringify({
        itemName: 'Earbuds Case',
        privateEvidence: 'Scratch on right corner',
        questionsAndAnswers: [
          {
            question: 'Describe any distinctive marks on the case.',
            answer: 'There is a red sticker on the top.',
          },
        ],
      }),
    });
    const vRes = await verifyPost(vReq);
    expect(vRes.status).toBe(200);
    const vJson = await vRes.json();
    expect(vJson.data.assessment.assessment).toBe('unsupported');
    expect(vJson.data.assessment.requires_reviewer_assessment).toBe(true);
  });
});
