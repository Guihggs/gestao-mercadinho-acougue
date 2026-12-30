create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Quem pode usar o sistema. Ter conta não basta: precisa estar aqui.
create table public.membros (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  criado_em timestamptz not null default now()
);

-- Convites de uso único; só o hash é guardado, e só a função de servidor lê.
create table private.convites (
  codigo_hash text primary key,
  usado_em timestamptz,
  criado_em timestamptz not null default now()
);

create function private.eh_membro() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membros where user_id = (select auth.uid()));
$$;
revoke all on function private.eh_membro() from public;
grant execute on function private.eh_membro() to authenticated;

create table public.produtos (
  id uuid primary key,
  codigo_barras text check (codigo_barras ~ '^[0-9A-Za-z.\-]{3,48}$'),
  nome text not null check (length(trim(nome)) between 1 and 120),
  categoria text not null default 'Mercearia',
  unidade text not null check (unidade in ('un','kg')),
  preco_venda numeric(12,2) check (preco_venda >= 0),
  estoque_minimo numeric(12,3) check (estoque_minimo >= 0),
  ativo boolean not null default true,
  atualizado_em timestamptz not null,
  servidor_em timestamptz not null default clock_timestamp(),
  criado_por uuid default auth.uid() references auth.users(id) on delete set null
);
create index produtos_servidor_em on public.produtos (servidor_em, id);
create index produtos_codigo on public.produtos (codigo_barras);
create index produtos_criado_por on public.produtos (criado_por);

create table public.compras (
  id uuid primary key,
  fornecedor text check (length(fornecedor) <= 120),
  data date not null,
  cancelada_em timestamptz,
  criado_em timestamptz not null,
  atualizado_em timestamptz not null,
  servidor_em timestamptz not null default clock_timestamp(),
  criado_por uuid default auth.uid() references auth.users(id) on delete set null
);
create index compras_servidor_em on public.compras (servidor_em, id);
create index compras_criado_por on public.compras (criado_por);

-- Todo aumento ou baixa de estoque é uma linha que nunca muda.
create table public.movimentos (
  id uuid primary key,
  produto_id uuid not null references public.produtos(id),
  compra_id uuid references public.compras(id),
  tipo text not null check (tipo in ('compra','contagem')),
  quantidade numeric(12,3) not null check (quantidade <> 0),
  custo_total numeric(12,2) check (custo_total >= 0),
  criado_em timestamptz not null,
  servidor_em timestamptz not null default clock_timestamp(),
  criado_por uuid default auth.uid() references auth.users(id) on delete set null,
  check (tipo <> 'compra' or (compra_id is not null and quantidade > 0 and custo_total is not null))
);
create index movimentos_servidor_em on public.movimentos (servidor_em, id);
create index movimentos_produto on public.movimentos (produto_id);
create index movimentos_compra on public.movimentos (compra_id);
create index movimentos_criado_por on public.movimentos (criado_por);

-- Marca a hora do servidor (usada para baixar novidades) e, quando um celular
-- que ficou sem sinal envia uma edição mais velha, mantém a mais nova.
create function private.carimbar() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := least(new.atualizado_em, clock_timestamp());
  if tg_op = 'UPDATE' then
    if new.atualizado_em < old.atualizado_em then
      new := old;
    end if;
    new.criado_por := old.criado_por;
  end if;
  new.servidor_em := clock_timestamp();
  return new;
end $$;
create trigger carimbar before insert or update on public.produtos for each row execute function private.carimbar();
create trigger carimbar before insert or update on public.compras for each row execute function private.carimbar();

create function private.carimbar_movimento() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.servidor_em := clock_timestamp();
  return new;
end $$;
create trigger carimbar before insert on public.movimentos for each row execute function private.carimbar_movimento();

alter table public.membros enable row level security;
alter table private.convites enable row level security;
alter table public.produtos enable row level security;
alter table public.compras enable row level security;
alter table public.movimentos enable row level security;

revoke all on public.membros, public.produtos, public.compras, public.movimentos from anon, authenticated;
grant select on public.membros to authenticated;
grant select, insert, update on public.produtos, public.compras to authenticated;
grant select, insert on public.movimentos to authenticated;
grant select, insert, update, delete on public.membros, public.produtos, public.compras, public.movimentos to service_role;

create policy membros_ver on public.membros for select to authenticated using ((select private.eh_membro()));
create policy produtos_ver on public.produtos for select to authenticated using ((select private.eh_membro()));
create policy produtos_criar on public.produtos for insert to authenticated with check ((select private.eh_membro()));
create policy produtos_editar on public.produtos for update to authenticated using ((select private.eh_membro())) with check ((select private.eh_membro()));
create policy compras_ver on public.compras for select to authenticated using ((select private.eh_membro()));
create policy compras_criar on public.compras for insert to authenticated with check ((select private.eh_membro()));
create policy compras_editar on public.compras for update to authenticated using ((select private.eh_membro())) with check ((select private.eh_membro()));
create policy movimentos_ver on public.movimentos for select to authenticated using ((select private.eh_membro()));
create policy movimentos_criar on public.movimentos for insert to authenticated with check ((select private.eh_membro()));

-- Usadas só pela função de servidor "criar-conta".
create function public.reservar_convite(p_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update private.convites set usado_em = now() where codigo_hash = p_hash and usado_em is null;
  return found;
end $$;
create function public.devolver_convite(p_hash text) returns void
language sql security definer set search_path = '' as $$
  update private.convites set usado_em = null where codigo_hash = p_hash;
$$;
revoke all on function public.reservar_convite(text), public.devolver_convite(text) from public, anon, authenticated;
grant execute on function public.reservar_convite(text), public.devolver_convite(text) to service_role;
