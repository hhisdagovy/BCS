"""Morning brief and Thought Web ingest route."""

import os
import re
import uuid
from datetime import datetime, timezone

from flask import jsonify, request

from app_state import state

app = state.app


_POST_MARKET_MARKER = "\n\n---\n\n**Post-Market Update"

_BRIEF_NODE_DEFS = [
    {
        'canonicalKey': 'asset:spy', 'label': 'SPY', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'mixed', 'importance': 5,
        'summary': 'S&P 500 ETF — broadest liquid expression of U.S. equity risk appetite.',
        'ticker': 'SPY', 'assetSymbol': 'SPY',
        'patterns': [r'\$SPY\b', r'\bSPY\b', r'\bS&P(?:\s*500)?\b', r'\bbroad market\b'],
    },
    {
        'canonicalKey': 'asset:qqq', 'label': 'QQQ', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'bullish', 'importance': 5,
        'summary': 'Nasdaq 100 ETF — primary proxy for large-cap AI and technology leadership.',
        'ticker': 'QQQ', 'assetSymbol': 'QQQ',
        'patterns': [r'\$QQQ\b', r'\bQQQ\b', r'\bNasdaq(?:\s*100)?\b', r'\btech index\b'],
    },
    {
        'canonicalKey': 'asset:btc', 'label': 'Bitcoin', 'nodeType': 'asset',
        'topic': 'crypto', 'sentiment': 'bullish', 'importance': 5,
        'summary': 'Bitcoin — high-beta liquidity barometer shaped by ETF demand and risk appetite.',
        'ticker': 'BTC', 'assetSymbol': 'BTC',
        'patterns': [r'\$BTC\b', r'\bBTC\b', r'\bBitcoin\b', r'\bcrypto(?:currency)?\b'],
    },
    {
        'canonicalKey': 'asset:oil', 'label': 'Oil', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'bullish', 'importance': 4,
        'summary': 'Crude oil transmits geopolitical supply risk into inflation and equity margins.',
        'ticker': 'CL', 'assetSymbol': 'OIL',
        'patterns': [r'\bcrude(?:\s+oil)?\b', r'\bWTI\b', r'\bBrent\b', r'\boil\b'],
    },
    {
        'canonicalKey': 'asset:nvda', 'label': 'NVDA', 'nodeType': 'asset',
        'topic': 'ai_tech', 'sentiment': 'bullish', 'importance': 5,
        'summary': 'NVDA — liquid market expression of AI infrastructure demand.',
        'ticker': 'NVDA', 'assetSymbol': 'NVDA',
        'patterns': [r'\$NVDA\b', r'\bNVDA\b', r'\bNvidia shares?\b', r'\bNvidia stock\b'],
    },
    {
        'canonicalKey': 'asset:aapl', 'label': 'AAPL', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'neutral', 'importance': 4,
        'summary': 'AAPL — consumer-tech bellwether and largest S&P 500 weight.',
        'ticker': 'AAPL', 'assetSymbol': 'AAPL',
        'patterns': [r'\$AAPL\b', r'\bAAPL\b', r'\bApple stock\b', r'\bApple shares?\b'],
    },
    {
        'canonicalKey': 'asset:tsla', 'label': 'TSLA', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'mixed', 'importance': 4,
        'summary': 'TSLA — high-beta growth name sensitive to sentiment and rate environment.',
        'ticker': 'TSLA', 'assetSymbol': 'TSLA',
        'patterns': [r'\$TSLA\b', r'\bTSLA\b', r'\bTesla stock\b', r'\bTesla shares?\b'],
    },
    {
        'canonicalKey': 'asset:amzn', 'label': 'AMZN', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'bullish', 'importance': 4,
        'summary': 'AMZN — cloud and e-commerce leader with AI infrastructure exposure.',
        'ticker': 'AMZN', 'assetSymbol': 'AMZN',
        'patterns': [r'\$AMZN\b', r'\bAMZN\b', r'\bAmazon stock\b', r'\bAmazon shares?\b'],
    },
    {
        'canonicalKey': 'asset:meta', 'label': 'META', 'nodeType': 'asset',
        'topic': 'ai_tech', 'sentiment': 'bullish', 'importance': 4,
        'summary': 'META — social media dominant driving AI-powered ad monetisation.',
        'ticker': 'META', 'assetSymbol': 'META',
        'patterns': [r'\$META\b', r'\bMETA\b', r'\bMeta stock\b', r'\bMeta shares?\b'],
    },
    {
        'canonicalKey': 'company:nvidia', 'label': 'NVIDIA', 'nodeType': 'company',
        'topic': 'ai_tech', 'sentiment': 'positive', 'importance': 5,
        'summary': 'NVIDIA anchors the AI compute supply chain and technology earnings expectations.',
        'ticker': 'NVDA',
        'patterns': [r'\bNVIDIA\b', r'\bBlackwell\b', r'\bAI chips?\b', r'\bGPU demand\b'],
    },
    {
        'canonicalKey': 'company:anthropic', 'label': 'Anthropic', 'nodeType': 'company',
        'topic': 'startups', 'sentiment': 'positive', 'importance': 4,
        'summary': 'Anthropic represents frontier-model competition and investor demand for AI startups.',
        'patterns': [r'\bAnthropic\b', r'\bClaude\b', r'\bfrontier model\b'],
    },
    {
        'canonicalKey': 'country:iran', 'label': 'Iran', 'nodeType': 'country',
        'topic': 'geopolitics', 'sentiment': 'negative', 'importance': 4,
        'summary': 'Iran is a focal point for Middle East escalation and energy supply disruption.',
        'patterns': [r'\bIran\b', r'\bIranian\b', r'\bTehran\b'],
    },
    {
        'canonicalKey': 'country:china', 'label': 'China', 'nodeType': 'country',
        'topic': 'geopolitics', 'sentiment': 'mixed', 'importance': 4,
        'summary': 'China shapes global supply chains, trade policy, and technology competition.',
        'patterns': [r'\bChina\b', r'\bChinese\b', r'\bBeijing\b', r'\bPBoC\b'],
    },
    {
        'canonicalKey': 'concept:risk_appetite', 'label': 'Risk Appetite', 'nodeType': 'concept',
        'topic': 'markets', 'sentiment': 'mixed', 'importance': 5,
        'summary': 'Cross-asset willingness to accept risk links equities, crypto, and macro.',
        'patterns': [r'\brisk appetite\b', r'\brisk[- ]on\b', r'\brisk[- ]off\b',
                     r'\binvestor sentiment\b', r'\bmarket sentiment\b'],
    },
    {
        'canonicalKey': 'concept:inflation_risk', 'label': 'Inflation Risk', 'nodeType': 'concept',
        'topic': 'macro', 'sentiment': 'negative', 'importance': 4,
        'summary': 'Renewed inflation pressure can delay easing and compress valuation multiples.',
        'patterns': [r'\binflation(?:ary)?\b', r'\bprice pressures?\b', r'\bCPI\b', r'\bPCE\b'],
    },
    {
        'canonicalKey': 'concept:etf_flows', 'label': 'ETF Flows', 'nodeType': 'concept',
        'topic': 'crypto', 'sentiment': 'positive', 'importance': 4,
        'summary': 'ETF creations and redemptions provide a visible institutional demand signal.',
        'patterns': [r'\bETF flows?\b', r'\bETF inflows?\b', r'\bspot Bitcoin ETF\b'],
    },
    {
        'canonicalKey': 'concept:ai_capex_cycle', 'label': 'AI Capex Cycle', 'nodeType': 'concept',
        'topic': 'ai_tech', 'sentiment': 'positive', 'importance': 4,
        'summary': 'Hyperscaler infrastructure spending sustains demand across chips and data centers.',
        'patterns': [r'\bAI capex\b', r'\bcapital spending\b', r'\bdata cent(?:er|re)\b',
                     r'\bhyperscaler\b'],
    },
    {
        'canonicalKey': 'concept:venture_funding', 'label': 'Venture Funding', 'nodeType': 'concept',
        'topic': 'startups', 'sentiment': 'positive', 'importance': 3,
        'summary': 'Private funding appetite shows where investors expect durable startup growth.',
        'patterns': [r'\bventure(?: capital)?\b', r'\bstartup funding\b', r'\bfunding round\b',
                     r'\bSeries [A-F]\b'],
    },
    {
        'canonicalKey': 'macro:middle_east_tension', 'label': 'Middle East Tension',
        'nodeType': 'macro', 'topic': 'geopolitics', 'sentiment': 'negative', 'importance': 5,
        'summary': 'Regional escalation raises supply disruption probability and volatility.',
        'patterns': [r'\bMiddle East\b', r'\bgeopolitical tensions?\b',
                     r'\bregional escalation\b', r'\bStrait of Hormuz\b'],
    },
    {
        'canonicalKey': 'macro:rate_cut_expectations', 'label': 'Rate Cut Expectations',
        'nodeType': 'macro', 'topic': 'macro', 'sentiment': 'positive', 'importance': 4,
        'summary': 'Expected policy easing supports duration-sensitive assets.',
        'patterns': [r'\brate cuts?\b', r'\bFed easing\b', r'\blower rates?\b', r'\bdovish\b'],
    },
    {
        'canonicalKey': 'macro:fed_policy', 'label': 'Fed Policy',
        'nodeType': 'macro', 'topic': 'macro', 'sentiment': 'neutral', 'importance': 5,
        'summary': 'Federal Reserve monetary policy decisions drive rates and cross-asset pricing.',
        'patterns': [r'\bFederal Reserve\b', r'\bFOMC\b', r'\bFed\b', r'\bPowell\b',
                     r'\bmonetary policy\b'],
    },
    {
        'canonicalKey': 'strategy:vwap_mfi_momentum', 'label': 'VWAP + MFI Momentum',
        'nodeType': 'strategy', 'topic': 'markets', 'sentiment': 'bullish', 'importance': 4,
        'summary': 'BCS momentum setup: VWAP acceptance combined with money flow confirmation.',
        'patterns': [r'\bVWAP\b', r'\bMFI\b', r'\bmoney flow\b', r'\bmomentum setup\b'],
    },
    {
        'canonicalKey': 'strategy:reversal_bounce', 'label': 'Reversal Bounce',
        'nodeType': 'strategy', 'topic': 'markets', 'sentiment': 'bullish', 'importance': 3,
        'summary': 'BCS reversal setup: exhaustion, support confirmation, and reclaim after pullback.',
        'patterns': [r'\breversal bounce\b', r'\bbounce setup\b', r'\breclaim\b',
                     r'\borderly pullback\b'],
    },
]

