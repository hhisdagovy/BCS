// Review controls exist only on explicit variant URLs. Keep the original
// chart, form and table mounted while switching between layouts.
export function preview(initial) {
    const sim = document.getElementById('risk-simulator');
    const section = sim || document.getElementById('compare');
    const host = sim ? sim.querySelector('.idx-sim-inner') : section;
    const switcher = document.createElement('div');
    switcher.className = 'layout-choice';
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', 'Preview layouts');
    host.prepend(switcher);
    const options = ['a', 'b', 'c'];
    const buttons = options.map((value, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = value.toUpperCase();
        button.title = ['Exchange', 'Ledger', 'Observatory'][i];
        button.addEventListener('click', () => {
            apply(value);
            const url = new URL(location.href);
            url.searchParams.set('variant', value);
            history.replaceState(history.state, '', url);
        });
        switcher.append(button);
        return button;
    });
    function apply(value) {
        section.dataset.layout = value;
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', options[i] === value));
    }
    if (sim) {
        const title = sim.querySelector('.idx-sim-title');
        title.classList.remove('botanical-glass', 'glass-pill');
        title.innerHTML = 'Equity curve <em>simulator.</em>';
    } else {
        const table = section.querySelector('table');
        table.after(makeLedger(table));
        const pairs = document.createElement('div');
        pairs.className = 'compare-pairs';
        pairs.setAttribute('role', 'group');
        pairs.setAttribute('aria-label', 'Compare two memberships');
        const plans = [...section.querySelectorAll('.pr-compare-plan')].map(el => el.textContent);
        const choices = [[0, 1], [1, 2], [0, 2]].map(([left, right]) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = plans[left] + ' / ' + plans[right];
            button.addEventListener('click', () => {
                section.dataset.exclude = 3 - left - right + 2;
                choices.forEach(b => b.setAttribute('aria-pressed', b === button));
            });
            pairs.append(button);
            return button;
        });
        section.querySelector('table').before(pairs);
        choices[1].click();
    }
    apply(initial);
}

// Read the existing headers and feature rows so a plan update reaches every view.
function makeLedger(table) {
    const ledger = document.createElement('div');
    ledger.className = 'plan-ledger';
    const heading = document.createElement('div');
    heading.className = 'ledger-heading';
    heading.textContent = 'Lifetime access';
    ledger.append(heading);
    const rows = Array.from(table.tBodies[0].rows);
    for (const header of table.querySelectorAll('thead a')) {
        const index = header.closest('th').cellIndex;
        const entry = document.createElement('div');
        entry.className = 'plan-entry';
        const link = document.createElement('a');
        link.href = header.href;
        const name = document.createElement('strong');
        name.textContent = header.querySelector('.pr-compare-plan').textContent;
        const price = document.createElement('span');
        price.textContent = header.querySelector('small').textContent + ' ↗';
        link.append(name, price);
        const value = row => row.cells[index].textContent;
        const features = document.createElement('p');
        const count = value(rows[0]);
        const books = value(rows[1]);
        const coverage = count + (count === '1' ? ' engine' : ' engines') +
            ' · ' + books + (books === '1' ? ' playbook' : ' playbooks');
        const extras = rows.slice(2, 5).filter(row =>
            row.cells[index].querySelector('[aria-label="Included"]')
        ).map(row => row.cells[0].textContent);
        features.append(coverage, document.createElement('br'),
            extras.length ? extras.join(' · ') : 'Standard member tools');
        const rates = document.createElement('dl');
        for (const row of rows.slice(5)) {
            const term = document.createElement('dt');
            const amount = document.createElement('dd');
            term.textContent = row.cells[0].textContent;
            amount.textContent = value(row);
            rates.append(term, amount);
        }
        entry.append(link, features, rates);
        ledger.append(entry);
    }
    return ledger;
}
