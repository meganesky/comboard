
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "combo_data": {
                  Row: {
                    "combo_id": number,"combo_text": string,"created_at": string,"damage": number | null,"deleted_at": string | null,"description": string | null,"node_id": number,"priority": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "combo_id"?: never,"combo_text"?: string,"created_at"?: string,"damage"?: number | null,"deleted_at"?: string | null,"description"?: string | null,"node_id": number,"priority": number,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "combo_id"?: never,"combo_text"?: string,"created_at"?: string,"damage"?: number | null,"deleted_at"?: string | null,"description"?: string | null,"node_id"?: number,"priority"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "combo_data_node_id_fk"
      columns: ["node_id"]
isOneToOne: false
      referencedRelation: "tree_nodes"
      referencedColumns: ["node_id"]
    }
                  ]
                },"combo_data_history": {
                  Row: {
                    "archived_at": string,"combo_id": number,"combo_text": string,"created_at": string,"damage": number | null,"deleted_at": string | null,"description": string | null,"history_id": number,"node_id": number,"priority": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string,"combo_id": number,"combo_text": string,"created_at": string,"damage"?: number | null,"deleted_at"?: string | null,"description"?: string | null,"history_id"?: never,"node_id": number,"priority": number,"title": string,"updated_at": string
                  }
                  Update: {
                    "archived_at"?: string,"combo_id"?: number,"combo_text"?: string,"created_at"?: string,"damage"?: number | null,"deleted_at"?: string | null,"description"?: string | null,"history_id"?: never,"node_id"?: number,"priority"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "combo_data_history_combo_id_fk"
      columns: ["combo_id"]
isOneToOne: false
      referencedRelation: "combo_data"
      referencedColumns: ["combo_id"]
    },{
      foreignKeyName: "combo_data_history_node_id_fk"
      columns: ["node_id"]
isOneToOne: false
      referencedRelation: "tree_nodes"
      referencedColumns: ["node_id"]
    }
                  ]
                },"comment_data": {
                  Row: {
                    "author_id": number,"combo_id": number,"comment_id": number,"content": string,"created_at": string,"deleted_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": number,"combo_id": number,"comment_id"?: never,"content": string,"created_at"?: string,"deleted_at"?: string | null
                  }
                  Update: {
                    "author_id"?: number,"combo_id"?: number,"comment_id"?: never,"content"?: string,"created_at"?: string,"deleted_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "comment_data_author_id_fk"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    },{
      foreignKeyName: "comment_data_combo_id_fk"
      columns: ["combo_id"]
isOneToOne: false
      referencedRelation: "combo_data"
      referencedColumns: ["combo_id"]
    }
                  ]
                },"default_button_master": {
                  Row: {
                    "btn_id": number,"dict_id": number,"operation_type": number,"priority": number
                  }
                  ComputedFields: never
                  Insert: {
                    "btn_id"?: never,"dict_id": number,"operation_type": number,"priority": number
                  }
                  Update: {
                    "btn_id"?: never,"dict_id"?: number,"operation_type"?: number,"priority"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "default_button_master_dict_id_fk"
      columns: ["dict_id"]
isOneToOne: true
      referencedRelation: "game_dict_master"
      referencedColumns: ["dict_id"]
    }
                  ]
                },"default_shortcut_group_master": {
                  Row: {
                    "game_id": number,"group_name": string,"priority": number
                  }
                  ComputedFields: never
                  Insert: {
                    "game_id": number,"group_name": string,"priority": number
                  }
                  Update: {
                    "game_id"?: number,"group_name"?: string,"priority"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "default_shortcut_group_master_game_id_fk"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_master"
      referencedColumns: ["game_id"]
    }
                  ]
                },"game_dict_master": {
                  Row: {
                    "dest_image": string | null,"dest_word": string,"dict_id": number,"game_id": number,"height": number | null,"source_word": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "dest_image"?: string | null,"dest_word": string,"dict_id"?: never,"game_id": number,"height"?: number | null,"source_word": string,"width"?: number | null
                  }
                  Update: {
                    "dest_image"?: string | null,"dest_word"?: string,"dict_id"?: never,"game_id"?: number,"height"?: number | null,"source_word"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_dict_master_game_id_fk"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_master"
      referencedColumns: ["game_id"]
    }
                  ]
                },"game_master": {
                  Row: {
                    "game_id": number,"game_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "game_id"?: never,"game_name": string
                  }
                  Update: {
                    "game_id"?: never,"game_name"?: string
                  }
                  Relationships: [

                  ]
                },"rate_limits": {
                  Row: {
                    "attempt_count": number,"scope": string,"target_key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_count": number,"scope": string,"target_key": string,"window_start": string
                  }
                  Update: {
                    "attempt_count"?: number,"scope"?: string,"target_key"?: string,"window_start"?: string
                  }
                  Relationships: [

                  ]
                },"shared_edit_sessions": {
                  Row: {
                    "created_at": string,"expires_at": string,"owner_id": number,"session_id": number,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at": string,"expires_at": string,"owner_id": number,"session_id"?: never,"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"owner_id"?: number,"session_id"?: never,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shared_edit_sessions_owner_fk"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    }
                  ]
                },"tree_nodes": {
                  Row: {
                    "common_combo_text": string | null,"created_at": string,"deleted_at": string | null,"inherit_command": boolean,"node_id": number,"owner_id": number,"parent_id": number | null,"priority": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "common_combo_text"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"inherit_command"?: boolean,"node_id"?: never,"owner_id": number,"parent_id"?: number | null,"priority": number,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "common_combo_text"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"inherit_command"?: boolean,"node_id"?: never,"owner_id"?: number,"parent_id"?: number | null,"priority"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tree_nodes_owner_id_fk"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    },{
      foreignKeyName: "tree_nodes_parent_fk"
      columns: ["owner_id","parent_id"]
isOneToOne: false
      referencedRelation: "tree_nodes"
      referencedColumns: ["owner_id","node_id"]
    }
                  ]
                },"tree_nodes_history": {
                  Row: {
                    "archived_at": string,"common_combo_text": string | null,"created_at": string,"deleted_at": string | null,"history_id": number,"inherit_command": boolean,"node_id": number,"owner_id": number,"parent_id": number | null,"priority": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string,"common_combo_text"?: string | null,"created_at": string,"deleted_at"?: string | null,"history_id"?: never,"inherit_command": boolean,"node_id": number,"owner_id": number,"parent_id"?: number | null,"priority": number,"title": string,"updated_at": string
                  }
                  Update: {
                    "archived_at"?: string,"common_combo_text"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"history_id"?: never,"inherit_command"?: boolean,"node_id"?: number,"owner_id"?: number,"parent_id"?: number | null,"priority"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tree_nodes_history_node_id_fk"
      columns: ["node_id"]
isOneToOne: false
      referencedRelation: "tree_nodes"
      referencedColumns: ["node_id"]
    },{
      foreignKeyName: "tree_nodes_history_owner_id_fk"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    },{
      foreignKeyName: "tree_nodes_history_parent_fk"
      columns: ["owner_id","parent_id"]
isOneToOne: false
      referencedRelation: "tree_nodes"
      referencedColumns: ["owner_id","node_id"]
    }
                  ]
                },"ui_dict": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"dest_image": string | null,"dest_word": string,"height": number | null,"owner_id": number,"source_word": string,"updated_at": string,"user_dict_id": number,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"dest_image"?: string | null,"dest_word": string,"height"?: number | null,"owner_id": number,"source_word": string,"updated_at"?: string,"user_dict_id"?: never,"width"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"dest_image"?: string | null,"dest_word"?: string,"height"?: number | null,"owner_id"?: number,"source_word"?: string,"updated_at"?: string,"user_dict_id"?: never,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ui_dict_owner_id_fk"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    }
                  ]
                },"ui_shortcuts": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"group_name": string,"owner_id": number,"priority": number,"shortcut_id": number,"title": string,"updated_at": string,"word": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"group_name"?: string,"owner_id": number,"priority": number,"shortcut_id"?: never,"title": string,"updated_at"?: string,"word": string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"group_name"?: string,"owner_id"?: number,"priority"?: number,"shortcut_id"?: never,"title"?: string,"updated_at"?: string,"word"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ui_shortcuts_owner_id_fk"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    }
                  ]
                },"user_accounts": {
                  Row: {
                    "comment_display_limit": number,"comment_retention_days": number,"created_at": string,"deleted_at": string | null,"game_id": number,"header_str": string,"page_desc": string,"page_title": string,"uid": number,"updated_at": string,"user_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "comment_display_limit"?: number,"comment_retention_days"?: number,"created_at"?: string,"deleted_at"?: string | null,"game_id": number,"header_str"?: string,"page_desc"?: string,"page_title"?: string,"uid"?: never,"updated_at"?: string,"user_name"?: string | null
                  }
                  Update: {
                    "comment_display_limit"?: number,"comment_retention_days"?: number,"created_at"?: string,"deleted_at"?: string | null,"game_id"?: number,"header_str"?: string,"page_desc"?: string,"page_title"?: string,"uid"?: never,"updated_at"?: string,"user_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_accounts_game_id_fk"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_master"
      referencedColumns: ["game_id"]
    }
                  ]
                },"user_credentials": {
                  Row: {
                    "admin_password_hash": string | null,"common_password_hash": string | null,"uid": number,"uuid": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_password_hash"?: string | null,"common_password_hash"?: string | null,"uid": number,"uuid": string
                  }
                  Update: {
                    "admin_password_hash"?: string | null,"common_password_hash"?: string | null,"uid"?: number,"uuid"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_credentials_uid_fk"
      columns: ["uid"]
isOneToOne: true
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    }
                  ]
                },"user_permissions": {
                  Row: {
                    "created_at": string,"editor_id": number,"owner_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"editor_id": number,"owner_id": number
                  }
                  Update: {
                    "created_at"?: string,"editor_id"?: number,"owner_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_permissions_editor_id_fk"
      columns: ["editor_id"]
isOneToOne: false
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    },{
      foreignKeyName: "user_permissions_owner_id_fk"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "user_accounts"
      referencedColumns: ["uid"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "consume_rate_limit":
{ Args: { "p_action": string,"p_ip_key": string,"p_owner_id": number }; Returns: number
                           },
"create_combo":
{ Args: { "p_combo_text": string,"p_damage": number,"p_description": string,"p_node_id": number,"p_title": string }; Returns: number
                           },
"create_comment":
{ Args: { "p_combo_id": number,"p_content": string }; Returns: number
                           },
"create_shortcut":
{ Args: { "p_group_name": string,"p_title": string,"p_word": string }; Returns: number
                           },
"create_tree_node":
{ Args: { "p_parent_id": number,"p_title": string }; Returns: number
                           },
"delete_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"delete_combo":
{ Args: { "p_combo_id": number,"p_updated_at": string }; Returns: undefined
                           },
"delete_comment":
{ Args: { "p_comment_id": number }; Returns: undefined
                           },
"delete_shortcut":
{ Args: { "p_shortcut_id": number,"p_updated_at": string }; Returns: undefined
                           },
"delete_subtree":
{ Args: { "p_node_id": number,"p_snapshot"?: string,"p_updated_at": string }; Returns: {
              "child_count": number,"combo_count": number,"comment_count": number,"snapshot": string
            }[]
                           },
"delete_tree_node":
{ Args: { "p_node_id": number,"p_updated_at": string }; Returns: undefined
                           },
"get_account_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "status": string,"uid": number
            }[]
                           },
"get_comments":
{ Args: { "p_combo_id": number }; Returns: {
              "author_name": string,"can_delete": boolean,"comment_id": number,"content": string,"created_at": string
            }[]
                           },
"get_my_uid":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"grant_editor":
{ Args: { "p_editor_id": number }; Returns: undefined
                           },
"guest_create_combo":
{ Args: { "p_combo_text": string,"p_damage": number,"p_description": string,"p_expected_hash": string,"p_node_id": number,"p_title": string }; Returns: number
                           },
"guest_create_tree_node":
{ Args: { "p_expected_hash": string,"p_parent_id": number,"p_title": string }; Returns: number
                           },
"guest_delete_combo":
{ Args: { "p_combo_id": number,"p_expected_hash": string,"p_updated_at": string }; Returns: undefined
                           },
"guest_delete_tree_node":
{ Args: { "p_expected_hash": string,"p_node_id": number,"p_updated_at": string }; Returns: undefined
                           },
"guest_move_combo":
{ Args: { "p_combo_id": number,"p_expected_hash": string,"p_node_id": number,"p_updated_at": string }; Returns: string
                           },
"guest_move_tree_node":
{ Args: { "p_expected_hash": string,"p_node_id": number,"p_parent_id": number,"p_updated_at": string }; Returns: string
                           },
"guest_reorder_combo":
{ Args: { "p_combo_id": number,"p_expected_hash": string,"p_swap_combo_id": number,"p_updated_at": string }; Returns: undefined
                           },
"guest_reorder_tree_node":
{ Args: { "p_expected_hash": string,"p_node_id": number,"p_swap_node_id": number,"p_updated_at": string }; Returns: undefined
                           },
"guest_revoke_session":
{ Args: { "p_owner": number,"p_token_hash": string }; Returns: undefined
                           },
"guest_session_edit":
{ Args: { "p_args": Json,"p_expected_hash"?: string,"p_operation": string,"p_owner": number,"p_token_hash": string }; Returns: number
                           },
"guest_session_expiry":
{ Args: { "p_owner": number,"p_token_hash": string }; Returns: string
                           },
"guest_update_combo":
{ Args: { "p_combo_id": number,"p_combo_text": string,"p_damage": number,"p_description": string,"p_expected_hash": string,"p_title": string,"p_updated_at": string }; Returns: string
                           },
"guest_update_tree_node":
{ Args: { "p_common_combo_text": string,"p_expected_hash": string,"p_inherit_command": boolean,"p_node_id": number,"p_title": string,"p_updated_at": string }; Returns: string
                           },
"import_combos":
{ Args: { "p_game_id": number,"p_node_id": number,"p_targets": Json,"p_versions": Json }; Returns: undefined
                           },
"import_shortcuts":
{ Args: { "p_game_id": number,"p_items": Json }; Returns: undefined
                           },
"is_active_user":
{ Args: { "p_uid": number }; Returns: boolean
                           },
"memo_active":
{ Args: { "p_uid": number }; Returns: boolean
                           },
"memo_actor":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"memo_authorize":
{ Args: { "p_expected_hash": string,"p_guest": boolean,"p_owner": number }; Returns: undefined
                           },
"memo_comment_limit":
{ Args: { "p_actor": number,"p_combo": number,"p_owner": number }; Returns: undefined
                           },
"memo_comment_owner":
{ Args: { "p_actor": number,"p_combo_id": number }; Returns: number
                           },
"memo_create_combo":
{ Args: { "p_combo_text": string,"p_damage": number,"p_description": string,"p_expected_hash": string,"p_guest": boolean,"p_node_id": number,"p_title": string }; Returns: number
                           },
"memo_create_tree_node":
{ Args: { "p_expected_hash": string,"p_guest": boolean,"p_parent_id": number,"p_title": string }; Returns: number
                           },
"memo_delete_combo":
{ Args: { "p_combo_id": number,"p_expected_hash": string,"p_guest": boolean,"p_updated_at": string }; Returns: undefined
                           },
"memo_delete_tree_node":
{ Args: { "p_expected_hash": string,"p_guest": boolean,"p_node_id": number,"p_updated_at": string }; Returns: undefined
                           },
"memo_lock":
{ Args: { "p_other": number,"p_uid": number }; Returns: undefined
                           },
"memo_move_combo":
{ Args: { "p_combo_id": number,"p_expected_hash": string,"p_guest": boolean,"p_node_id": number,"p_updated_at": string }; Returns: string
                           },
"memo_move_tree_node":
{ Args: { "p_expected_hash": string,"p_guest": boolean,"p_node_id": number,"p_parent_id": number,"p_updated_at": string }; Returns: string
                           },
"memo_order_combo":
{ Args: { "p_id": number,"p_node_id": number,"p_swap": number }; Returns: number
                           },
"memo_order_shortcut":
{ Args: { "p_group_name": string,"p_id": number,"p_owner": number,"p_swap": number }; Returns: number
                           },
"memo_order_tree_node":
{ Args: { "p_id": number,"p_parent_id": number,"p_swap": number }; Returns: number
                           },
"memo_reorder_combo":
{ Args: { "p_combo_id": number,"p_expected_hash": string,"p_guest": boolean,"p_swap_combo_id": number,"p_updated_at": string }; Returns: undefined
                           },
"memo_reorder_tree_node":
{ Args: { "p_expected_hash": string,"p_guest": boolean,"p_node_id": number,"p_swap_node_id": number,"p_updated_at": string }; Returns: undefined
                           },
"memo_tick":
{ Args: { "p_old": string }; Returns: string
                           },
"memo_update_combo":
{ Args: { "p_combo_id": number,"p_combo_text": string,"p_damage": number,"p_description": string,"p_expected_hash": string,"p_guest": boolean,"p_title": string,"p_updated_at": string }; Returns: string
                           },
"memo_update_tree_node":
{ Args: { "p_common_combo_text": string,"p_expected_hash": string,"p_guest": boolean,"p_inherit_command": boolean,"p_node_id": number,"p_title": string,"p_updated_at": string }; Returns: string
                           },
"memo_version":
{ Args: { "p_current": string,"p_updated_at": string }; Returns: undefined
                           },
"move_combo":
{ Args: { "p_combo_id": number,"p_node_id": number,"p_updated_at": string }; Returns: string
                           },
"move_tree_node":
{ Args: { "p_node_id": number,"p_parent_id": number,"p_updated_at": string }; Returns: string
                           },
"register_account":
{ Args: { "p_game_id": number,"p_user_name": string }; Returns: number
                           },
"reorder_combo":
{ Args: { "p_combo_id": number,"p_swap_combo_id": number,"p_updated_at": string }; Returns: undefined
                           },
"reorder_shortcut":
{ Args: { "p_shortcut_id": number,"p_swap_shortcut_id": number,"p_updated_at": string }; Returns: undefined
                           },
"reorder_tree_node":
{ Args: { "p_node_id": number,"p_swap_node_id": number,"p_updated_at": string }; Returns: undefined
                           },
"revoke_editor":
{ Args: { "p_editor_id": number }; Returns: undefined
                           },
"set_common_password":
{ Args: { "p_actor_uuid": string,"p_new_hash": string }; Returns: undefined
                           },
"update_combo":
{ Args: { "p_combo_id": number,"p_combo_text": string,"p_damage": number,"p_description": string,"p_title": string,"p_updated_at": string }; Returns: string
                           },
"update_page_settings":
{ Args: { "p_header_str": string,"p_page_desc": string,"p_page_title": string,"p_updated_at": string }; Returns: string
                           },
"update_shortcut":
{ Args: { "p_group_name": string,"p_shortcut_id": number,"p_title": string,"p_updated_at": string,"p_word": string }; Returns: string
                           },
"update_tree_node":
{ Args: { "p_common_combo_text": string,"p_inherit_command": boolean,"p_node_id": number,"p_title": string,"p_updated_at": string }; Returns: string
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {

          }
        }
} as const