_BRIEF_EDGE_DEFS = [
    {
        'source': 'company:nvidia', 'target': 'asset:qqq',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 5, 'confidence': 0.92, 'timeHorizon': 'medium_term', 'sentiment': 'bullish',
        'summary': 'NVIDIA earnings and AI leadership support the largest technology weights in QQQ.',
        'patterns': [r'\bNVIDIA\b', r'\bNVDA\b', r'\bAI chips?\b', r'\bQQQ\b'],
    },
    {
        'source': 'company:nvidia', 'target': 'asset:nvda',
        'relationshipType': 'drives', 'direction': 'directed',
        'strength': 5, 'confidence': 0.98, 'timeHorizon': 'immediate', 'sentiment': 'bullish',
        'summary': 'Company execution and demand expectations directly drive NVDA shares.',
        'patterns': [r'\bNVIDIA\b', r'\bNVDA\b', r'\bBlackwell\b'],
    },
    {
        'source': 'company:nvidia', 'target': 'concept:ai_capex_cycle',
        'relationshipType': 'reinforces', 'direction': 'directed',
        'strength': 4, 'confidence': 0.86, 'timeHorizon': 'medium_term', 'sentiment': 'positive',
        'summary': 'Accelerator demand reinforces expectations for sustained AI infrastructure spending.',
        'patterns': [r'\bAI capex\b', r'\bGPU demand\b', r'\bhyperscaler\b'],
    },
    {
        'source': 'concept:ai_capex_cycle', 'target': 'asset:qqq',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 4, 'confidence': 0.83, 'timeHorizon': 'medium_term', 'sentiment': 'bullish',
        'summary': 'Durable AI infrastructure spending supports technology revenue expectations.',
        'patterns': [r'\bAI capex\b', r'\bcapital spending\b', r'\bdata cent(?:er|re)\b'],
    },
    {
        'source': 'company:anthropic', 'target': 'concept:venture_funding',
        'relationshipType': 'attracts', 'direction': 'directed',
        'strength': 4, 'confidence': 0.84, 'timeHorizon': 'medium_term', 'sentiment': 'positive',
        'summary': 'Frontier-model competition continues to attract large venture and strategic commitments.',
        'patterns': [r'\bAnthropic\b', r'\bClaude\b', r'\bfunding round\b', r'\bventure\b'],
    },
    {
        'source': 'country:iran', 'target': 'asset:oil',
        'relationshipType': 'increases_risk_for', 'direction': 'directed',
        'strength': 5, 'confidence': 0.91, 'timeHorizon': 'immediate', 'sentiment': 'negative',
        'summary': 'Escalation involving Iran raises the risk premium embedded in crude oil.',
        'patterns': [r'\bIran\b', r'\bTehran\b', r'\bStrait of Hormuz\b'],
    },
    {
        'source': 'country:iran', 'target': 'macro:middle_east_tension',
        'relationshipType': 'intensifies', 'direction': 'directed',
        'strength': 5, 'confidence': 0.90, 'timeHorizon': 'immediate', 'sentiment': 'negative',
        'summary': 'Iran-related developments intensify broader regional geopolitical tension.',
        'patterns': [r'\bIran\b', r'\bregional escalation\b', r'\bMiddle East\b'],
    },
    {
        'source': 'asset:oil', 'target': 'asset:spy',
        'relationshipType': 'pressures', 'direction': 'directed',
        'strength': 4, 'confidence': 0.79, 'timeHorizon': 'short_term', 'sentiment': 'bearish',
        'summary': 'Rising oil prices pressure SPY through inflation expectations and margin compression.',
        'patterns': [r'\boil prices?\b', r'\bcrude\b', r'\benergy costs?\b', r'\bSPY\b'],
    },
    {
        'source': 'asset:oil', 'target': 'concept:inflation_risk',
        'relationshipType': 'elevates', 'direction': 'directed',
        'strength': 4, 'confidence': 0.87, 'timeHorizon': 'short_term', 'sentiment': 'negative',
        'summary': 'Higher energy costs elevate headline inflation risk and complicate the policy path.',
        'patterns': [r'\boil prices?\b', r'\benergy costs?\b', r'\binflation\b'],
    },
    {
        'source': 'concept:etf_flows', 'target': 'asset:btc',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 5, 'confidence': 0.93, 'timeHorizon': 'short_term', 'sentiment': 'bullish',
        'summary': 'Positive spot ETF flows create direct incremental demand for Bitcoin.',
        'patterns': [r'\bETF flows?\b', r'\bETF inflows?\b', r'\bspot Bitcoin ETF\b'],
    },
    {
        'source': 'macro:middle_east_tension', 'target': 'concept:inflation_risk',
        'relationshipType': 'increases_risk_for', 'direction': 'directed',
        'strength': 4, 'confidence': 0.85, 'timeHorizon': 'short_term', 'sentiment': 'negative',
        'summary': 'Middle East tension elevates inflation risk through energy and freight channels.',
        'patterns': [r'\bMiddle East\b', r'\bgeopolitical tensions?\b', r'\bsupply disruption\b'],
    },
    {
        'source': 'concept:inflation_risk', 'target': 'macro:rate_cut_expectations',
        'relationshipType': 'delays', 'direction': 'directed',
        'strength': 4, 'confidence': 0.88, 'timeHorizon': 'medium_term', 'sentiment': 'negative',
        'summary': 'Sticky inflation can delay the timing and magnitude of expected policy easing.',
        'patterns': [r'\binflation\b', r'\brate cuts?\b', r'\bFed easing\b'],
    },
    {
        'source': 'macro:rate_cut_expectations', 'target': 'asset:qqq',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 4, 'confidence': 0.82, 'timeHorizon': 'medium_term', 'sentiment': 'bullish',
        'summary': 'Lower expected rates support long-duration growth exposure concentrated in QQQ.',
        'patterns': [r'\brate cuts?\b', r'\blower rates?\b', r'\bdovish\b', r'\bQQQ\b'],
    },
    {
        'source': 'macro:fed_policy', 'target': 'asset:spy',
        'relationshipType': 'shapes', 'direction': 'directed',
        'strength': 5, 'confidence': 0.90, 'timeHorizon': 'medium_term', 'sentiment': 'neutral',
        'summary': 'Federal Reserve policy decisions shape equity risk premiums and broad market levels.',
        'patterns': [r'\bFOMC\b', r'\bFed\b', r'\bPowell\b', r'\bSPY\b'],
    },
    {
        'source': 'concept:risk_appetite', 'target': 'asset:btc',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 4, 'confidence': 0.80, 'timeHorizon': 'short_term', 'sentiment': 'bullish',
        'summary': 'Improving risk appetite tends to support Bitcoin and high-beta liquidity assets.',
        'patterns': [r'\brisk appetite\b', r'\brisk[- ]on\b', r'\bBitcoin\b', r'\bBTC\b'],
    },
    {
        'source': 'concept:risk_appetite', 'target': 'asset:spy',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 4, 'confidence': 0.84, 'timeHorizon': 'short_term', 'sentiment': 'bullish',
        'summary': 'Broader risk appetite supports participation and multiple expansion in SPY.',
        'patterns': [r'\brisk appetite\b', r'\brisk[- ]on\b', r'\bSPY\b', r'\bS&P\b'],
    },
    {
        'source': 'strategy:vwap_mfi_momentum', 'target': 'asset:spy',
        'relationshipType': 'signals', 'direction': 'directed',
        'strength': 4, 'confidence': 0.78, 'timeHorizon': 'immediate', 'sentiment': 'bullish',
        'summary': 'VWAP acceptance and improving money flow signal near-term SPY momentum.',
        'relatedStrategy': 'vwap_mfi_momentum', 'tradeDirection': 'long',
        'patterns': [r'\bVWAP\b', r'\bMFI\b', r'\bmoney flow\b', r'\bmomentum setup\b'],
    },
    {
        'source': 'strategy:reversal_bounce', 'target': 'asset:qqq',
        'relationshipType': 'signals', 'direction': 'directed',
        'strength': 3, 'confidence': 0.70, 'timeHorizon': 'immediate', 'sentiment': 'bullish',
        'summary': 'Support confirmation and a reclaim signal a possible QQQ reversal bounce.',
        'relatedStrategy': 'reversal_bounce', 'tradeDirection': 'long',
        'patterns': [r'\breversal bounce\b', r'\bbounce setup\b', r'\breclaim\b',
                     r'\borderly pullback\b'],
    },
    {
        'source': 'country:china', 'target': 'asset:spy',
        'relationshipType': 'affects', 'direction': 'directed',
        'strength': 4, 'confidence': 0.80, 'timeHorizon': 'medium_term', 'sentiment': 'mixed',
        'summary': 'China trade and growth dynamics shape U.S. corporate earnings and broad equity risk.',
        'patterns': [r'\bChina\b', r'\btariffs?\b', r'\btrade war\b', r'\bsupply chain\b'],
    },
]

