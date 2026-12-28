-- 登録済みのタイトルは維持し、新規ページの既定値だけを変更する。
alter table public.user_accounts
    alter column page_title set default 'ComBoard';
