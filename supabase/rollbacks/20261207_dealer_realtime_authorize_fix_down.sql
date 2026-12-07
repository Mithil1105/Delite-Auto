drop policy if exists "dealer order realtime: own dealer channel only" on realtime.messages;

create policy "dealer order realtime: own dealer channel only"
on realtime.messages
for select
to authenticated
using (
  realtime.topic() = 'dealer-orders:' || (
    select du.dealer_id::text from public.dealer_users du where du.auth_user_id = (select auth.uid()) limit 1
  )
);

drop function if exists private.current_dealer_id();
