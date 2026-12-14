/* What founding members say.
   Real quotes only. The section stays hidden until the first permitted
   quote exists in assets/data/founding-reviews.json. No placeholder quotes,
   no sample text, no stars, no aggregate rating, no Review schema.
   Flip-on is a data edit: add one record with quote, name (first name and
   last initial), channel, monthJoined, and permission: true. Records
   without recorded permission never render. */
(function () {
    'use strict';
    var sections = document.querySelectorAll('[data-founding-reviews]');
    if (!sections.length) return;

    function valid(review) {
        return review
            && review.permission === true
            && typeof review.quote === 'string' && review.quote.trim()
            && typeof review.name === 'string' && review.name.trim()
            && typeof review.channel === 'string' && review.channel.trim()
            && typeof review.monthJoined === 'string' && review.monthJoined.trim();
    }

    function card(review) {
        var figure = document.createElement('figure');
        figure.className = 'bcs-review-card';
        var quote = document.createElement('blockquote');
        quote.textContent = review.quote.trim();
        var caption = document.createElement('figcaption');
        var name = document.createElement('span');
        name.className = 'bcs-review-name';
        name.textContent = review.name.trim();
        var meta = document.createElement('span');
        meta.className = 'bcs-review-meta';
        meta.textContent = review.channel.trim() + ' · Joined ' + review.monthJoined.trim();
        caption.append(name, meta);
        figure.append(quote, caption);
        return figure;
    }

    fetch('assets/data/founding-reviews.json', { credentials: 'same-origin' })
        .then(function (res) { return res.ok ? res.json() : []; })
        .then(function (reviews) {
            var real = Array.isArray(reviews) ? reviews.filter(valid) : [];
            if (!real.length) return;
            sections.forEach(function (section) {
                var grid = section.querySelector('[data-founding-reviews-grid]');
                if (!grid) return;
                grid.replaceChildren.apply(grid, real.map(card));
                section.hidden = false;
            });
        })
        .catch(function () { /* No data, no section. Silence is correct. */ });
})();
