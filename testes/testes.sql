-- Para no primeiro erro. Tudo é desfeito no fim.
begin;
create function pg_temp.confere(nome text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALHOU: %', nome; end if;
  raise notice 'ok: %', nome;
end $$;
create function pg_temp.recusa(nome text, comando text) returns void language plpgsql as $$
begin
  begin
    execute comando;
  exception when check_violation or insufficient_privilege or foreign_key_violation then
    raise notice 'ok: %', nome;
    return;
  end;
  raise exception 'FALHOU, foi aceito: %', nome;
end $$;

-- Dados
select pg_temp.confere('itens somam o total da venda', not exists (
  select 1 from vendas v where v.total <> (select sum(valor_total) from movimentos where venda_id = v.id)));
select pg_temp.confere('pagamentos somam o total da venda', not exists (
  select 1 from vendas v where v.total <> (select sum(valor) from lancamentos where venda_id = v.id)));
select pg_temp.confere('estoque nunca fica negativo', not exists (
  select 1 from (select sum(quantidade) over (partition by produto_id order by criado_em, id) as s from movimentos) x where s < 0));

-- Análises
select pg_temp.confere('curva ABC soma a receita inteira', (select sum(receita) from v_curva_abc) = (select sum(total) from vendas));
select pg_temp.confere('curva ABC termina em 100%', (select max(acumulado_pct) from v_curva_abc) = 100);
select pg_temp.confere('fiado aberto é vendido menos recebido', (select sum(em_aberto) from v_fiado_aberto)
  = (select sum(valor) filter (where forma = 'fiado') - sum(valor) filter (where tipo = 'recebimento') from lancamentos));
select pg_temp.confere('caixa entra igual a vendido menos fiado mais recebido', (select sum(entrou) from v_caixa_por_dia)
  = (select sum(valor) from lancamentos where tipo <> 'saida' and forma <> 'fiado'));
select pg_temp.confere('calendário sem buracos', (select count(*) = max(dia) - min(dia) + 1 from v_vendas_por_dia));

-- Venda cancelada sai de tudo e devolve o estoque
create temp table antes as select (select sum(quantidade) from v_estoque) as estoque, (select sum(receita) from v_vendas_por_dia) as receita;
create temp table alvo as select id, total, (select -sum(quantidade) from movimentos where venda_id = v.id) as itens from vendas v order by criado_em desc limit 1;
update vendas set cancelada_em = now(), atualizado_em = now() where id = (select id from alvo);
select pg_temp.confere('cancelar devolve o estoque', (select sum(quantidade) from v_estoque) = (select estoque from antes) + (select itens from alvo));
select pg_temp.confere('cancelar tira da receita', (select sum(receita) from v_vendas_por_dia) = (select receita from antes) - (select total from alvo));

-- Regras de preenchimento
select pg_temp.recusa('fiado sem cliente', $q$insert into lancamentos (id, tipo, forma, valor, venda_id, criado_em, atualizado_em)
  select gen_random_uuid(), 'venda', 'fiado', 10, id, now(), now() from vendas limit 1$q$);
select pg_temp.recusa('venda que aumenta o estoque', $q$insert into movimentos (id, produto_id, venda_id, tipo, quantidade, valor_total, criado_em)
  select gen_random_uuid(), (select id from produtos limit 1), id, 'venda', 5, 10, now() from vendas limit 1$q$);
select pg_temp.recusa('compra sem custo', $q$insert into movimentos (id, produto_id, compra_id, tipo, quantidade, criado_em)
  select gen_random_uuid(), (select id from produtos limit 1), id, 'compra', 5, now() from compras limit 1$q$);

-- Celular que ficou sem sinal e enviou uma edição velha
create temp table p as select id, nome from produtos limit 1;
update produtos set nome = 'Nome novo', atualizado_em = '2026-12-27 12:00Z' where id = (select id from p);
update produtos set nome = 'Nome velho', atualizado_em = '2026-12-27 11:00Z' where id = (select id from p);
select pg_temp.confere('edição velha não apaga a nova', (select nome from produtos where id = (select id from p)) = 'Nome novo');

-- Permissões
insert into auth.users values ('00000000-0000-4000-8000-00000000000a'), ('00000000-0000-4000-8000-00000000000b');
insert into membros (user_id, nome) values ('00000000-0000-4000-8000-00000000000a', 'Pessoa Exemplo');
insert into private.convites (codigo_hash) values ('abc');
select pg_temp.confere('convite vale uma vez só', reservar_convite('abc') and not reservar_convite('abc'));

set local role anon;
select pg_temp.recusa('sem login não lê vendas', 'select * from vendas');
select pg_temp.recusa('sem login não lê análises', 'select * from v_curva_abc');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000b';
select pg_temp.confere('conta que não é membro não vê nada', (select count(*) from produtos) + (select count(*) from v_estoque) + (select count(*) from membros) = 0);
select pg_temp.recusa('conta que não é membro não grava', $q$insert into clientes (id, nome, atualizado_em) values (gen_random_uuid(), 'X', now())$q$);
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
select pg_temp.confere('membro lê tabelas e análises', (select count(*) from produtos) > 0 and (select count(*) from v_curva_abc) > 0 and (select count(*) from v_reposicao) > 0 and (select count(*) from v_fiado_aberto) > 0);
select pg_temp.recusa('membro não altera movimento de estoque', 'update movimentos set quantidade = 1');
select pg_temp.recusa('membro não apaga venda', 'delete from vendas');
select pg_temp.recusa('membro não usa convites', $q$select reservar_convite('abc')$q$);
rollback;