_FALLBACK_NODE_KEYS = [
    'asset:spy', 'asset:qqq', 'asset:btc', 'asset:oil', 'company:nvidia',
    'concept:risk_appetite', 'concept:inflation_risk', 'macro:middle_east_tension',
]

_FALLBACK_EDGE_KEYS = {
    'company:nvidia|supports|asset:qqq',
    'asset:oil|pressures|asset:spy',
    'concept:etf_flows|supports|asset:btc',
    'macro:middle_east_tension|increases_risk_for|concept:inflation_risk',
    'concept:risk_appetite|supports|asset:spy',
}

_TOPIC_LABELS = {
    'markets': 'Market Risk', 'ai_tech': 'AI & Technology', 'crypto': 'Digital Assets',
    'geopolitics': 'Geopolitical Risk', 'business': 'Business', 'startups': 'Startup Capital',
    'sports': 'Sports Attention', 'macro': 'Macro Policy', 'other': 'Other Signals',
}
_TOPIC_SUMMARIES = {
    'markets': 'Equity leadership, cross-asset risk appetite, and tactical market setups.',
    'ai_tech': 'AI infrastructure demand, semiconductor leadership, and technology earnings.',
    'crypto': 'Bitcoin demand, institutional flows, and liquidity-sensitive risk appetite.',
    'geopolitics': 'Regional escalation, supply disruption, and geopolitical volatility.',
    'business': 'Company execution and corporate developments shaping the graph.',
    'startups': 'Private funding, frontier AI competition, and startup investor appetite.',
    'sports': 'League and team attention cycles with media and consumer relevance.',
    'macro': 'Inflation pressure, monetary policy expectations, and economic transmission.',
    'other': 'Relevant briefing concepts outside the primary topic taxonomy.',
}


