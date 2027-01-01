-- Portaria de Encomendas — schema e RLS RECOMENDADOS (documentação).
-- Nada aqui foi aplicado automaticamente. Revisar e rodar manualmente
-- no SQL Editor do Supabase, com backup, conferindo nomes de colunas.

-- ===== Tabelas (referência do que o app usa) =====
-- porteiros(id, usuario, nome, turno, ativo, admin, user_id uuid)
-- apartamentos(id, apto, obs)
-- moradores(id, apartamento_id, nome, zap)
-- entregas(id, apartamento_id, apto, nome, data_iso, data_hora,
--          recebido_por, turno_recebimento, status, data_retirada,
--          entregue_por, turno_entrega, criado_em)
-- fotos_entrega(id, entrega_id, url_publica, ordem)
-- Bucket de Storage: fotos-encomendas (PRIVADO)

-- ===== Apagar a senha antiga em texto puro (login antigo) =====
-- alter table public.porteiros drop column if exists senha;

-- ===== RLS: ativar em tudo, nada para anon =====
alter table public.porteiros     enable row level security;
alter table public.apartamentos  enable row level security;
alter table public.moradores     enable row level security;
alter table public.entregas      enable row level security;
alter table public.fotos_entrega enable row level security;

-- Porteiros ativos e logados leem as tabelas operacionais.
-- (Ajustar: se quiser, restringir leitura de moradores a porteiros ativos
--  com a função abaixo também nas outras tabelas.)
create or replace function public.eh_porteiro_ativo()
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.porteiros
    where user_id = auth.uid() and ativo = true
  );
$$;

create or replace function public.eh_admin()
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.porteiros
    where user_id = auth.uid() and ativo = true and admin = true
  );
$$;

-- Leitura/escrita operacional: somente porteiros ativos logados
create policy "porteiros ativos leem apartamentos" on public.apartamentos
  for select to authenticated using (public.eh_porteiro_ativo());
create policy "porteiros ativos escrevem apartamentos" on public.apartamentos
  for insert to authenticated with check (public.eh_porteiro_ativo());
create policy "porteiros ativos atualizam apartamentos" on public.apartamentos
  for update to authenticated using (public.eh_porteiro_ativo());

create policy "porteiros ativos leem moradores" on public.moradores
  for select to authenticated using (public.eh_porteiro_ativo());
create policy "porteiros ativos escrevem moradores" on public.moradores
  for insert to authenticated with check (public.eh_porteiro_ativo());
create policy "admin exclui moradores" on public.moradores
  for delete to authenticated using (public.eh_admin());

create policy "porteiros ativos leem entregas" on public.entregas
  for select to authenticated using (public.eh_porteiro_ativo());
create policy "porteiros ativos escrevem entregas" on public.entregas
  for insert to authenticated with check (public.eh_porteiro_ativo());
create policy "porteiros ativos atualizam entregas" on public.entregas
  for update to authenticated using (public.eh_porteiro_ativo());

create policy "porteiros ativos leem fotos" on public.fotos_entrega
  for select to authenticated using (public.eh_porteiro_ativo());
create policy "porteiros ativos escrevem fotos" on public.fotos_entrega
  for insert to authenticated with check (public.eh_porteiro_ativo());

-- Porteiros: todos os ativos leem a equipe; só admin altera
create policy "porteiros ativos leem porteiros" on public.porteiros
  for select to authenticated using (public.eh_porteiro_ativo());
create policy "admin atualiza porteiros" on public.porteiros
  for update to authenticated using (public.eh_admin());
create policy "admin insere porteiros" on public.porteiros
  for insert to authenticated with check (public.eh_admin());
create policy "admin exclui porteiros" on public.porteiros
  for delete to authenticated using (public.eh_admin());

-- Storage: bucket fotos-encomendas PRIVADO; leitura/escrita só autenticado
-- (criar no painel ou via SQL em storage.objects, ex.:)
-- create policy "porteiros leem fotos" on storage.objects
--   for select to authenticated
--   using (bucket_id = 'fotos-encomendas' and public.eh_porteiro_ativo());
-- create policy "porteiros sobem fotos" on storage.objects
--   for insert to authenticated
--   with check (bucket_id = 'fotos-encomendas' and public.eh_porteiro_ativo());
