create table public.game_master (
    game_id bigint generated always as identity constraint game_master_pk primary key,
    game_name text not null constraint game_master_game_name check (game_name ~ '[^[:space:]　]' and char_length(game_name) <= 100)
);

alter table public.game_master enable row level security;
revoke all on public.game_master from public, anon, authenticated;
revoke all on sequence public.game_master_game_id_seq from public, anon, authenticated;

create table public.game_dict_master (
    dict_id bigint generated always as identity constraint game_dict_master_pk primary key,
    game_id bigint not null constraint game_dict_master_game_id_fk references public.game_master(game_id) on delete restrict,
    source_word text not null constraint game_dict_master_source_word check (source_word ~ '[^[:space:]　]' and char_length(source_word) <= 50),
    dest_word text not null constraint game_dict_master_dest_word check (dest_word ~ '[^[:space:]　]' and char_length(dest_word) <= 100),
    dest_image text constraint game_dict_master_dest_image check (char_length(dest_image) <= 2048),
    width integer constraint game_dict_master_width check (width > 0),
    height integer constraint game_dict_master_height check (height > 0),
    constraint game_dict_master_key unique (game_id, source_word)
);

alter table public.game_dict_master enable row level security;
revoke all on public.game_dict_master from public, anon, authenticated;
revoke all on sequence public.game_dict_master_dict_id_seq from public, anon, authenticated;

create table public.default_button_master (
    btn_id bigint generated always as identity constraint default_button_master_pk primary key,
    dict_id bigint not null constraint default_button_master_dict_id_fk references public.game_dict_master(dict_id) on delete restrict,
    constraint default_button_master_key unique (dict_id),
    priority integer not null,
    operation_type integer not null constraint default_button_master_type check (operation_type in (0,1,2,3))
);

alter table public.default_button_master enable row level security;
revoke all on public.default_button_master from public, anon, authenticated;
revoke all on sequence public.default_button_master_btn_id_seq from public, anon, authenticated;