def _brief_matches_any(text, patterns):
    return any(re.search(p, text, re.IGNORECASE) for p in patterns)


def _brief_find_sentence(sentences, patterns, fallback):
    for s in sentences:
        if _brief_matches_any(s, patterns):
            return s[:280]
    return fallback[:280]


def _brief_extract(raw_text, briefing_date=None, title=None, source_system=None):
    """Return (extracted_graph_dict, top_themes_list) from raw briefing text."""
    if source_system is None:
        source_system = 'Morning Brief'
    today_str = briefing_date or str(datetime.now(timezone.utc).date())
    sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+|\n+', raw_text.replace('\r', '')) if s.strip()]
    fallback = sentences[0] if sentences else raw_text[:280]

    # Determine which nodes are directly mentioned
    matched_keys = {d['canonicalKey'] for d in _BRIEF_NODE_DEFS if _brief_matches_any(raw_text, d['patterns'])}

    # Select edges where both endpoints are mentioned OR the edge pattern matches
    node_def_map = {d['canonicalKey']: d for d in _BRIEF_NODE_DEFS}
    selected_edges = [
        e for e in _BRIEF_EDGE_DEFS
        if (e['source'] in matched_keys and e['target'] in matched_keys)
        or _brief_matches_any(raw_text, e['patterns'])
    ]

    # Fall back to default graph if very little matched
    if len(matched_keys) < 2 and len(selected_edges) < 2:
        for k in _FALLBACK_NODE_KEYS:
            matched_keys.add(k)
        for e in _BRIEF_EDGE_DEFS:
            ek = f"{e['source']}|{e['relationshipType']}|{e['target']}"
            if ek in _FALLBACK_EDGE_KEYS and e not in selected_edges:
                selected_edges.append(e)

    # Pull in nodes required by edges
    all_node_keys = set(matched_keys)
    for e in selected_edges:
        all_node_keys.add(e['source'])
        all_node_keys.add(e['target'])

    nodes = []
    for d in _BRIEF_NODE_DEFS:
        if d['canonicalKey'] not in all_node_keys:
            continue
        mention = _brief_find_sentence(sentences, d['patterns'], fallback)
        node = {
            'canonicalKey': d['canonicalKey'],
            'label': d['label'],
            'nodeType': d['nodeType'],
            'topic': d['topic'],
            'sentiment': d['sentiment'],
            'importance': d['importance'],
            'summary': d['summary'],
            'sourceSystem': source_system,
            'mentionText': mention,
        }
        if d.get('ticker'):
            node['ticker'] = d['ticker']
        if d.get('assetSymbol'):
            node['assetSymbol'] = d['assetSymbol']
        nodes.append(node)

    node_key_set = {n['canonicalKey'] for n in nodes}
    edges = []
    for e in selected_edges:
        if e['source'] not in node_key_set or e['target'] not in node_key_set:
            continue
        evidence = _brief_find_sentence(sentences, e['patterns'], fallback)
        edge = {
            'source': e['source'],
            'target': e['target'],
            'relationshipType': e['relationshipType'],
            'direction': e['direction'],
            'strength': e['strength'],
            'confidence': e['confidence'],
            'timeHorizon': e['timeHorizon'],
            'sentiment': e['sentiment'],
            'summary': e['summary'],
            'evidenceText': evidence,
        }
        if e.get('relatedStrategy'):
            edge['relatedStrategy'] = e['relatedStrategy']
        if e.get('tradeDirection'):
            edge['tradeDirection'] = e['tradeDirection']
        edges.append(edge)

    # Build top themes
    from collections import defaultdict
    edge_counts = defaultdict(int)
    node_topics = {n['canonicalKey']: n['topic'] for n in nodes}
    for e in edges:
        src_t = node_topics.get(e['source'])
        tgt_t = node_topics.get(e['target'])
        if src_t:
            edge_counts[src_t] += 1
        if tgt_t and tgt_t != src_t:
            edge_counts[tgt_t] += 1

    grouped = defaultdict(list)
    for n in nodes:
        grouped[n['topic']].append(n)

    ranked = sorted(
        [
            (topic, tnodes, sum(n['importance'] for n in tnodes) * 10 + edge_counts.get(topic, 0) * 4)
            for topic, tnodes in grouped.items()
        ],
        key=lambda x: (-x[2], x[0]),
    )
    highest = ranked[0][2] if ranked else 1
    top_themes = [
        {
            'key': f'theme:{topic}',
            'label': _TOPIC_LABELS.get(topic, topic),
            'topic': topic,
            'score': max(1, round((score / highest) * 100)),
            'summary': _TOPIC_SUMMARIES.get(topic, ''),
            'nodeKeys': [n['canonicalKey'] for n in sorted(tnodes, key=lambda n: -n['importance'])],
        }
        for topic, tnodes, score in ranked[:4]
    ]

    extracted_graph = {'nodes': nodes, 'edges': edges}
    return extracted_graph, top_themes


