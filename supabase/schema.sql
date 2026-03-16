create table if not exists executives (
  id text primary key,
  name text not null,
  company text not null,
  linkedin_url text,
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists executive_sources (
  id text primary key,
  executive_id text not null references executives(id) on delete cascade,
  url text not null,
  source_type text not null,
  status text not null,
  title text,
  raw_text text,
  metadata_json jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists executive_personas (
  id text primary key,
  executive_id text not null references executives(id) on delete cascade,
  version int not null,
  confidence numeric not null,
  profile_json jsonb not null,
  generated_at timestamptz not null default now()
);

create table if not exists executive_images (
  id text primary key,
  executive_id text not null references executives(id) on delete cascade,
  image_url text not null,
  thumbnail_url text not null,
  source_url text not null,
  quality_score numeric not null,
  face_confidence numeric not null,
  is_default boolean not null default false,
  is_trusted boolean,
  provenance_label text
);

create table if not exists pitch_sessions (
  id text primary key,
  user_id text not null,
  executive_id text not null references executives(id) on delete cascade,
  context_text text not null,
  status text not null,
  selected_persona_version int,
  selected_image_id text,
  pressure_level int not null default 1,
  is_pinned boolean not null default false,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table pitch_sessions
  add column if not exists is_pinned boolean not null default false;

alter table pitch_sessions
  add column if not exists expires_at timestamptz not null default (now() + interval '30 days');

alter table pitch_sessions
  add column if not exists scenario_type text;

alter table pitch_sessions
  add column if not exists user_role text;

alter table pitch_sessions
  add column if not exists difficulty text default 'medium';

create table if not exists session_events (
  id text primary key,
  session_id text not null references pitch_sessions(id) on delete cascade,
  event_type text not null,
  payload_json jsonb not null,
  event_at timestamptz not null default now()
);

create table if not exists session_reports (
  id text primary key,
  session_id text not null references pitch_sessions(id) on delete cascade,
  scores_json jsonb not null,
  findings_json jsonb not null,
  recommendations_json jsonb not null,
  explainability_json jsonb,
  confidence_json jsonb,
  generated_by_json jsonb,
  chart_refs_json jsonb,
  generated_at timestamptz not null default now()
);

alter table executive_images
  add column if not exists is_trusted boolean;

alter table executive_images
  add column if not exists provenance_label text;

alter table session_reports
  add column if not exists explainability_json jsonb;

alter table session_reports
  add column if not exists confidence_json jsonb;

alter table session_reports
  add column if not exists generated_by_json jsonb;

alter table session_reports
  add column if not exists chart_refs_json jsonb;

create table if not exists session_transcript_segments (
  id text primary key,
  session_id text not null references pitch_sessions(id) on delete cascade,
  source text not null,
  speaker text not null,
  text text not null,
  started_at_ms integer not null,
  ended_at_ms integer not null,
  minute_bucket integer not null,
  created_at timestamptz not null default now()
);

create table if not exists session_analytics (
  id text primary key,
  session_id text not null references pitch_sessions(id) on delete cascade,
  metrics_json jsonb not null,
  series_json jsonb not null,
  generated_at timestamptz not null default now()
);

create table if not exists session_suggestions (
  id text primary key,
  session_id text not null references pitch_sessions(id) on delete cascade,
  provider text not null,
  model text not null,
  variant_label text not null,
  summary text not null,
  suggestions_json jsonb not null,
  created_at timestamptz not null default now()
);

-- Phase 4: annotations, playbook, and score rationales stored on session_reports
alter table session_reports
  add column if not exists annotations_json jsonb;

alter table session_reports
  add column if not exists playbook_json jsonb;

alter table session_reports
  add column if not exists score_rationales_json jsonb;

create index if not exists idx_executive_sources_executive_id
  on executive_sources (executive_id);

create index if not exists idx_executive_personas_executive_id_version
  on executive_personas (executive_id, version desc);

create index if not exists idx_pitch_sessions_executive_id
  on pitch_sessions (executive_id);

create index if not exists idx_pitch_sessions_expires_at
  on pitch_sessions (expires_at)
  where is_pinned = false;

create index if not exists idx_session_events_session_id_event_at
  on session_events (session_id, event_at);

create unique index if not exists idx_session_reports_session_id
  on session_reports (session_id);

create index if not exists idx_session_transcript_segments_session_id_started
  on session_transcript_segments (session_id, started_at_ms);

create unique index if not exists idx_session_transcript_segments_dedupe
  on session_transcript_segments (session_id, speaker, started_at_ms, ended_at_ms, text);

create unique index if not exists idx_session_analytics_session_id
  on session_analytics (session_id);

create index if not exists idx_session_suggestions_session_id_created
  on session_suggestions (session_id, created_at desc);

create or replace function cleanup_expired_sessions()
returns integer
language plpgsql
as $$
declare
  deleted_count integer := 0;
begin
  with deleted as (
    delete from pitch_sessions
    where is_pinned = false and expires_at <= now()
    returning id
  )
  select count(*) into deleted_count from deleted;

  return deleted_count;
end;
$$;
