create table public.clientes (
  id uuid primary key,
  nome text not null check (length(trim(nome)) between 1 and 120),
  telefone text check (length(telefone) <= 30),
  ativo boolean not null default true,
  atualizado_em timestamptz not null,
  servidor_em timestamptz not null default clock_timestamp(),
  criado_por uuid default auth.uid() references auth.users(id) on delete set null
);
create index clientes_servidor_em on public.clientes (servidor_em, id);
create index clientes_criado_por on public.clientes (criado_por);

create table public.vendas (
  id uuid primary key,
  cliente_id uuid references public.clientes(id),
  total numeric(12,2) not null check (total >= 0),
  cancelada_em timestamptz,
  criado_em timestamptz not null,
  atualizado_em timestamptz not null,
  servidor_em timestamptz not null default clock_timestamp(),
  criado_por uuid default auth.uid() references auth.users(id) on delete set null
);
create index vendas_servidor_em on public.vendas (servidor_em, id);
create index vendas_cliente on public.vendas (cliente_id);
create index vendas_criado_por on public.vendas (criado_por);

-- Livro caixa. Fiado fica anotado, mas só entra no caixa quando vira recebimento.
create table public.lancamentos (
  id uuid primary key,
  tipo text not null check (tipo in ('venda','recebimento','entrada','saida')),
  forma text not null check (forma in ('dinheiro','pix','debito','credito','fiado')),
  valor numeric(12,2) not null check (valor > 0),
  descricao text check (length(descricao) <= 200),
  venda_id uuid references public.vendas(id),
  cliente_id uuid references public.clientes(id),
  cancelado_em timestamptz,
  criado_em timestamptz not null,
  atualizado_em timestamptz not null,
  servidor_em timestamptz not null default clock_timestamp(),
  criado_por uuid default auth.uid() references auth.users(id) on delete set null,
  constraint lancamento_da_venda check ((tipo = 'venda') = (venda_id is not null)),
  constraint fiado_so_na_venda_com_cliente check (forma <> 'fiado' or (tipo = 'venda' and cliente_id is not null)),
  constraint recebimento_tem_cliente check (tipo <> 'recebimento' or cliente_id is not null)
);
create index lancamentos_servidor_em on public.lancamentos (servidor_em, id);
create index lancamentos_venda on public.lancamentos (venda_id);
create index lancamentos_cliente on public.lancamentos (cliente_id);
create index lancamentos_criado_por on public.lancamentos (criado_por);

alter table public.movimentos add column venda_id uuid references public.vendas(id), add column valor_total numeric(12,2) check (valor_total >= 0);
create index movimentos_venda on public.movimentos (venda_id);
alter table public.movimentos drop constraint movimentos_tipo_check;
alter table public.movimentos add constraint movimentos_tipo_check check (tipo in ('compra','contagem','venda'));
alter table public.movimentos add constraint movimentos_venda_check check (tipo <> 'venda' or (venda_id is not null and quantidade < 0 and valor_total is not null));

create trigger carimbar before insert or update on public.clientes for each row execute function private.carimbar();
create trigger carimbar before insert or update on public.vendas for each row execute function private.carimbar();
create trigger carimbar before insert or update on public.lancamentos for each row execute function private.carimbar();

alter table public.clientes enable row level security;
alter table public.vendas enable row level security;
alter table public.lancamentos enable row level security;
revoke all on public.clientes, public.vendas, public.lancamentos from anon, authenticated;
grant select, insert, update on public.clientes, public.vendas, public.lancamentos to authenticated;
grant select, insert, update, delete on public.clientes, public.vendas, public.lancamentos to service_role;

create policy clientes_ver on public.clientes for select to authenticated using ((select private.eh_membro()));
create policy clientes_criar on public.clientes for insert to authenticated with check ((select private.eh_membro()));
create policy clientes_editar on public.clientes for update to authenticated using ((select private.eh_membro())) with check ((select private.eh_membro()));
create policy vendas_ver on public.vendas for select to authenticated using ((select private.eh_membro()));
create policy vendas_criar on public.vendas for insert to authenticated with check ((select private.eh_membro()));
create policy vendas_editar on public.vendas for update to authenticated using ((select private.eh_membro())) with check ((select private.eh_membro()));
create policy lancamentos_ver on public.lancamentos for select to authenticated using ((select private.eh_membro()));
create policy lancamentos_criar on public.lancamentos for insert to authenticated with check ((select private.eh_membro()));
create policy lancamentos_editar on public.lancamentos for update to authenticated using ((select private.eh_membro())) with check ((select private.eh_membro()));