def _build_graph_json(extracted_graph, base_graph_json, briefing_date):
    """Merge extracted nodes/edges on top of the base cumulative graph. Returns graph_json dict."""
    now_ts = datetime.now(timezone.utc).isoformat()

    # Index existing nodes by canonicalKey
    existing_nodes = {n['canonicalKey']: n for n in base_graph_json.get('nodes', [])}
    existing_edges = {}
    for e in base_graph_json.get('edges', []):
        key = f"{e['sourceNodeId']}|{e['targetNodeId']}|{e['relationshipType']}|{e['direction']}"
        existing_edges[key] = e

    # Upsert nodes
    for ext_node in extracted_graph.get('nodes', []):
        ck = ext_node['canonicalKey']
        if ck in existing_nodes:
            n = existing_nodes[ck]
            n['lastSeen'] = max(n.get('lastSeen', briefing_date), briefing_date)
            n['mentionCount'] = n.get('mentionCount', 1) + 1
            n['importance'] = max(n.get('importance', 1), ext_node.get('importance', 3))
            n['updatedAt'] = now_ts
        else:
            existing_nodes[ck] = {
                'id': str(uuid.uuid4()),
                'canonicalKey': ck,
                'label': ext_node['label'],
                'nodeType': ext_node['nodeType'],
                'topic': ext_node['topic'],
                'sentiment': ext_node['sentiment'],
                'importance': ext_node['importance'],
                'summary': ext_node['summary'],
                'firstSeen': briefing_date,
                'lastSeen': briefing_date,
                'mentionCount': 1,
                'createdAt': now_ts,
                'updatedAt': now_ts,
                **({'ticker': ext_node['ticker']} if ext_node.get('ticker') else {}),
                **({'assetSymbol': ext_node['assetSymbol']} if ext_node.get('assetSymbol') else {}),
                **({'sourceSystem': ext_node['sourceSystem']} if ext_node.get('sourceSystem') else {}),
            }

    node_id_by_key = {ck: n['id'] for ck, n in existing_nodes.items()}

    # Upsert edges
    for ext_edge in extracted_graph.get('edges', []):
        src_id = node_id_by_key.get(ext_edge['source'])
        tgt_id = node_id_by_key.get(ext_edge['target'])
        if not src_id or not tgt_id or src_id == tgt_id:
            continue
        direction = ext_edge['direction']
        # Canonicalize undirected/bidirectional by sorted key
        if direction != 'directed' and src_id > tgt_id:
            src_id, tgt_id = tgt_id, src_id
        ekey = f"{src_id}|{tgt_id}|{ext_edge['relationshipType']}|{direction}"
        if ekey in existing_edges:
            e = existing_edges[ekey]
            e['strength'] = min(5, max(e.get('strength', 1), ext_edge.get('strength', 1)) + 1)
            e['lastSeen'] = max(e.get('lastSeen', briefing_date), briefing_date)
            e['mentionCount'] = e.get('mentionCount', 1) + 1
            e['updatedAt'] = now_ts
        else:
            existing_edges[ekey] = {
                'id': str(uuid.uuid4()),
                'sourceNodeId': src_id,
                'targetNodeId': tgt_id,
                'relationshipType': ext_edge['relationshipType'],
                'direction': direction,
                'strength': ext_edge.get('strength', 1),
                'confidence': ext_edge.get('confidence', 0.5),
                'timeHorizon': ext_edge.get('timeHorizon', 'unknown'),
                'sentiment': ext_edge.get('sentiment', 'neutral'),
                'summary': ext_edge.get('summary', ''),
                'firstSeen': briefing_date,
                'lastSeen': briefing_date,
                'mentionCount': 1,
                'createdAt': now_ts,
                'updatedAt': now_ts,
                **({'relatedStrategy': ext_edge['relatedStrategy']} if ext_edge.get('relatedStrategy') else {}),
                **({'tradeDirection': ext_edge['tradeDirection']} if ext_edge.get('tradeDirection') else {}),
            }

    return {
        'nodes': list(existing_nodes.values()),
        'edges': list(existing_edges.values()),
    }


