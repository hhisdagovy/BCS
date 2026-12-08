import assert from 'node:assert/strict';
import test from 'node:test';
import { captureSignalSource, normalizeSignalId, signalHistoryHref } from '../assets/js/pages/trade-desk-signal-source.mjs';

const id = '10000000-0000-4000-8000-000000000001';
const now = new Date('2026-12-05T13:00:00Z');
const original = {
    id, stock:'SPY', timestamp:'2026-12-04T15:00:00Z',
    contractType:'Put', strike:'601.5', expiration:'2026-12-04',
    price:602, playEntry:601, playTp1:'599', playTp3:595, playStop:605,
    premium:8, entryPremiumReal:'2.40'
};

test('signal reference is a distinct snapshot with separate underlying and premium values', () => {
    const row = {...original};
    const result = captureSignalSource(row, now);
    row.playTp1 = 123;
    assert.deepEqual(result, {
        version:1, id, ticker:'SPY', issuedAt:'2026-12-04T15:00:00.000Z',
        capturedAt:'2026-12-05T13:00:00.000Z', optionType:'Put',
        strike:601.5, expiration:'2026-12-04',
        underlyingEntry:601, underlyingTargets:[599,null,595], underlyingStop:605,
        recordedEntryPremium:2.4
    });
    assert.equal(captureSignalSource({...row, entryPremiumReal:null}, now).recordedEntryPremium, null);
});

test('source URLs accept only valid IDs and never carry quotes or member data', () => {
    assert.equal(signalHistoryHref(id), '/trade-desk.html?historySignal=' + id + '#history');
    assert.equal(normalizeSignalId(id.toUpperCase()), id);
    for (const bad of ['../../', 'not-a-uuid', '1', null]) assert.equal(signalHistoryHref(bad), null);
    for (const bad of [{...original,id:'wrong'}, {...original,timestamp:''}, {...original,contractType:'invalid'}]) {
        assert.equal(captureSignalSource(bad, now), null);
    }
});
