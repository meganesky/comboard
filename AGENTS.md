# Codexへの開発指示：ComBoard

2026-12-27時点の設計引き継ぎ。依頼者は設計判断と品質管理を担当し、Codexは実装・検証を担当する。初期公開を2027年正月休み中に目指す。完成度を際限なく上げず、実際に使える最小構成を優先する。

## 最初に読むファイル
- SPEC.md：目的・画面・機能・コマンド表記
- DATABASE.md：DB設計、制約、インデックス、履歴、初期データ
- SECURITY.md：権限、認証、RLS、共有パスワード
- RPC.md：DB更新処理、ロック、トランザクション、エラー処理
- IMPLEMENTATION.md：技術選定、作業順、未決事項
- TEST.md：受け入れ条件と検証項目

仕様が衝突する場合は黙って決めない。未決事項と実装上の提案は合意済み仕様と区別する。公開前のセキュリティ不備は単なる将来課題にしない。

## 作業ルール
- 最初に現在のリポジトリと実行環境を確認し、既存ファイルを尊重する。
- 実装は小さな単位に分ける。各段階で変更ファイル・動作確認・残課題を日本語で報告する。
- 最初はローカル環境構築、DBマイグレーションと検証だけ。画面の本実装・本番接続は次段階の指示を待つ。
- DBは学習目的でもある。テーブルや制約を無断で増減しない。DDL・RLS・RPCは理由とともに説明し、レビュー可能なSQLにする。
- SQLマイグレーションとシードデータはGitで管理。SQLは読みやすく、明示的なスキーマ修飾、型、制約名を付ける。
- トリガーは原則使わない。副作用がある更新は明示的なRPCで集約する。認可・ロック・履歴・更新を同一トランザクション内で処理する。
- TypeScript strict、意味のある型・命名、必要最小限の依存。共通処理は適切に分離するが過度な抽象化はしない。
- 秘密鍵、パスワード、ハッシュ、実ユーザーデータをソース、ログ、ドキュメント、Gitに入れない。環境変数の例はダミーのみ。
- ローカルのテストDBだけを操作する。既存DBのリセット、クラウドの作成・課金・本番デプロイ・本番DB変更は確認なしに行わない。
- 公式資料と導入バージョンを確認し、依存バージョンとロックファイルを固定する。実行していないテストを成功と報告しない。
- 初期リリースに不要な機能は勝手に実装しない。資料の「将来」扱いを守る。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
