/** Durable scan events: acknowledged IDs are removed only after the server accepts them. */
import type { SQLiteDatabase } from 'expo-sqlite';
import { uuid } from '../../utils/formatters';
import { Storage } from '../storage/Storage';
import { apiRequest, readJson } from '../api/client';

type Scan = { id: string; warehouse: number; scanned_at: string };
type ActivityChange = { serverUrl: string; userId: number };
const listeners = new Set<(change: ActivityChange) => void>();
export const ActivityService = {
    subscribe(listener: (change: ActivityChange) => void): () => void {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
    async record(db: SQLiteDatabase, serverUrl: string, userId: number, warehouse: number): Promise<void> {
        await db.runAsync(
            'INSERT INTO scan_events (id,server_url,user_id,warehouse,scanned_at) VALUES (?,?,?,?,?)',
            [uuid(), serverUrl, userId, warehouse, new Date().toISOString()],
        );
        for (const listener of listeners) listener({ serverUrl, userId });
    },
    async report(db: SQLiteDatabase, serverUrl: string, token: string, userId: number, warehouse: number): Promise<boolean> {
        const key = `activity-device:${serverUrl}:${userId}`;
        let deviceId = await Storage.get(key);
        if (!deviceId) { deviceId = uuid(); await Storage.set(key, deviceId); }
        const events = await db.getAllAsync<Scan>(
            'SELECT id,warehouse,scanned_at FROM scan_events WHERE server_url=? AND user_id=? ORDER BY scanned_at LIMIT 500',
            [serverUrl, userId],
        );
        const pending = await db.getFirstAsync<{ n: number }>(
            'SELECT COUNT(*) AS n FROM outbox JOIN documents ON documents.id=outbox.id WHERE documents.created_by=? AND documents.warehouse=?',
            [userId, warehouse],
        );
        const response = await apiRequest(serverUrl, '/activity/', {
            method: 'POST', token, body: { device_id: deviceId, warehouse, pending_count: pending?.n ?? 0, events },
        });
        const result = await readJson<{ accepted?: string[]; detail?: string }>(response);
        if (!response.ok) throw Object.assign(
            new Error(result.detail || `Звіт активності: ${response.status}`), { status: response.status },
        );
        const accepted = new Set(result.accepted ?? []);
        await db.withTransactionAsync(async () => {
            for (const event of events) if (accepted.has(event.id))
                await db.runAsync('DELETE FROM scan_events WHERE id=?', [event.id]);
        });
        return events.length === 500 && events.some(event => accepted.has(event.id));
    },
};
