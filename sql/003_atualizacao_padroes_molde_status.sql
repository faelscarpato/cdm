-- ============================================================================
-- CDM-MB v2 — Atualização: padrões do molde e valores atuais no status
--
-- Rode este arquivo SOMENTE se você já executou uma versão anterior do
-- 001_schema_lider_producao.sql. Depois rode o 001 atualizado (ele recria
-- views e gatilhos) e o 002_cadastro_inicial.sql.
-- Banco novo não precisa deste arquivo: 001 atualizado + 002.
--
-- Mudanças:
--   Moldes: tempo de injeção padrão, tempo de recalque padrão,
--           ciclo padrão e peso padrão em KG.
--   Status: os mesmos itens como valores ATUAIS, todos opcionais,
--           com desvios calculados pelo banco.
-- ============================================================================

alter table public.maquinas add column if not exists marca text;

alter table public.moldes
  add column if not exists tempo_injecao_padrao_seg numeric(10,2),
  add column if not exists tempo_recalque_padrao_seg numeric(10,2),
  add column if not exists peso_padrao_kg numeric(12,4);

-- Migra o peso da versão anterior. O valor já estava em kg
-- (ex.: 0.077 kg = 77 g), mesmo quando a unidade antiga dizia 'g'.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moldes'
      and column_name = 'peso_peca_padrao'
  ) then
    execute 'update public.moldes
             set peso_padrao_kg = coalesce(peso_padrao_kg, peso_peca_padrao)';
    execute 'alter table public.moldes drop column peso_peca_padrao';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moldes'
      and column_name = 'unidade_peso_peca'
  ) then
    execute 'alter table public.moldes drop column unidade_peso_peca';
  end if;
end;
$$;

alter table public.status_maquinas_dia
  add column if not exists tempo_injecao_padrao_seg numeric(10,2),
  add column if not exists tempo_recalque_padrao_seg numeric(10,2),
  add column if not exists peso_padrao_kg numeric(12,4),
  add column if not exists tempo_injecao_atual_seg numeric(10,2),
  add column if not exists tempo_recalque_atual_seg numeric(10,2),
  add column if not exists peso_atual_kg numeric(12,4);

alter table public.status_maquinas_dia
  add column if not exists desvio_injecao_seg numeric(10,2)
    generated always as (tempo_injecao_atual_seg - tempo_injecao_padrao_seg) stored,
  add column if not exists desvio_recalque_seg numeric(10,2)
    generated always as (tempo_recalque_atual_seg - tempo_recalque_padrao_seg) stored,
  add column if not exists desvio_peso_kg numeric(12,4)
    generated always as (peso_atual_kg - peso_padrao_kg) stored,
  add column if not exists desvio_peso_percentual numeric(10,2)
    generated always as (
      case
        when peso_padrao_kg is null or peso_padrao_kg = 0
          or peso_atual_kg is null then null
        else ((peso_atual_kg - peso_padrao_kg) / peso_padrao_kg) * 100
      end
    ) stored;

-- Remove a trava antiga que exigia ciclo padrão/atual para "produzindo".
-- Valores atuais são opcionais; produzindo só exige o molde.
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.status_maquinas_dia'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%ciclo_atual_seg is not null%'
  loop
    execute format('alter table public.status_maquinas_dia drop constraint %I', r.conname);
  end loop;
end;
$$;
