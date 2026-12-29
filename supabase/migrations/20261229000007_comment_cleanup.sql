-- 19:00 UTC = 翌04:00 JST。親や投稿者の論理削除にかかわらず投稿時刻を基準にする。
select cron.schedule('comboard-comment-cleanup', '0 19 * * *', $job$
    delete from public.comment_data d
    using public.combo_data c, public.tree_nodes n, public.user_accounts a
    where d.combo_id = c.combo_id and c.node_id = n.node_id and n.owner_id = a.uid
      and d.created_at <= now() - a.comment_retention_days * interval '24 hours'
$job$);
