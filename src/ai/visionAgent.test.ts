import { afterEach, expect, it, vi } from 'vitest';
import { createInitialGameState } from '../engine/combatEngine';
import { analyzeCardWithAI, DEFAULT_AI_CONFIG, loadAiConfig, testAiConnection } from './visionAgent';

afterEach(() => vi.unstubAllGlobals());
const config = { ...DEFAULT_AI_CONFIG, mode: 'gemini' as const, geminiApiKey: 'test' };
const img = 'data:image/png;base64,AAAA';
const boss = createInitialGameState().boss;

it('uses the uploaded MIME type, authenticates by header and parses the returned card', async () => {
  const text = JSON.stringify({ cardName: 'card', color: 'blue', disruptChallenge: 'false' });
  const fetcher = vi.fn().mockResolvedValue(Response.json({ candidates: [{ content: { parts: [{ text }] } }] }));
  vi.stubGlobal('fetch', fetcher);
  const card = await analyzeCardWithAI(img, boss, config);
  expect(card.disruptChallenge).toBe(false);
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  expect(url).not.toContain('?key=');
  expect(init.headers['x-goog-api-key']).toBe('test');
  const body = JSON.parse(init.body);
  expect(body.contents[0].parts[1].inline_data.mime_type).toBe('image/png');
  expect(body.generationConfig).toEqual({ responseMimeType: 'application/json' });
});

it.each([
  ['gemini-2.5-flash', 'gemini-3.5-flash-lite'],
  ['', 'gemini-3.5-flash-lite'],
  ['gemini-3.8-flash', 'gemini-3.8-flash'],
])('uses the supported Gemini model for saved setting %j', async (geminiModel, expected) => {
  const saved = { ...config, geminiModel };
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved) });
  expect(loadAiConfig()).toEqual({ ...saved, geminiModel: expected });

  const fetcher = vi.fn().mockResolvedValue(Response.json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }));
  vi.stubGlobal('fetch', fetcher);
  await testAiConnection(saved);
  expect(fetcher.mock.calls[0][0]).toContain(`/models/${expected}:generateContent`);
});

it('rejects missing model replies and unrelated JSON', async () => {
  const local = { ...DEFAULT_AI_CONFIG, mode: 'local' as const, localEndpoint: 'http://localhost/api/chat/' };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ message: { content: '{}' } })));
  await expect(testAiConnection(local)).rejects.toThrow();
  await expect(analyzeCardWithAI(img, boss, local)).rejects.toThrow();
});
