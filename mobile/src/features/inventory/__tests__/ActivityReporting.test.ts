jest.mock('react', () => ({ useEffect: (effect: () => () => void) => { mockCleanup = effect(); } }));
jest.mock('react-native', () => ({ AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
} }));
jest.mock('../../../services/sync/ActivityService', () => ({ ActivityService: {
    report: jest.fn(), subscribe: jest.fn(),
} }));

import type { SQLiteDatabase } from 'expo-sqlite';
import { AppState } from 'react-native';
import { ActivityService } from '../../../services/sync/ActivityService';
import { activityWarehouse, useActivityReporting } from '../../../hooks/useActivityReporting';
let mockCleanup: (() => void) | undefined;
let changed: (change: { serverUrl: string; userId: number }) => void;
const unsubscribe = jest.fn();
const options = () => ({
    db: {} as SQLiteDatabase, serverUrl: 'http://server/api', token: 'jwt',
    user: { id: 7, memberships: [{ warehouse: 2, role: 'worker' as const }] },
    isAuthenticated: true, online: true, warehouse: 1,
    refreshToken: jest.fn().mockResolvedValue('renewed'),
});
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockCleanup = undefined;
    jest.mocked(ActivityService.report).mockResolvedValue(false);
    jest.mocked(ActivityService.subscribe).mockImplementation(listener => { changed = listener; return unsubscribe; });
});
afterEach(() => { mockCleanup?.(); jest.useRealTimers(); });

it('reports on login without requiring document online mode, using an accessible warehouse', async () => {
    const args = options();
    useActivityReporting(args);
    await flush();
    expect(ActivityService.report).toHaveBeenCalledWith(args.db, args.serverUrl, 'jwt', 7, 2);
});
it('sends new scans promptly and coalesces a burst', async () => {
    useActivityReporting(options());
    await flush();
    jest.mocked(ActivityService.report).mockClear();
    changed({ serverUrl: 'http://server/api', userId: 7 });
    changed({ serverUrl: 'http://server/api', userId: 7 });
    await jest.advanceTimersByTimeAsync(250);
    expect(ActivityService.report).toHaveBeenCalledTimes(1);
});
it('does not upload another account or server events', async () => {
    useActivityReporting(options());
    await flush();
    jest.mocked(ActivityService.report).mockClear();
    changed({ serverUrl: 'http://other/api', userId: 7 });
    changed({ serverUrl: 'http://server/api', userId: 8 });
    await jest.advanceTimersByTimeAsync(500);
    expect(ActivityService.report).not.toHaveBeenCalled();
});
it('renews an expired access token and retries', async () => {
    const args = options();
    jest.mocked(ActivityService.report).mockRejectedValueOnce(Object.assign(new Error('expired'), { status: 401 }));
    useActivityReporting(args);
    await flush();
    expect(args.refreshToken).toHaveBeenCalledTimes(1);
    expect(ActivityService.report).toHaveBeenLastCalledWith(args.db, args.serverUrl, 'renewed', 7, 2);
});
it('drains another batch of queued offline scans without waiting for the heartbeat', async () => {
    jest.mocked(ActivityService.report).mockResolvedValueOnce(true);
    useActivityReporting(options());
    await flush();
    await jest.advanceTimersByTimeAsync(250);
    expect(ActivityService.report).toHaveBeenCalledTimes(2);
});
it('stops reporting on logout or unmount', async () => {
    useActivityReporting(options());
    await flush();
    mockCleanup?.();
    jest.mocked(ActivityService.report).mockClear();
    changed({ serverUrl: 'http://server/api', userId: 7 });
    await jest.advanceTimersByTimeAsync(30000);
    expect(ActivityService.report).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalled();
});
it('keeps offline and locked sessions local', () => {
    useActivityReporting({ ...options(), online: false });
    useActivityReporting({ ...options(), isAuthenticated: false });
    expect(ActivityService.report).not.toHaveBeenCalled();
});
it('reports immediately when the application returns to the foreground', async () => {
    useActivityReporting(options());
    await flush();
    jest.mocked(ActivityService.report).mockClear();
    const listener = jest.mocked(AppState.addEventListener).mock.calls[0][1];
    listener('active');
    await flush();
    expect(ActivityService.report).toHaveBeenCalledTimes(1);
});
it('keeps staff access and handles an account without warehouse membership', () => {
    expect(activityWarehouse({ id: 1, is_staff: true }, 2)).toBe(2);
    expect(activityWarehouse({ id: 7 }, 1)).toBeNull();
});
