-- この表は候補のみ。自由入力を許すため ui_shortcuts からは参照しない。
create table public.default_shortcut_group_master (
    game_id bigint not null constraint default_shortcut_group_master_game_id_fk
        references public.game_master(game_id) on delete restrict,
    group_name text not null constraint default_shortcut_group_master_group_name_ck
        check (group_name ~ '[^[:space:]　]' and char_length(group_name) <= 50),
    priority integer not null,
    constraint default_shortcut_group_master_pk primary key (game_id, group_name)
);

alter table public.default_shortcut_group_master enable row level security;
revoke all on public.default_shortcut_group_master from public, anon, authenticated;
grant select on public.default_shortcut_group_master to anon, authenticated;
create policy default_shortcut_group_master_read on public.default_shortcut_group_master
    for select to anon, authenticated using (true);

alter table public.ui_shortcuts alter column group_name set default '共通';
update public.ui_shortcuts
set group_name = '共通', updated_at = clock_timestamp()
where group_name = 'common';
