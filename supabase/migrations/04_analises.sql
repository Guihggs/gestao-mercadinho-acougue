-- Análises da versão pública. Não existem no sistema original.
-- Todas usam security_invoker: quem não é membro consulta e não recebe nenhuma linha.

create function public.dia_local(quando timestamptz) returns date
language sql immutable set search_path = '' as $$
  select (quando at time zone 'America/Sao_Paulo')::date;
$$;

-- Os dados de exemplo param em uma data fixa; "hoje" é o último dia com venda.
create function public.data_referencia() returns date
language sql stable set search_path = '' as $$
  select max(public.dia_local(criado_em)) from public.vendas where cancelada_em is null;
$$;

-- Custo médio móvel: cada entrada com custo recalcula a média; as saídas só baixam a quantidade.
-- O estado guarda {quantidade, custo médio}. É a mesma regra de calcularSaldos, em src/regras.ts.
create function private.custo_medio_passo(s numeric[], quantidade numeric, pago numeric) returns numeric[]
language sql immutable set search_path = '' as $$
  select array[
    s[1] + quantidade,
    case
      when quantidade > 0 and pago is not null
        then (greatest(s[1], 0) * coalesce(s[2], 0) + pago) / (case when s[2] is null then 0 else greatest(s[1], 0) end + quantidade)
      else s[2]
    end
  ];
$$;
create aggregate private.custo_medio_movel(numeric, numeric) (
  sfunc = private.custo_medio_passo, stype = numeric[], initcond = '{0,null}'
);
revoke all on function private.custo_medio_passo(numeric[], numeric, numeric) from public;
grant execute on function private.custo_medio_passo(numeric[], numeric, numeric) to authenticated;

create view public.v_estoque with (security_invoker = true) as
with saldos as (
  select m.produto_id, private.custo_medio_movel(m.quantidade, m.custo_total order by m.criado_em, m.id) as s
  from public.movimentos m
  left join public.compras c on c.id = m.compra_id
  left join public.vendas v on v.id = m.venda_id
  where c.cancelada_em is null and v.cancelada_em is null
  group by m.produto_id
)
select p.id as produto_id, p.nome, p.categoria, p.unidade, p.preco_venda, p.estoque_minimo,
       coalesce(s.s[1], 0) as quantidade, s.s[2] as custo_medio,
       round(coalesce(s.s[1] * s.s[2], 0), 2) as valor_em_estoque
from public.produtos p left join saldos s on s.produto_id = p.id
where p.ativo;

-- Um item por linha, já com receita, custo e lucro. Base das demais análises de venda.
create view public.v_itens_vendidos with (security_invoker = true) as
select v.id as venda_id, public.dia_local(v.criado_em) as dia, v.criado_em, m.produto_id, p.nome, p.categoria, p.unidade,
       -m.quantidade as quantidade, m.valor_total as receita, m.custo_total as custo, m.valor_total - m.custo_total as lucro
from public.movimentos m
join public.vendas v on v.id = m.venda_id and v.cancelada_em is null
join public.produtos p on p.id = m.produto_id;

-- O calendário vem de generate_series, para um dia sem venda aparecer com zero e entrar na média.
create view public.v_vendas_por_dia with (security_invoker = true) as
with dias as (
  select generate_series(min(public.dia_local(criado_em)), max(public.dia_local(criado_em)), interval '1 day')::date as dia
  from public.vendas where cancelada_em is null
), totais as (
  select dia, count(distinct venda_id) as vendas, sum(receita) as receita, sum(lucro) as lucro
  from public.v_itens_vendidos group by dia
)
select d.dia, coalesce(t.vendas, 0) as vendas, coalesce(t.receita, 0) as receita, coalesce(t.lucro, 0) as lucro,
       round(t.receita / t.vendas, 2) as ticket_medio,
       case when row_number() over w >= 7 then round(avg(coalesce(t.receita, 0)) over (w rows 6 preceding), 2) end as media_7_dias,
       lag(coalesce(t.receita, 0), 7) over w as receita_semana_anterior
from dias d left join totais t using (dia)
window w as (order by d.dia);

