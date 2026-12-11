-- CMS page "landing": the editable content of the 3D landing page ("/") and 3D explorer ("/product"),
-- edited from Admin → Website → Landing Page with the same draft/publish model as the other pages.
-- One section holds everything as JSON; empty content means "use the built-in defaults"
-- (src/data/landingContent.ts). Safe to re-run. Existing RLS policies on the cms_* tables apply.
do $$
declare
  v_page_id uuid;
  v_section_id uuid;
begin
  select id into v_page_id from public.cms_pages where slug = 'landing';
  if v_page_id is null then
    insert into public.cms_pages (slug, title) values ('landing', 'Landing page') returning id into v_page_id;
  end if;

  select id into v_section_id from public.cms_sections where page_id = v_page_id and section_key = 'content';
  if v_section_id is null then
    insert into public.cms_sections (page_id, section_key, section_type, is_required)
      values (v_page_id, 'content', 'landing-content', true)
      returning id into v_section_id;
    insert into public.cms_section_drafts (section_id, display_order, content) values (v_section_id, 10, '{}'::jsonb);
    insert into public.cms_section_published (section_id, display_order, content) values (v_section_id, 10, '{}'::jsonb);
  end if;
end $$;
