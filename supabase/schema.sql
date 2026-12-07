-- Esquema do Amigo Secreto. Rode no SQL Editor do Supabase (ou via API).
-- O navegador nunca acessa estas tabelas: só as funções da Vercel, com a
-- chave secreta (service role). RLS ligado e sem políticas = acesso negado
-- às chaves públicas (anon/authenticated).

create table if not exists public.eventos (
  id            uuid primary key,
  codigo        text not null unique,              -- vai no link de convite
  admin_hash    text not null unique,              -- sha256 do token do organizador
  nome          text not null,
  valor         text,
  data          date,
  obs           text,
  ciclo_unico   boolean not null default false,
  familia_separada boolean not null default false, -- responsável e seus dependentes não se tiram
  status        text not null default 'aberto' check (status in ('aberto', 'sorteado')),
  sorteado_em   timestamptz,
  criado_em     timestamptz not null default now()
);

create table if not exists public.participantes (
  id             uuid primary key,
  evento_id      uuid not null references public.eventos (id) on delete cascade,
  responsavel_id uuid references public.participantes (id) on delete cascade, -- preenchido nos menores
  nome           text not null,
  telefone       text,                              -- só adultos
  token_hash     text unique,                       -- sha256 do link pessoal (só adultos)
  amigo_id       uuid references public.participantes (id) on delete set null,
  criado_em      timestamptz not null default now(),
  check ((responsavel_id is null) = (token_hash is not null))
);
create index if not exists participantes_evento_idx on public.participantes (evento_id);
create unique index if not exists participantes_telefone_unq
  on public.participantes (evento_id, telefone) where telefone is not null;

create table if not exists public.restricoes (
  evento_id uuid not null references public.eventos (id) on delete cascade,
  a         uuid not null references public.participantes (id) on delete cascade,
  b         uuid not null references public.participantes (id) on delete cascade,
  primary key (evento_id, a, b),
  check (a < b)
);

alter table public.eventos       enable row level security;
alter table public.participantes enable row level security;
alter table public.restricoes    enable row level security;
revoke all on public.eventos, public.participantes, public.restricoes from anon, authenticated;

-- Grava o sorteio de forma atômica. Falha se a lista de inscritos mudou
-- desde que o sorteio foi calculado.
create or replace function public.aplicar_sorteio(p_evento uuid, p_pares jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total int;
begin
  perform 1 from eventos where id = p_evento for update;
  select count(*) into v_total from participantes where evento_id = p_evento;
  if v_total <> jsonb_array_length(p_pares)
     or v_total <> (select count(*) from participantes p
                    join jsonb_array_elements(p_pares) x on (x->>'id')::uuid = p.id
                    where p.evento_id = p_evento) then
    raise exception 'A lista de participantes mudou durante o sorteio. Tente de novo.';
  end if;
  update participantes p set amigo_id = (x->>'amigo')::uuid
    from jsonb_array_elements(p_pares) x
   where p.id = (x->>'id')::uuid and p.evento_id = p_evento;
  update eventos set status = 'sorteado', sorteado_em = now() where id = p_evento;
end;
$$;

revoke all on function public.aplicar_sorteio(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.aplicar_sorteio(uuid, jsonb) to service_role;
