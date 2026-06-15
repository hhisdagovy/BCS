"""The cognitive controller.

This is the layer that sits *above* the existing specialized agents. It does
not do the work itself. It reads a request and runs the routing pipeline:

    request
      -> intent detection
      -> memory lookup
      -> agent selection
      -> risk check
      -> approval gate
      -> dispatch plan (mock)
      -> result + reflection logging

Every stage writes to the shared TaskState and appends to its trace.
"""

from __future__ import annotations

from . import agent_registry, approval_rules, dispatcher, logger, memory, risk_rules
from .state import TaskState

# Keyword signals per intent. First intent with a hit wins; order matters,
# so the more specific / higher-stakes intents are checked before generic ones.
_INTENT_RULES = [
    ("debug_alert", [
        "debug", "broken", "not firing", "did not fire", "didn't fire",
        "alert failed", "error", "bug", "stuck", "missed alert", "no alert",
        "isn't sending", "not sending", "misfire",
    ]),
    ("edit_website", [
        "website", "page", "html", "css", "landing", "copy on", "hero",
        "deploy", "frontend", "ui", "button", "section", "publish",
    ]),
    ("update_crm", [
        "crm", "member record", "customer", "lead", "contact", "subscriber",
        "update record", "member profile",
    ]),
    ("sales_task", [
        "sale", "sales", "outreach", "pricing", "demo", "follow up",
        "upsell", "prospect", "convert", "pipeline",
    ]),
    ("review_performance", [
        "performance", "how did", "review", "win rate", "results", "p&l",
        "pnl", "track record", "stats", "last week", "returns",
    ]),
    ("research_task", [
        "research", "investigate", "analyze", "market", "competitor",
        "background", "news", "look into", "compare", "summarize",
    ]),
]


def detect_intent(request: str) -> str:
    """Classify the request into one of the rough Stage 1 intents."""
    text = request.lower()
    for intent, keywords in _INTENT_RULES:
        if any(kw in text for kw in keywords):
            return intent
    return "unknown"


class Controller:
    """Runs the routing pipeline for a single request."""

    def __init__(self, debug: bool = False):
        self.debug = debug
        self.agents = agent_registry.load_registry()

    def handle(self, request: str) -> TaskState:
        state = TaskState(request=request.strip())
        state.trace("input", f"received request: {state.request!r}")

        self._detect_intent(state)
        self._memory_lookup(state)
        self._select_agent(state)
        self._risk_check(state)
        self._approval_gate(state)
        self._dispatch(state)
        self._reflect_and_log(state)

        if self.debug:
            logger.print_trace(state)

        return state

    # --- pipeline stages -------------------------------------------------

    def _detect_intent(self, state: TaskState) -> None:
        state.intent = detect_intent(state.request)
        state.trace("intent", f"classified as '{state.intent}'")

    def _memory_lookup(self, state: TaskState) -> None:
        hit = memory.lookup(state.request, state.intent)
        if hit:
            state.trace("memory", f"recalled prior task: {hit.get('note')}")
            # Only adopt context from memory when the recalled task shares this
            # intent. A mere keyword overlap is too weak to borrow context from
            # (it caused unrelated context to bleed across task types).
            if hit.get("intent") == state.intent:
                for ctx in hit.get("required_context", []):
                    if ctx not in state.required_context:
                        state.required_context.append(ctx)
        else:
            state.trace("memory", "no relevant prior task found")

    def _select_agent(self, state: TaskState) -> None:
        agent = agent_registry.select_agent(
            state.request, state.intent, self.agents)
        if agent:
            # Emit the canonical slug so the controller, Codex's fix-plan, and
            # the DB agent_registry all refer to the agent the same way.
            canonical = agent.get("canonical_slug", agent["name"])
            state.selected_agent = canonical
            for ctx in agent_registry.context_for(agent["name"]):
                if ctx not in state.required_context:
                    state.required_context.append(ctx)
            label = canonical if canonical == agent["name"] \
                else f"{agent['name']} -> {canonical}"
            state.trace(
                "select", f"chose {label} "
                f"(context: {', '.join(state.required_context) or 'none'})")
        else:
            state.trace("select", "no agent matched the request")

    def _risk_check(self, state: TaskState) -> None:
        category, level = risk_rules.classify_risk(state.request, state.intent)
        state.risk_level = level
        state.trace("risk", f"category '{category}' -> {level} risk")

    def _approval_gate(self, state: TaskState) -> None:
        agent = agent_registry.get_agent(state.selected_agent, self.agents) \
            if state.selected_agent else None
        # Re-derive the category (deterministic) so the gate can act on it
        # without adding a non-spec field to TaskState.
        category, _ = risk_rules.classify_risk(state.request, state.intent)
        required, reason = approval_rules.evaluate(
            state.request, state.risk_level, category, agent)
        state.approval_required = required
        state.approval_reason = reason
        if required:
            state.trace("approval", f"APPROVAL REQUIRED — {reason}")
        else:
            state.trace("approval", "no approval needed")

    def _dispatch(self, state: TaskState) -> None:
        dispatcher.dispatch(state)

    def _reflect_and_log(self, state: TaskState) -> None:
        state.reflection = logger.build_reflection(state)
        state.trace("reflect", state.reflection)
        logger.write_reflection(state)
        memory.remember(state.to_dict())
        state.trace("log", "wrote reflection_log.json + memory_log.json")