def _derive_brief_title(raw_text):
    first_line = next(
        (ln.strip() for ln in raw_text.splitlines() if ln.strip()), ''
    )
    if first_line and len(first_line) <= 96:
        return first_line[:240]
    return 'Morning Intelligence Brief'


def _normalize_brief_sources(raw_sources):
    """Reduce a sources payload to a clean list of short publisher labels.

    Accepts either a list of strings or a single string. The string form may be
    a flat comma list ("CNBC, Reuters") or a multi-line "Sources & Context"
    block where each line is `- Publisher (date) — takeaway — https://url`. We
    keep only the publisher label: split on newlines first, then commas/
    semicolons, strip markdown bullets, and drop everything from the first
    separator (em dash, " - ", or a URL) onward so a node's sourceSystem stamp
    stays a clean attribution, not a wall of prose and links.
    """
    # Build candidate lines. Multi-line input is one source per line (commas
    # there are intra-line prose); a flat single-line string is a comma list.
    lines = []
    if isinstance(raw_sources, str):
        lines = raw_sources.splitlines() if '\n' in raw_sources \
            else re.split(r'[;,]+', raw_sources)
    elif isinstance(raw_sources, (list, tuple)):
        for item in raw_sources:
            text = str(item)
            lines.extend(text.splitlines() if '\n' in text else [text])

    labels = []
    seen = set()
    for line in lines:
        label = line.strip()
        if not label:
            continue
        # Strip leading markdown bullet/heading and surrounding emphasis stars
        label = re.sub(r'^\s*(?:#+|\*+|[-•])\s*', '', label).strip().strip('*').strip()
        # Skip the section header line itself
        if re.match(r'(?i)^sources?\b.*context', label) and len(label) < 40:
            continue
        # Keep only the publisher: cut at the first em/en dash, " - ", or URL
        label = re.split(r'\s+[—–]\s+|\s+-\s+|https?://', label, maxsplit=1)[0]
        # Drop a trailing date parenthetical like "(Jun 17)"
        label = re.sub(r'\s*\([^)]*\)\s*$', '', label)
        label = label.strip().strip('.,;:').strip()
        if not label:
            continue
        label = label[:60]
        key = label.lower()
        if key in seen:
            continue
        seen.add(key)
        labels.append(label)
        if len(labels) >= 12:
            break
    return labels


