// The fine lines form one path per seal.
const petalsByPlan = { single: 8, bundle: 12, oculus: 16 };
document.querySelectorAll('.pr-etch').forEach(svg => {
    const petals = petalsByPlan[svg.closest('[data-plan]').dataset.plan];
    const path = document.createElementNS(svg.namespaceURI, 'path');
    let lines = '';
    for (let j = 0; j < 32; j++) {
        const points = [];
        for (let k = 0; k < 360; k += 2) {
            const a = k * Math.PI / 180;
            const radius = 57 + j * .78 + 15 * Math.sin(petals * a + j * .18);
            points.push((radius * Math.cos(a)).toFixed(1) + ',' + (radius * Math.sin(a)).toFixed(1));
        }
        lines += 'M' + points.join(' ') + 'Z';
    }
    path.setAttribute('d', lines);
    svg.append(path);
});
