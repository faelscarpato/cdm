-- ============================================================================
-- CDM-MB v2 — Sistema do Líder de Produção
-- Banco: Supabase / PostgreSQL
--
-- Escopo desta versão:
--   1) Status diário das máquinas (molde, peça, ciclo padrão x ciclo atual)
--   2) Equipe do dia (presente/falta, hora de entrada, alocação na máquina)
--   3) Horário de início e intervalo por operador
--   4) Dashboard de gargalos e eficiência
--   5) Relatórios de IA salvos no banco (exportação é feita pela aplicação)
--   6) Configurações/cadastros: turnos, operadores, máquinas, peças e moldes
--
-- Segurança:
--   - Todas as tabelas têm RLS ativado.
--   - Usuário anônimo NÃO acessa nada.
--   - Usuário autenticado no Supabase Auth pode ler e gravar.
--   - Desative cadastro público no Supabase e crie os usuários dos líderes
--     manualmente em Authentication > Users.
--
-- Este script usa nomes novos e pode coexistir com as tabelas antigas
-- (status_maquinas, registros_presenca, maquinas_cadastradas etc.).
-- Mesmo assim, faça backup antes de executar em produção.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Função auxiliar: atualizar atualizado_em automaticamente
-- ----------------------------------------------------------------------------
create or replace function public.fn_atualizar_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- TURNOS
-- Ex.: 2º turno, 15:00 às 23:00, intervalo padrão de 60 minutos.
-- ----------------------------------------------------------------------------
create table if not exists public.turnos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  hora_inicio time not null,
  hora_fim time not null,
  duracao_intervalo_padrao_min integer not null default 60
    check (duracao_intervalo_padrao_min between 0 and 240),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

drop trigger if exists trg_turnos_atualizado_em on public.turnos;
create trigger trg_turnos_atualizado_em
before update on public.turnos
for each row execute function public.fn_atualizar_atualizado_em();

-- ----------------------------------------------------------------------------
-- MÁQUINAS
-- codigo é o número/nome curto usado no chão de fábrica: 01, 02, 04...
-- ----------------------------------------------------------------------------
create table if not exists public.maquinas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nome text not null,
  marca text,
  setor text,
  ordem_exibicao integer not null default 0,
  ativo boolean not null default true,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_maquinas_ativo_ordem
  on public.maquinas (ativo, ordem_exibicao, codigo);

drop trigger if exists trg_maquinas_atualizado_em on public.maquinas;
create trigger trg_maquinas_atualizado_em
before update on public.maquinas
for each row execute function public.fn_atualizar_atualizado_em();

