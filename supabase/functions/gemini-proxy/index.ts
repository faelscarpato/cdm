// Proxy de IA do CDM-MB v2 (Supabase Edge Function).
// Resolve o CORS da Interactions API do Gemini e mantém a chave fora do navegador.
//
// Deploy:
//   supabase functions deploy gemini-proxy
//   supabase secrets set GEMINI_API_KEY=sua-chave
// Depois, no sistema: Configurações > Conexão e IA > URL do proxy de IA:
//   https://SEU-PROJETO.supabase.co/functions/v1/gemini-proxy
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') {
    return Response.json({ error: 'Método não permitido' }, { status: 405, headers: cors });
  }

  // Exige usuário logado no Supabase Auth.
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } },
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Não autenticado' }, { status: 401, headers: cors });

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) return Response.json({ error: 'GEMINI_API_KEY não configurada' }, { status: 500, headers: cors });

  const { model = 'gemini-3.5-flash-lite', input } = await req.json().catch(() => ({}));
  if (!input) return Response.json({ error: 'Campo input é obrigatório' }, { status: 400, headers: cors });

  // thinking_level baixo: relatório operacional não precisa de raciocínio
  // longo, e a Edge Function tem limite de tempo (erro 546 se estourar).
  try {
    const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify({
        model, input, store: false,
        generation_config: { thinking_level: 'low', max_output_tokens: 4096 },
      }),
      signal: AbortSignal.timeout(300_000),
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.ok) return Response.json(json, { status: resp.status, headers: cors });
    console.error('Interactions falhou', resp.status, JSON.stringify(json).slice(0, 500));
  } catch (err) {
    console.error('Interactions timeout/erro, tentando generateContent', String(err));
  }
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: input }] }],
        generationConfig: { maxOutputTokens: 4096 },
      }),
      signal: AbortSignal.timeout(200_000),
    },
  );
  const json = await resp.json().catch(() => ({}));
  return Response.json(json, { status: resp.status, headers: cors });
});
