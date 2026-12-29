# CDM-MB — Qualidade

Versão da qualidade construída sobre a mesma base do CDM-MB v4 do líder de
produção (repositório `faelscarpato/status`): mesma casca mobile-first, dock
de 6 telas, login Supabase + demonstração local, cadastros compartilhados
(turnos, máquinas, peças, moldes com padrões, operadores), exportações e
relatórios de IA com snapshot determinístico.

## Telas

- **Hoje** — máquinas vistoriadas/sem vistoria, com 2ª vistoria, alertas de
  diferença, reprovadas e com observação; toque numa máquina sem vistoria
  para começar a ronda por ela.
- **Vistoria** — o inspetor só registra: máquina, número do molde digitado
  (a peça aparece se o molde estiver cadastrado), resultado visual
  (aprovado/observação/reprovado), ciclo/injeção/recalque atuais em segundos,
  peso atual em kg, código de parada 01–09 em retângulos largos (sem código =
  produzindo), observação e foto opcional do apontamento. Nenhum padrão e
  nenhuma diferença aparecem nesta tela. Molde não cadastrado não trava:
  salva e mostra “Vistoria finalizada. Aguardando reconfirmação.”
- **Moldes** — padrões por molde (ciclo/injeção/recalque em segundos, peso em
  kg), busca e edição.
- **Alertas** — diferença 2ª − 1ª vistoria do mesmo molde e continuidade
  (1ª deste turno − última do turno anterior, mesmo molde). Alerta só quando
  há diferença; nunca comparação contra o padrão.
- **Relatórios** — folha do dia (CSV/PDF/imagem, botões acima da tabela),
  downloads da 1ª e da 2ª vistoria, alertas em CSV e análise de IA
  (resumo local determinístico sem chave do Gemini).
- **Config** — cadastros, conexão Supabase e IA, como na versão do líder.

## Banco

1. Base nova: rode `sql/001` a `sql/004` (os mesmos da versão do líder).
2. Depois rode `sql/005_qualidade_vistorias.sql` — cria
   `vistorias_qualidade` com RLS de autenticado e amplia os tipos de
   `relatorios_ia`. É aditivo: não altera nem apaga tabelas do líder, então
   pode rodar no mesmo Supabase dele.
3. Crie o usuário da qualidade em Authentication → Users (cadastro público
   desativado) e conecte em Config → Conexão e IA, ou preencha
   `js/config.js` com URL + chave anon antes de publicar.

Sem conexão, o app abre em demonstração local com os cadastros de exemplo
(30 máquinas, 35 moldes) e vistorias salvas só neste navegador.

## Decisões pendentes do Rafael

- Significado de cada código de parada 01–09 (hoje só o número é gravado).
- Foto do apontamento: piloto guarda imagem reduzida como data URL em
  `foto_url`; migrar para Supabase Storage se virar rotina.
- Mesmo Supabase do líder ou projeto separado; onde publicar.
