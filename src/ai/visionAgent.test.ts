import { afterEach, expect, it, vi } from 'vitest';
import { createInitialGameState } from '../engine/combatEngine';
import { analyzeCardWithAI, DEFAULT_AI_CONFIG, testAiConnection } from './visionAgent';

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
  expect(url).not.toContain('?key=');
  expect(init.headers['x-goog-api-key']).toBe('test');
  expect(JSON.parse(init.body).contents[0].parts[1].inline_data.mime_type).toBe('image/png');
});

it('rejects missing model replies and unrelated JSON', async () => {
  const local = { ...DEFAULT_AI_CONFIG, mode: 'local' as const, localEndpoint: 'http://localhost/api/chat/' };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ message: { content: '{}' } })));
  await expect(testAiConnection(local)).rejects.toThrow();
  await expect(analyzeCardWithAI(img, boss, local)).rejects.toThrow();
});
