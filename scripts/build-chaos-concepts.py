"""Build a review-only homepage. The production index is never modified."""
from pathlib import Path
root = Path(__file__).resolve().parent.parent
page = (root / 'index.html').read_text()
page = page.replace('<head>', '<head>\n<meta name="robots" content="noindex,nofollow">', 1)
page = page.replace('</head>', '<link rel="stylesheet" href="assets/css/previews/chaos-concepts.css">\n</head>', 1)
page = page.replace('</body>', '<script src="assets/js/previews/chaos-concepts.js"></script>\n</body>', 1)
(root / 'chaos-concepts.html').write_text(page)
refined = page.replace('assets/js/previews/chaos-concepts.js', 'assets/js/previews/avalanche-refined.js')
refined = refined.replace('</head>', '<link rel="stylesheet" href="assets/css/previews/avalanche-refined.css">\n</head>', 1)
(root / 'avalanche-refined.html').write_text(refined)
print('Built review-only chaos-concepts.html; index.html unchanged.')
