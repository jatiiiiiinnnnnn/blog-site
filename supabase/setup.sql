-- ============================================================
--  Side B: comments and likes
--  Paste this whole file into Supabase -> SQL Editor -> Run.
--  It is safe to run again (for example to change the password).
--
--  BEFORE RUNNING: replace CHANGE-THIS-PASSWORD below with your own
--  moderation password. You'll type it in the Studio to delete comments.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- Private settings (no public access)
create table if not exists public.blog_settings (
  key   text primary key,
  value text not null
);
alter table public.blog_settings enable row level security;

insert into public.blog_settings (key, value)
values ('moderation_password', extensions.crypt('CHANGE-THIS-PASSWORD', extensions.gen_salt('bf')))
on conflict (key) do update set value = excluded.value;

-- Comments
create table if not exists public.blog_comments (
  id         bigint generated always as identity primary key,
  post       text not null,
  name       text not null,
  body       text not null,
  ip_hash    text,
  created_at timestamptz not null default now()
);
create index if not exists blog_comments_post_idx on public.blog_comments (post, created_at);
create index if not exists blog_comments_ip_idx on public.blog_comments (ip_hash, created_at);
alter table public.blog_comments enable row level security;

-- Likes (one per visitor per post)
create table if not exists public.blog_likes (
  post       text not null,
  visitor    uuid not null,
  created_at timestamptz not null default now(),
  primary key (post, visitor)
);
alter table public.blog_likes enable row level security;

-- Row level security is on and there are no policies, so visitors can't touch
-- the tables directly. Everything goes through the functions below.

-- ---------- helpers (not callable by visitors) ----------
create or replace function public._client_ip_hash()
returns text language sql stable set search_path = public as $$
  select encode(extensions.digest(
    coalesce(nullif(split_part((current_setting('request.headers', true)::json) ->> 'x-forwarded-for', ',', 1), ''), 'unknown'),
    'sha256'), 'hex');
$$;

create or replace function public._password_ok(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select value = extensions.crypt(coalesce(p, ''), value) from blog_settings where key = 'moderation_password'),
    false);
$$;

revoke execute on function public._client_ip_hash() from public, anon, authenticated;
revoke execute on function public._password_ok(text) from public, anon, authenticated;

-- ---------- public functions ----------

-- Likes count, whether this visitor liked it, and the comments
create or replace function public.get_post(p_post text, p_visitor uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'likes',    (select count(*) from blog_likes where post = p_post),
    'liked',    exists (select 1 from blog_likes where post = p_post and visitor = p_visitor),
    'comments', coalesce((
      select json_agg(json_build_object('id', id, 'name', name, 'body', body, 'created_at', created_at) order by created_at)
      from blog_comments where post = p_post), '[]'::json)
  );
$$;

-- Like or unlike
create or replace function public.toggle_like(p_post text, p_visitor uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_liked boolean;
begin
  if p_post !~ '^/posts/[^/]{1,200}/$' then
    raise exception 'Unknown post.';
  end if;
  delete from blog_likes where post = p_post and visitor = p_visitor;
  if found then
    v_liked := false;
  else
    insert into blog_likes (post, visitor) values (p_post, p_visitor);
    v_liked := true;
  end if;
  return json_build_object('likes', (select count(*) from blog_likes where post = p_post), 'liked', v_liked);
end;
$$;

-- Add a comment (with basic spam protection)
create or replace function public.add_comment(p_post text, p_name text, p_body text, p_trap text default '')
returns json language plpgsql security definer set search_path = public as $$
declare
  v_ip  text := public._client_ip_hash();
  v_row blog_comments;
begin
  p_name := btrim(coalesce(p_name, ''));
  p_body := btrim(coalesce(p_body, ''));
  if coalesce(p_trap, '') <> '' then
    raise exception 'Comment rejected.';
  end if;
  if p_post !~ '^/posts/[^/]{1,200}/$' then
    raise exception 'Unknown post.';
  end if;
  if char_length(p_name) < 1 or char_length(p_name) > 60 then
    raise exception 'Please enter your name (up to 60 characters).';
  end if;
  if char_length(p_body) < 2 or char_length(p_body) > 2000 then
    raise exception 'Comments can be 2 to 2000 characters long.';
  end if;
  if (select count(*) from blog_comments where ip_hash = v_ip and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'You''re commenting a little fast. Please wait a few minutes and try again.';
  end if;
  insert into blog_comments (post, name, body, ip_hash) values (p_post, p_name, p_body, v_ip)
  returning * into v_row;
  return json_build_object('id', v_row.id, 'name', v_row.name, 'body', v_row.body, 'created_at', v_row.created_at);
end;
$$;

-- ---------- moderation (needs the password) ----------
create or replace function public.recent_comments(p_password text)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public._password_ok(p_password) then
    raise exception 'Wrong moderation password.';
  end if;
  return coalesce((
    select json_agg(c order by c.created_at desc)
    from (select id, post, name, body, created_at from blog_comments order by created_at desc limit 300) c
  ), '[]'::json);
end;
$$;

create or replace function public.delete_comment(p_id bigint, p_password text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public._password_ok(p_password) then
    raise exception 'Wrong moderation password.';
  end if;
  delete from blog_comments where id = p_id;
  return found;
end;
$$;

grant execute on function public.get_post(text, uuid)              to anon, authenticated;
grant execute on function public.toggle_like(text, uuid)           to anon, authenticated;
grant execute on function public.add_comment(text, text, text, text) to anon, authenticated;
grant execute on function public.recent_comments(text)             to anon, authenticated;
grant execute on function public.delete_comment(bigint, text)      to anon, authenticated;
