-- Uma linha só: os dados da loja, iguais em todos os celulares.
create table public.loja (
  id uuid primary key check (id = '00000000-0000-4000-8000-000000000001'),
  pix_chave text check (length(pix_chave) between 5 and 77),
  pix_nome text check (length(pix_nome) <= 60),
  pix_cidade text check (length(pix_cidade) <= 60),
  atualizado_em timestamptz not null,
  servidor_em timestamptz not null default clock_timestamp(),
  criado_por uuid default auth.uid() references auth.users(id) on delete set null
);
create index loja_criado_por on public.loja (criado_por);
create trigger carimbar before insert or update on public.loja for each row execute function private.carimbar();
alter table public.loja enable row level security;
revoke all on public.loja from anon, authenticated;
grant select, insert, update on public.loja to authenticated;
grant select, insert, update, delete on public.loja to service_role;
create policy loja_ver on public.loja for select to authenticated using ((select private.eh_membro()));
create policy loja_criar on public.loja for insert to authenticated with check ((select private.eh_membro()));
create policy loja_editar on public.loja for update to authenticated using ((select private.eh_membro())) with check ((select private.eh_membro()));