def _derive_editorial_dek(raw_text):
    """Extract a ~180-char standfirst from the first substantive sentence."""
    for line in raw_text.splitlines():
        line = line.strip()
        # Skip the heading line (starts with "BCS Briefing"), even when the
        # source wrapped it in markdown bold ("**BCS Briefing ...**").
        bare = line.strip('*').strip()
        if not line or bare.startswith('BCS Briefing') or line.startswith('#'):
            continue
        # Strip markdown bold markers
        line = re.sub(r'\*\*[^*]+\*\*:\s*', '', line).strip()
        if len(line) > 30:
            return line[:180].rstrip(' .,') + ('…' if len(line) > 180 else '')
    return ''


def _estimate_read_minutes(raw_text):
    words = len(raw_text.split())
    return max(1, round(words / 200))


def _editorial_title(title, edition):
    """Edition-correct title for the public editorial_briefings row.

    The internal `title` carried through ingest can be the morning brief's
    title reused for continuity (see the post-market `existing_title`
    fallback above) or a stray markdown-bold wrapper from the source text.
    Neither should leak onto the public Briefing Desk: force the
    Pre-Market/Post-Market tag to match `edition` and strip a "**...**" wrap.
    """
    t = (title or '').strip()
    if t.startswith('**') and t.endswith('**') and len(t) > 4:
        t = t[2:-2].strip()
    label = 'Post-Market' if edition == 'postmarket' else 'Pre-Market'
    t = re.sub(r'\(Pre-Market\)|\(Post-Market\)', f'({label})', t, flags=re.IGNORECASE)
    return t[:240]


