create function public.get_my_uid()
returns bigint
language sql stable security definer set search_path = ''
as $$
select uid from public.user_credentials where uuid = auth.uid();
$$;
revoke all on function public.get_my_uid() from public, anon, authenticated, service_role;
grant execute on function public.get_my_uid() to authenticated;

create function public.is_active_user(p_uid bigint)
returns boolean
language sql stable security invoker set search_path = ''
as $$
select exists (select 1 from public.user_accounts where uid = p_uid);
$$;
revoke all on function public.is_active_user(bigint) from public, anon, authenticated, service_role;
grant execute on function public.is_active_user(bigint) to anon, authenticated;

grant select on public.game_master to anon, authenticated;
create policy game_master_read on public.game_master for select to anon, authenticated
using (true);

grant select on public.game_dict_master to anon, authenticated;
create policy game_dict_master_read on public.game_dict_master for select to anon, authenticated
using (true);

grant select on public.default_button_master to anon, authenticated;
create policy default_button_master_read on public.default_button_master for select to anon, authenticated
using (true);

grant select (uid, game_id, page_title, page_desc, header_str, updated_at) on public.user_accounts to anon, authenticated;
create policy user_accounts_read on public.user_accounts for select to anon, authenticated
using (deleted_at is null);

grant select on public.user_permissions to authenticated;
create policy user_permissions_read on public.user_permissions for select to authenticated
using ((owner_id = public.get_my_uid() or editor_id = public.get_my_uid())
    and public.is_active_user(owner_id) and public.is_active_user(editor_id));

grant select (node_id, owner_id, parent_id, title, inherit_command, common_combo_text, priority, updated_at) on public.tree_nodes to anon, authenticated;
create policy tree_nodes_read on public.tree_nodes for select to anon, authenticated
using (deleted_at is null and public.is_active_user(owner_id));

grant select (combo_id, node_id, title, combo_text, damage, description, priority, updated_at) on public.combo_data to anon, authenticated;
create policy combo_data_read on public.combo_data for select to anon, authenticated
using (deleted_at is null and exists (select 1 from public.tree_nodes n where n.node_id = combo_data.node_id));

grant select on public.ui_dict to anon, authenticated;
create policy ui_dict_read on public.ui_dict for select to anon, authenticated
using (deleted_at is null and public.is_active_user(owner_id));

grant select on public.ui_shortcuts to anon, authenticated;
create policy ui_shortcuts_read on public.ui_shortcuts for select to anon, authenticated
using (deleted_at is null and public.is_active_user(owner_id));
