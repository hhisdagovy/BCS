/* Think Bank explorer. The renderer bakes the 3D positions and validated graph
   into window.THINK_BANK. This app turns that graph into 3 operator views:
   spatial structure, a readable learning ledger, and an honest health audit. */
(function () {
  const D = window.THINK_BANK;
  const root = document.getElementById('stage');
  const graphStage = document.getElementById('graph-stage');
  const canvas = document.getElementById('c');
  const errEl = document.getElementById('err');
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;

  function fail(message) {
    if (!errEl) return;
    errEl.style.display = 'flex';
    errEl.textContent = 'Think Bank error: ' + message;
  }

  try {
    if (!root || !graphStage || !ctx) return fail('the graph canvas is unavailable');
    if (!D || !Array.isArray(D.nodes) || !D.nodes.length) return fail('no learning data was found');

    const categories = D.categories || [];
    const categoryById = Object.fromEntries(categories.map(category => [category.id, category]));
    const nodes = D.nodes;
    const nodeById = Object.fromEntries(nodes.map(node => [node.id, node]));
    const edges = (D.edges || []).filter(edge => nodeById[edge.from] && nodeById[edge.to]);
    const neighbors = Object.fromEntries(nodes.map(node => [node.id, []]));
    const degrees = Object.fromEntries(nodes.map(node => [node.id, 0]));
    edges.forEach(edge => {
      degrees[edge.from] += 1;
      degrees[edge.to] += 1;
      neighbors[edge.from].push(edge.to);
      neighbors[edge.to].push(edge.from);
    });

    const nameOf = node => node.shortName || node.name || node.id;
    const colorOf = node => (categoryById[node.category] || {}).color || '#b3a17d';
    const tierLabel = tier => ({ 1: 'Always on', 2: 'Triggered', 3: 'Archive' }[tier || 3] || 'Archive');
    const sourceLabel = source => ({
      '/think': 'Operator principle',
      'self-grade': 'Claude self-grade',
      'codex-self-grade': 'Codex self-grade',
      'grok-self-grade': 'Grok self-grade',
      'agent-lesson': 'Agent lesson',
      'operator-signal': 'Operator model',
      'self-grade 2026-06-23': 'Claude self-grade',
      grok: 'Grok lesson',
    }[source] || source || 'Unknown source');

    const relationCopy = {
      supports: { label: 'supports', phrase: 'strengthens' },
      complements: { label: 'complements', phrase: 'works with' },
      'example-of': { label: 'example of', phrase: 'is an example of' },
      'leads-to': { label: 'leads to', phrase: 'leads to' },
      refines: { label: 'refines', phrase: 'sharpens' },
      'relates-to': { label: 'related to', phrase: 'is related to' },
      relates: { label: 'relates', phrase: 'connects to' },
      sibling: { label: 'sibling', phrase: 'sits beside' },
      organizes: { label: 'organizes', phrase: 'groups' },
      'relies-on': { label: 'relies on', phrase: 'depends on' },
      justifies: { label: 'justifies', phrase: 'explains why' },
      contains: { label: 'contains', phrase: 'contains' },
      'superseded-by': { label: 'superseded by', phrase: 'is replaced by' },
    };
    const relationFor = relation => relationCopy[relation] || {
      label: String(relation || 'related').replace(/-/g, ' '),
      phrase: String(relation || 'is related to').replace(/-/g, ' '),
    };

    function connectionSentence(edge, selectedId) {
      const relation = relationFor(edge.rel);
      const other = nodeById[edge.from === selectedId ? edge.to : edge.from];
      if (!other) return relation.label;
      return edge.from === selectedId
        ? `This thought ${relation.phrase} ${nameOf(other)}.`
        : `${nameOf(other)} ${relation.phrase} this thought.`;
    }

    function formatDate(value) {
      if (!value) return 'Not recorded';
      const date = new Date(value + 'T12:00:00');
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    }

    function graphHealth() {
      if (D.health) return D.health;
      const isolatedNodes = nodes.filter(node => degrees[node.id] === 0).length;
      const tierCounts = { 1: 0, 2: 0, 3: 0 };
      nodes.forEach(node => { tierCounts[node.tier || 3] = (tierCounts[node.tier || 3] || 0) + 1; });
      return {
        nodeCount: nodes.length,
        edgeCount: edges.length,
        connectedNodes: nodes.length - isolatedNodes,
        isolatedNodes,
        orphanEdgesSkipped: 0,
        largestComponentCoverage: Math.round(((nodes.length - isolatedNodes) / nodes.length) * 100),
        relationTypes: new Set(edges.map(edge => edge.rel)).size,
        tierCounts,
        tier1Limit: 15,
        fullNamesOver42: nodes.filter(node => String(node.name || '').length > 42).length,
        compactNamesOver42: nodes.filter(node => nameOf(node).length > 42).length,
        normalizedCategoryAliases: 0,
        retiredNodes: 0,
        retiredEdges: 0,
        latestUpdate: nodes.reduce((latest, node) => {
          const date = node.updated || node.created || '';
          return date > latest ? date : latest;
        }, ''),
      };
    }

    const health = graphHealth();
    const latestDate = health.latestUpdate ? new Date(health.latestUpdate + 'T12:00:00') : null;
    const ageDays = latestDate ? Math.max(0, Math.floor((Date.now() - latestDate.getTime()) / 86400000)) : Infinity;
    const learningActive = ageDays <= 14;
    const tier1Count = Number((health.tierCounts || {})[1] || 0);
    const hasCleanup = health.isolatedNodes > 0 || health.orphanEdgesSkipped > 0 || tier1Count > health.tier1Limit;

    document.getElementById('node-count').textContent = health.nodeCount;
    document.getElementById('edge-count').textContent = health.edgeCount;
    document.getElementById('coverage-count').textContent = health.largestComponentCoverage + '%';
    document.getElementById('latest-update').textContent = health.latestUpdate ? formatDate(health.latestUpdate).replace(/, \d{4}$/, '') : 'None';
    const status = document.getElementById('brain-status');
    status.textContent = hasCleanup ? 'Working · cleanup needed' : 'Healthy';
    status.dataset.state = hasCleanup ? 'attention' : 'healthy';

    let activeView = 'map';
    let selected = null;
    let hover = null;
    let focusCategory = null;
    let searchTerm = '';

    function switchView(view) {
      activeView = view;
      document.querySelectorAll('[data-view]').forEach(button => {
        button.setAttribute('aria-selected', String(button.dataset.view === view));
      });
      document.querySelectorAll('.brain-view').forEach(section => {
        section.classList.toggle('is-active', section.id === view + '-view');
      });
      if (view === 'map') requestAnimationFrame(resize);
    }

    document.querySelectorAll('[data-view]').forEach(button => {
      button.addEventListener('click', () => switchView(button.dataset.view));
    });

    const searchInputs = [
      document.getElementById('search'),
      document.getElementById('mobile-search'),
      document.getElementById('ledger-search'),
    ].filter(Boolean);
    const searchResults = document.getElementById('search-results');

    function nodeMatches(node, term = searchTerm) {
      if (!term) return true;
      const haystack = [nameOf(node), node.name, node.learned, node.context, ...(node.tags || [])].join(' ').toLowerCase();
      return haystack.includes(term);
    }

    function setSearch(value, origin) {
      searchTerm = String(value || '').trim().toLowerCase();
      searchInputs.forEach(input => { if (input !== origin) input.value = value; });
      renderSearchResults();
      renderLedger();
    }

    searchInputs.forEach(input => {
      input.addEventListener('input', () => setSearch(input.value, input));
      input.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || !searchTerm) return;
        const match = nodes.find(node => nodeMatches(node));
        if (match) select(match, true);
      });
    });

    function renderSearchResults() {
      searchResults.innerHTML = '';
      if (!searchTerm) return searchResults.classList.remove('has-results');
      const matches = nodes.filter(node => nodeMatches(node)).slice(0, 6);
      matches.forEach(node => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'result-button';
        const title = document.createElement('strong');
        title.textContent = nameOf(node);
        const meta = document.createElement('span');
        meta.textContent = ((categoryById[node.category] || {}).name || node.category) + ' · ' + degrees[node.id] + ' links';
        button.append(title, meta);
        button.addEventListener('click', () => select(node, true));
        searchResults.appendChild(button);
      });
      searchResults.classList.toggle('has-results', matches.length > 0);
    }

    const categoryList = document.getElementById('category-list');
    const mobileCategory = document.getElementById('category-mobile');
    const visibleCategories = categories.filter(category => nodes.some(node => node.category === category.id));

    function makeCategoryButton(category, count) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'category-button';
      button.dataset.category = category ? category.id : '';
      button.setAttribute('aria-pressed', String(!category));
      const dot = document.createElement('span');
      dot.className = 'category-dot';
      dot.style.background = category ? category.color : '#8a929d';
      const label = document.createElement('span');
      label.textContent = category ? category.name : 'All knowledge';
      const total = document.createElement('span');
      total.className = 'category-count';
      total.textContent = count;
      button.append(dot, label, total);
      button.addEventListener('click', () => setFocusCategory(category ? category.id : null));
      return button;
    }

    categoryList.appendChild(makeCategoryButton(null, nodes.length));
    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = 'All knowledge';
    mobileCategory.appendChild(allOption);
    visibleCategories.forEach(category => {
      const count = nodes.filter(node => node.category === category.id).length;
      categoryList.appendChild(makeCategoryButton(category, count));
      const option = document.createElement('option');
      option.value = category.id;
      option.textContent = category.name + ' (' + count + ')';
      mobileCategory.appendChild(option);
    });
    mobileCategory.addEventListener('change', () => setFocusCategory(mobileCategory.value || null));

    function setFocusCategory(categoryId) {
      focusCategory = categoryId;
      mobileCategory.value = categoryId || '';
      categoryList.querySelectorAll('.category-button').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.category === (categoryId || '')));
      });
      renderLedger();
      if (selected && categoryId && selected.category !== categoryId) deselect();
    }

    function visibleForFilters(node) {
      if (focusCategory) {
        const directCategory = node.category === focusCategory;
        const linkedCategory = neighbors[node.id].some(id => nodeById[id] && nodeById[id].category === focusCategory);
        if (!directCategory && !linkedCategory) return false;
      }
      if (searchTerm) {
        const directSearch = nodeMatches(node);
        const linkedSearch = neighbors[node.id].some(id => nodeById[id] && nodeMatches(nodeById[id]));
        if (!directSearch && !linkedSearch) return false;
      }
      return true;
    }

    function renderLedger() {
      const list = document.getElementById('ledger-list');
      const filtered = nodes
        .filter(node => (!focusCategory || node.category === focusCategory) && nodeMatches(node))
        .sort((a, b) => String(b.updated || b.created || '').localeCompare(String(a.updated || a.created || '')) || nameOf(a).localeCompare(nameOf(b)));
      list.innerHTML = '';
      document.getElementById('ledger-count').textContent = filtered.length + ' thoughts';
      if (!filtered.length) {
        const empty = document.createElement('p');
        empty.className = 'no-results';
        empty.textContent = 'No thoughts match this search.';
        list.appendChild(empty);
        return;
      }
      filtered.forEach(node => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'ledger-row';

        const identity = document.createElement('span');
        const title = document.createElement('strong');
        title.className = 'ledger-name';
        title.textContent = nameOf(node);
        const category = document.createElement('span');
        category.className = 'ledger-category';
        const dot = document.createElement('span');
        dot.className = 'category-dot';
        dot.style.background = colorOf(node);
        const categoryText = document.createElement('span');
        categoryText.textContent = (categoryById[node.category] || {}).name || node.category;
        category.append(dot, categoryText);
        identity.append(title, category);

        const learned = document.createElement('p');
        learned.className = 'ledger-learned';
        learned.textContent = node.learned || 'No lesson recorded.';

        const facts = document.createElement('span');
        facts.className = 'ledger-facts';
        [formatDate(node.updated || node.created), sourceLabel(node.source), tierLabel(node.tier), degrees[node.id] + ' links'].forEach(value => {
          const fact = document.createElement('strong');
          fact.textContent = value;
          facts.appendChild(fact);
        });
        row.append(identity, learned, facts);
        row.addEventListener('click', () => select(node, true));
        list.appendChild(row);
      });
    }

    function renderHealth() {
      document.getElementById('health-title').textContent = learningActive
        ? (hasCleanup ? 'The learning loop is active. The graph has cleanup debt.' : 'The learning loop is active and organized.')
        : 'The graph loads, but recent learning activity is stale.';
      document.getElementById('health-description').textContent = hasCleanup
        ? 'New lessons are being captured and injected into agent context. Disconnected thoughts, skipped source links, or priority overflow still need attention.'
        : 'New lessons are captured, linked, validated, and injected into agent context without structural warnings.';
      document.getElementById('health-coverage').textContent = health.largestComponentCoverage + '%';
      document.getElementById('health-isolated').textContent = health.isolatedNodes;
      document.getElementById('health-latest').textContent = health.latestUpdate ? formatDate(health.latestUpdate).replace(/, \d{4}$/, '') : 'None';

      const audit = document.getElementById('health-audit');
      const checks = [
        ['Validated graph', `${health.nodeCount} nodes · ${health.edgeCount} links`],
        ['Relationship vocabulary', `${health.relationTypes} normalized types`],
        ['Disconnected thoughts', `${health.isolatedNodes} need links`, health.isolatedNodes > 0],
        ['Source links', health.orphanEdgesSkipped > 0
          ? `${health.orphanEdgesSkipped} unresolved · ${health.retiredEdges || 0} retired`
          : `0 unresolved · ${health.retiredEdges || 0} retired`, health.orphanEdgesSkipped > 0],
        ['Thought archive', `${health.retiredNodes || 0} superseded captures retained in source history`],
        ['Always-on context', `${tier1Count} of ${health.tier1Limit} rule slots`, tier1Count > health.tier1Limit],
        ['Title compression', `${health.fullNamesOver42} long captures → ${health.compactNamesOver42} long labels`, health.compactNamesOver42 > 0],
        ['Category normalization', `${health.normalizedCategoryAliases || 0} aliases cleaned during build`],
      ];
      audit.innerHTML = '';
      checks.forEach(([label, value, attention]) => {
        const row = document.createElement('div');
        row.className = 'audit-row';
        const key = document.createElement('strong');
        key.textContent = label;
        const result = document.createElement('span');
        result.textContent = value;
        if (attention) result.className = 'attention';
        row.append(key, result);
        audit.appendChild(row);
      });

      const relationBody = document.getElementById('relation-body');
      relationBody.innerHTML = '';
      [...new Set(edges.map(edge => edge.rel))].sort().forEach(relation => {
        const row = document.createElement('tr');
        const name = document.createElement('td');
        const meaning = document.createElement('td');
        const copy = relationFor(relation);
        name.textContent = copy.label;
        meaning.textContent = `A ${copy.phrase} B. The arrow runs from A to B.`;
        row.append(name, meaning);
        relationBody.appendChild(row);
      });

      const cleanup = document.getElementById('cleanup-list');
      const isolated = nodes.filter(node => degrees[node.id] === 0).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      cleanup.innerHTML = '';
      isolated.slice(0, 12).forEach(node => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cleanup-button';
        const title = document.createElement('span');
        title.textContent = nameOf(node);
        const meta = document.createElement('small');
        meta.textContent = (categoryById[node.category] || {}).name || node.category;
        button.append(title, meta);
        button.addEventListener('click', () => select(node, true));
        cleanup.appendChild(button);
      });
      document.getElementById('cleanup-count').textContent = isolated.length + ' total';
    }

    const panel = document.getElementById('thought-panel');
    const mapNote = document.getElementById('map-note');

    function renderConnectionList(containerId, selectedNode, selectedEdges) {
      const container = document.getElementById(containerId);
      container.innerHTML = '';
      if (!selectedEdges.length) {
        const empty = document.createElement('span');
        empty.className = 'empty-links';
        empty.textContent = 'No connections in this direction.';
        container.appendChild(empty);
        return;
      }
      selectedEdges.forEach(edge => {
        const other = nodeById[edge.from === selectedNode.id ? edge.to : edge.from];
        if (!other) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'connection-button';
        const title = document.createElement('strong');
        title.textContent = nameOf(other);
        const meaning = document.createElement('span');
        meaning.textContent = connectionSentence(edge, selectedNode.id);
        button.append(title, meaning);
        button.addEventListener('click', () => select(other));
        container.appendChild(button);
      });
    }

    function select(node, revealMap) {
      selected = node;
      hover = null;
      autoOrbit = false;
      velocityX = 0;
      velocityY = 0;
      document.getElementById('orbit').setAttribute('aria-pressed', 'false');
      cameraTarget = {
        rx: clampX(Math.atan2(node.y, Math.hypot(node.x, node.z))),
        ry: -Math.atan2(node.x, node.z),
        zoom: Math.max(zoom, 1.4),
      };

      const category = categoryById[node.category] || {};
      document.getElementById('panel-category-dot').style.background = colorOf(node);
      document.getElementById('panel-category').textContent = category.name || node.category;
      document.getElementById('panel-name').textContent = nameOf(node);
      document.getElementById('panel-learned').textContent = node.learned || 'No lesson recorded.';
      document.getElementById('panel-context').textContent = node.context || 'No source context recorded.';
      document.getElementById('panel-source').textContent = sourceLabel(node.source);
      document.getElementById('panel-tier').textContent = tierLabel(node.tier);
      document.getElementById('panel-date').textContent = formatDate(node.updated || node.created);

      const inbound = edges.filter(edge => edge.to === node.id);
      const outbound = edges.filter(edge => edge.from === node.id);
      renderConnectionList('inbound-links', node, inbound);
      renderConnectionList('outbound-links', node, outbound);
      panel.classList.add('has-selection');
      mapNote.textContent = `Tracing ${nameOf(node)} · ${inbound.length + outbound.length} direct connections`;
      if (revealMap) switchView('map');
    }

    function deselect() {
      selected = null;
      cameraTarget = null;
      panel.classList.remove('has-selection');
      mapNote.textContent = 'Select a node to trace what shaped it and what it changes.';
    }

    document.getElementById('panel-close').addEventListener('click', deselect);

    renderLedger();
    renderHealth();

    let width = 0;
    let height = 0;
    let dpr = 1;
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = graphStage.clientWidth || window.innerWidth;
      height = graphStage.clientHeight || window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);
    resize();

    let rotationX = 0.32;
    let rotationY = 0.45;
    let zoom = 1;
    let autoOrbit = false;
    let velocityX = 0;
    let velocityY = 0;
    let cameraTarget = null;
    let projected = {};
    let dragging = false;
    let lastPointer = null;
    let movement = 0;
    let pinchDistance = 0;
    const FOV = 1700;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clampX = value => Math.max(-1.4, Math.min(1.4, value));
    const radius = node => 6.5 + Math.min(degrees[node.id], 7) * 1.45;

    function project(node) {
      const cosY = Math.cos(rotationY);
      const sinY = Math.sin(rotationY);
      const x1 = node.x * cosY - node.z * sinY;
      const z1 = node.x * sinY + node.z * cosY;
      const cosX = Math.cos(rotationX);
      const sinX = Math.sin(rotationX);
      const y1 = node.y * cosX - z1 * sinX;
      const z2 = node.y * sinX + z1 * cosX;
      const perspective = FOV / (FOV + z2);
      return {
        x: width / 2 + x1 * perspective * zoom,
        y: height / 2 + y1 * perspective * zoom,
        scale: perspective * zoom,
        z: z2,
      };
    }

    function drawArrowhead(from, to) {
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const size = 6;
      const x = to.x - Math.cos(angle) * 10;
      const y = to.y - Math.sin(angle) * 10;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(angle - Math.PI / 6) * size, y - Math.sin(angle - Math.PI / 6) * size);
      ctx.lineTo(x - Math.cos(angle + Math.PI / 6) * size, y - Math.sin(angle + Math.PI / 6) * size);
      ctx.closePath();
      ctx.fillStyle = 'rgba(226,207,181,0.92)';
      ctx.fill();
    }

    function drawRelationshipLabel(from, to, edge, labelBoxes) {
      const relation = edge.rel;
      const label = relationFor(relation).label;
      const selectedIsFrom = selected && edge.from === selected.id;
      const position = selectedIsFrom ? 0.68 : 0.32;
      const x = from.x + (to.x - from.x) * position;
      const baseY = from.y + (to.y - from.y) * position;
      ctx.font = '600 10px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif';
      const textWidth = ctx.measureText(label).width;
      const offsets = [0, -15, 15, -30, 30];
      let y = baseY;
      for (const offset of offsets) {
        const candidate = { left: x - textWidth / 2 - 5, right: x + textWidth / 2 + 5, top: baseY + offset - 8, bottom: baseY + offset + 8 };
        if (!labelBoxes.some(other => candidate.left < other.right && candidate.right > other.left && candidate.top < other.bottom && candidate.bottom > other.top)) {
          y = baseY + offset;
          labelBoxes.push(candidate);
          break;
        }
      }
      ctx.fillStyle = 'rgba(8,11,15,0.92)';
      ctx.fillRect(x - textWidth / 2 - 5, y - 8, textWidth + 10, 16);
      ctx.fillStyle = 'rgba(226,207,181,0.9)';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y + 3);
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      projected = {};
      nodes.forEach(node => { projected[node.id] = project(node); });

      const edgeLabelBoxes = [];
      edges.forEach(edge => {
        const fromNode = nodeById[edge.from];
        const toNode = nodeById[edge.to];
        if (!visibleForFilters(fromNode) || !visibleForFilters(toNode)) return;
        const from = projected[edge.from];
        const to = projected[edge.to];
        const active = selected && (edge.from === selected.id || edge.to === selected.id);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = active ? 'rgba(226,207,181,0.82)' : selected ? 'rgba(179,161,125,0.025)' : 'rgba(179,161,125,0.11)';
        ctx.lineWidth = active ? 1.5 : 0.7;
        ctx.stroke();
        if (active) {
          drawArrowhead(from, to);
          drawRelationshipLabel(from, to, edge, edgeLabelBoxes);
        }
      });

      const ordered = nodes.filter(visibleForFilters).slice().sort((a, b) => projected[b.id].z - projected[a.id].z);
      const restLabelIds = new Set(ordered
        .filter(node => degrees[node.id] >= 2)
        .sort((a, b) => projected[b.id].scale - projected[a.id].scale || degrees[b.id] - degrees[a.id])
        .slice(0, 7)
        .map(node => node.id));
      const linkedLabelIds = new Set(selected
        ? neighbors[selected.id].slice().sort((a, b) => degrees[b] - degrees[a]).slice(0, 8)
        : []);
      const labelBoxes = [];
      ordered.forEach(node => {
        const point = projected[node.id];
        const nodeRadius = Math.max(2.5, radius(node) * point.scale);
        const isSelected = selected === node;
        const isHover = hover === node;
        const linked = selected && neighbors[selected.id].includes(node.id);
        const directCategory = !focusCategory || node.category === focusCategory;
        const directSearch = !searchTerm || nodeMatches(node);
        const dim = selected && !isSelected && !linked ? 0.055 : (!directCategory || !directSearch) ? 0.3 : 1;
        const depth = Math.max(0.3, Math.min(1, point.scale));

        ctx.globalAlpha = dim * depth;
        ctx.beginPath();
        ctx.arc(point.x, point.y, nodeRadius, 0, Math.PI * 2);
        ctx.fillStyle = colorOf(node);
        ctx.fill();
        if (isSelected || isHover) {
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.stroke();
        }

        const emphasize = isSelected || isHover || linked;
        const showLabel = isSelected || isHover || linkedLabelIds.has(node.id) || (!selected && restLabelIds.has(node.id));
        if (showLabel) {
          const text = nameOf(node);
          ctx.globalAlpha = dim;
          ctx.fillStyle = emphasize ? 'rgba(255,255,255,0.97)' : 'rgba(255,255,255,0.62)';
          ctx.font = (isSelected ? '700 ' : '600 ') + Math.max(10, Math.round(11 * Math.min(1.12, point.scale))) + 'px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif';
          ctx.textAlign = 'center';
          const measured = Math.min(190, ctx.measureText(text).width);
          const half = measured / 2 + 8;
          const labelX = Math.max(half, Math.min(width - half, point.x));
          const box = { left: labelX - half, right: labelX + half, top: point.y + nodeRadius + 1, bottom: point.y + nodeRadius + 16 };
          const collides = labelBoxes.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
          if (collides && !isSelected && !isHover) {
            ctx.globalAlpha = 1;
            return;
          }
          labelBoxes.push(box);
          ctx.shadowColor = 'rgba(0,0,0,0.9)';
          ctx.shadowBlur = 5;
          ctx.fillText(text, labelX, point.y + nodeRadius + 13, 190);
          ctx.shadowBlur = 0;
        }
        ctx.globalAlpha = 1;
      });
    }

    function loop() {
      if (activeView === 'map') {
        if (cameraTarget) {
          rotationX += (cameraTarget.rx - rotationX) * 0.1;
          rotationY += (cameraTarget.ry - rotationY) * 0.1;
          zoom += (cameraTarget.zoom - zoom) * 0.1;
          if (Math.abs(cameraTarget.rx - rotationX) < 0.002 && Math.abs(cameraTarget.ry - rotationY) < 0.002 && Math.abs(cameraTarget.zoom - zoom) < 0.01) cameraTarget = null;
        } else if (!dragging && (Math.abs(velocityX) > 0.0002 || Math.abs(velocityY) > 0.0002)) {
          rotationY += velocityY;
          rotationX = clampX(rotationX + velocityX);
          velocityX *= 0.92;
          velocityY *= 0.92;
        } else if (autoOrbit && !reduceMotion) {
          rotationY += 0.0015;
        }
        draw();
      }
      requestAnimationFrame(loop);
    }
    loop();

    function pick(x, y) {
      let best = null;
      let nearestZ = Infinity;
      nodes.forEach(node => {
        if (!visibleForFilters(node)) return;
        const point = projected[node.id];
        if (!point) return;
        const hitRadius = Math.max(9, radius(node) * point.scale + 6);
        if ((x - point.x) ** 2 + (y - point.y) ** 2 <= hitRadius ** 2 && point.z < nearestZ) {
          best = node;
          nearestZ = point.z;
        }
      });
      return best;
    }

    function relativePoint(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }

    function pointerDown(x, y) {
      dragging = true;
      lastPointer = { x, y };
      movement = 0;
      autoOrbit = false;
      document.getElementById('orbit').setAttribute('aria-pressed', 'false');
      cameraTarget = null;
      velocityX = 0;
      velocityY = 0;
    }

    function pointerMove(x, y) {
      if (!dragging) {
        hover = pick(x, y);
        canvas.style.cursor = hover ? 'pointer' : 'grab';
        return;
      }
      const dx = x - lastPointer.x;
      const dy = y - lastPointer.y;
      movement += Math.abs(dx) + Math.abs(dy);
      velocityY = dx * 0.005;
      velocityX = dy * 0.005;
      rotationY += velocityY;
      rotationX = clampX(rotationX + velocityX);
      lastPointer = { x, y };
    }

    function pointerUp(x, y) {
      if (dragging && movement < 6) {
        const node = pick(x, y);
        if (node) select(node);
        else deselect();
      }
      dragging = false;
    }

    canvas.addEventListener('mousedown', event => {
      const point = relativePoint(event.clientX, event.clientY);
      pointerDown(point.x, point.y);
    });
    window.addEventListener('mousemove', event => {
      const point = relativePoint(event.clientX, event.clientY);
      pointerMove(point.x, point.y);
    });
    window.addEventListener('mouseup', event => {
      const point = relativePoint(event.clientX, event.clientY);
      pointerUp(point.x, point.y);
    });
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      zoom *= event.deltaY < 0 ? 1.1 : 0.9;
      zoom = Math.max(0.35, Math.min(4, zoom));
    }, { passive: false });

    canvas.addEventListener('touchstart', event => {
      event.preventDefault();
      if (event.touches.length === 2) {
        pinchDistance = Math.hypot(event.touches[0].clientX - event.touches[1].clientX, event.touches[0].clientY - event.touches[1].clientY);
        dragging = false;
      } else {
        const point = relativePoint(event.touches[0].clientX, event.touches[0].clientY);
        pointerDown(point.x, point.y);
      }
    }, { passive: false });
    canvas.addEventListener('touchmove', event => {
      event.preventDefault();
      if (event.touches.length === 2 && pinchDistance) {
        const distance = Math.hypot(event.touches[0].clientX - event.touches[1].clientX, event.touches[0].clientY - event.touches[1].clientY);
        zoom *= distance / pinchDistance;
        zoom = Math.max(0.35, Math.min(4, zoom));
        pinchDistance = distance;
      } else {
        const point = relativePoint(event.touches[0].clientX, event.touches[0].clientY);
        pointerMove(point.x, point.y);
      }
    }, { passive: false });
    canvas.addEventListener('touchend', event => {
      if (event.touches.length === 0 && event.changedTouches[0]) {
        const point = relativePoint(event.changedTouches[0].clientX, event.changedTouches[0].clientY);
        pointerUp(point.x, point.y);
        pinchDistance = 0;
      }
    }, { passive: false });

    document.getElementById('orbit').addEventListener('click', event => {
      autoOrbit = !autoOrbit;
      event.currentTarget.setAttribute('aria-pressed', String(autoOrbit));
    });
    document.getElementById('reset').addEventListener('click', () => {
      rotationX = 0.32;
      rotationY = 0.45;
      zoom = 1;
      velocityX = 0;
      velocityY = 0;
      cameraTarget = null;
      autoOrbit = false;
      document.getElementById('orbit').setAttribute('aria-pressed', 'false');
      setFocusCategory(null);
      searchInputs.forEach(input => { input.value = ''; });
      setSearch('', null);
      deselect();
    });
  } catch (error) {
    fail(error && error.message ? error.message : String(error));
  }
})();
