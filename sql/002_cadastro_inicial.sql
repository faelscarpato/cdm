-- Cadastro inicial CDM-MB v2 — dados passados por Rafa em 27/12/2026
-- Máquinas: número, marca, setor. Moldes: número, peça vinculada, ciclo padrão,
-- tempo de injeção padrão, tempo de recalque padrão e peso padrão em KG.
-- Na origem, injeção/recalque existiam como campos, mas vieram todos vazios.
-- Registros excluídos na origem (deleted_at) não entraram.
-- Ordem: banco novo = 001 depois 002. Banco que já rodou versão anterior = 003, depois 001, depois 002.

alter table public.maquinas add column if not exists marca text;
alter table public.moldes add column if not exists tempo_injecao_padrao_seg numeric(10,2);
alter table public.moldes add column if not exists tempo_recalque_padrao_seg numeric(10,2);
alter table public.moldes add column if not exists peso_padrao_kg numeric(12,4);

insert into public.maquinas (codigo, nome, marca, setor, ordem_exibicao, ativo) values
  ('01', 'Injetora 01', 'ROMI', 'A', 1, true),
  ('02', 'Injetora 02', 'ROMI', 'A', 2, true),
  ('03', 'Injetora 03', 'ROMI', 'A', 3, true),
  ('04', 'Injetora 04', 'ROMI', 'A', 4, true),
  ('05', 'Injetora 05', 'ROMI', 'A', 5, true),
  ('06', 'Injetora 06', 'ROMI', 'A', 6, true),
  ('09', 'Injetora 09', 'ROMI', 'A', 9, true),
  ('17', 'Injetora 17', 'ROMI', 'B', 17, true),
  ('18', 'Injetora 18', 'ROMI', 'B', 18, true),
  ('19', 'Injetora 19', 'ROMI', 'B', 19, true),
  ('20', 'Injetora 20', 'ROMI', 'B', 20, true),
  ('22', 'Injetora 22', 'TSONG', 'B', 22, true),
  ('24', 'Injetora 24', 'HIMACO', 'B', 24, true),
  ('25', 'Injetora 25', 'HIMACO', 'B', 25, true),
  ('32', 'Injetora 32', 'ROMI', 'A', 32, true),
  ('33', 'Injetora 33', 'ROMI', 'C', 33, true),
  ('34', 'Injetora 34', 'ROMI', 'C', 34, true),
  ('35', 'Injetora 35', 'ROMI', 'C', 35, true),
  ('37', 'Injetora 37', 'HIMACO', 'B', 37, true),
  ('38', 'Injetora 38', 'BMB', 'C', 38, true),
  ('39', 'Injetora 39', 'BMB', 'C', 39, true),
  ('40 - H1', 'Injetora 40 - H1', 'HAITIAN', 'A', 40, true),
  ('41 - H2', 'Injetora 41 - H2', 'HAITIAN', 'A', 41, true),
  ('42 - H3', 'Injetora 42 - H3', 'HAITIAN', 'A', 42, true),
  ('43 - H4', 'Injetora 43 - H4', 'HAITIAN', 'B', 43, true),
  ('44 - H5', 'Injetora 44 - H5', 'HAITIAN', 'B', 44, true),
  ('45 - H6', 'Injetora 45 - H6', 'HAITIAN', 'B', 45, true),
  ('55', 'Injetora 55', 'HAITIAN', 'B', 55, true),
  ('56', 'Injetora 56', 'HAITIAN', 'B', 56, true),
  ('57', 'Injetora 57', 'HIMACO', 'B', 57, true)
on conflict (codigo) do update set nome=excluded.nome, marca=excluded.marca, setor=excluded.setor, ordem_exibicao=excluded.ordem_exibicao, ativo=true;