-- ----------------------------------------------------------------------------
-- PEÇAS
-- ----------------------------------------------------------------------------
create table if not exists public.pecas (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  nome text not null,
  ativo boolean not null default true,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

drop trigger if exists trg_pecas_atualizado_em on public.pecas;
create trigger trg_pecas_atualizado_em
before update on public.pecas
for each row execute function public.fn_atualizar_atualizado_em();

-- ----------------------------------------------------------------------------
-- MOLDES
-- Cada molde pode estar ligado à peça que produz.
-- ciclo_padrao_seg é uma referência inicial; o lançamento diário pode
-- ajustar o ciclo padrão daquele dia/combinação.
-- ----------------------------------------------------------------------------
create table if not exists public.moldes (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nome text not null,
  peca_id uuid references public.pecas(id) on delete set null,
  cavidades integer check (cavidades is null or cavidades > 0),
  -- Padrões do molde, editáveis na página de Configurações.
  -- Tempos em segundos; peso sempre em kg (ex.: 0.077 = 77 g).
  ciclo_padrao_seg numeric(10,2)
    check (ciclo_padrao_seg is null or ciclo_padrao_seg > 0),
  tempo_injecao_padrao_seg numeric(10,2)
    check (tempo_injecao_padrao_seg is null or tempo_injecao_padrao_seg > 0),
  tempo_recalque_padrao_seg numeric(10,2)
    check (tempo_recalque_padrao_seg is null or tempo_recalque_padrao_seg > 0),
  peso_padrao_kg numeric(12,4)
    check (peso_padrao_kg is null or peso_padrao_kg > 0),
  ativo boolean not null default true,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_moldes_peca on public.moldes (peca_id);
create index if not exists idx_moldes_ativo_codigo on public.moldes (ativo, codigo);

drop trigger if exists trg_moldes_atualizado_em on public.moldes;
create trigger trg_moldes_atualizado_em
before update on public.moldes
for each row execute function public.fn_atualizar_atualizado_em();

-- ----------------------------------------------------------------------------
-- COMBINAÇÃO MÁQUINA + MOLDE (opcional, mas recomendado)
-- O ciclo padrão pode mudar conforme a máquina onde o molde está montado.
-- A tela de status usa este valor primeiro; se não existir, usa o ciclo
-- padrão cadastrado no molde.
-- ----------------------------------------------------------------------------
create table if not exists public.maquina_molde (
  id uuid primary key default gen_random_uuid(),
  maquina_id uuid not null references public.maquinas(id) on delete cascade,
  molde_id uuid not null references public.moldes(id) on delete cascade,
  ciclo_padrao_seg numeric(10,2) not null check (ciclo_padrao_seg > 0),
  ativo boolean not null default true,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (maquina_id, molde_id)
);

drop trigger if exists trg_maquina_molde_atualizado_em on public.maquina_molde;
create trigger trg_maquina_molde_atualizado_em
before update on public.maquina_molde
for each row execute function public.fn_atualizar_atualizado_em();

-- ----------------------------------------------------------------------------
-- OPERADORES / EQUIPE
-- Inclui operador, trocador, líder, treinador e supervisor.
-- hora_inicio_trabalho e hora_intervalo são por pessoa.
-- ----------------------------------------------------------------------------
create table if not exists public.operadores (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  matricula text unique,
  funcao text not null default 'operador'
    check (funcao in ('operador', 'trocador', 'lider', 'treinador', 'supervisor')),
  turno_id uuid references public.turnos(id) on delete set null,
  hora_inicio_trabalho time,
  hora_intervalo time,
  duracao_intervalo_min integer not null default 60
    check (duracao_intervalo_min between 0 and 240),
  trocador_responsavel_id uuid references public.operadores(id) on delete set null,
  ativo boolean not null default true,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (trocador_responsavel_id is null or trocador_responsavel_id <> id)
);

create index if not exists idx_operadores_ativo_funcao
  on public.operadores (ativo, funcao, nome);
create index if not exists idx_operadores_turno on public.operadores (turno_id);
create index if not exists idx_operadores_trocador
  on public.operadores (trocador_responsavel_id);

drop trigger if exists trg_operadores_atualizado_em on public.operadores;
create trigger trg_operadores_atualizado_em
before update on public.operadores
for each row execute function public.fn_atualizar_atualizado_em();

-- ----------------------------------------------------------------------------
-- EQUIPE DO DIA: presença simples, falta, hora e alocação
-- Um registro por operador por dia/turno.
-- status é propositalmente simples: presente ou falta.
-- ----------------------------------------------------------------------------
create table if not exists public.presencas_dia (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  turno_id uuid references public.turnos(id) on delete set null,
  operador_id uuid not null references public.operadores(id) on delete restrict,
  status text not null default 'presente'
    check (status in ('presente', 'falta')),
  hora_entrada time,
  maquina_id uuid references public.maquinas(id) on delete set null,
  -- Mais de um operador pode ficar na mesma máquina (peça grande, rebarba,
  -- embalagem, cobertura de intervalo). O papel explica o porquê.
  papel_alocacao text default 'principal'
    check (papel_alocacao is null or papel_alocacao in (
      'principal', 'apoio', 'rebarba', 'embalagem',
      'cobertura_intervalo', 'outro'
    )),
  hora_intervalo_dia time,
  duracao_intervalo_min integer
    check (duracao_intervalo_min is null or duracao_intervalo_min between 0 and 240),
  observacao text,
  registrado_por uuid references auth.users(id) on delete set null,
  registrado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (data, turno_id, operador_id),
  check (status = 'presente' or maquina_id is null)
);

-- IMPORTANTE: dois ou mais operadores PODEM ficar na mesma máquina no mesmo
-- dia/turno (peças grandes, rebarba, embalagem, cobertura de intervalo).
-- Por isso este índice é comum, não único.
create index if not exists idx_presencas_maquina_dia_turno
  on public.presencas_dia (data, turno_id, maquina_id)
  where status = 'presente' and maquina_id is not null;

create index if not exists idx_presencas_data_status
  on public.presencas_dia (data, status);
create index if not exists idx_presencas_operador_data
  on public.presencas_dia (operador_id, data desc);
create index if not exists idx_presencas_maquina_data
  on public.presencas_dia (maquina_id, data desc);

drop trigger if exists trg_presencas_dia_atualizado_em on public.presencas_dia;
create trigger trg_presencas_dia_atualizado_em
before update on public.presencas_dia
for each row execute function public.fn_atualizar_atualizado_em();

-- ----------------------------------------------------------------------------
-- STATUS DIÁRIO DAS MÁQUINAS
-- Um registro por máquina por dia/turno. Se trocar o molde durante o turno,
-- o líder edita o registro e anota a troca na observação.
-- peca_id fica gravado no lançamento para preservar o histórico mesmo se o
-- cadastro do molde mudar depois.
-- ----------------------------------------------------------------------------
create table if not exists public.status_maquinas_dia (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  turno_id uuid references public.turnos(id) on delete set null,
  maquina_id uuid not null references public.maquinas(id) on delete restrict,
  molde_id uuid references public.moldes(id) on delete set null,
  peca_id uuid references public.pecas(id) on delete set null,
  -- Operador principal da máquina neste lançamento. A alocação completa,
  -- incluindo segundo operador de apoio/rebarba/embalagem, fica em
  -- presencas_dia, que aceita vários operadores na mesma máquina.
  operador_id uuid references public.operadores(id) on delete set null,
  situacao text not null default 'produzindo'
    check (situacao in (
      'produzindo', 'parada', 'setup', 'manutencao',
      'sem_operador', 'sem_molde', 'aguardando_material'
    )),
  -- Padrões copiados do molde no momento do lançamento (histórico fiel
  -- mesmo se o cadastro do molde mudar depois).
  ciclo_padrao_seg numeric(10,2)
    check (ciclo_padrao_seg is null or ciclo_padrao_seg > 0),
  tempo_injecao_padrao_seg numeric(10,2)
    check (tempo_injecao_padrao_seg is null or tempo_injecao_padrao_seg > 0),
  tempo_recalque_padrao_seg numeric(10,2)
    check (tempo_recalque_padrao_seg is null or tempo_recalque_padrao_seg > 0),
  peso_padrao_kg numeric(12,4)
    check (peso_padrao_kg is null or peso_padrao_kg > 0),
  -- Valores atuais preenchidos pelo líder. NENHUM é obrigatório.
  ciclo_atual_seg numeric(10,2)
    check (ciclo_atual_seg is null or ciclo_atual_seg > 0),
  tempo_injecao_atual_seg numeric(10,2)
    check (tempo_injecao_atual_seg is null or tempo_injecao_atual_seg > 0),
  tempo_recalque_atual_seg numeric(10,2)
    check (tempo_recalque_atual_seg is null or tempo_recalque_atual_seg > 0),
  peso_atual_kg numeric(12,4)
    check (peso_atual_kg is null or peso_atual_kg > 0),
  desvio_seg numeric(10,2)
    generated always as (ciclo_atual_seg - ciclo_padrao_seg) stored,
  desvio_percentual numeric(10,2)
    generated always as (
      case
        when ciclo_padrao_seg is null or ciclo_padrao_seg = 0
          or ciclo_atual_seg is null then null
        else ((ciclo_atual_seg - ciclo_padrao_seg) / ciclo_padrao_seg) * 100
      end
    ) stored,
  eficiencia_percentual numeric(10,2)
    generated always as (
      case
        when ciclo_padrao_seg is null or ciclo_atual_seg is null
          or ciclo_atual_seg = 0 then null
        else (ciclo_padrao_seg / ciclo_atual_seg) * 100
      end
    ) stored,
  desvio_injecao_seg numeric(10,2)
    generated always as (tempo_injecao_atual_seg - tempo_injecao_padrao_seg) stored,
  desvio_recalque_seg numeric(10,2)
    generated always as (tempo_recalque_atual_seg - tempo_recalque_padrao_seg) stored,
  desvio_peso_kg numeric(12,4)
    generated always as (peso_atual_kg - peso_padrao_kg) stored,
  desvio_peso_percentual numeric(10,2)
    generated always as (
      case
        when peso_padrao_kg is null or peso_padrao_kg = 0
          or peso_atual_kg is null then null
        else ((peso_atual_kg - peso_padrao_kg) / peso_padrao_kg) * 100
      end
    ) stored,
  motivo_parada text,
  observacao text,
  hora_registro timestamptz not null default now(),
  registrado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (data, turno_id, maquina_id),
  -- Produzindo exige saber o molde; ciclo/injeção/recalque/peso atuais
  -- são opcionais para não travar o lançamento do líder.
  check (situacao <> 'produzindo' or molde_id is not null)
);

create index if not exists idx_status_data_situacao
  on public.status_maquinas_dia (data, situacao);
create index if not exists idx_status_maquina_data
  on public.status_maquinas_dia (maquina_id, data desc);
create index if not exists idx_status_molde_data
  on public.status_maquinas_dia (molde_id, data desc);
create index if not exists idx_status_operador_data
  on public.status_maquinas_dia (operador_id, data desc);

drop trigger if exists trg_status_maquinas_dia_atualizado_em
  on public.status_maquinas_dia;
create trigger trg_status_maquinas_dia_atualizado_em
before update on public.status_maquinas_dia
for each row execute function public.fn_atualizar_atualizado_em();

-- Se peça/padrões não vierem no lançamento, busca do cadastro do molde.
-- A combinação máquina+molde, quando existir, manda no ciclo padrão.
create or replace function public.fn_status_preencher_peca()
returns trigger
language plpgsql
as $$
declare
  v_molde public.moldes%rowtype;
  v_ciclo_combinacao numeric(10,2);
begin
  if new.molde_id is not null then
    select * into v_molde from public.moldes where id = new.molde_id;
    if found then
      new.peca_id := coalesce(new.peca_id, v_molde.peca_id);
      new.tempo_injecao_padrao_seg :=
        coalesce(new.tempo_injecao_padrao_seg, v_molde.tempo_injecao_padrao_seg);
      new.tempo_recalque_padrao_seg :=
        coalesce(new.tempo_recalque_padrao_seg, v_molde.tempo_recalque_padrao_seg);
      new.peso_padrao_kg := coalesce(new.peso_padrao_kg, v_molde.peso_padrao_kg);
      if new.ciclo_padrao_seg is null then
        select ciclo_padrao_seg into v_ciclo_combinacao
        from public.maquina_molde
        where maquina_id = new.maquina_id and molde_id = new.molde_id and ativo;
        new.ciclo_padrao_seg := coalesce(v_ciclo_combinacao, v_molde.ciclo_padrao_seg);
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_status_preencher_peca on public.status_maquinas_dia;
create trigger trg_status_preencher_peca
before insert or update of molde_id, peca_id, ciclo_padrao_seg,
  tempo_injecao_padrao_seg, tempo_recalque_padrao_seg, peso_padrao_kg
on public.status_maquinas_dia
for each row execute function public.fn_status_preencher_peca();

-- ----------------------------------------------------------------------------
-- RELATÓRIOS DE IA SALVOS
-- dados_snapshot guarda os números usados na análise, para o relatório
-- continuar fazendo sentido mesmo depois de os lançamentos serem editados.
-- ----------------------------------------------------------------------------
create table if not exists public.relatorios_ia (
  id uuid primary key default gen_random_uuid(),
  tipo text not null
    check (tipo in ('gargalos', 'causa_raiz', 'absenteismo', 'resumo_dia', 'geral')),
  titulo text not null,
  periodo_inicio date,
  periodo_fim date,
  maquina_id uuid references public.maquinas(id) on delete set null,
  conteudo_md text not null,
  dados_snapshot jsonb not null default '{}'::jsonb,
  modelo text,
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  check (periodo_fim is null or periodo_inicio is null or periodo_fim >= periodo_inicio)
);

create index if not exists idx_relatorios_ia_tipo_data
  on public.relatorios_ia (tipo, criado_em desc);
create index if not exists idx_relatorios_ia_periodo
  on public.relatorios_ia (periodo_inicio, periodo_fim);

-- ----------------------------------------------------------------------------
-- VIEWS PARA AS TELAS E PARA O DASHBOARD
-- ----------------------------------------------------------------------------

-- Equipe do dia já com nome, função, máquina, intervalo efetivo e retorno.
create or replace view public.vw_equipe_dia as
select
  p.id as presenca_id,
  p.data,
  p.turno_id,
  t.nome as turno,
  o.id as operador_id,
  o.nome as operador,
  o.funcao,
  p.status,
  p.hora_entrada,
  coalesce(p.hora_entrada, o.hora_inicio_trabalho) as hora_inicio_efetiva,
  p.maquina_id,
  m.codigo as maquina_codigo,
  m.nome as maquina,
  p.papel_alocacao,
  coalesce(p.hora_intervalo_dia, o.hora_intervalo) as hora_intervalo,
  coalesce(p.duracao_intervalo_min, o.duracao_intervalo_min) as duracao_intervalo_min,
  (
    coalesce(p.hora_intervalo_dia, o.hora_intervalo)
    + make_interval(mins => coalesce(p.duracao_intervalo_min, o.duracao_intervalo_min))
  )::time as hora_retorno_intervalo,
  o.trocador_responsavel_id,
  tr.nome as trocador_responsavel,
  p.observacao,
  p.registrado_em
from public.presencas_dia p
join public.operadores o on o.id = p.operador_id
left join public.turnos t on t.id = p.turno_id
left join public.maquinas m on m.id = p.maquina_id
left join public.operadores tr on tr.id = o.trocador_responsavel_id;

-- Status das máquinas já com nomes para tabela, imagem, PDF e IA.
create or replace view public.vw_status_maquinas_dia as
select
  s.id,
  s.data,
  s.turno_id,
  t.nome as turno,
  s.maquina_id,
  m.codigo as maquina_codigo,
  m.nome as maquina,
  m.marca as maquina_marca,
  m.setor as maquina_setor,
  s.molde_id,
  mo.codigo as molde_codigo,
  mo.nome as molde,
  s.peca_id,
  pe.codigo as peca_codigo,
  pe.nome as peca,
  s.operador_id,
  o.nome as operador,
  s.situacao,
  s.ciclo_padrao_seg,
  s.ciclo_atual_seg,
  s.desvio_seg,
  s.desvio_percentual,
  s.eficiencia_percentual,
  s.tempo_injecao_padrao_seg,
  s.tempo_injecao_atual_seg,
  s.desvio_injecao_seg,
  s.tempo_recalque_padrao_seg,
  s.tempo_recalque_atual_seg,
  s.desvio_recalque_seg,
  s.peso_padrao_kg,
  s.peso_atual_kg,
  s.desvio_peso_kg,
  s.desvio_peso_percentual,
  s.motivo_parada,
  s.observacao,
  s.hora_registro,
  s.atualizado_em
from public.status_maquinas_dia s
join public.maquinas m on m.id = s.maquina_id
left join public.turnos t on t.id = s.turno_id
left join public.moldes mo on mo.id = s.molde_id
left join public.pecas pe on pe.id = s.peca_id
left join public.operadores o on o.id = s.operador_id;

-- Resumo por dia para a tela inicial do líder e para tendência do dashboard.
create or replace view public.vw_resumo_dia as
select
  d.data,
  (select count(*) from public.maquinas where ativo) as maquinas_ativas,
  count(distinct s.maquina_id) as maquinas_registradas,
  count(*) filter (where s.situacao = 'produzindo') as maquinas_produzindo,
  count(*) filter (where s.situacao <> 'produzindo') as maquinas_nao_produzindo,
  round(avg(s.desvio_seg) filter (where s.situacao = 'produzindo'), 2)
    as desvio_medio_seg,
  round(avg(s.eficiencia_percentual) filter (where s.situacao = 'produzindo'), 2)
    as eficiencia_media_percentual,
  (
    select count(*) from public.presencas_dia p
    where p.data = d.data and p.status = 'presente'
  ) as presentes,
  (
    select count(*) from public.presencas_dia p
    where p.data = d.data and p.status = 'falta'
  ) as faltas
from (
  select data from public.status_maquinas_dia
  union
  select data from public.presencas_dia
) d
left join public.status_maquinas_dia s on s.data = d.data
group by d.data;

-- Gargalos por máquina. A aplicação filtra pelo período usando a tabela
-- status_maquinas_dia; esta view resume todo o histórico disponível.
create or replace view public.vw_gargalos_maquina as
select
  m.id as maquina_id,
  m.codigo as maquina_codigo,
  m.nome as maquina,
  count(s.id) as registros,
  count(*) filter (where s.situacao = 'produzindo') as dias_produzindo,
  count(*) filter (where s.situacao <> 'produzindo') as dias_nao_produzindo,
  round(avg(s.desvio_seg) filter (where s.situacao = 'produzindo'), 2)
    as desvio_medio_seg,
  round(avg(s.desvio_percentual) filter (where s.situacao = 'produzindo'), 2)
    as desvio_medio_percentual,
  round(avg(s.eficiencia_percentual) filter (where s.situacao = 'produzindo'), 2)
    as eficiencia_media_percentual,
  max(s.data) as ultimo_registro
from public.maquinas m
left join public.status_maquinas_dia s on s.maquina_id = m.id
where m.ativo
group by m.id, m.codigo, m.nome;

-- ----------------------------------------------------------------------------
-- RLS — somente usuários autenticados
-- ----------------------------------------------------------------------------
alter table public.turnos enable row level security;
alter table public.maquinas enable row level security;
alter table public.pecas enable row level security;
alter table public.moldes enable row level security;
alter table public.maquina_molde enable row level security;
alter table public.operadores enable row level security;
alter table public.presencas_dia enable row level security;
alter table public.status_maquinas_dia enable row level security;
alter table public.relatorios_ia enable row level security;

do $$
declare
  tabela text;
begin
  foreach tabela in array array[
    'turnos', 'maquinas', 'pecas', 'moldes', 'maquina_molde',
    'operadores', 'presencas_dia', 'status_maquinas_dia', 'relatorios_ia'
  ]
  loop
    execute format('drop policy if exists %I on public.%I',
      tabela || '_autenticado_total', tabela);
    execute format(
      'create policy %I on public.%I
         for all to authenticated
         using (true) with check (true)',
      tabela || '_autenticado_total', tabela
    );
  end loop;
end;
$$;

-- Views herdam a segurança das tabelas no PostgreSQL/Supabase quando usadas
-- pela API com o usuário autenticado. Não conceda acesso ao papel anon.
revoke all on public.vw_equipe_dia from anon;
revoke all on public.vw_status_maquinas_dia from anon;
revoke all on public.vw_resumo_dia from anon;
revoke all on public.vw_gargalos_maquina from anon;
grant select on public.vw_equipe_dia to authenticated;
grant select on public.vw_status_maquinas_dia to authenticated;
grant select on public.vw_resumo_dia to authenticated;
grant select on public.vw_gargalos_maquina to authenticated;

-- ----------------------------------------------------------------------------
-- CADASTRO INICIAL DE EXEMPLO
-- Troque pelos dados reais. Pode executar mais de uma vez sem duplicar
-- turno, máquina, peça e molde graças aos códigos únicos.
-- ----------------------------------------------------------------------------
insert into public.turnos (nome, hora_inicio, hora_fim, duracao_intervalo_padrao_min)
values ('2º turno', '15:00', '23:00', 60)
on conflict (nome) do update
set hora_inicio = excluded.hora_inicio,
    hora_fim = excluded.hora_fim,
    duracao_intervalo_padrao_min = excluded.duracao_intervalo_padrao_min;

-- Exemplos comentados: descomente e ajuste, ou cadastre pela tela
-- de Configurações da nova versão.
--
-- insert into public.maquinas (codigo, nome, ordem_exibicao) values
--   ('01', 'Injetora 01', 1),
--   ('02', 'Injetora 02', 2),
--   ('04', 'Injetora 04', 4)
-- on conflict (codigo) do nothing;
--
-- insert into public.pecas (codigo, nome) values
--   ('PCA-001', 'Nome da peça')
-- on conflict (codigo) do nothing;
--
-- insert into public.moldes (codigo, nome, peca_id, cavidades, ciclo_padrao_seg)
-- select 'MLD-001', 'Nome do molde', id, 4, 32.50
-- from public.pecas where codigo = 'PCA-001'
-- on conflict (codigo) do nothing;
--
-- insert into public.operadores (
--   nome, funcao, turno_id, hora_inicio_trabalho, hora_intervalo,
--   duracao_intervalo_min
-- )
-- select 'Nome do operador', 'operador', id, '15:00', '19:00', 60
-- from public.turnos where nome = '2º turno';

-- ----------------------------------------------------------------------------
-- CONSULTAS DE CONFERÊNCIA (opcionais)
-- ----------------------------------------------------------------------------
-- select * from public.vw_resumo_dia order by data desc limit 30;
-- select * from public.vw_gargalos_maquina order by desvio_medio_seg desc nulls last;
-- select * from public.vw_equipe_dia where data = current_date order by operador;
-- select * from public.vw_status_maquinas_dia
-- where data = current_date order by maquina_codigo;
