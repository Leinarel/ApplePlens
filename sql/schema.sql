create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  name text not null check (char_length(name) between 2 and 40),
  bio text not null default '' check (char_length(bio) <= 160),
  is_private boolean not null default false,
  notify_suka boolean not null default true,
  notify_simpan boolean not null default true,
  avatar_url text,
  avatar_path text,
  avatar_kind text check (avatar_kind in ('image', 'video')),
  banner_url text,
  banner_path text,
  banner_kind text check (banner_kind in ('image', 'video')),
  created_at timestamptz not null default now()
);

alter table public.users
  add column if not exists avatar_kind text check (avatar_kind in ('image', 'video'));

create table if not exists public.pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  description text not null default '' check (char_length(description) <= 500),
  category text not null check (category in ('Seni', 'Arsitektur', 'Fashion', 'Makanan', 'Perjalanan', 'Interior', 'Fotografi', 'Kecantikan')),
  link text not null default '' check (link = '' or link ~* '^https?://'),
  image_url text not null,
  image_path text not null,
  aspect_ratio double precision not null default 0.75 check (aspect_ratio between 0.2 and 5),
  created_at timestamptz not null default now()
);

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  kind text not null default 'papan' check (kind in ('papan', 'kolase')),
  description text not null default '' check (char_length(description) <= 160),
  created_at timestamptz not null default now()
);

create table if not exists public.board_pins (
  board_id uuid not null references public.boards (id) on delete cascade,
  pin_id uuid not null references public.pins (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (board_id, pin_id)
);

create table if not exists public.likes (
  user_id uuid not null references public.users (id) on delete cascade,
  pin_id uuid not null references public.pins (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, pin_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  kind text not null check (kind in ('suka', 'simpan', 'sistem')),
  text text not null check (char_length(text) <= 300),
  pin_id uuid references public.pins (id) on delete set null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  term text not null check (char_length(term) between 2 and 40),
  created_at timestamptz not null default now()
);

create index if not exists pins_created_idx on public.pins (created_at desc);
create index if not exists pins_user_idx on public.pins (user_id);
create index if not exists boards_user_idx on public.boards (user_id);
create index if not exists board_pins_pin_idx on public.board_pins (pin_id);
create index if not exists likes_pin_idx on public.likes (pin_id);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists searches_user_idx on public.searches (user_id, created_at desc);

create or replace function public.bisa_melihat_pengguna(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users u
    where u.id = target and (not u.is_private or u.id = auth.uid())
  );
$$;

create or replace function public.tangani_pengguna_baru()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, username, name)
  values (new.id, new.raw_user_meta_data ->> 'username', new.raw_user_meta_data ->> 'name');
  return new;
end;
$$;

drop trigger if exists pengguna_baru on auth.users;
create trigger pengguna_baru
  after insert on auth.users
  for each row execute function public.tangani_pengguna_baru();

create or replace function public.kunci_username()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.username is distinct from old.username then
    raise exception 'Nama pengguna tidak dapat diubah.';
  end if;
  return new;
end;
$$;

drop trigger if exists kunci_username_pengguna on public.users;
create trigger kunci_username_pengguna
  before update on public.users
  for each row execute function public.kunci_username();

create or replace function public.hapus_akun_saya()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.hapus_akun_saya() from public, anon;
grant execute on function public.hapus_akun_saya() to authenticated;

alter table public.users enable row level security;
alter table public.pins enable row level security;
alter table public.boards enable row level security;
alter table public.board_pins enable row level security;
alter table public.likes enable row level security;
alter table public.notifications enable row level security;
alter table public.searches enable row level security;

create policy "profil dibaca semua orang" on public.users for select using (true);
create policy "profil diubah pemiliknya" on public.users for update using (id = auth.uid()) with check (id = auth.uid());

create policy "pin dibaca sesuai privasi" on public.pins for select using (public.bisa_melihat_pengguna(user_id));
create policy "pin dibuat pemiliknya" on public.pins for insert with check (user_id = auth.uid());
create policy "pin dihapus pemiliknya" on public.pins for delete using (user_id = auth.uid());

create policy "papan milik sendiri" on public.boards for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "isi papan dibaca pemiliknya" on public.board_pins for select
  using (exists (select 1 from public.boards b where b.id = board_pins.board_id and b.user_id = auth.uid()));
create policy "pin disimpan ke papan sendiri" on public.board_pins for insert
  with check (
    exists (select 1 from public.boards b where b.id = board_pins.board_id and b.user_id = auth.uid())
    and exists (select 1 from public.pins p where p.id = board_pins.pin_id and public.bisa_melihat_pengguna(p.user_id))
  );
create policy "pin dilepas dari papan" on public.board_pins for delete
  using (
    exists (select 1 from public.boards b where b.id = board_pins.board_id and b.user_id = auth.uid())
    or exists (select 1 from public.pins p where p.id = board_pins.pin_id and p.user_id = auth.uid())
  );

create policy "suka dibaca semua orang" on public.likes for select using (true);
create policy "suka dibuat pengguna" on public.likes for insert
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.pins p where p.id = likes.pin_id and public.bisa_melihat_pengguna(p.user_id))
  );
create policy "suka dihapus" on public.likes for delete
  using (
    user_id = auth.uid()
    or exists (select 1 from public.pins p where p.id = likes.pin_id and p.user_id = auth.uid())
  );

create policy "notifikasi dibaca pemiliknya" on public.notifications for select using (user_id = auth.uid());
create policy "notifikasi ditandai dibaca" on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifikasi dibuat dari interaksi" on public.notifications for insert
  with check (
    auth.uid() is not null
    and user_id <> auth.uid()
    and kind in ('suka', 'simpan')
    and pin_id is not null
    and exists (select 1 from public.pins p where p.id = notifications.pin_id and p.user_id = notifications.user_id)
  );
create policy "notifikasi dihapus" on public.notifications for delete
  using (
    user_id = auth.uid()
    or exists (select 1 from public.pins p where p.id = notifications.pin_id and p.user_id = auth.uid())
  );

create policy "riwayat pencarian milik sendiri" on public.searches for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pin-media',
  'pin-media',
  true,
  null,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profil-media',
  'profil-media',
  true,
  null,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "unggah pin oleh pemilik" on storage.objects for insert to authenticated
  with check (bucket_id = 'pin-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "hapus pin oleh pemilik" on storage.objects for delete to authenticated
  using (bucket_id = 'pin-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "unggah profil oleh pemilik" on storage.objects for insert to authenticated
  with check (bucket_id = 'profil-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "hapus profil oleh pemilik" on storage.objects for delete to authenticated
  using (bucket_id = 'profil-media' and (storage.foldername(name))[1] = auth.uid()::text);
