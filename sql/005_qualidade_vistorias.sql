-- ============================================================================
-- CDM-MB Qualidade — vistorias da ronda (aditivo)
-- Rode DEPOIS dos SQLs 001 a 004 da base (mesmo Supabase do líder ou um novo).
-- Não altera nem apaga nenhuma tabela do líder de produção.
--
-- Modelo:
--   - Vistoria é evento repetido: a mesma máquina pode ter 1ª, 2ª e mais
--     vistorias no mesmo dia/turno (sem unique que trave a ronda).
--   - Molde não cadastrado NÃO trava: molde_id fica nulo e o número digitado
--     fica em molde_codigo_texto, para reconfirmação posterior.
--   - Tempos em segundos; peso sempre em kg (ex.: 0.077 = 77 g).
--   - codigo_parada guarda só o número 01 a 09, sem significado inventado.
--   - Diferença (1ª x 2ª e continuidade do turno anterior) é calculada na
--     aplicação a partir dos registros; nunca contra o padrão do molde.
-- ============================================================================

create table if not exists public.vistorias_qualidade (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  turno_id uuid references public.turnos(id) on delete set null,
  maquina_id uuid not null references public.maquinas(id) on delete restrict,
  molde_id uuid references public.moldes(id) on delete set null,
  molde_codigo_texto text,
  peca_id uuid references public.pecas(id) on delete set null,
  numero_vistoria integer not null default 1 check (numero_vistoria > 0),
  resultado_visual text not null default 'aprovado'
    check (resultado_visual in ('aprovado', 'observacao', 'reprovado')),
  situacao text not null default 'produzindo'
    check (situacao in ('produzindo', 'parada')),
  codigo_parada text
    check (codigo_parada is null or codigo_parada in
      ('01','02','03','04','05','06','07','08','09')),
  ciclo_atual_seg numeric(10,2)
    check (ciclo_atual_seg is null or ciclo_atual_seg > 0),
  tempo_injecao_atual_seg numeric(10,2)
    check (tempo_injecao_atual_seg is null or tempo_injecao_atual_seg > 0),
  tempo_recalque_atual_seg numeric(10,2)
    check (tempo_recalque_atual_seg is null or tempo_recalque_atual_seg > 0),
  peso_atual_kg numeric(12,4)
    check (peso_atual_kg is null or peso_atual_kg > 0),
  observacao text,
  -- Foto do apontamento (opcional). Piloto: imagem reduzida no aparelho e
  -- guardada como data URL. Migrar para Supabase Storage quando virar rotina.
  foto_url text,
  registrado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (situacao = 'parada' or codigo_parada is null)
);

create index if not exists idx_vistorias_data_turno
  on public.vistorias_qualidade (data, turno_id);
create index if not exists idx_vistorias_maquina_data
  on public.vistorias_qualidade (maquina_id, data desc, criado_em desc);
create index if not exists idx_vistorias_molde_data
  on public.vistorias_qualidade (molde_id, data desc);

drop trigger if exists trg_vistorias_qualidade_atualizado_em
  on public.vistorias_qualidade;
create trigger trg_vistorias_qualidade_atualizado_em
before update on public.vistorias_qualidade
for each row execute function public.fn_atualizar_atualizado_em();

-- RLS no mesmo padrão da base: anônimo não acessa, autenticado lê e grava.
alter table public.vistorias_qualidade enable row level security;
drop policy if exists vistorias_qualidade_autenticado_total
  on public.vistorias_qualidade;
create policy vistorias_qualidade_autenticado_total
  on public.vistorias_qualidade
  for all to authenticated
  using (true) with check (true);

-- Novos tipos de relatório da qualidade, mantendo os tipos do líder.
alter table public.relatorios_ia
  drop constraint if exists relatorios_ia_tipo_check;
alter table public.relatorios_ia
  add constraint relatorios_ia_tipo_check
  check (tipo in (
    'gargalos', 'causa_raiz', 'absenteismo', 'resumo_dia', 'geral',
    'qualidade_dia', 'diferencas'
  ));