-- Peças vinculadas a algum molde ativo
insert into public.pecas (nome) select 'CABIDE SLIM' where not exists (select 1 from public.pecas where lower(nome)=lower('CABIDE SLIM'));
insert into public.pecas (nome) select 'CESTO PARA PREGADOR' where not exists (select 1 from public.pecas where lower(nome)=lower('CESTO PARA PREGADOR'));
insert into public.pecas (nome) select 'COMEDOURO DE 2L' where not exists (select 1 from public.pecas where lower(nome)=lower('COMEDOURO DE 2L'));
insert into public.pecas (nome) select 'CONTAINER ORGANIZADOR DE 12L' where not exists (select 1 from public.pecas where lower(nome)=lower('CONTAINER ORGANIZADOR DE 12L'));
insert into public.pecas (nome) select 'ESCORREDOR DE TALHER' where not exists (select 1 from public.pecas where lower(nome)=lower('ESCORREDOR DE TALHER'));
insert into public.pecas (nome) select 'FRUTEIRA VERTICAL GRADE' where not exists (select 1 from public.pecas where lower(nome)=lower('FRUTEIRA VERTICAL GRADE'));
insert into public.pecas (nome) select 'Gancho Vaso Cuia' where not exists (select 1 from public.pecas where lower(nome)=lower('Gancho Vaso Cuia'));
insert into public.pecas (nome) select 'LAVA ARROZ' where not exists (select 1 from public.pecas where lower(nome)=lower('LAVA ARROZ'));
insert into public.pecas (nome) select 'ORGANIZADOR TRANSPARENTE 1L' where not exists (select 1 from public.pecas where lower(nome)=lower('ORGANIZADOR TRANSPARENTE 1L'));
insert into public.pecas (nome) select 'Porta Frios' where not exists (select 1 from public.pecas where lower(nome)=lower('Porta Frios'));
insert into public.pecas (nome) select 'Tampa Caixa Organizadora 11/17L' where not exists (select 1 from public.pecas where lower(nome)=lower('Tampa Caixa Organizadora 11/17L'));
insert into public.pecas (nome) select 'TAMPA CAIXA ORGANIZADORA 7,5L' where not exists (select 1 from public.pecas where lower(nome)=lower('TAMPA CAIXA ORGANIZADORA 7,5L'));
insert into public.pecas (nome) select 'TAMPA DA SABONETEIRA OVAL' where not exists (select 1 from public.pecas where lower(nome)=lower('TAMPA DA SABONETEIRA OVAL'));
insert into public.pecas (nome) select 'TAMPA RETANGULAR 350ML' where not exists (select 1 from public.pecas where lower(nome)=lower('TAMPA RETANGULAR 350ML'));
insert into public.pecas (nome) select 'Vaso Cuia 30' where not exists (select 1 from public.pecas where lower(nome)=lower('Vaso Cuia 30'));
insert into public.pecas (nome) select 'Vaso Redondo 30x30 15,5L' where not exists (select 1 from public.pecas where lower(nome)=lower('Vaso Redondo 30x30 15,5L'));

with dados(codigo, peca, ciclo_padrao_seg, tempo_injecao_padrao_seg, tempo_recalque_padrao_seg, peso_padrao_kg) as (values
  ('16', null, 6.94, null, null, null),
  ('20', 'TAMPA RETANGULAR 350ML', 10.1, null, null, null),
  ('30', null, 29.72, null, null, null),
  ('33', 'TAMPA CAIXA ORGANIZADORA 7,5L', null, null, null, null),
  ('34', null, null, null, null, null),
  ('35', 'COMEDOURO DE 2L', null, null, null, null),
  ('38', 'TAMPA CAIXA ORGANIZADORA 7,5L', null, null, null, null),
  ('39', 'ORGANIZADOR TRANSPARENTE 1L', null, null, null, null),
  ('91', null, 18.35, null, null, null),
  ('93', 'FRUTEIRA VERTICAL GRADE', 38.5, null, null, null),
  ('94', 'CESTO PARA PREGADOR', null, null, null, null),
  ('97', 'LAVA ARROZ', null, null, null, null),
  ('98', null, 13.8, null, null, 0.077),
  ('99', 'CABIDE SLIM', 13.3, null, null, null),
  ('106', null, 26.8, null, null, null),
  ('109', 'Vaso Redondo 30x30 15,5L', null, null, null, null),
  ('110', null, 29.2, null, null, null),
  ('117', 'ESCORREDOR DE TALHER', 22, null, null, null),
  ('133', null, 19.3, null, null, null),
  ('134', 'CONTAINER ORGANIZADOR DE 12L', null, null, null, null),
  ('152', 'TAMPA DA SABONETEIRA OVAL', null, null, null, null),
  ('155', null, 13.76, null, null, null),
  ('162', null, 9.3, null, null, null),
  ('164', null, 14.1, null, null, null),
  ('178', 'Porta Frios', null, null, null, null),
  ('211', null, 10.5, null, null, null),
  ('218', null, 14.9, null, null, null),
  ('239', null, 14.04, null, null, null),
  ('240', null, 14.47, null, null, null),
  ('241', null, 12.66, null, null, null),
  ('252', null, 33.9, null, null, null),
  ('253', 'Tampa Caixa Organizadora 11/17L', null, null, null, null),
  ('267', null, 24.5, null, null, null),
  ('283', 'Vaso Cuia 30', 20.27, null, null, null),
  ('284', 'Gancho Vaso Cuia', null, null, null, null)
)
insert into public.moldes (codigo, nome, peca_id, ciclo_padrao_seg, tempo_injecao_padrao_seg, tempo_recalque_padrao_seg, peso_padrao_kg, ativo)
select d.codigo, coalesce(d.peca, 'Molde ' || d.codigo), p.id, d.ciclo_padrao_seg, d.tempo_injecao_padrao_seg, d.tempo_recalque_padrao_seg, d.peso_padrao_kg, true
from dados d left join public.pecas p on lower(p.nome)=lower(d.peca)
on conflict (codigo) do update set nome=excluded.nome, peca_id=excluded.peca_id, ciclo_padrao_seg=excluded.ciclo_padrao_seg, tempo_injecao_padrao_seg=excluded.tempo_injecao_padrao_seg, tempo_recalque_padrao_seg=excluded.tempo_recalque_padrao_seg, peso_padrao_kg=excluded.peso_padrao_kg, ativo=true;

-- Totais: 30 máquinas, 35 moldes, 16 peças vinculadas.
