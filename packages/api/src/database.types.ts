export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      accommodation_notes: {
        Row: {
          accommodation_id: string
          content: string
          created_at: string
          created_by: string
          id: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accommodation_id: string
          content: string
          created_at?: string
          created_by: string
          id?: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          accommodation_id?: string
          content?: string
          created_at?: string
          created_by?: string
          id?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "accommodation_notes_accommodation_id_fkey"
            columns: ["accommodation_id"]
            isOneToOne: false
            referencedRelation: "accommodations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accommodation_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accommodation_notes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      accommodation_votes: {
        Row: {
          accommodation_id: string
          created_at: string
          id: string
          trip_id: string | null
          updated_at: string
          user_id: string
          vote: string
        }
        ComputedFields: never
        Insert: {
          accommodation_id: string
          created_at?: string
          id?: string
          trip_id?: string | null
          updated_at?: string
          user_id: string
          vote: string
        }
        Update: {
          accommodation_id?: string
          created_at?: string
          id?: string
          trip_id?: string | null
          updated_at?: string
          user_id?: string
          vote?: string
        }
        Relationships: [
          {
            foreignKeyName: "accommodation_votes_accommodation_id_fkey"
            columns: ["accommodation_id"]
            isOneToOne: false
            referencedRelation: "accommodations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accommodation_votes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accommodation_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      accommodations: {
        Row: {
          auto_close: boolean
          blind_voting: boolean
          check_in_date: string | null
          check_out_date: string | null
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          description: string | null
          external_url: string | null
          id: string
          is_business: boolean
          link_preview: Json | null
          maps_url: string | null
          notes: string | null
          price_total: number | null
          status: string
          title: string
          trip_id: string
          updated_at: string
          votes_revealed_at: string | null
          voting_closes_at: string | null
          voting_deadline_reminded_at: string | null
          voting_open: boolean
        }
        ComputedFields: never
        Insert: {
          auto_close?: boolean
          blind_voting?: boolean
          check_in_date?: string | null
          check_out_date?: string | null
          created_at?: string
          created_by: string
          currency: string
          deleted_at?: string | null
          description?: string | null
          external_url?: string | null
          id?: string
          is_business?: boolean
          link_preview?: Json | null
          maps_url?: string | null
          notes?: string | null
          price_total?: number | null
          status?: string
          title: string
          trip_id: string
          updated_at?: string
          votes_revealed_at?: string | null
          voting_closes_at?: string | null
          voting_deadline_reminded_at?: string | null
          voting_open?: boolean
        }
        Update: {
          auto_close?: boolean
          blind_voting?: boolean
          check_in_date?: string | null
          check_out_date?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          deleted_at?: string | null
          description?: string | null
          external_url?: string | null
          id?: string
          is_business?: boolean
          link_preview?: Json | null
          maps_url?: string | null
          notes?: string | null
          price_total?: number | null
          status?: string
          title?: string
          trip_id?: string
          updated_at?: string
          votes_revealed_at?: string | null
          voting_closes_at?: string | null
          voting_deadline_reminded_at?: string | null
          voting_open?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "accommodations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accommodations_currency_fkey"
            columns: ["currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "accommodations_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      activities: {
        Row: {
          activity_date: string | null
          auto_close: boolean
          blind_voting: boolean
          category: string | null
          cost_estimate: number | null
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          description: string | null
          documents_enabled: boolean
          end_time: string | null
          external_url: string | null
          id: string
          is_mystery: boolean
          link_preview: Json | null
          maps_url: string | null
          mystery_hint: string | null
          mystery_reveal_date: string | null
          mystery_reveal_time: string | null
          mystery_revealed_at: string | null
          reservation_required: boolean
          start_time: string | null
          status: string
          title: string
          trip_id: string
          updated_at: string
          votes_revealed_at: string | null
          voting_closes_at: string | null
          voting_deadline_reminded_at: string | null
          voting_open: boolean
        }
        ComputedFields: never
        Insert: {
          activity_date?: string | null
          auto_close?: boolean
          blind_voting?: boolean
          category?: string | null
          cost_estimate?: number | null
          created_at?: string
          created_by: string
          currency: string
          deleted_at?: string | null
          description?: string | null
          documents_enabled?: boolean
          end_time?: string | null
          external_url?: string | null
          id?: string
          is_mystery?: boolean
          link_preview?: Json | null
          maps_url?: string | null
          mystery_hint?: string | null
          mystery_reveal_date?: string | null
          mystery_reveal_time?: string | null
          mystery_revealed_at?: string | null
          reservation_required?: boolean
          start_time?: string | null
          status?: string
          title: string
          trip_id: string
          updated_at?: string
          votes_revealed_at?: string | null
          voting_closes_at?: string | null
          voting_deadline_reminded_at?: string | null
          voting_open?: boolean
        }
        Update: {
          activity_date?: string | null
          auto_close?: boolean
          blind_voting?: boolean
          category?: string | null
          cost_estimate?: number | null
          created_at?: string
          created_by?: string
          currency?: string
          deleted_at?: string | null
          description?: string | null
          documents_enabled?: boolean
          end_time?: string | null
          external_url?: string | null
          id?: string
          is_mystery?: boolean
          link_preview?: Json | null
          maps_url?: string | null
          mystery_hint?: string | null
          mystery_reveal_date?: string | null
          mystery_reveal_time?: string | null
          mystery_revealed_at?: string | null
          reservation_required?: boolean
          start_time?: string | null
          status?: string
          title?: string
          trip_id?: string
          updated_at?: string
          votes_revealed_at?: string | null
          voting_closes_at?: string | null
          voting_deadline_reminded_at?: string | null
          voting_open?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_currency_fkey"
            columns: ["currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "activities_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_changes: {
        Row: {
          activity_id: string
          changed_at: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          activity_id: string
          changed_at?: string
          trip_id: string
        }
        Update: {
          activity_id?: string
          changed_at?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_changes_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: true
            referencedRelation: "activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_changes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_documents: {
        Row: {
          activity_id: string
          created_at: string
          file_name: string
          id: string
          mime_type: string
          storage_path: string
          trip_id: string
          updated_at: string
          uploaded_by: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_id: string
          created_at?: string
          file_name: string
          id?: string
          mime_type: string
          storage_path: string
          trip_id: string
          updated_at?: string
          uploaded_by: string
          user_id: string
        }
        Update: {
          activity_id?: string
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string
          storage_path?: string
          trip_id?: string
          updated_at?: string
          uploaded_by?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_documents_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_documents_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_documents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_notes: {
        Row: {
          activity_id: string
          content: string
          created_at: string
          created_by: string
          id: string
          trip_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity_id: string
          content: string
          created_at?: string
          created_by: string
          id?: string
          trip_id?: string | null
          updated_at?: string
        }
        Update: {
          activity_id?: string
          content?: string
          created_at?: string
          created_by?: string
          id?: string
          trip_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_notes_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_notes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_votes: {
        Row: {
          activity_id: string
          created_at: string
          id: string
          trip_id: string | null
          updated_at: string
          user_id: string
          vote: string
        }
        ComputedFields: never
        Insert: {
          activity_id: string
          created_at?: string
          id?: string
          trip_id?: string | null
          updated_at?: string
          user_id: string
          vote: string
        }
        Update: {
          activity_id?: string
          created_at?: string
          id?: string
          trip_id?: string | null
          updated_at?: string
          user_id?: string
          vote?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_votes_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_votes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_events: {
        Row: {
          created_at: string
          event_name: string
          id: string
          path: string | null
          rdt_cid: string | null
          referrer_host: string | null
          surface: string
          user_agent: string | null
          user_id: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          visitor_hash: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_name: string
          id?: string
          path?: string | null
          rdt_cid?: string | null
          referrer_host?: string | null
          surface: string
          user_agent?: string | null
          user_id?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          visitor_hash?: string | null
        }
        Update: {
          created_at?: string
          event_name?: string
          id?: string
          path?: string | null
          rdt_cid?: string | null
          referrer_host?: string | null
          surface?: string
          user_agent?: string | null
          user_id?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          visitor_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      currency_catalog: {
        Row: {
          code: string
          created_at: string
          is_active: boolean
          is_rate_available: boolean
          missing_since: string | null
          name: string
          symbol: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          is_active?: boolean
          is_rate_available?: boolean
          missing_since?: string | null
          name: string
          symbol?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          is_active?: boolean
          is_rate_available?: boolean
          missing_since?: string | null
          name?: string
          symbol?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      currency_drift_alerts: {
        Row: {
          change_type: string
          created_at: string
          currency_code: string
          details: string | null
          emailed_at: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          change_type: string
          created_at?: string
          currency_code: string
          details?: string | null
          emailed_at?: string | null
          id?: string
        }
        Update: {
          change_type?: string
          created_at?: string
          currency_code?: string
          details?: string | null
          emailed_at?: string | null
          id?: string
        }
        Relationships: []
      }
      document_access_audit_log: {
        Row: {
          accessed_at: string
          document_type: string
          id: string
          member_id: string
          organizer_id: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          accessed_at?: string
          document_type: string
          id?: string
          member_id: string
          organizer_id: string
          trip_id: string
        }
        Update: {
          accessed_at?: string
          document_type?: string
          id?: string
          member_id?: string
          organizer_id?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_access_audit_log_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_access_audit_log_organizer_id_fkey"
            columns: ["organizer_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_access_audit_log_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      document_access_grants: {
        Row: {
          activated_at: string | null
          expires_at: string | null
          grant_deadline: string | null
          granted: boolean
          id: string
          request_id: string
          responded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          expires_at?: string | null
          grant_deadline?: string | null
          granted: boolean
          id?: string
          request_id: string
          responded_at?: string
          user_id: string
        }
        Update: {
          activated_at?: string | null
          expires_at?: string | null
          grant_deadline?: string | null
          granted?: boolean
          id?: string
          request_id?: string
          responded_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_access_grants_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "document_access_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_access_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      document_access_requests: {
        Row: {
          created_at: string
          duration_minutes: number
          id: string
          requested_by: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_minutes: number
          id?: string
          requested_by: string
          trip_id: string
        }
        Update: {
          created_at?: string
          duration_minutes?: number
          id?: string
          requested_by?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_access_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_access_requests_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rates: {
        Row: {
          as_of: string
          currency: string
          fetched_at: string
          id: string
          rate: number
          source: string
        }
        ComputedFields: never
        Insert: {
          as_of: string
          currency: string
          fetched_at?: string
          id?: string
          rate: number
          source?: string
        }
        Update: {
          as_of?: string
          currency?: string
          fetched_at?: string
          id?: string
          rate?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_currency_fkey"
            columns: ["currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
        ]
      }
      expense_documents: {
        Row: {
          created_at: string
          expense_id: string
          file_name: string
          id: string
          mime_type: string
          storage_path: string
          trip_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expense_id: string
          file_name: string
          id?: string
          mime_type: string
          storage_path: string
          trip_id: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          expense_id?: string
          file_name?: string
          id?: string
          mime_type?: string
          storage_path?: string
          trip_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_documents_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_documents_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_splits: {
        Row: {
          amount_owed: number
          amount_owed_original_currency: number | null
          covered_by: string | null
          expense_id: string
          id: string
          original_amount: number | null
          status: string
          trip_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_owed: number
          amount_owed_original_currency?: number | null
          covered_by?: string | null
          expense_id: string
          id?: string
          original_amount?: number | null
          status?: string
          trip_id?: string | null
          user_id: string
        }
        Update: {
          amount_owed?: number
          amount_owed_original_currency?: number | null
          covered_by?: string | null
          expense_id?: string
          id?: string
          original_amount?: number | null
          status?: string
          trip_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_splits_covered_by_fkey"
            columns: ["covered_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_splits_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_splits_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_splits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          archived_at: string | null
          converted_amount: number
          created_at: string
          created_by: string
          currency: string
          description: string | null
          exchange_rate: number
          id: string
          is_business: boolean
          paid_by: string
          related_id: string | null
          related_type: string
          split_method: string
          tip_amount: number
          title: string
          trip_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          archived_at?: string | null
          converted_amount: number
          created_at?: string
          created_by: string
          currency?: string
          description?: string | null
          exchange_rate?: number
          id?: string
          is_business?: boolean
          paid_by: string
          related_id?: string | null
          related_type?: string
          split_method?: string
          tip_amount?: number
          title: string
          trip_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          archived_at?: string | null
          converted_amount?: number
          created_at?: string
          created_by?: string
          currency?: string
          description?: string | null
          exchange_rate?: number
          id?: string
          is_business?: boolean
          paid_by?: string
          related_id?: string | null
          related_type?: string
          split_method?: string
          tip_amount?: number
          title?: string
          trip_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_currency_fkey"
            columns: ["currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "expenses_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_tokens: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          max_uses: number | null
          revoked_at: string | null
          token: string
          trip_id: string
          updated_at: string
          use_count: number
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at: string
          id?: string
          max_uses?: number | null
          revoked_at?: string | null
          token: string
          trip_id: string
          updated_at?: string
          use_count?: number
          used_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          max_uses?: number | null
          revoked_at?: string | null
          token?: string
          trip_id?: string
          updated_at?: string
          use_count?: number
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invite_tokens_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invite_tokens_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      lost_found_cases: {
        Row: {
          case_type: string
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_resolved: boolean
          resolved_at: string | null
          target_user: string | null
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          case_type: string
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_resolved?: boolean
          resolved_at?: string | null
          target_user?: string | null
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          case_type?: string
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_resolved?: boolean
          resolved_at?: string | null
          target_user?: string | null
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lost_found_cases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lost_found_cases_target_user_fkey"
            columns: ["target_user"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lost_found_cases_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          activity_reminder: boolean
          expense_change: boolean
          id: string
          lost_found: boolean
          new_activity: boolean
          new_chat_message: boolean
          new_member: boolean
          reminder: boolean
          schedule_change: boolean
          shared_packing: boolean
          trip_id: string
          user_id: string
          vote_update: boolean
        }
        ComputedFields: never
        Insert: {
          activity_reminder?: boolean
          expense_change?: boolean
          id?: string
          lost_found?: boolean
          new_activity?: boolean
          new_chat_message?: boolean
          new_member?: boolean
          reminder?: boolean
          schedule_change?: boolean
          shared_packing?: boolean
          trip_id: string
          user_id: string
          vote_update?: boolean
        }
        Update: {
          activity_reminder?: boolean
          expense_change?: boolean
          id?: string
          lost_found?: boolean
          new_activity?: boolean
          new_chat_message?: boolean
          new_member?: boolean
          reminder?: boolean
          schedule_change?: boolean
          shared_packing?: boolean
          trip_id?: string
          user_id?: string
          vote_update?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          context_creator: string | null
          context_entity: string | null
          context_trip: string | null
          created_at: string
          id: string
          is_read: boolean
          push_queued_at: string | null
          push_sent_at: string | null
          related_id: string | null
          related_type: string | null
          title: string
          trip_id: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          context_creator?: string | null
          context_entity?: string | null
          context_trip?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          push_queued_at?: string | null
          push_sent_at?: string | null
          related_id?: string | null
          related_type?: string | null
          title: string
          trip_id?: string | null
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          context_creator?: string | null
          context_entity?: string | null
          context_trip?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          push_queued_at?: string | null
          push_sent_at?: string | null
          related_id?: string | null
          related_type?: string | null
          title?: string
          trip_id?: string | null
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      packing_categories: {
        Row: {
          icon: string | null
          id: string
          is_default: boolean
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          icon?: string | null
          id?: string
          is_default?: boolean
          name: string
          sort_order?: number
        }
        Update: {
          icon?: string | null
          id?: string
          is_default?: boolean
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      packing_items: {
        Row: {
          category: string
          created_at: string
          deleted_at: string | null
          id: string
          is_packed: boolean
          notes: string | null
          sort_order: number
          source_shared_item_id: string | null
          title: string
          trip_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_packed?: boolean
          notes?: string | null
          sort_order?: number
          source_shared_item_id?: string | null
          title: string
          trip_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_packed?: boolean
          notes?: string | null
          sort_order?: number
          source_shared_item_id?: string | null
          title?: string
          trip_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "packing_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      prework_preferences: {
        Row: {
          filters: NonNullable<Json>
          id: string
          topic_id: string
          trip_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          filters?: NonNullable<Json>
          id?: string
          topic_id: string
          trip_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          filters?: NonNullable<Json>
          id?: string
          topic_id?: string
          trip_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prework_preferences_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "prework_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prework_preferences_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prework_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      prework_topics: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          position: number
          seeded_labels: string[]
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          position?: number
          seeded_labels?: string[]
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          position?: number
          seeded_labels?: string[]
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prework_topics_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prework_topics_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_ingredients: {
        Row: {
          id: string
          quantity: number | null
          recipe_id: string
          sort_order: number
          title: string
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          quantity?: number | null
          recipe_id: string
          sort_order?: number
          title: string
          unit?: string | null
        }
        Update: {
          id?: string
          quantity?: number | null
          recipe_id?: string
          sort_order?: number
          title?: string
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          servings: number
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          servings?: number
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          servings?: number
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      restore_credential_challenges: {
        Row: {
          challenge: string
          created_at: string
          expires_at: string
          id: string
          purpose: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          challenge: string
          created_at?: string
          expires_at: string
          id?: string
          purpose: string
          user_id?: string | null
        }
        Update: {
          challenge?: string
          created_at?: string
          expires_at?: string
          id?: string
          purpose?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "restore_credential_challenges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      restore_credentials: {
        Row: {
          aaguid: string | null
          created_at: string
          credential_id: string
          id: string
          last_used_at: string | null
          public_key: string
          sign_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          aaguid?: string | null
          created_at?: string
          credential_id: string
          id?: string
          last_used_at?: string | null
          public_key: string
          sign_count?: number
          user_id: string
        }
        Update: {
          aaguid?: string | null
          created_at?: string
          credential_id?: string
          id?: string
          last_used_at?: string | null
          public_key?: string
          sign_count?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restore_credentials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      roadmap_feature_requests: {
        Row: {
          created_at: string
          description: string
          email_sent: boolean
          id: string
          locale: string
          promoted_feature_id: string | null
          requester_email: string | null
          status: string
          submitted_by_user_id: string | null
          title: string
          updated_at: string
          visitor_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          email_sent?: boolean
          id?: string
          locale?: string
          promoted_feature_id?: string | null
          requester_email?: string | null
          status?: string
          submitted_by_user_id?: string | null
          title: string
          updated_at?: string
          visitor_hash: string
        }
        Update: {
          created_at?: string
          description?: string
          email_sent?: boolean
          id?: string
          locale?: string
          promoted_feature_id?: string | null
          requester_email?: string | null
          status?: string
          submitted_by_user_id?: string | null
          title?: string
          updated_at?: string
          visitor_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "roadmap_feature_requests_promoted_feature_id_fkey"
            columns: ["promoted_feature_id"]
            isOneToOne: false
            referencedRelation: "roadmap_features"
            referencedColumns: ["id"]
          },
        ]
      }
      roadmap_feature_upvotes: {
        Row: {
          created_at: string
          feature_id: string
          id: string
          ip_hash: string | null
          voter_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          feature_id: string
          id?: string
          ip_hash?: string | null
          voter_key: string
        }
        Update: {
          created_at?: string
          feature_id?: string
          id?: string
          ip_hash?: string | null
          voter_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "roadmap_feature_upvotes_feature_id_fkey"
            columns: ["feature_id"]
            isOneToOne: false
            referencedRelation: "roadmap_features"
            referencedColumns: ["id"]
          },
        ]
      }
      roadmap_features: {
        Row: {
          created_at: string
          description: string
          description_de: string | null
          id: string
          sort_order: number
          status: string
          target_version: string | null
          title: string
          title_de: string | null
          updated_at: string
          upvote_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          description_de?: string | null
          id?: string
          sort_order?: number
          status?: string
          target_version?: string | null
          title: string
          title_de?: string | null
          updated_at?: string
          upvote_count?: number
        }
        Update: {
          created_at?: string
          description?: string
          description_de?: string | null
          id?: string
          sort_order?: number
          status?: string
          target_version?: string | null
          title?: string
          title_de?: string | null
          updated_at?: string
          upvote_count?: number
        }
        Relationships: []
      }
      settlement_receipts: {
        Row: {
          created_at: string
          currency: string
          id: string
          settled_by: string
          snapshot: NonNullable<Json>
          splits_count: number
          total_amount: number
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency: string
          id?: string
          settled_by: string
          snapshot: NonNullable<Json>
          splits_count: number
          total_amount: number
          trip_id: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          settled_by?: string
          snapshot?: NonNullable<Json>
          splits_count?: number
          total_amount?: number
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "settlement_receipts_currency_fkey"
            columns: ["currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "settlement_receipts_settled_by_fkey"
            columns: ["settled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_receipts_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_packing_items: {
        Row: {
          claimed_by: string | null
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          is_resolved: boolean
          item_type: string
          notes: string | null
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claimed_by?: string | null
          created_at?: string
          created_by: string
          deleted_at?: string | null
          id?: string
          is_resolved?: boolean
          item_type: string
          notes?: string | null
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          claimed_by?: string | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          is_resolved?: boolean
          item_type?: string
          notes?: string | null
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_packing_items_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_packing_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_packing_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      shopping_items: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          notes: string | null
          position: number
          quantity: number | null
          shopping_list_id: string
          source_ingredient_id: string | null
          source_recipe_id: string | null
          status: string
          title: string
          trip_id: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          position?: number
          quantity?: number | null
          shopping_list_id: string
          source_ingredient_id?: string | null
          source_recipe_id?: string | null
          status?: string
          title: string
          trip_id?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          position?: number
          quantity?: number | null
          shopping_list_id?: string
          source_ingredient_id?: string | null
          source_recipe_id?: string | null
          status?: string
          title?: string
          trip_id?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_shopping_items_source_ingredient"
            columns: ["source_ingredient_id"]
            isOneToOne: false
            referencedRelation: "recipe_ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_shopping_items_source_recipe"
            columns: ["source_recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_items_shopping_list_id_fkey"
            columns: ["shopping_list_id"]
            isOneToOne: false
            referencedRelation: "shopping_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      shopping_lists: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string
          id: string
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopping_lists_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_lists_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_documents: {
        Row: {
          created_at: string
          file_name: string
          flight_id: string | null
          id: string
          leg: string
          mime_type: string
          public_transport_id: string | null
          storage_path: string
          trip_id: string
          updated_at: string
          uploaded_by: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          flight_id?: string | null
          id?: string
          leg?: string
          mime_type: string
          public_transport_id?: string | null
          storage_path: string
          trip_id: string
          updated_at?: string
          uploaded_by: string
          user_id: string
        }
        Update: {
          created_at?: string
          file_name?: string
          flight_id?: string | null
          id?: string
          leg?: string
          mime_type?: string
          public_transport_id?: string | null
          storage_path?: string
          trip_id?: string
          updated_at?: string
          uploaded_by?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_documents_flight_id_fkey"
            columns: ["flight_id"]
            isOneToOne: false
            referencedRelation: "transfer_flights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_documents_public_transport_id_fkey"
            columns: ["public_transport_id"]
            isOneToOne: false
            referencedRelation: "transfer_public_transport"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_documents_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_documents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_flight_passengers: {
        Row: {
          created_at: string
          flight_id: string
          id: string
          trip_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          flight_id: string
          id?: string
          trip_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          flight_id?: string
          id?: string
          trip_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_flight_passengers_flight_id_fkey"
            columns: ["flight_id"]
            isOneToOne: false
            referencedRelation: "transfer_flights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_flight_passengers_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_flight_passengers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_flight_votes: {
        Row: {
          created_at: string
          flight_id: string
          id: string
          trip_id: string | null
          updated_at: string
          user_id: string
          vote: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          flight_id: string
          id?: string
          trip_id?: string | null
          updated_at?: string
          user_id: string
          vote: string
        }
        Update: {
          created_at?: string
          flight_id?: string
          id?: string
          trip_id?: string | null
          updated_at?: string
          user_id?: string
          vote?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_flight_votes_flight_id_fkey"
            columns: ["flight_id"]
            isOneToOne: false
            referencedRelation: "transfer_flights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_flight_votes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_flight_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_flights: {
        Row: {
          airline: string | null
          arrival_airport: string | null
          arrival_time: string | null
          auto_close: boolean
          booking_reference: string | null
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          departure_airport: string | null
          departure_time: string | null
          description: string | null
          direction: string
          external_url: string | null
          flight_number: string | null
          id: string
          is_business: boolean
          notes: string | null
          price_per_person: number | null
          return_arrival_airport: string | null
          return_arrival_time: string | null
          return_departure_airport: string | null
          return_departure_time: string | null
          return_flight_number: string | null
          status: string
          title: string
          trip_id: string
          updated_at: string
          voting_closes_at: string | null
          voting_deadline_reminded_at: string | null
          voting_open: boolean
        }
        ComputedFields: never
        Insert: {
          airline?: string | null
          arrival_airport?: string | null
          arrival_time?: string | null
          auto_close?: boolean
          booking_reference?: string | null
          created_at?: string
          created_by: string
          currency: string
          deleted_at?: string | null
          departure_airport?: string | null
          departure_time?: string | null
          description?: string | null
          direction: string
          external_url?: string | null
          flight_number?: string | null
          id?: string
          is_business?: boolean
          notes?: string | null
          price_per_person?: number | null
          return_arrival_airport?: string | null
          return_arrival_time?: string | null
          return_departure_airport?: string | null
          return_departure_time?: string | null
          return_flight_number?: string | null
          status?: string
          title: string
          trip_id: string
          updated_at?: string
          voting_closes_at?: string | null
          voting_deadline_reminded_at?: string | null
          voting_open?: boolean
        }
        Update: {
          airline?: string | null
          arrival_airport?: string | null
          arrival_time?: string | null
          auto_close?: boolean
          booking_reference?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          deleted_at?: string | null
          departure_airport?: string | null
          departure_time?: string | null
          description?: string | null
          direction?: string
          external_url?: string | null
          flight_number?: string | null
          id?: string
          is_business?: boolean
          notes?: string | null
          price_per_person?: number | null
          return_arrival_airport?: string | null
          return_arrival_time?: string | null
          return_departure_airport?: string | null
          return_departure_time?: string | null
          return_flight_number?: string | null
          status?: string
          title?: string
          trip_id?: string
          updated_at?: string
          voting_closes_at?: string | null
          voting_deadline_reminded_at?: string | null
          voting_open?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "transfer_flights_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_flights_currency_fkey"
            columns: ["currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "transfer_flights_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_public_transport: {
        Row: {
          arrival_location: string | null
          arrival_time: string | null
          booking_reference: string | null
          company: string | null
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          departure_location: string | null
          departure_time: string | null
          external_url: string | null
          id: string
          is_business: boolean
          notes: string | null
          price_total: number | null
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arrival_location?: string | null
          arrival_time?: string | null
          booking_reference?: string | null
          company?: string | null
          created_at?: string
          created_by: string
          currency: string
          deleted_at?: string | null
          departure_location?: string | null
          departure_time?: string | null
          external_url?: string | null
          id?: string
          is_business?: boolean
          notes?: string | null
          price_total?: number | null
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          arrival_location?: string | null
          arrival_time?: string | null
          booking_reference?: string | null
          company?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          deleted_at?: string | null
          departure_location?: string | null
          departure_time?: string | null
          external_url?: string | null
          id?: string
          is_business?: boolean
          notes?: string | null
          price_total?: number | null
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_public_transport_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_public_transport_currency_fkey"
            columns: ["currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "transfer_public_transport_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_public_transport_passengers: {
        Row: {
          created_at: string
          id: string
          public_transport_id: string
          trip_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          public_transport_id: string
          trip_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          public_transport_id?: string
          trip_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_public_transport_passengers_public_transport_id_fkey"
            columns: ["public_transport_id"]
            isOneToOne: false
            referencedRelation: "transfer_public_transport"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_public_transport_passengers_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_public_transport_passengers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_rentals: {
        Row: {
          booking_reference: string | null
          company: string | null
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          dropoff_date: string | null
          dropoff_location: string | null
          external_url: string | null
          id: string
          is_business: boolean
          notes: string | null
          pickup_date: string | null
          pickup_location: string | null
          price_total: number | null
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booking_reference?: string | null
          company?: string | null
          created_at?: string
          created_by: string
          currency: string
          deleted_at?: string | null
          dropoff_date?: string | null
          dropoff_location?: string | null
          external_url?: string | null
          id?: string
          is_business?: boolean
          notes?: string | null
          pickup_date?: string | null
          pickup_location?: string | null
          price_total?: number | null
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          booking_reference?: string | null
          company?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          deleted_at?: string | null
          dropoff_date?: string | null
          dropoff_location?: string | null
          external_url?: string | null
          id?: string
          is_business?: boolean
          notes?: string | null
          pickup_date?: string | null
          pickup_location?: string | null
          price_total?: number | null
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_rentals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_rentals_currency_fkey"
            columns: ["currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "transfer_rentals_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_vehicle_passengers: {
        Row: {
          created_at: string
          id: string
          is_driver: boolean
          trip_id: string | null
          user_id: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_driver?: boolean
          trip_id?: string | null
          user_id: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_driver?: boolean
          trip_id?: string | null
          user_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_vehicle_passengers_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_vehicle_passengers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_vehicle_passengers_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "transfer_vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_vehicles: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          direction: string
          id: string
          notes: string | null
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          direction: string
          id?: string
          notes?: string | null
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          direction?: string
          id?: string
          notes?: string | null
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_vehicles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_vehicles_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_members: {
        Row: {
          id: string
          joined_at: string
          role: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          joined_at?: string
          role: string
          trip_id: string
          user_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          role?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_members_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_messages: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          text: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          id?: string
          text: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          text?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_messages_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_messages_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_notes: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_done: boolean
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_done?: boolean
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_done?: boolean
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_notes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_tab_reads: {
        Row: {
          last_seen_at: string
          tab_key: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          tab_key: string
          trip_id: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          tab_key?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_tab_reads_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_tab_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          base_currency: string
          budget_per_person: number | null
          created_at: string
          created_by: string
          deleted_at: string | null
          description: string | null
          destination_country_code: string | null
          destination_name: string | null
          destination_slug: string | null
          end_date: string | null
          id: string
          is_example: boolean
          member_count: number
          review_nudge_sent_at: string | null
          start_date: string | null
          status: string
          timezone: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_currency?: string
          budget_per_person?: number | null
          created_at?: string
          created_by: string
          deleted_at?: string | null
          description?: string | null
          destination_country_code?: string | null
          destination_name?: string | null
          destination_slug?: string | null
          end_date?: string | null
          id?: string
          is_example?: boolean
          member_count?: number
          review_nudge_sent_at?: string | null
          start_date?: string | null
          status?: string
          timezone?: string
          title: string
          updated_at?: string
        }
        Update: {
          base_currency?: string
          budget_per_person?: number | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          description?: string | null
          destination_country_code?: string | null
          destination_name?: string | null
          destination_slug?: string | null
          end_date?: string | null
          id?: string
          is_example?: boolean
          member_count?: number
          review_nudge_sent_at?: string | null
          start_date?: string | null
          status?: string
          timezone?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trips_base_currency_fkey"
            columns: ["base_currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "trips_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_apple_tokens: {
        Row: {
          created_at: string
          encrypted_refresh_token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          encrypted_refresh_token: string
          user_id: string
        }
        Update: {
          created_at?: string
          encrypted_refresh_token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_apple_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_push_tokens: {
        Row: {
          created_at: string
          id: string
          platform: string
          push_token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          platform: string
          push_token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          platform?: string
          push_token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_travel_documents: {
        Row: {
          created_at: string
          date_of_birth: string | null
          document_number: string
          document_type: string
          expiry_date: string | null
          full_legal_name: string
          id: string
          issuing_country: string | null
          nationality: string | null
          notes: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date_of_birth?: string | null
          document_number: string
          document_type: string
          expiry_date?: string | null
          full_legal_name: string
          id?: string
          issuing_country?: string | null
          nationality?: string | null
          notes?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          date_of_birth?: string | null
          document_number?: string
          document_type?: string
          expiry_date?: string | null
          full_legal_name?: string
          id?: string
          issuing_country?: string | null
          nationality?: string | null
          notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_travel_documents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          guest_upgraded_at: string | null
          id: string
          is_guest: boolean
          locale: string | null
          name: string
          preferred_currency: string | null
          show_store_badges: boolean
          signup_attribution_claimed_at: string | null
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          guest_upgraded_at?: string | null
          id: string
          is_guest?: boolean
          locale?: string | null
          name: string
          preferred_currency?: string | null
          show_store_badges?: boolean
          signup_attribution_claimed_at?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          guest_upgraded_at?: string | null
          id?: string
          is_guest?: boolean
          locale?: string | null
          name?: string
          preferred_currency?: string | null
          show_store_badges?: boolean
          signup_attribution_claimed_at?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_preferred_currency_fkey"
            columns: ["preferred_currency"]
            isOneToOne: false
            referencedRelation: "currency_catalog"
            referencedColumns: ["code"]
          },
        ]
      }
      web_push_subscriptions: {
        Row: {
          auth_key: string
          created_at: string
          endpoint: string
          id: string
          p256dh_key: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_key: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh_key: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth_key?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh_key?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "web_push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      archive_expense: { Args: { p_expense_id: string }; Returns: undefined }
      book_transfer_flight: {
        Args: {
          p_booking_reference?: string
          p_flight_id: string
          p_flight_number?: string
          p_return_flight_number?: string
        }
        Returns: undefined
      }
      check_link_preview_rate_limit: {
        Args: {
          p_max_requests?: number
          p_user_id: string
          p_window_seconds?: number
        }
        Returns: boolean
      }
      check_restore_rate_limit: {
        Args: {
          p_ip_hash: string
          p_max_requests?: number
          p_window_seconds?: number
        }
        Returns: boolean
      }
      claim_shared_packing_item: {
        Args: { p_item_id: string }
        Returns: undefined
      }
      close_accommodation_voting: {
        Args: { p_accommodation_id: string }
        Returns: undefined
      }
      close_activity_voting: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      close_transfer_flight_voting: {
        Args: { p_flight_id: string }
        Returns: undefined
      }
      consume_restore_challenge: {
        Args: { p_challenge: string; p_purpose: string; p_user_id?: string }
        Returns: {
          challenge: string
          expires_at: string
          id: string
          purpose: string
          user_id: string
        }[]
      }
      copy_packing_list_to_trip: {
        Args: { p_source_trip_id: string; p_target_trip_id: string }
        Returns: number
      }
      cover_split: { Args: { p_split_id: string }; Returns: undefined }
      create_activity: {
        Args: {
          p_activity_date?: string
          p_auto_close?: boolean
          p_blind_voting?: boolean
          p_category?: string
          p_cost_estimate?: number
          p_currency?: string
          p_description?: string
          p_documents_enabled?: boolean
          p_end_time?: string
          p_external_url?: string
          p_is_mystery?: boolean
          p_link_preview?: Json
          p_maps_url?: string
          p_mystery_hint?: string
          p_mystery_reveal_date?: string
          p_mystery_reveal_time?: string
          p_reservation_required?: boolean
          p_start_time?: string
          p_title: string
          p_trip_id: string
          p_voting_closes_at?: string
        }
        Returns: string
      }
      create_document_access_request: {
        Args: { p_duration_minutes: number; p_trip_id: string }
        Returns: string
      }
      create_expense_with_splits: {
        Args: {
          p_amount: number
          p_created_at?: string
          p_currency: string
          p_description?: string
          p_id?: string
          p_is_business?: boolean
          p_paid_by: string
          p_related_id: string
          p_related_type: string
          p_split_method: string
          p_splits: Json
          p_tip_amount?: number
          p_title: string
          p_trip_id: string
        }
        Returns: string
      }
      create_roadmap_feature_request_atomic: {
        Args: {
          p_description: string
          p_global_email_cap?: number
          p_locale: string
          p_requester_email: string
          p_title: string
          p_user_id: string
          p_user_limit?: number
          p_visitor_hash: string
        }
        Returns: {
          error_code: string
          request_id: string
          should_send_email: boolean
        }[]
      }
      create_trip_from_calculator: {
        Args: {
          p_import_id: string
          p_notes: Json
          p_payload: Json
          p_trip: Json
        }
        Returns: {
          base_currency: string
          budget_per_person: number | null
          created_at: string
          created_by: string
          deleted_at: string | null
          description: string | null
          destination_country_code: string | null
          destination_name: string | null
          destination_slug: string | null
          end_date: string | null
          id: string
          is_example: boolean
          member_count: number
          review_nudge_sent_at: string | null
          start_date: string | null
          status: string
          timezone: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "trips"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_trip_message: {
        Args: { p_text: string; p_trip_id: string }
        Returns: {
          created_at: string
          created_by: string
          deleted_at: string
          id: string
          sender: Json
          text: string
          trip_id: string
          updated_at: string
        }[]
      }
      delete_all_notifications: {
        Args: { p_trip_id?: string }
        Returns: undefined
      }
      delete_lost_found_case: {
        Args: { p_case_id: string }
        Returns: undefined
      }
      delete_own_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      delete_own_apple_refresh_token: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      delete_prework_topic: { Args: { p_topic_id: string }; Returns: undefined }
      delete_push_token: { Args: { p_push_token: string }; Returns: undefined }
      delete_recipe: { Args: { p_recipe_id: string }; Returns: undefined }
      delete_shopping_list: { Args: { p_list_id: string }; Returns: undefined }
      delete_travel_document: {
        Args: { p_document_id: string }
        Returns: undefined
      }
      delete_web_push_subscription: {
        Args: { p_endpoint: string }
        Returns: undefined
      }
      finalize_guest_account_upgrade: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      find_user_by_oauth_identity: {
        Args: { p_provider: string; p_provider_sub: string }
        Returns: string
      }
      get_chat_push_preview: { Args: { p_message_id: string }; Returns: string }
      get_latest_exchange_rates: {
        Args: Record<PropertyKey, never>
        Returns: {
          as_of: string
          currency: string
          rate: number
        }[]
      }
      get_member_document_access_list: {
        Args: { p_trip_id: string }
        Returns: {
          activated_at: string
          document_type: string
          expires_at: string
          grant_deadline: string
          user_avatar: string
          user_id: string
          user_name: string
        }[]
      }
      get_monthly_active_users_report: {
        Args: { p_months?: number }
        Returns: {
          android_native_users: number
          auth_active_mau: number
          avg_active_days: number
          desktop_web_users: number
          engaged_full_mau: number
          engaged_real_trip_mau: number
          full_mau: number
          guest_mau: number
          ios_native_users: number
          is_current_month: boolean
          mobile_web_users: number
          month: string
          new_mau: number
          real_trips_created: number
          retained_next_month: number
          returning_full_mau: number
          returning_mau: number
          rt_active_mau: number
          total_mau: number
          users_2plus_days: number
        }[]
      }
      get_my_active_grants: {
        Args: Record<PropertyKey, never>
        Returns: {
          activated_at: string
          expires_at: string
          grant_deadline: string
          grant_id: string
          request_id: string
          requester_avatar: string
          requester_name: string
          trip_id: string
          trip_title: string
        }[]
      }
      get_my_pending_access_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          duration_minutes: number
          request_id: string
          requested_by: string
          requester_avatar: string
          requester_name: string
          trip_id: string
          trip_title: string
        }[]
      }
      get_my_travel_document_expiry_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          document_type: string
          expiry_date: string
          id: string
        }[]
      }
      get_my_travel_documents: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          date_of_birth: string
          document_number: string
          document_type: string
          expiry_date: string
          full_legal_name: string
          id: string
          issuing_country: string
          nationality: string
          notes: string
          updated_at: string
        }[]
      }
      get_my_trip_cost_shares: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount: number
          currency: string
          is_mine: boolean
          member_count: number
          related_type: string
          source: string
          start_date: string
          trip_id: string
          trip_title: string
        }[]
      }
      get_my_trips_unread_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          has_any_unread: boolean
          has_unread_chat: boolean
          trip_id: string
        }[]
      }
      get_own_apple_refresh_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_recent_collaborators: {
        Args: { p_limit?: number }
        Returns: {
          avatar_url: string
          last_shared_trip_at: string
          name: string
          user_id: string
        }[]
      }
      get_recipe_linked_lists: {
        Args: { p_recipe_id: string }
        Returns: {
          shopping_list_id: string
        }[]
      }
      get_roadmap_feature: {
        Args: { p_client_voter_id?: string; p_feature_id: string }
        Returns: {
          created_at: string
          description: string
          description_de: string
          has_upvoted: boolean
          id: string
          sort_order: number
          status: string
          target_version: string
          title: string
          title_de: string
          updated_at: string
          upvote_count: number
        }[]
      }
      get_roadmap_features: {
        Args: { p_client_voter_id?: string }
        Returns: {
          created_at: string
          description: string
          description_de: string
          has_upvoted: boolean
          id: string
          sort_order: number
          status: string
          target_version: string
          title: string
          title_de: string
          updated_at: string
          upvote_count: number
        }[]
      }
      get_shopping_lists_with_counts: {
        Args: { p_trip_id: string }
        Returns: {
          archived_at: string
          bought_count: number
          created_at: string
          created_by: string
          id: string
          item_count: number
          title: string
          trip_id: string
          updated_at: string
        }[]
      }
      get_trip_balances: {
        Args: { p_trip_id: string }
        Returns: {
          net_balance: number
          total_owed: number
          total_paid: number
          user_id: string
        }[]
      }
      get_trip_blind_vote_counts: {
        Args: { p_trip_id: string }
        Returns: {
          entity_id: string
          entity_type: string
          vote_count: number
        }[]
      }
      get_trip_cost_summary: {
        Args: { p_trip_id: string }
        Returns: {
          amount: number
          currency: string
          source: string
        }[]
      }
      get_trip_expense_category_totals: {
        Args: { p_trip_id: string }
        Returns: {
          related_type: string
          total: number
        }[]
      }
      get_trip_message_by_id: {
        Args: { p_message_id: string }
        Returns: {
          created_at: string
          created_by: string
          deleted_at: string
          id: string
          sender: Json
          text: string
          trip_id: string
          updated_at: string
        }[]
      }
      get_trip_messages: {
        Args: { p_cursor?: string; p_limit?: number; p_trip_id: string }
        Returns: {
          created_at: string
          created_by: string
          deleted_at: string
          id: string
          sender: Json
          text: string
          trip_id: string
          updated_at: string
        }[]
      }
      get_trip_tab_content: {
        Args: { p_trip_id: string }
        Returns: {
          activities: boolean
          base: boolean
          calendar: boolean
          chat: boolean
          expenses: boolean
          notes: boolean
          prework: boolean
          shopping: boolean
          stuff: boolean
          transfer: boolean
        }[]
      }
      get_trip_tab_unread: {
        Args: { p_trip_id: string }
        Returns: {
          activities: boolean
          base: boolean
          calendar: boolean
          chat: boolean
          expenses: boolean
          notes: boolean
          prework: boolean
          settings: boolean
          shopping: boolean
          stuff: boolean
          transfer: boolean
        }[]
      }
      get_unread_notification_count: {
        Args: { p_trip_id?: string }
        Returns: number
      }
      get_visible_activities: {
        Args: {
          p_activity_id?: string
          p_calendar?: boolean
          p_feed?: boolean
          p_limit?: number
          p_offset?: number
          p_trip_ids?: string[]
        }
        Returns: Json[]
      }
      invite_users_to_trip: {
        Args: { p_trip_id: string; p_user_ids: string[] }
        Returns: undefined
      }
      is_current_user_roadmap_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      join_vehicle: { Args: { p_vehicle_id: string }; Returns: undefined }
      leave_vehicle: { Args: { p_vehicle_id: string }; Returns: undefined }
      mark_all_notifications_read: {
        Args: { p_trip_id?: string }
        Returns: undefined
      }
      mark_notification_read: {
        Args: { p_notification_id: string }
        Returns: undefined
      }
      mark_trip_tab_seen: {
        Args: { p_tab_key: string; p_trip_id: string }
        Returns: undefined
      }
      merge_account_data: {
        Args: { p_destination: string; p_source: string }
        Returns: undefined
      }
      preview_invite_token: {
        Args: { p_token: string }
        Returns: {
          end_date: string
          start_date: string
          trip_title: string
        }[]
      }
      redeem_invite_token: { Args: { token_value: string }; Returns: string }
      reopen_accommodation_voting: {
        Args: { p_accommodation_id: string }
        Returns: undefined
      }
      reopen_activity_voting: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      reopen_transfer_flight_voting: {
        Args: { p_flight_id: string }
        Returns: undefined
      }
      replace_restore_credential: {
        Args: {
          p_aaguid?: string
          p_credential_id: string
          p_public_key: string
          p_sign_count?: number
          p_user_id: string
        }
        Returns: undefined
      }
      reset_all_prework_preferences: {
        Args: { p_trip_id: string }
        Returns: undefined
      }
      reset_topic_preferences: {
        Args: { p_topic_id: string }
        Returns: undefined
      }
      resolve_lost_found_case: {
        Args: { p_case_id: string }
        Returns: undefined
      }
      respond_to_document_access_request: {
        Args: { p_granted: boolean; p_request_id: string }
        Returns: undefined
      }
      reveal_accommodation_votes: {
        Args: { p_accommodation_id: string }
        Returns: undefined
      }
      reveal_activity_votes: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      reveal_member_documents: {
        Args: { p_member_user_id: string; p_trip_id: string }
        Returns: {
          date_of_birth: string
          document_number: string
          document_type: string
          expiry_date: string
          full_legal_name: string
          grant_expires_at: string
          issuing_country: string
          nationality: string
          notes: string
          user_avatar: string
          user_id: string
          user_name: string
        }[]
      }
      reveal_mystery_activity: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      revoke_document_access: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      seed_trip_message: {
        Args: { p_text: string; p_trip_id: string; p_user_id: string }
        Returns: string
      }
      send_organizer_nudge: {
        Args: { p_body: string; p_title: string; p_trip_id: string }
        Returns: undefined
      }
      set_transfer_flight_passengers: {
        Args: { p_flight_id: string; p_user_ids: string[] }
        Returns: undefined
      }
      settle_all_expenses: { Args: { p_trip_id: string }; Returns: string }
      settle_all_for_pair: {
        Args: { p_creditor: string; p_debtor: string; p_trip_id: string }
        Returns: number
      }
      settle_expense_split: { Args: { p_split_id: string }; Returns: undefined }
      soft_delete_accommodation: {
        Args: { p_accommodation_id: string }
        Returns: undefined
      }
      soft_delete_activity: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      soft_delete_packing_item: {
        Args: { p_item_id: string }
        Returns: undefined
      }
      soft_delete_shared_packing_item: {
        Args: { p_item_id: string }
        Returns: undefined
      }
      soft_delete_shopping_item: {
        Args: { p_item_id: string }
        Returns: undefined
      }
      soft_delete_transfer_flight: {
        Args: { p_flight_id: string }
        Returns: undefined
      }
      soft_delete_transfer_public_transport: {
        Args: { p_id: string }
        Returns: undefined
      }
      soft_delete_transfer_rental: {
        Args: { p_rental_id: string }
        Returns: undefined
      }
      soft_delete_transfer_vehicle: {
        Args: { p_vehicle_id: string }
        Returns: undefined
      }
      soft_delete_trip: { Args: { p_trip_id: string }; Returns: undefined }
      soft_delete_trip_message: {
        Args: { p_message_id: string }
        Returns: undefined
      }
      store_apple_refresh_token: {
        Args: { p_refresh_token: string }
        Returns: undefined
      }
      toggle_roadmap_upvote: {
        Args: { p_client_voter_id?: string; p_feature_id: string }
        Returns: {
          upvote_count: number
          upvoted: boolean
        }[]
      }
      toggle_roadmap_upvote_v2: {
        Args: {
          p_feature_id: string
          p_ip_hash?: string
          p_is_authenticated?: boolean
          p_voter_key: string
        }
        Returns: {
          upvote_count: number
          upvoted: boolean
        }[]
      }
      unarchive_expense: { Args: { p_expense_id: string }; Returns: undefined }
      unclaim_shared_packing_item: {
        Args: { p_item_id: string }
        Returns: undefined
      }
      uncover_split: { Args: { p_split_id: string }; Returns: undefined }
      unresolve_lost_found_case: {
        Args: { p_case_id: string }
        Returns: undefined
      }
      unsettle_expense_split: {
        Args: { p_split_id: string }
        Returns: undefined
      }
      update_expense_metadata: {
        Args: {
          p_created_at?: string
          p_description: string
          p_expense_id: string
          p_is_business: boolean
          p_related_type: string
          p_title: string
        }
        Returns: undefined
      }
      update_expense_with_splits: {
        Args: {
          p_amount: number
          p_created_at?: string
          p_currency?: string
          p_description?: string
          p_expense_id: string
          p_is_business?: boolean
          p_paid_by: string
          p_related_type?: string
          p_split_method: string
          p_splits: Json
          p_tip_amount?: number
          p_title: string
        }
        Returns: undefined
      }
      update_trip_message: {
        Args: { p_message_id: string; p_text: string }
        Returns: {
          created_at: string
          created_by: string
          deleted_at: string
          id: string
          sender: Json
          text: string
          trip_id: string
          updated_at: string
        }[]
      }
      upsert_push_token: {
        Args: { p_platform: string; p_push_token: string }
        Returns: undefined
      }
      upsert_travel_document: {
        Args: {
          p_date_of_birth?: string
          p_document_number: string
          p_document_type: string
          p_expiry_date?: string
          p_full_legal_name: string
          p_issuing_country?: string
          p_nationality?: string
          p_notes?: string
        }
        Returns: string
      }
      upsert_web_push_subscription: {
        Args: {
          p_auth_key: string
          p_endpoint: string
          p_p256dh_key: string
          p_user_agent?: string
        }
        Returns: undefined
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

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