-- Curva ABC: A até 80% da receita acumulada, B até 95%, C o restante.
-- A comparação usa o acumulado antes do item, para o produto que cruza a linha ficar na classe maior.
create view public.v_curva_abc with (security_invoker = true) as
with produto as (
  select produto_id, nome, categoria, sum(receita) as receita, sum(lucro) as lucro,
         sum(lucro) / nullif(sum(receita) filter (where custo is not null), 0) as margem
  from public.v_itens_vendidos group by produto_id, nome, categoria
), acumulado as (
  select *, receita / sum(receita) over () as parte,
         sum(receita) over (order by receita desc, produto_id rows unbounded preceding) / sum(receita) over () as acumulado
  from produto
)
select row_number() over (order by receita desc, produto_id) as posicao, produto_id, nome, categoria, receita, lucro,
       round(100 * margem, 1) as margem_pct, round(100 * parte, 1) as parte_pct, round(100 * acumulado, 1) as acumulado_pct,
       case when acumulado - parte < 0.80 then 'A' when acumulado - parte < 0.95 then 'B' else 'C' end as classe
from acumulado;

-- Para quantos dias o estoque dá, pelo ritmo de venda dos últimos 28 dias (quatro semanas completas).
create view public.v_reposicao with (security_invoker = true) as
with ritmo as (
  select produto_id, sum(quantidade) / 28 as por_dia
  from public.v_itens_vendidos where dia > public.data_referencia() - 28 group by produto_id
)
select e.produto_id, e.nome, e.categoria, e.unidade, e.quantidade, e.estoque_minimo, round(r.por_dia, 2) as venda_por_dia,
       round(e.quantidade / nullif(r.por_dia, 0), 1) as dias_de_estoque,
       case when e.quantidade <= 0 then 'em falta' when e.quantidade <= e.estoque_minimo then 'repor' else 'ok' end as situacao
from public.v_estoque e left join ritmo r on r.produto_id = e.produto_id;

-- O cliente paga "por conta", sem dizer qual compra. O pagamento quita a dívida mais antiga primeiro.
create view public.v_fiado_aberto with (security_invoker = true) as
with validos as (
  select l.* from public.lancamentos l left join public.vendas v on v.id = l.venda_id
  where l.cancelado_em is null and v.cancelada_em is null and l.cliente_id is not null
), pago as (
  select cliente_id, sum(valor) as pago from validos where tipo = 'recebimento' group by cliente_id
), dividas as (
  select id, cliente_id, venda_id, public.dia_local(criado_em) as dia, valor,
         sum(valor) over (partition by cliente_id order by criado_em, id rows unbounded preceding) as acumulado
  from validos where forma = 'fiado'
), abertas as (
  select d.*, least(d.valor, d.acumulado - coalesce(p.pago, 0)) as em_aberto, public.data_referencia() - d.dia as dias
  from dividas d left join pago p using (cliente_id)
)
select a.cliente_id, c.nome as cliente, a.venda_id, a.dia, a.valor, a.em_aberto, a.dias,
       case when a.dias <= 15 then '0 a 15 dias' when a.dias <= 30 then '16 a 30 dias' else 'mais de 30 dias' end as faixa
from abertas a join public.clientes c on c.id = a.cliente_id
where a.em_aberto > 0;

-- Fiado não entra: só conta quando o cliente paga. Compra de mercadoria sai na data da compra.
create view public.v_caixa_por_dia with (security_invoker = true) as
with linhas as (
  select public.dia_local(l.criado_em) as dia, case when l.tipo = 'saida' then 0 else l.valor end as entrou, case when l.tipo = 'saida' then l.valor else 0 end as saiu
  from public.lancamentos l left join public.vendas v on v.id = l.venda_id
  where l.cancelado_em is null and v.cancelada_em is null and l.forma <> 'fiado'
  union all
  select c.data, 0, m.custo_total
  from public.movimentos m join public.compras c on c.id = m.compra_id where c.cancelada_em is null
)
select dia, sum(entrou) as entrou, sum(saiu) as saiu, sum(entrou) - sum(saiu) as resultado,
       sum(sum(entrou) - sum(saiu)) over (order by dia) as acumulado
from linhas group by dia;

revoke all on public.v_estoque, public.v_itens_vendidos, public.v_vendas_por_dia, public.v_curva_abc, public.v_reposicao, public.v_fiado_aberto, public.v_caixa_por_dia from anon, authenticated;
grant select on public.v_estoque, public.v_itens_vendidos, public.v_vendas_por_dia, public.v_curva_abc, public.v_reposicao, public.v_fiado_aberto, public.v_caixa_por_dia to authenticated;
