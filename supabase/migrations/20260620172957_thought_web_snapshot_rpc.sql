-- Atomic persistence boundary for the Connections Daily Thought Web.
--
-- The browser module calls this function through the existing authenticated
-- BCS Supabase client. It keeps one briefing/snapshot per date, merges
-- canonical nodes and edges, and records evidence without duplicate mention
-- rows when the same date is saved again.

create unique index if not exists node_mentions_briefing_node_unique_idx
  on public.node_mentions (briefing_id, node_id);

create unique index if not exists edge_mentions_briefing_edge_unique_idx
  on public.edge_mentions (briefing_id, edge_id);

create or replace function public.save_thought_web_snapshot(
  p_briefing_date date,
  p_title text,
  p_raw_text text,
  p_source_type text,
  p_extracted_graph jsonb,
  p_graph_json jsonb,
  p_top_themes jsonb
)
returns table (
  saved_snapshot_id uuid,
  saved_briefing_id uuid,
  saved_snapshot_date date,
  saved_created_at timestamptz
)
language plpgsql
set search_path = public
as $$
declare
  v_briefing_id uuid;
  v_snapshot_id uuid;
  v_snapshot_created_at timestamptz;
  v_is_replacement boolean := false;
  v_node jsonb;
  v_edge jsonb;
  v_node_id uuid;
  v_edge_id uuid;
  v_source_node_id uuid;
  v_target_node_id uuid;
  v_node_importance smallint;
  v_edge_strength smallint;
  v_edge_confidence numeric(4, 3);
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and not public.bcs_is_staff_user() then
    raise exception 'Daily Thought Web snapshots are restricted to BCS staff.'
      using errcode = '42501';
  end if;

  if p_briefing_date is null then
    raise exception 'briefing_date is required.';
  end if;

  if char_length(trim(coalesce(p_title, ''))) = 0 then
    raise exception 'title is required.';
  end if;

  if char_length(trim(coalesce(p_raw_text, ''))) = 0 then
    raise exception 'raw_text is required.';
  end if;

  if coalesce(jsonb_typeof(p_extracted_graph), 'null') <> 'object'
     or coalesce(
       jsonb_typeof(coalesce(p_extracted_graph -> 'nodes', '[]'::jsonb)),
       'null'
     ) <> 'array'
     or coalesce(
       jsonb_typeof(coalesce(p_extracted_graph -> 'edges', '[]'::jsonb)),
       'null'
     ) <> 'array' then
    raise exception 'extracted_graph must contain node and edge arrays.';
  end if;

  if coalesce(jsonb_typeof(p_graph_json), 'null') <> 'object' then
    raise exception 'graph_json must be an object.';
  end if;

  if coalesce(jsonb_typeof(p_top_themes), 'null') <> 'array' then
    raise exception 'top_themes must be an array.';
  end if;

  select snapshot.id, snapshot.briefing_id, snapshot.created_at
    into v_snapshot_id, v_briefing_id, v_snapshot_created_at
  from public.daily_snapshots as snapshot
  where snapshot.snapshot_date = p_briefing_date
  for update;

  if found then
    v_is_replacement := true;

    update public.briefings
    set
      title = trim(p_title),
      raw_text = p_raw_text,
      source_type = coalesce(nullif(trim(p_source_type), ''), 'pasted')
    where id = v_briefing_id;

    delete from public.node_mentions
    where briefing_id = v_briefing_id;

    delete from public.edge_mentions
    where briefing_id = v_briefing_id;
  else
    insert into public.briefings (
      briefing_date,
      title,
      raw_text,
      source_type
    )
    values (
      p_briefing_date,
      trim(p_title),
      p_raw_text,
      coalesce(nullif(trim(p_source_type), ''), 'pasted')
    )
    returning id into v_briefing_id;
  end if;

  for v_node in
    select value
    from jsonb_array_elements(
      coalesce(p_extracted_graph -> 'nodes', '[]'::jsonb)
    )
  loop
    v_node_importance := greatest(
      1,
      least(5, coalesce((v_node ->> 'importance')::smallint, 3))
    );

    insert into public.nodes (
      canonical_key,
      label,
      node_type,
      topic,
      sentiment,
      importance,
      summary,
      first_seen,
      last_seen,
      mention_count,
      ticker,
      asset_symbol,
      source_system,
      source_id
    )
    values (
      v_node ->> 'canonicalKey',
      v_node ->> 'label',
      v_node ->> 'nodeType',
      v_node ->> 'topic',
      coalesce(nullif(v_node ->> 'sentiment', ''), 'neutral'),
      v_node_importance,
      coalesce(v_node ->> 'summary', ''),
      p_briefing_date,
      p_briefing_date,
      1,
      nullif(v_node ->> 'ticker', ''),
      nullif(v_node ->> 'assetSymbol', ''),
      nullif(v_node ->> 'sourceSystem', ''),
      nullif(v_node ->> 'sourceId', '')
    )
    on conflict (canonical_key)
    do update set
      label = excluded.label,
      node_type = excluded.node_type,
      topic = excluded.topic,
      sentiment = excluded.sentiment,
      importance = greatest(public.nodes.importance, excluded.importance),
      summary = excluded.summary,
      first_seen = least(public.nodes.first_seen, excluded.first_seen),
      last_seen = greatest(public.nodes.last_seen, excluded.last_seen),
      mention_count = case
        when v_is_replacement then public.nodes.mention_count
        else public.nodes.mention_count + 1
      end,
      ticker = coalesce(excluded.ticker, public.nodes.ticker),
      asset_symbol = coalesce(excluded.asset_symbol, public.nodes.asset_symbol),
      source_system = coalesce(excluded.source_system, public.nodes.source_system),
      source_id = coalesce(excluded.source_id, public.nodes.source_id)
    returning id into v_node_id;

    if char_length(trim(coalesce(v_node ->> 'mentionText', ''))) > 0 then
      insert into public.node_mentions (
        briefing_id,
        node_id,
        mention_text,
        importance
      )
      values (
        v_briefing_id,
        v_node_id,
        v_node ->> 'mentionText',
        v_node_importance
      )
      on conflict (briefing_id, node_id)
      do update set
        mention_text = excluded.mention_text,
        importance = greatest(
          public.node_mentions.importance,
          excluded.importance
        );
    end if;
  end loop;

  for v_edge in
    select value
    from jsonb_array_elements(
      coalesce(p_extracted_graph -> 'edges', '[]'::jsonb)
    )
  loop
    select id into v_source_node_id
    from public.nodes
    where canonical_key = v_edge ->> 'source';

    select id into v_target_node_id
    from public.nodes
    where canonical_key = v_edge ->> 'target';

    if v_source_node_id is null
       or v_target_node_id is null
       or v_source_node_id = v_target_node_id then
      continue;
    end if;

    v_edge_strength := greatest(
      1,
      least(5, coalesce((v_edge ->> 'strength')::smallint, 1))
    );
    v_edge_confidence := greatest(
      0,
      least(1, coalesce((v_edge ->> 'confidence')::numeric, 0.5))
    );

    insert into public.edges (
      source_node_id,
      target_node_id,
      relationship_type,
      direction,
      strength,
      confidence,
      time_horizon,
      sentiment,
      summary,
      related_signal_id,
      related_alert_id,
      related_strategy,
      trade_direction,
      first_seen,
      last_seen,
      mention_count
    )
    values (
      v_source_node_id,
      v_target_node_id,
      v_edge ->> 'relationshipType',
      coalesce(nullif(v_edge ->> 'direction', ''), 'directed'),
      v_edge_strength,
      v_edge_confidence,
      coalesce(nullif(v_edge ->> 'timeHorizon', ''), 'unknown'),
      coalesce(nullif(v_edge ->> 'sentiment', ''), 'neutral'),
      coalesce(v_edge ->> 'summary', ''),
      nullif(v_edge ->> 'relatedSignalId', ''),
      nullif(v_edge ->> 'relatedAlertId', ''),
      nullif(v_edge ->> 'relatedStrategy', ''),
      nullif(v_edge ->> 'tradeDirection', ''),
      p_briefing_date,
      p_briefing_date,
      1
    )
    on conflict (
      source_node_id,
      target_node_id,
      relationship_type,
      direction
    )
    do update set
      strength = case
        when v_is_replacement then greatest(
          public.edges.strength,
          excluded.strength
        )
        else least(
          5,
          greatest(public.edges.strength, excluded.strength) + 1
        )
      end,
      confidence = greatest(public.edges.confidence, excluded.confidence),
      time_horizon = excluded.time_horizon,
      sentiment = excluded.sentiment,
      summary = excluded.summary,
      related_signal_id = coalesce(
        excluded.related_signal_id,
        public.edges.related_signal_id
      ),
      related_alert_id = coalesce(
        excluded.related_alert_id,
        public.edges.related_alert_id
      ),
      related_strategy = coalesce(
        excluded.related_strategy,
        public.edges.related_strategy
      ),
      trade_direction = coalesce(
        excluded.trade_direction,
        public.edges.trade_direction
      ),
      first_seen = least(public.edges.first_seen, excluded.first_seen),
      last_seen = greatest(public.edges.last_seen, excluded.last_seen),
      mention_count = case
        when v_is_replacement then public.edges.mention_count
        else public.edges.mention_count + 1
      end
    returning id into v_edge_id;

    if char_length(trim(coalesce(v_edge ->> 'evidenceText', ''))) > 0 then
      insert into public.edge_mentions (
        briefing_id,
        edge_id,
        evidence_text
      )
      values (
        v_briefing_id,
        v_edge_id,
        v_edge ->> 'evidenceText'
      )
      on conflict (briefing_id, edge_id)
      do update set evidence_text = excluded.evidence_text;
    end if;
  end loop;

  insert into public.daily_snapshots (
    snapshot_date,
    briefing_id,
    graph_json,
    top_themes
  )
  values (
    p_briefing_date,
    v_briefing_id,
    p_graph_json,
    p_top_themes
  )
  on conflict (snapshot_date)
  do update set
    briefing_id = excluded.briefing_id,
    graph_json = excluded.graph_json,
    top_themes = excluded.top_themes
  returning id, created_at
    into v_snapshot_id, v_snapshot_created_at;

  return query
  select
    v_snapshot_id,
    v_briefing_id,
    p_briefing_date,
    v_snapshot_created_at;
end;
$$;

revoke all on function public.save_thought_web_snapshot(
  date,
  text,
  text,
  text,
  jsonb,
  jsonb,
  jsonb
) from public, anon;

grant execute on function public.save_thought_web_snapshot(
  date,
  text,
  text,
  text,
  jsonb,
  jsonb,
  jsonb
) to authenticated, service_role;

comment on function public.save_thought_web_snapshot(
  date,
  text,
  text,
  text,
  jsonb,
  jsonb,
  jsonb
) is
  'Atomically saves one staff-only Daily Thought Web briefing, canonical graph merge, evidence, and daily snapshot.';