@app.route('/api/morning-brief/ingest', methods=['POST'])
def morning_brief_ingest():
    """Auto-ingest a morning brief into the Daily Thought Web and editorial_briefings."""
    ingest_key = os.environ.get('MORNING_BRIEF_INGEST_KEY', '')
    if not ingest_key or request.headers.get('X-Api-Key') != ingest_key:
        return jsonify({'error': 'Unauthorized'}), 401

    if not state.supabase:
        return jsonify({'error': 'Supabase not configured'}), 503

    data = request.get_json(silent=True) or {}
    raw_text = (data.get('raw_text') or '').strip()
    if not raw_text:
        return jsonify({'error': 'raw_text is required'}), 400

    briefing_type = (data.get('briefing_type') or 'pre').strip().lower()
    if briefing_type not in ('pre', 'post'):
        return jsonify({'error': "briefing_type must be 'pre' or 'post'"}), 400

    from datetime import date as _date_cls
    today_str = str(_date_cls.today())
    briefing_date = (data.get('briefing_date') or today_str).strip()
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', briefing_date):
        return jsonify({'error': 'briefing_date must be YYYY-MM-DD'}), 400

    # 'pre' → 'morning', 'post' → 'postmarket'
    briefing_type = (data.get('briefing_type') or 'pre').strip().lower()
    edition = 'morning' if briefing_type in ('pre', 'morning') else 'postmarket'

    title = (data.get('title') or _derive_brief_title(raw_text)).strip()[:240]
    sources = _normalize_brief_sources(data.get('sources', []))
    source_system = ', '.join(sources) if sources else 'BCS Briefing'

    try:
        # Look up today's snapshot (+ linked briefing) so a post-market brief can
        # extend it rather than overwrite it.
        today_snapshot = (
            state.supabase.table('daily_snapshots')
            .select('graph_json, briefing_id')
            .eq('snapshot_date', briefing_date)
            .limit(1)
            .execute()
        )
        today_row = today_snapshot.data[0] if today_snapshot.data else None

        if briefing_type == 'post' and today_row:
            # EXTEND today: graph delta merges onto today's existing graph, and
            # the post text is appended under a "Post-Market Update" header.
            base_graph_json = today_row.get('graph_json') or {}
            # Pull the morning brief's text/title to append to and preserve.
            existing_text = ''
            existing_title = ''
            brief_id = today_row.get('briefing_id')
            if brief_id:
                existing_brief = (
                    state.supabase.table('briefings')
                    .select('raw_text, title')
                    .eq('id', brief_id)
                    .limit(1)
                    .execute()
                )
                if existing_brief.data:
                    existing_text = existing_brief.data[0].get('raw_text') or ''
                    existing_title = existing_brief.data[0].get('title') or ''
            # Strip any prior post-market block so re-runs don't stack up.
            lead = existing_text.find(_POST_MARKET_MARKER)
            if lead != -1:
                existing_text = existing_text[:lead].rstrip()
            stored_text = (
                existing_text
                + f"{_POST_MARKET_MARKER} — {briefing_date}**\n"
                + raw_text
            ).strip() if existing_text else raw_text
            if existing_title:
                title = existing_title[:240]
            source_type = 'post_market'
            # Extract only the post delta so today's graph grows, not double-counts.
            extracted_graph, _ = _brief_extract(raw_text, briefing_date, title, source_system)
            # Recompute themes from the full combined text for an up-to-date snapshot.
            _, top_themes = _brief_extract(stored_text, briefing_date, title, source_system)
        else:
            # pre-market (or post with no prior snapshot): merge onto the previous
            # day's cumulative graph — the standard start-of-day snapshot.
            prev_snapshot = (
                state.supabase.table('daily_snapshots')
                .select('graph_json, snapshot_date')
                .lt('snapshot_date', briefing_date)
                .order('snapshot_date', desc=True)
                .limit(1)
                .execute()
            )
            base_graph_json = {}
            if prev_snapshot.data:
                base_graph_json = prev_snapshot.data[0].get('graph_json') or {}
            stored_text = raw_text
            source_type = 'post_market' if briefing_type == 'post' else 'morning_brief'
            extracted_graph, top_themes = _brief_extract(raw_text, briefing_date, title, source_system)

        graph_json = _build_graph_json(extracted_graph, base_graph_json, briefing_date)

        state.supabase.rpc('save_thought_web_snapshot', {
            'p_briefing_date': briefing_date,
            'p_title': title,
            'p_raw_text': stored_text,
            'p_source_type': source_type,
            'p_extracted_graph': extracted_graph,
            'p_graph_json': graph_json,
            'p_top_themes': top_themes,
        }).execute()

        # Dual-write to editorial_briefings so the /briefings page picks it up.
        # Upsert on slug so re-running the same day updates rather than errors.
        slug = f'bcs-{edition}-{briefing_date}'
        state.supabase.table('editorial_briefings').upsert({
            'slug': slug,
            'edition': edition,
            'title': _editorial_title(title, edition),
            'dek': _derive_editorial_dek(raw_text),
            'body': raw_text,
            'tickers': ['AAPL', 'AMZN', 'META', 'NVDA', 'SPY', 'TSLA'],
            'read_minutes': _estimate_read_minutes(raw_text),
            'status': 'published',
            'published_at': f'{briefing_date}T09:00:00+00:00' if edition == 'morning' else f'{briefing_date}T21:35:00+00:00',
        }, on_conflict='slug').execute()

        return jsonify({
            'success': True,
            'briefing_type': briefing_type,
            'snapshot_date': briefing_date,
            'nodes': len(graph_json['nodes']),
            'edges': len(graph_json['edges']),
            'themes': len(top_themes),
        })

    except Exception as exc:
        app.logger.error(f'[bcs-briefing] ingest failed: {exc}')
        return jsonify({'error': str(exc)}), 500
