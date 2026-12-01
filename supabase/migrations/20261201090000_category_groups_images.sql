-- =============================================================================
-- Phase 5 storefront (customer app designs, 2026-12-01): category groups and
-- category images.
--   * parent_id: ONE level of grouping (e.g. "Vegetables" > "Fresh
--     vegetables"). Products stay attached to leaf categories.
--   * image_storage_key: object in the public `product-images` bucket.
-- Both columns are nullable, so existing data and APIs are unaffected.
-- =============================================================================

alter table public.categories
  add column parent_id uuid references public.categories (id),
  add column image_storage_key text check (
    image_storage_key is null
    or (image_storage_key ~ '^[a-z0-9][a-z0-9/_.-]+$' and char_length(image_storage_key) between 3 and 300
        and image_storage_key !~ '\.\.')
  ),
  add constraint categories_not_own_parent check (parent_id is null or parent_id <> id);

create index categories_parent_idx on public.categories (parent_id) where parent_id is not null;

comment on column public.categories.parent_id is 'Optional group (one level only). Products belong to leaf categories.';
comment on column public.categories.image_storage_key is 'Public product-images object for the category tile.';

-- One level only: a group cannot have a parent, and a child cannot be a group.
create function private.guard_category_depth()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is not null then
    if exists (select 1 from public.categories where id = new.parent_id and parent_id is not null) then
      raise exception 'category groups are one level deep' using errcode = '23514';
    end if;
    if exists (select 1 from public.categories where parent_id = new.id) then
      raise exception 'a category group cannot itself have a parent' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger categories_guard_depth before insert or update of parent_id on public.categories
  for each row execute function private.guard_category_depth();

revoke execute on all functions in schema private from public, anon;
