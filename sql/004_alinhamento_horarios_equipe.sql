-- ============================================================================
-- CDM-MB v4 (pacote P0) — Alinhamento dos nomes de horário da equipe
--
-- Rode este arquivo UMA vez no banco que já está em uso, antes de publicar
-- o app atualizado. Banco novo (001 + 002) NÃO precisa dele: o 001 já cria
-- as colunas com os nomes oficiais abaixo.
--
-- Nomes oficiais (app, SQL e seed iguais):
--   operadores.hora_inicio_trabalho   (hora de início do operador)
--   operadores.hora_intervalo         (hora do intervalo do operador)
--   presencas_dia.hora_intervalo_dia  (intervalo registrado no dia)
--
-- O que este script faz, sem apagar dado nenhum:
--   1) Garante que as três colunas oficiais existam.
--   2) Se o banco antigo tiver presencas_dia.horario_intervalo (nome que o
--      app usava antes do P0), copia os valores para hora_intervalo_dia
--      onde ela estiver vazia. A coluna antiga NÃO é apagada aqui; depois
--      de conferir que está tudo certo, você pode removê-la manualmente.
-- Pode rodar mais de uma vez sem efeito colateral.
-- ============================================================================

alter table public.operadores
  add column if not exists hora_inicio_trabalho time,
  add column if not exists hora_intervalo time;

alter table public.presencas_dia
  add column if not exists hora_intervalo_dia time;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'presencas_dia'
      and column_name = 'horario_intervalo'
  ) then
    execute 'update public.presencas_dia
             set hora_intervalo_dia = coalesce(hora_intervalo_dia, horario_intervalo)
             where horario_intervalo is not null';
  end if;
end;
$$;

-- Conferência rápida (opcional): presenças com intervalo registrado.
-- select data, count(*) filter (where hora_intervalo_dia is not null) as com_intervalo,
--        count(*) as total
-- from public.presencas_dia group by data order by data desc limit 7;