create table public.user_accounts (
    uid bigint generated always as identity constraint user_accounts_pk primary key,
    game_id bigint not null constraint user_accounts_game_id_fk references public.game_master(game_id) on delete restrict,
    page_title text not null default 'コンボメモ' constraint user_accounts_page_title check (page_title ~ '[^[:space:]　]' and char_length(page_title) <= 100),
    page_desc text not null default '' constraint user_accounts_page_desc check (char_length(page_desc) <= 4000),
    header_str text not null default '' constraint user_accounts_header_str check (char_length(header_str) <= 4000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    deleted_at timestamptz,
    constraint user_accounts_time check (created_at <= updated_at)
);

alter table public.user_accounts enable row level security;
revoke all on public.user_accounts from public, anon, authenticated;
revoke all on sequence public.user_accounts_uid_seq from public, anon, authenticated;

create table public.user_credentials (
    uid bigint not null constraint user_credentials_uid_fk references public.user_accounts(uid) on delete restrict,
    constraint user_credentials_pk primary key (uid),
    uuid uuid not null constraint user_credentials_uuid unique constraint user_credentials_auth_fk references auth.users(id) on delete restrict,
    admin_password_hash text,
    common_password_hash text
);

alter table public.user_credentials enable row level security;
revoke all on public.user_credentials from public, anon, authenticated;

create table public.user_permissions (
    owner_id bigint not null constraint user_permissions_owner_id_fk references public.user_accounts(uid) on delete restrict,
    editor_id bigint not null constraint user_permissions_editor_id_fk references public.user_accounts(uid) on delete restrict,
    created_at timestamptz not null default now(),
    constraint user_permissions_pk primary key (owner_id, editor_id),
    constraint user_permissions_different check (owner_id <> editor_id)
);

create index user_permissions_editor_id_idx on public.user_permissions (editor_id);

alter table public.user_permissions enable row level security;
revoke all on public.user_permissions from public, anon, authenticated;

create table public.tree_nodes (
    node_id bigint generated always as identity constraint tree_nodes_pk primary key,
    owner_id bigint not null constraint tree_nodes_owner_id_fk references public.user_accounts(uid) on delete restrict,
    parent_id bigint,
    title text not null constraint tree_nodes_title check (title ~ '[^[:space:]　]' and char_length(title) <= 100),
    inherit_command boolean not null default true,
    common_combo_text text constraint tree_nodes_common_combo_text check (char_length(common_combo_text) <= 4000),
    priority integer not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    deleted_at timestamptz,
    constraint tree_nodes_key unique (owner_id, node_id),
    constraint tree_nodes_parent_fk foreign key (owner_id, parent_id) references public.tree_nodes(owner_id, node_id) on delete restrict,
    constraint tree_nodes_self check (node_id <> parent_id),
    constraint tree_nodes_time check (created_at <= updated_at)
);

create index tree_nodes_parent_id_idx on public.tree_nodes (parent_id);

alter table public.tree_nodes enable row level security;
revoke all on public.tree_nodes from public, anon, authenticated;
revoke all on sequence public.tree_nodes_node_id_seq from public, anon, authenticated;

create unique index tree_nodes_root on public.tree_nodes (owner_id) where parent_id is null;

create table public.combo_data (
    combo_id bigint generated always as identity constraint combo_data_pk primary key,
    node_id bigint not null constraint combo_data_node_id_fk references public.tree_nodes(node_id) on delete restrict,
    title text not null constraint combo_data_title check (title ~ '[^[:space:]　]' and char_length(title) <= 100),
    combo_text text not null default '' constraint combo_data_text check (char_length(combo_text) <= 4000),
    damage integer constraint combo_data_damage check (damage >= 0),
    description text constraint combo_data_description check (char_length(description) <= 4000),
    priority integer not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    deleted_at timestamptz,
    constraint combo_data_time check (created_at <= updated_at)
);

create index combo_data_node_id_idx on public.combo_data (node_id);

alter table public.combo_data enable row level security;
revoke all on public.combo_data from public, anon, authenticated;
revoke all on sequence public.combo_data_combo_id_seq from public, anon, authenticated;

-- LIKE は型と NOT NULL を保持し、既定値・採番・業務 CHECK は複製しない。

create table public.tree_nodes_history (
    like public.tree_nodes,
    history_id bigint generated always as identity constraint tree_nodes_history_pk primary key,
    archived_at timestamptz not null default now(),
    constraint tree_nodes_history_node_id_fk foreign key (node_id) references public.tree_nodes(node_id) on delete restrict,
    constraint tree_nodes_history_owner_id_fk foreign key (owner_id) references public.user_accounts(uid) on delete restrict,
    constraint tree_nodes_history_parent_fk foreign key (owner_id, parent_id) references public.tree_nodes(owner_id, node_id) on delete restrict
);

create index tree_nodes_history_node_id_idx on public.tree_nodes_history (node_id);

alter table public.tree_nodes_history enable row level security;
revoke all on public.tree_nodes_history from public, anon, authenticated;

revoke all on sequence public.tree_nodes_history_history_id_seq from public, anon, authenticated;

-- LIKE は型と NOT NULL を保持し、既定値・採番・業務 CHECK は複製しない。

create table public.combo_data_history (
    like public.combo_data,
    history_id bigint generated always as identity constraint combo_data_history_pk primary key,
    archived_at timestamptz not null default now(),
    constraint combo_data_history_combo_id_fk foreign key (combo_id) references public.combo_data(combo_id) on delete restrict,
    constraint combo_data_history_node_id_fk foreign key (node_id) references public.tree_nodes(node_id) on delete restrict
);

create index combo_data_history_combo_id_idx on public.combo_data_history (combo_id);

alter table public.combo_data_history enable row level security;
revoke all on public.combo_data_history from public, anon, authenticated;

revoke all on sequence public.combo_data_history_history_id_seq from public, anon, authenticated;

create table public.ui_dict (
    user_dict_id bigint generated always as identity constraint ui_dict_pk primary key,
    owner_id bigint not null constraint ui_dict_owner_id_fk references public.user_accounts(uid) on delete restrict,
    source_word text not null constraint ui_dict_source_word check (source_word ~ '[^[:space:]　]' and char_length(source_word) <= 50),
    dest_word text not null constraint ui_dict_dest_word check (dest_word ~ '[^[:space:]　]' and char_length(dest_word) <= 100),
    dest_image text constraint ui_dict_dest_image check (char_length(dest_image) <= 2048),
    width integer constraint ui_dict_width check (width > 0),
    height integer constraint ui_dict_height check (height > 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    deleted_at timestamptz,
    constraint ui_dict_time check (created_at <= updated_at)
);

alter table public.ui_dict enable row level security;
revoke all on public.ui_dict from public, anon, authenticated;
revoke all on sequence public.ui_dict_user_dict_id_seq from public, anon, authenticated;

create unique index ui_dict_active on public.ui_dict (owner_id, source_word) where deleted_at is null;

create table public.ui_shortcuts (
    shortcut_id bigint generated always as identity constraint ui_shortcuts_pk primary key,
    owner_id bigint not null constraint ui_shortcuts_owner_id_fk references public.user_accounts(uid) on delete restrict,
    title text not null constraint ui_shortcuts_title check (title ~ '[^[:space:]　]' and char_length(title) <= 50),
    word text not null constraint ui_shortcuts_word check (word ~ '[^[:space:]　]' and char_length(word) <= 4000),
    group_name text not null default 'common' constraint ui_shortcuts_group_name check (group_name ~ '[^[:space:]　]' and char_length(group_name) <= 50),
    priority integer not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    deleted_at timestamptz,
    constraint ui_shortcuts_time check (created_at <= updated_at)
);

create index ui_shortcuts_owner_id_idx on public.ui_shortcuts (owner_id);

alter table public.ui_shortcuts enable row level security;
revoke all on public.ui_shortcuts from public, anon, authenticated;
revoke all on sequence public.ui_shortcuts_shortcut_id_seq from public, anon, authenticated;
