create table if not exists public.reserva_emergencia (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('deposito', 'gasto_corretivo')),
  valor numeric(10, 2) not null default 0,
  data date not null default current_date,
  observacao text,
  criado_em timestamp with time zone default now()
);

alter table public.reserva_emergencia enable row level security;

create policy "Dono gerencia reserva_emergencia" on public.reserva_emergencia
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
