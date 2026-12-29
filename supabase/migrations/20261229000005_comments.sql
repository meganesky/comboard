alter table public.user_accounts
    add column comment_display_limit integer not null default 20
        constraint user_accounts_comment_display_limit check (comment_display_limit between 1 and 100),
    add column comment_retention_days integer not null default 30
        constraint user_accounts_comment_retention_days check (comment_retention_days between 1 and 90);

create table public.comment_data (
    comment_id bigint generated always as identity constraint comment_data_pk primary key,
    combo_id bigint not null constraint comment_data_combo_id_fk
        references public.combo_data(combo_id) on delete restrict,
    author_id bigint not null constraint comment_data_author_id_fk
        references public.user_accounts(uid) on delete restrict,
    content text not null constraint comment_data_content
        check (content ~ '[^[:space:]　]' and char_length(content) between 1 and 500),
    created_at timestamptz not null default now(),
    deleted_at timestamptz
);

-- 上限を迂回できる直接SELECTは許さない。
alter table public.comment_data enable row level security;
revoke all on public.comment_data from public, anon, authenticated, service_role;
revoke all on sequence public.comment_data_comment_id_seq from public, anon, authenticated, service_role;
create index comment_data_active_idx on public.comment_data (combo_id, created_at desc, comment_id desc)
    where deleted_at is null;
