import type { SQLiteDatabase } from 'expo-sqlite';
import { ActivityService } from '../../../services/sync/ActivityService';
import { apiRequest } from '../../../services/api/client';
import { Storage } from '../../../services/storage/Storage';

jest.mock('../../../services/api/client', () => ({
    apiRequest: jest.fn(), readJson: async (r: { json: () => Promise<unknown> }) => r.json(),
}));
jest.mock('../../../services/storage/Storage', () => ({ Storage: { get: jest.fn(), set: jest.fn() } }));
jest.mock('../../../utils/formatters', () => ({ uuid: () => 'device-1' }));

const event = { id: 'scan-1', warehouse: 2, scanned_at: '2026-11-30T08:00:00Z' };
const runAsync = jest.fn();
const db = {
    runAsync, getAllAsync: jest.fn(), getFirstAsync: jest.fn(),
    withTransactionAsync: async (fn: () => Promise<void>) => fn(),
} as unknown as SQLiteDatabase;
beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(Storage.get).mockResolvedValue('device-1');
    jest.mocked(db.getAllAsync).mockResolvedValue([event]);
    jest.mocked(db.getFirstAsync).mockResolvedValue({ n: 2 });
});
it('reports real queue counts and removes only acknowledged scans', async () => {
    jest.mocked(apiRequest).mockResolvedValue({ ok: true, json: async () => ({ accepted: ['scan-1'] }) } as Response);
    await ActivityService.report(db, 'http://server/api', 'jwt', 7, 2);
    expect(apiRequest).toHaveBeenCalledWith('http://server/api', '/activity/', expect.objectContaining({
        body: { device_id: 'device-1', warehouse: 2, pending_count: 2, events: [event] },
    }));
    expect(runAsync).toHaveBeenCalledWith('DELETE FROM scan_events WHERE id=?', ['scan-1']);
});
it('retains offline scans when reporting fails', async () => {
    jest.mocked(apiRequest).mockRejectedValue(new Error('offline'));
    await expect(ActivityService.report(db, 'http://server/api', 'jwt', 7, 2)).rejects.toThrow('offline');
    expect(runAsync).not.toHaveBeenCalled();
});
it('retains scans the server did not acknowledge', async () => {
    jest.mocked(apiRequest).mockResolvedValue({ ok: true, json: async () => ({ accepted: [] }) } as Response);
    await ActivityService.report(db, 'http://server/api', 'jwt', 7, 2);
    expect(runAsync).not.toHaveBeenCalled();
});
it('notifies the reporter only after a scan is durably recorded', async () => {
    const listener = jest.fn();
    const unsubscribe = ActivityService.subscribe(listener);
    await ActivityService.record(db, 'http://server/api', 7, 2);
    expect(listener).toHaveBeenCalledWith({ serverUrl: 'http://server/api', userId: 7 });
    expect(runAsync.mock.invocationCallOrder[0]).toBeLessThan(listener.mock.invocationCallOrder[0]);
    unsubscribe();
    await ActivityService.record(db, 'http://server/api', 7, 2);
    expect(listener).toHaveBeenCalledTimes(1);
});
it('preserves the status of an authentication failure for renewal', async () => {
    jest.mocked(apiRequest).mockResolvedValue({ ok: false, status: 401, json: async () => ({}) } as Response);
    await expect(ActivityService.report(db, 'http://server/api', 'expired', 7, 2)).rejects.toMatchObject({ status: 401 });
    expect(runAsync).not.toHaveBeenCalled();
});
